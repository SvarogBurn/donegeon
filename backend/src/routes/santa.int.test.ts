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
    const wishes = (others: { wishlist: string }[]) => others.map((other) => other.wishlist);
    expect(wishes(page.others)).toEqual(["A frog knight"]);
    expect(wishes((await link.call("GET", `/santa-link/me/${cy.token}`)).body.others)).toEqual(["A frog knight", "Zebras"]);
    expect(JSON.stringify(page)).not.toMatch(/Bo/);
  });

  /** The key of `wishlist` on `token`'s own page, to ask for it by. */
  async function keyOf(link: Awaited<ReturnType<typeof person>>, token: string, wishlist: string) {
    const others = (await link.call("GET", `/santa-link/me/${token}`)).body.others as { id: string; wishlist: string; mine: boolean; taken: boolean }[];
    return others.find((other) => other.wishlist === wishlist)!;
  }

  it("whoever asks first for a wishlist draws its writer; later askers are told it's taken", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy", "Di"]);
    const link = await person(false);
    const [ana, bo, cy] = group.members;
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "A dragon in a teacup" });

    const forBo = await keyOf(link, bo.token, "A dragon in a teacup");
    expect(forBo).toMatchObject({ mine: false, taken: false });
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: forBo.id })).body).toEqual({ taken: false });
    const forCy = await keyOf(link, cy.token, "A dragon in a teacup");
    // Each page has its own key, so none of them is a member's id.
    expect(forCy.id).not.toBe(forBo.id);
    expect(group.members.map((member) => member.id)).not.toContain(forCy.id);
    expect(forCy).toMatchObject({ mine: false, taken: true });
    expect((await link.call("PUT", `/santa-link/me/${cy.token}/want`, { id: forCy.id })).body).toEqual({ taken: true });
    expect(await keyOf(link, cy.token, "A dragon in a teacup")).toMatchObject({ mine: true, taken: true });
    // Asking again keeps Bo's place.
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: forBo.id })).body).toEqual({ taken: false });
    expect(await keyOf(link, bo.token, "A dragon in a teacup")).toMatchObject({ mine: true, taken: false });

    expect((await organizer.call("POST", `/santa/${group.id}/assign`)).status).toBe(200);
    expect((await link.call("GET", `/santa-link/me/${bo.token}`)).body.draws.name).toBe("Ana");
    expect((await link.call("GET", `/santa-link/me/${cy.token}`)).body.draws.name).not.toBe("Ana");
    // Once drawn, no more asking.
    expect((await link.call("PUT", `/santa-link/me/${cy.token}/want`, { id: null })).status).toBe(409);
  });

  it("taking a wish back lets the next one who asked draw that person", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    const link = await person(false);
    const [ana, bo, cy] = group.members;
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "Zebras" });
    await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: (await keyOf(link, bo.token, "Zebras")).id });
    await link.call("PUT", `/santa-link/me/${cy.token}/want`, { id: (await keyOf(link, cy.token, "Zebras")).id });
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: null })).body).toEqual({ taken: false });
    expect(await keyOf(link, cy.token, "Zebras")).toMatchObject({ mine: true, taken: false });
    expect((await link.call("GET", `/santa-link/me/${cy.token}`)).body.me.wants).toEqual({ wishlist: "Zebras", taken: false });
    // The wishlist emptied: still asked for.
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "" });
    expect((await link.call("GET", `/santa-link/me/${cy.token}`)).body.me.wants).toEqual({ wishlist: "", taken: false });
    await organizer.call("POST", `/santa/${group.id}/assign`);
    expect((await link.call("GET", `/santa-link/me/${cy.token}`)).body.draws.name).toBe("Ana");
  });

  it("a wish is only for someone else's wishlist on this page", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    const link = await person(false);
    const [ana, bo] = group.members;
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "Zebras" });
    const forBo = await keyOf(link, bo.token, "Zebras");
    // Another page's key, a member's id, nonsense: none of them is a wishlist here.
    expect((await link.call("PUT", `/santa-link/me/${group.members[2].token}/want`, { id: forBo.id })).status).toBe(404);
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: ana.id })).status).toBe(404);
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: "nope" })).status).toBe(404);
  });

  it("the organizer's pairs and exclusions are kept by every draw", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy", "Di", "Ed"]);
    const link = await person(false);
    const [ana, bo, cy, di, ed] = group.members;
    const rules = (member: Member, body: unknown) => organizer.call("PATCH", `/santa/${group.id}/members/${member.id}/rules`, body);
    expect((await rules(ana, { pairedId: bo.id })).status).toBe(204);
    expect((await rules(cy, { excludes: [di.id, ed.id] })).status).toBe(204);
    const page = (await organizer.call("GET", `/santa/${group.id}`)).body as { members: Array<Member & { pairedId: string | null; excludes: string[] }> };
    expect(page.members.find((member) => member.id === ana.id)).toMatchObject({ pairedId: bo.id, excludes: [] });
    expect(page.members.find((member) => member.id === cy.id)?.excludes.sort()).toEqual([di.id, ed.id].sort());
    // The members never learn of the organizer's rules: Bo, set for Ana, is free to ask for on Cy's page.
    await link.call("PUT", `/santa-link/me/${bo.token}/wishlist`, { wishlist: "Socks" });
    const forCy = await keyOf(link, cy.token, "Socks");
    expect(forCy).toMatchObject({ taken: false });
    expect((await link.call("PUT", `/santa-link/me/${cy.token}/want`, { id: forCy.id })).body).toEqual({ taken: false });
    expect(await keyOf(link, cy.token, "Socks")).toMatchObject({ mine: true, taken: false });
    expect(JSON.stringify((await link.call("GET", `/santa-link/me/${cy.token}`)).body)).not.toMatch(/paired|exclu/i);

    for (let round = 0; round < 5; round++) {
      expect((await organizer.call("POST", `/santa/${group.id}/assign`)).status).toBe(200);
      expect((await link.call("GET", `/santa-link/me/${ana.token}`)).body.draws.name).toBe("Bo");
      expect(["Ana", "Bo"]).toContain((await link.call("GET", `/santa-link/me/${cy.token}`)).body.draws.name);
      // Drawn: the rules stay as they are.
      expect((await rules(ana, { pairedId: null })).status).toBe(409);
      expect((await organizer.call("PATCH", `/santa/${group.id}`, { wishPicks: false })).status).toBe(409);
      expect((await organizer.call("POST", `/santa/${group.id}/unassign`)).status).toBe(204);
    }
    // Taken out, they leave no rules behind.
    expect((await organizer.call("DELETE", `/santa/${group.id}/members/${di.id}`)).status).toBe(204);
    expect((await organizer.call("GET", `/santa/${group.id}`)).body.members.find((member: Member) => member.id === cy.id).excludes).toEqual([ed.id]);
  });

  it("refuses pairs and exclusions that can't be kept", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy", "Di"]);
    const [ana, bo, cy, di] = group.members;
    const rules = (member: Member, body: unknown) => organizer.call("PATCH", `/santa/${group.id}/members/${member.id}/rules`, body);
    expect((await rules(ana, { pairedId: ana.id })).status).toBe(400);
    expect((await rules(ana, { excludes: [ana.id] })).status).toBe(400);
    expect((await rules(ana, { pairedId: "nope" })).status).toBe(404);
    expect((await rules(ana, { pairedId: bo.id, excludes: [bo.id] })).status).toBe(409);
    expect((await rules(ana, { pairedId: bo.id })).status).toBe(204);
    // Bo is Ana's already.
    expect((await rules(cy, { pairedId: bo.id })).status).toBe(409);
    // Bo → Ana would leave Cy and Di to each other only.
    expect((await rules(bo, { pairedId: ana.id })).status).toBe(409);
    // Ana excluding everyone but Bo is fine (she draws Bo); Di excluding everyone is not.
    expect((await rules(ana, { excludes: [cy.id, di.id] })).status).toBe(204);
    expect((await rules(di, { excludes: [ana.id, bo.id, cy.id] })).status).toBe(409);
    // A group of others can't change this one's people.
    const other = await groupOf(await person(), ["Eve", "Fay", "Gus"]);
    expect((await rules(ana, { excludes: [other.members[1].id] })).status).toBe(404);
  });

  it("with the organizer's switch off, nobody can ask to draw a wishlist, and old asks don't count", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy", "Di"]);
    const link = await person(false);
    const [ana, bo] = group.members;
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "Zebras" });
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: (await keyOf(link, bo.token, "Zebras")).id })).status).toBe(200);
    expect((await organizer.call("PATCH", `/santa/${group.id}`, { wishPicks: false })).status).toBe(204);
    expect((await organizer.call("GET", `/santa/${group.id}`)).body.wishPicks).toBe(false);
    expect((await link.call("GET", `/santa-link/me/${bo.token}`)).body.group.wishPicks).toBe(false);
    const forCy = await keyOf(link, group.members[2].token, "Zebras");
    expect((await link.call("PUT", `/santa-link/me/${group.members[2].token}/want`, { id: forCy.id })).status).toBe(409);
    // Taking one back still works.
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: null })).status).toBe(200);
    expect((await organizer.call("PATCH", `/santa/${group.id}`, { wishPicks: true })).status).toBe(204);
  });

  it("a group draws at first; the organizer picks one or more kinds of gift, any time", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    const link = await person(false);
    const [ana] = group.members;
    expect((await organizer.call("GET", `/santa/${group.id}`)).body).toMatchObject({ gifts: ["draw"], wishlists: true });
    expect((await link.call("GET", `/santa-link/me/${ana.token}`)).body.group).toMatchObject({ gifts: ["draw"], wishlists: true });
    expect((await organizer.call("PATCH", `/santa/${group.id}`, { gifts: [] })).status).toBe(400);
    expect((await organizer.call("PATCH", `/santa/${group.id}`, { gifts: ["paint"] })).status).toBe(400);
    // Kept in their own order, each once.
    expect((await organizer.call("PATCH", `/santa/${group.id}`, { gifts: ["buy", "write", "buy"] })).status).toBe(204);
    expect((await link.call("GET", `/santa-link/me/${ana.token}`)).body.group.gifts).toEqual(["write", "buy"]);
    // Drawn: the gifts can still change, the wishlist picks can't.
    expect((await organizer.call("POST", `/santa/${group.id}/assign`)).status).toBe(200);
    expect((await organizer.call("PATCH", `/santa/${group.id}`, { gifts: ["draw"] })).status).toBe(204);
    expect((await organizer.call("PATCH", `/santa/${group.id}`, { wishPicks: false })).status).toBe(409);
    expect((await organizer.call("GET", `/santa/${group.id}`)).body.gifts).toEqual(["draw"]);
  });

  it("with wishlists off, none is written, asked for or shown, and they come back when turned on", async () => {
    const organizer = await person();
    const group = await groupOf(organizer, ["Ana", "Bo", "Cy"]);
    const link = await person(false);
    const [ana, bo] = group.members;
    await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "Zebras" });
    const zebras = await keyOf(link, bo.token, "Zebras");

    expect((await organizer.call("PATCH", `/santa/${group.id}`, { wishlists: false })).status).toBe(204);
    const off = (await link.call("GET", `/santa-link/me/${ana.token}`)).body;
    expect(off).toMatchObject({ group: { wishlists: false }, me: { wishlist: "", wants: null }, others: [] });
    expect((await link.call("GET", `/santa-link/me/${bo.token}`)).body.others).toEqual([]);
    expect((await link.call("PUT", `/santa-link/me/${ana.token}/wishlist`, { wishlist: "Lions" })).status).toBe(409);
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: zebras.id })).status).toBe(409);
    // Taking one back still works.
    expect((await link.call("PUT", `/santa-link/me/${bo.token}/want`, { id: null })).status).toBe(200);

    // Drawn: everyone sees whom they draw by name, no wishlist.
    expect((await organizer.call("POST", `/santa/${group.id}/assign`)).status).toBe(200);
    const pages = await Promise.all(group.members.map(async (member) => (await link.call("GET", `/santa-link/me/${member.token}`)).body));
    for (const page of pages) expect(page.draws).toEqual({ name: expect.any(String), wishlist: "" });

    expect((await organizer.call("PATCH", `/santa/${group.id}`, { wishlists: true })).status).toBe(204);
    expect((await link.call("GET", `/santa-link/me/${ana.token}`)).body.me.wishlist).toBe("Zebras");
    const santa = pages.findIndex((page) => page.draws.name === "Ana");
    expect((await link.call("GET", `/santa-link/me/${group.members[santa].token}`)).body.draws.wishlist).toBe("Zebras");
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
