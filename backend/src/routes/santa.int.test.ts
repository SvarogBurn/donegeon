import "dotenv/config";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { closeSessions } from "../lib/sessions.js";

/*
 * Secret Santa against the real database: only the organizer sees or changes a group, the draw pairs everyone with
 * someone else, and the links work with no login. Every user made here is called "uitestint…" and removed at the end
 * (their groups with them).
 */

let server: Server;
let base: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: { startsWith: "uitestint" } } });
  await Promise.all([prisma.$disconnect(), closeSessions()]);
  await new Promise((resolve) => server.close(resolve));
});

/** A caller with a cookie of its own; `login` false = someone who only has a link. */
async function person(login = true) {
  let cookie = "";
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      headers: { "X-Local-Date": "2026-12-01", Cookie: cookie, ...(body !== undefined && { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const username = `uitestint${Math.random().toString(36).slice(2, 10)}`;
  if (login) await call("POST", "/auth/signup", { username, password: "password123" });
  return { call, username };
}

type Member = { id: string; name: string; token: string; isOrganizer: boolean; hasWishlist: boolean };

/** The organizer's group (they are its first member, renamed names[0]) with the other names in it. */
async function groupOf(organizer: Awaited<ReturnType<typeof person>>, names: string[]) {
  const made = await organizer.call("POST", "/santa");
  expect(made.status).toBe(201);
  const id = made.body.id as string;
  const first = (await organizer.call("GET", `/santa/${id}`)).body.members[0] as Member;
  expect((await organizer.call("PATCH", `/santa/${id}/members/${first.id}`, { name: names[0] })).status).toBe(204);
  for (const name of names.slice(1)) expect((await organizer.call("POST", `/santa/${id}/members`, { name })).status).toBe(201);
  const page = (await organizer.call("GET", `/santa/${id}`)).body as { code: string; members: Member[] };
  return { id, ...page };
}

describe("secret santa", () => {
  it("each account has one group, made the first time with them in it by their username", async () => {
    const organizer = await person();
    expect((await organizer.call("GET", "/santa")).body).toEqual({ group: null, joined: [] });
    const made = await organizer.call("POST", "/santa");
    expect(made.status).toBe(201);
    const again = await organizer.call("POST", "/santa");
    expect(again).toEqual({ status: 200, body: made.body });
    expect((await organizer.call("GET", "/santa")).body).toMatchObject({ group: made.body, joined: [{ name: organizer.username, own: true }] });
    const page = (await organizer.call("GET", `/santa/${made.body.id}`)).body;
    expect(page.members).toEqual([expect.objectContaining({ name: organizer.username, username: organizer.username, isOrganizer: true })]);
  });

  it("only the organizer sees or changes a group", async () => {
    const organizer = await person();
    const other = await person();
    const group = await groupOf(organizer, ["Ana", "Bo"]);
    expect(group.members[0]).toMatchObject({ name: "Ana", isOrganizer: true });
    expect((await other.call("GET", `/santa/${group.id}`)).status).toBe(404);
    expect((await other.call("POST", `/santa/${group.id}/members`, { name: "Cy" })).status).toBe(404);
    expect((await other.call("POST", `/santa/${group.id}/assign`)).status).toBe(404);
    expect((await other.call("DELETE", `/santa/${group.id}`)).status).toBe(404);
    expect((await (await person(false)).call("GET", "/santa")).status).toBe(401);
  });

  it("refuses a name twice, whatever the case, and a bad email", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana"]);
    expect((await organizer.call("POST", `/santa/${group.id}/members`, { name: " ana " })).status).toBe(409);
    expect((await organizer.call("POST", `/santa/${group.id}/members`, { name: "Bo", email: "nope" })).status).toBe(400);
    expect((await organizer.call("POST", `/santa/${group.id}/members`, { name: "Bo", email: "bo@example.com", username: "" })).status).toBe(201);
  });

  it("draws one partner each, never yourself, and only with three or more", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo"]);
    expect((await organizer.call("POST", `/santa/${group.id}/assign`)).status).toBe(409);
    expect((await organizer.call("POST", `/santa/${group.id}/members`, { name: "Cy" })).status).toBe(201);
    expect((await organizer.call("POST", `/santa/${group.id}/assign`)).status).toBe(200);
    expect((await organizer.call("POST", `/santa/${group.id}/assign`)).status).toBe(409);
    // Drawn: nobody can be added or taken out, but a name can be corrected.
    expect((await organizer.call("POST", `/santa/${group.id}/members`, { name: "Di" })).status).toBe(409);
    const members = (await organizer.call("GET", `/santa/${group.id}`)).body.members as Member[];
    expect((await organizer.call("DELETE", `/santa/${group.id}/members/${members[1].id}`)).status).toBe(409);
    expect((await organizer.call("PATCH", `/santa/${group.id}/members/${members[1].id}`, { name: "Bob" })).status).toBe(204);
    // The organizer's page never says who has whom.
    expect(JSON.stringify(members)).not.toMatch(/draws/);

    const link = await person(false);
    const drawn = new Set<string>();
    for (const member of members) {
      const page = (await link.call("GET", `/santa-link/me/${member.token}`)).body;
      const own = member.name === "Bo" ? "Bob" : member.name;
      expect(page.me.name).toBe(own);
      expect(page.draws.name).not.toBe(own);
      drawn.add(page.draws.name);
    }
    expect(drawn.size).toBe(3);

    // Undone, the group can change again.
    expect((await organizer.call("POST", `/santa/${group.id}/unassign`)).status).toBe(204);
    expect((await link.call("GET", `/santa-link/me/${members[0].token}`)).body.draws).toBeNull();
    expect((await organizer.call("POST", `/santa/${group.id}/members`, { name: "Di" })).status).toBe(201);
  });

  it("a wishlist written on one's own link is read by whoever draws them", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    await organizer.call("POST", `/santa/${group.id}/assign`);
    const link = await person(false);
    const [ana] = group.members;
    expect((await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "A dragon in a teacup" })).status).toBe(204);
    const pages = await Promise.all(group.members.map(async (member) => (await link.call("GET", `/santa-link/me/${member.token}`)).body));
    const santa = pages.find((page) => page.draws.name === "Ana");
    expect(santa.draws.wishlist).toBe("A dragon in a teacup");
    expect((await organizer.call("GET", `/santa/${group.id}`)).body.members[0].hasWishlist).toBe(true);
  });

  it("whoever draws someone is told when their wishlist changed since they last looked, until they close the note", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    const link = await person(false);
    const [ana] = group.members;
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "Socks" });
    await organizer.call("POST", `/santa/${group.id}/assign`);
    const pages = await Promise.all(group.members.map(async (member) => ({ member, page: (await link.call("GET", `/santa-link/me/${member.token}`)).body })));
    const santa = pages.find(({ page }) => page.draws.name === "Ana")!.member;
    const look = async () => (await link.call("GET", `/santa-link/me/${santa.token}`)).body.draws;

    // The first look after the draw is only noted; nothing changed since.
    expect((await look()).before).toBeUndefined();
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "A dragon in a teacup" });
    expect(await look()).toMatchObject({ wishlist: "A dragon in a teacup", before: "Socks" });
    // Still there until closed.
    expect((await look()).before).toBe("Socks");
    expect((await link.call("POST", `/santa-link/me/${santa.token}/seen`, { wishlist: "A dragon in a teacup" })).status).toBe(204);
    expect((await look()).before).toBeUndefined();

    // Taken away: before is what it said.
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "" });
    expect(await look()).toMatchObject({ wishlist: "", before: "A dragon in a teacup" });
  });

  it("a member's own page shows everyone else's wishlist, with no names", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    const link = await person(false);
    const [ana, bo, cy] = group.members;
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "Zebras" });
    await link.call("PUT", `/santa-link/me/${bo.token}/wishlist`, { wishlist: "A frog knight" });
    const page = (await link.call("GET", `/santa-link/me/${ana.token}`)).body;
    expect(page.others).toEqual(["A frog knight"]);
    expect((await link.call("GET", `/santa-link/me/${cy.token}`)).body.others).toEqual(["A frog knight", "Zebras"]);
    expect(JSON.stringify(page)).not.toMatch(/Bo/);
  });

  it("the group's link gives a member's own link for their name, whatever the case", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    const link = await person(false);
    expect((await link.call("GET", `/santa-link/group/${group.code}`)).body).toEqual({ organizer: "Ana", assignedAt: null });
    const who = await link.call("POST", `/santa-link/group/${group.code}/who`, { name: "  bo " });
    expect(who.body.token).toBe(group.members[1].token);
    expect((await link.call("POST", `/santa-link/group/${group.code}/who`, { name: "Zed" })).status).toBe(404);
    expect((await link.call("GET", "/santa-link/me/nobody")).status).toBe(404);
  });

  it("a member with the account's username finds the group among their own", async () => {
    const organizer = await person();
    const member = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    await organizer.call("PATCH", `/santa/${group.id}/members/${group.members[2].id}`, { username: member.username.toUpperCase() });
    await organizer.call("POST", `/santa/${group.id}/assign`);
    const joined = (await member.call("GET", "/santa")).body.joined;
    expect(joined).toHaveLength(1);
    expect(joined[0]).toMatchObject({ name: "Cy", organizer: "Ana", own: false, token: group.members[2].token });
    expect(["Ana", "Bo"]).toContain(joined[0].draws);
    expect((await member.call("GET", "/santa")).body.group).toBeNull();
    // The organizer is in their own group too, by their username.
    expect((await organizer.call("GET", "/santa")).body).toMatchObject({ group: { id: group.id, code: group.code }, joined: [{ name: "Ana", own: true }] });
  });

  it("a logged-in member puts their own page on their profile, once, and nobody takes it after", async () => {
    const organizer = await person();
    const member = await person();
    const other = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    const bo = group.members[1];
    const link = await person(false);
    expect((await link.call("GET", `/santa-link/me/${bo.token}`)).body.me.onAccount).toBe(false);
    expect((await member.call("POST", `/santa/claim/${bo.token}`)).status).toBe(204);
    expect((await member.call("POST", `/santa/claim/${bo.token}`)).status).toBe(204);
    expect((await link.call("GET", `/santa-link/me/${bo.token}`)).body.me.onAccount).toBe(true);
    expect((await member.call("GET", "/santa")).body.joined).toMatchObject([{ name: "Bo", token: bo.token }]);
    expect((await other.call("POST", `/santa/claim/${bo.token}`)).status).toBe(409);
    expect((await other.call("POST", "/santa/claim/nobody")).status).toBe(404);
  });
});
