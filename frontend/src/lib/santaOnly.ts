/**
 * The Secret Santa build for Cloudflare (npm run build:santa; served by santa-worker/ while Donegeon's database was
 * away): only Secret Santa, no login, no task bar, and the organizer is let in by a key (pages/SantaOrganizerKey).
 */
export const SANTA_ONLY = import.meta.env.VITE_SANTA_ONLY === "1";

/** Donegeon itself, which the Secret Santa build links to. */
export const DONEGEON_URL = "https://donegeon.onrender.com";
