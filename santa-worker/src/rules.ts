// The Secret Santa rules, as backend/src/services/santaRules.ts has them (that file uses node:crypto, which a Worker
// hasn't): change both together.

/** Fewer than this and the draw tells everyone who has whom: with two, each simply has the other. */
export const SANTA_MIN = 3;
export const SANTA_MAX = 100;
export const SANTA_NAME_MAX = 60;
export const SANTA_USERNAME_MAX = 30;
export const SANTA_EMAIL_MAX = 200;
export const SANTA_WISHLIST_MAX = 2000;

/** A secret for a link, long enough that guessing one is hopeless (a personal link 24 bytes, the group's 12). */
export function santaSecret(bytes = 24) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The same name, whatever the case and the spaces around it ("anna " is "Anna"). */
export const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * Who gives to whom: each id paired with the one it draws. Sattolo's shuffle makes one random circle through everyone,
 * so nobody draws themselves and nobody is drawn twice or left out.
 */
export function drawPairs(ids: string[], random: () => number = Math.random): Map<string, string> {
  if (ids.length < 2) throw new Error("A draw needs at least two people");
  const circle = [...ids];
  for (let i = circle.length - 1; i > 0; i--) {
    const j = Math.floor(random() * i);
    [circle[i], circle[j]] = [circle[j], circle[i]];
  }
  return new Map(circle.map((id, i) => [id, circle[(i + 1) % circle.length]]));
}
