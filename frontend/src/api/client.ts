import { OPENS_SEALED_HEADER } from "../../../shared/constants";
import { localDate, type When } from "../lib/clock";
import { ensureAwake, isHostBlock, markBlocked, markOk, markStale } from "../lib/serverStatus";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * What the host answers in the server's place, and the server's own 503 while its database can't be reached
 * (backend lib/database.ts): either way the request never got as far as the database, so a change is sent again later.
 */
const HOST_ERRORS = [502, 503, 504];
const RETRIES = 2;
/**
 * A read with no answer by then is given up (then asked again, see RETRIES): without it a request that hangs keeps its
 * page on "Loading…" for good. Waking the server is waited for before this starts. Changes have no limit: one that
 * arrived late may still have arrived.
 */
const READ_TIMEOUT_MS = 20_000;
const UNREACHABLE = "Can't reach the server";
const OFFLINE = "You're offline";
const NOT_SAVED = "The server didn't answer, so this wasn't saved";
const DROPPED = "The connection dropped while saving. Check whether it went through";

/** The request got no answer from the app: the server is asleep or away, or the connection is. */
export function isUnreachable(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || HOST_ERRORS.includes(error.status));
}

/**
 * The server's rate limit answered (backend lib/rateLimit.ts): nothing of the request was done, so a change is sent
 * again later, as one the server never got. The server is up, so it isn't marked away. The host's gate answers 429 too,
 * but that one never reached the server: it is "unreachable" (status 0, see `send`).
 */
export function isRateLimited(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429;
}

/**
 * Waits for the server to be awake before asking (see lib/serverStatus), and asks again when the host
 * answered in its place. A change is sent again only when it certainly never arrived (502, 503): after a
 * dropped connection or a timeout (504) it may have, and a new task sent twice is two tasks.
 */
export async function api<T = void>(path: string, options: { method?: string; body?: unknown; when?: When } = {}): Promise<T> {
  const res = await send(path, options);
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** As api, with bytes sent as they are (`bytes`: a photo), and the answer as it came (a photo's bytes). */
export async function apiBytes(path: string, options: { method?: string; bytes?: Blob; when?: When } = {}): Promise<Response> {
  const res = await send(path, options);
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  }
  return res;
}

async function send(path: string, options: { method?: string; body?: unknown; bytes?: Blob; when?: When }): Promise<Response> {
  const method = options.method ?? (options.body === undefined && options.bytes === undefined ? "GET" : "POST");
  const reads = method === "GET";
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    const again = attempt < RETRIES;
    // No connection at all: no use waking a server that can't be reached.
    if (navigator.onLine === false) throw new ApiError(0, reads ? OFFLINE : NOT_SAVED);
    await ensureAwake(attempt > 0).catch(() => {
      throw new ApiError(0, reads ? UNREACHABLE : NOT_SAVED);
    });
    try {
      res = await fetch(`/api${path}`, {
        method,
        headers: {
          "X-Local-Date": options.when?.day ?? localDate(),
          [OPENS_SEALED_HEADER]: "1",
          ...(options.when && { "X-Client-Time": options.when.at }),
          ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(options.bytes && { "Content-Type": options.bytes.type || "application/octet-stream" }),
        },
        body: options.bytes ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
        signal: reads ? AbortSignal.timeout(READ_TIMEOUT_MS) : undefined,
      });
    } catch {
      markStale();
      if (reads && again) continue;
      throw new ApiError(0, reads ? UNREACHABLE : DROPPED);
    }
    // The host's gate turned it away before the server saw it: certainly not arrived, and asking again at once gets the
    // same. The app counts as offline meanwhile (lib/serverStatus), so a change waits on the device.
    if (isHostBlock(res)) {
      markBlocked();
      throw new ApiError(0, reads ? UNREACHABLE : NOT_SAVED);
    }
    if (!HOST_ERRORS.includes(res.status)) break;
    markStale();
    const arrived = res.status === 504;
    if ((reads || !arrived) && again) continue;
    throw new ApiError(res.status, reads ? UNREACHABLE : arrived ? DROPPED : NOT_SAVED);
  }
  markOk();
  return res;
}
