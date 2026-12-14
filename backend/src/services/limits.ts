import { DONE_KEPT_DAYS, LIMITS, type LimitKind } from "../../../shared/constants.js";
import { HttpError } from "../lib/httpError.js";
import { prisma } from "../lib/prisma.js";

/** What each kind is called, and how many an account has now (live ones: a deleted one waiting to be purged no longer counts). */
const KINDS: Record<LimitKind, { noun: string; count: (owner: string) => Promise<number> }> = {
  task: { noun: "tasks", count: (owner) => prisma.task.count({ where: { userId: owner, deletedAt: null } }) },
  note: { noun: "notes", count: (owner) => prisma.note.count({ where: { userId: owner, deletedAt: null } }) },
  noteFolder: { noun: "note folders", count: (owner) => prisma.noteFolder.count({ where: { userId: owner } }) },
  list: { noun: "lists", count: (owner) => prisma.list.count({ where: { userId: owner, deletedAt: null } }) },
  folder: { noun: "tabs", count: (owner) => prisma.folder.count({ where: { userId: owner } }) },
  goal: { noun: "goals", count: (owner) => prisma.goal.count({ where: { userId: owner } }) },
  tag: { noun: "tags", count: (owner) => prisma.tag.count({ where: { userId: owner } }) },
};

/** What tells the user where the room is: deleting, and for tasks with the setting off, letting old finished ones go. */
export function fullMessage(kind: LimitKind, keepsDone = false) {
  const most = `An account can have at most ${LIMITS[kind].toLocaleString("en-US")} ${KINDS[kind].noun}.`;
  return kind === "task" && keepsDone
    ? `${most} Delete some first, or tick Settings › Tasks › Delete finished tasks after ${DONE_KEPT_DAYS} days.`
    : `${most} Delete some first.`;
}

/** Refuses a new row of `kind` when `owner` has LIMITS[kind] already. Call it once the request is known to make one (not on a resend of a row made already). */
export async function assertRoom(owner: string, kind: LimitKind) {
  if ((await KINDS[kind].count(owner)) < LIMITS[kind]) return;
  const keepsDone = kind === "task" && !(await prisma.user.findUnique({ where: { id: owner }, select: { deleteOldDone: true } }))?.deleteOldDone;
  throw new HttpError(409, fullMessage(kind, keepsDone));
}
