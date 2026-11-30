import type { NextFunction, Request, Response } from "express";
import { RESTORABLE_MS } from "../../../shared/constants.js";
import { nextSendAt, purgeSent, sendDue } from "../services/notifications.service.js";
import { purgeDeleted } from "./deleted.js";
import { purgePhotos } from "./photos.js";

/**
 * The server's own work, done without a request: sending the planned notifications and purging what was deleted. Neither
 * asks the database on a clock: the hosted database sleeps after a few minutes without a query and is paid by the hour
 * awake, and a check every minute kept it awake for as long as the server was (all day, with the health check).
 */

/** The longest wait before the sender asks again, though nothing is planned sooner: under setTimeout's limit (~24.8 days). */
export const MAX_WAIT_MS = 24 * 60 * 60_000;
/** After a failed look at what is planned next (the database unreachable), the sender tries again this much later. */
export const RETRY_MS = 15 * 60_000;
/** A purge comes this long after the last change, so what was deleted then is past restoring (RESTORABLE_MS). */
export const PURGE_AFTER_MS = RESTORABLE_MS + 5_000;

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

/** Removes for good what was deleted past restoring, the photos no note uses any more, and old sent notifications. */
export const purge = () => Promise.all([purgeDeleted().then(() => purgePhotos()), purgeSent()]).catch((err) => console.error("Purging deleted rows and sent notifications failed:", err));

/** One purge PURGE_AFTER_MS after the last change: each change puts it off again, so it comes once things are quiet. */
export function schedulePurge() {
  clearTimeout(purgeTimer);
  purgeTimer = setTimeout(() => void purge(), PURGE_AFTER_MS);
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
}
