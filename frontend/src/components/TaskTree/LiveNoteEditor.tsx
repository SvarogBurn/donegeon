import { defaultKeymap, history, historyKeymap, insertNewline, isolateHistory, redo, undo } from "@codemirror/commands";
import { EditorSelection, EditorState, StateField, Transaction, type Line, type Range, type Text } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, placeholder, runScopeHandlers, type Command, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { useChange } from "../../hooks/mutations";
import { fontFamily, wordSize } from "../../lib/fonts";
import { fontAt, markupRanges, parseMarkup, setFont, setSize, sizeAt, toggleMarker, type MarkupNode, type MarkupStyle } from "../../lib/markup";
import {
  addColumn,
  addRow,
  alignLines,
  alignMark,
  cleanCell,
  clearCells,
  doubledMarker,
  enterOnLine,
  findTables,
  fontLines,
  sizeLines,
  isPhotoLine,
  isTableRow,
  isTableShortcut,
  itemPrefix,
  lineMarks,
  moveColumn,
  moveRow,
  newPhoto,
  newTable,
  placeLine,
  placeTable,
  readPhoto,
  readTable,
  removeColumn,
  removeRow,
  sliceTable,
  withCell,
  writePhoto,
  writeTable,
  type NotePhoto,
  type NoteTable,
  type TableCells,
} from "../../lib/noteText";
import { keepNewPhoto, PhotoError, photoUrl } from "../../lib/photos";
import { photoAlt, photoLooks } from "./NotePhotoView";
import type { NoteEditorProps } from "./NoteEditor";

const MAX_LENGTH = 5000;

/** How much of the window a phone's keyboard covers (0 without one). */
const keyboardCover = () => (window.visualViewport ? Math.max(0, Math.round(window.innerHeight - window.visualViewport.offsetTop - window.visualViewport.height)) : 0);

/** The change that turns `old`, standing at `at` in the note, into `text`: only what differs. */
function changeTo(old: string, text: string, at = 0) {
  let from = 0;
  while (from < old.length && from < text.length && old[from] === text[from]) from++;
  let oldTo = old.length;
  let newTo = text.length;
  while (oldTo > from && newTo > from && old[oldTo - 1] === text[newTo - 1]) {
    oldTo--;
    newTo--;
  }
  return { from: at + from, to: at + oldTo, insert: text.slice(from, newTo) };
}

/** The text replaced by `text`, as one change (only what differs), with the selection from `start` to `end`: an undo step of its own. */
function replaceWith(view: EditorView, text: string, start: number, end = start) {
  view.dispatch({ changes: changeTo(view.state.doc.toString(), text), selection: EditorSelection.range(start, end), scrollIntoView: true, userEvent: "input", annotations: isolateHistory.of("full") });
}

/** Enter on a list item: the next item, or (on an empty one) the end of the list. Elsewhere, an ordinary new line. */
const enterInList: Command = (view) => {
  const { main } = view.state.selection;
  if (!main.empty) return false;
  const line = view.state.doc.lineAt(main.head);
  const enter = enterOnLine(line.text);
  if (!enter) return false;
  if ("endList" in enter) view.dispatch({ changes: { from: line.from, to: line.to }, selection: { anchor: line.from }, scrollIntoView: true, userEvent: "input" });
  else view.dispatch({ ...view.state.replaceSelection("\n" + enter.next), scrollIntoView: true, userEvent: "input" });
  return true;
};

/** Enter (or a space) at the end of a line that reads "//table": the line becomes a new table, its first cell written in. */
const typedTable: Command = (view) => {
  const { main } = view.state.selection;
  const line = view.state.doc.lineAt(main.head);
  if (!main.empty || main.head !== line.to || !isTableShortcut(line.text)) return false;
  putTable(view, line);
  return true;
};
const tableBySpace = EditorView.inputHandler.of((view, from, to, text) => text === " " && from === to && typedTable(view));

/** A space typed after a marker that doubles the one Enter carried on ("* * "): the line keeps one. */
const oneMarker = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== " ") return false;
  const line = view.state.doc.lineAt(from);
  const typed = line.text.slice(0, from - line.from) + text + line.text.slice(to - line.from);
  const fixed = doubledMarker(typed);
  if (fixed === null) return false;
  view.dispatch({ changes: { from: line.from, to: line.to, insert: fixed }, selection: { anchor: line.from + fixed.length }, userEvent: "input" });
  return true;
});

/** Tab / Shift+Tab on a list item: a level in or out (the indent after its alignment mark, if it has one). */
const indentItem =
  (out: boolean): Command =>
  (view) => {
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    if (itemPrefix(line.text) === null) return false;
    const at = line.from + alignMark(line.text).length;
    if (!out) view.dispatch({ changes: { from: at, insert: "  " }, userEvent: "input" });
    else {
      const size = view.state.doc.sliceString(at, line.to).match(/^ {1,2}|^\t/)?.[0].length ?? 0;
      if (size) view.dispatch({ changes: { from: at, to: at + size }, userEvent: "delete" });
    }
    return true;
  };

/** Ctrl+B / I / U: markup around the selection, as in a title. */
const markWith =
  (marker: string): Command =>
  (view) => {
    const { from, to } = view.state.selection.main;
    const marked = toggleMarker(view.state.doc.toString(), from, to, marker);
    replaceWith(view, marked.text, marked.start, marked.end);
    return true;
  };

/** A list item's bullet or number, standing in for its marker while the line isn't being written in. */
class ItemMarker extends WidgetType {
  constructor(
    readonly number: number | undefined,
    readonly width: string,
  ) {
    super();
  }
  eq(other: ItemMarker) {
    return other.number === this.number && other.width === this.width;
  }
  toDOM() {
    const marker = document.createElement("span");
    marker.className = "cm-note-item";
    marker.style.width = this.width;
    if (this.number !== undefined) marker.textContent = `${this.number}.`;
    else marker.append(Object.assign(document.createElement("span"), { className: "note-bullet" }));
    return marker;
  }
  ignoreEvent() {
    return false;
  }
}

const STYLE_CLASS: Record<MarkupStyle, string> = { bold: "markup-bold", italic: "markup-italic", underline: "underline", strike: "line-through", mark: "cm-note-highlight" };
const hidden = Decoration.replace({});
/** A mark shown while it is being written at: faint. */
const faint = Decoration.mark({ class: "cm-note-mark" });

/**
 * The note as it reads, line by line: headings, list items, alignment and markup styled, and the marks that make them
 * hidden, except on the lines the caret or the selection is on (their own marks) and around the stretch it is in
 * (markup's). Out of the field, all of it reads as written.
 */
function readAsWritten(view: EditorView): DecorationSet {
  const { state } = view;
  const focused = view.hasFocus;
  const touches = (from: number, to: number) => focused && state.selection.ranges.some((range) => range.from <= to && range.to >= from);
  const marks: Range<Decoration>[] = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    // A table's rows are its grid's (see TableWidget).
    if (!line.text.trim() || isTableRow(line.text)) continue;
    const { alignEnd, markEnd, tail, line: read } = lineMarks(line.text);
    // A photo's line is its widget's (see PhotoWidget).
    if (read.kind === "blank" || read.kind === "table" || read.kind === "photo") continue;
    const writing = touches(line.from, line.to);
    // A break line: the line drawn across, its dashes faint while it is written on.
    if (read.kind === "rule") {
      marks.push(Decoration.line({ class: "cm-note-rule" }).range(line.from), (writing ? faint : hidden).range(line.from, line.to));
      continue;
    }
    const classes: string[] = [];
    if (read.align) classes.push(read.align === "center" ? "text-center" : "text-right");
    if (read.kind === "heading") classes.push("cm-note-heading", `note-heading-${read.level}`);
    // A list item hangs from its marker: wrapped lines start under its text, not under the bullet.
    const markerWidth = read.kind === "item" ? (read.number === undefined ? "1.25rem" : `${String(read.number).length + 1.5}ch`) : "";
    const hanging = read.kind === "item" && !writing ? `padding-left: calc(${read.depth * 1.25}rem + ${markerWidth}); text-indent: calc(-1 * ${markerWidth})` : "";
    if (classes.length || hanging) marks.push(Decoration.line({ class: classes.join(" "), attributes: hanging ? { style: hanging } : undefined }).range(line.from));

    if (markEnd > 0) {
      if (writing) marks.push(faint.range(line.from, line.from + markEnd));
      else if (read.kind === "item") {
        if (alignEnd) marks.push(hidden.range(line.from, line.from + alignEnd));
        marks.push(Decoration.replace({ widget: new ItemMarker(read.number, markerWidth) }).range(line.from + alignEnd, line.from + markEnd));
      } else marks.push(hidden.range(line.from, line.from + markEnd));
    }
    if (tail < line.text.length) marks.push((writing ? faint : hidden).range(line.from + tail, line.to));

    for (const range of markupRanges(line.text.slice(markEnd, tail), line.from + markEnd)) {
      const look = range.font
        ? Decoration.mark({ class: "markup-font", attributes: { "data-font": range.font, style: `font-family: ${fontFamily(range.font)}` } })
        : range.size
          ? Decoration.mark({ class: "markup-size", attributes: { "data-size": String(range.size), style: `font-size: ${wordSize(range.size)}` } })
          : Decoration.mark({ class: STYLE_CLASS[range.style as MarkupStyle] });
      marks.push(look.range(range.from + range.open, range.to - range.close));
      const marker = touches(range.from, range.to) ? faint : hidden;
      marks.push(marker.range(range.from, range.from + range.open), marker.range(range.to - range.close, range.to));
    }
  }
  return Decoration.set(marks, true);
}

const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = readAsWritten(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.focusChanged || update.viewportChanged) this.decorations = readAsWritten(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/** A table in the note: where its first row starts and its last ends, and how it reads. */
interface TableSpot {
  from: number;
  to: number;
  table: NoteTable;
}

/** The table whose first row starts at `from`; null if there is none. */
function tableFrom(doc: Text, from: number): TableSpot | null {
  let line = doc.lineAt(from);
  if (line.from !== from || !isTableRow(line.text)) return null;
  const lines = [line.text];
  while (line.number < doc.lines && isTableRow(doc.line(line.number + 1).text)) {
    line = doc.line(line.number + 1);
    lines.push(line.text);
  }
  return { from, to: line.to, table: readTable(lines) };
}

/** A table's grid being drawn anew: the field taken away with it isn't the cell, or the note, being left. */
let redrawing = false;

/** `run` (a change the table makes itself) with its grid, or a cell's field, taken away and drawn again: not leaving. */
function quietly(run: () => void) {
  const was = redrawing;
  redrawing = true;
  try {
    run();
  } finally {
    redrawing = was;
  }
}

/** The cell being written in, in each editor: its table's start, its row and column, and its field. */
const openCells = new WeakMap<EditorView, { from: number; row: number; column: number; area: HTMLTextAreaElement }>();

/** A table's grid on the page, found by where the table starts (only drawn while near the screen). */
const tableDom = (view: EditorView, from: number) => Array.from(view.contentDOM.querySelectorAll<HTMLElement>(".cm-note-table")).find((dom) => view.posAtDOM(dom) === from);

/**
 * The table changed to `table` (null: taken out, with its line). A cell being typed in (`step` false) joins the typing
 * around it in one undo step; anything else is a step of its own.
 */
function rewrite(view: EditorView, spot: TableSpot, table: NoteTable | null, step = true) {
  const { doc } = view.state;
  if (table) {
    quietly(() => view.dispatch({ changes: changeTo(doc.sliceString(spot.from, spot.to), writeTable(table), spot.from), userEvent: step ? "input" : "input.type.cell", annotations: step ? isolateHistory.of("full") : [] }));
    return;
  }
  const [from, to] = spot.to < doc.length ? [spot.from, spot.to + 1] : [Math.max(0, spot.from - 1), spot.to];
  quietly(() => view.dispatch({ changes: { from, to }, selection: { anchor: from }, userEvent: "delete", annotations: isolateHistory.of("full") }));
  view.focus();
}

/** The caret to the line before the table or photo (`down` false) or after it, made if the note has none there. */
function leaveTable(view: EditorView, spot: { from: number; to: number }, down: boolean) {
  const { doc } = view.state;
  if (down) view.dispatch(spot.to < doc.length ? { selection: { anchor: spot.to + 1 } } : { changes: { from: spot.to, insert: "\n" }, selection: { anchor: spot.to + 1 }, userEvent: "input" });
  else view.dispatch(spot.from > 0 ? { selection: { anchor: spot.from - 1 } } : { changes: { from: 0, insert: "\n" }, selection: { anchor: 0 }, userEvent: "input" });
  view.focus();
}

const MARKUP_TAG: Record<MarkupStyle, [tag: string, className: string]> = { bold: ["b", "markup-bold"], italic: ["i", "markup-italic"], underline: ["u", ""], strike: ["s", ""], mark: ["mark", "cm-note-highlight"] };
/** Markup as the page's elements, as RichText draws it. */
const markupDom = (nodes: MarkupNode[]): Node[] =>
  nodes.map((node) => {
    if (typeof node === "string") return document.createTextNode(node);
    const [tag, className] = node.style === "font" ? ["span", "markup-font"] : node.style === "size" ? ["span", "markup-size"] : MARKUP_TAG[node.style];
    const element = document.createElement(tag);
    element.className = className;
    if (node.style === "font") {
      element.dataset.font = node.font;
      element.style.fontFamily = fontFamily(node.font);
    }
    if (node.style === "size") {
      element.dataset.size = String(node.size);
      element.style.fontSize = wordSize(node.size);
    }
    element.append(...markupDom(node.children));
    return element;
  });

/** Where a cell's words go: beside its handles (see fillTable). */
const wordsOf = (cell: HTMLElement) => cell.querySelector<HTMLElement>(":scope > .cm-note-words") ?? cell;

/** A cell as it reads (an empty one keeps its row's height). */
function fillCell(cell: HTMLElement, text: string) {
  cell.dataset.text = text;
  wordsOf(cell).replaceChildren(...(text ? markupDom(parseMarkup(text)) : [document.createTextNode("​")]));
}

/** The handles on a table's edges: a row's at its left, a column's above it, the whole table's at its corner. */
const HANDLES = {
  row: { label: (n: number) => `Row ${n}`, title: "Select this row (Shift: and the rows to it). Drag to move it" },
  column: { label: (n: number) => `Column ${n}`, title: "Select this column (Shift: and the columns to it). Drag to move it" },
  table: { label: () => "Table", title: "Select the table (then Ctrl+C copies it, Ctrl+X cuts it). Drag to move it in the note" },
} as const;

/** The table's handle's picture: an arrow four ways, in pixels drawn two to one (a row's or column's is a circle, by its CSS). */
const MOVE_ARROWS = [[4, 0, 1, 1], [3, 1, 3, 1], [4, 2, 1, 5], [3, 7, 3, 1], [4, 8, 1, 1], [0, 4, 1, 1], [1, 3, 1, 3], [2, 4, 5, 1], [7, 3, 1, 3], [8, 4, 1, 1]];
function moveIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [name, value] of Object.entries({ viewBox: "0 0 9 9", width: 18, height: 18, "shape-rendering": "crispEdges", fill: "currentColor", "aria-hidden": "true" })) svg.setAttribute(name, String(value));
  for (const [x, y, width, height] of MOVE_ARROWS) {
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    for (const [name, value] of Object.entries({ x, y, width, height })) rect.setAttribute(name, String(value));
    svg.append(rect);
  }
  return svg;
}

function handle(kind: keyof typeof HANDLES, index: number) {
  const button = Object.assign(document.createElement("button"), { type: "button", tabIndex: -1, className: `cm-note-handle cm-note-handle-${kind}`, title: HANDLES[kind].title });
  if (kind === "table") button.append(moveIcon());
  button.dataset.handle = kind;
  button.dataset.index = String(index);
  button.setAttribute("aria-label", `Select: ${HANDLES[kind].label(index + 1)}`);
  return button;
}

const COLUMN_ALIGN = { center: "text-center", right: "text-right" } as const;

/** A table's rows drawn in its grid, every cell knowing its row and column. */
function fillTable(grid: HTMLTableElement, { header, aligns, rows }: NoteTable) {
  const row = (cells: string[], r: number) => {
    const tr = document.createElement("tr");
    tr.append(
      ...cells.map((text, c) => {
        const cell = document.createElement(header && r === 0 ? "th" : "td");
        if (header && r === 0) cell.setAttribute("scope", "col");
        cell.dataset.row = String(r);
        cell.dataset.column = String(c);
        cell.className = aligns[c] ? COLUMN_ALIGN[aligns[c]] : "";
        const words = document.createElement("div");
        words.className = "cm-note-words";
        cell.append(words);
        if (c === 0) cell.append(handle("row", r));
        if (r === 0) cell.append(handle("column", c));
        if (r === 0 && c === 0) cell.append(handle("table", 0));
        fillCell(cell, text);
        return cell;
      }),
    );
    return tr;
  };
  const body = document.createElement("tbody");
  body.append(...rows.slice(header ? 1 : 0).map((cells, i) => row(cells, i + (header ? 1 : 0))));
  if (!header) return grid.replaceChildren(body);
  const head = document.createElement("thead");
  head.append(row(rows[0], 0));
  grid.replaceChildren(head, body);
}

/** A cell's field as tall as its words. */
function fitArea(area: HTMLTextAreaElement) {
  area.style.height = "auto";
  area.style.height = `${area.scrollHeight}px`;
}

/** Whether the field holds one line, so ↑ / ↓ go straight to the row above or below. */
function isOneLine(area: HTMLTextAreaElement) {
  const style = getComputedStyle(area);
  return area.scrollHeight < 1.8 * (parseFloat(style.lineHeight) || 1.2 * parseFloat(style.fontSize));
}

/**
 * Writing in a table's cell: a field takes the cell's place, with the caret at `caret` (its end by default). Taken out
 * of the table's size, the nearest cell. Another cell's field goes as this one comes.
 */
function openCell(view: EditorView, from: number, row: number, column: number, caret?: number) {
  const spot = tableFrom(view.state.doc, from);
  const dom = spot && tableDom(view, from);
  if (!spot || !dom) return;
  row = Math.max(0, Math.min(row, spot.table.rows.length - 1));
  column = Math.max(0, Math.min(column, spot.table.aligns.length - 1));
  const cell = dom.querySelector<HTMLElement>(`[data-row="${row}"][data-column="${column}"]`);
  if (!cell) return;
  const area = document.createElement("textarea");
  area.className = "cm-note-cell";
  area.rows = 1;
  area.cols = 1;
  area.enterKeyHint = "next";
  area.value = spot.table.rows[row][column];
  area.setAttribute("aria-label", `Table, row ${row + 1}, column ${column + 1}`);
  // As wide as the cell was, so the column doesn't shrink under it.
  const style = getComputedStyle(cell);
  area.style.minWidth = `${cell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px`;
  openCells.set(view, { from, row, column, area });
  wordsOf(cell).replaceChildren(area);
  fitArea(area);
  cellEvents(view, area, row, column);
  area.focus();
  area.setSelectionRange(caret ?? area.value.length, caret ?? area.value.length);
}

/** The table the field is in, as it is now. */
const spotOf = (view: EditorView, area: HTMLElement) => {
  const dom = area.closest<HTMLElement>(".cm-note-table");
  return dom && tableFrom(view.state.doc, view.posAtDOM(dom));
};

/** What is typed in the field put in its cell. Not taken (the note would be too long), the field goes back to the cell. */
function writeCell(view: EditorView, area: HTMLTextAreaElement, row: number, column: number, step = false) {
  const spot = spotOf(view, area);
  if (!spot) return;
  rewrite(view, spot, withCell(spot.table, row, column, area.value), step);
  const now = tableFrom(view.state.doc, spot.from)?.table.rows[row]?.[column];
  if (now !== undefined && now !== cleanCell(area.value)) area.value = now;
}

const CELL_MARKS: Record<string, string> = { b: "**", i: "*", u: "__" };

/**
 * A cell's field: what is typed goes into the note at once. Tab / Shift+Tab: the next cell or the one before (Tab in the
 * last makes a row); Enter: the cell below (on the last row, a new row); ↑ / ↓ the row above or below, and off the
 * table to the line before or after it; ← / → at the field's start or end, the cell before or after. Ctrl+B / I / U
 * mark as in the text, Ctrl+Z / Y undo and redo the note, Escape stops writing. Left, it reads as written again.
 */
function cellEvents(view: EditorView, area: HTMLTextAreaElement, row: number, column: number) {
  const go = (spot: TableSpot, r: number, c: number, caret?: number) => {
    const { rows } = spot.table;
    if (r < 0) return leaveTable(view, spot, false);
    if (r >= rows.length) return leaveTable(view, spot, true);
    openCell(view, spot.from, r, c, caret);
  };
  const grow = (spot: TableSpot, r: number, c: number) => {
    rewrite(view, spot, addRow(spot.table, spot.table.rows.length));
    openCell(view, spot.from, r, c);
  };
  area.addEventListener("input", () => {
    // Pasted lines: one line in a cell.
    if (area.value.includes("\n")) {
      const at = area.selectionStart;
      area.value = area.value.replace(/\n/g, " ");
      area.setSelectionRange(at, at);
    }
    fitArea(area);
    writeCell(view, area, row, column);
  });
  area.addEventListener("beforeinput", (e) => {
    if (e.inputType !== "insertLineBreak" && e.inputType !== "insertParagraph") return;
    // A phone's Enter key: as Enter.
    e.preventDefault();
    area.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  area.addEventListener("keydown", (e) => {
    const spot = spotOf(view, area);
    if (!spot || e.isComposing) return;
    const { rows, aligns } = spot.table;
    const last = { row: rows.length - 1, column: aligns.length - 1 };
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const atStart = area.selectionStart === 0 && area.selectionEnd === 0;
    const atEnd = area.selectionStart === area.value.length && area.selectionEnd === area.value.length;
    const plain = !mod && !e.altKey;
    if (e.key === "Escape") runScopeHandlers(view, e, "editor");
    else if (mod && !e.altKey && key === "z") quietly(() => (e.shiftKey ? redo : undo)(view));
    else if (mod && !e.altKey && key === "y") quietly(() => redo(view));
    else if (mod && !e.altKey && !e.shiftKey && CELL_MARKS[key]) {
      const marked = toggleMarker(area.value, area.selectionStart, area.selectionEnd, CELL_MARKS[key]);
      area.value = marked.text;
      area.setSelectionRange(marked.start, marked.end);
      writeCell(view, area, row, column, true);
    } else if (e.key === "Tab" && plain && e.shiftKey) {
      if (column > 0) go(spot, row, column - 1);
      else if (row > 0) go(spot, row - 1, last.column);
    } else if (e.key === "Tab" && plain) {
      if (column < last.column) go(spot, row, column + 1);
      else if (row < last.row) go(spot, row + 1, 0);
      else grow(spot, row + 1, 0);
    } else if (e.key === "Enter" && plain) {
      if (row < last.row) go(spot, row + 1, column);
      else grow(spot, row + 1, column);
    } else if (e.key === "ArrowUp" && plain && !e.shiftKey && (atStart || isOneLine(area))) go(spot, row - 1, column);
    else if (e.key === "ArrowDown" && plain && !e.shiftKey && (atEnd || isOneLine(area))) go(spot, row + 1, column);
    else if (e.key === "ArrowLeft" && plain && !e.shiftKey && atStart) {
      if (column > 0) go(spot, row, column - 1);
      else go(spot, row - 1, last.column);
    } else if (e.key === "ArrowRight" && plain && !e.shiftKey && atEnd) {
      if (column < last.column) go(spot, row, column + 1, 0);
      else go(spot, row + 1, 0, 0);
    } else return;
    e.preventDefault();
  });
  area.addEventListener("blur", () => {
    // Taken away as its table was drawn again: it is opened again (see `cellsKept`).
    if (redrawing || !area.isConnected) return;
    if (openCells.get(view)?.area === area) openCells.delete(view);
    // Once the focus is where it went: taken out now, the field would leave from nowhere, and the editor couldn't
    // tell going to another cell from leaving.
    setTimeout(() => {
      const cell = area.closest<HTMLElement>("td, th");
      if (!cell || document.activeElement === area) return;
      fillCell(cell, spotOf(view, area)?.table.rows[row]?.[column] ?? cleanCell(area.value));
    });
  });
}

type PickKind = "row" | "column" | "table";
type Corner = { row: number; column: number };
/**
 * What is selected in each editor's table (its grid has the focus, not a cell): a block of cells, `asked` as it was
 * picked (a row taken out and brought back by Ctrl+Z is selected again, not the one before it), and the corner it was
 * picked from, which Shift+click stretches it from.
 */
const picks = new WeakMap<EditorView, { dom: HTMLElement; from: number; cells: TableCells; asked: TableCells; anchor: Corner }>();

/** The cells from one corner to the other, whichever way round. */
const between = (a: Corner, b: Corner): TableCells => ({ top: Math.min(a.row, b.row), left: Math.min(a.column, b.column), bottom: Math.max(a.row, b.row), right: Math.max(a.column, b.column) });

/** A row's cells (`kind` row, rows `from` to `to`), a column's, or the whole table's. */
function blockOf(table: NoteTable, kind: PickKind, from: number, to = from): TableCells {
  const last = { row: table.rows.length - 1, column: table.aligns.length - 1 };
  if (kind === "row") return { top: Math.min(from, to), bottom: Math.max(from, to), left: 0, right: last.column };
  if (kind === "column") return { top: 0, bottom: last.row, left: Math.min(from, to), right: Math.max(from, to) };
  return { top: 0, left: 0, bottom: last.row, right: last.column };
}

/** The whole note's text replaced by `text` (a table moved): one change of what differs, an undo step of its own. */
function replaceNote(view: EditorView, text: string) {
  quietly(() => view.dispatch({ changes: changeTo(view.state.doc.toString(), text), userEvent: "move", annotations: isolateHistory.of("full") }));
}

/**
 * A block of cells selected (highlighted, and its grid given the focus, so the keys below act on it): the cell being
 * written in closes. Called again after every change, as rows and columns may have moved.
 */
function pick(view: EditorView, from: number, cells: TableCells, anchor: Corner = { row: cells.top, column: cells.left }) {
  const spot = tableFrom(view.state.doc, from);
  const dom = spot && tableDom(view, from);
  if (!spot || !dom) return;
  const fit = (at: number, last: number) => Math.max(0, Math.min(at, last));
  const rows = spot.table.rows.length - 1;
  const columns = spot.table.aligns.length - 1;
  const shown = { top: fit(cells.top, rows), bottom: fit(cells.bottom, rows), left: fit(cells.left, columns), right: fit(cells.right, columns) };
  picks.set(view, { dom, from, cells: shown, asked: cells, anchor: { row: fit(anchor.row, rows), column: fit(anchor.column, columns) } });
  paint(dom, shown, spot.table);
  if (document.activeElement !== dom) dom.focus({ preventScroll: true });
}

/** The selection's highlight (none: `cells` null); a row's, a column's or the table's handle shows pressed when all of it is in. */
function paint(dom: HTMLElement, cells: TableCells | null, table?: NoteTable) {
  const has = (r: number, c: number) => Boolean(cells && r >= cells.top && r <= cells.bottom && c >= cells.left && c <= cells.right);
  for (const cell of dom.querySelectorAll<HTMLElement>("[data-row]")) cell.classList.toggle("cm-note-picked", has(Number(cell.dataset.row), Number(cell.dataset.column)));
  const wide = Boolean(cells && table && cells.left === 0 && cells.right === table.aligns.length - 1);
  const tall = Boolean(cells && table && cells.top === 0 && cells.bottom === table.rows.length - 1);
  for (const button of dom.querySelectorAll<HTMLElement>("[data-handle]")) {
    const at = Number(button.dataset.index);
    const pressed = button.dataset.handle === "table" ? wide && tall : button.dataset.handle === "row" ? wide && has(at, cells!.left) : tall && has(cells!.top, at);
    button.setAttribute("aria-pressed", String(pressed));
  }
}

/**
 * The keys on a selection: Delete takes out the rows (or columns) it covers whole, or else empties its cells; Backspace
 * only empties them. Escape, Tab or Enter go back to writing in its first cell. Ctrl+Z / Y undo and redo the note.
 */
function pickKeys(view: EditorView, e: KeyboardEvent) {
  const picked = picks.get(view);
  const spot = picked && tableFrom(view.state.doc, picked.from);
  if (!picked || !spot || e.target !== picked.dom) return;
  const { cells, anchor } = picked;
  const { table } = spot;
  const mod = e.ctrlKey || e.metaKey;
  const again = (block: TableCells) => pick(view, spot.from, block, anchor);
  if (e.key === "Escape" || e.key === "Tab" || e.key === "Enter") openCell(view, spot.from, cells.top, cells.left);
  else if (mod && !e.altKey && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {
    quietly(() => (e.key.toLowerCase() === "z" && !e.shiftKey ? undo : redo)(view));
    if (tableFrom(view.state.doc, spot.from)) again(picked.asked);
    else view.focus();
  } else if (e.key === "Delete" || e.key === "Backspace") {
    if (takeOut(view, spot, cells, e.key === "Backspace")) again(cells);
  } else return;
  e.preventDefault();
}

/**
 * The cells selected taken out: the rows (or columns) they cover whole, the whole table if that is all of it, or else
 * only their words (as `emptyOnly` always does). Whether the table is still there.
 */
function takeOut(view: EditorView, spot: TableSpot, cells: TableCells, emptyOnly = false): boolean {
  const { table } = spot;
  const wide = cells.left === 0 && cells.right === table.aligns.length - 1;
  const tall = cells.top === 0 && cells.bottom === table.rows.length - 1;
  const next =
    emptyOnly || (!wide && !tall)
      ? clearCells(table, cells)
      : wide
        ? removeRow(table, cells.top, cells.bottom - cells.top + 1)
        : removeColumn(table, cells.left, cells.right - cells.left + 1);
  rewrite(view, spot, next);
  return Boolean(next);
}

/**
 * Copy, cut and paste on a table's selection (a block of cells, rows, columns or the whole table, its grid focused):
 * copied as a table of its own (markdown's rows), which pasted anywhere in a note is a table again; cut is copied, then
 * taken out as Delete does. Pasted while a table is selected, it goes in on a line of its own under the table.
 */
function clipboardOnPick(view: EditorView, dom: HTMLElement, e: ClipboardEvent) {
  const picked = picks.get(view);
  const spot = picked?.dom === dom && tableFrom(view.state.doc, picked.from);
  if (!picked || !spot || !e.clipboardData) return;
  e.preventDefault();
  if (e.type === "paste") {
    const text = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
    if (!text) return;
    const insert = `\n${text}`;
    view.dispatch({ changes: { from: spot.to, insert }, selection: { anchor: spot.to + insert.length }, scrollIntoView: true, userEvent: "input.paste", annotations: isolateHistory.of("full") });
    view.focus();
    return;
  }
  e.clipboardData.setData("text/plain", writeTable(sliceTable(spot.table, picked.cells)));
  if (e.type === "cut") {
    if (takeOut(view, spot, picked.cells)) pick(view, spot.from, picked.cells, picked.anchor);
  }
}

/**
 * Cells swept with the mouse (pressed in one, let go in another): the block between them selected, as it is swept. A
 * press let go in the same cell is a click.
 */
function sweepCells(view: EditorView, dom: HTMLElement, first: HTMLElement) {
  const corner = { row: Number(first.dataset.row), column: Number(first.dataset.column) };
  let swept = false;
  const onMove = (e: PointerEvent) => {
    const cell = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("td, th");
    if (!cell || !dom.contains(cell)) return;
    const end = { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
    if (!swept && end.row === corner.row && end.column === corner.column) return;
    swept = true;
    e.preventDefault();
    pick(view, view.posAtDOM(dom), between(corner, end), corner);
  };
  const onUp = () => {
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    // The click that ends a sweep isn't one on a cell.
    if (swept) dom.dataset.swept = "";
  };
  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", onUp);
}

/** What scrolls the editor: the nearest box around it that scrolls, else the page. */
function scrollerOf(element: HTMLElement): Element {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight) return at;
  }
  return document.scrollingElement ?? document.documentElement;
}

/** The line where a dragged row (above / below a row) or column (left / right of a column) will go. */
const DROP_MARKS = ["cm-note-drop-before", "cm-note-drop-after", "cm-note-drop-left", "cm-note-drop-right"];

/**
 * A handle pressed: let go where it was, it selects its row, column or table; dragged, it moves it, to where a blue line
 * shows (rows and columns among their own, by the middle of each; the table before or after a line of the note).
 */
function dragHandle(view: EditorView, dom: HTMLElement, button: HTMLElement, down: PointerEvent) {
  const kind = button.dataset.handle as PickKind;
  const index = Number(button.dataset.index);
  const start = { x: down.clientX, y: down.clientY };
  let dragging = false;
  // Rows and columns: where it would go (before which one); the table: before which line of the note.
  let target: number | null = null;
  const line = Object.assign(document.createElement("div"), { className: "cm-note-drop-line" });
  const clear = () => {
    line.remove();
    for (const marked of dom.querySelectorAll(DROP_MARKS.map((mark) => `.${mark}`).join())) marked.classList.remove(...DROP_MARKS);
  };
  const cellsAlong = () =>
    kind === "row" ? Array.from(dom.querySelectorAll<HTMLElement>('[data-column="0"]')) : Array.from(dom.querySelectorAll<HTMLElement>('[data-row="0"]'));
  // The table held near the top or bottom of what scrolls: it scrolls on, so the table goes anywhere in a long note.
  const scroller = scrollerOf(view.dom);
  let pointer = start;
  let frame = 0;
  const scroll = () => {
    const box = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const speed = pointer.y < box.top + 56 ? -12 : pointer.y > box.bottom - 56 ? 12 : 0;
    if (speed) {
      scroller.scrollBy(0, speed);
      onMove({ clientX: pointer.x, clientY: pointer.y });
    }
    frame = requestAnimationFrame(scroll);
  };
  const onMove = (e: { clientX: number; clientY: number }) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (!dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return;
    if (!dragging && kind === "table") frame = requestAnimationFrame(scroll);
    dragging = true;
    clear();
    if (kind === "table") {
      const { doc } = view.state;
      const block = view.lineBlockAtHeight(e.clientY - view.documentTop);
      const isBefore = e.clientY < view.documentTop + block.top + block.height / 2;
      target = isBefore ? doc.lineAt(block.from).number - 1 : doc.lineAt(block.to).number;
      const top = view.documentTop + block.top + (isBefore ? 0 : block.height) - view.dom.getBoundingClientRect().top;
      line.style.top = `${top - 1}px`;
      view.dom.append(line);
      return;
    }
    const cells = cellsAlong();
    const middle = (cell: HTMLElement) => {
      const box = cell.getBoundingClientRect();
      return kind === "row" ? box.top + box.height / 2 : box.left + box.width / 2;
    };
    const at = kind === "row" ? e.clientY : e.clientX;
    target = cells.findIndex((cell) => at < middle(cell));
    if (target < 0) target = cells.length;
    const marked = target < cells.length ? cells[target] : cells[cells.length - 1];
    const which = DROP_MARKS[(kind === "row" ? 0 : 2) + (target < cells.length ? 0 : 1)];
    for (const cell of dom.querySelectorAll<HTMLElement>(`[data-${kind}="${marked.dataset[kind]}"]`)) cell.classList.add(which);
  };
  const onUp = () => {
    button.removeEventListener("pointermove", onMove);
    button.removeEventListener("pointerup", onUp);
    button.removeEventListener("pointercancel", onUp);
    cancelAnimationFrame(frame);
    clear();
    const spot = tableFrom(view.state.doc, view.posAtDOM(dom));
    if (!spot) return;
    if (!dragging || target === null) {
      // Shift: the rows (or columns) from the one selected before to this one.
      const picked = picks.get(view);
      if (down.shiftKey && picked?.dom === dom && kind !== "table") {
        return pick(view, spot.from, blockOf(spot.table, kind, kind === "row" ? picked.anchor.row : picked.anchor.column, index), picked.anchor);
      }
      const block = blockOf(spot.table, kind, index);
      return pick(view, spot.from, block, { row: block.top, column: block.left });
    }
    if (kind === "table") {
      const moved = placeTable(view.state.doc.toString(), spot.from, spot.to, target);
      if (moved.from !== spot.from || moved.text !== view.state.doc.toString()) replaceNote(view, moved.text);
      return pick(view, moved.from, blockOf(spot.table, "table", 0));
    }
    // Taken out first, the places after it are one less.
    const to = target > index ? target - 1 : target;
    if (to !== index) rewrite(view, spot, kind === "row" ? moveRow(spot.table, index, to) : moveColumn(spot.table, index, to));
    pick(view, spot.from, blockOf(spot.table, kind, to));
  };
  button.setPointerCapture(down.pointerId);
  button.addEventListener("pointermove", onMove);
  button.addEventListener("pointerup", onUp);
  button.addEventListener("pointercancel", onUp);
}

/** The buttons under a table being written in: what each does to the table (by the cells selected), and which cell is written in after. */
const TABLE_BUTTONS: { name: string; title: string; run: (table: NoteTable, cells: TableCells) => [NoteTable | null, number, number] }[] = [
  { name: "+ Row", title: "A new row under this one", run: (table, { bottom, left }) => [addRow(table, bottom + 1), bottom + 1, left] },
  { name: "+ Column", title: "A new column right of this one", run: (table, { top, right }) => [addColumn(table, right + 1), top, right + 1] },
  { name: "− Row", title: "Takes this row out (or the rows selected)", run: (table, { top, bottom, left }) => [removeRow(table, top, bottom - top + 1), top, left] },
  { name: "− Column", title: "Takes this column out (or the columns selected)", run: (table, { top, left, right }) => [removeColumn(table, left, right - left + 1), top, left] },
  { name: "Header", title: "The first row as the table's header", run: (table, { top, left }) => [{ ...table, header: !table.header }, top, left] },
  // (Handled apart: it selects, nothing changes.)
  { name: "Select table", title: "Selects the whole table: then Ctrl+C copies it, Ctrl+X cuts it, Delete takes it out. To move it, drag the arrows at its corner", run: (table) => [table, 0, 0] },
  { name: "Delete table", title: "Takes the whole table out", run: () => [null, 0, 0] },
];

const shapeOf = ({ header, rows, aligns }: NoteTable) => `${header}:${rows.length}x${aligns.length}`;

/**
 * A table, always a grid to write in: a tap on a cell writes there (see openCell), and while one is written in, the
 * table's buttons show under it. CodeMirror leaves what happens in it alone; each change goes into the note's text.
 */
class TableWidget extends WidgetType {
  constructor(readonly table: NoteTable) {
    super();
  }
  eq(other: TableWidget) {
    return writeTable(other.table) === writeTable(this.table);
  }
  toDOM(view: EditorView) {
    const dom = document.createElement("div");
    dom.className = "cm-note-table";
    const wrap = document.createElement("div");
    wrap.className = "note-table-wrap";
    const grid = document.createElement("table");
    grid.className = "note-table";
    wrap.append(grid);
    const bar = document.createElement("div");
    bar.className = "cm-note-table-bar";
    bar.append(
      ...TABLE_BUTTONS.map(({ name, title, run }) => {
        const button = Object.assign(document.createElement("button"), { type: "button", className: "btn-quiet font-pixel text-[8px]", textContent: name, title });
        if (name === "Header") button.dataset.header = "";
        button.addEventListener("click", () => {
          const spot = tableFrom(view.state.doc, view.posAtDOM(dom));
          if (!spot) return;
          if (name === "Select table") return pick(view, spot.from, blockOf(spot.table, "table", 0));
          const open = openCells.get(view);
          const picked = picks.get(view);
          // The cells selected, else the cell being written in, else the last row.
          const last = spot.table.rows.length - 1;
          const cells = picked?.dom === dom ? picked.cells : open && dom.contains(open.area) ? between(open, open) : { top: last, bottom: last, left: 0, right: 0 };
          const [table, row, column] = run(spot.table, cells);
          rewrite(view, spot, table);
          if (table) openCell(view, spot.from, row, column);
        });
        return button;
      }),
    );
    dom.append(wrap, bar);
    // Focused while a row, a column or the table is selected (see pick).
    dom.tabIndex = -1;
    dom.addEventListener("keydown", (e) => pickKeys(view, e));
    for (const kind of ["copy", "cut", "paste"] as const) dom.addEventListener(kind, (e) => clipboardOnPick(view, dom, e));
    dom.addEventListener("focusout", (e) => {
      if (e.target !== dom || picks.get(view)?.dom !== dom) return;
      picks.delete(view);
      paint(dom, null);
    });
    dom.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const button = (e.target as HTMLElement).closest<HTMLElement>("[data-handle]");
      if (button) {
        e.preventDefault();
        return dragHandle(view, dom, button, e);
      }
      // With a mouse, cells are swept to select them (a finger scrolls instead; it has the handles).
      const cell = (e.target as HTMLElement).closest<HTMLElement>("td, th");
      if (cell && e.pointerType === "mouse" && !e.shiftKey) sweepCells(view, dom, cell);
    });
    // Kept where it is (in the cell being written in): a tap on a cell opens it once it's a click, a button acts.
    dom.addEventListener("mousedown", (e) => {
      const target = e.target as HTMLElement;
      if ((!target.closest("textarea") || e.shiftKey) && target.closest("td, th, button")) e.preventDefault();
    });
    dom.addEventListener("click", (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>("td, th");
      const swept = dom.dataset.swept !== undefined;
      delete dom.dataset.swept;
      if (!cell || swept || (e.target as HTMLElement).closest("[data-handle]")) return;
      const at = { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
      // Shift+click: the cells from the one being written in (or the selection's corner) to this one.
      const open = openCells.get(view);
      const picked = picks.get(view);
      const anchor = picked?.dom === dom ? picked.anchor : open && dom.contains(open.area) ? { row: open.row, column: open.column } : null;
      if (e.shiftKey && anchor) return pick(view, view.posAtDOM(dom), between(anchor, at), anchor);
      if (!cell.querySelector("textarea")) openCell(view, view.posAtDOM(dom), at.row, at.column);
    });
    this.updateDOM(dom);
    return dom;
  }
  /** Drawn again in place: the cell being written in keeps its field (and the caret), unless the table's shape changed. */
  updateDOM(dom: HTMLElement) {
    const grid = dom.querySelector("table")!;
    dom.querySelector<HTMLElement>("[data-header]")?.setAttribute("aria-pressed", String(this.table.header));
    if (dom.dataset.shape !== shapeOf(this.table)) {
      dom.dataset.shape = shapeOf(this.table);
      quietly(() => fillTable(grid, this.table));
      return true;
    }
    for (const cell of grid.querySelectorAll<HTMLElement>("[data-row]")) {
      const align = this.table.aligns[Number(cell.dataset.column)];
      const text = this.table.rows[Number(cell.dataset.row)][Number(cell.dataset.column)];
      // Only its place: a selection's highlight stays.
      cell.classList.remove(...Object.values(COLUMN_ALIGN));
      if (align) cell.classList.add(COLUMN_ALIGN[align]);
      const area = cell.querySelector("textarea");
      if (area && cleanCell(area.value) !== text) {
        area.value = text;
        fitArea(area);
      } else if (!area && cell.dataset.text !== text) fillCell(cell, text);
    }
    return true;
  }
  ignoreEvent() {
    return true;
  }
}

/** The tables among the lines from `from` to `to` and any table they're in or next to: their grids, and the stretch read. */
function tablesIn(doc: Text, from: number, to: number) {
  let first = doc.lineAt(from);
  let last = doc.lineAt(to);
  while (first.number > 1 && isTableRow(doc.line(first.number - 1).text)) first = doc.line(first.number - 1);
  while (last.number < doc.lines && isTableRow(doc.line(last.number + 1).text)) last = doc.line(last.number + 1);
  const grids = findTables(doc.sliceString(first.from, last.to)).map(({ from, to, table }) => Decoration.replace({ block: true, widget: new TableWidget(table) }).range(first.from + from, first.from + to));
  return { from: first.from, to: last.to, grids };
}

/**
 * The note's tables, each drawn as its grid in place of its lines (a field: grids that take whole lines can't come from
 * a plugin). A change reads again only the lines it touched, and the tables around them; the caret steps over a grid.
 * A row being typed ("| a | b |", `typing`: its line's start) stays text, its table with it, while the caret is on its
 * line: its first closing "|" would make it a grid before the rest of it is written.
 */
const tables = StateField.define<{ grids: DecorationSet; typing: number | null }>({
  create: (state) => ({ grids: Decoration.set(tablesIn(state.doc, 0, state.doc.length).grids), typing: null }),
  update({ grids, typing }, tr) {
    let from = tr.newDoc.length;
    let to = 0;
    if (tr.docChanged) {
      grids = grids.map(tr.changes);
      if (typing !== null) typing = tr.changes.mapPos(typing);
      tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
        from = Math.min(from, fromB);
        to = Math.max(to, toB);
      });
    }
    const line = tr.newDoc.lineAt(tr.newSelection.main.head);
    // (Typing in a grid's cell is typing too, for undo, but not on a row.)
    const isTyped = tr.docChanged && tr.isUserEvent("input.type") && !tr.isUserEvent("input.type.cell") && isTableRow(line.text);
    const next = isTyped || (typing === line.from && isTableRow(line.text)) ? line.from : null;
    // The caret gone off the row typed: its table is read again, now as a grid.
    if (typing !== null && next === null) {
      from = Math.min(from, typing);
      to = Math.max(to, typing);
    }
    if (from > to) return { grids, typing: next };
    const read = tablesIn(tr.newDoc, from, to);
    const add = next === null ? read.grids : read.grids.filter((grid) => grid.from > next || grid.to < next);
    return { grids: grids.update({ filterFrom: read.from, filterTo: read.to, filter: () => false, add }), typing: next };
  },
  provide: (field) => [EditorView.decorations.from(field, (value) => value.grids), EditorView.atomicRanges.of((view) => view.state.field(field).grids)],
});

/** The grid a position is at (from its first row's start to its last row's end); null where there is none. */
function gridAt(state: EditorState, at: number) {
  let found: { from: number; to: number } | null = null;
  state.field(tables).grids.between(at, at, (from, to) => void (found = { from, to }));
  return found as { from: number; to: number } | null;
}

/**
 * The tables a selection in the text takes in whole (swept over with the mouse, Shift+arrows, Ctrl+A) shown selected,
 * as the words around them are: copied, cut or dragged with them, a table goes too (its lines are the note's).
 */
const tablesSelected = EditorView.updateListener.of((update) => {
  if (!(update.selectionSet || update.docChanged || update.focusChanged || update.viewportChanged)) return;
  const { view, state } = update;
  const ranges = view.hasFocus ? state.selection.ranges.filter((range) => !range.empty) : [];
  state.field(tables).grids.between(0, state.doc.length, (from, to) => {
    tableDom(view, from)?.classList.toggle("cm-note-in-selection", ranges.some((range) => range.from <= from && range.to >= to));
  });
});

/**
 * Lines pasted into the text whose first (or last) is a table's row, at a caret with words before (or after) it on its
 * line: put on lines of their own, so they read as a table and the words stay as they were.
 */
const pasteTables = EditorView.domEventHandlers({
  paste(e, view) {
    const text = e.clipboardData?.getData("text/plain").replace(/\r\n?/g, "\n");
    if (!text) return false;
    const lines = text.split("\n");
    const { from, to } = view.state.selection.main;
    const line = view.state.doc.lineAt(from);
    const endLine = view.state.doc.lineAt(to);
    const before = isTableRow(lines[0]) && view.state.doc.sliceString(line.from, from).trim() ? "\n" : "";
    const after = isTableRow(lines[lines.length - 1]) && view.state.doc.sliceString(to, endLine.to).trim() ? "\n" : "";
    if (!before && !after) return false;
    e.preventDefault();
    const insert = before + text + after;
    view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true, userEvent: "input.paste" });
    return true;
  },
});

/**
 * The cell being written in, kept: drawn again (its table changed shape, undone or redone), it is opened again where
 * it was. And the caret, come to rest on a table (← / → from beside it, a click at its edge, a row's closing "|"
 * typed): the nearest cell is written in instead, or under a table that ends the note, a new line.
 */
const cellsKept = EditorView.updateListener.of((update) => {
  const { view, state } = update;
  const open = openCells.get(view);
  // (Something put at the table's very start is its own: an alignment mark.)
  if (open && update.docChanged) open.from = update.changes.mapPos(open.from, -1);
  if (open && !open.area.isConnected) {
    const caret = open.area.selectionStart;
    queueMicrotask(() => {
      if (openCells.get(view) !== open || open.area.isConnected) return;
      openCells.delete(view);
      if (tableFrom(view.state.doc, open.from)) openCell(view, open.from, open.row, open.column, caret);
      else view.focus();
    });
    return;
  }
  const { main } = state.selection;
  if (!view.hasFocus || !main.empty || !(update.selectionSet || update.docChanged || update.focusChanged)) return;
  const grid = gridAt(state, main.head);
  if (!grid) return;
  queueMicrotask(() => {
    if (!view.hasFocus || view.state.selection.main.head !== main.head || view.state.doc !== state.doc) return;
    const from = grid.from;
    const spot = tableFrom(state.doc, from);
    if (!spot) return;
    if (main.head === state.doc.length) view.dispatch({ changes: { from: spot.to, insert: "\n" }, selection: { anchor: spot.to + 1 }, annotations: Transaction.addToHistory.of(false) });
    else if (main.head === spot.from) openCell(view, from, 0, 0, 0);
    else openCell(view, from, spot.table.rows.length - 1, spot.table.aligns.length - 1);
  });
});

/** ↓ / ↑ from the line just above or below a table: into its first or last row (not while a long line still wraps on). */
const intoTable =
  (down: boolean): Command =>
  (view) => {
    const { state } = view;
    const { main } = state.selection;
    if (!main.empty) return false;
    const line = state.doc.lineAt(main.head);
    const next = line.number + (down ? 1 : -1);
    if (next < 1 || next > state.doc.lines || !isTableRow(state.doc.line(next).text)) return false;
    const moved = view.moveVertically(main, down).head;
    if (moved !== main.head && moved >= line.from && moved <= line.to) return false;
    const grid = gridAt(state, state.doc.line(next).from);
    const spot = grid && tableFrom(state.doc, grid.from);
    if (!spot) return false;
    openCell(view, spot.from, down ? 0 : spot.table.rows.length - 1, 0);
    return true;
  };

/**
 * Backspace at the start of the line after a table (`back`), or Delete at the end of the line before one: an empty
 * line goes, any other line stays and the table's nearest cell is written in. A table is never taken out a key at a time.
 */
const besideTable =
  (back: boolean): Command =>
  (view) => {
    const { state } = view;
    const { main } = state.selection;
    const line = state.doc.lineAt(main.head);
    const next = line.number + (back ? -1 : 1);
    if (!main.empty || main.head !== (back ? line.from : line.to) || next < 1 || next > state.doc.lines || !isTableRow(state.doc.line(next).text)) return false;
    if (!line.text && (back ? line.number < state.doc.lines : line.number > 1)) {
      const changes = back ? { from: line.from, to: line.to + 1 } : { from: line.from - 1, to: line.to };
      view.dispatch({ changes, selection: { anchor: changes.from }, userEvent: "delete" });
      return true;
    }
    const grid = gridAt(state, state.doc.line(next).from);
    const spot = grid && tableFrom(state.doc, grid.from);
    if (!spot) return false;
    if (back) openCell(view, spot.from, spot.table.rows.length - 1, spot.table.aligns.length - 1);
    else openCell(view, spot.from, 0, 0, 0);
    return true;
  };

/**
 * A new table put in after the caret's line (in its place, if it is empty or is `over`; after the table whose cell is
 * written in), kept apart from a table just before or after it, with a line under it; its first cell is written in.
 */
function putTable(view: EditorView, over?: Line) {
  const { doc } = view.state;
  const open = over ? undefined : openCells.get(view);
  const spot = open ? tableFrom(doc, open.from) : null;
  const line = over ?? doc.lineAt(spot ? spot.to : view.state.selection.main.head);
  const inPlace = Boolean(over) || (!spot && !line.text.trim());
  const above = inPlace ? (line.number > 1 ? doc.line(line.number - 1) : null) : line;
  const below = line.number < doc.lines ? doc.line(line.number + 1) : null;
  // Two tables one under the other would read as one: a blank line between them.
  const head = (inPlace ? "" : "\n") + (above && isTableRow(above.text) ? "\n" : "");
  const tail = !below || isTableRow(below.text) ? "\n" : "";
  const from = inPlace ? line.from : line.to;
  view.dispatch({ changes: { from, to: line.to, insert: head + writeTable(newTable()) + tail }, selection: { anchor: from }, userEvent: "input", annotations: isolateHistory.of("full") });
  openCell(view, from + head.length, 0, 0);
}

/**
 * A break line ("-----") put in after the caret's line (in its place, if it is empty; after the table whose cell is
 * written in), with a line under it if it would be the note's last; the caret goes to the line under it.
 */
function putRule(view: EditorView) {
  const { doc } = view.state;
  const open = openCells.get(view);
  const spot = open ? tableFrom(doc, open.from) : null;
  const line = doc.lineAt(spot ? spot.to : view.state.selection.main.head);
  const inPlace = !spot && !line.text.trim();
  const insert = (inPlace ? "" : "\n") + "-----" + (line.number === doc.lines ? "\n" : "");
  const from = inPlace ? line.from : line.to;
  view.dispatch({ changes: { from, to: line.to, insert }, selection: { anchor: from + insert.length + (line.number === doc.lines ? 0 : 1) }, scrollIntoView: true, userEvent: "input", annotations: isolateHistory.of("full") });
  view.focus();
}
/** A photo's line in the note: where it starts and ends, and how it reads. */
interface PhotoSpot {
  from: number;
  to: number;
  photo: NotePhoto;
}

/** The photo whose line starts at `from`; null if there is none. */
function photoFrom(doc: Text, from: number): PhotoSpot | null {
  if (from < 0 || from > doc.length) return null;
  const line = doc.lineAt(from);
  const photo = line.from === from ? readPhoto(line.text) : null;
  return photo && { from: line.from, to: line.to, photo };
}

/** A photo's widget on the page, found by where its line starts. */
const photoDom = (view: EditorView, from: number) => Array.from(view.contentDOM.querySelectorAll<HTMLElement>(".cm-note-photo")).find((dom) => view.posAtDOM(dom) === from);
const figureOf = (dom: HTMLElement) => dom.querySelector<HTMLElement>(":scope > figure")!;
/** The photo a widget shows, as the note has it now. */
const photoOf = (view: EditorView, dom: HTMLElement) => photoFrom(view.state.doc, view.posAtDOM(dom));

/** A photo selected: its widget given the focus, so its buttons show and the keys act on it (see photoKeys). */
function selectPhoto(view: EditorView, from: number) {
  const dom = photoDom(view, from);
  if (dom) figureOf(dom).focus({ preventScroll: true });
}

/**
 * The photo's line written anew (`photo`; null: taken out, with its line). A caption being typed (`typing`) joins the
 * typing around it in one undo step; anything else is a step of its own.
 */
function rewritePhoto(view: EditorView, spot: PhotoSpot, photo: NotePhoto | null, typing = false) {
  const { doc } = view.state;
  if (photo) {
    quietly(() => view.dispatch({ changes: changeTo(doc.sliceString(spot.from, spot.to), writePhoto(photo), spot.from), userEvent: typing ? "input.type.caption" : "input", annotations: typing ? [] : isolateHistory.of("full") }));
    return;
  }
  const [from, to] = spot.to < doc.length ? [spot.from, spot.to + 1] : [Math.max(0, spot.from - 1), spot.to];
  quietly(() => view.dispatch({ changes: { from, to }, selection: { anchor: from }, userEvent: "delete", annotations: isolateHistory.of("full") }));
  view.focus();
}

/** The caption being written, in each editor: its photo's line start, and its field. */
const openCaptions = new WeakMap<EditorView, { from: number; area: HTMLTextAreaElement }>();

/** A caption as it reads; none: nothing under the photo. */
function fillCaption(caption: HTMLElement, text: string) {
  caption.hidden = !text;
  caption.replaceChildren(...(text ? markupDom(parseMarkup(text)) : []));
}

/** Writing a photo's caption: a field under it, the caret at `caret` (its end by default). */
function openCaption(view: EditorView, from: number, caret?: number) {
  const spot = photoFrom(view.state.doc, from);
  const dom = spot && photoDom(view, from);
  if (!spot || !dom) return;
  const caption = dom.querySelector<HTMLElement>("figcaption")!;
  const area = Object.assign(document.createElement("textarea"), { className: "cm-note-caption", rows: 1, value: spot.photo.caption, placeholder: "Caption", enterKeyHint: "done" });
  area.setAttribute("aria-label", "Photo caption");
  caption.hidden = false;
  caption.replaceChildren(area);
  openCaptions.set(view, { from, area });
  fitArea(area);
  captionEvents(view, area);
  area.focus();
  area.setSelectionRange(caret ?? area.value.length, caret ?? area.value.length);
}

/** The photo whose caption the field is. */
const captionSpot = (view: EditorView, area: HTMLElement) => {
  const dom = area.closest<HTMLElement>(".cm-note-photo");
  return dom && photoOf(view, dom);
};

/** What is typed in the caption put in the photo's line. Not taken (the note would be too long), the field goes back to it. */
function writeCaption(view: EditorView, area: HTMLTextAreaElement, step = false) {
  const spot = captionSpot(view, area);
  if (!spot) return;
  rewritePhoto(view, spot, { ...spot.photo, caption: area.value }, !step);
  const now = photoFrom(view.state.doc, spot.from)?.photo.caption;
  if (now !== undefined && now !== cleanCell(area.value)) area.value = now;
}

/**
 * A caption's field: what is typed goes into the note at once. Enter, or ↓ at its end: to the line after the photo; ↑ at
 * its start: back to the photo. Ctrl+B / I / U mark, Ctrl+Z / Y undo and redo the note, Escape stops writing.
 */
function captionEvents(view: EditorView, area: HTMLTextAreaElement) {
  area.addEventListener("input", () => {
    if (area.value.includes("\n")) {
      const at = area.selectionStart;
      area.value = area.value.replace(/\n/g, " ");
      area.setSelectionRange(at, at);
    }
    fitArea(area);
    writeCaption(view, area);
  });
  area.addEventListener("beforeinput", (e) => {
    if (e.inputType !== "insertLineBreak" && e.inputType !== "insertParagraph") return;
    e.preventDefault();
    area.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  area.addEventListener("keydown", (e) => {
    const spot = captionSpot(view, area);
    if (!spot || e.isComposing) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const plain = !mod && !e.altKey && !e.shiftKey;
    const atStart = area.selectionStart === 0 && area.selectionEnd === 0;
    const atEnd = area.selectionStart === area.value.length && area.selectionEnd === area.value.length;
    if (e.key === "Escape") runScopeHandlers(view, e, "editor");
    else if (mod && !e.altKey && key === "z") quietly(() => (e.shiftKey ? redo : undo)(view));
    else if (mod && !e.altKey && key === "y") quietly(() => redo(view));
    else if (mod && !e.altKey && !e.shiftKey && CELL_MARKS[key]) {
      const marked = toggleMarker(area.value, area.selectionStart, area.selectionEnd, CELL_MARKS[key]);
      area.value = marked.text;
      area.setSelectionRange(marked.start, marked.end);
      writeCaption(view, area, true);
    } else if ((e.key === "Enter" && plain) || (e.key === "ArrowDown" && plain && atEnd)) leaveTable(view, spot, true);
    else if (e.key === "ArrowUp" && plain && atStart) selectPhoto(view, spot.from);
    else return;
    e.preventDefault();
  });
  area.addEventListener("blur", () => {
    // Taken away as its photo was drawn again: it is opened again (see photosKept).
    if (redrawing || !area.isConnected) return;
    if (openCaptions.get(view)?.area === area) openCaptions.delete(view);
    setTimeout(() => {
      const caption = area.closest<HTMLElement>("figcaption");
      if (!caption || document.activeElement === area) return;
      fillCaption(caption, captionSpot(view, area)?.photo.caption ?? cleanCell(area.value));
    });
  });
}

/**
 * The keys on a selected photo: Delete or Backspace takes it out; Enter, ↓ or → go to the line after it, ↑ or ← to the
 * line before; Ctrl+Z / Y undo and redo the note; Escape stops writing.
 */
function photoKeys(view: EditorView, dom: HTMLElement, e: KeyboardEvent) {
  const spot = photoOf(view, dom);
  if (!spot || e.target !== figureOf(dom) || e.isComposing) return;
  const mod = e.ctrlKey || e.metaKey;
  const plain = !mod && !e.altKey && !e.shiftKey;
  if (e.key === "Escape") runScopeHandlers(view, e, "editor");
  else if ((e.key === "Delete" || e.key === "Backspace") && plain) rewritePhoto(view, spot, null);
  else if ((e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowRight") && plain) leaveTable(view, spot, true);
  else if ((e.key === "ArrowUp" || e.key === "ArrowLeft") && plain) leaveTable(view, spot, false);
  else if (mod && !e.altKey && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {
    quietly(() => (e.key.toLowerCase() === "z" && !e.shiftKey ? undo : redo)(view));
    if (photoFrom(view.state.doc, spot.from)) selectPhoto(view, spot.from);
    else view.focus();
  } else return;
  e.preventDefault();
}

/** The buttons over a selected photo: where it stands, how the text goes round it, its caption, taking it out. */
const PHOTO_BUTTONS: { name: string; title: string; change?: (photo: NotePhoto) => NotePhoto; pressed?: (photo: NotePhoto) => boolean; disabled?: (photo: NotePhoto) => boolean; run?: (view: EditorView, spot: PhotoSpot) => void }[] = [
  { name: "Left", title: "Puts it on the left", change: (photo) => ({ ...photo, place: "left" }), pressed: (photo) => photo.place === "left" },
  { name: "Centre", title: "Puts it in the centre, the text above and below it", change: (photo) => ({ ...photo, place: "center", wrap: "apart" }), pressed: (photo) => photo.place === "center", disabled: (photo) => photo.wrap === "around" },
  { name: "Right", title: "Puts it on the right", change: (photo) => ({ ...photo, place: "right" }), pressed: (photo) => photo.place === "right" },
  { name: "Text around", title: "The text runs down beside it", change: (photo) => ({ ...photo, wrap: "around", place: photo.place === "center" ? "left" : photo.place }), pressed: (photo) => photo.wrap === "around" },
  { name: "Above and below", title: "On lines of its own, the text above and below it", change: (photo) => ({ ...photo, wrap: "apart" }), pressed: (photo) => photo.wrap === "apart" },
  { name: "Caption", title: "Writes a caption under it", run: (view, spot) => openCaption(view, spot.from) },
  { name: "Delete", title: "Takes the photo out of the note", run: (view, spot) => rewritePhoto(view, spot, null) },
];

/** A photo's buttons, shown while it is selected (or its caption written): first the handle that moves it. */
function photoBar(view: EditorView, dom: HTMLElement) {
  const bar = document.createElement("div");
  bar.className = "cm-note-photo-bar";
  const move = Object.assign(document.createElement("button"), { type: "button", tabIndex: -1, className: "cm-note-photo-move", title: "Drag to move it in the note" });
  move.setAttribute("aria-label", "Move the photo");
  move.dataset.photoMove = "";
  move.append(moveIcon());
  bar.append(
    move,
    ...PHOTO_BUTTONS.map(({ name, title, change, run }) => {
      const button = Object.assign(document.createElement("button"), { type: "button", tabIndex: -1, className: "btn-quiet font-pixel text-[8px]", textContent: name, title });
      button.dataset.photoButton = name;
      button.addEventListener("click", () => {
        const spot = photoOf(view, dom);
        if (!spot) return;
        if (run) return run(view, spot);
        if (change) rewritePhoto(view, spot, change(spot.photo));
        figureOf(dom).focus({ preventScroll: true });
      });
      return button;
    }),
  );
  return bar;
}

/**
 * The size handle at a selected photo's bottom corner, dragged: the photo as wide as the pointer makes it (from its other
 * side; a photo in the centre grows both ways), between PHOTO_WIDTHS, written into the note when it is let go.
 */
function resizePhoto(view: EditorView, dom: HTMLElement, handle: HTMLElement, down: PointerEvent) {
  const spot = photoOf(view, dom);
  if (!spot) return;
  const figure = figureOf(dom);
  const box = figure.getBoundingClientRect();
  const note = view.contentDOM.clientWidth || 1;
  let width = spot.photo.width;
  const onMove = (e: PointerEvent) => {
    const { place } = spot.photo;
    const across = place === "right" ? box.right - e.clientX : place === "center" ? 2 * Math.abs(e.clientX - (box.left + box.width / 2)) : e.clientX - box.left;
    width = Math.min(100, Math.max(10, Math.round((across / note) * 100)));
    figure.style.width = `${width}%`;
    view.requestMeasure();
  };
  const onUp = () => {
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onUp);
    handle.removeEventListener("pointercancel", onUp);
    const now = photoOf(view, dom);
    if (now && width !== now.photo.width) rewritePhoto(view, now, { ...now.photo, width });
    figure.focus({ preventScroll: true });
  };
  handle.setPointerCapture(down.pointerId);
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onUp);
  handle.addEventListener("pointercancel", onUp);
}

/** The move handle dragged: the photo goes before or after the note's line under the pointer, where a blue line shows. */
function movePhoto(view: EditorView, dom: HTMLElement, handle: HTMLElement, down: PointerEvent) {
  const start = { x: down.clientX, y: down.clientY };
  let dragging = false;
  let target: number | null = null;
  const line = Object.assign(document.createElement("div"), { className: "cm-note-drop-line" });
  const scroller = scrollerOf(view.dom);
  let pointer = start;
  let frame = 0;
  const scroll = () => {
    const box = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const speed = pointer.y < box.top + 56 ? -12 : pointer.y > box.bottom - 56 ? 12 : 0;
    if (speed) {
      scroller.scrollBy(0, speed);
      onMove({ clientX: pointer.x, clientY: pointer.y });
    }
    frame = requestAnimationFrame(scroll);
  };
  const onMove = (e: { clientX: number; clientY: number }) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (!dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return;
    if (!dragging) frame = requestAnimationFrame(scroll);
    dragging = true;
    const { doc } = view.state;
    const block = view.lineBlockAtHeight(e.clientY - view.documentTop);
    const isBefore = e.clientY < view.documentTop + block.top + block.height / 2;
    target = isBefore ? doc.lineAt(block.from).number - 1 : doc.lineAt(block.to).number;
    line.style.top = `${view.documentTop + block.top + (isBefore ? 0 : block.height) - view.dom.getBoundingClientRect().top - 1}px`;
    view.dom.append(line);
  };
  const onUp = () => {
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onUp);
    handle.removeEventListener("pointercancel", onUp);
    cancelAnimationFrame(frame);
    line.remove();
    const spot = photoOf(view, dom);
    if (!spot) return;
    if (!dragging || target === null) return figureOf(dom).focus({ preventScroll: true });
    const text = view.state.doc.toString();
    const moved = placeLine(text, spot.from, target);
    if (moved.text !== text) replaceNote(view, moved.text);
    selectPhoto(view, moved.from);
  };
  handle.setPointerCapture(down.pointerId);
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onUp);
  handle.addEventListener("pointercancel", onUp);
}

/**
 * A photo in the note, as it will read: a block of its own, or (the text around it) a block no height at all whose
 * photo floats, so the note's next lines run down beside it. A tap selects it: its buttons show over its top edge (see
 * PHOTO_BUTTONS), a handle at its bottom corner sizes it, and a tap on its caption writes it. CodeMirror leaves what
 * happens in it alone; each change goes into the photo's line.
 */
class PhotoWidget extends WidgetType {
  constructor(readonly photo: NotePhoto) {
    super();
  }
  eq(other: PhotoWidget) {
    return writePhoto(other.photo) === writePhoto(this.photo);
  }
  toDOM(view: EditorView) {
    const dom = document.createElement("div");
    dom.dataset.photo = this.photo.id;
    const figure = document.createElement("figure");
    figure.tabIndex = -1;
    const frame = document.createElement("div");
    frame.className = "note-photo-frame";
    const img = Object.assign(document.createElement("img"), { draggable: false });
    frame.append(img);
    const size = Object.assign(document.createElement("button"), { type: "button", tabIndex: -1, className: "cm-note-photo-size", title: "Drag to make it bigger or smaller" });
    size.setAttribute("aria-label", "Photo size");
    size.dataset.photoSize = "";
    figure.append(frame, document.createElement("figcaption"), photoBar(view, dom), size);
    dom.append(figure);
    photoUrl(this.photo.id).then(
      (url) => {
        img.addEventListener("load", () => view.requestMeasure(), { once: true });
        img.src = url;
      },
      () => frame.replaceChildren(Object.assign(document.createElement("span"), { className: "note-photo-missing", textContent: "Photo not loaded" })),
    );
    figure.addEventListener("keydown", (e) => photoKeys(view, dom, e));
    dom.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      const sizer = target.closest<HTMLElement>("[data-photo-size]");
      const mover = target.closest<HTMLElement>("[data-photo-move]");
      if (!sizer && !mover) return;
      e.preventDefault();
      if (sizer) resizePhoto(view, dom, sizer, e);
      else if (mover) movePhoto(view, dom, mover, e);
    });
    // Its buttons keep the focus where it is (on the photo, or its caption).
    dom.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement).closest("button")) e.preventDefault();
    });
    dom.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      if (target.closest("button, textarea")) return;
      if (target.closest("figcaption")) return openCaption(view, view.posAtDOM(dom));
      figure.focus({ preventScroll: true });
    });
    this.updateDOM(dom);
    return dom;
  }
  /** Drawn again in place: a caption being written keeps its field (and the caret); another photo is drawn anew. */
  updateDOM(dom: HTMLElement) {
    if (dom.dataset.photo !== this.photo.id) return false;
    const looks = photoLooks(this.photo);
    const figure = figureOf(dom);
    dom.className = `cm-note-photo ${looks.className.includes("around") ? "cm-note-photo-around" : ""}`;
    figure.className = looks.className;
    figure.style.width = looks.width;
    figure.style.maxWidth = looks.maxWidth;
    figure.setAttribute("aria-label", photoAlt(this.photo.caption));
    dom.querySelector<HTMLElement>(".note-photo-frame")!.style.aspectRatio = looks.ratio;
    const img = dom.querySelector("img");
    if (img) img.alt = photoAlt(this.photo.caption);
    const caption = dom.querySelector<HTMLElement>("figcaption")!;
    const area = caption.querySelector("textarea");
    if (area && cleanCell(area.value) !== this.photo.caption) {
      area.value = this.photo.caption;
      fitArea(area);
    } else if (!area) fillCaption(caption, this.photo.caption);
    for (const button of dom.querySelectorAll<HTMLButtonElement>("[data-photo-button]")) {
      const spec = PHOTO_BUTTONS.find((b) => b.name === button.dataset.photoButton);
      if (spec?.pressed) button.setAttribute("aria-pressed", String(spec.pressed(this.photo)));
      button.disabled = Boolean(spec?.disabled?.(this.photo));
    }
    return true;
  }
  ignoreEvent() {
    return true;
  }
}

/** The photos among the lines from `from` to `to`: their widgets, each over its whole line. */
function photosIn(doc: Text, from: number, to: number) {
  const out: Range<Decoration>[] = [];
  for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
    const line = doc.line(n);
    const photo = readPhoto(line.text);
    if (photo) out.push(Decoration.replace({ block: true, widget: new PhotoWidget(photo) }).range(line.from, line.to));
  }
  return out;
}

/** The note's photos, each drawn in place of its line (a field, as tables are); a change reads again only the lines it touched. The caret steps over a photo. */
const photos = StateField.define<DecorationSet>({
  create: (state) => Decoration.set(photosIn(state.doc, 0, state.doc.length)),
  update(set, tr) {
    if (!tr.docChanged) return set;
    set = set.map(tr.changes);
    let from = tr.newDoc.length;
    let to = 0;
    tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      from = Math.min(from, fromB);
      to = Math.max(to, toB);
    });
    if (from > to) return set;
    const first = tr.newDoc.lineAt(from).from;
    const last = tr.newDoc.lineAt(to).to;
    return set.update({ filterFrom: first, filterTo: last, filter: () => false, add: photosIn(tr.newDoc, first, last) });
  },
  provide: (field) => [EditorView.decorations.from(field), EditorView.atomicRanges.of((view) => view.state.field(field))],
});

/** The photo a position is at (its line's start or end); null where there is none. */
function photoAt(state: EditorState, at: number): PhotoSpot | null {
  let from: number | null = null;
  state.field(photos).between(at, at, (start) => void (from = start));
  return from === null ? null : photoFrom(state.doc, from);
}

/**
 * A caption being written, kept: its photo drawn again, it is opened again where it was. And the caret, come to rest on a
 * photo (↑ / ↓ from beside it, a click at its edge): the photo is selected instead, or under a photo that ends the note,
 * a new line.
 */
const photosKept = EditorView.updateListener.of((update) => {
  const { view, state } = update;
  const open = openCaptions.get(view);
  if (open && update.docChanged) open.from = update.changes.mapPos(open.from, -1);
  if (open && !open.area.isConnected) {
    const caret = open.area.selectionStart;
    queueMicrotask(() => {
      if (openCaptions.get(view) !== open || open.area.isConnected) return;
      openCaptions.delete(view);
      if (photoFrom(view.state.doc, open.from)) openCaption(view, open.from, caret);
      else view.focus();
    });
    return;
  }
  const { main } = state.selection;
  if (!view.hasFocus || !main.empty || !(update.selectionSet || update.docChanged || update.focusChanged)) return;
  const spot = photoAt(state, main.head);
  if (!spot) return;
  queueMicrotask(() => {
    if (!view.hasFocus || view.state.selection.main.head !== main.head || view.state.doc !== state.doc) return;
    if (main.head === state.doc.length) view.dispatch({ changes: { from: spot.to, insert: "\n" }, selection: { anchor: spot.to + 1 }, annotations: Transaction.addToHistory.of(false) });
    else selectPhoto(view, spot.from);
  });
});

/** ↓ / ↑ from the line just above or below a photo: the photo selected (not while a long line still wraps on). */
const intoPhoto =
  (down: boolean): Command =>
  (view) => {
    const { state } = view;
    const { main } = state.selection;
    if (!main.empty) return false;
    const line = state.doc.lineAt(main.head);
    const next = line.number + (down ? 1 : -1);
    if (next < 1 || next > state.doc.lines || !isPhotoLine(state.doc.line(next).text)) return false;
    const moved = view.moveVertically(main, down).head;
    if (moved !== main.head && moved >= line.from && moved <= line.to) return false;
    selectPhoto(view, state.doc.line(next).from);
    return true;
  };

/**
 * Backspace at the start of the line after a photo (`back`), or Delete at the end of the line before one: an empty line
 * goes, any other line stays and the photo is selected (a second press takes it out). A photo isn't taken out by mistake.
 */
const besidePhoto =
  (back: boolean): Command =>
  (view) => {
    const { state } = view;
    const { main } = state.selection;
    const line = state.doc.lineAt(main.head);
    const next = line.number + (back ? -1 : 1);
    if (!main.empty || main.head !== (back ? line.from : line.to) || next < 1 || next > state.doc.lines || !isPhotoLine(state.doc.line(next).text)) return false;
    if (!line.text && (back ? line.number < state.doc.lines : line.number > 1)) {
      const changes = back ? { from: line.from, to: line.to + 1 } : { from: line.from - 1, to: line.to };
      view.dispatch({ changes, selection: { anchor: changes.from }, userEvent: "delete" });
      return true;
    }
    selectPhoto(view, state.doc.line(next).from);
    return true;
  };

/**
 * A photo floating at the end of the note hangs below its last line: the editor gets that much room under it, so the
 * photo doesn't cover what comes after the note.
 */
const photoRoom = ViewPlugin.fromClass(
  class {
    constructor(readonly view: EditorView) {
      this.measure();
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.geometryChanged || update.viewportChanged) this.measure();
    }
    measure() {
      this.view.requestMeasure({
        key: this,
        read: (view) => {
          const bottom = view.contentDOM.getBoundingClientRect().bottom;
          let low = bottom;
          for (const figure of view.contentDOM.querySelectorAll(".cm-note-photo-around > figure")) low = Math.max(low, figure.getBoundingClientRect().bottom);
          return Math.ceil(low - bottom);
        },
        write: (room, view) => void (view.dom.style.paddingBottom = room > 0 ? `${room + 8}px` : ""),
      });
    }
  },
);

/** The image files among what is pasted or dropped. */
function imagesOf(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files = Array.from(data.files).filter((file) => file.type.startsWith("image/"));
  if (files.length) return files;
  return Array.from(data.items)
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter((file): file is File => Boolean(file));
}

/** Photos pasted or dropped in: put in by `add` (false: not here, so they're left to the browser). Words pasted stay words. */
const photoEvents = (add: (view: EditorView, files: File[]) => boolean) =>
  EditorView.domEventHandlers({
    paste(e, view) {
      const files = imagesOf(e.clipboardData);
      if (!files.length || !add(view, files)) return false;
      e.preventDefault();
      return true;
    },
    dragover(e) {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
      return false;
    },
    drop(e, view) {
      const files = imagesOf(e.dataTransfer);
      if (!files.length) return false;
      const at = view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (at !== null) view.dispatch({ selection: { anchor: at } });
      if (!add(view, files)) return false;
      e.preventDefault();
      return true;
    },
  });

/**
 * A photo's line put in after the caret's line (in its place, if it is empty; after the table whose cell, or the photo
 * whose caption, is written in), with a line under it; the caret goes there. False: the note would be too long.
 */
function putPhotoLine(view: EditorView, text: string): boolean {
  const { doc } = view.state;
  const cell = openCells.get(view);
  const caption = openCaptions.get(view);
  const spot = (cell && tableFrom(doc, cell.from)) || (caption && photoFrom(doc, caption.from)) || null;
  const line = doc.lineAt(spot ? spot.to : view.state.selection.main.head);
  const inPlace = !spot && !line.text.trim();
  const last = line.number === doc.lines;
  const insert = (inPlace ? "" : "\n") + text + (last ? "\n" : "");
  const from = inPlace ? line.from : line.to;
  view.dispatch({ changes: { from, to: line.to, insert }, selection: { anchor: from + insert.length + (last ? 0 : 1) }, scrollIntoView: true, userEvent: "input", annotations: isolateHistory.of("full") });
  view.focus();
  return view.state.doc !== doc;
}

// The page's own font, size and line height; no frame, no padding of its own.
const looks = EditorView.theme({
  "&": { fontFamily: "inherit" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "inherit", overflow: "visible", minHeight: "inherit" },
  ".cm-content": { padding: "0", minHeight: "inherit", caretColor: "currentColor" },
  ".cm-line": { padding: "0" },
});

/**
 * NoteEditor's field (see there): a CodeMirror editor, loaded only when a note is first written in. The note reads as it
 * will look while it is written; only the line being written on (and the markup the caret is in) shows its marks.
 */
export default function LiveNoteEditor({ value, onChange, onDone, onFocus, ref, className = "", label = "Task note", bare = false, onSelect, aligner, wordMarks, tableMaker, ruleMaker, photoMaker, owner, hint = "Note. * or - starts a list", autoFocus = false, maxLength = MAX_LENGTH }: NoteEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const stop = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  // The device's photo picker is open: the editor losing the focus to it isn't leaving.
  const picking = useRef(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const { mutate: sendPhoto } = useChange("photoAdd");
  const latest = useRef({ onChange, onDone, onFocus, onSelect, owner, sendPhoto });
  latest.current = { onChange, onDone, onFocus, onSelect, owner, sendPhoto };

  /** Photos put in after the caret's line, one by one: shrunk and kept on the device, shown at once, sent in their turn. */
  async function addPhotos(editor: EditorView, files: File[]) {
    const owner = latest.current.owner;
    if (!owner) return;
    setPhotoError(null);
    for (const file of files) {
      let kept: Awaited<ReturnType<typeof keepNewPhoto>>;
      try {
        kept = await keepNewPhoto(file);
      } catch (error) {
        setPhotoError(error instanceof PhotoError ? error.message : "Couldn't put that photo in");
        continue;
      }
      // The note was closed meanwhile.
      if (!editor.dom.isConnected) return;
      if (!putPhotoLine(editor, writePhoto(newPhoto(kept.id, kept.w, kept.h)))) {
        setPhotoError("The note is too long for another photo");
        return;
      }
      latest.current.sendPhoto({ id: kept.id, owner });
    }
  }
  const addPhotosRef = useRef(addPhotos);
  addPhotosRef.current = addPhotos;

  useLayoutEffect(() => {
    // Taken away while written in, it loses the focus: that isn't leaving it (nothing to save, no one to tell).
    let isGone = false;
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        selection: EditorSelection.cursor(value.length),
        extensions: [
          history(),
          oneMarker,
          tableBySpace,
          keymap.of([
            { key: "Enter", run: (view) => typedTable(view) || enterInList(view) || insertNewline(view) },
            { key: "Tab", run: indentItem(false) },
            { key: "Shift-Tab", run: indentItem(true) },
            { key: "Mod-b", run: markWith("**") },
            { key: "Mod-i", run: markWith("*") },
            { key: "Mod-u", run: markWith("__") },
            { key: "ArrowDown", run: (view) => intoTable(true)(view) || intoPhoto(true)(view) },
            { key: "ArrowUp", run: (view) => intoTable(false)(view) || intoPhoto(false)(view) },
            { key: "Backspace", run: (view) => besideTable(true)(view) || besidePhoto(true)(view) },
            { key: "Delete", run: (view) => besideTable(false)(view) || besidePhoto(false)(view) },
            {
              key: "Escape",
              run: (view) => {
                // Saved once, by leaving the field (the text, or a table's cell).
                stop.current = true;
                const active = view.root.activeElement;
                if (active instanceof HTMLElement && view.dom.contains(active)) active.blur();
                return true;
              },
            },
            // Redo as on every system (CodeMirror has it only for Linux; elsewhere it would undo).
            { key: "Mod-Shift-z", run: redo, preventDefault: true },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.lineWrapping,
          EditorState.transactionFilter.of((tr) => (tr.docChanged && tr.newDoc.length > maxLength ? [] : tr)),
          EditorView.contentAttributes.of({ "aria-label": label }),
          placeholder(hint),
          // Typing keeps the line being written above a phone's keyboard, with a line to spare.
          EditorView.scrollMargins.of(() => ({ bottom: keyboardCover() + 24 })),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current.onChange(update.state.doc.toString());
            if (update.docChanged || update.selectionSet) latest.current.onSelect?.(update.state.selection.main.from, update.state.selection.main.to);
          }),
          livePreview,
          tables,
          tablesSelected,
          pasteTables,
          cellsKept,
          photos,
          photosKept,
          photoRoom,
          photoEvents((view, files) => {
            if (!latest.current.owner) return false;
            void addPhotosRef.current(view, files);
            return true;
          }),
          looks,
        ],
      }),
    });
    view.current = editor;
    // Gone into or out of the field: from the text to a table's cell (or back) is neither. A cell's field taken away
    // as its table is drawn again comes back (see cellsKept), so that isn't leaving either.
    const isInside = (e: FocusEvent) => editor.dom.contains(e.relatedTarget as Node | null);
    const onFocusIn = (e: FocusEvent) => !isInside(e) && latest.current.onFocus?.();
    const onFocusOut = (e: FocusEvent) => {
      if (isGone || redrawing || picking.current || isInside(e) || !(e.target as Node).isConnected) return;
      if (host.current) host.current.style.marginBottom = "";
      latest.current.onDone(stop.current);
      stop.current = false;
    };
    editor.dom.addEventListener("focusin", onFocusIn);
    editor.dom.addEventListener("focusout", onFocusOut);
    if (autoFocus) editor.focus();
    return () => {
      isGone = true;
      editor.dom.removeEventListener("focusin", onFocusIn);
      editor.dom.removeEventListener("focusout", onFocusOut);
      editor.destroy();
      view.current = null;
    };
    // Made once; what is written comes back through onChange, and a new value from outside is put in below.
  }, []);

  useImperativeHandle(ref, () => view.current!.contentDOM, []);
  useImperativeHandle(aligner, () => (to) => {
    const editor = view.current;
    if (!editor) return 0;
    // In a table (a cell written in, or cells selected): a table isn't aligned, and no line is being written on.
    const { from, to: end } = editor.state.selection.main;
    if (picks.get(editor)?.dom === document.activeElement || openCells.get(editor)?.area === document.activeElement) return from;
    // A photo selected, or its caption written: a photo has its own place.
    if (document.activeElement?.closest(".cm-note-photo")) return from;
    const aligned = alignLines(editor.state.doc.toString(), from, end, to);
    replaceWith(editor, aligned.text, aligned.start, aligned.end);
    return aligned.start;
  });
  /**
   * The words selected changed by `change` (their text, and where the selection is in it): in a cell being written in,
   * in every cell selected (all its words), or else in the note's text by `inText`.
   */
  const changeWords = (change: (text: string, start: number, end: number) => { text: string; start: number; end: number }, inText: (editor: EditorView) => void) => {
    const editor = view.current;
    if (!editor) return;
    // Words selected in a cell being written in.
    const open = openCells.get(editor);
    if (open?.area === document.activeElement) {
      const { area, row, column } = open;
      const changed = change(area.value, area.selectionStart, area.selectionEnd);
      area.value = changed.text;
      area.setSelectionRange(changed.start, changed.end);
      writeCell(editor, area, row, column, true);
      return;
    }
    // Cells selected: all the words in each.
    const picked = picks.get(editor);
    const spot = picked?.dom === document.activeElement && tableFrom(editor.state.doc, picked.from);
    if (picked && spot) {
      const { top, bottom, left, right } = picked.cells;
      const rows = spot.table.rows.map((cells, r) => cells.map((cell, c) => (r < top || r > bottom || c < left || c > right || !cell ? cell : change(cell, 0, cell.length).text)));
      rewrite(editor, spot, { ...spot.table, rows });
      pick(editor, spot.from, picked.asked, picked.anchor);
      return;
    }
    // A photo has its own place and caption.
    if (document.activeElement?.closest(".cm-note-photo")) return;
    inText(editor);
  };
  /** Words selected in the text given a font or a size, line by line; nothing selected, nothing to give it to. */
  const inLines = (lines: (text: string, from: number, to: number) => { text: string; start: number; end: number }) => (editor: EditorView) => {
    const { from, to } = editor.state.selection.main;
    if (from === to) return;
    const changed = lines(editor.state.doc.toString(), from, to);
    replaceWith(editor, changed.text, changed.start, changed.end);
  };
  useImperativeHandle(wordMarks, () => ({
    words: () => {
      const editor = view.current;
      if (!editor) return null;
      const open = openCells.get(editor);
      if (open?.area === document.activeElement) {
        const { area } = open;
        const { selectionStart: start, selectionEnd: end, value } = area;
        return start < end ? { font: fontAt(value, start, end), size: sizeAt(value, start, end) } : null;
      }
      if (picks.get(editor)?.dom === document.activeElement) return { font: null, size: null };
      if (document.activeElement?.closest(".cm-note-photo")) return null;
      const { from, to } = editor.state.selection.main;
      const text = editor.state.doc.toString();
      return from < to ? { font: fontAt(text, from, to), size: sizeAt(text, from, to) } : null;
    },
    setFont: (font) => changeWords((text, start, end) => setFont(text, start, end, font), inLines((text, from, to) => fontLines(text, from, to, font))),
    setSize: (size) => changeWords((text, start, end) => setSize(text, start, end, size), inLines((text, from, to) => sizeLines(text, from, to, size))),
    // As Ctrl+B does: with nothing selected, the caret goes between a new pair.
    mark: (marker) => changeWords((text, start, end) => toggleMarker(text, start, end, marker), (editor) => markWith(marker)(editor)),
  }));
  useImperativeHandle(tableMaker, () => () => view.current && putTable(view.current));
  useImperativeHandle(ruleMaker, () => () => view.current && putRule(view.current));
  // The picker opened from the click (a browser opens it only then); closed, the caret is back in the note.
  useImperativeHandle(photoMaker, () => () => {
    if (!picker.current) return;
    picking.current = true;
    // Closed without a pick where the browser doesn't say so ("cancel"): the page comes back into focus.
    window.addEventListener("focus", () => setTimeout(() => picking.current && (picking.current = false, view.current?.focus()), 1000), { once: true });
    picker.current.click();
  });
  useEffect(() => {
    const input = picker.current;
    if (!input) return;
    const done = () => {
      picking.current = false;
      view.current?.focus();
    };
    const onChange = () => {
      const files = Array.from(input.files ?? []);
      input.value = "";
      done();
      if (view.current && files.length) void addPhotosRef.current(view.current, files);
    };
    input.addEventListener("change", onChange);
    input.addEventListener("cancel", done);
    return () => {
      input.removeEventListener("change", onChange);
      input.removeEventListener("cancel", done);
    };
  }, []);

  // A note changed from outside (not by writing in it here).
  useEffect(() => {
    const editor = view.current;
    if (editor && editor.state.doc.toString() !== value) editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
  }, [value]);

  // A phone's keyboard comes up over the field (or goes): the line being written is brought above it. On a screen of
  // its own (`bare`), the page gets as much room under the text as the keyboard covers, so its last lines can still be
  // scrolled up above it.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const fit = () => {
      const editor = view.current;
      if (!editor || !host.current) return;
      // In the text, or in a table's cell.
      const active = document.activeElement;
      const writing = editor.dom.contains(active);
      if (bare) host.current.style.marginBottom = writing && keyboardCover() ? `${keyboardCover()}px` : "";
      if (editor.hasFocus) editor.dispatch({ effects: EditorView.scrollIntoView(editor.state.selection.main.head, { y: "nearest", yMargin: 24 }) });
      else if (writing && active instanceof HTMLElement) active.scrollIntoView({ block: "nearest" });
    };
    viewport.addEventListener("resize", fit);
    const editor = view.current;
    editor?.dom.addEventListener("focusin", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      editor?.dom.removeEventListener("focusin", fit);
    };
  }, [bare]);

  return (
    <>
      <div ref={host} className={`note-editor ${bare ? "" : "note-paper"} ${className}`} />
      {photoError && (
        <p className="text-xs text-red-600" role="alert">
          {photoError}
        </p>
      )}
      {owner && <input ref={picker} type="file" accept="image/*" multiple hidden aria-hidden tabIndex={-1} />}
    </>
  );
}
