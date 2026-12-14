import type { CSSProperties } from "react";
import { TEXT_FONTS } from "../../../shared/enums";
import type { TextFont } from "../types";

/**
 * The fonts the text inside the boxes, or in the Notes page's notes, can be in (the settings on the user's page; a note's
 * own font; chosen words in a note, see lib/markup). Each is loaded in main.tsx; a system font stands in until it has come.
 */
export const FONT_STACKS: Record<Exclude<TextFont, "pixel">, string> = {
  plain: "ui-sans-serif, system-ui, sans-serif",
  dyslexic: '"OpenDyslexic", ui-sans-serif, system-ui, sans-serif',
  // Atkinson Hyperlegible, made for low vision (letters that look alike are told apart), and much bigger: index.css.
  large: '"Atkinson Hyperlegible", ui-sans-serif, system-ui, sans-serif',
  // Times New Roman can't be sent with the app: the device's own where it has it, else Tinos, made to the same widths.
  times: '"Times New Roman", Tinos, "Liberation Serif", Times, serif',
};

/** The settings' dropdowns: each font's name, and a line on what it is for. */
export const FONT_CHOICES: { value: TextFont; label: string; note: string }[] = [
  { value: "pixel", label: "Pixel", note: "The pixel font, like the rest of the app." },
  { value: "plain", label: "Simple", note: "An ordinary font: smaller and quicker to read." },
  { value: "times", label: "Times New Roman", note: "The classic serif of letters and papers." },
  { value: "dyslexic", label: "OpenDyslexic", note: "Made for dyslexia: letters weighted at the bottom, so they don't flip or swap." },
  { value: "large", label: "Large print", note: "A much bigger, very clear font (Atkinson Hyperlegible): easy on tired eyes." },
];

/** Whether a word is one of the fonts (a note's, or in a note's markup). */
export const isTextFont = (font: string | null | undefined): font is TextFont => Boolean(font && (TEXT_FONTS as readonly string[]).includes(font));

/** The font saved for the account, or the pixel one for an account kept on the device from before there was a choice. */
export const textFont = (font: TextFont | undefined): TextFont => (font && TEXT_FONTS.includes(font) ? font : "pixel");

/** A font as CSS's font-family: the pixel one too. */
export const fontFamily = (font: TextFont) => (font === "pixel" ? "var(--font-pixel)" : FONT_STACKS[font]);

/**
 * What a note's text and title are wrapped in when the note has a font of its own (none: the one picked for notes): its
 * font, and data-note-font, by which index.css sets the sizes that font needs.
 */
export function noteFontProps(font: TextFont | null | undefined): { style?: CSSProperties; "data-note-font"?: TextFont } {
  if (!isTextFont(font)) return {};
  return { style: { "--note-font": fontFamily(font) } as CSSProperties, "data-note-font": font };
}

/**
 * The font notes are shown in, as the page shows it: Distraction free has no pixel font, so the simple one stands in
 * (AppShell sets the settings' fonts this way, and a note's size needs to know which it is).
 */
export const shownFont = (font: TextFont, calm: boolean): TextFont => (calm && font === "pixel" ? "plain" : font);

/**
 * Each font's text sizes, xs to 3xl: the same as index.css's (the theme's for the pixel font, and the fonts' own rules
 * for the others). Keep the two the same.
 */
const TEXT_STEPS = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl"] as const;
const FONT_SIZES_PX: Record<TextFont, number[]> = {
  pixel: [8, 10, 12, 14, 16, 20, 24],
  plain: [12, 14, 16, 18, 22, 26, 30],
  times: [12, 14, 16, 18, 22, 26, 30],
  dyslexic: [12, 14, 16, 18, 22, 26, 30],
  large: [18, 21, 24, 27, 32, 38, 44],
};

/** A note's text written at 12 in `font`: its "text-sm", what a note is written in. */
const normalPx = (font: TextFont) => FONT_SIZES_PX[font][1];

/**
 * What a note's text is wrapped in for its size (`size` one of FONT_SIZES; null: 12, the font's own), in `font` (the one
 * it is shown in): every text size of the font's, times size / 12, and --note-px, the font's own size at 12, which
 * words with a size of their own are measured by (see wordSize). Inline, so it wins over index.css's font rules.
 */
export function noteSizeStyle(font: TextFont, size: number | null | undefined): CSSProperties {
  const scale = (size ?? 12) / 12;
  const style: Record<string, string> = { "--note-px": `${normalPx(font)}px` };
  if (scale === 1) return style as CSSProperties;
  FONT_SIZES_PX[font].forEach((px, i) => (style[`--text-${TEXT_STEPS[i]}`] = `${px * scale}px`));
  style.fontSize = `${normalPx(font) * scale}px`;
  return style as CSSProperties;
}

/**
 * Words with a size of their own ("[words]{18}"): as in a word processor, against the note's 12 (--note-px, see
 * noteSizeStyle) whatever size the note is. Where no note says what 12 is (a task's note, a card), against the words
 * around them.
 */
export const wordSize = (size: number) => `calc(var(--note-px, 1em) * ${size / 12})`;
