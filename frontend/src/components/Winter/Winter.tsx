import "./winter.css";
import { useEffect, useState, type CSSProperties } from "react";
import { useWinter } from "../../hooks/useAuth";
import treeGreen from "../../../../assets/christmas/trees-animated/tree_large_green_74x123.png";
import treeTeal from "../../../../assets/christmas/trees-animated/tree_large_teal_74x123.png";
import baubleRed from "../../../../assets/christmas/drawn/12x15bauble_red_v1.svg";
import baubleGold from "../../../../assets/christmas/drawn/12x15bauble_gold_v1.svg";
import star from "../../../../assets/christmas/drawn/19x18star_v1.svg";

/*
 * Winter art shared by the Secret Santa pages (components/Santa/Christmas.tsx) and the winter decorations of the app
 * (lib/season.ts, 1 December to 9 January): pictures and spritesheets drawn pixel-sharp, the snow, the garland. The art
 * is in assets/christmas (credited in its CREDITS.md); winter.css styles it.
 */

/** A spritesheet: frames `cols` to a row, left to right then down, `frames` of them. */
export interface Sheet {
  src: string;
  cols: number;
  rows: number;
  frames: number;
}
export const TREE_GREEN: Sheet = { src: treeGreen, cols: 41, rows: 4, frames: 161 };
export const TREE_TEAL: Sheet = { src: treeTeal, cols: 41, rows: 4, frames: 161 };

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
export function Sprite({ sheet, fps = 10, offset = 0, className }: { sheet: Sheet; fps?: number; offset?: number; className: string }) {
  const frame = useFrame(sheet.frames, fps, offset);
  const col = frame % sheet.cols;
  const row = Math.floor(frame / sheet.cols);
  return <span aria-hidden className={`winter-art ${className}`} style={{ backgroundImage: `url("${sheet.src}")`, backgroundSize: `${sheet.cols * 100}% ${sheet.rows * 100}%`, backgroundPosition: `${(col / (sheet.cols - 1)) * 100}% ${(row / (sheet.rows - 1)) * 100}%` }} />;
}

/**
 * One drawn picture (an SVG of art pixels), `scale` screen pixels to one; with `u`, that many of the boxes' art pixel
 * (--u) to one instead, so it matches the frames round it.
 */
export function Pic({ src, w, h, scale = 2, u, className = "", style }: { src: string; w: number; h: number; scale?: number; u?: number; className?: string; style?: CSSProperties }) {
  const size = u ? { width: `calc(var(--u) * ${w * u})`, height: `calc(var(--u) * ${h * u})` } : { width: w * scale, height: h * scale };
  return <span aria-hidden className={`winter-art ${className}`} style={{ ...size, backgroundImage: `url("${src}")`, backgroundSize: "100% 100%", ...style }} />;
}

/** Flakes placed the same on every visit: a number in [0, 1) for flake `i` and draw `n`. */
const seeded = (i: number, n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
const flakes = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ left: `${(seeded(i, 1) * 100).toFixed(1)}%`, big: seeded(i, 2) >= 0.7, duration: 9 + seeded(i, 3) * 10, delay: -seeded(i, 4) * 19, drift: (seeded(i, 5) - 0.5) * 60 }));

/**
 * Snow falling as pixel squares over the box it is in (positioned), `count` flakes of 4 or 6 screen pixels (`small`
 * and `big` to change them). None under reduced motion or in Distraction free (winter.css).
 */
export function Snowfall({ count = 48, className = "", small = "4px", big = "6px" }: { count?: number; className?: string; small?: string; big?: string }) {
  const [list] = useState(() => flakes(count));
  return (
    <div className={`winter-snow ${className}`} aria-hidden>
      {list.map((flake, i) => (
        <span key={i} style={{ left: flake.left, width: flake.big ? big : small, height: flake.big ? big : small, animationDuration: `${flake.duration}s`, animationDelay: `${flake.delay}s`, "--drift": `${flake.drift}px` } as CSSProperties} />
      ))}
    </div>
  );
}

/** The winter decorations' light snow, behind the boxes of every page (lib/season.ts). */
export function PageSnow() {
  const on = useWinter();
  return on ? <Snowfall count={28} className="winter-page-snow" /> : null;
}

/** What hangs from the profile's garland, from the left: a bauble (red or gold) on a thread `drop` art pixels long, or the star. */
const HANGS: ({ gold: boolean; drop: number } | "star")[] = [
  { gold: false, drop: 1 },
  { gold: true, drop: 4 },
  { gold: false, drop: 2 },
  "star",
  { gold: false, drop: 2 },
  { gold: true, drop: 4 },
  { gold: false, drop: 1 },
];

/**
 * Over the top of the character box in winter: the Secret Santa pages' pine garland with its candle lights,
 * drawn at the boxes' art pixel, red and gold baubles swinging from it and the star in the middle.
 */
export function WinterGarland() {
  return (
    <div className="winter-garland" aria-hidden data-winter-garland>
      <div className="winter-rope" />
      <div className="winter-hangs">
        {HANGS.map((hang, i) =>
          hang === "star" ? (
            <Pic key={i} src={star} w={19} h={18} u={1} className="winter-garland-star" />
          ) : (
            <span key={i} className={`winter-hang ${i % 2 ? "winter-wide-only" : ""}`} style={{ animationDelay: `${-i * 0.6}s` }}>
              <span className="winter-thread" style={{ height: `calc(var(--u) * ${hang.drop})` }} />
              <Pic src={hang.gold ? baubleGold : baubleRed} w={12} h={15} u={1} />
            </span>
          ),
        )}
      </div>
    </div>
  );
}

/** The star and a bauble, for a box's band (the Today box, in winter): 2 screen pixels an art pixel, 1 on a phone. */
export function BandBaubles() {
  return (
    <span className="winter-band-baubles" aria-hidden data-winter-band>
      <Pic src={star} w={19} h={18} />
      <Pic src={baubleRed} w={12} h={15} />
    </span>
  );
}

export { baubleRed, baubleGold, star };
