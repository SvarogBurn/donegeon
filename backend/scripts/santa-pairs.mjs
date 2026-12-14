// Prints who gives to whom in every Secret Santa group (or only the groups whose codes are given), reading the database
// in DATABASE_URL (.env). Read-only.
//   npm run santa:pairs              every group
//   npm run santa:pairs -- ABC123    only these codes
//   npm run santa:pairs -- --json    as JSON, for other tools
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const args = process.argv.slice(2);
const json = args.includes("--json");
const codes = args.filter((arg) => !arg.startsWith("--"));

const prisma = new PrismaClient();
try {
  const groups = await prisma.santaGroup.findMany({
    where: codes.length ? { code: { in: codes, mode: "insensitive" } } : undefined,
    orderBy: { createdAt: "asc" },
    include: {
      members: {
        orderBy: { position: "asc" },
        include: { draws: { select: { name: true } }, wants: { select: { name: true } } },
      },
    },
  });

  const report = groups.map((group) => ({
    code: group.code,
    assignedAt: group.assignedAt,
    pairs: group.members.map((member) => ({
      giver: member.name,
      givesTo: member.draws?.name ?? null,
      wantedToDraw: member.wants?.name ?? null,
      wantedAt: member.wantedAt,
      gotWish: member.wantsId ? member.wantsId === member.drawsId : null,
      giverWishlist: member.wishlist,
    })),
  }));

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (!report.length) {
    console.log(codes.length ? `No group with the code ${codes.join(", ")}.` : "No Secret Santa groups yet.");
  } else {
    for (const group of report) printGroup(group);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message.trim() : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

function printGroup(group) {
  const drawn = group.assignedAt ? `drawn ${group.assignedAt.toISOString().slice(0, 16).replace("T", " ")}` : "not drawn yet";
  console.log(`\n=== ${group.code} · ${group.pairs.length} members · ${drawn} ===`);
  const width = Math.max(0, ...group.pairs.map((pair) => pair.giver.length));
  for (const pair of group.pairs) {
    const wish = pair.wantedToDraw ? `  (wanted ${pair.wantedToDraw}${pair.gotWish ? " ✓" : " ✗"})` : "";
    console.log(`  ${pair.giver.padEnd(width)}  →  ${pair.givesTo ?? "—"}${wish}`);
  }
}
