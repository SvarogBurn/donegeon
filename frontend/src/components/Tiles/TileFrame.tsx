import { createContext, useContext, type HTMLAttributes, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useBoxColor, useBoxColorEdit, useBoxTheme, useSetBoxColor } from "../../hooks/useAuth";
import { frameStyle, TONE_COLORS } from "../../lib/frameTones";
import { ColorSwatch } from "../ColorChoices";

/** What the grid lets a tile's frame do: be dragged by its tab button, and be pinned. */
export interface TileControls {
  /** For the buttons' labels: "Today", 'list "Chores"'. */
  name: string;
  isPinned: boolean;
  /** Absent where there is no band to pin to (the Calendar page). */
  onTogglePin?: () => void;
  /** Absent where the boxes keep their place: no tab button. */
  onDragStart?: (e: ReactPointerEvent<HTMLElement>) => void;
  /** What the tab button says it does, where that is not moving among the tiles of a grid. */
  dragTitle?: string;
  /** Minimizes the tile away (it can be brought back from the "Hidden" row under the grid); absent on tiles that can't be hidden. */
  onHide?: () => void;
  /** What the minimize button says it does, where that is not hiding to the "Hidden" row (the Secret Santa page's box folds). */
  hideTitle?: string;
  /** Folded to its band: only the band shows. */
  isCollapsed?: boolean;
  /** Folds the tile to its band, or opens it again: a click on the band that isn't on a button or field. Absent where it can't fold. */
  onToggleCollapse?: () => void;
  /**
   * The box's key among the user's picked box colours (useBoxColors): its frame takes the colour picked for it, and gets
   * a button to pick one (while the setting "Box colours" is on). Absent on a box with a colour of its own (a list's).
   */
  colorKey?: string;
}

export const TileControlsContext = createContext<TileControls | null>(null);

interface Props extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** Shown on the darker band of the border, at the left: plain text, or the list's editable name. */
  title: ReactNode;
  /** Extra buttons on the band, right of pin and tab (a list's delete button, at the far right). */
  actions?: ReactNode;
  /** The band's colour: what kind of box this is. Default is the border's own blue. */
  tone?: TileTone;
  /** A colour of the box's own instead of its tone's ("#rrggbb"): a stats box's. */
  color?: string;
}

/** blue: lists, Today, the deadline boxes. reward: reward lists. setup: goals, tags, new list. record: done. */
export type TileTone = "blue" | "reward" | "setup" | "record";

/** The colour the user picked for the box this is in (TileControls' colorKey), if any. */
export const usePickedColor = () => useBoxColor(useContext(TileControlsContext)?.colorKey);

/** The band's button for the box's colour: its own (`own`) until one is picked. */
function BoxColorButton({ colorKey, name, own, picked }: { colorKey: string; name: string; own: string; picked?: string }) {
  const setColor = useSetBoxColor();
  return (
    <ColorSwatch
      label={`Colour of ${name}`}
      title="Pick this box's colour"
      className="tile-button tile-button-color"
      align="right"
      current={picked ?? own}
      // The box's own colour is "no colour picked", so it follows its own again.
      onPick={(hex) => setColor(colorKey, hex === own ? null : hex)}
      reset={picked ? { label: "Back to its own colour", onReset: () => setColor(colorKey, null) } : undefined}
    />
  );
}

/**
 * The pixel-art border around a dashboard box. The title sits on the border's
 * darker band; on the same line at the right are the colour button, the pin button and the tab
 * button, which drags the tile, then the minimize button, then the tile's own
 * buttons (a list's delete). A click anywhere else on the band folds the box to
 * the band, and another opens it again. Sizes all follow --u (see index.css). Outside
 * the grid there is nothing to pin or drag, and the buttons are left out.
 */
export function TileFrame({ title, actions, tone = "blue", color, className = "", style, children, ...rest }: Props) {
  const controls = useContext(TileControlsContext);
  const picked = usePickedColor();
  // The colour button only while the setting "Box colours" is on; off, the picked colours stay.
  const canPick = useBoxColorEdit();
  // The boxes' background picked in the settings, when it forces a theme on their insides (Black, White).
  const theme = useBoxTheme();
  // A picked colour recolours the band, as a list's does; without one the box keeps its own colour, or its tone's.
  const shown = picked ?? color;
  const collapsed = Boolean(controls?.onToggleCollapse && controls.isCollapsed);
  // The band's buttons, tabs and fields (a list's name) do their own thing.
  const toggleCollapse = (e: ReactMouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea, label, [contenteditable]")) return;
    controls?.onToggleCollapse?.();
  };

  return (
    <section {...rest} data-tone={tone} style={shown ? { ...style, ...frameStyle(shown) } : style} className={`tile-frame tile-tone-${tone} ${collapsed ? "tile-collapsed" : ""} ${className}`} data-collapsed={collapsed || undefined} data-theme={theme}>
      <div
        className="tile-band"
        data-collapsible={controls?.onToggleCollapse ? "" : undefined}
        onClick={controls?.onToggleCollapse ? toggleCollapse : undefined}
      >
        <h2 className="tile-title">{title}</h2>
        {controls && (
          <>
            {controls.colorKey && canPick && (
              <BoxColorButton colorKey={controls.colorKey} name={controls.name} own={color ?? TONE_COLORS[tone]} picked={picked} />
            )}
            {controls.onTogglePin && (
              <button
                type="button"
                className="tile-button tile-button-pin"
                aria-pressed={controls.isPinned}
                aria-label={`${controls.isPinned ? "Unpin" : "Pin"} ${controls.name}`}
                title={controls.isPinned ? "Unpin: back into the columns" : "Pin to the top of the page"}
                onClick={controls.onTogglePin}
              />
            )}
            {controls.onDragStart && (
              <button
                type="button"
                className="tile-button tile-button-tab"
                onPointerDown={controls.onDragStart}
                aria-label={`Drag to move ${controls.name}`}
                title={controls.dragTitle ?? "Drag to move: above or below another tile, or into another column"}
              />
            )}
            {controls.onHide && (
              <button
                type="button"
                className="tile-button tile-button-min"
                aria-label={controls.hideTitle ?? `Hide ${controls.name}`}
                title={controls.hideTitle ?? "Hide this box; bring it back from the Hidden row at the bottom of the page"}
                onClick={controls.onHide}
              />
            )}
          </>
        )}
        {actions}
      </div>
      <div className="tile-body space-y-3">{children}</div>
    </section>
  );
}
