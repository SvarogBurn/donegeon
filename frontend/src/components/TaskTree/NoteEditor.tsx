import { lazy, Suspense, useState, type ComponentType, type Ref } from "react";
import type { Align } from "../../lib/noteText";
import type { TextFont } from "../../types";
import { NoteText } from "./NoteText";

/** The words selected in a note (in its text, or in a table's cells): their font and size, and their markup. */
export interface WordMarks {
  /** Null when no words are selected; else the font and size they are in by their markup (null: the note's own). */
  words: () => { font: TextFont | null; size: number | null } | null;
  /** The words selected put in `font` (null: out of a font of their own). */
  setFont: (font: TextFont | null) => void;
  /** The words selected put in `size`, one of FONT_SIZES (null: back to the note's size). */
  setSize: (size: number | null) => void;
  /** Markup ("**", "==" and the like) put around the words selected, or taken off them, as Ctrl+B does. */
  mark: (marker: string) => void;
}

export interface NoteEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Leaving the field: the owner saves it. `stop`: Escape was pressed, so writing is over. */
  onDone: (stop: boolean) => void;
  /** Gone into the field. */
  onFocus?: () => void;
  /** The editable part, to focus or leave it. */
  ref?: Ref<HTMLElement>;
  className?: string;
  /** What the field is called; a task's note by default. */
  label?: string;
  /** Without the paper and its edge: plain text on the page (a note on a screen of its own). */
  bare?: boolean;
  /** The caret or the selection moved (or what it is on changed). */
  onSelect?: (start: number, end: number) => void;
  /** Given a way to put the lines the selection is on to the left (null), the centre or the right; it says where the caret went. */
  aligner?: Ref<(to: Align | null) => number>;
  /** Given a way to give the words selected a font, a size or markup (see WordMarks). */
  wordMarks?: Ref<WordMarks>;
  /** Given a way to put a new table in after the caret's line, its first cell written in. */
  tableMaker?: Ref<() => void>;
  /** Given a way to put a break line in after the caret's line. */
  ruleMaker?: Ref<() => void>;
  /** Given a way to pick photos (the device's own picker) and put them in after the caret's line. */
  photoMaker?: Ref<() => void>;
  /** The note or task the note is ("note:<id>", "task:<id>"): photos can be put in it (pasted, dropped or picked). */
  owner?: string;
  /** Shown while it is empty. */
  hint?: string;
  /** Written in at once, the caret at the end. */
  autoFocus?: boolean;
  /** The most characters it takes; a task note's 5000 by default (the server's limit for each). */
  maxLength?: number;
}

// The editor is a library of its own, not part of the app's first load: fetched once the page has settled, so it is
// there before a note is written in (keys typed while it was still on its way would be lost).
let loaded: ComponentType<NoteEditorProps> | null = null;
const loadEditor = () =>
  import("./LiveNoteEditor").then(
    (module) => ((loaded = module.default), module),
    // Not fetched (offline before it ever came; the browser keeps that failure until a reload): the note is shown, and
    // why it can't be written in.
    () => ({ default: EditorMissing }),
  );
const LiveNoteEditor = lazy(loadEditor);
if (typeof requestIdleCallback === "function") requestIdleCallback(() => void loadEditor(), { timeout: 5000 });
else setTimeout(() => void loadEditor(), 2000);

/**
 * Writing a note (a task's, or one of the Notes page's). It reads as it will look: headings, lists, alignment and
 * markup are shown, and their marks only on the line being written on (markup's, only around the caret). Enter makes
 * a new line, and on a list item ("* ", "- ", "1. ") the next item; Enter on an empty item ends the list. Tab /
 * Shift+Tab move an item a level in or out. Ctrl+B / I / U put markup around the selection as in a title; Ctrl+Z
 * undoes. A table ("| a | b |" lines) is a grid written in cell by cell, never its pipes. A photo (pasted, dropped or
 * picked) shows as it will read, its place, size and caption set on it. Leaving the field saves it; Escape saves and stops. Not a task editor, so ↑ / ↓ between titles step over it.
 */
export function NoteEditor(props: NoteEditorProps) {
  // Already fetched: shown at once (through lazy() it would wait a moment, and keys typed in it would be lost). Kept
  // for the field's life, so it isn't made again once the fetch is done.
  const [Editor] = useState(() => loaded);
  if (Editor) return <Editor {...props} />;
  return (
    <Suspense fallback={<NoteText text={props.value} className={`${props.bare ? "" : "note-paper"} ${props.className ?? ""}`} />}>
      <LiveNoteEditor {...props} />
    </Suspense>
  );
}

function EditorMissing({ value, bare, className = "" }: NoteEditorProps) {
  return (
    <div className="space-y-1">
      <NoteText text={value} className={`${bare ? "" : "note-paper"} ${className}`} />
      <p className="text-xs text-red-600">Couldn't load the note editor. Once you're online, reload the app to write in it.</p>
    </div>
  );
}
