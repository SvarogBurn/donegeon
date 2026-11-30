import { describe, expect, it } from "vitest";
import { drawPairs, sameName, santaSecret } from "./santaRules.js";

/** A small seeded random, so a failure can be found again. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

describe("drawPairs", () => {
  it("never pairs anyone with themselves, and everyone gives and gets once", () => {
    for (let size = 2; size <= 12; size++) {
      const ids = Array.from({ length: size }, (_, i) => `p${i}`);
      for (let seed = 1; seed <= 200; seed++) {
        const pairs = drawPairs(ids, seeded(seed * 31 + size));
        expect([...pairs.keys()].sort()).toEqual([...ids].sort());
        expect([...pairs.values()].sort()).toEqual([...ids].sort());
        for (const [giver, getter] of pairs) expect(getter).not.toBe(giver);
      }
    }
  });

  it("makes one circle through everyone, so no two people only have each other", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    for (let seed = 1; seed <= 100; seed++) {
      const pairs = drawPairs(ids, seeded(seed));
      const seen = new Set<string>();
      let at = "a";
      while (!seen.has(at)) {
        seen.add(at);
        at = pairs.get(at)!;
      }
      expect(seen.size).toBe(ids.length);
    }
  });

  it("comes out differently from draw to draw", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const draws = new Set(Array.from({ length: 50 }, (_, seed) => [...drawPairs(ids, seeded(seed + 1)).values()].join("")));
    expect(draws.size).toBeGreaterThan(5);
  });

  it("refuses fewer than two", () => {
    expect(() => drawPairs(["a"])).toThrow();
  });
});

describe("sameName", () => {
  it("ignores case and the spaces around", () => {
    expect(sameName(" Anna ", "anna")).toBe(true);
    expect(sameName("Anna", "Ana")).toBe(false);
  });
});

describe("santaSecret", () => {
  it("is long and fit for a link", () => {
    const secret = santaSecret();
    expect(secret).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(santaSecret()).not.toBe(secret);
  });
});
