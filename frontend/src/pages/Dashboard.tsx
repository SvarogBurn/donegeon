import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { CalBoxView } from "../components/Calendar/CalBoxView";
import { CAL_BOXES } from "../components/Calendar/calendarData";
import { DeadlinesBox } from "../components/Countdown/DeadlinesBox";
import { PressureSummary } from "../components/Countdown/PressureSummary";
import { DoneLog } from "../components/Done/DoneLog";
import { LabelsPanel } from "../components/Labels/LabelsPanel";
import { TickList } from "../components/Notifications/TickList";
import { ListCard, ListForm, listCards } from "../components/Lists/ListBoard";
import { NoteCard } from "../components/Notes/NoteCard";
import { SiteSearch } from "../components/Search/SiteSearch";
import type { PickLabelState } from "../components/layout/AppBars";
import { HiddenRow } from "../components/Tiles/HiddenRow";
import { TileGrid, useColumnsFit, type Tile } from "../components/Tiles/TileGrid";
import { TreeProvider } from "../components/TaskTree/TreeContext";
import { TreeError, UndoBar } from "../components/TaskTree/TreeStatus";
import { TodayBox } from "../components/Today/TodayBox";
import { useCalm, useMe, useTickedTasks } from "../hooks/useAuth";
import { useDropOnTab, useFolders, useUpdateFolder } from "../hooks/folders";
import { useCreateGoal, useCreateTag, useDeleteGoal, useDeleteTag, useGoals, useTags } from "../hooks/labels";
import { useLayout, useSaveLayout } from "../hooks/layout";
import { useLists } from "../hooks/lists";
import { useNotes } from "../hooks/notes";
import { useCombinedCountdown, usePressure, useTaskTrees } from "../hooks/tasks";
import { countLabels, isFiltering, NO_FILTER, toggleId, type LabelFilter } from "../lib/labels";
import { calOfView, DEADLINES_VIEW, DONE_VIEW, GOALS_VIEW, listOfView, listView, noteOfView, PRESSURE_VIEW, statOfView, TAGS_VIEW, TODAY_VIEW, GAME_BOXES, USER_BOXES, userOfView } from "../lib/folders";
import { useOnline } from "../lib/offline/online";
import { findTaskRow, pathIdsTo, showOnPage } from "../lib/showOnPage";
import { useAppLayout } from "../lib/standalone";
import { STAT_BOXES, StatBoxView, StatBoxesProvider } from "../components/Stats/statBoxes";
import { deviceOf, hiddenOn, NEW_LIST_TILE, normalizeLayout, withHidden, type DashboardLayout } from "../lib/tileLayout";
import { UserBox } from "./User";

/** What a hidden box is called on its button in the "Hidden" row. */
const LABELS: Record<string, string> = {
  pressure: "Deadline pressure",
  deadlines: "All deadlines",
  [NEW_LIST_TILE]: "New list",
};
/** The search is hidden and brought back like a box: under this key among the layout's hidden ones. */
const SEARCH = "search";

/**
 * The Tasks page: every box and every list, and the boxes of other pages (the calendar's, the stats', the user page's) that
 * were dragged onto its tab. With `folderId` it is that folder's page instead: the boxes the folder shows (copies of lists,
 * of the Tasks page's boxes, and of boxes of the stats, the calendar and the user page) and the new-list field, arranged on their own. A list's tile dragged onto a folder's tab is shown there too;
 * dragged from a folder's page onto the Tasks tab, it is no longer shown in that folder.
 */
export function Dashboard({ folderId = null }: { folderId?: string | null }) {
  const goals = useGoals();
  const folders = useFolders();
  const drop = useDropOnTab(folderId);
  const updateFolder = useUpdateFolder();
  const tags = useTags();
  const lists = useLists();
  const tasks = useTaskTrees();
  const createGoal = useCreateGoal();
  const online = useOnline();
  const deleteGoal = useDeleteGoal();
  const createTag = useCreateTag();
  const deleteTag = useDeleteTag();
  const pressure = usePressure();
  const combined = useCombinedCountdown();
  const layout = useLayout();
  const saveLayout = useSaveLayout();
  const ticked = useTickedTasks();
  const isDev = useMe().user?.isDev;
  const calm = useCalm();
  // Only a folder's page shows notes: those dropped on its tab.
  const notes = useNotes();
  const [picked, setPicked] = useState<LabelFilter>(NO_FILTER);
  // The installed app has the search in its top strip instead; a goal or tag picked there arrives here with the page.
  const usesAppLayout = useAppLayout();
  // A phone (one column) keeps boxes minimized, pinned and folded of its own, apart from a wide screen's.
  const { ref: pageRef, fits } = useColumnsFit();
  const device = deviceOf(fits);
  const location = useLocation();
  const navigate = useNavigate();
  const pickLabel = (location.state as PickLabelState | null)?.pickLabel;
  useEffect(() => {
    if (!pickLabel) return;
    const { key, id } = pickLabel;
    setPicked((now) => (now[key].includes(id) ? now : { ...now, [key]: [...now[key], id] }));
    navigate(location.pathname, { replace: true, state: null });
  }, [pickLabel, location.pathname, navigate]);

  // A tap on a pushed reminder of a task with no page of its own opens the app on /?task=<id>: its row, in its list
  // (unfolded down to it), or in Today if its list is hidden. Once the page can be drawn.
  const [params, setParams] = useSearchParams();
  const openTask = params.get("task");
  const trees = tasks.data;
  const ready = Boolean(goals.data && tags.data && lists.data && trees && folders.data) && !layout.isLoading;
  useEffect(() => {
    if (!openTask || !ready) return;
    setParams((old) => {
      old.delete("task");
      return old;
    }, { replace: true });
    const pathIds = pathIdsTo(trees!, openTask);
    if (pathIds) showOnPage((isLast) => findTaskRow(openTask, pathIds, isLast) ?? (isLast ? document.querySelector<HTMLElement>(`[data-today-item="${openTask}"]`) : null));
  }, [openTask, ready, trees, setParams]);

  // A tap on a reminder that names tasks ("Today: 5 tasks") opens the app on /?tick=<reminder>&day=<its day>: its
  // tasks, to be ticked (see TickList). Once the page can be drawn.
  const tickParam = params.get("tick");
  const [tickList, setTickList] = useState<{ reminderId: string; day: string } | null>(null);
  useEffect(() => {
    if (!tickParam || !ready) return;
    const day = params.get("day");
    setParams((old) => {
      old.delete("tick");
      old.delete("day");
      return old;
    }, { replace: true });
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) setTickList({ reminderId: tickParam, day });
  }, [tickParam, ready, params, setParams]);

  const error = goals.error ?? tags.error ?? lists.error ?? tasks.error ?? folders.error;
  if (error) return <p className="text-sm text-red-600">Couldn't load your tasks: {error.message}</p>;
  // The layout is waited for (not required), so the tiles don't jump once it arrives.
  if (!goals.data || !tags.data || !lists.data || !tasks.data || !folders.data || layout.isLoading) return <p className="text-sm text-stone-500">Loading…</p>;
  const folder = folderId ? folders.data.find((f) => f.id === folderId) : null;
  // A folder that was removed (or never was): back to the Tasks page.
  if (folderId && !folder) return <Navigate to="/" replace />;

  // Ignore picks whose goal or tag has since been deleted.
  const filter: LabelFilter = {
    goalIds: picked.goalIds.filter((id) => goals.data.some((g) => g.id === id)),
    tagIds: picked.tagIds.filter((id) => tags.data.some((t) => t.id === id)),
  };

  // Every box, the lists too, can be minimized away; the hidden ones are offered again in a row under the grid.
  // A folder's page has an arrangement of its own, kept with the folder.
  const saved = normalizeLayout(folder ? folder.layout : layout.data);
  /**
   * A box of another page (the calendar's, the stats', the user page's), as a tile: a copy, that page keeps its own.
   * The Points box isn't shown while the points system is off, the Inbox but to the devs; the page or folder keeps them.
   */
  const otherPageTile = (view: string): (Tile & { label?: string })[] => {
    const cal = calOfView(view);
    if (cal !== null) return cal in CAL_BOXES ? [{ key: view, view, name: CAL_BOXES[cal], label: CAL_BOXES[cal], node: <CalBoxView name={cal} /> }] : [];
    const stat = statOfView(view);
    if (stat !== null) return stat in STAT_BOXES ? [{ key: view, view, name: STAT_BOXES[stat], label: STAT_BOXES[stat], node: <StatBoxView name={stat} /> }] : [];
    const user = userOfView(view);
    // Distraction free leaves out a copy of the character, friends or news too.
    if (user === null || !(user in USER_BOXES) || (user === "inbox" && !isDev) || (calm && GAME_BOXES.has(user))) return [];
    // Its picked colour is the user page's box's, kept under its name there.
    return [{ key: view, view, colorKey: user, name: USER_BOXES[user], label: USER_BOXES[user], node: <UserBox name={user} /> }];
  };

  const filtering = isFiltering(filter);
  const cards = listCards(lists.data, tasks.data, filter, ticked);
  const listTiles = cards.map((card) => ({
    key: listView(card.list.id),
    view: listView(card.list.id),
    name: `list "${card.list.name}"`,
    label: card.list.name,
    ownColor: true,
    // On a folder's page the list is a copy: its × takes it out of the folder, and the list itself stays.
    node: <ListCard list={card.list} tasks={card.tasks} taskCount={card.taskCount} onTakeOut={folder ? () => drop.dropOnTab(listView(card.list.id), "main") : undefined} />,
  }));
  const newListTile = !filtering && { key: NEW_LIST_TILE, name: "the new-list field", node: <ListForm folderId={folderId} /> };
  // Picking a goal or a tag shows only its tasks in the lists of this page (a folder's copy filters that folder's lists).
  const goalsBox = (
    <LabelsPanel
      title="Goals"
      noun="goal"
      items={goals.data}
      counts={countLabels(tasks.data, "goalIds")}
      selected={filter.goalIds}
      onToggle={(id) => setPicked({ ...filter, goalIds: toggleId(filter.goalIds, id) })}
      onCreate={(name) => createGoal.mutate({ name })}
      onDelete={(id) => deleteGoal.mutate(id)}
      isBusy={createGoal.isPending || deleteGoal.isPending || !online}
      error={createGoal.error ?? deleteGoal.error}
    />
  );
  const tagsBox = (
    <LabelsPanel
      title="Tags"
      noun="tag"
      items={tags.data}
      counts={countLabels(tasks.data, "tagIds")}
      selected={filter.tagIds}
      onToggle={(id) => setPicked({ ...filter, tagIds: toggleId(filter.tagIds, id) })}
      onCreate={(name) => createTag.mutate(name)}
      onDelete={(id) => deleteTag.mutate(id)}
      isBusy={createTag.isPending || deleteTag.isPending || !online}
      error={createTag.error ?? deleteTag.error}
    />
  );
  // In their order where nothing was arranged: what is done every day first (Today, then the lists), the overviews after
  // (2026-11-04, playtest 1: the deadlines table stood first). The two deadline boxes only exist once there is a deadline.
  const mainTiles: ((Tile & { label?: string }) | false)[] = [
    // Today, Goals and Tags can be dropped on a folder's tab too: a copy, shown there as well.
    { key: "today", view: TODAY_VIEW, name: "Today", node: <TodayBox tasks={tasks.data} /> },
    ...listTiles,
    newListTile,
    // Done, All deadlines and Deadline pressure can be dropped on a folder's tab too; their colours stay kept under their old keys.
    Boolean(combined.data?.items.length) && { key: "deadlines", view: DEADLINES_VIEW, colorKey: "deadlines", name: "All deadlines", node: <DeadlinesBox /> },
    Boolean(pressure.data?.items.length) && { key: "pressure", view: PRESSURE_VIEW, colorKey: "pressure", name: "deadline pressure", node: <PressureSummary /> },
    // The other pages' boxes that were dropped on the Tasks tab (and the calendar's Calendar, from the start).
    ...(saved.extras ?? []).flatMap(otherPageTile),
    { key: "goals", view: GOALS_VIEW, name: "Goals", node: goalsBox },
    { key: "tags", view: TAGS_VIEW, name: "Tags", node: tagsBox },
    { key: "done", view: DONE_VIEW, colorKey: "done", name: "Done", node: <DoneLog tasks={tasks.data} /> },
  ];
  // A folder's page: its views, in the order they were added. Each is a copy: the list is on the Tasks page too,
  // the stats box on the Stats page, the note on the Notes page. A view whose list or note is gone (or filtered out) shows nothing.
  const viewTiles = (folder?.views ?? []).flatMap((view): (Tile & { label?: string })[] => {
    if (view === TODAY_VIEW) return [{ key: view, view, name: "Today", label: "Today", node: <TodayBox tasks={tasks.data} /> }];
    if (view === GOALS_VIEW) return [{ key: view, view, name: "Goals", label: "Goals", node: goalsBox }];
    if (view === TAGS_VIEW) return [{ key: view, view, name: "Tags", label: "Tags", node: tagsBox }];
    if (view === DONE_VIEW) return [{ key: view, view, colorKey: "done", name: "Done", label: "Done", node: <DoneLog tasks={tasks.data} /> }];
    // The deadline boxes only while there is a deadline, as on the Tasks page.
    if (view === DEADLINES_VIEW) return combined.data?.items.length ? [{ key: view, view, colorKey: "deadlines", name: "All deadlines", label: "All deadlines", node: <DeadlinesBox /> }] : [];
    if (view === PRESSURE_VIEW) return pressure.data?.items.length ? [{ key: view, view, colorKey: "pressure", name: "deadline pressure", label: "Deadline pressure", node: <PressureSummary /> }] : [];
    const noteId = noteOfView(view);
    if (noteId !== null) {
      const note = notes.data?.notes.find((n) => n.id === noteId);
      // A small card, two side by side where the column has room for them.
      return note ? [{ key: view, view, name: `note "${note.title || "Note"}"`, label: note.title || "Note", half: true, node: <NoteCard note={note} inBox /> }] : [];
    }
    if (listOfView(view) !== null) return listTiles.filter((tile) => tile.key === view);
    return otherPageTile(view);
  });
  const tiles: ((Tile & { label?: string }) | false)[] = folder ? [...viewTiles, newListTile] : mainTiles;
  const showsStats = tiles.some((tile) => tile && statOfView(tile.key) !== null);

  const save = (next: DashboardLayout) => (folder ? updateFolder.mutate({ id: folder.id, changes: { layout: next } }) : saveLayout.mutate(next));
  const layoutError = saveLayout.error ?? updateFolder.error;

  const hidden = hiddenOn(saved, device);
  const isHidden = (tile: Tile) => hidden.includes(tile.key);
  const allTiles = tiles.flatMap((tile) => (tile ? [{ ...tile, canHide: true }] : []));
  const shownTiles = allTiles.filter((tile) => !isHidden(tile));
  const isSearchHidden = hidden.includes(SEARCH);
  const hiddenTiles = [
    ...(isSearchHidden && !usesAppLayout ? [{ key: SEARCH, label: "Search" }] : []),
    ...allTiles.filter(isHidden).map((tile) => ({ key: tile.key, label: tile.label ?? LABELS[tile.key] ?? tile.name })),
  ];

  const grid = <TileGrid tiles={shownTiles} order={allTiles.map((tile) => tile.key)} layout={saved} fits={fits} onChange={save} onDropOnTab={drop.dropOnTab} spreads />;

  return (
    <TreeProvider tasks={tasks.data} newTaskLabels={filter}>
      <div ref={pageRef} className="space-y-4">
        {!isSearchHidden && !usesAppLayout && (
          <SiteSearch
            onPickLabel={(key, id) => !filter[key].includes(id) && setPicked({ ...filter, [key]: [...filter[key], id] })}
            onHide={() => save(withHidden(saved, SEARCH, true, device))}
          />
        )}
        <TreeError />
        {filtering && (
          <p className="flex flex-wrap items-center justify-center gap-2 text-sm" role="status">
            <span>
              Showing only tasks with{" "}
              {[...goals.data.filter((g) => filter.goalIds.includes(g.id)), ...tags.data.filter((t) => filter.tagIds.includes(t.id))]
                .map((label) => `“${label.name}”`)
                .join(" and ")}
              . New tasks added now get the same.{cards.length === 0 && " No tasks match."}
            </span>
            <button type="button" className="btn-quiet underline" onClick={() => setPicked(NO_FILTER)}>
              Clear filter
            </button>
          </p>
        )}
        {folder && (
          <h1 className="text-center text-sm" data-folder-title>
            {folder.name}
          </h1>
        )}
        {showsStats ? <StatBoxesProvider>{grid}</StatBoxesProvider> : grid}
        <HiddenRow tiles={hiddenTiles} onShow={(key) => save(withHidden(saved, key, false, device))} />
        {layoutError && <p className="text-center text-sm text-red-600">Couldn't save the layout: {layoutError.message}</p>}
        {drop.error && <p className="text-center text-sm text-red-600">Couldn't change the folder: {drop.error.message}</p>}
        <UndoBar />
      </div>
      {tickList && <TickList key={`${tickList.reminderId}:${tickList.day}`} {...tickList} onClose={() => setTickList(null)} />}
    </TreeProvider>
  );
}
