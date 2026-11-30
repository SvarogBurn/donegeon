import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ next: null as Date | null, nextFails: false, sends: 0, purges: 0 }));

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
vi.mock("./photos.js", () => ({ purgePhotos: vi.fn<() => Promise<void>>(async () => {}) }));

const { MAX_WAIT_MS, PURGE_AFTER_MS, RETRY_MS, armSender, schedulePurge, stopJobs } = await import("./jobs.js");
const { nextSendAt } = await import("../services/notifications.service.js");

describe("jobs", () => {
  const now = Date.UTC(2026, 11, 1, 9, 0, 0);

  beforeEach(() => {
    vi.useFakeTimers({ now });
    Object.assign(db, { next: null, nextFails: false, sends: 0, purges: 0 });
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
});
