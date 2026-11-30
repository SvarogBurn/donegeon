import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ fails: null as Error | null, asked: 0 }));
vi.mock("./prisma.js", () => ({
  prisma: {
    $queryRaw: vi.fn<() => Promise<unknown[]>>(async () => {
      db.asked++;
      if (db.fails) throw db.fails;
      return [{ "?column?": 1 }];
    }),
  },
}));

const { PROBE_EVERY_MS, databaseUp, isAway, isDatabaseAway, markAway, resetDatabaseState } = await import("./database.js");

const quota = new Error("ERROR: Your account or project has exceeded the compute time quota. Upgrade your plan to increase limits.");

describe("isDatabaseAway", () => {
  it("knows the database out of reach", () => {
    expect(isDatabaseAway(new Prisma.PrismaClientInitializationError("Can't reach database server at `x:5432`", "6.19.3", "P1001"))).toBe(true);
    expect(isDatabaseAway(new Prisma.PrismaClientKnownRequestError("Server has closed the connection.", { code: "P1017", clientVersion: "6.19.3" }))).toBe(true);
    expect(isDatabaseAway(new Prisma.PrismaClientKnownRequestError("Timed out fetching a new connection", { code: "P2024", clientVersion: "6.19.3" }))).toBe(true);
    expect(isDatabaseAway(Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), { code: "ECONNREFUSED" }))).toBe(true);
    expect(isDatabaseAway(quota)).toBe(true);
    expect(isDatabaseAway(new Error("Failed to load the session", { cause: quota }))).toBe(true);
  });

  it("leaves the other failures alone", () => {
    expect(isDatabaseAway(new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "6.19.3" }))).toBe(false);
    expect(isDatabaseAway(new Error("boom"))).toBe(false);
    expect(isDatabaseAway(Object.assign(new Error("syntax error"), { code: "42601" }))).toBe(false);
    expect(isDatabaseAway(null)).toBe(false);
    expect(isDatabaseAway("Can't reach database server")).toBe(false);
  });
});

describe("databaseUp", () => {
  const now = Date.UTC(2026, 10, 30, 20, 0, 0);
  beforeEach(() => {
    vi.useFakeTimers({ now });
    resetDatabaseState();
    Object.assign(db, { fails: null, asked: 0 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks the database nothing while it isn't known to be away", async () => {
    expect(await databaseUp()).toBe(true);
    expect(await databaseUp()).toBe(true);
    expect(db.asked).toBe(0);
  });

  it("asks again once found away, at most every few seconds, and is up once it answers", async () => {
    db.fails = quota;
    markAway();
    expect(await databaseUp()).toBe(false);
    expect(db.asked).toBe(1);
    expect(await databaseUp()).toBe(false);
    expect(db.asked).toBe(1);
    db.fails = null;
    vi.setSystemTime(now + PROBE_EVERY_MS);
    expect(await databaseUp()).toBe(true);
    expect(db.asked).toBe(2);
    expect(isAway()).toBe(false);
  });
});
