import { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma.js";

/*
 * Secret Santa run from this computer for a while (through a tunnel, on the local database) while the hosted database
 * was away, and moved there by itself once it is back. Only when SANTA_MOVE_TO_DATABASE_URL is set (never in development
 * nor on the host): every MOVE_EVERY_MS it wakes the hosted server (which migrates once its database answers), and once
 * the hosted database has the Secret Santa tables it copies every group there, ids, codes and links (tokens) as they
 * are, the owner found by the same username. From then on this server sends a moved group's pages to the hosted
 * address and refuses its requests (410), so nothing is changed in two places. A group that couldn't be moved stays here.
 */

/** The migration that makes the Secret Santa tables. */
export const SANTA_MIGRATION = "20261202120000_secret_santa";
export const MOVE_EVERY_MS = 30 * 60_000;
const WAKE_TIMEOUT_MS = 90_000;

export interface LocalGroup {
  id: string;
  code: string;
  ownerUsername: string;
  members: { id: string; token: string }[];
}

/** What the hosted database already has of what is to be moved. */
export interface HostedState {
  /** username → the hosted user's id */
  users: Map<string, string>;
  groupIds: Set<string>;
  codes: Set<string>;
  tokens: Set<string>;
  memberIds: Set<string>;
}

export type MovePlan = { groupId: string; action: "move"; ownerId: string } | { groupId: string; action: "already" } | { groupId: string; action: "skip"; reason: string };

/** For each group: moved already (its id is there), to be moved (with the hosted owner), or left here, and why. */
export function planSantaMove(groups: LocalGroup[], hosted: HostedState): MovePlan[] {
  return groups.map((group): MovePlan => {
    if (hosted.groupIds.has(group.id)) return { groupId: group.id, action: "already" };
    const ownerId = hosted.users.get(group.ownerUsername);
    if (!ownerId) return { groupId: group.id, action: "skip", reason: `no account named ${group.ownerUsername} there` };
    if (hosted.codes.has(group.code)) return { groupId: group.id, action: "skip", reason: "its group link is taken there" };
    if (group.members.some((member) => hosted.tokens.has(member.token) || hosted.memberIds.has(member.id))) return { groupId: group.id, action: "skip", reason: "a member's link is taken there" };
    return { groupId: group.id, action: "move", ownerId };
  });
}

type MoveState = "waiting" | "moving" | "done";
let state: MoveState = "waiting";
const moved = { groupIds: new Set<string>(), codes: new Set<string>(), tokens: new Set<string>() };
let timer: NodeJS.Timeout | undefined;

const movedTo = () => (process.env.SANTA_MOVE_TO_ORIGIN ?? "https://donegeon.onrender.com").replace(/\/$/, "");

/** Starts trying, now and every MOVE_EVERY_MS until the groups are moved. Nothing when SANTA_MOVE_TO_DATABASE_URL is unset. */
export function startSantaMove() {
  const url = process.env.SANTA_MOVE_TO_DATABASE_URL;
  if (!url) return;
  const hosted = new PrismaClient({ datasourceUrl: url });
  console.log(`Secret Santa moves to ${movedTo()} once its database is back (asked every ${MOVE_EVERY_MS / 60_000} minutes)`);
  const attempt = async () => {
    const finished = await tryMove(hosted).catch((err) => {
      state = "waiting";
      console.error("Moving Secret Santa failed, tried again later:", err);
      return false;
    });
    if (finished) {
      await hosted.$disconnect();
      return;
    }
    timer = setTimeout(() => void attempt(), MOVE_EVERY_MS);
    timer.unref();
  };
  void attempt();
}

export function stopSantaMove() {
  clearTimeout(timer);
}

/** Whether the hosted database is there and has the Secret Santa tables (the hosted server migrated it). */
async function hostedReady(hosted: PrismaClient) {
  // Woken, the hosted server asks its database and migrates it if the build couldn't (lib/database.ts).
  await fetch(`${movedTo()}/api/health`, { signal: AbortSignal.timeout(WAKE_TIMEOUT_MS) }).catch(() => {});
  try {
    const rows = await hosted.$queryRaw<unknown[]>`SELECT 1 FROM _prisma_migrations WHERE migration_name = ${SANTA_MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    if (rows.length === 0) console.log("Secret Santa: the hosted database is back but not migrated yet");
    return rows.length > 0;
  } catch (err) {
    console.log(`Secret Santa: the hosted database can't be reached yet (${firstLine(err)})`);
    return false;
  }
}

const firstLine = (err: unknown) => (err instanceof Error ? err.message : String(err)).trim().split("\n").at(-1);

/** One try: true once every group is moved or known to stay. */
async function tryMove(hosted: PrismaClient): Promise<boolean> {
  if (!(await hostedReady(hosted))) return false;
  state = "moving";
  const groups = await prisma.santaGroup.findMany({ include: { owner: { select: { username: true } }, members: true } });
  const usernames = [...new Set(groups.map((group) => group.owner.username))];
  const tokens = groups.flatMap((group) => group.members.map((member) => member.token));
  const memberIds = groups.flatMap((group) => group.members.map((member) => member.id));
  const [users, sameIds, sameCodes, sameMembers] = await Promise.all([
    hosted.user.findMany({ where: { username: { in: usernames } }, select: { id: true, username: true } }),
    hosted.santaGroup.findMany({ where: { id: { in: groups.map((group) => group.id) } }, select: { id: true } }),
    hosted.santaGroup.findMany({ where: { code: { in: groups.map((group) => group.code) } }, select: { code: true } }),
    hosted.santaMember.findMany({ where: { OR: [{ token: { in: tokens } }, { id: { in: memberIds } }] }, select: { id: true, token: true } }),
  ]);
  const plan = planSantaMove(
    groups.map((group) => ({ id: group.id, code: group.code, ownerUsername: group.owner.username, members: group.members })),
    {
      users: new Map(users.map((user) => [user.username, user.id])),
      groupIds: new Set(sameIds.map((group) => group.id)),
      codes: new Set(sameCodes.map((group) => group.code)),
      tokens: new Set(sameMembers.map((member) => member.token)),
      memberIds: new Set(sameMembers.map((member) => member.id)),
    },
  );

  for (const step of plan) {
    const group = groups.find((found) => found.id === step.groupId)!;
    if (step.action === "skip") {
      console.log(`Secret Santa: ${group.owner.username}'s group stays here: ${step.reason}`);
      continue;
    }
    if (step.action === "move") {
      const { owner: _owner, members, ...row } = group;
      await hosted.$transaction(async (tx) => {
        await tx.santaGroup.create({ data: { ...row, ownerId: step.ownerId } });
        // Who draws whom points within the group: written once everyone is there.
        await tx.santaMember.createMany({ data: members.map((member) => ({ ...member, drawsId: null })) });
        for (const member of members) if (member.drawsId) await tx.santaMember.update({ where: { id: member.id }, data: { drawsId: member.drawsId } });
      });
      console.log(`Secret Santa: ${group.owner.username}'s group moved to ${movedTo()} (${members.length} people)`);
    }
    moved.groupIds.add(group.id);
    moved.codes.add(group.code);
    for (const member of group.members) moved.tokens.add(member.token);
  }
  state = "done";
  return true;
}

const MOVING = "Secret Santa is moving to its new address: try again in a minute";
const movedMessage = () => `Secret Santa has moved to ${new URL(movedTo()).host}: open your link there`;

/**
 * Before the routes and the app's pages, when the move is on: while it runs, Secret Santa's requests wait (503); a
 * moved group's pages go to the hosted address, and its requests are refused there (410).
 */
export function santaMoveGate(req: Request, res: Response, next: NextFunction) {
  const parts = req.path.split("/").filter(Boolean).map(decoded);
  const api = parts[0] === "api" && (parts[1] === "santa" || parts[1] === "santa-link");
  if (api && state === "moving") {
    res.status(503).json({ error: MOVING });
    return;
  }
  if (api && isMoved(parts.slice(1))) {
    res.status(410).json({ error: movedMessage() });
    return;
  }
  if (parts[0] === "secretsanta" && (req.method === "GET" || req.method === "HEAD") && isMoved(["santa-page", ...parts.slice(1)])) {
    res.redirect(302, `${movedTo()}${req.originalUrl}`);
    return;
  }
  next();
}

function decoded(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** Whether a Secret Santa path (without /api) is about a moved group: by its id, its group link or a member's link. */
function isMoved([area, first, second]: string[]) {
  if (area === "santa-link") return first === "me" ? moved.tokens.has(second) : first === "group" && moved.codes.has(second);
  // /secretsanta/<code> is the group's link (the organizer's page too); /secretsanta/join/<code> and /secretsanta/<id> are old ones.
  if (area === "santa-page") return first === "me" ? moved.tokens.has(second) : first === "join" ? moved.codes.has(second) : first !== undefined && (moved.codes.has(first) || moved.groupIds.has(first));
  return area === "santa" && first !== undefined && moved.groupIds.has(first);
}

/** For the tests. */
export function markMovedForTest(group: { id: string; code: string; tokens: string[] }, now: MoveState = "done") {
  moved.groupIds.add(group.id);
  moved.codes.add(group.code);
  for (const token of group.tokens) moved.tokens.add(token);
  state = now;
}
