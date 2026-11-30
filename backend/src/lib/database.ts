import { Prisma } from "@prisma/client";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma.js";

/*
 * When the hosted database can't be reached (asleep past its month's allowance, down, the address wrong), the server
 * says so as a 503 and /api/health says `database: false`, so the app takes it as a server out of reach: it shows what
 * the phone kept and keeps the changes made meanwhile on the device until the database is back (see lib/serverStatus
 * and lib/offline in the app). A 500 would have been taken as a refusal and the change undone.
 */

/** The backend folder, from src/lib (development) or dist/backend/src/lib (built). */
export const backendRoot = () => {
  const here = import.meta.dirname;
  return path.resolve(here, here.split(path.sep).includes("dist") ? "../../../.." : "../..");
};

/**
 * Left by the build (scripts/migrate.mjs) when the database couldn't be reached to migrate: the server starts as if the
 * database were away, and migrates once it answers (see `probe`).
 */
export const PENDING_FILE = ".migrations-pending";

const AWAY_PRISMA_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);
/** Node's network errors, and Postgres's: shutting down, starting up, too many connections. */
const AWAY_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "57P01", "57P03", "53300"]);
/** Neon's refusal once the month's compute is used ("…has exceeded the compute time quota…"), and the others in words. */
const AWAY_WORDS = /exceeded the .*quota|Can't reach database server|Connection terminated|timeout exceeded when trying to connect|Server has closed the connection/i;

/** Whether an error says the database couldn't be reached (rather than that the request was wrong). */
export function isDatabaseAway(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 3) return false;
  if (error instanceof Prisma.PrismaClientInitializationError) return true;
  if (error instanceof Prisma.PrismaClientKnownRequestError && AWAY_PRISMA_CODES.has(error.code)) return true;
  const { code, message, cause } = error as { code?: unknown; message?: unknown; cause?: unknown };
  if (typeof code === "string" && AWAY_CODES.has(code)) return true;
  if (typeof message === "string" && AWAY_WORDS.test(message)) return true;
  return isDatabaseAway(cause, depth + 1);
}

/** A database found away is asked again at most this often. */
export const PROBE_EVERY_MS = 10_000;
const PROBE_TIMEOUT_MS = 5_000;
const MIGRATE_TIMEOUT_MS = 5 * 60_000;
const FAILED_MIGRATE_WAIT_MS = 5 * 60_000;

let away = existsSync(path.join(backendRoot(), PENDING_FILE));
let pending = away;
let lastProbe = 0;
let probing: Promise<boolean> | null = null;

export const isAway = () => away;

const backListeners: (() => unknown)[] = [];
/** Called each time a probe finds the database back (and migrated). */
export const onDatabaseBack = (listener: () => unknown) => void backListeners.push(listener);

/** A request found the database away: until a probe finds it back, every request is answered 503 at once. */
export function markAway() {
  if (!away) console.log("The database can't be reached: answering 503 until it is back");
  away = true;
}

/**
 * Whether the database can be used. While it isn't known to be away this asks nothing (the health check comes every
 * few minutes, and a database asked that often would never sleep); while it is, it asks again, at most every
 * PROBE_EVERY_MS, and migrates first if the build couldn't.
 */
export async function databaseUp(): Promise<boolean> {
  if (!away) return true;
  if (probing) return probing;
  if (Date.now() - lastProbe < PROBE_EVERY_MS) return false;
  lastProbe = Date.now();
  probing = probe().finally(() => (probing = null));
  return probing;
}

async function probe(): Promise<boolean> {
  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`, PROBE_TIMEOUT_MS);
    if (pending) await migrateIfBehind();
    if (away) console.log("The database is back");
    away = false;
    pending = false;
    for (const listener of backListeners) void listener();
    return true;
  } catch (err) {
    if (!isDatabaseAway(err)) {
      // It answered, but migrating failed: not tried again every few seconds.
      console.error("Asking or migrating the database failed:", err);
      lastProbe = Date.now() + FAILED_MIGRATE_WAIT_MS - PROBE_EVERY_MS;
    }
    return false;
  }
}

/** The migration folders the database hasn't finished, by one query; the Prisma CLI runs only when there are some. */
async function migrateIfBehind() {
  const folder = path.join(backendRoot(), "prisma/migrations");
  const wanted = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  // A database never migrated has no table of migrations yet.
  const [{ present }] = await prisma.$queryRaw<{ present: boolean }[]>`SELECT to_regclass('_prisma_migrations') IS NOT NULL AS present`;
  const done = present ? await prisma.$queryRaw<{ migration_name: string }[]>`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL` : [];
  const finished = new Set(done.map((row) => row.migration_name));
  const missing = wanted.filter((name) => !finished.has(name));
  if (missing.length > 0) {
    console.log(`Migrating the database, which the build couldn't reach: ${missing.join(", ")}`);
    await runMigrate();
  }
  rmSync(path.join(backendRoot(), PENDING_FILE), { force: true });
}

function runMigrate() {
  const cli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  return new Promise<void>((resolve, reject) => {
    execFile(process.execPath, [cli, "migrate", "deploy"], { cwd: backendRoot(), timeout: MIGRATE_TIMEOUT_MS }, (err, stdout, stderr) => {
      process.stdout.write(stdout);
      process.stderr.write(stderr);
      if (err) reject(Object.assign(new Error(`prisma migrate deploy failed: ${stderr || err.message}`), { cause: err }));
      else resolve();
    });
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("timeout exceeded when trying to connect"), { code: "ETIMEDOUT" })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export const DATABASE_AWAY = "The database is resting";

/** Every /api request but the health check, while the database is away: a 503 at once, rather than a wait on a connection. */
export function databaseGate(_req: Request, res: Response, next: NextFunction) {
  if (!away) return next();
  res.status(503).json({ error: DATABASE_AWAY });
}

/** For the tests: as at start, without a pending migration. */
export function resetDatabaseState() {
  away = false;
  pending = false;
  lastProbe = 0;
  probing = null;
}
