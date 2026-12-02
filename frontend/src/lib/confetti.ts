// Confetti that falls like confetti: thrown in from the top corners, then air takes over. Each piece slows to a falling
// speed of its own, sways, and tumbles (it shows less and more of itself, and its back). Worked out here without the
// screen; components/Confetti draws it.

/** One art pixel on screen: a piece is drawn to these, so it looks like the rest of the art. */
export const PIXEL = 3;
/** The seconds a shower lasts, the last of them fading out. */
export const SHOWER_SECONDS = 4.8;
export const FADE_SECONDS = 0.6;
const PIECES = 220;
const POP_PIECES = 60;
// Pieces are let go over this long, so they come down as a shower and not as one line.
const RELEASE_SECONDS = 1.4;

// The boxes' own colours, each with a darker back.
const COLORS = [
  ["#ad61cb", "#7c3f96"],
  ["#2a9ba8", "#1c6c75"],
  ["#e0b000", "#a07d00"],
  ["#3f9b5c", "#2a6c3f"],
  ["#df7126", "#a34f15"],
  ["#d95f8c", "#a33f65"],
  ["#4a86c8", "#2f5d91"],
  ["#c8423b", "#8f2b26"],
];

// The winter decorations' (lib/season.ts): bauble red, pine green and candle gold as the Secret Santa
// art has them, each with a darker back; and some of the pieces are snowflakes instead, in the snow's pale blues.
export const WINTER_COLORS = [
  ["#c6200d", "#6a140d"],
  ["#e0300f", "#c6200d"],
  ["#787e2f", "#474a19"],
  ["#989d3d", "#474a19"],
  ["#ffbb2e", "#c9902a"],
  ["#ffe27a", "#c9902a"],
];
export const SNOW_COLORS = ["#cbdbfc", "#93afe9"];
const SNOW_SHARE = 0.4;

export interface Piece {
  x: number;
  y: number;
  /** Seconds until it is thrown. */
  wait: number;
  /** Pixels a second. */
  speedX: number;
  speedY: number;
  /** The speed air lets it fall at. */
  falling: number;
  width: number;
  height: number;
  front: string;
  back: string;
  sway: number;
  swaySpeed: number;
  tumbleSpeed: number;
  /** Where in its sway and tumble it starts. */
  phase: number;
  /** A snowflake: a square that doesn't tumble, falling slower and swaying more. */
  snow?: boolean;
}

// How hard air holds a piece back: past its throw in a fraction of a second, and at its falling speed soon after.
const DRAG_X = 2.5;
const DRAG_Y = 5;

// What every piece has whatever throws it: its colours, its shape, and how it sways and tumbles. In winter some are
// snowflakes, and the rest are in the Christmas colours.
function looks(random: () => number, winter: boolean) {
  const between = (low: number, high: number) => low + random() * (high - low);
  if (winter && random() < SNOW_SHARE) {
    const color = SNOW_COLORS[Math.floor(random() * SNOW_COLORS.length)];
    return { width: PIXEL * 2, height: PIXEL * 2, front: color, back: color, sway: between(24, 48), swaySpeed: between(1, 2.5), tumbleSpeed: 0, phase: between(0, Math.PI * 2), snow: true };
  }
  const colors = winter ? WINTER_COLORS : COLORS;
  const [front, back] = colors[Math.floor(random() * colors.length)];
  const isStrip = random() < 0.35;
  return {
    width: PIXEL * (isStrip ? 2 : 3),
    height: PIXEL * (isStrip ? 5 : 3),
    front,
    back,
    sway: between(10, 34),
    swaySpeed: between(2, 5),
    tumbleSpeed: between(4, 11),
    phase: between(0, Math.PI * 2),
  };
}

/** Snowflakes fall slower than paper. */
const SNOW_FALL = 0.6;

/** A shower for a screen this size: half from each top corner, some thrown far across and some only a little. `winter`: the winter look. */
export function makePieces(screenWidth: number, screenHeight: number, random = Math.random, winter = false): Piece[] {
  const between = (low: number, high: number) => low + random() * (high - low);
  return Array.from({ length: PIECES }, (_, i) => {
    const fromLeft = i % 2 === 0;
    const look = looks(random, winter);
    return {
      ...look,
      x: fromLeft ? between(-20, 0) : screenWidth + between(0, 20),
      y: between(-40, 0),
      wait: between(0, RELEASE_SECONDS),
      // How far it gets across is its speed over the drag.
      speedX: (fromLeft ? 1 : -1) * between(0.05, 0.8) * screenWidth * DRAG_X,
      speedY: between(0, 500),
      // Over the height of the screen in 1.8 to 3.2 seconds (a snowflake slower).
      falling: (screenHeight / between(1.8, 3.2)) * (look.snow ? SNOW_FALL : 1),
    };
  });
}

/** A pop for a screen this size: a handful thrown out every way at once from one spot high in the middle, then falling. */
export function makePop(screenWidth: number, screenHeight: number, random = Math.random, winter = false): Piece[] {
  const between = (low: number, high: number) => low + random() * (high - low);
  return Array.from({ length: POP_PIECES }, () => {
    const angle = between(0, Math.PI * 2);
    const reach = between(0.1, 0.32) * Math.min(screenWidth, screenHeight);
    const look = looks(random, winter);
    return {
      ...look,
      x: screenWidth / 2,
      y: screenHeight * 0.3,
      wait: between(0, 0.08),
      speedX: Math.cos(angle) * reach * DRAG_X,
      speedY: Math.sin(angle) * reach * DRAG_Y,
      falling: (screenHeight / between(2.5, 4)) * (look.snow ? SNOW_FALL : 1),
    };
  });
}

/** A piece `dt` seconds on. */
export function stepPiece(piece: Piece, dt: number): Piece {
  if (piece.wait > 0) return { ...piece, wait: piece.wait - dt };
  const speedX = piece.speedX - piece.speedX * Math.min(1, DRAG_X * dt);
  const speedY = piece.speedY + (piece.falling - piece.speedY) * Math.min(1, DRAG_Y * dt);
  return { ...piece, speedX, speedY, x: piece.x + speedX * dt, y: piece.y + speedY * dt };
}

/** What to draw of a piece `time` seconds in: on whole art pixels, as much of it as faces the screen, and which side. */
export function pieceAt(piece: Piece, time: number) {
  const tumble = Math.cos(piece.phase + time * piece.tumbleSpeed);
  const snap = (n: number) => Math.round(n / PIXEL) * PIXEL;
  return {
    x: snap(piece.x + Math.sin(piece.phase + time * piece.swaySpeed) * piece.sway),
    y: snap(piece.y),
    width: piece.width,
    height: piece.snow ? piece.height : Math.max(PIXEL, snap(piece.height * Math.abs(tumble))),
    color: piece.snow || tumble >= 0 ? piece.front : piece.back,
  };
}

/** How see-through a shower is `time` seconds in: whole, then fading out at its end. */
export const showerOpacity = (time: number) => Math.max(0, Math.min(1, (SHOWER_SECONDS - time) / FADE_SECONDS));

/** Whether every piece has fallen off the bottom of the screen: a pop isn't timed or faded, it is over when it has all landed. */
export const hasLanded = (pieces: Piece[], screenHeight: number) => pieces.every((piece) => piece.y > screenHeight);
