import { useMusicOn, useNowPlaying } from "../../hooks/useMusic";
import { setMusicOn } from "../../lib/music";

/** A pixel eighth note, 6x9, in the text's colour; with a little × beside it while the music is off. */
function NoteGlyph({ on, pixel }: { on: boolean; pixel: number }) {
  return (
    <svg viewBox="0 0 8 9" width={8 * pixel} height={9 * pixel} shapeRendering="crispEdges" fill="currentColor" aria-hidden>
      <rect x={3} y={0} width={1} height={7} />
      <rect x={4} y={1} width={1} height={1} />
      <rect x={5} y={2} width={1} height={2} />
      <rect x={1} y={5} width={2} height={1} />
      <rect x={0} y={6} width={3} height={2} />
      <rect x={1} y={8} width={1} height={1} />
      {!on && [[5, 6], [7, 6], [6, 7], [5, 8], [7, 8]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width={1} height={1} />)}
    </svg>
  );
}

/**
 * The ♪ switch for the background music, beside the bell (and on the Secret Santa pages). `labelled`: bigger, with the
 * word "Music" beside it, for a page where it stands alone.
 */
export function MusicToggle({ className = "", labelled = false }: { className?: string; labelled?: boolean }) {
  const on = useMusicOn();
  const playing = useNowPlaying();
  const what = playing ? `: ${playing.title}${playing.artist ? `, by ${playing.artist}` : ""}` : "";
  return (
    <button
      type="button"
      className={`flex flex-none cursor-pointer items-center justify-center gap-2 ${on ? "" : "opacity-60"} ${className}`}
      aria-pressed={on}
      aria-label="Music"
      title={on ? `Music on${what}. Click to switch it off.` : "Music off. Click for some background music."}
      onClick={() => setMusicOn(!on)}
      data-music-toggle
    >
      <NoteGlyph on={on} pixel={labelled ? 3 : 2} />
      {labelled && <span className="text-xs">{on ? "Music on" : "Music off"}</span>}
    </button>
  );
}
