import { describe, expect, it } from "vitest";
import { TokenBuckets } from "./rateLimit.js";

describe("TokenBuckets", () => {
  it("lets a burst through, then one more per refill, and says how long to wait", () => {
    const buckets = new TokenBuckets(3, 1);
    expect([0, 0, 0].map(() => buckets.take("a", 0))).toEqual([0, 0, 0]);
    expect(buckets.take("a", 0)).toBe(1);
    expect(buckets.take("a", 500)).toBe(1);
    expect(buckets.take("a", 1000)).toBe(0);
    expect(buckets.take("a", 1000)).toBe(1);
  });

  it("refills no further than its capacity, and keeps each key apart", () => {
    const buckets = new TokenBuckets(2, 1);
    buckets.take("a", 0);
    buckets.take("a", 0);
    expect(buckets.take("b", 0)).toBe(0);
    // An hour later: two again, not 3600.
    expect([0, 0, 0].map(() => buckets.take("a", 3_600_000))).toEqual([0, 0, 1]);
  });

  it("rounds a slow refill's wait up to whole seconds", () => {
    const buckets = new TokenBuckets(1, 1 / 3600);
    buckets.take("a", 0);
    expect(buckets.take("a", 0)).toBe(3600);
    expect(buckets.take("a", 1_800_000)).toBe(1800);
  });

  it("forgets the longest unused key once full, so a flood of keys can't fill the memory", () => {
    const buckets = new TokenBuckets(1, 1 / 3600, 2);
    buckets.take("a", 0);
    buckets.take("b", 0);
    buckets.take("a", 0); // refused: "a" stays, and was used last
    buckets.take("c", 0); // "b" goes
    expect(buckets.take("a", 0)).toBeGreaterThan(0);
    expect(buckets.take("b", 0)).toBe(0);
  });
});
