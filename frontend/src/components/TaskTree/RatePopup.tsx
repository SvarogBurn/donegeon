import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useEditPress } from "../../hooks/tasks";
import { plainFirstLine } from "../../lib/markup";
import { closeRating, getRateAsk, onRateAsk } from "../../lib/ratePopup";

const GAP_PX = 6;
const EDGE_PX = 8;
const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/**
 * The 1–10 asked for after a press of a task that asks for one (lib/ratePopup): ten numbers under the ↻ (above it when
 * there is no room below). A number saves it and closes; ×, Escape or a tap outside closes it, the press left unrated
 * (it can be rated later under its row or on the task's page). Mounted once, in AppShell.
 */
export function RatePopup() {
  const ask = useSyncExternalStore(onRateAsk, getRateAsk);
  const { mutate: editPress } = useEditPress();
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!ask || !el) return setPlace(null);
    const { width, height } = el.getBoundingClientRect();
    const room = { width: window.innerWidth, height: window.innerHeight };
    const at = ask.at ?? { left: (room.width - width) / 2, top: room.height * 0.4, bottom: room.height * 0.4 };
    const below = at.bottom + GAP_PX;
    setPlace({
      left: Math.max(EDGE_PX, Math.min(at.left, room.width - width - EDGE_PX)),
      top: below + height + EDGE_PX <= room.height ? below : Math.max(EDGE_PX, at.top - GAP_PX - height),
    });
  }, [ask]);

  useEffect(() => {
    if (!ask) return;
    const outside = (e: PointerEvent) => e.target instanceof Node && !ref.current?.contains(e.target) && closeRating();
    const escape = (e: KeyboardEvent) => e.key === "Escape" && closeRating();
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", escape, true);
    };
  }, [ask]);

  if (!ask) return null;
  const pick = (rating: number | null) => {
    if (rating !== ask.rating) editPress({ id: ask.taskId, completionId: ask.completionId, changes: { rating } });
    closeRating();
  };
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={`Rate "${plainFirstLine(ask.title)}" 1 to 10`}
      data-rate-popup={ask.completionId}
      style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? "visible" : "hidden" }}
      className="fixed z-[70] max-w-[calc(100vw-1rem)] bg-white px-2 py-1.5 text-xs text-stone-800 shadow-[2px_2px_0_rgb(0_0_0/0.35)] dark:bg-stone-900 dark:text-stone-200"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span>Intensity (1 = least)</span>
        <button type="button" className="btn-quiet glyph" aria-label="Close: leave it unrated" onClick={() => closeRating()}>
          ×
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        {RATINGS.map((rating) => (
          <button
            key={rating}
            type="button"
            className={`rate-number ${rating === ask.rating ? "is-picked" : ""}`}
            aria-pressed={rating === ask.rating}
            onClick={() => pick(rating)}
            data-rate={rating}
          >
            {rating}
          </button>
        ))}
        {ask.rating !== null && (
          <button type="button" className="btn-quiet px-1" onClick={() => pick(null)} data-rate="none">
            Clear
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
