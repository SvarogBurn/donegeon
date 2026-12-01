import { Router, type Request } from "express";
import { z } from "zod";
import { HttpError, notFound } from "../lib/httpError.js";
import { LoginLimit } from "../lib/loginLimit.js";
import { prisma } from "../lib/prisma.js";
import { userId } from "../middleware/requireAuth.js";
import { pushToPerson } from "../services/notifications.service.js";
import { drawPairs, sameName, SANTA_EMAIL_MAX, SANTA_MAX, SANTA_MIN, SANTA_NAME_MAX, SANTA_USERNAME_MAX, SANTA_WISHLIST_MAX, santaSecret } from "../services/santaRules.js";

/*
 * Secret Santa. The organizer (a logged-in user) has one group, with no name of its own: its members, then the draw. A
 * member needs no account: their own link (`token`) shows them who they draw and takes what they'd like; the group's
 * link (`code`) takes a name typed and gives back that member's link. Nobody, the organizer included, is ever told who
 * drew whom.
 */

const memberName = z.string().trim().min(1, "Write a name").max(SANTA_NAME_MAX, `A name is at most ${SANTA_NAME_MAX} characters`);
/** Empty = none. */
const optional = (field: z.ZodString) => z.union([z.literal("").transform(() => null), field, z.null()]).optional();
const username = optional(z.string().trim().max(SANTA_USERNAME_MAX, `A username is at most ${SANTA_USERNAME_MAX} characters`));
const email = optional(z.string().trim().max(SANTA_EMAIL_MAX).email("That email address doesn't look right"));

const newMember = z.object({ name: memberName, username, email });
const memberPatch = z.object({ name: memberName.optional(), username, email });
const wishlistInput = z.object({ wishlist: z.string().trim().max(SANTA_WISHLIST_MAX, `At most ${SANTA_WISHLIST_MAX} characters`) });
const whoInput = z.object({ name: z.string().trim().min(1, "Write your name").max(SANTA_NAME_MAX) });

/** A name typed in, or a username, kept as typed but for the spaces around it; empty = none. */
const trimmedOrNull = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

/** The organizer's group: the newest, if an account has more from before there was one each. */
const groupOf = (ownerId: string) => prisma.santaGroup.findFirst({ where: { ownerId }, orderBy: { createdAt: "desc" }, select: { id: true, code: true } });

/** The organizer's own group, by id: anyone else's is "not found". */
async function ownGroup(req: Request) {
  const group = await prisma.santaGroup.findFirst({ where: { id: String(req.params.id), ownerId: userId(req) } });
  if (!group) throw notFound("Group");
  return group;
}

/** Adding or taking out people would leave someone without a partner, or with one who left. */
const assertNotDrawn = (group: { assignedAt: Date | null }) => {
  if (group.assignedAt) throw new HttpError(409, "The names are drawn: undo the draw first");
};

async function assertNameFree(groupId: string, name: string, memberId?: string) {
  const members = await prisma.santaMember.findMany({ where: { groupId }, select: { id: true, name: true } });
  if (members.some((member) => member.id !== memberId && sameName(member.name, name))) throw new HttpError(409, `There is already a ${name} in this group`);
}

export const santaRouter = Router();

// The user's own group (its id and link), and the groups they are in by their username (their own page's link, whom they
// draw once drawn, and who organizes it).
santaRouter.get("/", async (req, res) => {
  const me = await prisma.user.findUnique({ where: { id: userId(req) }, select: { username: true } });
  if (!me) throw new HttpError(401, "Not logged in");
  const [group, memberships] = await Promise.all([
    groupOf(userId(req)),
    prisma.santaMember.findMany({
      where: { username: { equals: me.username, mode: "insensitive" } },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, token: true, group: { select: { ownerId: true, assignedAt: true, members: { where: { isOrganizer: true }, select: { name: true } } } }, draws: { select: { name: true } } },
    }),
  ]);
  res.json({
    group,
    joined: memberships.map(({ id, name, token, group, draws }) => ({
      memberId: id,
      name,
      token,
      organizer: group.members[0]?.name ?? null,
      own: group.ownerId === userId(req),
      assignedAt: group.assignedAt,
      draws: group.assignedAt ? (draws?.name ?? null) : null,
    })),
  });
});

// The user's group, made the first time with them as its first member (by their username, so it is in their bell too).
// One each: asked again, it is the same group.
santaRouter.post("/", async (req, res) => {
  const had = await groupOf(userId(req));
  if (had) {
    res.json(had);
    return;
  }
  const me = await prisma.user.findUnique({ where: { id: userId(req) }, select: { username: true } });
  if (!me) throw new HttpError(401, "Not logged in");
  const group = await prisma.santaGroup.create({
    data: { ownerId: userId(req), code: santaSecret(12), members: { create: { name: me.username, username: me.username, token: santaSecret(), isOrganizer: true } } },
    select: { id: true, code: true },
  });
  res.status(201).json(group);
});

// A member's own page put on the logged-in user's profile (the box under their character): their username written on it,
// when it has none yet. One with another username stays theirs.
santaRouter.post("/claim/:token", async (req, res) => {
  checkTries(req);
  const [me, member] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId(req) }, select: { username: true } }),
    prisma.santaMember.findUnique({ where: { token: String(req.params.token) }, select: { id: true, username: true } }),
  ]);
  if (!me) throw new HttpError(401, "Not logged in");
  if (!member) wrongTry(req, new HttpError(404, "This link doesn't lead to anyone: ask your organizer for yours"));
  if (member.username && !sameName(member.username, me.username)) throw new HttpError(409, "This page is already on someone else's profile");
  if (!member.username) await prisma.santaMember.update({ where: { id: member.id }, data: { username: me.username } });
  res.status(204).end();
});

// The organizer's page: everyone's name, username, email and link, and whether they wrote a wishlist. Never who draws whom.
santaRouter.get("/:id", async (req, res) => {
  const group = await ownGroup(req);
  const members = await prisma.santaMember.findMany({
    where: { groupId: group.id },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, username: true, email: true, token: true, isOrganizer: true, wishlist: true },
  });
  res.json({
    id: group.id,
    code: group.code,
    assignedAt: group.assignedAt,
    members: members.map(({ wishlist, ...member }) => ({ ...member, hasWishlist: !!wishlist })),
  });
});

santaRouter.delete("/:id", async (req, res) => {
  const group = await ownGroup(req);
  await prisma.santaGroup.delete({ where: { id: group.id } });
  res.status(204).end();
});

santaRouter.post("/:id/members", async (req, res) => {
  const group = await ownGroup(req);
  assertNotDrawn(group);
  const input = newMember.parse(req.body);
  await assertNameFree(group.id, input.name);
  const last = await prisma.santaMember.aggregate({ where: { groupId: group.id }, _max: { position: true }, _count: true });
  if (last._count >= SANTA_MAX) throw new HttpError(409, `A group holds at most ${SANTA_MAX} people`);
  const member = await prisma.santaMember.create({
    data: { groupId: group.id, name: input.name, username: trimmedOrNull(input.username), email: trimmedOrNull(input.email), token: santaSecret(), position: (last._max.position ?? 0) + 1 },
    select: { id: true },
  });
  res.status(201).json(member);
});

// A name, username or email changed: also once the names are drawn (a typo), as nobody's partner changes.
santaRouter.patch("/:id/members/:memberId", async (req, res) => {
  const group = await ownGroup(req);
  const input = memberPatch.parse(req.body);
  const member = await prisma.santaMember.findFirst({ where: { id: String(req.params.memberId), groupId: group.id } });
  if (!member) throw notFound("Person");
  if (input.name !== undefined) await assertNameFree(group.id, input.name, member.id);
  await prisma.santaMember.update({
    where: { id: member.id },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.username !== undefined && { username: trimmedOrNull(input.username) }),
      ...(input.email !== undefined && { email: trimmedOrNull(input.email) }),
    },
  });
  res.status(204).end();
});

santaRouter.delete("/:id/members/:memberId", async (req, res) => {
  const group = await ownGroup(req);
  assertNotDrawn(group);
  const { count } = await prisma.santaMember.deleteMany({ where: { id: String(req.params.memberId), groupId: group.id } });
  if (count === 0) throw notFound("Person");
  res.status(204).end();
});

// Draws the names: one circle through everyone (santaRules), written at once. Then everyone with an account hears of it.
santaRouter.post("/:id/assign", async (req, res) => {
  const group = await ownGroup(req);
  assertNotDrawn(group);
  const members = await prisma.santaMember.findMany({ where: { groupId: group.id }, select: { id: true, token: true, username: true } });
  if (members.length < SANTA_MIN) throw new HttpError(409, `Add at least ${SANTA_MIN} people first`);
  const pairs = drawPairs(members.map((member) => member.id));
  const ids = [...pairs.keys()];
  const draws = ids.map((id) => pairs.get(id)!);
  const assignedAt = new Date();
  await prisma.$transaction(async (tx) => {
    // Only a group not drawn meanwhile (two clicks at once draw once).
    const { count } = await tx.santaGroup.updateMany({ where: { id: group.id, assignedAt: null }, data: { assignedAt } });
    if (count === 0) throw new HttpError(409, "The names are already drawn");
    await tx.santaMember.updateMany({ where: { groupId: group.id }, data: { drawsId: null, seenWish: null } });
    await tx.$executeRaw`UPDATE "SantaMember" AS m SET "drawsId" = d.draws FROM unnest(${ids}::text[], ${draws}::text[]) AS d(id, draws) WHERE m.id = d.id`;
  });
  res.json({ assignedAt });

  // After the answer: the members whose username is an account get a push, opening their own page.
  const usernames = members.map((member) => member.username).filter((name): name is string => !!name);
  if (!usernames.length) return;
  const users = await prisma.user.findMany({ where: { OR: usernames.map((name) => ({ username: { equals: name, mode: "insensitive" as const } })) }, select: { id: true, username: true } });
  for (const member of members) {
    const user = member.username && users.find((user) => sameName(user.username, member.username!));
    if (user) void pushToPerson(user.id, { title: "Secret Santa", body: "The names are drawn: see who you got", url: `/secretsanta/me/${member.token}`, tag: `santa:${member.id}` });
  }
});

// Takes the draw back, to add or take out someone; the wishlists stay.
santaRouter.post("/:id/unassign", async (req, res) => {
  const group = await ownGroup(req);
  await prisma.$transaction([prisma.santaMember.updateMany({ where: { groupId: group.id }, data: { drawsId: null, seenWish: null } }), prisma.santaGroup.update({ where: { id: group.id }, data: { assignedAt: null } })]);
  res.status(204).end();
});

/** Links that lead nowhere and names not in a group, counted per address, so neither can be guessed at for long. */
const wrongTries = new LoginLimit(30);

function checkTries(req: Request) {
  const wait = wrongTries.waitFor(`santa|${req.ip}`);
  if (wait > 0) throw new HttpError(429, `Too many tries: wait ${wait} min`);
}

function wrongTry(req: Request, error: HttpError): never {
  wrongTries.failed(`santa|${req.ip}`);
  throw error;
}

async function memberByToken(req: Request) {
  checkTries(req);
  const member = await prisma.santaMember.findUnique({
    where: { token: String(req.params.token) },
    select: { id: true, groupId: true, name: true, wishlist: true, username: true, seenWish: true, group: { select: { assignedAt: true } }, draws: { select: { name: true, wishlist: true } } },
  });
  return member ?? wrongTry(req, new HttpError(404, "This link doesn't lead to anyone: ask your organizer for yours"));
}

/** No login: the links themselves are the key. */
export const santaLinkRouter = Router();

// A member's own page: what they wrote, once drawn whom they draw and what that person would like, and what everyone
// else in the group would like, with no names and in no one's order (to give ideas).
// `draws.before`: what that person's wishlist was when this member last saw it, when it has changed since (their page
// says so until they close the note: /seen). The first look after the draw is only noted.
santaLinkRouter.get("/me/:token", async (req, res) => {
  const member = await memberByToken(req);
  const others = await prisma.santaMember.findMany({ where: { groupId: member.groupId, id: { not: member.id }, wishlist: { not: null } }, select: { wishlist: true } });
  const drawn = member.group.assignedAt && member.draws ? { name: member.draws.name, wishlist: member.draws.wishlist ?? "" } : null;
  if (drawn && member.seenWish === null) await prisma.santaMember.update({ where: { id: member.id }, data: { seenWish: drawn.wishlist } });
  const before = drawn && member.seenWish !== null && member.seenWish !== drawn.wishlist ? member.seenWish : null;
  res.json({
    group: member.group,
    // onAccount: on someone's Donegeon profile (by username); which one isn't said.
    me: { name: member.name, wishlist: member.wishlist ?? "", onAccount: !!member.username },
    draws: drawn && { ...drawn, ...(before !== null && { before }) },
    others: others.map(({ wishlist }) => wishlist!).sort((a, b) => a.localeCompare(b)),
  });
});

santaLinkRouter.put("/me/:token/wishlist", async (req, res) => {
  const member = await memberByToken(req);
  const { wishlist } = wishlistInput.parse(req.body);
  await prisma.santaMember.update({ where: { id: member.id }, data: { wishlist: wishlist || null } });
  res.status(204).end();
});

// The note that whom they draw changed their wishlist, closed: the wishlist they were shown is now the one seen (sent
// back, so a change made while the note was open still shows next time).
santaLinkRouter.post("/me/:token/seen", async (req, res) => {
  const member = await memberByToken(req);
  const { wishlist } = wishlistInput.parse(req.body);
  if (member.group.assignedAt && member.draws) await prisma.santaMember.update({ where: { id: member.id }, data: { seenWish: wishlist } });
  res.status(204).end();
});

async function groupByCode(req: Request) {
  checkTries(req);
  const group = await prisma.santaGroup.findUnique({ where: { code: String(req.params.code) }, select: { id: true, assignedAt: true, members: { where: { isOrganizer: true }, select: { name: true } } } });
  return group ?? wrongTry(req, new HttpError(404, "This group link doesn't lead anywhere: ask your organizer for it again"));
}

// The group's link: who organizes it only, so the other members' names aren't shown to whoever has it.
santaLinkRouter.get("/group/:code", async (req, res) => {
  const { members, assignedAt } = await groupByCode(req);
  res.json({ organizer: members[0]?.name ?? null, assignedAt });
});

// A name typed on the group's link: that member's own link.
santaLinkRouter.post("/group/:code/who", async (req, res) => {
  const group = await groupByCode(req);
  const { name } = whoInput.parse(req.body);
  const members = await prisma.santaMember.findMany({ where: { groupId: group.id }, select: { name: true, token: true } });
  const member = members.find((member) => sameName(member.name, name));
  if (!member) wrongTry(req, new HttpError(404, "That name isn't in this group: write it as your organizer did"));
  res.json({ token: member.token });
});
