/**
 * The 1–10 rating asked for after a press of a task that asks for one (Task.asksRating), or when a press's rating is
 * tapped: which press, and where the click was, so the popup opens right there. One at a time; RatePopup shows it.
 */
export interface RateAsk {
  taskId: string;
  completionId: string;
  title: string;
  /** What it has now, shown pressed; null = not rated. */
  rating: number | null;
  /** The control that was clicked, as the viewport saw it; null = nothing (the popup sits in the middle). */
  at: { left: number; top: number; bottom: number } | null;
}

let current: RateAsk | null = null;
const listeners = new Set<() => void>();

function set(next: RateAsk | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

/** Opens the popup for a press, next to `el` (the ↻ pressed, or the rating tapped). */
export function askRating(ask: Omit<RateAsk, "at">, el?: Element | null) {
  const box = el?.getBoundingClientRect();
  set({ ...ask, at: box ? { left: box.left, top: box.top, bottom: box.bottom } : null });
}

/** Closes it; with a press's id, only if it is that press's (a press taken back takes its popup along). */
export function closeRating(completionId?: string) {
  if (current && (!completionId || current.completionId === completionId)) set(null);
}

export const getRateAsk = () => current;

export function onRateAsk(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
