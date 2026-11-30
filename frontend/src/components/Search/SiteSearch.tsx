import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useCalendarTab, useCalm, useNewsTab, useNotesTab, usePointsOff, useStatsTab } from "../../hooks/useAuth";
import { useFolders } from "../../hooks/folders";
import { useGoToTask } from "../../hooks/goToTask";
import { useGoals, useTags } from "../../hooks/labels";
import { useLists } from "../../hooks/lists";
import { useNotes } from "../../hooks/notes";
import { useTaskSearch, useTaskTrees } from "../../hooks/tasks";
import { formatDay } from "../../lib/dates";
import { GAME_BOXES, listView, noteView, USER_BOXES } from "../../lib/folders";
import { useOnline } from "../../lib/offline/online";
import { findNode } from "../../lib/optimisticToggle";
import { boxTabOf, showOnPage } from "../../lib/showOnPage";
import type { SearchResult } from "../../types";
import { STAT_BOXES } from "../Stats/statBoxes";
import { RichText } from "../RichText";
import { plainTitle } from "../../lib/markup";
import { stripPhotos } from "../../lib/noteText";

/** How long after the last key the tasks are asked for. */
const TYPING_PAUSE_MS = 200;
/** The pages, and the boxes on them that are always the same: [title, page, the box's tile if it is one, more words to find it by]. */
const PLACES: [title: string, path: string, tile: string | null, words?: string][] = [
  ["Tasks", "/", null, "home lists dashboard"],
  ["Stats", "/stats", null, "statistics charts"],
  ["Calendar", "/calendar", null, "days month planner upcoming"],
  ["Done", "/done", null, "finished history log"],
  ["Notes", "/notes", null, "note write jot memo"],
  ["Points", "/points", null, "balance history rewards"],
  ["News", "/news", null, "newspaper changelog updates what's new projects stories events community"],
  ["Account", "/user", null, "user settings log out password feedback tutorial cheat sheet shortcuts keyboard syntax help"],
  ["Today", "/", "today"],
  ["Goals", "/", "goals"],
  ["Tags", "/", "tags"],
  ["Deadline pressure", "/", "pressure"],
  ["All deadlines", "/", "deadlines", "countdown"],
  ...Object.entries(STAT_BOXES).map(([key, label]): [string, string, string] => [label, "/stats", key]),
];

/** The user page's boxes (not the devs' Inbox), found by name: [key, more words to find it by]. */
const USER_PAGE_BOXES: [key: string, words: string][] = [
  ["character", "avatar look editor level exp hearts health streak skills titles"],
  ["people", "people friends cheer cheers"],
  ["news", "newspaper"],
  ["cheatsheet", "shortcuts keyboard syntax help markup"],
  ["feedback", "mail bug feature feedback devs"],
];
/** The parts of Settings, found by name and by what is in them: [section, title, words]. Opened when picked. */
const SETTINGS_SECTIONS: [name: string, title: string, words: string][] = [
  ["tasks", "Task settings", "ticked tasks soonest date deadlines into today break reminder"],
  ["deadlines", "Deadlines box settings", "range per day soft deadlines"],
  ["notifications", "Notification settings", "notifications push reminders bell tick test"],
  ["gamification", "Gamification settings", "points cap health hearts streak freeze dot unlocks"],
  ["social", "Social settings", "people friends sharing card cheers block"],
  ["design", "Theme and design settings", "theme font fonts dyslexic large print tabs notes news stats calendar box colours colors tutorial"],
  ["account", "Account settings", "log out logout delete account username"],
];

/** One line of what was found. `go` is absent for what there is nowhere to go to. */
interface Hit {
  key: string;
  title: string;
  /** A task's title, which can hold markup. */
  isTask?: boolean;
  /** Small, under the title: where it is. */
  where?: string;
  /** Small, at the right: what it is, or how a task stands. */
  kind: string;
  mark?: ReactNode;
  go?: () => void;
  hint?: string;
}

interface Props {
  /** Picking a goal or a tag from the results filters the page's lists by it. */
  onPickLabel: (key: "goalIds" | "tagIds", id: string) => void;
  /** Takes the search off the page; like a box, it is brought back from the "Hidden" row. Without it the search can't be hidden. */
  onHide?: () => void;
  /** It sits in the installed app's top strip: slim, and the results open across the screen under it. */
  inBar?: boolean;
  /** Opened from the strip's spyglass: typed in straight away. */
  autoFocus?: boolean;
  /** Done with: a result was picked, Escape, or a tap elsewhere (the strip then shows its folders again). */
  onClose?: () => void;
}

/**
 * The search at the top of the Tasks page: a pill-shaped field that looks through the whole site. Pages, boxes,
 * folders, lists, goals and tags are found by name among what is already loaded; tasks are asked of the server,
 * which looks through the titles of every one there is, the ones finished long ago too. A subtask that is found
 * is shown in its place: the tasks above it are unfolded and it is the one marked.
 */
export function SiteSearch({ onPickLabel, onHide, inBar = false, autoFocus = false, onClose }: Props) {
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const typed = text.trim();
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(typed), TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      setIsOpen(false);
      // Done with: the next search starts afresh, not after what was typed before.
      setText("");
      onClose?.();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isOpen, onClose]);

  const search = useTaskSearch(q);
  const online = useOnline();
  const { data: lists = [] } = useLists();
  const { data: folders = [] } = useFolders();
  const { data: goals = [] } = useGoals();
  const { data: tags = [] } = useTags();
  const { data: notesData } = useNotes();
  // Without the Notes tab, neither the page nor the notes are found.
  const notesTab = useNotesTab();
  // Nor the Points page and box while the points system is off, nor News, Stats (and its boxes) or Calendar without their tabs.
  const pointsOff = usePointsOff();
  const newsTab = useNewsTab();
  // Nor, in Distraction free, the character, friends and news boxes.
  const calm = useCalm();
  const statsTab = useStatsTab();
  const calendarTab = useCalendarTab();
  // What the Tasks page shows: a task that is in here can be gone to.
  const { data: trees = [] } = useTaskTrees();
  const goToTask = useGoToTask();

  const goTo = (path: string, find?: (isLast: boolean) => HTMLElement | null) => () => {
    navigate(path);
    if (find) showOnPage(find);
  };
  const tile = (key: string) => () => document.querySelector<HTMLElement>(`[data-tile="${key}"]`);
  const has = (...words: (string | undefined)[]) => words.some((word) => word?.toLowerCase().includes(typed.toLowerCase()));

  // Everything but the tasks is found as it is typed.
  const places: Hit[] = !typed
    ? []
    : [
        ...PLACES.filter(([title, path, , words]) => (notesTab || path !== "/notes") && (newsTab || path !== "/news") && (statsTab || path !== "/stats") && (calendarTab || path !== "/calendar") && !(pointsOff && path === "/points") && has(title, words)).map(([title, path, key]) => ({
          key: `place:${path}:${key ?? ""}`,
          title,
          kind: key === null ? "Page" : `Box on ${path === "/" ? "Tasks" : "Stats"}`,
          go: goTo(path, key === null ? undefined : tile(key)),
        })),
        ...USER_PAGE_BOXES.filter(([key, words]) => !(calm && GAME_BOXES.has(key)) && has(USER_BOXES[key], words)).map(([key]) => ({
          key: `user:${key}`,
          title: USER_BOXES[key],
          kind: "Box on Account",
          go: goTo("/user", () => document.querySelector<HTMLElement>(`[data-box="${key}"]`)),
        })),
        ...SETTINGS_SECTIONS.filter(([, title, words]) => has(title, words)).map(([name, title]) => ({
          key: `settings:${name}`,
          title,
          kind: "Settings",
          go: goTo("/user", () => {
            const section = document.querySelector<HTMLElement>(`[data-settings-section="${name}"]`);
            // Sections start folded: this one is opened (once; it stays open after).
            const heading = section?.querySelector<HTMLButtonElement>("[data-settings-heading]");
            if (heading?.getAttribute("aria-expanded") === "false") heading.click();
            return section ?? null;
          }),
        })),
        ...folders.filter((folder) => has(folder.name)).map((folder) => ({ key: `folder:${folder.id}`, title: folder.name, kind: "Folder", go: goTo(`/folders/${folder.id}`) })),
        ...lists.filter((list) => has(list.name)).map((list) => ({ key: listView(list.id), title: list.name, kind: list.kind === "reward" ? "Reward list" : "List", go: goTo("/", tile(listView(list.id))) })),
        ...goals.filter((goal) => has(goal.name)).map((goal) => ({ key: `goal:${goal.id}`, title: goal.name, kind: "Goal", hint: "Show only the tasks with this goal", go: () => onPickLabel("goalIds", goal.id) })),
        ...((notesTab && notesData?.notes) || [])
          // A photo's line found by its caption, not by its id.
          .filter((note) => has(note.title, stripPhotos(note.text)))
          .map((note) => ({
            key: noteView(note.id),
            title: note.title || stripPhotos(note.text).split("\n")[0].slice(0, 80) || "Note",
            kind: "Note",
            go: goTo(`/notes/${note.id}`),
          })),
        ...tags.filter((tag) => has(tag.name)).map((tag) => ({ key: `tag:${tag.id}`, title: tag.name, kind: "Tag", hint: "Show only the tasks with this tag", go: () => onPickLabel("tagIds", tag.id) })),
      ];

  // The tasks come a moment later; until then the ones found for what was typed before stay.
  const taskHit = (result: SearchResult): Hit => {
    // One with no list lives in the Today box, on the tab it was written into.
    const tab = boxTabOf(findNode(trees, result.pathIds[0] ?? result.id));
    return {
      key: result.id,
      title: result.title,
      isTask: true,
      where: [lists.find((list) => list.id === result.listId)?.name ?? (result.listId ? null : tab === "week" ? "Week" : "Today"), ...result.path.map((title) => plainTitle(title.split("\n")[0]))].filter(Boolean).join(" › "),
      kind: result.isComplete && result.completedOn ? `Done ${formatDay(result.completedOn)}/${result.completedOn.slice(0, 4)}` : result.isPersistent ? "Repeats" : "Open",
      mark: (
        <span className={`flex-none ${result.isComplete ? "" : "text-stone-500"}`} aria-hidden>
          {result.isComplete ? "✓" : "○"}
        </span>
      ),
      hint: "Show it where it is",
      // Finished too long ago to be on the Tasks page: there is nowhere to go, the result says it all.
      go: findNode(trees, result.id) ? () => goToTask(result.id) : undefined,
    };
  };
  const tasks = typed && q ? (search.data?.results ?? []).map(taskHit) : [];
  const isSearching = typed !== "" && (q !== typed || search.isFetching);
  const hits = [...places, ...tasks];

  function choose(hit: Hit) {
    if (!hit.go) return;
    setIsOpen(false);
    setText("");
    onClose?.();
    hit.go();
  }

  return (
    <div ref={ref} className={inBar ? "relative mx-auto min-w-0 max-w-xl flex-1" : "relative mx-auto max-w-md"} data-site-search>
      <div className="pixel-round-edge p-0.5" data-in-bar={inBar || undefined}>
        <label className="pixel-round search-pill">
          <input
            type="text"
            role="searchbox"
            enterKeyHint="search"
            autoComplete="off"
            maxLength={300}
            placeholder="Search"
            aria-label="Search the whole site"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            autoFocus={autoFocus}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setIsOpen(false);
                setText("");
                onClose?.();
              }
              // Enter goes to the first result there is somewhere to go for.
              if (e.key !== "Enter") return;
              const first = hits.find((hit) => hit.go);
              if (first) choose(first);
            }}
          />
          {/* The boxes' own minimize button, which is drawn for a band of this blue. */}
          {onHide && (
            <button
              type="button"
              className="tile-button tile-button-min !mt-0"
              aria-label="Hide the search"
              title="Hide the search; bring it back from the Hidden row at the bottom of the page"
              onClick={onHide}
            />
          )}
        </label>
      </div>
      {isOpen && typed !== "" && (
        <div className={`card absolute inset-x-0 top-full z-30 mt-1 max-h-[min(60vh,28rem)] ${inBar ? "max-sm:fixed max-sm:inset-x-2 max-sm:top-[calc(var(--top-h,4rem)+0.25rem)] max-sm:z-50" : ""} overflow-y-auto !p-2 shadow-lg`} role="dialog" aria-label="Search results" aria-live="polite" data-search-results>
          {hits.length > 0 && (
            <ul className="space-y-0.5">
              {hits.map((hit) => {
                const line = (
                  <>
                    <span className="flex items-start gap-1.5">
                      {hit.mark}
                      <span className="min-w-0 flex-1 break-words whitespace-pre-line">{hit.isTask ? <RichText text={hit.title} /> : hit.title}</span>
                      {!hit.where && <span className="flex-none text-xs text-stone-500">{hit.kind}</span>}
                    </span>
                    {hit.where && (
                      <span className="mt-0.5 flex justify-between gap-2 pl-4 text-xs text-stone-500">
                        <span className="min-w-0 truncate">{hit.where}</span>
                        <span className="flex-none">{hit.kind}</span>
                      </span>
                    )}
                  </>
                );
                return (
                  <li key={hit.key} data-search-result={hit.key}>
                    {hit.go ? (
                      <button
                        type="button"
                        className="block w-full cursor-pointer px-1 py-1 text-left text-sm hover:bg-stone-100 focus-visible:bg-stone-100 dark:hover:bg-stone-800 dark:focus-visible:bg-stone-800"
                        title={hit.hint}
                        onClick={() => choose(hit)}
                      >
                        {line}
                      </button>
                    ) : (
                      <div className="px-1 py-1 text-sm">{line}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {search.error ? (
            <p className="p-1 text-xs text-red-600">Couldn't search your tasks: {search.error.message}</p>
          ) : !online ? (
            <p className="p-1 text-xs text-stone-500">Searching your tasks needs a connection.</p>
          ) : isSearching ? (
            <p className="p-1 text-xs text-stone-500">Searching your tasks…</p>
          ) : hits.length === 0 ? (
            <p className="p-1 text-xs text-stone-500">Nothing found for “{typed}”.</p>
          ) : (
            search.data?.more && <p className="p-1 text-xs text-stone-500">There are more tasks: type more to narrow it down.</p>
          )}
        </div>
      )}
    </div>
  );
}
