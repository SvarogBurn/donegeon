import { sendPhoto } from "../photos";
import type { Specs } from "./changeSpec";

/** A photo put in a note or a task's note, sent like any change: in its turn, once there is a connection (see lib/photos). */

export interface PhotoChangeVars {
  /** `owner`: the note or task it was put in, "note:<id>" or "task:<id>". Its bytes wait in IndexedDB under `id`. */
  photoAdd: { id: string; owner: string };
}

export const photoSpecs: Specs<PhotoChangeVars> = {
  photoAdd: {
    send: ({ id, owner, when }) => sendPhoto(id, owner, when),
    // Nothing to show again: the note shows it from the device's copy already.
    refresh: [],
    name: () => "a photo",
  },
};
