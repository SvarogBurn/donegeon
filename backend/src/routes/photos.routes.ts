import { Router } from "express";
import { z } from "zod";
import { HttpError, notFound } from "../lib/httpError.js";
import { PHOTO_ROOM } from "../lib/photos.js";
import { photoKey, photoStore } from "../lib/photoStore.js";
import { prisma } from "../lib/prisma.js";
import { userId } from "../middleware/requireAuth.js";
import { id, photoIds } from "../schemas/common.js";

/** The biggest photo taken: the app shrinks a photo to about half a megabyte; a GIF is kept as it is, up to 5 MB. */
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

/** The kinds of image a photo may be (the app's own, and a GIF kept moving). */
const TYPES = ["image/webp", "image/jpeg", "image/png", "image/gif", "image/avif"] as const;

const size = z.coerce.number().int().min(1).max(20_000);
const photoInput = z.object({
  owner: z.string().regex(/^(note|task):[0-9a-f-]{36}$/i, "A photo belongs to a note or a task"),
  type: z.enum(TYPES),
  w: size,
  h: size,
  sealed: z.enum(["0", "1"]).default("0"),
  /** The bytes put in place of the ones kept: sealed or opened as the notes' encryption is turned on or off. */
  replace: z.enum(["0", "1"]).default("0"),
});

/**
 * The photos in notes and task notes: their bytes, sent and fetched one at a time. Which photos a note holds is in its
 * text (`![caption](photo:<id> "…")`); a save of the note says which it still names (see claimPhotos).
 */
export const photosRouter = Router();

/**
 * A photo sent: made on the device (its id too), so sending it again (the offline queue does when an answer was lost)
 * is no error. Sent again when the store has lost its bytes (a host's own disk wiped, see POST /photos/check), they are
 * put back. As with a note's words, a sealed photo is refused while the account has no notes key; one sent plain
 * while it has (from a device that didn't know yet) is sealed by the next device that opens the Notes page.
 */
photosRouter.put("/:id", async (req, res) => {
  const photoId = id.parse(req.params.id);
  const input = photoInput.parse(req.query);
  const owner = userId(req);
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new HttpError(400, "No photo came");
  const sealed = input.sealed === "1";
  const made = await prisma.photo.findUnique({ where: { id: photoId } });
  if (made && made.userId !== owner) throw new HttpError(409, "That already exists");
  if (made && input.replace === "0" && (await photoStore().has(photoKey(owner, photoId)))) return void res.json({ photo: made });

  if (sealed) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner }, select: { notesKey: true } });
    if (!user.notesKey) throw new HttpError(409, "Notes encryption was turned off on another device");
  }
  const used = await prisma.photo.aggregate({ where: { userId: owner, id: { not: photoId } }, _sum: { bytes: true } });
  if ((used._sum.bytes ?? 0) + bytes.length > PHOTO_ROOM) throw new HttpError(413, "Your photos are full: take some out of your notes first");

  await photoStore().put(photoKey(owner, photoId), bytes, sealed ? "application/octet-stream" : input.type);
  const fields = { type: input.type, bytes: bytes.length, width: input.w, height: input.h, sealed };
  const photo = made
    ? await prisma.photo.update({ where: { id: photoId }, data: fields })
    : // Unused until a save of its note names it.
      await prisma.photo.create({ data: { id: photoId, userId: owner, owner: input.owner, unusedSince: new Date(), ...fields } });
  res.status(made ? 200 : 201).json({ photo });
});

/** The account's photos in its notes (not task notes): which are sealed, for turning the encryption on or off. */
photosRouter.get("/", async (req, res) => {
  const photos = await prisma.photo.findMany({ where: { userId: userId(req), owner: { startsWith: "note:" } }, select: { id: true, owner: true, type: true, width: true, height: true, sealed: true } });
  res.json({ photos });
});

/**
 * Which of these photos (the account's own) the store has lost the bytes of, and what each is in: a device that still
 * has one sends it again (lib/photos). Photos the account hasn't (deleted, purged) aren't listed: there is nothing to put
 * back.
 */
photosRouter.post("/check", async (req, res) => {
  const { ids } = z.object({ ids: photoIds }).parse(req.body);
  const owner = userId(req);
  const photos = await prisma.photo.findMany({ where: { id: { in: ids }, userId: owner }, select: { id: true, owner: true } });
  const kept = await Promise.all(photos.map((photo) => photoStore().has(photoKey(owner, photo.id))));
  res.json({ missing: photos.filter((_, i) => !kept[i]) });
});

/** A photo's bytes, as sent (sealed ones the app opens). Never another account's; a photo never changes but by `replace`. */
photosRouter.get("/:id", async (req, res) => {
  const photoId = id.parse(req.params.id);
  const photo = await prisma.photo.findFirst({ where: { id: photoId, userId: userId(req) } });
  if (!photo) throw notFound("Photo");
  const bytes = await photoStore().get(photoKey(photo.userId, photo.id));
  if (!bytes) throw notFound("Photo");
  res.set("Content-Type", photo.sealed ? "application/octet-stream" : photo.type);
  res.set("X-Photo-Sealed", photo.sealed ? "1" : "0");
  res.set("X-Photo-Type", photo.type);
  // Kept by the browser only a little: turning the encryption on or off sends the same photo again, sealed or not.
  res.set("Cache-Control", "private, no-cache");
  res.send(bytes);
});
