import { describe, expect, it } from "vitest";
import { fontLines, sizeLines, sliceTable, addColumn, addRow, alignLines, clearCells, moveColumn, moveRow, isTableShortcut, placeTable, doubledMarker, enterOnLine, findTables, isRule, isTableRow, itemPrefix, lineAlign, newTable, parseNote, removeColumn, removeRow, withCell, writeTable, readPhoto, writePhoto, newPhoto, photoIdsIn, stripPhotos, placeLine } from "./noteText";

describe("parseNote", () => {
  it("reads text, blank lines and list items", () => {
    expect(parseNote("Pack:\n* passport\n- **tickets**\n\n1. call mum\n2) water plants")).toEqual([
      { kind: "text", text: "Pack:" },
      { kind: "item", depth: 0, number: undefined, text: "passport" },
      { kind: "item", depth: 0, number: undefined, text: "**tickets**" },
      { kind: "blank" },
      { kind: "item", depth: 0, number: 1, text: "call mum" },
      { kind: "item", depth: 0, number: 2, text: "water plants" },
    ]);
  });

  it("nests items two spaces (or a tab) a level, up to a limit", () => {
    expect(parseNote("* a\n  * b\n\t- c\n            * d").map((line) => line.kind === "item" && line.depth)).toEqual([0, 1, 1, 4]);
  });

  it("keeps italics and words that only look like a list as text", () => {
    expect(parseNote("*italic* word\n-5 degrees\n2026. a year")).toEqual([
      { kind: "text", text: "*italic* word" },
      { kind: "text", text: "-5 degrees" },
      { kind: "text", text: "2026. a year" },
    ]);
  });
});

describe("parseNote headings", () => {
  it("reads one to three hashes as heading levels, deeper ones as the third", () => {
    expect(parseNote("# Big\n## Mid\n### Small\n###### Tiny\n   ## Indented\n## Plan ##")).toEqual([
      { kind: "heading", level: 1, text: "Big" },
      { kind: "heading", level: 2, text: "Mid" },
      { kind: "heading", level: 3, text: "Small" },
      { kind: "heading", level: 3, text: "Tiny" },
      { kind: "heading", level: 2, text: "Indented" },
      { kind: "heading", level: 2, text: "Plan" },
    ]);
  });

  it("keeps the heading's markup", () => {
    expect(parseNote("# **Big** plan")).toEqual([{ kind: "heading", level: 1, text: "**Big** plan" }]);
  });

  it("keeps tags, a lone hash, seven hashes and an escaped hash as text", () => {
    expect(parseNote("#tag line\n#\n####### seven\n\\# literal")).toEqual([
      { kind: "text", text: "#tag line" },
      { kind: "text", text: "#" },
      { kind: "text", text: "####### seven" },
      { kind: "text", text: "# literal" },
    ]);
  });
});

describe("itemPrefix and enterOnLine", () => {
  it("finds a list line's marker", () => {
    expect(itemPrefix("  * milk")).toBe("  * ");
    expect(itemPrefix("12. eggs")).toBe("12. ");
    expect(itemPrefix("milk")).toBeNull();
  });

  it("carries a list on, counting numbers", () => {
    expect(enterOnLine("  - milk")).toEqual({ next: "  - " });
    expect(enterOnLine("3. eggs")).toEqual({ next: "4. " });
  });

  it("ends a list on an empty item, and does nothing on plain text", () => {
    expect(enterOnLine("* ")).toEqual({ endList: true });
    expect(enterOnLine("just words")).toBeNull();
  });
});

describe("alignment", () => {
  it("reads '<> ' as centred and '>> ' as to the right, in front of any line", () => {
    expect(parseNote("<> Title\n>> - milk\n<> ## Plan\nplain\n\\<> literal\n<>tight")).toEqual([
      { kind: "text", text: "Title", align: "center" },
      { kind: "item", depth: 0, number: undefined, text: "milk", align: "right" },
      { kind: "heading", level: 2, text: "Plan", align: "center" },
      { kind: "text", text: "plain" },
      { kind: "text", text: "<> literal" },
      { kind: "text", text: "<>tight" },
    ]);
  });

  it("carries an aligned list on with its mark", () => {
    expect(itemPrefix("<>   * milk")).toBe("<>   * ");
    expect(enterOnLine(">> 3. eggs")).toEqual({ next: ">> 4. " });
  });

  it("finds the caret's line's alignment", () => {
    expect(lineAlign("a\n<> b\nc", 4)).toBe("center");
    expect(lineAlign("a\n<> b\nc", 0)).toBeNull();
  });

  it("aligns the caret's line, keeping the caret on its word", () => {
    expect(alignLines("one\ntwo\nthree", 5, 5, "center")).toEqual({ text: "one\n<> two\nthree", start: 8, end: 8 });
    expect(alignLines("one\n<> two\nthree", 8, 8, "right")).toEqual({ text: "one\n>> two\nthree", start: 8, end: 8 });
    expect(alignLines("one\n<> two\nthree", 8, 8, null)).toEqual({ text: "one\ntwo\nthree", start: 5, end: 5 });
  });

  it("aligns every selected line with something on it, but not one the selection only reaches the start of", () => {
    expect(alignLines("a\n\nb\nc", 0, 5, "right")).toEqual({ text: ">> a\n\n>> b\nc", start: 3, end: 11 });
    expect(alignLines("a\nb", 0, 2, "center")).toEqual({ text: "<> a\nb", start: 3, end: 5 });
  });
});

describe("doubledMarker", () => {
  it("keeps one marker when the one Enter carried on is typed again", () => {
    expect(doubledMarker("* * ")).toBe("* ");
    expect(doubledMarker("  - * ")).toBe("  - ");
    expect(doubledMarker("2. 2. ")).toBe("2. ");
  });

  it("leaves a line with words on it, or a single marker, alone", () => {
    expect(doubledMarker("* * a")).toBeNull();
    expect(doubledMarker("* ")).toBeNull();
    expect(doubledMarker("plain * ")).toBeNull();
  });
});

describe("tables", () => {
  it("reads rows between other lines as one table, a header only with the line under it", () => {
    expect(parseNote("Shop:\n| Item | Qty |\n| --- | :-: |\n| milk | 2 |\nafter")).toEqual([
      { kind: "text", text: "Shop:" },
      { kind: "table", header: true, aligns: [undefined, "center"], rows: [["Item", "Qty"], ["milk", "2"]] },
      { kind: "text", text: "after" },
    ]);
    expect(parseNote("| a | b |\n| c | d |")).toEqual([{ kind: "table", header: false, aligns: [undefined, undefined], rows: [["a", "b"], ["c", "d"]] }]);
  });

  it("pads short rows, reads '\\|' as a pipe and right-aligned columns", () => {
    expect(parseNote("|a|b|c|\n|-|--:|\n|x \\| y|")).toEqual([{ kind: "table", header: true, aligns: [undefined, "right", undefined], rows: [["a", "b", "c"], ["x | y", "", ""]] }]);
  });

  it("keeps lines that only start or end with a pipe, an escaped pipe and a lone one as text", () => {
    expect(isTableRow("| a")).toBe(false);
    expect(isTableRow("| a \\|")).toBe(false);
    expect(isTableRow("|")).toBe(false);
    expect(isTableRow("  | a |  ")).toBe(true);
    expect(parseNote("\\| a |")).toEqual([{ kind: "text", text: "| a |" }]);
  });

  it("writes a table back the way it reads", () => {
    const table = { header: true, aligns: [undefined, "right" as const], rows: [["a|b", " c\nd "], ["", "e"]] };
    expect(writeTable(table)).toBe("| a\\|b | c d |\n| --- | --: |\n|  | e |");
    expect(parseNote(writeTable(table))).toEqual([{ kind: "table", ...table, rows: [["a|b", "c d"], ["", "e"]] }]);
    expect(writeTable(newTable())).toBe("|  |  |\n| --- | --- |\n|  |  |");
  });

  it("changes a cell, adds and removes rows and columns, and is gone with its last", () => {
    const table = { header: false, aligns: [undefined, undefined], rows: [["a", "b"], ["c", "d"]] };
    expect(withCell(table, 1, 0, "x").rows).toEqual([["a", "b"], ["x", "d"]]);
    expect(addRow(table, 1).rows).toEqual([["a", "b"], ["", ""], ["c", "d"]]);
    expect(addColumn(table, 2)).toEqual({ header: false, aligns: [undefined, undefined, undefined], rows: [["a", "b", ""], ["c", "d", ""]] });
    expect(removeRow(table, 0)?.rows).toEqual([["c", "d"]]);
    expect(removeColumn(table, 1)?.rows).toEqual([["a"], ["c"]]);
    expect(removeRow({ ...table, rows: [["a", "b"]] }, 0)).toBeNull();
    expect(removeColumn({ ...table, aligns: [undefined], rows: [["a"]] }, 0)).toBeNull();
  });

  it("finds the tables with a line in a stretch of the note, where they start and end", () => {
    const text = "x\n| a |\n| b |\ny\n| c |";
    expect(findTables(text).map(({ from, to }) => [from, to])).toEqual([[2, 13], [16, 21]]);
    // From inside the first table's second row: the whole table, from its first row.
    expect(findTables(text, 10, 11).map(({ from, to }) => [from, to])).toEqual([[2, 13]]);
    // The line under it isn't in it.
    expect(findTables(text, 14, 14)).toEqual([]);
    expect(findTables("")).toEqual([]);
  });
});

describe("moving and emptying in tables", () => {
  const table = { header: true, aligns: [undefined, "right" as const, undefined], rows: [["h1", "h2", "h3"], ["a", "b", "c"], ["d", "e", "f"]] };

  it("moves a row, and a column with its place", () => {
    expect(moveRow(table, 2, 1).rows).toEqual([["h1", "h2", "h3"], ["d", "e", "f"], ["a", "b", "c"]]);
    expect(moveRow(table, 1, 0).rows[0]).toEqual(["a", "b", "c"]);
    expect(moveColumn(table, 1, 2)).toEqual({ header: true, aligns: [undefined, undefined, "right"], rows: [["h1", "h3", "h2"], ["a", "c", "b"], ["d", "f", "e"]] });
  });

  it("empties a block of cells, keeping the shape", () => {
    expect(clearCells(table, { top: 1, left: 0, bottom: 1, right: 2 }).rows[1]).toEqual(["", "", ""]);
    expect(clearCells(table, { top: 0, left: 1, bottom: 2, right: 1 }).rows.map((cells) => cells[1])).toEqual(["", "", ""]);
    expect(clearCells(table, { top: 1, left: 1, bottom: 2, right: 2 }).rows).toEqual([["h1", "h2", "h3"], ["a", "", ""], ["d", "", ""]]);
  });

  it("takes out several rows or columns at once, the table gone with all of them", () => {
    expect(removeRow(table, 1, 2)?.rows).toEqual([["h1", "h2", "h3"]]);
    expect(removeColumn(table, 0, 2)).toEqual({ header: true, aligns: [undefined], rows: [["h3"], ["c"], ["f"]] });
    expect(removeRow(table, 0, 3)).toBeNull();
    expect(removeColumn(table, 0, 3)).toBeNull();
  });

  it("aligns the lines selected but not a table's rows", () => {
    expect(alignLines("a\n| x |\nb", 0, 9, "center").text).toBe("<> a\n| x |\n<> b");
  });

  const note = "top\n| a |\n| b |\nmid\nend";
  // The table: "| a |\n| b |", from 4 to 15.
  it("places a table before another line, saying where it starts", () => {
    expect(placeTable(note, 4, 15, 0)).toEqual({ text: "| a |\n| b |\ntop\nmid\nend", from: 0 });
    expect(placeTable(note, 4, 15, 5)).toEqual({ text: "top\nmid\nend\n| a |\n| b |", from: 12 });
    expect(placeTable(note, 4, 15, 1)).toEqual({ text: note, from: 4 });
  });

  it("keeps a placed table apart from another by a blank line", () => {
    expect(placeTable("| x |\ntext\n| a |", 11, 16, 1)).toEqual({ text: "| x |\n\n| a |\ntext", from: 7 });
  });

  it("knows //table on a line of its own", () => {
    expect(["//table", "  //Table ", "// table", "//tables", "a //table"].map(isTableShortcut)).toEqual([true, true, false, false, false]);
  });
});

describe("break lines", () => {
  it("reads five dashes or more on a line of their own as a break line", () => {
    expect(parseNote("above\n-----\n  ----------  \nbelow")).toEqual([{ kind: "text", text: "above" }, { kind: "rule" }, { kind: "rule" }, { kind: "text", text: "below" }]);
    expect(isRule("-----")).toBe(true);
  });

  it("keeps fewer dashes, a list item of dashes and dashes with words as text", () => {
    expect(isRule("---")).toBe(false);
    expect(isRule("----")).toBe(false);
    expect(isRule("----- a")).toBe(false);
    expect(parseNote("- -----")).toEqual([{ kind: "item", depth: 0, number: undefined, text: "-----" }]);
  });

  it("is never aligned", () => {
    expect(parseNote("<> -----")).toEqual([{ kind: "rule" }]);
    expect(alignLines("a\n-----\nb", 0, 9, "center").text).toBe("<> a\n-----\n<> b");
  });
});

describe("photos", () => {
  const id = "3f2a6c1e-0b7d-4c55-9a1e-2b3c4d5e6f70";
  const line = `![Our *cat* \\] here](photo:${id} "right around 40% 2400x1800")`;

  it("reads a photo's line", () => {
    expect(readPhoto(line)).toEqual({ id, caption: "Our *cat* ] here", place: "right", wrap: "around", width: 40, w: 2400, h: 1800 });
    expect(parseNote(`text\n${line}\nmore`)[1]).toMatchObject({ kind: "photo", id, place: "right" });
  });

  it("writes it back as it was", () => {
    expect(writePhoto(readPhoto(line)!)).toBe(line);
    expect(writePhoto({ ...newPhoto(id, 10, 20), caption: "a\\b" })).toBe(`![a\\\\b](photo:${id} "center apart 100% 10x20")`);
    expect(readPhoto(writePhoto({ ...newPhoto(id, 10, 20), caption: "a\\b ]" }))!.caption).toBe("a\\b ]");
  });

  it("never puts the text around a photo in the centre, and keeps its width in bounds", () => {
    expect(readPhoto(`![](photo:${id} "center around 40% 1x1")`)!.wrap).toBe("apart");
    expect(readPhoto(`![](photo:${id} "left around 3% 1x1")`)!.width).toBe(10);
    expect(readPhoto(`![](photo:${id} "")`)).toMatchObject({ place: "center", wrap: "apart", width: 100, w: 0, h: 0 });
  });

  it("isn't a photo when it names something else, or has more on its line", () => {
    expect(readPhoto(`![x](https://example.com/a.png)`)).toBeNull();
    expect(readPhoto(`${line} and words`)).toBeNull();
    expect(parseNote(`![x](https://example.com/a.png)`)[0].kind).toBe("text");
  });

  it("lists a note's photos once each, and leaves them out of its words", () => {
    const other = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const text = `a\n${line}\n![](photo:${other} "left apart 50% 1x1")\n${line}`;
    expect(photoIdsIn(text)).toEqual([id, other]);
    expect(stripPhotos(text)).toBe("a\nOur *cat* ] here\n\nOur *cat* ] here");
  });

  it("isn't aligned by the alignment buttons", () => {
    expect(alignLines(`a\n${line}`, 0, 5, "center").text).toBe(`<> a\n${line}`);
  });

  it("moves a photo's line among the others", () => {
    expect(placeLine("a\nP\nb\nc", 2, 4)).toEqual({ text: "a\nb\nc\nP", from: 6 });
    expect(placeLine("a\nP\nb", 2, 0)).toEqual({ text: "P\na\nb", from: 0 });
    expect(placeLine("a\nP\nb", 2, 2)).toEqual({ text: "a\nP\nb", from: 2 });
  });
});

describe("fontLines", () => {
  it("puts one line's words in a font", () => {
    expect(fontLines("Dear Sir", 5, 8, "times")).toEqual({ text: "Dear [Sir]{times}", start: 6, end: 9 });
  });
  it("goes line by line, after each line's own marks, past tables and break lines", () => {
    const note = "# Plan\n- buy milk\n| a | b |\n-----\n<> end";
    expect(fontLines(note, 0, note.length, "plain").text).toBe("# [Plan]{plain}\n- [buy milk]{plain}\n| a | b |\n-----\n<> [end]{plain}");
  });
  it("selects the same words after", () => {
    const changed = fontLines("ab\ncd", 1, 4, "times");
    expect(changed.text).toBe("a[b]{times}\n[c]{times}d");
    expect(changed.text.slice(changed.start, changed.end)).toBe("b]{times}\n[c");
  });
  it("takes fonts off every line", () => {
    expect(fontLines("[a]{times}\n[b]{plain}", 0, 21, null).text).toBe("a\nb");
  });
  it("leaves a line the selection ends at the start of", () => {
    expect(fontLines("ab\ncd", 0, 3, "times").text).toBe("[ab]{times}\ncd");
  });
});

describe("sizeLines", () => {
  it("goes line by line, after each line's own marks, and takes sizes off", () => {
    const note = "# Plan\n- buy milk\n| a | b |";
    expect(sizeLines(note, 0, note.length, 18).text).toBe("# [Plan]{18}\n- [buy milk]{18}\n| a | b |");
    expect(sizeLines("[a]{18}\n[b]{8}", 0, 15, null).text).toBe("a\nb");
  });
});

describe("sliceTable", () => {
  const table = { header: true, aligns: [undefined, "center" as const, undefined], rows: [["h1", "h2", "h3"], ["a", "b", "c"], ["d", "e", "f"]] };
  it("copies a block of cells as a table", () => {
    expect(sliceTable(table, { top: 1, left: 1, bottom: 2, right: 2 })).toEqual({ header: false, aligns: ["center", undefined], rows: [["b", "c"], ["e", "f"]] });
  });
  it("keeps the header when the block starts there", () => {
    expect(sliceTable(table, { top: 0, left: 0, bottom: 2, right: 2 })).toEqual(table);
  });
});
