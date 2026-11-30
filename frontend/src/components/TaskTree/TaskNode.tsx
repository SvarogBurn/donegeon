import { currentRound } from "../../../../shared/repeat";
import { Fragment, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { useNavigate } from "react-router";
import { useGoals, useTags } from "../../hooks/labels";
import { useAddTask, useEditTask, useUpdateTask } from "../../hooks/tasks";
import { useRestDays } from "../../hooks/useAuth";
import { localDate } from "../../lib/clock";
import { formatDay } from "../../lib/dates";
import { soonestFirst } from "../../lib/deadlines";
import { plainFirstLine } from "../../lib/markup";
import { partsOf } from "../../lib/dividers";
import { isFiltering } from "../../lib/labels";
import { isDue, isWaiting, repeatLabel, roundsDue } from "../../lib/repeat";
import type { TaskTreeNode } from "../../types";
import { ValueChip } from "../Points/ValueChip";
import { isTipTap } from "../TapTips";
import { DeadlineBadge } from "./DeadlineBadge";
import { JacksonChip } from "./JacksonChip";
import { PressCopies } from "./PressCopies";
import { ShortSyntaxEditor } from "./ShortSyntaxEditor";
import { TaskMenu } from "./TaskMenu";
import { focusNeighbor, TitleEditor } from "./TitleEditor";
import { TickOrPress } from "./TickOrPress";
import { useDrag, useDraftScope, useTree } from "./TreeContext";
import { zoneOn } from "./dragState";
import { livesInWeek, weekColumn } from "../../lib/week";

/** The task's goals (filled pills) and tags (#outlined), by name. */
function LabelChips({ node }: { node: TaskTreeNode }) {
  const { data: goals = [] } = useGoals();
  const { data: tags = [] } = useTags();
  if (node.goalIds.length + node.tagIds.length === 0) return null;

  return (
    <>
      {goals
        .filter((goal) => node.goalIds.includes(goal.id))
        .map((goal) => (
          <span
            key={goal.id}
            className="pixel-chip max-w-32 truncate bg-stone-200 px-2 py-0.5 text-xs text-stone-700 dark:bg-stone-700 dark:text-stone-200"
            data-tip
            title={`Goal: ${goal.name}`}
          >
            {goal.name}
          </span>
        ))}
      {tags
        .filter((tag) => node.tagIds.includes(tag.id))
        .map((tag) => (
          <span
            key={tag.id}
            className="pixel-chip max-w-32 truncate bg-white px-2 py-0.5 text-xs text-stone-600 dark:bg-stone-900 dark:text-stone-300"
            data-tip
            title={`Tag: ${tag.name}`}
          >
            #{tag.name}
          </span>
        ))}
    </>
  );
}

export const DROP_STYLES = {
  before: "shadow-[inset_0_2px_0_var(--color-emerald-600)]",
  after: "shadow-[inset_0_-2px_0_var(--color-emerald-600)]",
  inside: "bg-emerald-100 dark:bg-emerald-950",
};

/** Parts of a row that do their own thing; a click anywhere else opens the task's page (if it has one). */
const ROW_CONTROLS = "button, input, textarea, a, label, [role=dialog]";

/**
 * The Delete key in a row's title. With the caret at the end there is no text left to delete, so the key deletes the
 * row (and its subtasks); Ctrl+Z undoes it. Mid-title it still edits text.
 */
function deleteByKey(e: KeyboardEvent<HTMLTextAreaElement>, title: string, remove: () => void) {
  const el = e.currentTarget;
  if (el.selectionStart !== el.value.length || el.selectionEnd !== el.value.length) return;
  // Not while the title is being edited, nor from a held-down key: shortening a title with
  // Delete ends with the caret at the end, and the next press must not take the task with it.
  if (e.repeat || el.value !== title) return;
  e.preventDefault();
  // Focus stays in the same box (list, Today or task page) rather than jumping to the one above.
  const box = el.closest("section");
  if (!focusNeighbor(el, -1, box)) focusNeighbor(el, 1, box);
  remove();
}

const isPlainDelete = (e: KeyboardEvent) => e.key === "Delete" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;

/**
 * A title and a line between the main tasks of a list: the rows under it, up to the next one, read as one part. It
 * has no tick, menu or subtasks, and shortcuts typed into its title stay text. It is moved and deleted like a task.
 */
function DividerRow({ node }: { node: TaskTreeNode }) {
  const tree = useTree();
  const update = useUpdateTask();
  const [title, setTitle] = useState(node.title);
  useEffect(() => setTitle(node.title), [node.title]);
  const drop = useDrag((state) => zoneOn(state.dropTarget, node.id));
  const isDragged = useDrag((state) => state.draggingId === node.id);

  function saveTitle() {
    const next = title.trim();
    if (!next) setTitle(node.title);
    else if (next !== node.title) update.mutate({ id: node.id, changes: { title: next } });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // The new row takes the focus, and the blur saves the title.
    if (e.key === "Enter" && !e.shiftKey) tree.setDraft({ parentId: null, listId: node.listId, afterId: node.id });
    else if (e.key === "Escape") setTitle(node.title);
    else if (isPlainDelete(e)) deleteByKey(e, node.title, () => tree.deleteTask(node));
    else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      tree.moveBy(node, e.key === "ArrowUp" ? -1 : 1);
    }
  }

  return (
    <li className={isDragged ? "opacity-40" : ""}>
      {/* Clicking the row selects it, which shows its buttons, without a phone's keyboard; clicking the title edits it too. */}
      <div data-task-row={node.id} data-divider="" data-key-row="" tabIndex={-1} className={`task-divider ${drop ? DROP_STYLES[drop] : ""}`}>
        <TitleEditor editorId={node.id} fitText value={title} onChange={setTitle} onKeyDown={onKeyDown} onBlur={saveTitle} aria-label="Divider title" />
        <span className="task-divider-line" aria-hidden />
        {/* Keeps the focus in the row, or the click would hide the button it lands on. */}
        <span className="task-divider-controls" onMouseDown={(e) => e.preventDefault()}>
          <button type="button" className="btn-quiet glyph" onClick={() => tree.deleteTask(node)} aria-label={`Delete divider "${node.title}"`} title="Delete this divider; the tasks under it stay (Ctrl+Z to undo)">
            ×
          </button>
          <button
            type="button"
            className="btn-quiet cursor-grab touch-none glyph select-none active:cursor-grabbing"
            onPointerDown={(e) => tree.startDrag(e, node)}
            aria-label="Drag to move this divider"
            title="Drag to move. Keyboard: Alt+↑ / Alt+↓ in the title"
          >
            ⠿
          </button>
        </span>
      </div>
      {update.error && <p className="ml-7 text-xs text-red-600">{update.error.message}</p>}
    </li>
  );
}

/** `inWeek`: shown as a row of the Week box, where its place is the box's own order. */
export function TaskNode({ node, depth, inWeek = false }: { node: TaskTreeNode; depth: number; inWeek?: boolean }) {
  const tree = useTree();
  const scope = useDraftScope();
  const navigate = useNavigate();
  // A drag starts on the handle but can end on the row's empty space, which the browser reports as a click there.
  const pressedControl = useRef(false);
  // Subtasks start hidden behind the row's arrow, so a list reads as its main tasks. They show from the start on a
  // task's own page, in a calendar day's popup, and while a filter is on (a matching subtask must not hide in its parent),
  // until the arrow says otherwise.
  const [opened, setOpened] = useState<boolean | null>(null);
  const isOpen = opened ?? (tree.rootId !== null || scope !== null || isFiltering(tree.newTaskLabels));
  const [title, setTitle] = useState(node.title);
  useEffect(() => setTitle(node.title), [node.title]);

  const rename = useEditTask();
  const error = rename.error;
  // The text last saved: Enter saves and the blur after it would save it again before the first one shows.
  const savedText = useRef<string | null>(null);
  useEffect(() => void (savedText.current = null), [node.title]);

  // Any task can carry a note: its icon beside the title shows it at the side of the page.
  const hasNote = Boolean(node.notes);
  const noteShown = tree.openNote?.id === node.id;
  const toggleNote = () => (noteShown ? tree.closeNote() : tree.showNote(node.id, !hasNote));

  const today = localDate();
  const pressedToday = node.completions.filter((press) => press.day === today).length;
  const round = currentRound(node, today);
  const owed = roundsDue(node, today, useRestDays());
  const hasChildren = node.children.length > 0;
  // A task is ticked last: everything beneath it first.
  const hasDraftChild = tree.draft?.parentId === node.id && tree.draft.scope === scope?.scope;
  // A subtask being written opens its task, so the next one (Enter under it) has somewhere to go, and those just written show.
  useEffect(() => {
    if (hasDraftChild) setOpened(true);
  }, [hasDraftChild]);
  const drop =useDrag((state) => zoneOn(state.dropTarget, node.id, inWeek ? ["task", "weekItem"] : ["task"]));
  const isDragged = useDrag((state) => state.draggingId === node.id);

  function saveTitle() {
    const next = title.trim();
    if (!next) setTitle(node.title);
    // Shortcuts typed into it are taken out, so the title shown can be the one it had before.
    else if (next !== node.title && next !== savedText.current) {
      savedText.current = next;
      rename.mutate({ node, text: next }, { onApplied: setTitle, onError: () => (savedText.current = null) });
    }
  }

  function addSubtask() {
    setOpened(true);
    tree.setDraft({ parentId: node.id, listId: null, afterId: node.children.at(-1)?.id ?? null, scope: scope?.scope });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      saveTitle();
      if (e.ctrlKey || e.metaKey) addSubtask();
      else if (node.id === tree.rootId) {
        setOpened(true);
        tree.setDraft({ parentId: node.id, listId: null, afterId: null, scope: scope?.scope });
      } else
        tree.setDraft({
          parentId: node.parentId,
          listId: node.parentId ? null : node.listId,
          afterId: node.id,
          weekDay: livesInWeek(node) && !scope ? weekColumn(node, today) : undefined,
          scope: scope?.scope,
          deadline: scope?.deadlines.get(node.id),
        });
    } else if (e.key === "Escape") {
      setTitle(node.title);
    } else if (isPlainDelete(e)) {
      deleteByKey(e, node.title, () => tree.deleteTask(node));
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      tree.moveBy(node, e.key === "ArrowUp" ? -1 : 1);
    }
  }

  const opens = tree.hasPage(node);
  function openTask(e: MouseEvent<HTMLDivElement>) {
    if (!opens || pressedControl.current || (e.target as Element).closest(ROW_CONTROLS) || isTipTap(e.target)) return;
    navigate(`/tasks/${node.id}`);
  }

  return (
    <li className={isDragged ? "opacity-40" : ""} data-week-item={inWeek ? node.id : undefined}>
      <div
        data-task-row={node.id}
        // One stop for the keyboard's cursor (KeyCursor), with its page for Enter.
        data-key-row={opens ? `/tasks/${node.id}` : ""}
        onPointerDown={(e) => (pressedControl.current = Boolean((e.target as Element).closest(ROW_CONTROLS)))}
        onClick={openTask}
        data-today={node.todaySince === today ? "" : undefined}
        title={node.todaySince === today ? "In Today" : undefined}
        // Tasks marked for Today are tinted green in their list.
        className={`flex ${opens ? "cursor-pointer" : ""} items-start gap-x-1.5 rounded px-1 py-0.5 ${node.todaySince === today ? "bg-emerald-50 dark:bg-emerald-950/40" : "hover:bg-stone-50 dark:hover:bg-stone-800/50"} ${drop ? DROP_STYLES[drop] : ""}`}
      >
        <button
          type="button"
          className="task-arrow mt-1.5"
          onClick={() => setOpened(!isOpen)}
          disabled={!hasChildren}
          aria-expanded={isOpen}
          aria-label={isOpen ? "Collapse subtasks" : "Expand subtasks"}
        />

        <TickOrPress
          node={node}
          className="mt-1.5"
          title={node.isPersistent ? "Done it. Stays here for next time; a ticked copy underneath can be unticked to take it back" : undefined}
        />

        {/* The title and its chips; on a narrow row the chips go under the title, the ⋯ and the handle staying beside it (2026-11-04, playtest 1). */}
        <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-1.5 gap-y-1">
        <div className="flex min-w-32 flex-1 items-start gap-1">
          <ShortSyntaxEditor
            parentId={node.parentId}
            before={node.title}
            editorId={node.id}
            fitText
            value={title}
            onChange={setTitle}
            onKeyDown={onKeyDown}
            onBlur={saveTitle}
            aria-label="Task title"
            // A scheduled task that is done for now is greyed until its next day.
            className={node.isComplete ? "text-stone-500 line-through dark:text-stone-400" : isWaiting(node, today) ? "text-stone-500 dark:text-stone-400" : ""}
          />
          <button
            type="button"
            className="notes-button mt-1"
            data-empty={hasNote ? undefined : ""}
            aria-expanded={noteShown}
            aria-label={noteShown ? "Close the note" : hasNote ? "Show the note" : "Add a note"}
            title={noteShown ? "Close the note" : hasNote ? "Show the note" : "Add a note; once it has text it stays here"}
            // Keeps the title focused, so the grey icon (shown only while the title is edited) is still there when the click lands.
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleNote}
          />
        </div>

        <span className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
          <JacksonChip task={node} />
          <LabelChips node={node} />
          {node.isPersistent && pressedToday > 0 && (
            <span className="text-xs text-stone-500 tabular-nums" data-pressed-today={pressedToday}>
              ×{pressedToday} today
            </span>
          )}
          {round?.missed && (
            <span className="font-bold text-red-600" data-missed data-tip title={`Not done since ${formatDay(node.nextDue!)}: that round was dropped, it doesn't have to be made up`}>
              !
            </span>
          )}
          {round && (
            <span
              data-next-due={round.day}
              data-due={isDue(node, today) ? "" : undefined}
              data-tip
              title={`Repeats ${repeatLabel(node)}`}
              className={`pixel-chip px-2 py-0.5 text-xs whitespace-nowrap ${isDue(node, today) ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" : "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"}`}
            >
              {round.day === today ? "due today" : `${isDue(node, today) ? "due since" : "next"} ${formatDay(round.day)}`}
              {/* Making up missed rounds: how many are still to be done. */}
              {owed > 1 && ` ×${owed}`}
            </span>
          )}
          <DeadlineBadge task={node} />
          {hasChildren && (
            <span className="text-xs text-stone-500 tabular-nums dark:text-stone-400" data-tip={`${node.descendantDoneCount} of its ${node.descendantCount} subtasks done (at any depth)`}>
              {node.descendantDoneCount}/{node.descendantCount}
              <span className="max-sm:sr-only"> done</span>
            </span>
          )}
          <ValueChip node={node} />
        </span>
        </div>
        <span className="flex flex-none items-center gap-1.5 pt-1">
          {/* A task with a page of its own says so (the whole row opens it too; a phone shows no pointer). */}
          {opens && (
            <button type="button" className="btn-quiet glyph" aria-label={`Open the page of "${plainFirstLine(node.title)}"`} title="Open its page" onClick={() => navigate(`/tasks/${node.id}`)} data-open-page>
              ›
            </button>
          )}
          <TaskMenu node={node} depth={depth} onAddSubtask={addSubtask} onOpenNote={() => tree.showNote(node.id, !hasNote)} />
          <button
            type="button"
            className="btn-quiet cursor-grab touch-none glyph select-none active:cursor-grabbing"
            onPointerDown={(e) => tree.startDrag(e, node)}
            aria-label="Drag to move this task"
            title="Drag to move, or onto the Today box to do it today. Keyboard: Alt+↑ / Alt+↓ in the task"
          >
            ⠿
          </button>
        </span>
      </div>

      {error && <p className="ml-7 text-xs text-red-600">{error.message}</p>}

      {/* Each time a persistent task was done lately, as a ticked copy in line with it (past the arrow's place). */}
      <PressCopies node={node} className="ml-[22px]" />

      {((hasChildren && isOpen) || hasDraftChild) && (
        <div className="ml-3 border-l border-stone-200 pl-3 dark:border-stone-800">
          <TaskTree nodes={isOpen || hasDraftChild ? node.children : []} parentId={node.id} listId={null} depth={depth + 1} />
        </div>
      )}
    </li>
  );
}

/** The unsaved row opened by Enter / Ctrl+Enter. Shortcuts typed into it (#tag, @date, ...) are set on the task. */
export function DraftRow() {
  const tree = useTree();
  const createTask = useAddTask();
  const ref = useRef<HTMLTextAreaElement>(null);
  const draft = tree.draft!;
  useEffect(() => ref.current?.focus(), []);

  // In the Week box it goes on the same day, right after the row it was opened from.
  const placement = () => ({
    ...tree.draftPlacement(),
    ...tree.newTaskLabels,
    ...(draft.weekDay && { weekDay: draft.weekDay, weekAfter: draft.afterId }),
    ...(draft.deadline && { deadlineDate: draft.deadline.date, deadlineType: draft.deadline.type }),
  });

  function close() {
    tree.setDraft(null);
    tree.setDraftText("");
  }

  /** Saves the row, then opens the next one: below it, or beneath it as its first subtask. */
  async function submit(next: "sibling" | "subtask") {
    const title = tree.draftText.trim();
    if (!title) return;
    tree.setDraftText("");
    try {
      const created = { id: await createTask.add({ text: title, ...placement() }) };
      tree.setDraft(
        next === "subtask"
          ? { parentId: created.id, listId: null, afterId: null, scope: draft.scope }
          : { ...draft, afterId: created.id },
      );
    } catch {
      tree.setDraftText(title);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Esc leaves the row keeping what was typed, as a click elsewhere does; an empty Enter leaves it too.
    if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey && !tree.draftText.trim())) {
      focusNeighbor(e.currentTarget, -1);
      finishRef.current();
    } else if (e.key === "Enter" && !e.shiftKey) {
      submit(e.ctrlKey || e.metaKey ? "subtask" : "sibling");
    }
  }

  // Leaving the row keeps what was typed. Checked a tick later, because the row
  // also loses focus for a moment when it is re-inserted further down the list.
  const finishRef = useRef(() => {});
  finishRef.current = () => {
    const title = tree.draftText.trim();
    if (title) createTask.mutate({ text: title, ...placement() });
    close();
  };
  function onBlur(e: FocusEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    setTimeout(() => {
      if (el.isConnected && document.activeElement !== el) finishRef.current();
    });
  }

  return (
    <li>
      <div className="flex items-start gap-x-1.5 px-1 py-0.5">
        <span className="w-4" />
        <span className="mt-2 size-4 rounded-sm border border-dashed border-stone-400" />
        <div className="min-w-32 flex-1">
          <ShortSyntaxEditor
            ref={ref}
            parentId={draft.parentId}
            editorId="draft"
            value={tree.draftText}
            onChange={tree.setDraftText}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
            placeholder="New task"
            aria-label="New task title"
          />
        </div>
      </div>
      {createTask.error && <p className="ml-7 text-xs text-red-600">{createTask.error.message}</p>}
    </li>
  );
}

interface TaskTreeProps {
  nodes: TaskTreeNode[];
  parentId: string | null;
  /** For top-level tasks: the list they are in. Null below the top level. */
  listId: string | null;
  /** Depth of `nodes`: 0 for main tasks. Decides which options a row offers. */
  depth?: number;
}

/** Ticked tasks sit under the open ones; each group keeps the user's own order. Shown that way only: nothing is moved. */
const tickedLast = (nodes: TaskTreeNode[]) => [...nodes.filter((n) => !n.isComplete), ...nodes.filter((n) => n.isComplete)];

export function TaskTree({ nodes, parentId, listId, depth = 0 }: TaskTreeProps) {
  const { draft, ticked, byDeadline } = useTree();
  const scope = useDraftScope();
  // If the user chose so: soonest date first. Shown that way only, like the ticked ones: nothing is moved.
  const ordered = byDeadline ? partsOf(nodes, soonestFirst) : nodes;
  // A row opened in the Week box is shown there, by the box itself; one opened in a day's popup, there only.
  const draftIsHere = draft !== null && draft.scope === scope?.scope && draft.parentId === parentId && (parentId !== null || (draft.listId === listId && !draft.weekDay));
  // The row it goes after may not be shown yet (just saved, not yet in the trees): the new row waits at the end meanwhile,
  // rather than nowhere, which would drop what is typed into it.
  const draftWaits = draftIsHere && draft.afterId !== null && !nodes.some((node) => node.id === draft.afterId);

  return (
    <ul>
      {draftIsHere && draft.afterId === null && <DraftRow />}
      {/* Unless the user chose otherwise: then every task keeps its place, ticked or not. */}
      {(ticked === "bottom" ? partsOf(ordered, tickedLast) : ordered).map((node) => (
        <Fragment key={node.id}>
          {node.isDivider ? <DividerRow node={node} /> : <TaskNode node={node} depth={depth} />}
          {draftIsHere && draft.afterId === node.id && <DraftRow />}
        </Fragment>
      ))}
      {draftWaits && <DraftRow />}
    </ul>
  );
}
