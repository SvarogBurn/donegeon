import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { edgeScroller } from "../../lib/edgeScroll";
import {
  arrange,
  collapsedOn,
  deviceOf,
  MAX_COLUMNS,
  moveTile,
  togglePin,
  withArrangement,
  withCollapsed,
  withHidden,
  type DashboardLayout,
  type Zone,
} from "../../lib/tileLayout";
import { TileControlsContext } from "./TileFrame";
import { noteDropEnded } from "./useTabDrag";

export interface Tile {
  key: string;
  /** For the handle's and pin's labels: "Today", "list Chores". */
  name: string;
  node: ReactNode;
  /** Whether its frame gets a minimize button. */
  canHide?: boolean;
  /**
   * Set on a tile that can be copied into a folder: what it is called as a folder's view ("list:<id>",
   * "stat:<name>"). Such a tile can be dropped on a tab of the task bar.
   */
  view?: string;
  /** A small box: half its column's width, so two of them in a row sit side by side where the column has room for two frames. */
  half?: boolean;
  /** A box with a colour of its own (a list's), so the frame offers no pick of the user's box colours. */
  ownColor?: boolean;
  /** The key its picked colour is kept under, where that isn't its view: the one it had before it could be copied ("done"), the user page's ("character"). */
  colorKey?: string;
}

interface Props {
  /** The tiles that exist right now, in their default order. */
  tiles: Tile[];
  /** Keys of `tiles` and of the minimized ones among them, in their default order, so those keep a place too. */
  order?: string[];
  layout: DashboardLayout;
  /** How many columns fit the page (useColumnsFit, on an element as wide as the grid): one is a phone. */
  fits: number;
  onChange: (layout: DashboardLayout) => void;
  /**
   * A tile with a `view` was dropped on a tab of the task bar (an element with data-tab-drop):
   * `tab` is that attribute's value. Other tiles can't be dropped there.
   */
  onDropOnTab?: (view: string, tab: string) => void;
  /** Where nothing was arranged, spread the tiles over the columns that fit (the Tasks page and folders: see arrange). */
  spreads?: boolean;
}

/** A column is never narrower than this; fewer fit on a narrower screen. */
const MIN_COLUMN_PX = 352;
const GAP_PX = 16;
/** ...and never wider than this, so one or two columns on a big screen stay readable. */
const MAX_COLUMN_REM = 48;

interface DropAt {
  zone: Zone;
  /** The tile it lands next to; null = at the end of the zone. */
  key: string | null;
  after: boolean;
}

const DROP_STYLES = {
  above: "shadow-[0_-4px_0_var(--color-emerald-600)]",
  below: "shadow-[0_4px_0_var(--color-emerald-600)]",
  left: "shadow-[-4px_0_0_var(--color-emerald-600)]",
  right: "shadow-[4px_0_0_var(--color-emerald-600)]",
};

function zoneOf(el: Element): Zone | null {
  const zone = el.closest<HTMLElement>("[data-zone]")?.dataset.zone;
  if (zone === undefined) return null;
  return zone === "pinned" || zone === "new" ? zone : Number(zone);
}

/** Where the pointer would drop the dragged tile. Pinned tiles sit side by side, so there left/right decides. */
function dropAt(x: number, y: number, draggedKey: string): DropAt | null {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  const zone = zoneOf(el);
  if (zone === null) return null;
  const tile = el.closest<HTMLElement>("[data-tile]");
  if (tile?.dataset.tile === draggedKey) return null;
  if (!tile) {
    // Between tiles (the gaps, the column's padding): before the first tile past the pointer, the end only below the last.
    const zoneEl = el.closest("[data-zone]")!;
    const tiles = [...zoneEl.querySelectorAll<HTMLElement>("[data-tile]")].filter((t) => t.closest("[data-zone]") === zoneEl && t.dataset.tile !== draggedKey);
    const next = tiles.find((t) => {
      const rect = t.getBoundingClientRect();
      return zone === "pinned" ? rect.left + rect.width / 2 > x : rect.top + rect.height / 2 > y;
    });
    return next ? { zone, key: next.dataset.tile!, after: false } : { zone, key: null, after: true };
  }
  const rect = tile.getBoundingClientRect();
  const after = zone === "pinned" ? x > rect.left + rect.width / 2 : y > rect.top + rect.height / 2;
  return { zone, key: tile.dataset.tile!, after };
}

/**
 * The dashboard as a responsive grid of tiles. Each tile's frame has a tab
 * button to drag it above or below another, into another column, or into a new
 * column at the right; and a pin that keeps it in a band across the top. As many columns as
 * fit the screen are offered, down to one on a phone.
 */
/** The tab of the task bar under the pointer, if it takes dropped lists. */
function tabAt(x: number, y: number) {
  return document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-tab-drop]") ?? null;
}

/**
 * How many columns of tiles fit the element `ref` is put on, kept up to date as it is resized. One is a phone: it
 * has its own arrangement, pins and minimized boxes (see tileLayout). The page measures, not the grid, since the
 * page leaves out the boxes minimized on this screen. A callback ref, as the page may mount it after a "Loading…".
 */
export function useColumnsFit() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [fits, setFits] = useState(1);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () =>
      setFits(Math.max(1, Math.min(MAX_COLUMNS, Math.floor((el.clientWidth + GAP_PX) / (MIN_COLUMN_PX + GAP_PX)))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  const ref = useCallback((node: HTMLElement | null) => setEl(node), []);
  return { ref, fits };
}

export function TileGrid({ tiles, order, layout, fits, onChange, onDropOnTab, spreads = false }: Props) {
  const device = deviceOf(fits);

  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [drop, setDrop] = useState<DropAt | null>(null);

  const byKey = new Map(tiles.map((tile) => [tile.key, tile]));
  const arrangement = arrange(layout, fits, tiles.map((tile) => tile.key), order, spreads);
  const shown = (keys: string[]) => keys.flatMap((key) => byKey.get(key) ?? []);
  const pinned = shown(arrangement.pinned);
  // Columns keep their index in the full arrangement, which also holds tiles that aren't shown right now.
  const columns = arrangement.columns.map((keys, index) => ({ index, tiles: shown(keys) })).filter((c) => c.tiles.length > 0);
  const save = (next: typeof arrangement) => onChange(withArrangement(layout, fits, next));

  // Read by drag listeners that outlive the render they were created in.
  const latest = useRef({ arrangement, save, onDropOnTab });
  latest.current = { arrangement, save, onDropOnTab };

  function startDrag(e: ReactPointerEvent<HTMLElement>, key: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    let target: DropAt | null = null;
    // Some tiles can also be dropped on a tab of the task bar: to show in a folder, in a new folder, or (on Tasks) no longer in this one.
    const view = byKey.get(key)?.view;
    const takesTabs = view !== undefined && Boolean(onDropOnTab);
    let tab: HTMLElement | null = null;
    const hoverTab = (next: HTMLElement | null) => {
      if (next === tab) return;
      tab?.removeAttribute("data-drop-hover");
      next?.setAttribute("data-drop-hover", "");
      tab = next;
    };
    // Brings out the bar's "New folder" tab for the length of the drag (index.css).
    if (takesTabs) document.documentElement.dataset.draggingList = "";
    const scroller = edgeScroller();
    handle.setPointerCapture(e.pointerId);
    setDraggingKey(key);

    const onMove = (ev: PointerEvent) => {
      hoverTab(takesTabs ? tabAt(ev.clientX, ev.clientY) : null);
      // The task bar lies along the bottom edge: over a tab, the page must not scroll away underneath.
      scroller.update(tab ? window.innerHeight / 2 : ev.clientY);
      const next = tab ? null : dropAt(ev.clientX, ev.clientY, key);
      if (JSON.stringify(next) === JSON.stringify(target)) return;
      target = next;
      setDrop(next);
    };
    const finish = (dropped: boolean) => {
      delete document.documentElement.dataset.draggingList;
      noteDropEnded();
      scroller.stop();
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onCancel);
      setDraggingKey(null);
      setDrop(null);
      const droppedOn = tab?.dataset.tabDrop;
      hoverTab(null);
      if (dropped && droppedOn !== undefined && view !== undefined) return latest.current.onDropOnTab?.(view, droppedOn);
      if (!dropped || !target) return;
      const { arrangement, save } = latest.current;
      let beforeKey = target.key;
      if (target.key && target.after) {
        const zoneKeys = (target.zone === "pinned" ? arrangement.pinned : (arrangement.columns[target.zone as number] ?? [])).filter(
          (other) => other !== key,
        );
        beforeKey = zoneKeys[zoneKeys.indexOf(target.key) + 1] ?? null;
      }
      save(moveTile(arrangement, key, target.zone, beforeKey));
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onCancel);
  }

  function renderTile(tile: Tile, isPinned: boolean) {
    const mark =
      drop?.key === tile.key ? DROP_STYLES[isPinned ? (drop.after ? "right" : "left") : drop.after ? "below" : "above"] : "";
    return (
      <div
        key={tile.key}
        data-tile={tile.key}
        data-pinned={isPinned || undefined}
        className={`min-w-0 ${tile.half && !isPinned ? "" : "col-span-full"} ${draggingKey === tile.key ? "opacity-40" : ""} ${mark}`}
      >
        {/* The tile's own TileFrame draws the pin and tab buttons on its border. */}
        <TileControlsContext.Provider
          value={{
            name: tile.name,
            isPinned,
            onTogglePin: () => save(togglePin(arrangement, tile.key)),
            onDragStart: (e) => startDrag(e, tile.key),
            onHide: tile.canHide ? () => onChange(withHidden(layout, tile.key, true, device)) : undefined,
            isCollapsed: collapsedOn(layout, device).includes(tile.key),
            onToggleCollapse: () => onChange(withCollapsed(layout, tile.key, !collapsedOn(layout, device).includes(tile.key), device)),
            // By its view where it has one, so the box and its copies in folders share a colour.
            colorKey: tile.ownColor ? undefined : (tile.colorKey ?? tile.view ?? tile.key),
          }}
        >
          {tile.node}
        </TileControlsContext.Provider>
      </div>
    );
  }

  const offersNewColumn = draggingKey !== null && columns.length < fits;
  const columnCount = columns.length;
  const maxWidth = `calc(${Math.max(columnCount, 1) * MAX_COLUMN_REM}rem + ${(Math.max(columnCount, 1) - 1) * GAP_PX}px)`;

  return (
    <div data-tile-grid data-fits={fits} className="relative">
      {pinned.length > 0 && (
        <div
          data-zone="pinned"
          aria-label="Pinned"
          className="mx-auto mb-4 grid items-start gap-4 border-b border-stone-300 pb-4 dark:border-stone-700"
          style={{ maxWidth, gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${MIN_COLUMN_PX - 32}px), 1fr))` }}
        >
          {pinned.map((tile) => renderTile(tile, true))}
        </div>
      )}
      <div
        className="mx-auto grid items-start gap-4"
        style={{ maxWidth, gridTemplateColumns: `repeat(${Math.max(columnCount, 1)}, minmax(0, 1fr))` }}
      >
        {columns.map((column) => (
          <div
            key={column.index}
            data-zone={column.index}
            // Tracks for the half-width tiles: as many as fit at a frame's smallest width (two, or one where the
            // column is too narrow for two frames). Every other tile spans them all.
            style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, calc(96 * var(--u))), 1fr))" }}
            className={`grid min-w-0 items-start gap-4 rounded-lg pb-8 ${drop?.zone === column.index && drop.key === null ? "ring-2 ring-emerald-600" : ""}`}
          >
            {column.tiles.map((tile) => renderTile(tile, false))}
          </div>
        ))}
      </div>
      {/* Laid over the right edge rather than added to the grid, so nothing shifts when a drag starts. */}
      {offersNewColumn && (
        <div
          data-zone="new"
          className={`absolute inset-y-0 right-0 z-10 flex w-28 items-start justify-center rounded-lg border-2 border-dashed p-3 pt-10 text-center text-sm ${drop?.zone === "new" ? "border-emerald-600 bg-emerald-100/90 text-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-200" : "border-stone-400 bg-stone-100/80 text-stone-600 dark:border-stone-600 dark:bg-stone-900/80 dark:text-stone-300"}`}
        >
          Drop here for a new column
        </div>
      )}
    </div>
  );
}
