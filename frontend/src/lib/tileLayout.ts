import { calView, TODAY_VIEW } from "./folders";

/**
 * How the dashboard's tiles are arranged. Tiles are named by key ("today",
 * "goals", "list:<id>", ...). Pinned tiles sit in a band at the top; the rest
 * are stacked in columns. Hidden tiles (minimized by the user) are not shown
 * but keep their place, on every screen size, for when they are brought back.
 *
 * Two arrangements are kept: "wide" for any screen that fits two or more
 * columns, and "phone" for a single column. A wide screen that fits fewer
 * columns than "wide" has stacks the extra ones under the first, so the same
 * arrangement is recognisable at every window size. (Earlier versions kept a
 * separate arrangement per column count, which made the tiles jump to a
 * different arrangement whenever the window width crossed a threshold.)
 * The pinned, minimized and folded tiles are kept per screen too (see `phone`).
 */
export interface DashboardLayout {
  pinned: string[];
  hidden?: string[];
  /** Tiles folded to their band (a click on it): only the band shows, in the tile's place. */
  collapsed?: string[];
  /** The Tasks page's only: boxes of other pages (the calendar's, "cal:<name>") that it shows too. */
  extras?: string[];
  byColumns: Record<string, string[][]>;
  /**
   * The phone's own pinned, minimized and folded tiles, so a box can be minimized on the phone and still be shown on
   * a wide screen. The fields above are the wide screen's; one left out here follows the wide one (as in every
   * layout saved before the two were kept apart).
   */
  phone?: DeviceTiles;
}

export interface DeviceTiles {
  pinned?: string[];
  hidden?: string[];
  collapsed?: string[];
}

/** A screen that fits one column is a phone; any wider one shares the "wide" arrangement. */
export type Device = "phone" | "wide";
export const deviceOf = (n: number): Device => (n === 1 ? "phone" : "wide");

type DeviceField = keyof DeviceTiles;

function onDevice(layout: DashboardLayout, field: DeviceField, device: Device): string[] {
  return (device === "phone" ? layout.phone?.[field] : undefined) ?? layout[field] ?? [];
}
/** The tiles pinned to the top band on this device. */
export const pinnedOn = (layout: DashboardLayout, device: Device) => onDevice(layout, "pinned", device);
/** The tiles minimized on this device. */
export const hiddenOn = (layout: DashboardLayout, device: Device) => onDevice(layout, "hidden", device);
/** The tiles folded to their band on this device. */
export const collapsedOn = (layout: DashboardLayout, device: Device) => onDevice(layout, "collapsed", device);

/**
 * The layout with `field` changed on `device`; with no device, on both (a box brought back to show a task, a box
 * newly dropped on the page). A change on the wide screen first gives the phone its own copy of what it followed, so
 * the phone stays as it was.
 */
function setOn(layout: DashboardLayout, field: DeviceField, device: Device | undefined, next: (old: string[]) => string[]): DashboardLayout {
  const own = layout.phone?.[field];
  if (device === "phone") return { ...layout, phone: { ...layout.phone, [field]: next(own ?? layout[field] ?? []) } };
  const phone = device === "wide" ? (own ?? layout[field] ?? []) : own && next(own);
  return { ...layout, [field]: next(layout[field] ?? []), ...(phone && { phone: { ...layout.phone, [field]: phone } }) };
}

export const EMPTY_LAYOUT: DashboardLayout = { pinned: [], byColumns: {} };
export const MAX_COLUMNS = 4;
/** The "New list" field's tile: new lists appear just above it. */
export const NEW_LIST_TILE = "newList";
/** The Tasks page of an account that never arranged it: the Calendar shown too, and Done, Tags, New list and Goals minimized. */
export const START_LAYOUT: DashboardLayout = { pinned: [], hidden: ["done", "tags", NEW_LIST_TILE, "goals"], extras: [calView("month")], byColumns: {} };
/** The Stats page of an account that never arranged it: the filter, Deadlines and Time to finish minimized. */
export const STATS_START_LAYOUT: DashboardLayout = { pinned: [], hidden: ["filter", "deadlines", "time"], byColumns: {} };

export interface Arrangement {
  pinned: string[];
  columns: string[][];
}

/** Where a dragged tile is dropped: the pinned band, a column, or a new column at the right. */
export type Zone = "pinned" | "new" | number;

/** At most `n` columns: the ones that don't fit are stacked under the first ones in turn. */
function fold(columns: string[][], n: number): string[][] {
  const folded = columns.slice(0, n).map((column) => [...column]);
  columns.slice(n).forEach((column, i) => folded[i % n].push(...column));
  return folded;
}

/**
 * A layout as stored by an earlier version (one arrangement per column count,
 * "2" / "3" / "4") brought to today's shape: the one with the most columns in
 * use becomes "wide", and "1" becomes "phone".
 */
export function normalizeLayout(layout: DashboardLayout | null | undefined): DashboardLayout {
  if (!layout) return EMPTY_LAYOUT;
  const { phone, wide, ...legacy } = layout.byColumns;
  const used = (columns: string[][]) => columns.filter((column) => column.length > 0).length;
  const legacyWide: string[][] | undefined = ["4", "3", "2"]
    .flatMap((n) => (legacy[n] ? [legacy[n]] : []))
    .sort((a, b) => used(b) - used(a))[0];
  const byColumns: Record<string, string[][]> = {};
  if (wide ?? legacyWide) byColumns.wide = (wide ?? legacyWide)!;
  if (phone ?? legacy["1"]) byColumns.phone = (phone ?? legacy["1"])!;
  return {
    pinned: layout.pinned,
    hidden: layout.hidden ?? [],
    collapsed: layout.collapsed ?? [],
    extras: layout.extras ?? [],
    byColumns,
    ...(layout.phone && { phone: layout.phone }),
  };
}

/** Today, on the Tasks page or as a copy in a folder: what a phone shows first, where nothing was arranged on one. */
const TODAY_KEYS = ["today", TODAY_VIEW];

/**
 * About how tall a tile stands, to spread tiles over columns where nothing was arranged: a list, Today, a table or a
 * calendar are tall, a note or a box of labels short. A minimized one counts as shown, so hiding a box or bringing it
 * back moves no other.
 */
function tileWeight(key: string): number {
  if (key.startsWith("list:") || TODAY_KEYS.includes(key) || key.startsWith("cal:") || key === "deadlines" || key === "box:deadlines") return 3;
  if (key === "pressure" || key === "done" || key.startsWith("stat:")) return 2;
  return 1;
}

/** The tiles in their default order over `n` columns, each to the one standing shortest so far (the first, on a tie). */
function spread(keys: string[], n: number): string[][] {
  const columns = Array.from({ length: n }, () => [] as string[]);
  const heights = columns.map(() => 0);
  for (const key of keys) {
    const at = heights.indexOf(Math.min(...heights));
    columns[at].push(key);
    heights[at] += tileWeight(key);
  }
  return columns.filter((column, i) => i === 0 || column.length > 0);
}

/** The saved arrangement for a screen that fits `n` columns, if there is one to go by. */
function savedFor(layout: DashboardLayout, n: number): string[][] | null {
  const { phone, wide } = layout.byColumns;
  if (n === 1) return phone ? fold(phone, 1) : wide ? fold(wide, 1) : null;
  return wide ? fold(wide, n) : phone ? phone.map((column) => [...column]) : null;
}

/**
 * Every tile's place on a screen that fits `n` columns. `keys` are the tiles
 * that exist right now, in their default order; one the layout doesn't know
 * yet is added: a new list just above the "New list" field, a new note at the
 * top of the first column (the newest note first), anything else at
 * the end of the first column. Tiles not in `keys` (a list hidden by a filter,
 * the deadline boxes while there is no deadline) keep their place for when
 * they come back — except that a column holding nothing but such tiles is
 * merged into its neighbour: it isn't on screen, yet it would still count as a
 * column, and a tile dragged out to "a new column" would then be one too many
 * and get stacked back under the first.
 *
 * `known` is `keys` plus the tiles that exist but are minimized, in the same
 * default order: they get a place too, so one hidden before anything was
 * arranged comes back where it was rather than at the end.
 *
 * Where nothing was arranged at all, a wide screen spreads the tiles over its
 * columns (with `spreads`: the Tasks page and folders), evenly by about how
 * tall each stands (2026-11-04, playtest 1: they all stood in the first
 * column, the rest of the screen empty), and a phone puts Today first: it is
 * what is looked at every morning.
 */
export function arrange(layout: DashboardLayout, n: number, keys: string[], known: string[] = keys, spreads = false): Arrangement {
  const pinned = [...new Set(pinnedOn(layout, deviceOf(n)))];
  const seen = new Set(pinned);
  const saved = savedFor(layout, n);
  const fresh = known.filter((key) => !seen.has(key));
  const start = saved ?? (n > 1 ? (spreads ? spread(fresh, n) : [fresh]) : [[...fresh.filter((key) => TODAY_KEYS.includes(key)), ...fresh.filter((key) => !TODAY_KEYS.includes(key))]]);
  const columns = start.map((column) => column.filter((key) => !seen.has(key) && Boolean(seen.add(key))));
  if (columns.length === 0) columns.push([]);
  // A phone with only the wide arrangement saved: Today still first, unless it was arranged on a phone.
  if (n === 1 && saved && !layout.byColumns.phone) {
    const today = columns[0].findIndex((key) => TODAY_KEYS.includes(key));
    if (today > 0) columns[0].unshift(...columns[0].splice(today, 1));
  }

  let notesAt = 0;
  for (const key of known) {
    if (seen.has(key)) continue;
    seen.add(key);
    const formColumn = key.startsWith("list:") ? columns.find((column) => column.includes(NEW_LIST_TILE)) : undefined;
    if (formColumn) formColumn.splice(formColumn.indexOf(NEW_LIST_TILE), 0, key);
    else if (key.startsWith("note:")) columns[0].splice(notesAt++, 0, key);
    else columns[0].push(key);
  }

  const shown = new Set(keys);
  const merged: string[][] = [];
  let orphans: string[] = [];
  for (const column of columns) {
    if (column.some((key) => shown.has(key))) {
      merged.push([...orphans, ...column]);
      orphans = [];
    } else if (merged.length > 0) merged[merged.length - 1].push(...column);
    else orphans.push(...column);
  }
  if (merged.length === 0) merged.push(orphans);
  return { pinned, columns: merged };
}

/** `key` taken from where it is and put in `zone`, before `beforeKey` (null = at the end). */
export function moveTile(arrangement: Arrangement, key: string, zone: Zone, beforeKey: string | null): Arrangement {
  const pinned = arrangement.pinned.filter((other) => other !== key);
  const columns = arrangement.columns.map((column) => column.filter((other) => other !== key));
  const target = zone === "pinned" ? pinned : zone === "new" ? (columns[columns.push([]) - 1] ?? pinned) : (columns[zone] ?? pinned);
  const at = beforeKey === null ? -1 : target.indexOf(beforeKey);
  target.splice(at < 0 ? target.length : at, 0, key);
  return { pinned, columns: columns.filter((column) => column.length > 0) };
}

/** Pins a tile to the top band, or puts a pinned one back at the top of the first column. */
export function togglePin(arrangement: Arrangement, key: string): Arrangement {
  return arrangement.pinned.includes(key)
    ? moveTile(arrangement, key, 0, arrangement.columns[0]?.[0] ?? null)
    : moveTile(arrangement, key, "pinned", null);
}

/** The layout with this arrangement saved: as the phone's order and pins on a one-column screen, as the wide ones otherwise. */
export function withArrangement(layout: DashboardLayout, n: number, arrangement: Arrangement): DashboardLayout {
  const device = deviceOf(n);
  const columns = fold(arrangement.columns, Math.min(Math.max(n, 1), MAX_COLUMNS));
  const pinned = setOn(layout, "pinned", device, () => arrangement.pinned);
  return { ...pinned, byColumns: { ...layout.byColumns, [device]: columns } };
}

const toggled = (key: string, on: boolean) => (keys: string[]) => {
  const others = keys.filter((other) => other !== key);
  return on ? [...others, key] : others;
};

/** The layout with `key` hidden (minimized) or shown again: on `device`, or with none on every screen. */
export function withHidden(layout: DashboardLayout, key: string, hidden: boolean, device?: Device): DashboardLayout {
  return setOn(layout, "hidden", device, toggled(key, hidden));
}

/** The layout with `key` folded to its band or opened again: on `device`, or with none on every screen. */
export function withCollapsed(layout: DashboardLayout, key: string, collapsed: boolean, device?: Device): DashboardLayout {
  return setOn(layout, "collapsed", device, toggled(key, collapsed));
}
