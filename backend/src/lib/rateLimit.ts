import type { NextFunction, Request, Response } from "express";
import { HttpError } from "./httpError.js";

/** Kept apart from the rest so a flood of keys can't fill the memory: the longest unused are forgotten first. */
const MAX_KEPT = 10_000;

/**
 * A token bucket per key: `capacity` requests at once, then `perSecond` more each second. Kept in this process's
 * memory, as LoginLimit is: it starts again when the server does, which for one small server is enough.
 */
export class TokenBuckets {
  private buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    readonly capacity: number,
    readonly perSecond: number,
    private maxKept = MAX_KEPT,
  ) {}

  /** Takes a token for `key`: 0 when there was one, else the whole seconds until there is. */
  take(key: string, now = Date.now()): number {
    const seen = this.buckets.get(key);
    const tokens = seen ? Math.min(this.capacity, seen.tokens + ((now - seen.at) / 1000) * this.perSecond) : this.capacity;
    const allowed = tokens >= 1;
    // Set again, refused or not, so the Map's order is the order of asking and the first key is the longest quiet: the
    // key being refused is never the one forgotten (which would hand it a full bucket).
    this.buckets.delete(key);
    if (this.buckets.size >= this.maxKept) this.buckets.delete(this.buckets.keys().next().value!);
    this.buckets.set(key, { tokens: allowed ? tokens - 1 : tokens, at: now });
    return allowed ? 0 : Math.ceil((1 - tokens) / this.perSecond);
  }
}

/**
 * Answers 429 with Retry-After when the bucket of the request's key is empty. `keyOf` null: the request isn't
 * counted. The app sends a change refused so again later (frontend api/client.ts), as nothing of it was done.
 */
export function rateLimit(buckets: TokenBuckets, keyOf: (req: Request) => string | null) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = keyOf(req);
    const wait = key === null ? 0 : buckets.take(key);
    if (wait > 0) {
      res.set("Retry-After", String(wait));
      throw new HttpError(429, `Too many requests. Try again in ${wait} second${wait === 1 ? "" : "s"}`);
    }
    next();
  };
}

const isWrite = (req: Request) => req.method !== "GET" && req.method !== "HEAD";

/**
 * The limits of one app (createApp makes its own, so tests start from full buckets). Every request to /api per
 * address, whatever it is; the changes per user (per address before logging in), which a device's offline queue sends
 * one after another, so its burst holds a long queue; signing up per address, and all together so that many
 * addresses can't make accounts without end.
 */
export function rateLimits() {
  const perAddress = new TokenBuckets(300, 10);
  const writes = new TokenBuckets(300, 2);
  const signupsPerAddress = new TokenBuckets(5, 5 / 3600);
  const signups = new TokenBuckets(30, 30 / 3600);
  return {
    api: [
      rateLimit(perAddress, (req) => req.ip ?? "?"),
      rateLimit(writes, (req) => (isWrite(req) ? (req.session.userId ?? `ip:${req.ip}`) : null)),
    ],
    signup: [rateLimit(signupsPerAddress, (req) => req.ip ?? "?"), rateLimit(signups, () => "all")],
  };
}
