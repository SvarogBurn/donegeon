import "@fontsource/jacquard-24/latin-400.css";
import "./christmas.css";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import treeGreen from "../../../../assets/christmas/trees-animated/tree_large_green_74x123.png";
import treeTeal from "../../../../assets/christmas/trees-animated/tree_large_teal_74x123.png";
import baubleRed from "../../../../assets/christmas/drawn/12x15bauble_red_v1.svg";
import baubleGold from "../../../../assets/christmas/drawn/12x15bauble_gold_v1.svg";
import star from "../../../../assets/christmas/drawn/19x18star_v1.svg";
import reindeer from "../../../../assets/christmas/drawn/40x38reindeer_v1.svg";
import reindeerWalking from "../../../../assets/christmas/drawn/40x38reindeer_walking_v1.svg";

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
