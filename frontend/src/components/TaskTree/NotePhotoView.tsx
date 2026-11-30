import { useEffect, useState } from "react";
import { plainTitle } from "../../lib/markup";
import type { NotePhoto } from "../../lib/noteText";
import { photoUrl } from "../../lib/photos";
import { RichText } from "../RichText";

/**
 * How a photo stands in a note, read or written: around (floated left or right, the text running down beside it) or
 * apart (a block on the left, in the centre or on the right), as wide as its share of the note but never wider than the
 * photo itself; its room kept (its own shape) before it has loaded.
 */
export function photoLooks({ place, wrap, width, w, h }: NotePhoto) {
  const around = wrap === "around" && place !== "center";
  return {
    className: `note-photo ${around ? `note-photo-around note-photo-${place}` : `note-photo-apart note-photo-${place}`}`,
    width: `${width}%`,
    maxWidth: w ? `${w}px` : "",
    ratio: w && h ? `${w} / ${h}` : "",
  };
}

/** What a photo is called for those who can't see it: its caption, or "Photo". */
export const photoAlt = (caption: string) => plainTitle(caption) || "Photo";

/** A photo's address once it is had: from the device, else the server (asked again when the connection comes back). */
export function usePhotoUrl(id: string): { url: string | null; failed: boolean } {
  const [found, setFound] = useState<{ id: string; url: string | null; failed: boolean }>({ id, url: null, failed: false });
  useEffect(() => {
    let live = true;
    const ask = () =>
      photoUrl(id).then(
        (url) => live && setFound({ id, url, failed: false }),
        () => live && setFound({ id, url: null, failed: true }),
      );
    void ask();
    window.addEventListener("online", ask);
    return () => {
      live = false;
      window.removeEventListener("online", ask);
    };
  }, [id]);
  return found.id === id ? found : { url: null, failed: false };
}

/** A photo in a note as it reads: the photo, and its caption under it if it has one. */
export function NotePhotoView({ photo }: { photo: NotePhoto }) {
  const { url, failed } = usePhotoUrl(photo.id);
  const looks = photoLooks(photo);
  return (
    <figure className={looks.className} style={{ width: looks.width, maxWidth: looks.maxWidth || undefined }} data-note-photo={photo.id}>
      <div className="note-photo-frame" style={{ aspectRatio: looks.ratio || undefined }}>
        {url ? <img src={url} alt={photoAlt(photo.caption)} draggable={false} /> : <span className="note-photo-missing">{failed ? "Photo not loaded" : ""}</span>}
      </div>
      {photo.caption && (
        <figcaption>
          <RichText text={photo.caption} />
        </figcaption>
      )}
    </figure>
  );
}
