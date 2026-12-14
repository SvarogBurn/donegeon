import { describe, expect, it } from "vitest";
import { fontAt, hasMarkup, markupRanges, parseMarkup, plainTitle, setFont, setSize, sizeAt, toggleMarker } from "./markup";

describe("parseMarkup", () => {
  it("reads each style", () => {
    expect(parseMarkup("a **b** c")).toEqual(["a ", { style: "bold", children: ["b"] }, " c"]);
    expect(parseMarkup("*i*")).toEqual([{ style: "italic", children: ["i"] }]);
    expect(parseMarkup("__u__")).toEqual([{ style: "underline", children: ["u"] }]);
    expect(parseMarkup("==m==")).toEqual([{ style: "mark", children: ["m"] }]);
    expect(parseMarkup("~~s~~")).toEqual([{ style: "strike", children: ["s"] }]);
  });

  it("reads styles inside one another", () => {
    expect(parseMarkup("**a *b* c**")).toEqual([{ style: "bold", children: ["a ", { style: "italic", children: ["b"] }, " c"] }]);
    expect(parseMarkup("*a **b** c*")).toEqual([{ style: "italic", children: ["a ", { style: "bold", children: ["b"] }, " c"] }]);
    expect(parseMarkup("***a***")).toEqual([{ style: "bold", children: [{ style: "italic", children: ["a"] }] }]);
    // Ctrl+I over a title that starts (or ends) in bold.
    expect(parseMarkup("***T34** rest*")).toEqual([{ style: "italic", children: [{ style: "bold", children: ["T34"] }, " rest"] }]);
    expect(parseMarkup("*rest **T34***")).toEqual([{ style: "italic", children: ["rest ", { style: "bold", children: ["T34"] }] }]);
    expect(parseMarkup("__==a==__")).toEqual([{ style: "underline", children: [{ style: "mark", children: ["a"] }] }]);
  });

  it("leaves alone what isn't markup", () => {
    for (const text of ["5 * 3 * 2", "a * b", "**open", "snake_case_name", "a == b", "2 ** 3", "*a\nb*", "wait ~ a bit", "**", "a ** b ** c"]) {
      expect(parseMarkup(text), text).toEqual([text]);
      expect(hasMarkup(text)).toBe(false);
    }
  });

  it("keeps what a backslash is in front of", () => {
    expect(parseMarkup("\\*a\\*")).toEqual(["*a*"]);
    expect(parseMarkup("**a \\** b**")).toEqual([{ style: "bold", children: ["a ** b"] }]);
  });

  it("gives the words alone", () => {
    expect(plainTitle("Pay **rent** ==*now*==")).toBe("Pay rent now");
    expect(plainTitle("5 * 3")).toBe("5 * 3");
  });
});

describe("toggleMarker", () => {
  it("puts the marker around the selection", () => {
    expect(toggleMarker("pay rent", 4, 8, "**")).toEqual({ text: "pay **rent**", start: 6, end: 10 });
  });
  it("takes it off again, whether or not the markers are selected", () => {
    expect(toggleMarker("pay **rent**", 6, 10, "**")).toEqual({ text: "pay rent", start: 4, end: 8 });
    expect(toggleMarker("pay **rent**", 4, 12, "**")).toEqual({ text: "pay rent", start: 4, end: 8 });
  });
  it("tells italics from bold by the asterisks", () => {
    expect(toggleMarker("**plain**", 2, 7, "*")).toEqual({ text: "***plain***", start: 3, end: 8 });
    expect(toggleMarker("***plain***", 3, 8, "*")).toEqual({ text: "**plain**", start: 2, end: 7 });
    expect(toggleMarker("***plain***", 3, 8, "**")).toEqual({ text: "*plain*", start: 1, end: 6 });
    expect(toggleMarker("**plain**", 0, 9, "*")).toEqual({ text: "***plain***", start: 1, end: 10 });
  });
  it("opens a pair around the caret", () => {
    expect(toggleMarker("pay ", 4, 4, "*")).toEqual({ text: "pay **", start: 5, end: 5 });
  });
});

describe("fonts on words", () => {
  it("reads [words]{font}", () => {
    expect(parseMarkup("Dear [Sir]{times},")).toEqual(["Dear ", { style: "font", font: "times", children: ["Sir"] }, ","]);
    expect(plainTitle("Dear [Sir]{times}")).toBe("Dear Sir");
  });
  it("holds other markup, and goes inside it", () => {
    expect(parseMarkup("[a **b**]{plain}")).toEqual([{ style: "font", font: "plain", children: ["a ", { style: "bold", children: ["b"] }] }]);
    expect(parseMarkup("**[b]{dyslexic}**")).toEqual([{ style: "bold", children: [{ style: "font", font: "dyslexic", children: ["b"] }] }]);
  });
  it("holds another font", () => {
    expect(parseMarkup("[a [b]{times} c]{plain}")).toEqual([{ style: "font", font: "plain", children: ["a ", { style: "font", font: "times", children: ["b"] }, " c"] }]);
  });
  it("leaves anything else as text", () => {
    for (const text of ["[a]{comic}", "[a](link)", "[]{times}", "![a]{times}", "\\[a]{times}", "[a\nb]{times}", "[a]"]) {
      expect(plainTitle(text), text).toBe(text.replace("\\[", "["));
    }
  });
  it("says where its marks are", () => {
    expect(markupRanges("x [ab]{times}")).toEqual([{ style: "font", font: "times", from: 2, to: 13, open: 1, close: 8 }]);
  });
});

describe("setFont", () => {
  it("puts the words in a font", () => {
    expect(setFont("Dear Sir", 5, 8, "times")).toEqual({ text: "Dear [Sir]{times}", start: 6, end: 9 });
  });
  it("keeps the spaces at the ends outside", () => {
    expect(setFont("a b c", 1, 4, "plain")).toEqual({ text: "a [b] c".replace("]", "]{plain}"), start: 3, end: 4 });
  });
  it("changes a font in place, its words or its marks selected", () => {
    expect(setFont("[Sir]{times}", 1, 4, "dyslexic")).toEqual({ text: "[Sir]{dyslexic}", start: 1, end: 4 });
    expect(setFont("[Sir]{times}", 0, 12, "plain").text).toBe("[Sir]{plain}");
  });
  it("takes a font off", () => {
    expect(setFont("Dear [Sir]{times}", 6, 9, null)).toEqual({ text: "Dear Sir", start: 5, end: 8 });
  });
  it("takes in a font the selection reaches into, so the marks never cross", () => {
    expect(setFont("a [b c]{times} d", 0, 4, "plain").text).toBe("[a b c]{plain} d");
  });
  it("puts words inside a font's words in another", () => {
    expect(setFont("[a b c]{times}", 3, 4, "plain").text).toBe("[a [b]{plain} c]{times}");
  });
  it("splits a font around words taken out of it", () => {
    expect(setFont("[a b c]{times}", 3, 4, null)).toEqual({ text: "[a ]{times}b[ c]{times}", start: 11, end: 12 });
  });
  it("says the font at a place", () => {
    expect(fontAt("x [a [b]{plain}]{times}", 3)).toBe("times");
    expect(fontAt("x [a [b]{plain}]{times}", 6)).toBe("plain");
    expect(fontAt("x [a]{times}", 0)).toBeNull();
  });
});

describe("sizes on words", () => {
  it("reads [words]{18}, one of the sizes", () => {
    expect(parseMarkup("a [big]{18} b")).toEqual(["a ", { style: "size", size: 18, children: ["big"] }, " b"]);
    expect(plainTitle("a [big]{18} b")).toBe("a big b");
    for (const text of ["[a]{13}", "[a]{012}", "[a]{-8}", "[a]{1.5}"]) expect(plainTitle(text), text).toBe(text);
  });
  it("holds a font, and goes inside one", () => {
    expect(parseMarkup("[[a]{times}]{24}")).toEqual([{ style: "size", size: 24, children: [{ style: "font", font: "times", children: ["a"] }] }]);
    expect(parseMarkup("[[a]{24}]{times}")).toEqual([{ style: "font", font: "times", children: [{ style: "size", size: 24, children: ["a"] }] }]);
  });
  it("says where its marks are", () => {
    expect(markupRanges("x [ab]{18}")).toEqual([{ style: "size", size: 18, from: 2, to: 10, open: 1, close: 5 }]);
  });
});

describe("setSize", () => {
  it("puts the words in a size, and changes it in place", () => {
    expect(setSize("Dear Sir", 5, 8, 24)).toEqual({ text: "Dear [Sir]{24}", start: 6, end: 9 });
    expect(setSize("[Sir]{24}", 1, 4, 8)).toEqual({ text: "[Sir]{8}", start: 1, end: 4 });
  });
  it("takes a size off, splitting it around words taken out", () => {
    expect(setSize("Dear [Sir]{24}", 6, 9, null)).toEqual({ text: "Dear Sir", start: 5, end: 8 });
    expect(setSize("[a b c]{24}", 3, 4, null).text).toBe("[a ]{24}b[ c]{24}");
  });
  it("leaves fonts alone, and takes in one the selection reaches into, so the marks never cross", () => {
    expect(setSize("[a]{times} b", 0, 12, 18).text).toBe("[[a]{times} b]{18}");
    expect(setSize("x [a b]{times}", 0, 4, 18).text).toBe("[x [a b]{times}]{18}");
    expect(setFont("x [a b]{18}", 0, 4, "plain").text).toBe("[x [a b]{18}]{plain}");
  });
  it("says the size at a place", () => {
    expect(sizeAt("x [a [b]{8}]{24}", 3)).toBe(24);
    expect(sizeAt("x [a [b]{8}]{24}", 6)).toBe(8);
    expect(sizeAt("x [a]{times}", 3)).toBeNull();
  });
});
