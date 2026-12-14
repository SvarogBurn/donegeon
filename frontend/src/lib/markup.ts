import { FONT_SIZES, TEXT_FONTS, type TextFont } from "../../../shared/enums";

export type MarkupStyle = "bold" | "italic" | "underline" | "mark" | "strike";

/**
 * A piece of a title: plain text, or a stretch in one style that can hold more styles inside, or words in a font of
 * their own ("[words]{times}"), or in a size of their own ("[words]{18}").
 */
export type MarkupNode =
  | string
  | { style: MarkupStyle; children: MarkupNode[] }
  | { style: "font"; font: TextFont; children: MarkupNode[] }
  | { style: "size"; size: number; children: MarkupNode[] };

/** Words in brackets with a font or a size after them: which of the two. */
export type SpanKind = "font" | "size";

/** What is typed around a stretch of text to style it. The two-character ones are tried first, so "**" isn't read as two "*". */
export const MARKERS: [marker: string, style: MarkupStyle][] = [
  ["**", "bold"],
  ["__", "underline"],
  ["==", "mark"],
  ["~~", "strike"],
  ["*", "italic"],
];

/** Where the stretch opened at `open` closes: the same marker further on in the line, right after a character that isn't a space. */
function closing(text: string, marker: string, open: number): number {
  for (let at = open + marker.length + 1; at < text.length && text[at] !== "\n"; at++) {
    if (text[at] === "\\") at++;
    else if (text.startsWith(marker, at) && !/\s/.test(text[at - 1])) {
      // "*a **b***": the last of three closes the italics, the two before it the bold inside.
      if (marker === "*" && text.startsWith("***", at - 2) && text[at + 1] !== "*" && /[^\s*]/.test(text[at - 3] ?? " ")) return at;
      // "*a **b** c*": the italics don't end at the bold's asterisks.
      if (marker === "*" && (text[at + 1] === "*" || text[at - 1] === "*")) continue;
      // "***a***": the bold ends at the last two asterisks, leaving the first for the italics inside.
      return marker === "**" && text[at + 2] === "*" ? at + 1 : at;
    }
  }
  return -1;
}

/**
 * Reads the markup of a title: **bold**, *italic*, __underline__, ==highlight== and ~~crossed out~~, inside one
 * another too. A marker counts only when it hugs the text (no space inside it) and is closed on the same line;
 * anything else, and whatever has a backslash in front, is text as typed.
 */
/**
 * Words in a font of their own, "[words]{times}" (one of TEXT_FONTS), or in a size of their own, "[words]{18}" (one of
 * FONT_SIZES), on one line. Brackets inside pair up, so one font's words can hold another's, or a size. "![" is a
 * photo's, never this. Where it opens at `at`: the font or the size, where its words end (the "]") and where it ends
 * (after the "}"); null if it isn't one.
 */
function spanAt(text: string, at: number): { font?: TextFont; size?: number; close: number; end: number } | null {
  if (text[at] !== "[" || text[at - 1] === "!" || (at > 0 && isBackslashed(text, at))) return null;
  let depth = 0;
  for (let i = at + 1; i < text.length && text[i] !== "\n"; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "[") depth++;
    else if (text[i] === "]" && depth > 0) depth--;
    else if (text[i] === "]") {
      const value = text.slice(i).match(/^\]\{([a-z]+|\d+)\}/)?.[1];
      if (i === at + 1 || !value) return null;
      const end = i + value.length + 3;
      if ((TEXT_FONTS as readonly string[]).includes(value)) return { font: value as TextFont, close: i, end };
      if ((FONT_SIZES as readonly number[]).includes(Number(value)) && value[0] !== "0") return { size: Number(value), close: i, end };
      return null;
    }
  }
  return null;
}

/** Whether the character at `at` has a backslash in front that keeps it as text (an even run of them doesn't). */
const isBackslashed = (text: string, at: number) => (text.slice(0, at).match(/\\*$/)![0].length % 2) === 1;

/** The stretch of markup that opens at `at`: its marker and style, and where it closes; null if none does. */
function stretchAt(text: string, at: number): { marker: string; style: MarkupStyle; end: number } | null {
  // "***a** b*" (Ctrl+I over a title that starts in bold): the italics are outside, as they close after the bold does.
  // "***a***" and "***a** b" are left to the bold-first reading below.
  if (text.startsWith("***", at)) {
    const bold = stretchAt(text, at + 1);
    const end = bold?.style === "bold" ? closing(text, "*", bold.end + 1) : -1;
    if (bold && end > bold.end + 1) return { marker: "*", style: "italic", end };
  }
  // An opening marker has text right after it. An asterisk beside another is part of a "**", never italics by itself.
  const found = MARKERS.find(([marker]) => text.startsWith(marker, at) && /\S/.test(text[at + marker.length] ?? " ") && !(marker === "*" && text[at + 1] === "*"));
  const end = found ? closing(text, found[0], at) : -1;
  return found && end >= 0 ? { marker: found[0], style: found[1], end } : null;
}

const isEscape = (text: string, at: number) => text[at] === "\\" && (text[at + 1] === "[" || MARKERS.some(([marker]) => marker[0] === text[at + 1]));

export function parseMarkup(text: string): MarkupNode[] {
  const nodes: MarkupNode[] = [];
  let plain = "";
  for (let at = 0; at < text.length; at++) {
    if (isEscape(text, at)) {
      plain += text[++at];
      continue;
    }
    const span = spanAt(text, at);
    if (span) {
      if (plain) nodes.push(plain);
      plain = "";
      const children = parseMarkup(text.slice(at + 1, span.close));
      nodes.push(span.font ? { style: "font", font: span.font, children } : { style: "size", size: span.size!, children });
      at = span.end - 1;
      continue;
    }
    const stretch = stretchAt(text, at);
    if (!stretch) {
      plain += text[at];
      continue;
    }
    if (plain) nodes.push(plain);
    plain = "";
    const size = stretch.marker.length;
    nodes.push({ style: stretch.style, children: parseMarkup(text.slice(at + size, stretch.end)) });
    at = stretch.end + size - 1;
  }
  if (plain) nodes.push(plain);
  return nodes;
}

/**
 * A stretch of markup in a text: its style (and font or size), from its opening mark to the end of its closing one, and
 * the marks' lengths: the same for a style ("**"), not for a font or a size ("[" and "]{times}").
 */
export interface MarkupRange {
  style: MarkupStyle | SpanKind;
  font?: TextFont;
  size?: number;
  from: number;
  to: number;
  open: number;
  close: number;
}

/** Where each stretch of markup is in `text` (those inside others too), counted from `offset`: as parseMarkup reads them. */
export function markupRanges(text: string, offset = 0): MarkupRange[] {
  const ranges: MarkupRange[] = [];
  for (let at = 0; at < text.length; at++) {
    if (isEscape(text, at)) {
      at++;
      continue;
    }
    const span = spanAt(text, at);
    if (span) {
      const range = { from: offset + at, to: offset + span.end, open: 1, close: span.end - span.close };
      ranges.push(span.font ? { style: "font", font: span.font, ...range } : { style: "size", size: span.size, ...range });
      ranges.push(...markupRanges(text.slice(at + 1, span.close), offset + at + 1));
      at = span.end - 1;
      continue;
    }
    const stretch = stretchAt(text, at);
    if (!stretch) continue;
    const size = stretch.marker.length;
    ranges.push({ style: stretch.style, from: offset + at, to: offset + stretch.end + size, open: size, close: size });
    ranges.push(...markupRanges(text.slice(at + size, stretch.end), offset + at + size));
    at = stretch.end + size - 1;
  }
  return ranges;
}

/** Whether anything in the title is styled. */
export const hasMarkup = (text: string) => parseMarkup(text).some((node) => typeof node !== "string");

const textOf = (nodes: MarkupNode[]): string => nodes.map((node) => (typeof node === "string" ? node : textOf(node.children))).join("");

/** The title as words only, its markup left out: for labels, tooltips and paths, where nothing can be styled. */
export const plainTitle = (text: string) => textOf(parseMarkup(text));

/** A title's first line: a title can run over several lines, and lists, popups and paths show only the first. */
export const firstLine = (title: string) => title.split("\n")[0];

/** A title's first line without its markup: for paths, tooltips and labels. */
export const plainFirstLine = (title: string) => plainTitle(firstLine(title));

/**
 * What Ctrl+B and the like do to a field: the selected text gets the marker around it, or loses it if it has it
 * already; with nothing selected the caret ends up between a new pair. Returns the new text and selection.
 */
export function toggleMarker(text: string, start: number, end: number, marker: string): { text: string; start: number; end: number } {
  const size = marker.length;
  /** How many of the marker's character stand in a row at the end of `before` and the start of `after`: "*" is there in a run of 1 or 3, "**" in one of 2 or 3. */
  const has = (before: string, after: string) => {
    const run = Math.min(before.match(new RegExp(`\\${marker[0]}*$`))![0].length, after.match(new RegExp(`^\\${marker[0]}*`))![0].length);
    return size === 1 ? run % 2 === 1 : run >= 2;
  };
  if (has(text.slice(0, start), text.slice(end))) {
    return { text: text.slice(0, start - size) + text.slice(start, end) + text.slice(end + size), start: start - size, end: end - size };
  }
  const picked = text.slice(start, end);
  if (picked.length > 2 * size && has(picked.split("").reverse().join(""), picked) && has(picked, picked.split("").reverse().join(""))) {
    return { text: text.slice(0, start) + picked.slice(size, -size) + text.slice(end), start, end: end - 2 * size };
  }
  return { text: text.slice(0, start) + marker + picked + marker + text.slice(end), start: start + size, end: end + size };
}

/** A font's or a size's value as written between its braces. */
const valueOf = (range: MarkupRange) => (range.style === "font" ? range.font! : String(range.size));

/**
 * The words from `start` to `end` (on one line) put in a font or a size (`kind`; `value` as written in its braces), or
 * with `value` null taken out of any of their own: the text, and the selection on the same words. Font and size marks
 * the selection reaches into are taken in whole (so brackets never cross), and those of `kind` inside it are taken
 * off, so the words end up in one font (or size).
 */
function setSpan(text: string, start: number, end: number, kind: SpanKind, value: string | null): { text: string; start: number; end: number } {
  const all = markupRanges(text).filter((range) => range.style === "font" || range.style === "size");
  const spans = all.filter((range) => range.style === kind);
  // Exactly its words (or them with their marks): that font or size changed in place.
  const exact = spans.find((span) => (span.from + span.open === start && span.to - span.close === end) || (span.from === start && span.to === end));
  if (exact) {
    const words = text.slice(exact.from + exact.open, exact.to - exact.close);
    const put = value ? `[${words}]{${value}}` : words;
    const at = exact.from + (value ? 1 : 0);
    return { text: text.slice(0, exact.from) + put + text.slice(exact.to), start: at, end: at + words.length };
  }
  // Every mark the selection reaches into, taken in whole (not those it is inside the words of: it goes in them).
  let from = start;
  let to = end;
  for (let grew = true; grew; ) {
    grew = false;
    for (const span of all) {
      const holds = span.from + span.open <= from && span.to - span.close >= to;
      if (!holds && span.from < to && span.to > from && (span.from < from || span.to > to)) {
        from = Math.min(from, span.from);
        to = Math.max(to, span.to);
        grew = true;
      }
    }
  }
  // Words inside one of `kind`'s words, taken out of it: it is split around them.
  const around = spans.filter((span) => span.from + span.open <= from && span.to - span.close >= to).sort((a, b) => b.from - a.from)[0];
  if (!value && around && from < to) {
    const left = text.slice(around.from + around.open, from);
    const right = text.slice(to, around.to - around.close);
    const mark = (words: string) => (words.trim() ? `[${words}]{${valueOf(around)}}` : words);
    const before = text.slice(0, around.from) + mark(left);
    return { text: before + text.slice(from, to) + mark(right) + text.slice(around.to), start: before.length, end: before.length + to - from };
  }
  // Inside the selection, its words without the marks of `kind` there (at any depth).
  const marks = spans.filter((span) => span.from >= from && span.to <= to).flatMap((span) => [[span.from, span.from + span.open], [span.to - span.close, span.to]]);
  let words = "";
  for (let at = from; at < to; at++) if (!marks.some(([markFrom, markTo]) => at >= markFrom && at < markTo)) words += text[at];
  if (!value) return { text: text.slice(0, from) + words + text.slice(to), start: from, end: from + words.length };
  if (!words.trim()) return { text, start, end };
  // The spaces at its ends stay outside, so the marks hug the words.
  const lead = words.match(/^\s*/)![0];
  const trail = words.slice(lead.length).match(/\s*$/)![0];
  const inner = words.slice(lead.length, words.length - trail.length);
  const put = `${lead}[${inner}]{${value}}${trail}`;
  return { text: text.slice(0, from) + put + text.slice(to), start: from + lead.length + 1, end: from + lead.length + 1 + inner.length };
}

/** The words from `start` to `end` (on one line) put in `font`, or with `font` null taken out of any font of their own (see setSpan). */
export const setFont = (text: string, start: number, end: number, font: TextFont | null) => setSpan(text, start, end, "font", font);

/** The words from `start` to `end` (on one line) put in `size`, or with `size` null back to the note's size (see setSpan). */
export const setSize = (text: string, start: number, end: number, size: number | null) => setSpan(text, start, end, "size", size === null ? null : String(size));

/** The innermost font or size mark the words from `at` to `end` are in. */
const innermost = (text: string, kind: SpanKind, at: number, end: number) =>
  markupRanges(text)
    .filter((range) => range.style === kind && range.from + range.open <= at && range.to - range.close >= end)
    .sort((a, b) => b.from - a.from)[0];

/** The font the words at `at` are in by their markup (the innermost); null: the note's own. */
export const fontAt = (text: string, at: number, end = at): TextFont | null => innermost(text, "font", at, end)?.font ?? null;

/** The size the words at `at` are in by their markup (the innermost); null: the note's own. */
export const sizeAt = (text: string, at: number, end = at): number | null => innermost(text, "size", at, end)?.size ?? null;
