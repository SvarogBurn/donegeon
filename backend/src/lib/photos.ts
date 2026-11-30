import { prisma } from "./prisma.js";
import { photoKey, photoStore } from "./photoStore.js";

/** How long a photo no note names any more is kept (an undo, a note brought back, a note saved again on another device). */
export const UNUSED_PHOTO_MS = 30 * 24 * 60 * 60 * 1000;

/** The most an account's photos may take together. */
export const PHOTO_ROOM = 1024 * 1024 * 1024;

/**
 * A note or a task's note saved, naming the photos `ids` (every photo line in its text): they are this owner's now and in
 * use; the owner's photos it no longer names are stamped unused from now (see purgePhotos). Another account's photos
 * named in it are left alone.
 */
export async function claimPhotos(userId: string, owner: string, ids: string[]) {
  await prisma.$transaction([
    prisma.photo.updateMany({ where: { userId, id: { in: ids } }, data: { owner, unusedSince: null } }),
    prisma.photo.updateMany({ where: { userId, owner, id: { notIn: ids }, unusedSince: null }, data: { unusedSince: new Date() } }),
  ]);
}

/** The photos taken out of the store, then their rows; one the store couldn't remove stays for the next try. */
async function removePhotos(photos: { id: string; userId: string }[]) {
  const removed: string[] = [];
  for (const photo of photos) {
    try {
      await photoStore().remove(photoKey(photo.userId, photo.id));
      removed.push(photo.id);
    } catch (err) {
      console.error("Removing a photo from the store failed:", err);
    }
  }
  if (removed.length) await prisma.photo.deleteMany({ where: { id: { in: removed } } });
}

/**
 * Removes for good the photos no note has named for UNUSED_PHOTO_MS, and those whose note or task is gone (removed for
 * good by purgeDeleted). A hundred at a time, so one run never holds the server long.
 */
export async function purgePhotos(now = Date.now()) {
  const unused = await prisma.photo.findMany({ where: { unusedSince: { lt: new Date(now - UNUSED_PHOTO_MS) } }, select: { id: true, userId: true }, take: 100 });
  const orphaned = await prisma.$queryRaw<{ id: string; userId: string }[]>`
    SELECT p."id", p."userId" FROM "Photo" p
    WHERE (p."owner" LIKE 'note:%' AND NOT EXISTS (SELECT 1 FROM "Note" n WHERE n."id" = substr(p."owner", 6)))
       OR (p."owner" LIKE 'task:%' AND NOT EXISTS (SELECT 1 FROM "Task" t WHERE t."id" = substr(p."owner", 6)))
    LIMIT 100`;
  await removePhotos([...unused, ...orphaned]);
}

/** Every photo of an account taken out of the store: before the account is deleted (its rows go with it). */
export async function removeAccountPhotos(userId: string) {
  await removePhotos(await prisma.photo.findMany({ where: { userId }, select: { id: true, userId: true } }));
}
