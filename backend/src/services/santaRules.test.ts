import { describe, expect, it } from "vitest";
import { closesLoop, drawable, drawPairs, NoDrawError, sameName, santaSecret } from "./santaRules.js";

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

  /** Whether the pairs go round everyone once, starting anywhere. */
  const oneCircle = (pairs: Map<string, string>, ids: string[]) => {
    const seen = new Set<string>();
    let at = ids[0];
    while (!seen.has(at)) {
      seen.add(at);
      at = pairs.get(at)!;
    }
    return seen.size === ids.length && [...pairs.values()].sort().join() === [...ids].sort().join();
  };

  it("gives whoever asked first the one they asked for, and still makes one circle", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    for (let seed = 1; seed <= 200; seed++) {
      const pairs = drawPairs(ids, seeded(seed), { wants: [
        ["b", "a"],
        ["c", "a"],
        ["d", "e"],
        ["e", "f"],
      ] });
      expect(pairs.get("b")).toBe("a");
      expect(pairs.get("c")).not.toBe("a");
      expect(pairs.get("d")).toBe("e");
      expect(pairs.get("e")).toBe("f");
      for (const [giver, getter] of pairs) expect(getter).not.toBe(giver);
      expect(oneCircle(pairs, ids)).toBe(true);
    }
  });

  it("skips a wish that would close a smaller circle, or that is about nobody in the group", () => {
    const ids = ["a", "b", "c"];
    for (let seed = 1; seed <= 50; seed++) {
      const pairs = drawPairs(ids, seeded(seed), { wants: [
        ["a", "b"],
        ["b", "a"],
        ["c", "c"],
        ["c", "zed"],
      ] });
      expect(pairs.get("a")).toBe("b");
      expect(oneCircle(pairs, ids)).toBe(true);
    }
  });

  it("keeps everyone's wish when they chain round everyone", () => {
    const pairs = drawPairs(["a", "b", "c"], Math.random, { wants: [
      ["a", "b"],
      ["b", "c"],
      ["c", "a"],
    ] });
    // c → a closes the circle, so it is skipped, yet comes out anyway: c is the only one left to give, a to get.
    expect([...pairs]).toEqual(expect.arrayContaining([["a", "b"], ["b", "c"], ["c", "a"]]));
  });

  it("refuses fewer than two", () => {
    expect(() => drawPairs(["a"])).toThrow();
  });

  it("always keeps the organizer's pairs, before anyone's wish", () => {
    const ids = ["a", "b", "c", "d", "e"];
    for (let seed = 1; seed <= 200; seed++) {
      const pairs = drawPairs(ids, seeded(seed), { fixed: [["a", "c"], ["d", "b"]], wants: [["e", "c"], ["a", "d"]] });
      expect(pairs.get("a")).toBe("c");
      expect(pairs.get("d")).toBe("b");
      expect(oneCircle(pairs, ids)).toBe(true);
    }
  });

  it("never draws someone excluded, nor keeps a wish for them", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const excluded: Array<[string, string]> = [["a", "b"], ["a", "c"], ["b", "a"], ["c", "d"], ["d", "c"], ["e", "a"]];
    for (let seed = 1; seed <= 300; seed++) {
      const pairs = drawPairs(ids, seeded(seed), { excluded, wants: [["a", "b"], ["f", "a"]] });
      for (const [giver, getter] of excluded) expect(pairs.get(giver)).not.toBe(getter);
      expect(pairs.get("f")).toBe("a");
      expect(oneCircle(pairs, ids)).toBe(true);
    }
  });

  it("drops a wish that would leave no way to draw everyone else", () => {
    // c can only draw a: b's wish for a would leave c nobody.
    const ids = ["a", "b", "c"];
    for (let seed = 1; seed <= 50; seed++) {
      const pairs = drawPairs(ids, seeded(seed), { excluded: [["c", "b"]], wants: [["b", "a"]] });
      expect(pairs.get("c")).toBe("a");
      expect(pairs.get("b")).toBe("c");
    }
  });

  it("makes several circles when the exclusions leave no one circle", () => {
    // a and b only draw each other, and c and d too.
    const ids = ["a", "b", "c", "d"];
    const excluded: Array<[string, string]> = [["a", "c"], ["a", "d"], ["b", "c"], ["b", "d"], ["c", "a"], ["c", "b"], ["d", "a"], ["d", "b"]];
    for (let seed = 1; seed <= 20; seed++) {
      const pairs = drawPairs(ids, seeded(seed), { excluded });
      expect(Object.fromEntries(pairs)).toEqual({ a: "b", b: "a", c: "d", d: "c" });
    }
  });

  it("finds a circle on a large group with many exclusions", () => {
    const ids = Array.from({ length: 60 }, (_, i) => `p${i}`);
    // Each person excludes the next ten.
    const excluded = ids.flatMap((id, i) => Array.from({ length: 10 }, (_, k) => [id, ids[(i + k + 1) % ids.length]] as [string, string]));
    const pairs = drawPairs(ids, seeded(7), { excluded });
    for (const [giver, getter] of excluded) expect(pairs.get(giver)).not.toBe(getter);
    expect(oneCircle(pairs, ids)).toBe(true);
  });

  it("says so when there is no way at all", () => {
    expect(() => drawPairs(["a", "b", "c"], Math.random, { excluded: [["a", "b"], ["a", "c"]] })).toThrow(NoDrawError);
    expect(drawable(["a", "b", "c"], { excluded: [["a", "b"], ["a", "c"]] })).toBe(false);
    // b and c both only draw a.
    expect(drawable(["a", "b", "c"], { excluded: [["b", "c"], ["c", "b"]] })).toBe(false);
    expect(drawable(["a", "b", "c"], { fixed: [["a", "b"]], excluded: [["b", "c"]] })).toBe(false);
    expect(drawable(["a", "b", "c"], { fixed: [["a", "b"]], excluded: [["b", "a"]] })).toBe(true);
  });
});

describe("closesLoop", () => {
  it("counts the circle a pair would close, or 0", () => {
    const next = new Map([["a", "b"], ["b", "c"]]);
    expect(closesLoop(next, "c", "a")).toBe(3);
    expect(closesLoop(next, "b", "a")).toBe(2);
    expect(closesLoop(next, "c", "d")).toBe(0);
    expect(closesLoop(new Map(), "a", "b")).toBe(0);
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
