import { DONE_KEPT_DAYS } from "../../../shared/constants.js";
import { addDays } from "../../../shared/dates.js";
import { prisma } from "./prisma.js";

/** Main tasks looked at per statement, so one never holds the database long. */
export const ARCHIVE_BATCH = 500;

/** The first day a task finished on is still kept whole at `now` (UTC's day: a day either way makes no difference here). */
export const keptSince = (now = Date.now()) => addDays(new Date(now).toISOString().slice(0, 10), -DONE_KEPT_DAYS);

/**
 * Swaps the main tasks finished before keptSince, of every account with deleteOldDone on, for DoneRecords: each task of
 * the tree (live ones; a deleted one is purged anyway) becomes a record with what the stats count with, and the main
 * task is deleted, its subtasks, tag links and note photos (purgePhotos) going with it. Points and health keep their
 * own rows (with the title). A tree with a persistent task or a press anywhere in it is left whole: records keep no presses.
 *
 * One statement per batch, so the records are written and the tasks deleted together; walked in id order, so a tree
 * left whole is not looked at twice. Returns how many main tasks went. `owner`: that account's alone (the tests').
 */
export async function archiveDone(now = Date.now(), owner: string | null = null): Promise<number> {
  const cutoff = keptSince(now);
  let after = "";
  let archived = 0;
  for (;;) {
    const [batch] = await prisma.$queryRaw<{ picked: number; last: string | null; archived: number }[]>`
      WITH RECURSIVE picked AS (
        SELECT t.id FROM "Task" t JOIN "User" u ON u.id = t."userId"
        WHERE t."completedOn" < ${cutoff} AND t."parentId" IS NULL AND t."isComplete" AND t."deletedAt" IS NULL
          AND NOT t."isPersistent" AND NOT t."isDivider" AND u."deleteOldDone" AND t.id > ${after}
          AND (${owner}::text IS NULL OR t."userId" = ${owner})
        ORDER BY t.id
        LIMIT ${ARCHIVE_BATCH}::int
      ),
      tree AS (
        SELECT p.id, p.id AS root, 0 AS depth FROM picked p
        UNION ALL
        SELECT t.id, tree.root, tree.depth + 1 FROM "Task" t JOIN tree ON t."parentId" = tree.id WHERE tree.depth < 100
      ),
      kept AS (
        SELECT DISTINCT tree.root FROM tree JOIN "Task" t ON t.id = tree.id
        WHERE t."isPersistent"
           OR EXISTS (SELECT 1 FROM "TaskCompletion" c WHERE c."taskId" = t.id)
           OR EXISTS (SELECT 1 FROM "RoundTick" r WHERE r."taskId" = t.id)
      ),
      moved AS (
        INSERT INTO "DoneRecord" ("id", "userId", "parentId", "listId", "startDate", "deadlineDate", "deadlineType",
                                  "completedOn", "completedAt", "createdAt", "goalIds", "tagIds")
        SELECT t.id, t."userId", t."parentId", main."listId", t."startDate", t."deadlineDate", t."deadlineType",
               t."completedOn", t."completedAt", t."createdAt",
               ARRAY(SELECT g."A" FROM "_GoalToTask" g WHERE g."B" = t.id),
               ARRAY(SELECT x."A" FROM "_TagToTask" x WHERE x."B" = t.id)
        FROM tree JOIN "Task" t ON t.id = tree.id JOIN "Task" main ON main.id = tree.root
        WHERE t."deletedAt" IS NULL AND tree.root NOT IN (SELECT root FROM kept)
        ON CONFLICT ("id") DO NOTHING
      ),
      gone AS (
        DELETE FROM "Task" t USING picked p
        WHERE t.id = p.id AND p.id NOT IN (SELECT root FROM kept)
        RETURNING 1
      )
      SELECT (SELECT count(*) FROM picked)::int AS picked, (SELECT max(id) FROM picked) AS last, (SELECT count(*) FROM gone)::int AS archived`;
    archived += batch.archived;
    if (batch.picked < ARCHIVE_BATCH || !batch.last) return archived;
    after = batch.last;
  }
}
