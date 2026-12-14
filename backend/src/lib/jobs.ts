import type { NextFunction, Request, Response } from "express";
import { RESTORABLE_MS } from "../../../shared/constants.js";
import { nextSendAt, purgeSent, sendDue } from "../services/notifications.service.js";
import { archiveDone } from "./archive.js";
import { purgeDeleted } from "./deleted.js";
import { purgePhotos } from "./photos.js";

/**
 * The server's own work, done without a request: sending the planned notifications, purging what was deleted, and
 * swapping old finished tasks for records (lib/archive.ts). Neither
 * asks the database on a clock: the hosted database sleeps after a few minutes without a query and is paid by the hour
 * awake, and a check every minute kept it awake for as long as the server was (all day, with the health check).
 */

/** The longest wait before the sender asks again, though nothing is planned sooner: under setTimeout's limit (~24.8 days). */
export const MAX_WAIT_MS = 24 * 60 * 60_000;
/** After a failed look at what is planned next (the database unreachable), the sender tries again this much later. */
export const RETRY_MS = 15 * 60_000;
/** A purge comes this long after the last change, so what was deleted then is past restoring (RESTORABLE_MS). */
export const PURGE_AFTER_MS = RESTORABLE_MS + 5_000;
/** Changes that never stop (a busy user, a script) put the purge off no longer than this after the first of them. */
export const PURGE_MAX_WAIT_MS = 10 * 60_000;
/** Old finished tasks are looked for at most this often: a day's worth of them is all that comes due in between. */
export const ARCHIVE_EVERY_MS = 6 * 60 * 60_000;

let sendTimer: NodeJS.Timeout | undefined;
let arming = 0;

/** Sends what has come due, then waits for the next. */
export async function send() {
  await sendDue().catch((err) => console.error("Sending notifications failed:", err));
  await armSender();
}

/**
 * Sets the sender's timer for the next planned notification, in place of the one set before (none when nothing is planned).
 * Called on start, after each send, and whenever a plan is saved (its request has woken the database already). Of two
 * calls at once, the later one's timer stays.
 */
export async function armSender() {
  const call = ++arming;
  let wait: number | null;
  try {
    const next = await nextSendAt();
    wait = next ? Math.min(Math.max(next.getTime() - Date.now(), 0), MAX_WAIT_MS) : null;
  } catch (err) {
    console.error("Looking for the next notification failed:", err);
    wait = RETRY_MS;
  }
  if (call !== arming) return;
  clearTimeout(sendTimer);
  sendTimer = wait === null ? undefined : setTimeout(() => void send(), wait);
  sendTimer?.unref();
}

let purgeTimer: NodeJS.Timeout | undefined;
/** When the purge waited on now was first asked for; undefined while none waits. */
let purgeAskedAt: number | undefined;
/** When old finished tasks were last looked for; 0 = not since the server started. */
let archivedAt = 0;

/** Old finished tasks swapped for records, if not done in the last ARCHIVE_EVERY_MS. A failure is tried again at the next purge, and holds up nothing else. */
async function archiveDue() {
  if (Date.now() - archivedAt < ARCHIVE_EVERY_MS) return;
  archivedAt = Date.now();
  await archiveDone().catch((err) => {
    archivedAt = 0;
    console.error("Archiving old finished tasks failed:", err);
  });
}

/**
 * Swaps old finished tasks for records, then removes for good what was deleted past restoring, the photos no note or
 * task uses any more (those of the archived tasks too), and old sent notifications.
 */
export const purge = () =>
  Promise.all([
    archiveDue().then(() => purgeDeleted()).then(() => purgePhotos()),
    purgeSent(),
  ]).catch((err) => console.error("Archiving, purging deleted rows and sent notifications failed:", err));

/**
 * One purge PURGE_AFTER_MS after the last change: each change puts it off again, so it comes once things are quiet;
 * but never later than PURGE_MAX_WAIT_MS after the first change it waits on.
 */
export function schedulePurge() {
  const now = Date.now();
  purgeAskedAt ??= now;
  clearTimeout(purgeTimer);
  purgeTimer = setTimeout(
    () => {
      purgeAskedAt = undefined;
      void purge();
    },
    Math.max(0, Math.min(PURGE_AFTER_MS, purgeAskedAt + PURGE_MAX_WAIT_MS - now)),
  );
  purgeTimer.unref();
}

/** Every request that may change something (anything but a GET or HEAD) schedules a purge. */
export function purgeAfterChanges(req: Request, _res: Response, next: NextFunction) {
  if (req.method !== "GET" && req.method !== "HEAD") schedulePurge();
  next();
}

/** The host is stopping the server: no timer keeps it waiting. */
export function stopJobs() {
  arming++;
  clearTimeout(sendTimer);
  clearTimeout(purgeTimer);
  purgeAskedAt = undefined;
}
