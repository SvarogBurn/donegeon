import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { useAddSteps, useSuggestBreakdown } from "../hooks/breakdown";
import { closeBreakdown, getBreakdown, onBreakdown, type BreakdownTarget } from "../lib/breakdown";
import { newId } from "../lib/offline/changes";
import { useOnline } from "../lib/offline/online";
import { TileFrame } from "./Tiles/TileFrame";

/** How finely the steps are split at first, of 1 (a few big ones) to 5 (many tiny ones). */
const FIRST_DETAIL = 3;

interface Step {
  key: string;
  title: string;
}
const asSteps = (titles: string[]): Step[] => titles.map((title) => ({ key: newId(), title }));

/** A step's field as tall as its text, so a long step wraps rather than scrolling sideways. */
const fit = (el: HTMLTextAreaElement) => {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
};

/**
 * The steps suggested for a task (!breakdown, or the ⋯ menu's "Break it down"): each can be changed, dragged by its ⠿
 * (or Alt+↑ / Alt+↓ in it) or taken out, more added, or the lot asked for again, finer or coarser. Nothing is saved until "Add these", which
 * adds them as the task's subtasks. A box like the others; Esc or the × on its band closes it.
 */
export function BreakdownPanel() {
  const target = useSyncExternalStore(onBreakdown, getBreakdown);
  if (!target) return null;
  // A new task, a new panel: nothing of the last one stays.
  return createPortal(<Panel key={target.taskId} target={target} />, document.body);
}

function Panel({ target }: { target: BreakdownTarget }) {
  const online = useOnline();
  const suggest = useSuggestBreakdown();
  const addSteps = useAddSteps();
  const [detail, setDetail] = useState(FIRST_DETAIL);
  const [steps, setSteps] = useState<Step[]>([]);
  const focusKey = useRef<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  // "Again" sends the tasks shown (`avoid`), or the AI mostly gives the same ones back reworded.
  const ask = (finer: number, avoid?: string[]) => {
    setDetail(finer);
    suggest.mutate({ title: target.title, notes: target.notes, parent: target.parent, existing: target.existing, detail: finer, avoid }, { onSuccess: (titles) => setSteps(asSteps(titles)) });
  };
  // Asked as the panel opens, and again when the connection comes back if it opened offline.
  const asked = useRef(false);
  useEffect(() => {
    if (!online || asked.current) return;
    asked.current = true;
    ask(FIRST_DETAIL);
    // Once per panel, when it can first be asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const kept = steps.map((step) => step.title.trim()).filter(Boolean);
  const change = (key: string, title: string) => setSteps((all) => all.map((step) => (step.key === key ? { ...step, title } : step)));
  const remove = (key: string) => setSteps((all) => all.filter((step) => step.key !== key));
  const move = (from: number, by: number) =>
    setSteps((all) => {
      const to = from + by;
      if (to < 0 || to >= all.length) return all;
      const next = [...all];
      [next[from], next[to]] = [next[to]!, next[from]!];
      return next;
    });
  // A dragged step goes after every other step whose middle is above the pointer, as it moves.
  const dragTo = (key: string, y: number) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-breakdown-step]") ?? [])];
    const to = rows.filter((row) => row.dataset.breakdownStep !== key && row.getBoundingClientRect().top + row.offsetHeight / 2 < y).length;
    setSteps((all) => {
      const from = all.findIndex((step) => step.key === key);
      if (from < 0 || from === to) return all;
      const next = [...all];
      const [step] = next.splice(from, 1);
      next.splice(to, 0, step!);
      return next;
    });
  };
  const startDrag = (e: ReactPointerEvent, key: string) => {
    e.preventDefault();
    setDragging(key);
    const onMove = (moved: PointerEvent) => dragTo(key, moved.clientY);
    const end = () => {
      setDragging(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const addOne = () => {
    const step = { key: newId(), title: "" };
    focusKey.current = step.key;
    setSteps((all) => [...all, step]);
  };
  const add = () => {
    addSteps(target.taskId, kept);
    closeBreakdown();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && closeBreakdown()}>
      <div className="max-h-full w-[28rem] max-w-full overflow-y-auto" role="dialog" aria-modal="true" aria-label="Break it down" data-breakdown>
        <TileFrame title="Break it down" actions={<button type="button" className="tile-button tile-button-x" aria-label="Close" title="Close (Esc)" onClick={closeBreakdown} />}>
          <p className="text-sm font-bold break-words">{target.title}</p>

          <div className="min-h-16">
            {!online ? (
              <p className="text-xs text-stone-500">Needs a connection: the tasks come once you're back online.</p>
            ) : suggest.isPending ? (
              <p className="py-4 text-center text-xl text-stone-500" data-breakdown-loading>
                Thinking of tasks…
              </p>
            ) : (
              <ol ref={list} className="space-y-1">
                {steps.map((step, i) => (
                  <li key={step.key} className={`flex items-start gap-1 ${dragging === step.key ? "opacity-60" : ""}`} data-breakdown-step={step.key} data-dragged={dragging === step.key || undefined}>
                    <textarea
                      className="input-small !m-0 min-w-0 flex-1 resize-none overflow-hidden bg-stone-100 dark:bg-stone-800 dark:text-stone-100"
                      rows={1}
                      value={step.title}
                      maxLength={300}
                      aria-label={`Task ${i + 1}`}
                      ref={(el) => {
                        if (!el) return;
                        fit(el);
                        // A task just added with "+ Task" (or Enter on the last one), or moved with Alt+↑ / Alt+↓, is typed into at once.
                        if (focusKey.current !== step.key) return;
                        el.focus();
                        focusKey.current = null;
                      }}
                      onChange={(e) => change(step.key, e.target.value.replace(/\n/g, " "))}
                      onKeyDown={(e) => {
                        if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                          e.preventDefault();
                          focusKey.current = step.key;
                          move(i, e.key === "ArrowUp" ? -1 : 1);
                          return;
                        }
                        if (e.key !== "Enter") return;
                        // A step is one line, however long: Enter never breaks it.
                        e.preventDefault();
                        if (i === steps.length - 1) addOne();
                      }}
                    />
                    <button
                      type="button"
                      className="btn-quiet cursor-grab touch-none glyph select-none active:cursor-grabbing"
                      onPointerDown={(e) => startDrag(e, step.key)}
                      aria-label="Drag to move this task"
                      title="Drag to move. Keyboard: Alt+↑ / Alt+↓ in the task"
                    >
                      ⠿
                    </button>
                    <button type="button" className="btn-quiet glyph" aria-label="Take out" onClick={() => remove(step.key)}>
                      ×
                    </button>
                  </li>
                ))}
              </ol>
            )}
            {suggest.error && online && (
              <p role="alert" className="mt-2 text-xs text-red-600">
                {suggest.error.message}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button type="button" className="btn-quiet" onClick={addOne}>
              + Task
            </button>
            <span className="flex-1" />
            <button type="button" className="btn-quiet" disabled={!online || suggest.isPending || detail <= 1} onClick={() => ask(detail - 1)} title="Fewer, bigger tasks">
              Fewer
            </button>
            <button type="button" className="btn-quiet" disabled={!online || suggest.isPending || detail >= 5} onClick={() => ask(detail + 1)} title="More, smaller tasks">
              More
            </button>
            <button type="button" className="btn-quiet" disabled={!online || suggest.isPending} onClick={() => ask(detail, kept)} title="Other tasks">
              Again
            </button>
          </div>

          <div className="flex justify-end">
            <button type="button" className={`nes-btn btn-small ${kept.length ? "breakdown-add" : "is-disabled"}`} disabled={kept.length === 0} onClick={add} data-breakdown-add>
              {kept.length ? `Add ${kept.length === 1 ? "this" : `these ${kept.length}`}` : "Add these"}
            </button>
          </div>
        </TileFrame>
      </div>
    </div>
  );
}
