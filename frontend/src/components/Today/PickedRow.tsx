import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useNavigate } from "react-router";
import { useDismissed } from "../../hooks/notifications";
import { useGoToTask } from "../../hooks/goToTask";
import { useEditTask, useSetToday, useSetWeek, useTaskTrees } from "../../hooks/tasks";
import { formatDay } from "../../lib/dates";
import { firstLine, plainFirstLine } from "../../lib/markup";
import { isOverdue, passedItem, passedKey } from "../../lib/notifications";
import { findNode } from "../../lib/optimisticToggle";
import { repeatLabel } from "../../lib/repeat";
import { boxTabOf, pathIdsTo } from "../../lib/showOnPage";
import { hasTaskPage } from "../../lib/taskPage";
import type { TodayItem, WeekAuto } from "../../lib/week";
import type { TaskTreeNode } from "../../types";
import { PostponeDeadline } from "../Notifications/PostponeDeadline";
import { ValueChip } from "../Points/ValueChip";
import { isTipTap } from "../TapTips";
import { RichText } from "../RichText";
import { DeadlineBadge } from "../TaskTree/DeadlineBadge";
import { JacksonChip } from "../TaskTree/JacksonChip";
import { zoneOn } from "../TaskTree/dragState";
import { PressCopies } from "../TaskTree/PressCopies";
import { ShortSyntaxEditor } from "../TaskTree/ShortSyntaxEditor";
import { TaskMenu } from "../TaskTree/TaskMenu";
import { DROP_STYLES, TaskTree } from "../TaskTree/TaskNode";
import { TickOrPress } from "../TaskTree/TickOrPress";

/** What a click on the row leaves alone: its buttons, its title field, and the ⋯ menu's popup. */
const ROW_CONTROLS = "button, input, textarea, a, label, [role=dialog]";
import { useDrag, useTree } from "../TaskTree/TreeContext";

interface PickedRowProps {
  node: TaskTreeNode;
  path: string[];
  today: string;
  /** Which tab it is shown in: Today rows keep their order (longest-waiting first), Week rows are dragged into theirs, and to other days. */
  box: "today" | "week";
  /** In Today: a round due since a day gone by (its schedule keeps it due until it is done or skipped). */
  dueSince?: string;
  /**
   * Here by itself (see WeekItem, TodayItem). In Week it has no × or handle: it leaves by being done. In Today its ⋯
   * menu's "Not today" (`onNotToday`) takes it out for the rest of the day.
   */
  auto?: WeekAuto | TodayItem["auto"];
  onNotToday?: () => void;
  missed?: boolean;
  rounds?: number;
  /** One round of a task on a schedule: the day it was planned on. Dragging the row moves only that round. */
  round?: string;
}

/**
 * A task from a list shown in Today or Week: it is only shown here, the task itself staying where it is. In Week it is
 * taken out with ×; in Today it has the ⋯ menu instead, as the tasks written into Today have, with what the × did
 * (Not today, Take out of Today, or what now for an overdue one) and Go to its list (2026-11-09, the user's ask).
 */
export function PickedRow({ node, path, today, box, dueSince, auto, onNotToday, missed = false, rounds = 0, round }: PickedRowProps) {
  const tree = useTree();
  const navigate = useNavigate();
  const setToday = useSetToday();
  const setWeek = useSetWeek();
  const isPersistent = node.isPersistent;
  const pressedToday = node.completions.filter((press) => press.day === today).length;
  const rename = useEditTask();
  const error = setToday.error ?? setWeek.error ?? rename.error;
  const hasChildren = node.children.length > 0;
  const inWeek = box === "week";
  // A round of a schedule still to come: only there to be seen, nothing to press yet.
  const isAhead = auto === "round";
  // A reminder on Monday that a round was missed in an earlier week and dropped. Doing it now counts for this week's round.
  const isReminder = auto === "missed";
  const drop = useDrag((state) => (inWeek ? zoneOn(state.dropTarget, node.id, ["weekItem"]) : null));
  const isDragged = useDrag((state) => state.draggingId === node.id);
  // Subtasks start hidden behind the row's arrow, as in a list.
  const [isOpen, setIsOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [, dismiss] = useDismissed();
  const overdue = !inWeek && isOverdue(node, today);
  const takeOut = () => (auto ? onNotToday?.() : setToday.mutate({ id: node.id, today: false }));

  // In Today the title is renamed in place, as in its list (shortcuts typed into it work there too).
  const [title, setTitle] = useState(node.title);
  useEffect(() => setTitle(node.title), [node.title]);
  // The text last saved: Enter saves and the blur after it would save it again before the first one shows.
  const savedText = useRef<string | null>(null);
  useEffect(() => void (savedText.current = null), [node.title]);
  function saveTitle() {
    const next = title.trim();
    if (!next) setTitle(node.title);
    else if (next !== node.title && next !== savedText.current) {
      savedText.current = next;
      rename.mutate({ node, text: next }, { onApplied: setTitle, onError: () => (savedText.current = null) });
    }
  }
  function onTitleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      saveTitle();
      e.currentTarget.blur();
    } else if (e.key === "Escape") setTitle(node.title);
  }

  const goToTask = useGoToTask();
  // Where "Go to its list" goes: a task with no list is in this box, on the tab it was written into.
  const { data: trees = [] } = useTaskTrees();
  const main = findNode(trees, pathIdsTo(trees, node.id)?.[0] ?? node.id);
  const goesTo = main?.listId ? "Go to its list" : `Show it in ${boxTabOf(main) === "week" ? "Week" : "Today"}`;
  // A click on the row (not on one of its buttons or its title) opens the task's own page if it has one. In Week, one
  // with no page goes to its row in its list wherever that list is shown, or in this box for one with no list (see
  // useGoToTask), marked for a moment; in Today its title is edited here, and Go to its list is in its ⋯ menu (2026-11-09,
  // the user's ask: a click there seemed to do nothing). The arrow shows its subtasks here.
  const hasPage = hasTaskPage(node);
  // A text selection started in the title can end on the row's empty space, which the browser reports as a click there.
  const pressedControl = useRef(false);
  // Its deadline is today: that is what it says, not since when its round is due.
  const dueToday = node.deadlineDate === today && !node.isComplete;
  function onRowClick(e: MouseEvent<HTMLDivElement>) {
    // The ⋯ menu is put on the page itself (a portal), yet its clicks still come up through this row.
    if (!e.currentTarget.contains(e.target as Node) || pressedControl.current || (e.target as Element).closest(ROW_CONTROLS) || isTipTap(e.target)) return;
    if (hasPage) navigate(`/tasks/${node.id}`);
    else if (inWeek) goToTask(node.id);
  }

  const name = plainFirstLine(node.title);
  return (
    <li
      data-today-item={inWeek ? undefined : node.id}
      // What came into Week by itself has no place in the user's order to drop next to.
      data-week-item={inWeek && !auto ? node.id : undefined}
      data-week-auto={auto}
      data-auto-id={auto ? node.id : undefined}
      className={isDragged ? "opacity-40" : isAhead ? "opacity-60" : ""}
    >
      <div
        onPointerDown={(e) => (pressedControl.current = Boolean((e.target as Element).closest(ROW_CONTROLS)))}
        onClick={onRowClick}
        data-opens={hasPage ? node.id : undefined}
        data-key-row={hasPage ? `/tasks/${node.id}` : ""}
        data-week-row={inWeek ? "" : undefined}
        className={`flex ${hasPage || inWeek ? "cursor-pointer" : ""} flex-wrap items-center gap-x-2 gap-y-1 rounded px-1 py-0.5 hover:bg-stone-50 dark:hover:bg-stone-800/50 ${drop ? DROP_STYLES[drop] : ""}`}
      >
        <button
          type="button"
          className="task-arrow"
          onClick={() => setIsOpen(!isOpen)}
          disabled={!hasChildren}
          aria-expanded={isOpen}
          aria-label={isOpen ? "Collapse subtasks" : "Expand subtasks"}
        />
        <TickOrPress
          node={node}
          control={isAhead ? "ahead" : undefined}
          data-tip title={isAhead ? `Repeats ${repeatLabel(node)}` : isReminder ? "Done it now: counts as this week's round" : undefined}
        />
        {missed && (
          <span className="flex-none font-bold text-red-600" data-missed data-tip title="A round of this was missed in an earlier week">
            !
          </span>
        )}
        {/* A day of the week is narrow: the title wraps there rather than being cut short, and the buttons go under it. */}
        {inWeek ? (
          <>
            <span className={`min-w-0 min-w-32 flex-1 break-words ${node.isComplete ? "text-stone-400 line-through" : ""}`}><RichText text={firstLine(node.title)} /></span>
            {path.length > 0 && <span className="min-w-0 shrink-[2] truncate text-stone-500">{path.join(" › ")}</span>}
          </>
        ) : (
          // The title and where it is from share what the row has left, the title wrapping there rather than pushing
          // the buttons onto a line of their own.
          <div className="flex min-w-32 flex-1 items-center gap-x-2">
            <div className="min-w-0" data-today-title>
              <ShortSyntaxEditor
                parentId={node.parentId}
                before={node.title}
                editorId={node.id}
                fitText
                value={title}
                onChange={setTitle}
                onKeyDown={onTitleKeyDown}
                onBlur={saveTitle}
                aria-label="Task title"
                className={node.isComplete ? "text-stone-400 line-through" : ""}
              />
            </div>
            {path.length > 0 && <span className="min-w-0 shrink-[2] truncate text-stone-500">{path.join(" › ")}</span>}
          </div>
        )}
        <span className="ml-auto flex items-center gap-1.5">
          <JacksonChip task={node} />
          {isPersistent && pressedToday > 0 && !isAhead && <span className="text-xs text-stone-500 tabular-nums">×{pressedToday} today</span>}
          {rounds > 1 && (
            <span
              data-rounds={rounds}
              data-tip title="Rounds missed are made up: each press does the oldest"
              className="pixel-chip bg-red-100 px-2 py-0.5 text-xs whitespace-nowrap text-red-800 dark:bg-red-950 dark:text-red-300"
            >
              ×{rounds} to do
            </span>
          )}
          {auto === "deadline" && !dueToday && <DeadlineBadge task={node} />}
          {dueToday && (
            <span data-deadline-today>
              <DeadlineBadge task={node} label="deadline today" />
            </span>
          )}
          {isReminder && (
            <span
              data-tip title="It doesn't have to be made up: it is on its planned days this week as ever"
              className="pixel-chip bg-red-100 px-2 py-0.5 text-xs whitespace-nowrap text-red-800 dark:bg-red-950 dark:text-red-300"
            >
              not done since {formatDay(node.nextDue!)}
            </span>
          )}
          {dueSince && !node.isComplete && !dueToday && (
            <span
              data-due-since={dueSince}
              className="pixel-chip bg-amber-100 px-2 py-0.5 text-xs whitespace-nowrap text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            >
              due since {formatDay(dueSince)}
            </span>
          )}
          <ValueChip node={node} />
          {hasPage && (
            <button type="button" className="btn-quiet glyph" aria-label={`Open the page of "${name}"`} title="Open its page" onClick={() => navigate(`/tasks/${node.id}`)} data-open-page>
              ›
            </button>
          )}
          {/* The reminder of a dropped round has nothing to move. */}
          {inWeek && isReminder ? null : inWeek ? (
            <>
              {/* What came in by itself leaves by being done; only what the user put here is taken out by hand. */}
              {!auto && (
                <button
                  type="button"
                  className="btn-quiet glyph"
                  aria-label={`Take "${name}" out of Week`}
                  title="Take out of Week (the task itself stays where it is)"
                  onClick={() => setWeek.mutate({ id: node.id, week: false })}
                >
                  ×
                </button>
              )}
              <button
                type="button"
                className="btn-quiet cursor-grab touch-none glyph select-none active:cursor-grabbing"
                onPointerDown={(e) => tree.startDrag(e, node, round)}
                aria-label={round ? "Drag this round to another day" : "Drag to reorder the week"}
                title={
                  round
                    ? "Drag this round to another day of the week, or to next week; the rounds after it keep their days"
                    : "Drag to another place or day of the week, to next week, or onto the Today tab to do it today too"
                }
              >
                ⠿
              </button>
            </>
          ) : (
            // A task here because it is due, or its deadline near, comes back tomorrow if it is taken out; one planned
            // for today in Week stays on its day there.
            <>
              <TaskMenu
                node={node}
                depth={path.length}
                onOpenNote={() => tree.showNote(node.id, !node.notes)}
                actions={(close) => (
                  <>
                    <button
                      type="button"
                      className="btn-quiet"
                      aria-label={overdue ? `"${name}" is overdue: what now?` : auto ? `Not "${name}" today` : `Take "${name}" out of Today`}
                      title={overdue ? "It's overdue: what now?" : auto === "week" ? "Not today: it stays on its day in Week (on this device)" : auto ? "Not today: it is back tomorrow, as long as it is still due (on this device)" : "Take out of Today (the task itself stays where it is)"}
                      onClick={() => (close(), overdue ? setIsAsking(true) : takeOut())}
                      data-take-out
                    >
                      {overdue ? "Overdue: what now?" : auto ? "Not today" : "Take out of Today"}
                    </button>
                    <button type="button" className="btn-quiet" onClick={() => (close(), goToTask(node.id))} data-go-to-task>
                      {goesTo}
                    </button>
                  </>
                )}
              />
              {/* Dropped on the Next week bin under the day's tasks, it is put off: out of Today, its days waiting forgotten.
                  What came in by itself can be put off too, and comes back after that. */}
              <button
                type="button"
                className="btn-quiet cursor-grab touch-none glyph select-none active:cursor-grabbing"
                onPointerDown={(e) => tree.startDrag(e, node)}
                aria-label={`Drag "${name}"`}
                title={
                  !auto
                    ? "Drag to the Next week bin to put it off (it leaves Today), or to a list or the Week tab"
                    : "Drag to the Next week bin to put it off (it leaves Today until then)"
                }
              >
                ⠿
              </button>
            </>
          )}
        </span>
      </div>
      {error && <p className="text-xs text-red-600">{error.message}</p>}
      {!isAhead && !isReminder && <PressCopies node={node} />}
      {/* The subtasks as they are in the task's list: ticked, renamed and added to from here. */}
      {hasChildren && isOpen && (
        <div className="ml-3 border-l border-stone-200 pl-3 dark:border-stone-800" data-today-subtasks>
          <TaskTree nodes={node.children} parentId={node.id} listId={null} depth={path.length + 1} />
        </div>
      )}
      {/* Beside the row, not in it: a click in the popup mustn't reach the row's own. */}
      {isAsking && (
        <PostponeDeadline
          item={passedItem(node, path, today)}
          onDismiss={() => {
            dismiss([passedKey(node)]);
            // Marked by hand, its deadline would bring it straight back by itself: out for the day either way.
            onNotToday?.();
            if (!auto) setToday.mutate({ id: node.id, today: false });
          }}
          onClose={() => setIsAsking(false)}
        />
      )}
    </li>
  );
}
