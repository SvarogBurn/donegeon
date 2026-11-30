import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ groups: [] as { id: string }[], members: [] as { id: string }[], updates: 0 }));
const tx = vi.hoisted(() => ({
  santaGroup: { create: vi.fn<(args: { data: { id: string } }) => Promise<void>>(async ({ data }) => void db.groups.push(data)) },
  santaMember: {
    createMany: vi.fn<(args: { data: { id: string }[] }) => Promise<void>>(async ({ data }) => void db.members.push(...data)),
    update: vi.fn<() => Promise<void>>(async () => void db.updates++),
  },
}));
vi.mock("./prisma.js", () => ({
  prisma: {
    user: { findMany: vi.fn<() => Promise<{ id: string; username: string }[]>>(async () => [{ id: "here-reo", username: "reo" }]) },
    santaGroup: { findMany: vi.fn<() => Promise<unknown[]>>(async () => []) },
    santaMember: { findMany: vi.fn<() => Promise<unknown[]>>(async () => []) },
    $transaction: vi.fn<(run: (t: typeof tx) => Promise<void>) => Promise<void>>(async (run) => run(tx)),
  },
}));

const { importSanta, planSantaImport, resetSantaImport } = await import("./santaImport.js");

const here = () => ({ users: new Map([["reo", "here-reo"]]), groupIds: new Set<string>(), codes: new Set<string>(), tokens: new Set<string>(), memberIds: new Set<string>() });
const group = (id: string) => ({ id, code: `code-${id}`, members: [{ id: `${id}-m1`, token: `${id}-t1` }] });

describe("planSantaImport", () => {
  it("adds a group under the account of the same username", () => {
    expect(planSantaImport([group("g1")], "reo", here())).toEqual([{ groupId: "g1", action: "add", ownerId: "here-reo" }]);
  });

  it("takes a group already here as brought in", () => {
    const there = here();
    there.groupIds.add("g1");
    expect(planSantaImport([group("g1")], "reo", there)).toEqual([{ groupId: "g1", action: "already" }]);
  });

  it("leaves out a group without its owner here, or whose links are taken", () => {
    expect(planSantaImport([group("g1")], "nobody", here())[0].action).toBe("skip");
    const there = here();
    there.codes.add("code-g2");
    there.tokens.add("g3-t1");
    expect(planSantaImport([group("g2"), group("g3")], "reo", there).map((step) => step.action)).toEqual(["skip", "skip"]);
  });
});

describe("importSanta", () => {
  const member = (id: string, drawsId: string | null) => ({ id, name: id, username: null, email: null, token: `t-${id}`, wishlist: "socks", drawsId, isOrganizer: false, position: 0, createdAt: "2026-11-30T18:00:00.000Z" });
  const exported = { moved: false, ownerUsername: "reo", groups: [{ id: "g1", code: "c1", name: "", assignedAt: "2026-11-30T19:00:00.000Z", createdAt: "2026-11-30T18:00:00.000Z", members: [member("a", "b"), member("b", "c"), member("c", "a")] }] };
  let calls: { url: string; method: string }[];

  beforeEach(() => {
    resetSantaImport();
    Object.assign(db, { groups: [], members: [], updates: 0 });
    process.env.SANTA_IMPORT_FROM = "https://santa.example/";
    process.env.SANTA_IMPORT_KEY = "key";
    calls = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url, init) => {
        calls.push({ url, method: init?.method ?? "GET" });
        return url.endsWith("/api/santa-export") ? Response.json(exported) : new Response(null, { status: 204 });
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SANTA_IMPORT_FROM;
  });

  it("brings the group in with its members, then the draws, then tells the Worker; once", async () => {
    await importSanta();
    expect(db.groups).toEqual([expect.objectContaining({ id: "g1", ownerId: "here-reo", code: "c1" })]);
    expect(db.members.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(db.members.every((m) => !("drawsId" in m))).toBe(true);
    expect(db.updates).toBe(3);
    expect(calls).toEqual([
      { url: "https://santa.example/api/santa-export", method: "GET" },
      { url: "https://santa.example/api/santa-moved", method: "POST" },
    ]);
    await importSanta();
    expect(calls).toHaveLength(2);
  });

  it("does nothing once the Worker says it has moved, nor when it isn't set up", async () => {
    exported.moved = true;
    await importSanta();
    expect(db.groups).toHaveLength(0);
    expect(calls).toHaveLength(1);
    exported.moved = false;
    resetSantaImport();
    delete process.env.SANTA_IMPORT_FROM;
    await importSanta();
    expect(calls).toHaveLength(1);
  });
});
