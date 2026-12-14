import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/prisma.js", () => ({ prisma: {} }));
const { fullMessage } = await import("./limits.js");

describe("fullMessage", () => {
  it("says the most there can be, and to delete some", () => {
    expect(fullMessage("tag")).toBe("An account can have at most 500 tags. Delete some first.");
    expect(fullMessage("task")).toBe("An account can have at most 50,000 tasks. Delete some first.");
  });

  it("points to the setting when finished tasks are kept for good", () => {
    expect(fullMessage("task", true)).toBe("An account can have at most 50,000 tasks. Delete some first, or tick Settings › Tasks › Delete finished tasks after 90 days.");
  });
});
