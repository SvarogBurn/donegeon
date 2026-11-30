import { drawPairs, sameName, SANTA_EMAIL_MAX, SANTA_MAX, SANTA_MIN, SANTA_NAME_MAX, SANTA_USERNAME_MAX, SANTA_WISHLIST_MAX, santaSecret } from "./rules";

/*
 * Donegeon's Secret Santa on Cloudflare (a Worker on D1, free, no card), for the days Donegeon's own database is away.
 * It serves the app's Santa-only build (frontend: npm run build:santa) and answers the same /api/santa and
 * /api/santa-link requests as backend/src/routes/santa.routes.ts, with the same answers and words. The organizer is no
 * account here: ORGANIZER_KEY, typed once, sets a cookie, and the group is ORGANIZER_USERNAME's. Once Donegeon's server
 * has brought the groups into its own database (backend/src/lib/santaImport.ts: GET /api/santa-export, then POST
 * /api/santa-moved), every link here goes to the same page there, for good, and changes here are refused.
 */

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ORGANIZER_KEY: string;
  ORGANIZER_USERNAME: string;
  /** Where Donegeon itself is. */
  DONEGEON_ORIGIN: string;
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const COOKIE = "santa_organizer";
const COOKIE_DAYS = 60;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handle(request, env);
    } catch (err) {
      if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
      console.error(`${request.method} ${new URL(request.url).pathname} failed:`, err);
      return Response.json({ error: "Something went wrong" }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  const donegeon = env.DONEGEON_ORIGIN.replace(/\/$/, "");

  if (!path.startsWith("/api/")) {
    // The app's pages; once moved, Donegeon's own (the same address there).
    if (path.startsWith("/secretsanta") && (method === "GET" || method === "HEAD") && (await movedAt(env))) return Response.redirect(`${donegeon}${url.pathname}${url.search}`, 302);
    return env.ASSETS.fetch(request);
  }

  if (path === "/api/health") return Response.json({ ok: true });
  // The app asks who is logged in: here only the organizer, with the key's cookie.
  if (path === "/api/auth/me") {
    if (!(await isOrganizer(request, env))) throw new HttpError(401, "Not logged in");
    return Response.json({ user: { id: "santa-organizer", username: env.ORGANIZER_USERNAME } });
  }
  if (path === "/api/santa-organizer" && method === "POST") return organizerLogin(request, env);
  if (path === "/api/santa-export" && method === "GET") return exportAll(request, env);
  if (path === "/api/santa-moved" && method === "POST") {
    await assertKeyHeader(request, env);
    await env.DB.prepare(`INSERT OR REPLACE INTO "Meta" ("key", "value") VALUES ('moved', ?)`).bind(new Date().toISOString()).run();
    return new Response(null, { status: 204 });
  }

  const parts = path.split("/").slice(2).map(decoded);
  if (parts[0] === "santa" || parts[0] === "santa-link") {
    if (await movedAt(env)) throw new HttpError(410, `Secret Santa has moved to ${new URL(donegeon).host}: open your link there`);
    if (parts[0] === "santa") {
      if (!(await isOrganizer(request, env))) throw new HttpError(401, "Not logged in");
      return organizerRoutes(request, env, parts.slice(1));
    }
    return linkRoutes(request, env, parts.slice(1));
  }
  throw new HttpError(404, "No such endpoint");
}

function decoded(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

// --- The organizer's key -------------------------------------------------------------------------------------------

const sha256 = async (text: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The same text, in a time that doesn't tell how much of it matched (both hashed first, so of the same length). */
async function sameSecret(given: string, secret: string) {
  if (!secret) return false;
  const [a, b] = await Promise.all([sha256(given), sha256(secret)]);
  let differ = 0;
  for (let i = 0; i < a.length; i++) differ |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return differ === 0;
}

/** The cookie holds the key's hash with a word of its own, never the key. */
const cookieValue = (env: Env) => sha256(`organizer:${env.ORGANIZER_KEY}`);

async function isOrganizer(request: Request, env: Env) {
  const cookie = request.headers.get("Cookie") ?? "";
  const given = cookie.split(/;\s*/).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  return !!given && !!env.ORGANIZER_KEY && given === (await cookieValue(env));
}

async function organizerLogin(request: Request, env: Env) {
  checkTries(request);
  const { key } = (await body(request)) as { key?: unknown };
  if (typeof key !== "string" || !(await sameSecret(key.trim(), env.ORGANIZER_KEY))) wrongTry(request, new HttpError(401, "That isn't the organizer's key"));
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return new Response(null, { status: 204, headers: { "Set-Cookie": `${COOKIE}=${await cookieValue(env)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_DAYS * 86400}${secure}` } });
}

async function assertKeyHeader(request: Request, env: Env) {
  if (!(await sameSecret(request.headers.get("X-Santa-Key") ?? "", env.ORGANIZER_KEY))) throw new HttpError(401, "Wrong key");
}

// --- Wrong tries, per address (as LoginLimit(30) in the backend: 30 per 15 min; per Worker instance, a best effort) ---

const TRIES = 30;
const TRIES_MS = 15 * 60_000;
const tries = new Map<string, { count: number; since: number }>();
const addressOf = (request: Request) => request.headers.get("CF-Connecting-IP") ?? "local";

function checkTries(request: Request) {
  const entry = tries.get(addressOf(request));
  if (!entry || Date.now() - entry.since > TRIES_MS || entry.count < TRIES) return;
  const wait = Math.ceil((entry.since + TRIES_MS - Date.now()) / 60_000);
  throw new HttpError(429, `Too many tries: wait ${wait} min`);
}

function wrongTry(request: Request, error: HttpError): never {
  const address = addressOf(request);
  const entry = tries.get(address);
  if (!entry || Date.now() - entry.since > TRIES_MS) tries.set(address, { count: 1, since: Date.now() });
  else entry.count++;
  throw error;
}

// --- Input, as the backend's Zod checks it --------------------------------------------------------------------------

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    if (data && typeof data === "object") return data as Record<string, unknown>;
  } catch {
    // Said below.
  }
  throw new HttpError(400, "Invalid JSON");
}

function memberName(value: unknown) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name) throw new HttpError(400, "Write a name");
  if (name.length > SANTA_NAME_MAX) throw new HttpError(400, `A name is at most ${SANTA_NAME_MAX} characters`);
  return name;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An optional field: undefined = not given, "" or null = none. */
function optionalField(value: unknown, check: (text: string) => void): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") throw new HttpError(400, "Invalid input");
  const text = value.trim();
  check(text);
  return text || null;
}

const username = (value: unknown) =>
  optionalField(value, (text) => {
    if (text.length > SANTA_USERNAME_MAX) throw new HttpError(400, `A username is at most ${SANTA_USERNAME_MAX} characters`);
  });
const email = (value: unknown) =>
  optionalField(value, (text) => {
    if (text.length > SANTA_EMAIL_MAX || (text && !EMAIL.test(text))) throw new HttpError(400, "That email address doesn't look right");
  });

const now = () => new Date().toISOString();
const noContent = () => new Response(null, { status: 204 });

// --- The organizer (/api/santa) -------------------------------------------------------------------------------------

interface GroupRow {
  id: string;
  code: string;
  assignedAt: string | null;
}

const groupOf = (env: Env) => env.DB.prepare(`SELECT "id", "code", "assignedAt" FROM "SantaGroup" ORDER BY "createdAt" DESC LIMIT 1`).first<GroupRow>();

async function ownGroup(env: Env, id: string) {
  const group = await env.DB.prepare(`SELECT "id", "code", "assignedAt" FROM "SantaGroup" WHERE "id" = ?`).bind(id).first<GroupRow>();
  if (!group) throw new HttpError(404, "Group not found");
  return group;
}

const assertNotDrawn = (group: GroupRow) => {
  if (group.assignedAt) throw new HttpError(409, "The names are drawn: undo the draw first");
};

async function assertNameFree(env: Env, groupId: string, name: string, memberId?: string) {
  const { results } = await env.DB.prepare(`SELECT "id", "name" FROM "SantaMember" WHERE "groupId" = ?`).bind(groupId).all<{ id: string; name: string }>();
  if (results.some((member) => member.id !== memberId && sameName(member.name, name))) throw new HttpError(409, `There is already a ${name} in this group`);
}

async function organizerRoutes(request: Request, env: Env, [id, area, memberId]: string[]): Promise<Response> {
  const method = request.method;

  if (id === undefined) {
    // The organizer's group (made the first time, with them as its first member); "joined" is the bell's, not here.
    if (method === "GET") return Response.json({ group: await groupOf(env), joined: [] });
    if (method === "POST") {
      const had = await groupOf(env);
      if (had) return Response.json({ id: had.id, code: had.code });
      const group = { id: crypto.randomUUID(), code: santaSecret(12) };
      const at = now();
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO "SantaGroup" ("id", "ownerUsername", "name", "code", "createdAt") VALUES (?, ?, '', ?, ?)`).bind(group.id, env.ORGANIZER_USERNAME, group.code, at),
        env.DB.prepare(`INSERT INTO "SantaMember" ("id", "groupId", "name", "username", "token", "isOrganizer", "position", "createdAt") VALUES (?, ?, ?, ?, ?, 1, 0, ?)`).bind(crypto.randomUUID(), group.id, env.ORGANIZER_USERNAME, env.ORGANIZER_USERNAME, santaSecret(), at),
      ]);
      return Response.json(group, { status: 201 });
    }
  }

  const group = await ownGroup(env, id);

  if (area === undefined) {
    if (method === "GET") {
      const { results } = await env.DB.prepare(`SELECT "id", "name", "username", "email", "token", "isOrganizer", "wishlist" FROM "SantaMember" WHERE "groupId" = ? ORDER BY "position", "createdAt"`)
        .bind(group.id)
        .all<{ id: string; name: string; username: string | null; email: string | null; token: string; isOrganizer: number; wishlist: string | null }>();
      return Response.json({ id: group.id, code: group.code, assignedAt: group.assignedAt, members: results.map(({ wishlist, isOrganizer, ...member }) => ({ ...member, isOrganizer: !!isOrganizer, hasWishlist: !!wishlist })) });
    }
    if (method === "DELETE") {
      await env.DB.batch([env.DB.prepare(`UPDATE "SantaMember" SET "drawsId" = NULL WHERE "groupId" = ?`).bind(group.id), env.DB.prepare(`DELETE FROM "SantaMember" WHERE "groupId" = ?`).bind(group.id), env.DB.prepare(`DELETE FROM "SantaGroup" WHERE "id" = ?`).bind(group.id)]);
      return noContent();
    }
  }

  if (area === "members" && memberId === undefined && method === "POST") {
    assertNotDrawn(group);
    const input = await body(request);
    const name = memberName(input.name);
    await assertNameFree(env, group.id, name);
    const last = await env.DB.prepare(`SELECT MAX("position") AS "max", COUNT(*) AS "count" FROM "SantaMember" WHERE "groupId" = ?`).bind(group.id).first<{ max: number | null; count: number }>();
    if ((last?.count ?? 0) >= SANTA_MAX) throw new HttpError(409, `A group holds at most ${SANTA_MAX} people`);
    const member = { id: crypto.randomUUID() };
    await env.DB.prepare(`INSERT INTO "SantaMember" ("id", "groupId", "name", "username", "email", "token", "position", "createdAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(member.id, group.id, name, username(input.username) ?? null, email(input.email) ?? null, santaSecret(), (last?.max ?? 0) + 1, now())
      .run();
    return Response.json(member, { status: 201 });
  }

  if (area === "members" && memberId !== undefined) {
    if (method === "PATCH") {
      // A name, username or email changed: also once the names are drawn (a typo), as nobody's partner changes.
      const input = await body(request);
      const member = await env.DB.prepare(`SELECT "id" FROM "SantaMember" WHERE "id" = ? AND "groupId" = ?`).bind(memberId, group.id).first<{ id: string }>();
      if (!member) throw new HttpError(404, "Person not found");
      const name = input.name === undefined ? undefined : memberName(input.name);
      if (name !== undefined) await assertNameFree(env, group.id, name, member.id);
      const changes: [string, string | null][] = [];
      if (name !== undefined) changes.push(["name", name]);
      const user = username(input.username);
      if (user !== undefined) changes.push(["username", user]);
      const mail = email(input.email);
      if (mail !== undefined) changes.push(["email", mail]);
      if (changes.length) {
        await env.DB.prepare(`UPDATE "SantaMember" SET ${changes.map(([column]) => `"${column}" = ?`).join(", ")} WHERE "id" = ?`)
          .bind(...changes.map(([, value]) => value), member.id)
          .run();
      }
      return noContent();
    }
    if (method === "DELETE") {
      assertNotDrawn(group);
      const { meta } = await env.DB.prepare(`DELETE FROM "SantaMember" WHERE "id" = ? AND "groupId" = ?`).bind(memberId, group.id).run();
      if (meta.changes === 0) throw new HttpError(404, "Person not found");
      return noContent();
    }
  }

  if (area === "assign" && method === "POST") {
    // Draws the names: one circle through everyone, written at once, only if not drawn meanwhile (two clicks draw once).
    assertNotDrawn(group);
    const { results: members } = await env.DB.prepare(`SELECT "id" FROM "SantaMember" WHERE "groupId" = ?`).bind(group.id).all<{ id: string }>();
    if (members.length < SANTA_MIN) throw new HttpError(409, `Add at least ${SANTA_MIN} people first`);
    const pairs = drawPairs(members.map((member) => member.id));
    const assignedAt = now();
    const ours = `(SELECT "assignedAt" FROM "SantaGroup" WHERE "id" = ?) = ?`;
    const [claimed] = await env.DB.batch([
      env.DB.prepare(`UPDATE "SantaGroup" SET "assignedAt" = ? WHERE "id" = ? AND "assignedAt" IS NULL`).bind(assignedAt, group.id),
      env.DB.prepare(`UPDATE "SantaMember" SET "drawsId" = NULL WHERE "groupId" = ? AND ${ours}`).bind(group.id, group.id, assignedAt),
      ...[...pairs].map(([memberId, draws]) => env.DB.prepare(`UPDATE "SantaMember" SET "drawsId" = ? WHERE "id" = ? AND ${ours}`).bind(draws, memberId, group.id, assignedAt)),
    ]);
    if (claimed.meta.changes === 0) throw new HttpError(409, "The names are already drawn");
    return Response.json({ assignedAt });
  }

  if (area === "unassign" && method === "POST") {
    // Takes the draw back, to add or take out someone; the wishlists stay.
    await env.DB.batch([env.DB.prepare(`UPDATE "SantaMember" SET "drawsId" = NULL WHERE "groupId" = ?`).bind(group.id), env.DB.prepare(`UPDATE "SantaGroup" SET "assignedAt" = NULL WHERE "id" = ?`).bind(group.id)]);
    return noContent();
  }

  throw new HttpError(404, "No such endpoint");
}

// --- The links, no login (/api/santa-link) --------------------------------------------------------------------------

async function memberByToken(request: Request, env: Env, token: string) {
  checkTries(request);
  const member = await env.DB.prepare(
    `SELECT m."id", m."groupId", m."name", m."wishlist", g."assignedAt", d."name" AS "drawsName", d."wishlist" AS "drawsWishlist"
     FROM "SantaMember" m JOIN "SantaGroup" g ON g."id" = m."groupId" LEFT JOIN "SantaMember" d ON d."id" = m."drawsId" WHERE m."token" = ?`,
  )
    .bind(token)
    .first<{ id: string; groupId: string; name: string; wishlist: string | null; assignedAt: string | null; drawsName: string | null; drawsWishlist: string | null }>();
  return member ?? wrongTry(request, new HttpError(404, "This link doesn't lead to anyone: ask your organizer for yours"));
}

async function groupByCode(request: Request, env: Env, code: string) {
  checkTries(request);
  const group = await env.DB.prepare(`SELECT "id", "assignedAt" FROM "SantaGroup" WHERE "code" = ?`).bind(code).first<{ id: string; assignedAt: string | null }>();
  return group ?? wrongTry(request, new HttpError(404, "This group link doesn't lead anywhere: ask your organizer for it again"));
}

async function linkRoutes(request: Request, env: Env, [area, secret, action]: string[]): Promise<Response> {
  const method = request.method;

  if (area === "me" && secret && action === undefined && method === "GET") {
    // Their page: what they wrote, once drawn whom they draw and what that person would like, and everyone else's
    // wishlists with no names and in no one's order.
    const member = await memberByToken(request, env, secret);
    const { results } = await env.DB.prepare(`SELECT "wishlist" FROM "SantaMember" WHERE "groupId" = ? AND "id" <> ? AND "wishlist" IS NOT NULL`).bind(member.groupId, member.id).all<{ wishlist: string }>();
    return Response.json({
      group: { assignedAt: member.assignedAt },
      me: { name: member.name, wishlist: member.wishlist ?? "" },
      draws: member.assignedAt && member.drawsName !== null ? { name: member.drawsName, wishlist: member.drawsWishlist ?? "" } : null,
      others: results.map((row) => row.wishlist).sort((a, b) => a.localeCompare(b)),
    });
  }

  if (area === "me" && secret && action === "wishlist" && method === "PUT") {
    const member = await memberByToken(request, env, secret);
    const input = await body(request);
    if (typeof input.wishlist !== "string") throw new HttpError(400, "Invalid input");
    const wishlist = input.wishlist.trim();
    if (wishlist.length > SANTA_WISHLIST_MAX) throw new HttpError(400, `At most ${SANTA_WISHLIST_MAX} characters`);
    await env.DB.prepare(`UPDATE "SantaMember" SET "wishlist" = ? WHERE "id" = ?`).bind(wishlist || null, member.id).run();
    return noContent();
  }

  if (area === "group" && secret && action === undefined && method === "GET") {
    // The group's link: who organizes it only, so the other names aren't shown to whoever has it.
    const group = await groupByCode(request, env, secret);
    const organizer = await env.DB.prepare(`SELECT "name" FROM "SantaMember" WHERE "groupId" = ? AND "isOrganizer" = 1 LIMIT 1`).bind(group.id).first<{ name: string }>();
    return Response.json({ organizer: organizer?.name ?? null, assignedAt: group.assignedAt });
  }

  if (area === "group" && secret && action === "who" && method === "POST") {
    // A name typed on the group's link: that member's own link.
    const group = await groupByCode(request, env, secret);
    const input = await body(request);
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name) throw new HttpError(400, "Write your name");
    if (name.length > SANTA_NAME_MAX) throw new HttpError(400, `A name is at most ${SANTA_NAME_MAX} characters`);
    const { results } = await env.DB.prepare(`SELECT "name", "token" FROM "SantaMember" WHERE "groupId" = ?`).bind(group.id).all<{ name: string; token: string }>();
    const member = results.find((row) => sameName(row.name, name));
    if (!member) wrongTry(request, new HttpError(404, "That name isn't in this group: write it as your organizer did"));
    return Response.json({ token: member.token });
  }

  throw new HttpError(404, "No such endpoint");
}

// --- The move into Donegeon's own database --------------------------------------------------------------------------

/** When the groups were brought into Donegeon's own database; null = not yet. */
const movedAt = async (env: Env) => (await env.DB.prepare(`SELECT "value" FROM "Meta" WHERE "key" = 'moved'`).first<{ value: string }>())?.value ?? null;

/** Everything, for Donegeon's server to bring in (backend/src/lib/santaImport.ts, SantaExport). */
async function exportAll(request: Request, env: Env) {
  await assertKeyHeader(request, env);
  const [groups, members] = await env.DB.batch([
    env.DB.prepare(`SELECT "id", "code", "name", "assignedAt", "createdAt" FROM "SantaGroup" ORDER BY "createdAt"`),
    env.DB.prepare(`SELECT "id", "groupId", "name", "username", "email", "token", "wishlist", "drawsId", "isOrganizer", "position", "createdAt" FROM "SantaMember" ORDER BY "position", "createdAt"`),
  ]);
  type MemberRow = { id: string; groupId: string; isOrganizer: number } & Record<string, unknown>;
  const all = members.results as MemberRow[];
  return Response.json({
    moved: !!(await movedAt(env)),
    ownerUsername: env.ORGANIZER_USERNAME,
    groups: (groups.results as { id: string }[]).map((group) => ({
      ...group,
      members: all.filter((member) => member.groupId === group.id).map(({ groupId: _group, isOrganizer, ...member }) => ({ ...member, isOrganizer: !!isOrganizer })),
    })),
  });
}
