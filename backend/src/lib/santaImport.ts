import { prisma } from "./prisma.js";
import { isAway, isDatabaseAway, markAway } from "./database.js";

/*
 * Secret Santa kept on Cloudflare (santa-worker/, a Worker on D1) while this database was out of its month's allowance,
 * brought in here once it is back. Only when SANTA_IMPORT_FROM (the Worker's address) and SANTA_IMPORT_KEY (its
 * ORGANIZER_KEY) are set. At start and whenever the database comes back (onDatabaseBack in index.ts): the Worker's export
 * is fetched, and every group not here yet is added, ids, codes and links (tokens), wishlists and the draw as they are,
 * under the account with the same username as the Worker's organizer. Once all are here the Worker is told, and from
 * then on it sends every link of its own to this app's address, so the links sent from it keep working.
 */

export interface ImportedMember {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  token: string;
  wishlist: string | null;
  drawsId: string | null;
  isOrganizer: boolean;
  position: number;
  createdAt: string;
}

export interface ImportedGroup {
  id: string;
  code: string;
  name: string;
  assignedAt: string | null;
  createdAt: string;
  members: ImportedMember[];
}

/** What the Worker's GET /api/santa-export answers. */
export interface SantaExport {
  moved: boolean;
  ownerUsername: string;
  groups: ImportedGroup[];
}

/** What this database already has of what is to be brought in. */
export interface HereState {
  /** username → the user's id */
  users: Map<string, string>;
  groupIds: Set<string>;
  codes: Set<string>;
  tokens: Set<string>;
  memberIds: Set<string>;
}

export type ImportPlan = { groupId: string; action: "add"; ownerId: string } | { groupId: string; action: "already" } | { groupId: string; action: "skip"; reason: string };

/** For each group: here already (its id is), to be added (with its owner here), or left out, and why. */
export function planSantaImport(groups: { id: string; code: string; members: { id: string; token: string }[] }[], ownerUsername: string, here: HereState): ImportPlan[] {
  return groups.map((group): ImportPlan => {
    if (here.groupIds.has(group.id)) return { groupId: group.id, action: "already" };
    const ownerId = here.users.get(ownerUsername);
    if (!ownerId) return { groupId: group.id, action: "skip", reason: `no account named ${ownerUsername} here` };
    if (here.codes.has(group.code)) return { groupId: group.id, action: "skip", reason: "its group link is taken here" };
    if (group.members.some((member) => here.tokens.has(member.token) || here.memberIds.has(member.id))) return { groupId: group.id, action: "skip", reason: "a member's link is taken here" };
    return { groupId: group.id, action: "add", ownerId };
  });
}

const FETCH_TIMEOUT_MS = 20_000;
let running: Promise<void> | null = null;
let done = false;

const from = () => process.env.SANTA_IMPORT_FROM?.replace(/\/$/, "");
const key = () => process.env.SANTA_IMPORT_KEY ?? "";

/** One try; nothing when it isn't set up, is done, or the database is away. Two calls at once share the one try. */
export function importSanta(): Promise<void> {
  if (!from() || !key() || done || isAway()) return Promise.resolve();
  running ??= tryImport()
    .catch((err) => {
      if (isDatabaseAway(err)) markAway();
      else console.error("Bringing in Secret Santa from Cloudflare failed:", err);
    })
    .finally(() => (running = null));
  return running;
}

async function tryImport() {
  const res = await fetch(`${from()}/api/santa-export`, { headers: { "X-Santa-Key": key() }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`The Worker's export answered ${res.status}`);
  const data = (await res.json()) as SantaExport;
  if (data.moved) {
    done = true;
    return;
  }
  // Nothing made there (yet): asked again at the next start.
  if (data.groups.length === 0) return;

  const members = data.groups.flatMap((group) => group.members);
  const [users, sameIds, sameCodes, sameMembers] = await Promise.all([
    prisma.user.findMany({ where: { username: data.ownerUsername }, select: { id: true, username: true } }),
    prisma.santaGroup.findMany({ where: { id: { in: data.groups.map((group) => group.id) } }, select: { id: true } }),
    prisma.santaGroup.findMany({ where: { code: { in: data.groups.map((group) => group.code) } }, select: { code: true } }),
    prisma.santaMember.findMany({ where: { OR: [{ token: { in: members.map((member) => member.token) } }, { id: { in: members.map((member) => member.id) } }] }, select: { id: true, token: true } }),
  ]);
  const plan = planSantaImport(data.groups, data.ownerUsername, {
    users: new Map(users.map((user) => [user.username, user.id])),
    groupIds: new Set(sameIds.map((group) => group.id)),
    codes: new Set(sameCodes.map((group) => group.code)),
    tokens: new Set(sameMembers.map((member) => member.token)),
    memberIds: new Set(sameMembers.map((member) => member.id)),
  });

  for (const step of plan) {
    const group = data.groups.find((found) => found.id === step.groupId)!;
    if (step.action === "skip") console.log(`Secret Santa from Cloudflare: a group stays there: ${step.reason}`);
    if (step.action !== "add") continue;
    await prisma.$transaction(async (tx) => {
      await tx.santaGroup.create({ data: { id: group.id, ownerId: step.ownerId, name: group.name, code: group.code, assignedAt: group.assignedAt ? new Date(group.assignedAt) : null, createdAt: new Date(group.createdAt) } });
      // Who draws whom points within the group: written once everyone is in.
      await tx.santaMember.createMany({ data: group.members.map(({ drawsId: _draws, createdAt, ...member }) => ({ ...member, groupId: group.id, createdAt: new Date(createdAt) })) });
      for (const member of group.members) if (member.drawsId) await tx.santaMember.update({ where: { id: member.id }, data: { drawsId: member.drawsId } });
    });
    console.log(`Secret Santa from Cloudflare: a group of ${group.members.length} brought in`);
  }

  if (plan.some((step) => step.action === "skip")) return;
  const told = await fetch(`${from()}/api/santa-moved`, { method: "POST", headers: { "X-Santa-Key": key() }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!told.ok) throw new Error(`Telling the Worker answered ${told.status}`);
  done = true;
  console.log("Secret Santa from Cloudflare: all here; the Worker now sends its links to this app");
}

/** For the tests. */
export function resetSantaImport() {
  running = null;
  done = false;
}
