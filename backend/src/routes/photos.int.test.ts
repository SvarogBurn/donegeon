import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OPENS_SEALED_HEADER } from "../../../shared/constants.js";
import { createApp } from "../app.js";
import { purgePhotos, UNUSED_PHOTO_MS } from "../lib/photos.js";
import { photoKey, usePhotoStore, type PhotoStore } from "../lib/photoStore.js";
import { prisma } from "../lib/prisma.js";
import { closeSessions } from "../lib/sessions.js";

/*
 * Photos in notes against the real database, their bytes in a store kept in memory. Every user made here is called
 * "uitestint…" and removed at the end.
 */

const TODAY = "2026-11-30";
let server: Server;
let base: string;
const kept = new Map<string, Buffer>();
const memory: PhotoStore = {
  put: async (key, bytes) => void kept.set(key, bytes),
  get: async (key) => kept.get(key) ?? null,
  has: async (key) => kept.has(key),
  remove: async (key) => void kept.delete(key),
};

beforeAll(async () => {
  usePhotoStore(memory);
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: { startsWith: "uitestint" } } });
  await Promise.all([prisma.$disconnect(), closeSessions()]);
  await new Promise((resolve) => server.close(resolve));
  usePhotoStore(null);
});

async function user() {
  let cookie = "";
  const call = async (method: string, path: string, body?: unknown) => {
    const bytes = body instanceof Uint8Array;
    const res = await fetch(base + path, {
      method,
      headers: { "X-Local-Date": TODAY, Cookie: cookie, [OPENS_SEALED_HEADER]: "1", ...(body !== undefined && { "Content-Type": bytes ? "image/webp" : "application/json" }) },
      body: body === undefined ? undefined : bytes ? body : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const type = res.headers.get("content-type") ?? "";
    return { status: res.status, body: type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  const username = `uitestint${Math.random().toString(36).slice(2, 10)}`;
  const me = await call("POST", "/auth/signup", { username, password: "password123" });
  return { call, id: me.body.user.id as string };
}

const PIXELS = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
const send = (call: Awaited<ReturnType<typeof user>>["call"], photoId: string, owner: string, extra = "") =>
  call("PUT", `/photos/${photoId}?owner=${owner}&type=image/webp&w=40&h=30${extra}`, PIXELS);

describe("a photo the store lost", () => {
  it("is listed by /photos/check, and sending it again puts it back", async () => {
    const { call, id } = await user();
    const note = (await call("POST", "/notes", { text: "" })).body.note;
    const photoId = randomUUID();
    const other = randomUUID();
    expect((await send(call, photoId, `note:${note.id}`)).status).toBe(201);
    expect((await call("POST", "/photos/check", { ids: [photoId, other] })).body).toEqual({ missing: [] });
    // The host's disk wiped.
    kept.delete(photoKey(id, photoId));
    expect((await call("POST", "/photos/check", { ids: [photoId, other] })).body).toEqual({ missing: [{ id: photoId, owner: `note:${note.id}` }] });
    expect((await send(call, photoId, `note:${note.id}`)).status).toBe(200);
    expect(kept.get(photoKey(id, photoId))).toEqual(Buffer.from(PIXELS));
    expect((await call("POST", "/photos/check", { ids: [photoId] })).body).toEqual({ missing: [] });
  });

  it("isn't another account's to check", async () => {
    const a = await user();
    const b = await user();
    const note = (await a.call("POST", "/notes", { text: "" })).body.note;
    const photoId = randomUUID();
    await send(a.call, photoId, `note:${note.id}`);
    kept.delete(photoKey(a.id, photoId));
    expect((await b.call("POST", "/photos/check", { ids: [photoId] })).body).toEqual({ missing: [] });
  });
});

describe("a photo sent", () => {
  it("is kept, sent back only to its account, and sending it again is no error", async () => {
    const { call, id } = await user();
    const note = (await call("POST", "/notes", { text: "" })).body.note;
    const photoId = randomUUID();
    const first = await send(call, photoId, `note:${note.id}`);
    expect(first.status).toBe(201);
    expect(first.body.photo).toMatchObject({ owner: `note:${note.id}`, bytes: PIXELS.length, width: 40, height: 30, sealed: false });
    expect(first.body.photo.unusedSince).not.toBeNull();
    expect((await send(call, photoId, `note:${note.id}`)).status).toBe(200);
    expect(kept.get(photoKey(id, photoId))).toEqual(Buffer.from(PIXELS));

    const back = await call("GET", `/photos/${photoId}`);
    expect(back.status).toBe(200);
    expect([...back.body]).toEqual([...PIXELS]);

    const other = await user();
    expect((await other.call("GET", `/photos/${photoId}`)).status).toBe(404);
    expect((await send(other.call, photoId, `note:${note.id}`)).status).toBe(409);
  });

  it("refuses what isn't a photo of a note or a task", async () => {
    const { call } = await user();
    expect((await call("PUT", `/photos/${randomUUID()}?owner=list:${randomUUID()}&type=image/webp&w=1&h=1`, PIXELS)).status).toBe(400);
    expect((await call("PUT", `/photos/${randomUUID()}?owner=note:${randomUUID()}&type=text/html&w=1&h=1`, PIXELS)).status).toBe(400);
  });

  it("refuses a sealed photo while the account has no notes key", async () => {
    const { call } = await user();
    expect((await send(call, randomUUID(), `note:${randomUUID()}`, "&sealed=1")).status).toBe(409);
  });
});

describe("a note naming its photos", () => {
  it("claims them, and stamps the ones it no longer names", async () => {
    const { call } = await user();
    const [a, b] = [randomUUID(), randomUUID()];
    const note = (await call("POST", "/notes", { text: "" })).body.note;
    await send(call, a, `note:${note.id}`);
    await send(call, b, `note:${note.id}`);
    await call("PATCH", `/notes/${note.id}`, { text: "two photos", photoIds: [a, b] });
    expect(await prisma.photo.count({ where: { id: { in: [a, b] }, unusedSince: null } })).toBe(2);

    await call("PATCH", `/notes/${note.id}`, { text: "one photo", photoIds: [a] });
    expect((await prisma.photo.findUniqueOrThrow({ where: { id: a } })).unusedSince).toBeNull();
    expect((await prisma.photo.findUniqueOrThrow({ where: { id: b } })).unusedSince).not.toBeNull();
  });

  it("works for a task's note too", async () => {
    const { call } = await user();
    const task = (await call("POST", "/tasks", { title: "With a photo" })).body.task;
    const photoId = randomUUID();
    await send(call, photoId, `task:${task.id}`);
    expect((await call("PATCH", `/tasks/${task.id}`, { notes: "a photo", photoIds: [photoId] })).status).toBe(200);
    expect((await prisma.photo.findUniqueOrThrow({ where: { id: photoId } })).unusedSince).toBeNull();
  });
});

describe("purging photos", () => {
  it("removes those unused for long, and those whose note is gone", async () => {
    const { call, id } = await user();
    const note = (await call("POST", "/notes", { text: "" })).body.note;
    const [old, fresh, orphan] = [randomUUID(), randomUUID(), randomUUID()];
    await send(call, old, `note:${note.id}`);
    await send(call, fresh, `note:${note.id}`);
    await send(call, orphan, `note:${randomUUID()}`);
    await prisma.photo.update({ where: { id: old }, data: { unusedSince: new Date(Date.now() - UNUSED_PHOTO_MS - 1000) } });
    await purgePhotos();
    const left = (await prisma.photo.findMany({ where: { userId: id } })).map((photo) => photo.id);
    expect(left).toEqual([fresh]);
    expect(kept.has(photoKey(id, old))).toBe(false);
    expect(kept.has(photoKey(id, orphan))).toBe(false);
  });
});
