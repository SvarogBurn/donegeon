import { clear, createStore, get, set } from "idb-keyval";
import { ApiError, api, apiBytes } from "../api/client";
import type { When } from "./clock";
import { openBytes, sealBytes } from "./noteCrypto";
import { deviceKey } from "./notesKey";
import { newId } from "./offline/changes";

/**
 * The photos in notes on this device. A photo put in a note is shrunk here (longest side MAX_SIDE, about half a megabyte),
 * kept in IndexedDB and shown from there at once; sending it waits in the offline queue like any change (photoAdd,
 * lib/offline/photoChanges), so one put in offline goes up once there is a connection. A photo fetched from the server is
 * kept there too, opened if it was sealed, so a photo seen once shows offline. The browser is asked to keep them (not to
 * clear them when the device runs short of room), and a photo the server has lost (its store wiped) is sent again by a
 * device that still has it (checkKept).
 */

/** A photo's longest side once shrunk, in pixels. */
export const MAX_SIDE = 2400;
/** About how big a shrunk photo may be: the quality is stepped down until it fits. */
const TARGET_BYTES = 600 * 1024;
const QUALITIES = [0.86, 0.78, 0.7, 0.6, 0.5];
/** A GIF is kept as it is, so it keeps moving, up to this size. */
const MAX_GIF_BYTES = 5 * 1024 * 1024;
const SENDABLE = ["image/webp", "image/jpeg", "image/png", "image/gif", "image/avif"];

/** A photo as the device keeps it: its bytes (opened), its type and size, and whether the server has it. */
interface KeptPhoto {
  bytes: Blob;
  type: string;
  w: number;
  h: number;
  sent: boolean;
}

// A store of its own (idb-keyval's default holds the notes key and the query cache).
let store: ReturnType<typeof createStore> | undefined;
const photoStore = () => (store ??= createStore("donegeon-photos", "photos"));
const keptPhoto = (id: string) => get<KeptPhoto>(id, photoStore()).catch(() => undefined);
const keepPhoto = (id: string, photo: KeptPhoto) => set(id, photo, photoStore()).catch(() => {});

/** Why a photo couldn't be put in: said under the note. */
export class PhotoError extends Error {}

function canvasOf(w: number, h: number) {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(w, h);
  return Object.assign(document.createElement("canvas"), { width: w, height: h });
}

function blobOf(canvas: OffscreenCanvas | HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  if (canvas instanceof HTMLCanvasElement) return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  return canvas.convertToBlob({ type, quality }).catch(() => null);
}

/**
 * A photo shrunk to send: turned the way the camera held it, its longest side at most MAX_SIDE, as WebP (JPEG where the
 * browser can't make WebP), the quality stepped down until it is about TARGET_BYTES. A GIF that isn't too big stays as
 * it is; so does a photo the shrinking would only make bigger.
 */
export async function shrinkPhoto(file: Blob): Promise<{ bytes: Blob; type: string; w: number; h: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError("Couldn't read that photo: this browser can't open its kind of file");
  }
  const { width, height } = bitmap;
  if (file.type === "image/gif" && file.size <= MAX_GIF_BYTES) {
    bitmap.close();
    return { bytes: file, type: "image/gif", w: width, h: height };
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = canvasOf(w, h);
  const context = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) throw new PhotoError("Couldn't shrink that photo");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  let made: Blob | null = null;
  for (const quality of QUALITIES) {
    made = await blobOf(canvas, "image/webp", quality);
    // Asked for WebP, a browser that can't make it gives a PNG: JPEG then.
    if (made && made.type !== "image/webp") made = await blobOf(canvas, "image/jpeg", quality);
    if (made && made.size <= TARGET_BYTES) break;
  }
  if (!made) throw new PhotoError("Couldn't shrink that photo");
  if (scale === 1 && SENDABLE.includes(file.type) && file.size <= made.size) return { bytes: file, type: file.type, w, h };
  return { bytes: made, type: made.type, w, h };
}

/** Asked once a page: the browser keeps this site's storage (the photos) even when the device runs short of room. */
let askedToKeep = false;
function askToKeep() {
  if (askedToKeep) return;
  askedToKeep = true;
  void navigator.storage?.persist?.().catch(() => false);
}

/** A photo put in a note on this device: shrunk and kept, ready to show and to send. Its id, its type and size. */
export async function keepNewPhoto(file: Blob): Promise<{ id: string; type: string; w: number; h: number }> {
  askToKeep();
  const shrunk = await shrinkPhoto(file);
  const id = newId();
  await keepPhoto(id, { ...shrunk, sent: false });
  shown.set(id, Promise.resolve(URL.createObjectURL(shrunk.bytes)));
  return { id, type: shrunk.type, w: shrunk.w, h: shrunk.h };
}

/** The photos being shown: an address for each (an object URL), made once a page. */
const shown = new Map<string, Promise<string>>();

/** A photo of the account's notes as the server lists it (GET /photos). */
export interface AccountPhoto {
  id: string;
  owner: string;
  type: string;
  width: number;
  height: number;
  sealed: boolean;
}

/** The photos of the account's notes (not task notes, which aren't encrypted). */
export const listNotePhotos = () => api<{ photos: AccountPhoto[] }>("/photos").then((r) => r.photos);

/** A photo's bytes from the server, opened if it was sealed (with `key`, else the device's): kept on the device for next time. */
async function fetchPhoto(id: string, key?: CryptoKey): Promise<KeptPhoto> {
  const res = await apiBytes(`/photos/${id}`);
  const type = res.headers.get("X-Photo-Type") ?? res.headers.get("Content-Type") ?? "image/webp";
  let bytes = await res.arrayBuffer();
  if (res.headers.get("X-Photo-Sealed") === "1") {
    const opener = key ?? (await deviceKey())?.key;
    if (!opener) throw new ApiError(423, "This photo is encrypted: unlock your notes to see it");
    bytes = await openBytes(opener, bytes);
  }
  const photo = { bytes: new Blob([bytes], { type }), type, w: 0, h: 0, sent: true };
  void keepPhoto(id, photo);
  return photo;
}

/** An address to show a photo at: the device's copy, or the server's (then kept). It fails when neither can be had. */
export function photoUrl(id: string): Promise<string> {
  let url = shown.get(id);
  if (!url) {
    url = (async () => {
      const kept = await keptPhoto(id);
      if (kept?.sent) checkKept(id);
      return URL.createObjectURL((kept ?? (await fetchPhoto(id))).bytes);
    })();
    // Not had: asked again the next time it is shown.
    url.catch(() => shown.delete(id));
    shown.set(id, url);
  }
  return url;
}

/** The photos shown from this device's copy, to ask the server about (once a page each); asked together, a moment after. */
const toCheck = new Set<string>();
const checked = new Set<string>();
let checkTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * A photo shown from this device's copy, which the server was sent: the server is asked (with the others shown about
 * then) whether its store still has it. One it lost (the host's own disk wiped, say) is sent again from here, quietly;
 * if that fails, the next page that shows it asks again.
 */
function checkKept(id: string) {
  if (checked.has(id)) return;
  checked.add(id);
  toCheck.add(id);
  clearTimeout(checkTimer);
  checkTimer = setTimeout(async () => {
    const ids = [...toCheck];
    toCheck.clear();
    if (!navigator.onLine) return void ids.forEach((each) => checked.delete(each));
    for (let at = 0; at < ids.length; at += 200) {
      const batch = ids.slice(at, at + 200);
      try {
        const { missing } = await api<{ missing: { id: string; owner: string }[] }>("/photos/check", { method: "POST", body: { ids: batch } });
        for (const photo of missing) await sendPhoto(photo.id, photo.owner).catch(() => checked.delete(photo.id));
      } catch {
        // The server away: asked again the next time they are shown.
        for (const each of batch) checked.delete(each);
      }
    }
  }, 2000);
}

/**
 * A photo kept on this device sent to the server, for the note or task `owner` ("note:<id>", "task:<id>"): sealed with
 * the notes key when it is in a note and the device has one, as the note's words are. Sending it again is no error.
 */
export async function sendPhoto(id: string, owner: string, when?: When) {
  const photo = await keptPhoto(id);
  // Gone from the device before it was sent (the browser's storage cleared): nothing to send, for good.
  if (!photo) throw new ApiError(410, "The photo was lost on this device before it could be sent");
  const key = owner.startsWith("note:") ? await deviceKey() : null;
  const bytes = key ? new Blob([await sealBytes(key.key, await photo.bytes.arrayBuffer())], { type: "application/octet-stream" }) : photo.bytes;
  const { w, h } = photo.w ? photo : await sizeOf(photo.bytes);
  const query = new URLSearchParams({ owner, type: photo.type, w: String(w), h: String(h), sealed: key ? "1" : "0" });
  await apiBytes(`/photos/${id}?${query}`, { method: "PUT", bytes, when });
  if (!photo.sent) void keepPhoto(id, { ...photo, sent: true });
}

/**
 * A photo of the account's notes sent again sealed (`seal`) or opened, in place of the one the server has: turning the
 * notes' encryption on or off (hooks/notesKey). `key`: the notes key; the photo is fetched first if the device hasn't it.
 */
export async function resendPhoto(photo: AccountPhoto, key: CryptoKey, seal: boolean) {
  if (photo.sealed === seal) return;
  const kept = (await keptPhoto(photo.id)) ?? (await fetchPhoto(photo.id, key));
  const plain = await kept.bytes.arrayBuffer();
  const bytes = seal ? new Blob([await sealBytes(key, plain)], { type: "application/octet-stream" }) : new Blob([plain], { type: photo.type });
  const query = new URLSearchParams({ owner: photo.owner, type: photo.type, w: String(photo.width), h: String(photo.height), sealed: seal ? "1" : "0", replace: "1" });
  await apiBytes(`/photos/${photo.id}?${query}`, { method: "PUT", bytes });
}

async function sizeOf(bytes: Blob) {
  const bitmap = await createImageBitmap(bytes);
  const size = { w: bitmap.width, h: bitmap.height };
  bitmap.close();
  return size;
}

/** Every photo kept on this device forgotten: logged out, or in as another account (the changes waiting go with them). */
export async function forgetPhotos() {
  shown.clear();
  await clear(photoStore()).catch(() => {});
}
