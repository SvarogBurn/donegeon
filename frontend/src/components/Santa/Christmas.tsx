import "@fontsource/jacquard-24/latin-400.css";
import "./christmas.css";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import treeGreen from "../../../../assets/christmas/trees-animated/tree_large_green_74x123.png";
import treeTeal from "../../../../assets/christmas/trees-animated/tree_large_teal_74x123.png";
import baubleRed from "../../../../assets/christmas/drawn/12x15bauble_red_v1.svg";
import baubleGold from "../../../../assets/christmas/drawn/12x15bauble_gold_v1.svg";
import star from "../../../../assets/christmas/drawn/19x18star_v1.svg";
import reindeer from "../../../../assets/christmas/drawn/40x38reindeer_v1.svg";
import reindeerWalking from "../../../../assets/christmas/drawn/40x38reindeer_walking_v1.svg";
import tagGreen from "../../../../assets/christmas/drawn/32x52gift_tag_green_v5.svg";
import tagRed from "../../../../assets/christmas/drawn/32x52gift_tag_red_v5.svg";
import tagBlack from "../../../../assets/christmas/drawn/32x52gift_tag_black_v5.svg";
import eyeletGreen from "../../../../assets/christmas/drawn/22x13gift_tag_eyelet_green_v4.svg";
import eyeletRed from "../../../../assets/christmas/drawn/22x13gift_tag_eyelet_red_v4.svg";
import eyeletBlack from "../../../../assets/christmas/drawn/22x13gift_tag_eyelet_black_v4.svg";

/*
 * The Secret Santa pages' Christmas, in one style: the animated tree pack's two big trees (assets/christmas/trees-animated,
 * CC0) and art drawn to match them in Aseprite (assets/christmas/drawn: the garland, baubles, star, reindeer, the round
 * button). Still under reduced motion. Credited in assets/christmas/CREDITS.md.
 */

/** A spritesheet: frames `cols` to a row, left to right then down, `frames` of them. */
interface Sheet {
  src: string;
  cols: number;
  rows: number;
  frames: number;
}
const TREE_GREEN: Sheet = { src: treeGreen, cols: 41, rows: 4, frames: 161 };
const TREE_TEAL: Sheet = { src: treeTeal, cols: 41, rows: 4, frames: 161 };

const stillNow = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The frame to show, counting the sheet's frames round at `fps`, from `offset`; the first only, under reduced motion. */
function useFrame(count: number, fps: number, offset: number) {
  const [frame, setFrame] = useState(stillNow() ? 0 : offset % count);
  useEffect(() => {
    if (count < 2 || stillNow()) return;
    const timer = setInterval(() => setFrame((now) => (now + 1) % count), 1000 / fps);
    return () => clearInterval(timer);
  }, [count, fps]);
  return frame;
}

/** A spritesheet played round, filling its box (sized by `className`): the frame placed by percentages, so any size. */
function Sprite({ sheet, fps = 10, offset = 0, className }: { sheet: Sheet; fps?: number; offset?: number; className: string }) {
  const frame = useFrame(sheet.frames, fps, offset);
  const col = frame % sheet.cols;
  const row = Math.floor(frame / sheet.cols);
  return <span aria-hidden className={`santa-art ${className}`} style={{ backgroundImage: `url("${sheet.src}")`, backgroundSize: `${sheet.cols * 100}% ${sheet.rows * 100}%`, backgroundPosition: `${(col / (sheet.cols - 1)) * 100}% ${(row / (sheet.rows - 1)) * 100}%` }} />;
}

/** One drawn picture (an SVG of art pixels) at `scale` screen pixels to one. */
function Pic({ src, w, h, scale = 2, className = "", style }: { src: string; w: number; h: number; scale?: number; className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={`santa-art ${className}`} style={{ width: w * scale, height: h * scale, backgroundImage: `url("${src}")`, backgroundSize: "100% 100%", ...style }} />;
}

/** Snow falling over the whole page, as pixel squares; none under reduced motion. Placed the same on every visit. */
const FLAKES = Array.from({ length: 48 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return { left: `${(r(1) * 100).toFixed(1)}%`, size: r(2) < 0.7 ? 4 : 6, duration: 9 + r(3) * 10, delay: -r(4) * 19, drift: (r(5) - 0.5) * 60 };
});
function Snowfall() {
  return (
    <div className="santa-snow" aria-hidden>
      {FLAKES.map((flake, i) => (
        <span key={i} style={{ left: flake.left, width: flake.size, height: flake.size, animationDuration: `${flake.duration}s`, animationDelay: `${flake.delay}s`, "--drift": `${flake.drift}px` } as CSSProperties} />
      ))}
    </div>
  );
}

/**
 * Behind every Secret Santa page: a pine-green night with snow falling, and on a computer screen a tree each side, as
 * tall as the screen and cut in half by its edge: the green one at the left, the teal one at the right.
 */
export function ChristmasBackdrop() {
  return (
    <div className="santa-backdrop" aria-hidden>
      <Snowfall />
      <Sprite sheet={TREE_GREEN} className="santa-half-tree santa-half-tree-left" />
      <Sprite sheet={TREE_TEAL} offset={80} className="santa-half-tree santa-half-tree-right" />
    </div>
  );
}

/**
 * What hangs from the garland on each side of the star, from the outside in: the bauble's colour and its thread's
 * length in px. The right side is the left one mirrored. `wide`: not on a phone (every other one, so it stays even).
 */
const HANGS: { gold: boolean; drop: number; wide?: boolean }[] = [
  { gold: false, drop: 8 },
  { gold: true, drop: 26, wide: true },
  { gold: false, drop: 16 },
  { gold: true, drop: 30, wide: true },
  { gold: false, drop: 12 },
];

function Hanging({ gold, drop, wide, i }: { gold: boolean; drop: number; wide?: boolean; i: number }) {
  return (
    <span className={`santa-hang ${wide ? "santa-wide-only" : ""}`} style={{ animationDelay: `${-i * 0.6}s` }}>
      <span className="santa-thread" style={{ height: drop }} />
      <Pic src={gold ? baubleGold : baubleRed} w={12} h={15} />
    </span>
  );
}

/**
 * Over the top of a Secret Santa page, where the logo was: a pine garland with candle lights, the star in the middle,
 * and red and gold baubles swinging from it, evenly spaced and the same on both sides.
 */
export function Garland() {
  return (
    <div className="santa-garland" aria-hidden>
      <div className="santa-rope" />
      <div className="santa-hangs">
        {HANGS.map((hang, i) => (
          <Hanging key={`l${i}`} {...hang} i={i} />
        ))}
        <Pic src={star} w={19} h={18} scale={3} className="santa-garland-star" />
        {[...HANGS].reverse().map((hang, i) => (
          <Hanging key={`r${i}`} {...hang} i={HANGS.length - 1 - i} />
        ))}
      </div>
    </div>
  );
}

/** Along the bottom of a Secret Santa page: snow, and reindeer standing in it (only the middle one on a phone). */
export function SnowField() {
  return (
    <div className="santa-field" aria-hidden>
      <div className="santa-herd">
        <Pic src={reindeer} w={40} h={38} scale={3} className="santa-wide-only santa-mirrored" />
        <Pic src={reindeerWalking} w={40} h={38} scale={3} />
        <Pic src={reindeer} w={40} h={38} scale={3} className="santa-wide-only" />
      </div>
      <div className="santa-ground" />
    </div>
  );
}

/** A title in the News' blackletter, cream on the green, with a star each side. */
export function SantaTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="santa-title">
      <Pic src={star} w={19} h={18} scale={3} />
      <span>{children}</span>
      <Pic src={star} w={19} h={18} scale={3} />
    </h1>
  );
}

/** A small decoration for a line in a box: a red bauble, or the gold star. */
export const BaubleIcon = () => (
  <span className="santa-inline">
    <Pic src={baubleRed} w={12} h={15} scale={1} />
  </span>
);
export const StarIcon = () => (
  <span className="santa-inline">
    <Pic src={star} w={19} h={18} scale={1} />
  </span>
);


/*
 * The gift tags the wishes are on: assets/christmas/140x14tagv2 exactly as drawn (32x52, the hole at the top), in green
 * and, its two greens swapped, red and black (assets/christmas/drawn/32x52gift_tag_*_v5), shown at twice its size: the
 * sizes here are in half pixels of it (64x104), so one of its pixels is 2x2 of them. Drawn a whole number of
 * screen pixels an art pixel, never under the boxes' --u, and, as turned, at least `minHeight` tall on the screen (but
 * no wider than the list). The tag's size never depends on its words: they are centred in the gold frame below the
 * hole and shrink (from half as big again as the boxes' titles, down to FONT_MIN) until they fit; past that they are
 * cut off and the whole wish is the tag's tooltip. The string is the eyelet art (22x13gift_tag_eyelet_*_v4, at the
 * tag's pixel size), turned a quarter to the right so its hole sits on the tag's. Each tag is turned 85 degrees to the left, string and words too, round the tag's
 * own middle (the string is out of its box, so the tag is what is centred), with room round it for the turned corners.
 * The words run down the tag from the string (written top to bottom on it), so once it is turned they read left to
 * right.
 */
// Where the words go on the tag is in christmas.css (.santa-tag-words), in half pixels of the tag.
const TAG = { w: 64, h: 104, turn: -85 };
const TAG_ART = [
  { tag: tagGreen, eyelet: eyeletGreen },
  { tag: tagRed, eyelet: eyeletRed },
  { tag: tagBlack, eyelet: eyeletBlack },
];
const TURN_COS = Math.abs(Math.cos((TAG.turn * Math.PI) / 180));
const TURN_SIN = Math.abs(Math.sin((TAG.turn * Math.PI) / 180));
/** The turned tag's bounds on the screen, an art pixel `s` screen pixels. */
const turnedSize = (s: number) => ({
  w: (TAG.w * TURN_COS + TAG.h * TURN_SIN) * s,
  h: (TAG.w * TURN_SIN + TAG.h * TURN_COS) * s,
});
const unitOf = (el: Element) => parseFloat(getComputedStyle(el).getPropertyValue("--u")) || 3;
/** The smallest the words on a tag get, in screen pixels. */
const FONT_MIN = 10;

/** One wish on a gift tag, green, red and black in turn by `index`, at least `minHeight` screen pixels tall as turned. */
export function GiftTag({ index, minHeight = 0, children }: { index: number; minHeight?: number; children: ReactNode }) {
  const tagRef = useRef<HTMLLIElement>(null);
  const wordsRef = useRef<HTMLParagraphElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  // Screen pixels a half pixel of the tag.
  const [s, setS] = useState(3);
  // The words' size in screen pixels, the biggest that fits the frame.
  const [font, setFont] = useState(18);
  useLayoutEffect(() => {
    const tag = tagRef.current;
    const words = wordsRef.current;
    const text = textRef.current;
    const list = tag?.parentElement;
    if (!tag || !words || !text || !list) return;
    const measure = () => {
      const unit = unitOf(tag);
      // A half pixel of the tag never under half the boxes' art pixel; the tag's size comes from the page, not the words.
      const u = Math.ceil(unit / 2);
      const widest = Math.max(u, Math.floor(list.clientWidth / turnedSize(1).w));
      const size = Math.min(widest, Math.max(u, Math.ceil(minHeight / turnedSize(1).h)));
      // The words shrink a pixel at a time until they fit the room christmas.css gives them (at that tag size).
      const wasS = tag.style.getPropertyValue("--s");
      const wasFont = words.style.fontSize;
      tag.style.setProperty("--s", `${size}px`);
      let best = FONT_MIN;
      for (let px = Math.round(Math.max(18, 6.75 * unit)); px >= FONT_MIN; px--) {
        words.style.fontSize = `${px}px`;
        if (text.offsetHeight <= words.clientHeight && text.offsetWidth <= words.clientWidth) {
          best = px;
          break;
        }
      }
      tag.style.setProperty("--s", wasS);
      words.style.fontSize = wasFont;
      setS(size);
      setFont(best);
    };
    measure();
    // Again once the pixel font is in: the words wrap differently in the one shown before it.
    let live = true;
    document.fonts?.ready.then(() => live && measure());
    if (typeof ResizeObserver === "undefined") return () => void (live = false);
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [children, minHeight]);
  const w = TAG.w * s;
  const h = TAG.h * s;
  // Half of what the turned tag's bounds add on each side.
  const turned = turnedSize(s);
  const padX = (turned.w - w) / 2;
  const padY = (turned.h - h) / 2;
  const art = TAG_ART[index % TAG_ART.length];
  return (
    <li
      ref={tagRef}
      className="santa-tag"
      style={{ width: w, height: h, margin: `${padY}px ${padX}px`, rotate: `${TAG.turn}deg`, "--s": `${s}px` } as CSSProperties}
      title={typeof children === "string" ? children : undefined}
    >
      <img src={art.tag} alt="" aria-hidden className="santa-tag-art" />
      <span aria-hidden className="santa-tag-eyelet" style={{ backgroundImage: `url("${art.eyelet}")` }} />
      <p ref={wordsRef} className="santa-tag-words" style={{ fontSize: font }}>
        <span ref={textRef}>{children}</span>
      </p>
    </li>
  );
}
