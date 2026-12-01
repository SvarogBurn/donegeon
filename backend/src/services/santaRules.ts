import { randomBytes } from "node:crypto";

/** Fewer than this and the draw tells everyone who has whom: with two, each simply has the other. */
export const SANTA_MIN = 3;
export const SANTA_MAX = 100;
export const SANTA_NAME_MAX = 60;
export const SANTA_USERNAME_MAX = 30;
export const SANTA_EMAIL_MAX = 200;
export const SANTA_WISHLIST_MAX = 2000;

/** A secret for a link, long enough that guessing one is hopeless (a personal link 24 bytes, the group's 12). */
export const santaSecret = (bytes = 24) => randomBytes(bytes).toString("base64url");

/** The same name, whatever the case and the spaces around it ("anna " is "Anna"). */
export const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** [giver, getter]. */
export type Pair = [string, string];

/** The organizer's pairs and exclusions, and the members' wishes, for a draw. */
export interface DrawRules {
  /** Set by the organizer: always kept (each is checked when saved). */
  fixed?: Pair[];
  /** Set by the organizer: never drawn. */
  excluded?: Pair[];
  /** Asked for by the members, the first asked first: kept when they fit. */
  wants?: Pair[];
}

/** No way to draw that keeps the organizer's pairs and exclusions. */
export class NoDrawError extends Error {
  constructor() {
    super("No draw fits these pairs and exclusions");
  }
}

/**
 * How many people the circle has that `giver` → `getter` would close among `next` (who draws whom so far), or 0 when it
 * closes none.
 */
export function closesLoop(next: ReadonlyMap<string, string>, giver: string, getter: string): number {
  let at = getter;
  let size = 1;
  while (at !== giver) {
    const after = next.get(at);
    if (after === undefined || size > next.size + 1) return 0;
    at = after;
    size++;
  }
  return size;
}

const shuffled = <T>(items: T[], random: () => number) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Tries at one circle through every chain before settling for several circles. */
const CIRCLE_TRIES = 4;
const CIRCLE_STEPS = 5_000;

/**
 * The chains `next` makes (a → b → c; a person on their own is one) joined into a draw: each chain's last giving to a
 * chain's first, never to someone `allowed` refuses. One circle through everyone if one can be found; else several
 * circles (none of one person); null when there is no way at all.
 */
function joinChains(ids: string[], next: Map<string, string>, prev: Map<string, string>, allowed: (giver: string, getter: string) => boolean, random: () => number): Map<string, string> | null {
  const chains = ids
    .filter((id) => !prev.has(id))
    .map((head) => {
      const chain = [head];
      while (next.has(chain[chain.length - 1])) chain.push(next.get(chain[chain.length - 1])!);
      return chain;
    });
  const count = chains.length;
  if (count === 0) return null;
  const head = (i: number) => chains[i][0];
  const tail = (i: number) => chains[i][chains[i].length - 1];
  // ok[i][j]: chain i's last may give to chain j's first (to its own first only when it is more than one person).
  const ok = chains.map((_, i) => chains.map((_, j) => (i === j ? chains[i].length > 1 && allowed(tail(i), head(i)) : allowed(tail(i), head(j)))));

  const draw = (after: number[]) => {
    const pairs = new Map<string, string>();
    chains.forEach((chain, i) => {
      for (let k = 0; k + 1 < chain.length; k++) pairs.set(chain[k], chain[k + 1]);
      pairs.set(tail(i), head(after[i]));
    });
    return pairs;
  };

  if (count === 1) return ok[0][0] ? draw([0]) : null;

  // One circle: from chain 0, a chain at a time, those with the fewest ways on tried first (ties at random).
  const outs = ok.map((row) => row.filter(Boolean).length);
  for (let attempt = 0; attempt < CIRCLE_TRIES; attempt++) {
    const order = shuffled([...Array(count).keys()], random).sort((a, b) => outs[a] - outs[b]);
    const path = [0];
    const used = new Set([0]);
    let steps = 0;
    const walk = (): boolean => {
      if (++steps > CIRCLE_STEPS) return false;
      const at = path[path.length - 1];
      if (path.length === count) return ok[at][0];
      for (const to of order) {
        if (used.has(to) || !ok[at][to]) continue;
        path.push(to);
        used.add(to);
        if (walk()) return true;
        path.pop();
        used.delete(to);
      }
      return false;
    };
    if (walk()) {
      const after = Array<number>(count);
      path.forEach((at, k) => (after[at] = path[(k + 1) % count]));
      return draw(after);
    }
    if (steps <= CIRCLE_STEPS) break; // Searched everything: there is no one circle.
  }

  // Several circles: each chain's last matched to a chain's first (Kuhn's matching, in a random order).
  const giverOf = Array<number>(count).fill(-1);
  const tryGive = (i: number, seen: Set<number>): boolean => {
    for (const j of shuffled([...Array(count).keys()], random)) {
      if (!ok[i][j] || seen.has(j)) continue;
      seen.add(j);
      if (giverOf[j] === -1 || tryGive(giverOf[j], seen)) {
        giverOf[j] = i;
        return true;
      }
    }
    return false;
  };
  for (const i of shuffled([...Array(count).keys()], random)) if (!tryGive(i, new Set())) return null;
  const after = Array<number>(count);
  giverOf.forEach((i, j) => (after[i] = j));
  return draw(after);
}

/**
 * Who gives to whom: each id paired with the one it draws, so nobody draws themselves and nobody is drawn twice or left
 * out. `random` is Math.random but for the tests.
 *
 * The organizer's `fixed` pairs are kept, and nobody draws someone `excluded` for them. The members' `wants` come next,
 * the first asked first: each is kept unless its giver or getter is already taken, it is excluded, it would close a
 * smaller circle (Bo asked for Ana after Ana asked for Bo), or it would leave no way to draw everyone else. The kept
 * ones make chains (a → b → c), put in one random circle, each chain's last giving to the next one's first; only when
 * the exclusions leave no one circle, in several. NoDrawError when there is no way at all.
 */
export function drawPairs(ids: string[], random: () => number = Math.random, rules: DrawRules = {}): Map<string, string> {
  if (ids.length < 2) throw new Error("A draw needs at least two people");
  const known = new Set(ids);
  const banned = new Set((rules.excluded ?? []).map(([giver, getter]) => `${giver}\n${getter}`));
  const allowed = (giver: string, getter: string) => giver !== getter && !banned.has(`${giver}\n${getter}`);
  const next = new Map<string, string>();
  const prev = new Map<string, string>();
  const fits = (giver: string, getter: string) => known.has(giver) && known.has(getter) && allowed(giver, getter) && !next.has(giver) && !prev.has(getter) && !closesLoop(next, giver, getter);
  const link = (giver: string, getter: string) => (next.set(giver, getter), prev.set(getter, giver));
  const unlink = (giver: string, getter: string) => (next.delete(giver), prev.delete(getter));

  for (const [giver, getter] of rules.fixed ?? []) if (fits(giver, getter)) link(giver, getter);
  for (const [giver, getter] of rules.wants ?? []) {
    if (!fits(giver, getter)) continue;
    link(giver, getter);
    // With no exclusions any chains make a circle; with some, a wish is only kept if everyone can still be drawn.
    if (banned.size && !joinChains(ids, next, prev, allowed, random)) unlink(giver, getter);
  }
  const pairs = joinChains(ids, next, prev, allowed, random);
  if (!pairs) throw new NoDrawError();
  return pairs;
}

/** Whether a draw can keep these pairs and exclusions. */
export function drawable(ids: string[], rules: Pick<DrawRules, "fixed" | "excluded">): boolean {
  if (ids.length < 2) return true;
  try {
    drawPairs(ids, Math.random, rules);
    return true;
  } catch (error) {
    if (error instanceof NoDrawError) return false;
    throw error;
  }
}
