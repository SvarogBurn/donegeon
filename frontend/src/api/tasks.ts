import type { CombinedCountdown, Countdown, DonePage, Health, PointsSummary, PressDetail, PressEdit, PressureSummary, RepeatUnit, SearchResult, StatRow, Task, TaskTreeNode } from "../types";
import type { DashboardLayout } from "../lib/tileLayout";
import type { When } from "../lib/clock";
import { api } from "./client";
import { photoIdsIn } from "../lib/noteText";

/** A place in the tree: under a parent task, or at the top level of a list. */
export interface TaskPlacement {
  parentId: string | null;
  listId: string | null;
  /** Position among the destination's tasks the app has, not counting the task being placed. It shows the change at once. */
  index: number;
  /** The task it goes right after, null = first: the server's place for it, as the server has more tasks than the app (old ticked ones). */
  after?: string | null;
}

export interface TaskChanges {
  title?: string;
  notes?: string | null;
  /** Full replacement sets. */
  goalIds?: string[];
  tagIds?: string[];
  deadlineDate?: string | null;
  deadlineType?: "hard" | "soft";
  /** null = back to the default: the list's amount, or for a subtask what its main task hands down. */
  points?: number | null;
  /** Main tasks only. */
  pointsToSubtasks?: boolean;
  hideInStats?: boolean;
  /** Each press asks for a rating 1–10. */
  asksRating?: boolean;
  /** In or out of Today; a day = in it on that day. */
  today?: boolean | string;
  week?: boolean;
  isPersistent?: boolean;
  /** null = no schedule. A number also makes the task persistent. */
  repeatEvery?: number | null;
  repeatUnit?: RepeatUnit;
  repeatAfterDone?: boolean;
  repeatMakeUp?: boolean;
  nextDue?: string;
}

/** The open main tasks and whatever was ticked since yesterday, each with its whole tree. */
export const listTaskTrees = () => api<{ tasks: TaskTreeNode[] }>("/tasks").then((r) => r.tasks);
/** The user saw what their assistant (JacksonBot) did to a task: its mark comes off. */
export const clearJacksonMark = (id: string) => api(`/tasks/${encodeURIComponent(id)}/jackson`, { method: "DELETE" });
/** The Done page's days before `before`; null = from the newest. */
export const listDone = (before: string | null) => api<DonePage>(before ? `/tasks/done?before=${before}` : "/tasks/done");
/** The trees holding what was ticked or pressed on `day`. */
export const listDoneOn = (day: string) => api<{ tasks: TaskTreeNode[] }>(`/tasks/done/${day}`).then((r) => r.tasks);
export const listStatRows = () => api<{ tasks: StatRow[] }>("/tasks/stats").then((r) => r.tasks);
/** How many tasks were done on each day, counted as the stats count them; for the task bar's face. */
/** The character's health: the misses the trees' read wrote down, against the exp of each day. */
export const getHealth = () => api<Health>("/tasks/hp");
export const getProgressDays = () => api<{ days: { day: string; count: number }[] }>("/tasks/progress").then((r) => r.days);
/** Every task whose title holds `q`, those finished long ago too; `more` when there were too many to send. */
export const searchTasks = (q: string) => api<{ results: SearchResult[]; more: boolean }>(`/tasks/search?q=${encodeURIComponent(q)}`);
export interface NewTask {
  title: string;
  parentId?: string | null;
  listId?: string | null;
  index?: number;
  /** The task it goes right after, null = first; see TaskPlacement. */
  after?: string | null;
  goalIds?: string[];
  tagIds?: string[];
  /** Main tasks and their direct subtasks: soft unless said otherwise. */
  deadlineDate?: string;
  deadlineType?: "hard" | "soft";
  points?: number;
  /** In the Today box from the start. */
  today?: boolean;
  /** In the Week box from the start, on this day, after `weekAfter` there (null = first; left out = last). Without a list or a parent it lives there. */
  weekDay?: string;
  weekAfter?: string | null;
  /** Main tasks only: done again and again, with no schedule unless `repeatEvery` gives one. */
  isPersistent?: boolean;
  /** Main tasks only: makes it persistent, due every so many units from `nextDue` (today if left out). */
  repeatEvery?: number;
  repeatUnit?: RepeatUnit;
  nextDue?: string;
  /** Main tasks only. */
  notes?: string;
  /** A title and a line among the main tasks of a list: it takes nothing but its title and its place. */
  isDivider?: boolean;
}
/** `id`: made on the device, so a task written offline has it at once (and a second send makes no second task). */
export const createTask = (body: NewTask & { id?: string }, when?: When) => api<{ task: Task }>("/tasks", { body, when }).then((r) => r.task);
/** A changed note says which photos it holds now, so the server keeps those and lets the others go (see lib/photos). */
export const updateTask = (id: string, body: TaskChanges, when?: When) =>
  api<{ task: Task }>(`/tasks/${id}`, { method: "PATCH", body: body.notes === undefined ? body : { ...body, photoIds: photoIdsIn(body.notes ?? "") }, when }).then((r) => r.task);
/** Ticks (`done`) or unticks a task. Saying what it should be, not "flip it", so a request sent twice changes nothing. */
export const toggleTask = (id: string, done: boolean, when?: When) =>
  api<{ task: Task; doneToday: number | null }>(`/tasks/${id}/toggle`, { method: "PATCH", body: { done }, when }).then((r) => ({ ...r.task, doneToday: r.doneToday }));
/** One press of a persistent task's "done it" button, and its undo. `doneToday` (here and on a tick) is null for a reward. */
export const pressTask = (id: string, completionId?: string, when?: When) =>
  api<{ completion: { id: string; day: string }; doneToday: number | null }>(`/tasks/${id}/completions`, { body: { id: completionId }, when }).then((r) => ({
    ...r.completion,
    doneToday: r.doneToday,
  }));
export const undoPress = (id: string, completionId: string, when?: When) =>
  api(`/tasks/${id}/completions/${completionId}`, { method: "DELETE", when });
/** Which page's boxes: the dashboard's, the stats boxes on the Stats page, or the Calendar page's. */
export type LayoutPage = "dashboard" | "stats" | "calendar" | "user";
const layoutPath = (page: LayoutPage) => (page === "dashboard" ? "/layout" : `/layout/${page}`);
export const getLayout = (page: LayoutPage) => api<{ layout: DashboardLayout | null }>(layoutPath(page)).then((r) => r.layout);
export const saveLayout = (page: LayoutPage, layout: DashboardLayout) => api(layoutPath(page), { method: "PUT", body: layout });
export const getPoints = () => api<PointsSummary>("/points");
export const setTodayPoints = (points: number) => api("/points/today", { method: "PUT", body: { points } });
export const moveTask = (id: string, placement: TaskPlacement, when?: When) => api(`/tasks/${id}/move`, { body: placement, when });
/** A round of a task on a schedule moved to another day: the one planned on `from` is done on `to` (`from` = back on its day). */
export const moveRound = (id: string, from: string, to: string, when?: When) => api(`/tasks/${id}/round`, { body: { from, to }, when });
/** A place in the Week box: on `day`, right after `after` (null = first, undefined = last); a task not in it yet comes in. */
export const placeInWeek = (id: string, day: string, after: string | null | undefined, when?: When) =>
  api(`/tasks/${id}/week`, { body: { day, after }, when });
export const deleteTask = (id: string, when?: When) => api(`/tasks/${id}`, { method: "DELETE", when });
export const restoreTask = (id: string, when?: When) => api(`/tasks/${id}/restore`, { method: "POST", when });

/** Every press of a persistent task, oldest first: `days` one each press, and `presses` with their ratings and times. */
export const getPresses = (id: string) => api<{ days: string[]; presses: PressDetail[] }>(`/tasks/${id}/completions`);
/** A press's rating or start / end times set, or cleared with null. */
export const editPress = (id: string, completionId: string, changes: PressEdit, when?: When) =>
  api(`/tasks/${id}/completions/${completionId}`, { method: "PATCH", body: changes, when });
export const getCountdown = (id: string) => api<{ countdown: Countdown }>(`/tasks/${id}/countdown`).then((r) => r.countdown);
export const getPressure = () => api<{ pressure: PressureSummary }>("/dashboard").then((r) => r.pressure);
/** `soft` false leaves soft deadlines out. */
export const getCombinedCountdown = (soft: boolean) =>
  api<{ countdown: CombinedCountdown }>(`/dashboard/countdown${soft ? "" : "?soft=0"}`).then((r) => r.countdown);
