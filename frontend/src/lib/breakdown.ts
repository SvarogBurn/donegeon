import { plainTitle } from "./markup";
import { stripPhotos } from "./noteText";

/** The task the breakdown panel is suggesting steps for: what is sent about it, and where the steps go. */
export interface BreakdownTarget {
  taskId: string;
  title: string;
  notes?: string;
  /** The title of the task it is under, if any. */
  parent?: string;
  /** The titles of the subtasks it has already: no step repeats one. */
  existing: string[];
}

let current: BreakdownTarget | null = null;
const listeners = new Set<() => void>();

function set(next: BreakdownTarget | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

/**
 * Opens the panel for a task (!breakdown typed into it, or the ⋯ menu's "Break it down"). Titles go as words, their markup
 * left out; the note's photos as their captions.
 */
export const openBreakdown = ({ title, parent, existing, notes, ...rest }: BreakdownTarget) =>
  set({ ...rest, title: plainTitle(title), notes: notes && stripPhotos(notes), parent: parent && plainTitle(parent), existing: existing.map(plainTitle) });
export const closeBreakdown = () => current && set(null);
export const getBreakdown = () => current;
export function onBreakdown(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
