import { describe, expect, it } from "vitest";
import { OWN_ENOUGH, pickNext, playingStyles, poolFor, themeForPath, type Playable } from "./music";
import { needsCredit, STYLES, TRACKS } from "./musicTracks";

describe("themeForPath", () => {
  it("gives News, Notes and Secret Santa their own, everything else the tasks'", () => {
    expect(themeForPath("/")).toBe("tasks");
    expect(themeForPath("/folders/abc")).toBe("tasks");
    expect(themeForPath("/calendar")).toBe("tasks");
    expect(themeForPath("/news")).toBe("news");
    expect(themeForPath("/news/events/x")).toBe("news");
    expect(themeForPath("/notes/123")).toBe("notes");
    expect(themeForPath("/secretsanta/me/tok")).toBe("santa");
  });

  it("is silent while logging in", () => {
    expect(themeForPath("/login")).toBeNull();
    expect(themeForPath("/signup")).toBeNull();
  });
});

describe("playingStyles", () => {
  it("plays the ticked styles that are unlocked, and 8-bit when none is", () => {
    expect(playingStyles(["8bit"], [])).toEqual(["8bit"]);
    expect(playingStyles(["classical", "jazz"], ["classical"])).toEqual(["classical"]);
    expect(playingStyles(["jazz"], [])).toEqual(["8bit"]);
    expect(playingStyles([], ["jazz"])).toEqual(["8bit"]);
  });
});

const track = (id: string, styles: Playable["styles"], mood: Playable["mood"]): Playable => ({ id, styles, mood });

describe("poolFor", () => {
  const items = [
    track("a", ["8bit"], "tasks"),
    track("b", ["8bit"], "tasks"),
    track("c", ["8bit"], "tasks"),
    track("d", ["8bit"], "notes"),
    track("e", ["jazz"], "news"),
    track("f", ["classical", "christmas"], "notes"),
    track("g", ["christmas"], "santa"),
  ];
  const ids = (pool: Playable[]) => pool.map((item) => item.id);

  it("plays a page's own tracks of the styles playing, when it has enough", () => {
    expect(ids(poolFor("tasks", items, ["8bit"]))).toEqual(["a", "b", "c"]);
  });

  it("plays every track of the styles playing on a page with too few of its own", () => {
    expect(ids(poolFor("notes", items, ["8bit"]))).toEqual(["a", "b", "c", "d"]);
    expect(ids(poolFor("news", items, ["8bit", "jazz"]))).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("plays Christmas music on Secret Santa's pages, whatever is ticked", () => {
    expect(ids(poolFor("santa", items, ["8bit"]))).toEqual(["f", "g"]);
  });

  it("leaves choirs out until they are ticked", () => {
    const sung = [...items, { ...track("h", ["classical", "christmas"], "notes"), choral: true }];
    expect(ids(poolFor("santa", sung, ["8bit"]))).toEqual(["f", "g"]);
    expect(ids(poolFor("santa", sung, ["8bit"], true))).toEqual(["f", "g", "h"]);
    expect(ids(poolFor("notes", sung, ["classical"]))).toEqual(["f"]);
    expect(ids(poolFor("notes", sung, ["classical"], true))).toEqual(["f", "h"]);
  });
});

describe("pickNext", () => {
  const pool = ["a", "b", "c", "d"].map((id) => ({ id }));

  it("never picks one of the last few played again", () => {
    for (let i = 0; i < 20; i++) expect(["a", "b"]).toContain(pickNext(pool, ["a", "b", "c", "d"], Math.random)!.id);
  });

  it("plays the only track over again, and picks from a pool of two by turns", () => {
    expect(pickNext([{ id: "a" }], ["a"])!.id).toBe("a");
    expect(pickNext([{ id: "a" }, { id: "b" }], ["a"])!.id).toBe("b");
    expect(pickNext([], [])).toBeUndefined();
  });
});

describe("the tracks", () => {
  it("have their own ids, somewhere to play from, and a credit where the licence asks for one", () => {
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(TRACKS.length);
    for (const t of TRACKS) {
      expect(t.sources.length, t.id).toBeGreaterThan(0);
      expect(t.page, t.id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      if (needsCredit(t)) expect(t.artist && t.licenseUrl, t.id).toBeTruthy();
      if (!t.offline) for (const s of t.sources) expect(s.src, t.id).toMatch(/^https:\/\/upload\.wikimedia\.org\//);
    }
  });

  it("give every style tracks of its own, Christmas music too, and one kept in the app that is 8-bit", () => {
    for (const style of STYLES) expect(TRACKS.filter((t) => t.styles.includes(style.id)).length, style.id).toBeGreaterThanOrEqual(2);
    expect(TRACKS.filter((t) => t.styles.includes("christmas")).length).toBeGreaterThan(0);
    const kept = TRACKS.filter((t) => t.offline);
    expect(kept.map((t) => t.styles)).toEqual([["8bit"]]);
    expect(kept[0].sources[0].src).toBe("/music/ending.mp3");
  });

  it("give Tasks, News and Notes enough 8-bit of their own that the music changes with the page from the start", () => {
    for (const page of ["tasks", "news", "notes"] as const) {
      const own = TRACKS.filter((t) => t.styles.includes("8bit") && t.mood === page);
      expect(own.length, page).toBeGreaterThanOrEqual(OWN_ENOUGH);
      expect(poolFor(page, TRACKS, ["8bit"]).every((t) => t.mood === page), page).toBe(true);
    }
  });

  it("have Christmas music without a choir, for Secret Santa by default", () => {
    expect(poolFor("santa", TRACKS, ["8bit"]).length).toBeGreaterThan(0);
    expect(poolFor("santa", TRACKS, ["8bit"]).some((t) => t.choral)).toBe(false);
    expect(TRACKS.find((t) => t.id === "51")?.choral).toBe(true);
  });
});
