import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ next: null as Date | null, nextFails: false, sends: 0, purges: 0, archives: 0, archiveFails: false }));

vi.mock("../services/notifications.service.js", () => ({
  nextSendAt: vi.fn<() => Promise<Date | null>>(async () => {
    if (db.nextFails) throw new Error("unreachable");
    return db.next;
  }),
  sendDue: vi.fn<() => Promise<number>>(async () => {
    db.sends++;
    db.next = null;
    return 0;
  }),
  purgeSent: vi.fn<() => Promise<void>>(async () => {}),
}));
vi.mock("./deleted.js", () => ({ purgeDeleted: vi.fn<() => Promise<void>>(async () => void db.purges++) }));
vi.mock("./archive.js", () => ({
  archiveDone: vi.fn<() => Promise<number>>(async () => {
    db.archives++;
    if (db.archiveFails) throw new Error("unreachable");
    return 0;
  }),
}));
vi.mock("./photos.js", () => ({ purgePhotos: vi.fn<() => Promise<void>>(async () => {}) }));

const { ARCHIVE_EVERY_MS, MAX_WAIT_MS, PURGE_AFTER_MS, PURGE_MAX_WAIT_MS, RETRY_MS, armSender, purge, schedulePurge, stopJobs } = await import("./jobs.js");
const { nextSendAt } = await import("../services/notifications.service.js");

describe("jobs", () => {
  const now = Date.UTC(2026, 11, 1, 9, 0, 0);

  beforeEach(() => {
    vi.useFakeTimers({ now });
    Object.assign(db, { next: null, nextFails: false, sends: 0, purges: 0, archives: 0, archiveFails: false });
    vi.mocked(nextSendAt).mockClear();
  });
  afterEach(() => {
    stopJobs();
    vi.useRealTimers();
  });

  it("sends at the next planned moment, then asks once more and waits for nothing", async () => {
    db.next = new Date(now + 10 * 60_000);
    await armSender();
    await vi.advanceTimersByTimeAsync(10 * 60_000 - 1);
    expect(db.sends).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(db.sends).toBe(1);
    expect(nextSendAt).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(7 * MAX_WAIT_MS);
    expect(db.sends).toBe(1);
    expect(nextSendAt).toHaveBeenCalledTimes(2);
  });

  it("asks again after a day when the next one is further off", async () => {
    db.next = new Date(now + 3 * MAX_WAIT_MS);
    await armSender();
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS);
    expect(nextSendAt).toHaveBeenCalledTimes(2);
  });

  it("sends at once what is already due", async () => {
    db.next = new Date(now - 60_000);
    await armSender();
    await vi.advanceTimersByTimeAsync(0);
    expect(db.sends).toBe(1);
  });

  it("keeps only the latest timer when a new plan comes", async () => {
    db.next = new Date(now + 30 * 60_000);
    await armSender();
    db.next = new Date(now + 5 * 60_000);
    await armSender();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(db.sends).toBe(1);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(db.sends).toBe(1);
  });

  it("tries again later when the database can't be reached", async () => {
    db.nextFails = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    await armSender();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(db.sends).toBe(1);
  });

  it("purges once, a little past restoring after the last change", async () => {
    schedulePurge();
    await vi.advanceTimersByTimeAsync(30_000);
    schedulePurge();
    await vi.advanceTimersByTimeAsync(PURGE_AFTER_MS - 1);
    expect(db.purges).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(db.purges).toBe(1);
    await vi.advanceTimersByTimeAsync(10 * PURGE_AFTER_MS);
    expect(db.purges).toBe(1);
  });

  it("purges by PURGE_MAX_WAIT_MS however often changes come, then waits for quiet again", async () => {
    // A change every 10 seconds, without end.
    for (let t = 0; t < PURGE_MAX_WAIT_MS; t += 10_000) {
      schedulePurge();
      await vi.advanceTimersByTimeAsync(10_000);
    }
    expect(db.purges).toBe(1);
    schedulePurge();
    await vi.advanceTimersByTimeAsync(PURGE_AFTER_MS);
    expect(db.purges).toBe(2);
  });

  it("archives at most every ARCHIVE_EVERY_MS; a failed archive is tried again next time, and the purge goes on", async () => {
    // Time moves on between the tests, so the first archive here may or may not be due: start from one just done.
    vi.setSystemTime(now + 100 * ARCHIVE_EVERY_MS);
    await purge();
    const first = db.archives;
    await purge();
    expect(db.archives).toBe(first);
    vi.setSystemTime(now + 101 * ARCHIVE_EVERY_MS);
    db.archiveFails = true;
    await purge();
    expect(db.archives).toBe(first + 1);
    expect(db.purges).toBe(3);
    db.archiveFails = false;
    await purge();
    expect(db.archives).toBe(first + 2);
  });
});
