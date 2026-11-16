import { addDays, daysBetween } from "../../../shared/dates";
import type { Comeback, Health, WeekHealth } from "../../../shared/health";
import type { TaskTreeNode } from "../types";
import { plainFirstLine } from "./markup";
import { readStored, writeStored } from "./storage";

/** A task still open the day after its deadline: what the bell tells about. */
export interface PassedDeadline {
  node: TaskTreeNode;
  /** Titles of the tasks it sits under, outermost first (a subtask's main task). */
  path: string[];
  /** Days since the deadline day: 1 the day after it. */
  daysLate: number;
  /** The task and the deadline it missed: dismissing it hides this one, not a later deadline of the same task. */
  key: string;
}

export const passedKey = (node: Pick<TaskTreeNode, "id" | "deadlineDate">) => `${node.id}:${node.deadlineDate}`;

export const isOverdue = (node: TaskTreeNode, today: string) => !node.isComplete && node.deadlineDate !== null && node.deadlineDate < today;

export const passedItem = (node: TaskTreeNode, path: string[], today: string): PassedDeadline => ({ node, path, daysLate: daysBetween(node.deadlineDate!, today), key: passedKey(node) });

/**
 * Open tasks whose deadline day is over, the latest first. The deadline day itself is still the last day to do
 * the work in, so a task shows up here only the day after. Deadlines sit on main tasks and their direct subtasks;
 * a finished main task took its subtasks to the Done page with it. One left on a subtask of a persistent task isn't
 * asked about: a press unticks it, so it would look missed however it was done.
 */
export function passedDeadlines(trees: TaskTreeNode[], today: string): PassedDeadline[] {
  const passed: PassedDeadline[] = [];
  const check = (node: TaskTreeNode, path: string[]) => {
    if (!isOverdue(node, today)) return;
    passed.push(passedItem(node, path, today));
  };
  for (const main of trees) {
    if (main.isComplete || main.isPersistent) continue;
    check(main, []);
    for (const child of main.children) check(child, [plainFirstLine(main.title)]);
  }
  return passed.sort((a, b) => b.node.deadlineDate!.localeCompare(a.node.deadlineDate!));
}

/** A task the user meant to do on a day gone by, in Today or on a day of the Week, still open: the bell asks when to do it. */
export interface LeftUndone {
  node: TaskTreeNode;
  /** Titles of the tasks it sits under, outermost first. */
  path: string[];
  /** The day it was left on: the later of its mark for Today and its day in Week. */
  day: string;
  /** Where it was left: what an answer moves (both, for a task that was in both). */
  inToday: boolean;
  inWeek: boolean;
  key: string;
}

/**
 * What was left undone: open tasks (any depth) marked for Today on a day gone by, or planned in Week for one,
 * and not since marked or planned for today or a day to come. Nothing is carried on to the next day by itself;
 * these wait in the bell until the user does them, picks a new day, or drops them. A persistent task pressed
 * since that day was done, and one on a schedule looks after itself: a round not done stays due in Today. A
 * finished main task took its subtasks to the Done page. Latest first.
 */
export function leftUndone(trees: TaskTreeNode[], today: string): LeftUndone[] {
  const found: LeftUndone[] = [];
  const visit = (nodes: TaskTreeNode[], path: string[]) => {
    for (const node of nodes) {
      if (node.isComplete) continue;
      const inToday = node.todaySince !== null && node.todaySince < today;
      const inWeek = node.weekDay !== null && node.weekDay < today;
      const planned = (node.todaySince ?? "") >= today || (node.weekDay ?? "") >= today;
      if ((inToday || inWeek) && !planned && !node.repeatEvery) {
        const day = [inToday ? node.todaySince! : "", inWeek ? node.weekDay! : ""].sort()[1];
        if (!(node.isPersistent && node.completions.some((press) => press.day >= day))) found.push({ node, path, day, inToday, inWeek, key: `undone:${node.id}:${day}` });
      }
      visit(node.children, [...path, plainFirstLine(node.title)]);
    }
  };
  visit(trees, []);
  return found.sort((a, b) => b.day.localeCompare(a.day));
}

/** How long a knockout, or a day missed that kept the streak, stays in the bell (until dismissed). */
export const KNOCKOUT_SHOWN_DAYS = 7;

/**
 * Levels the character lost on a day: to a knockout (with its comeback, while it is open), or to a day with nothing
 * done that kept the streak (a freeze); levels won back by a comeback; or last week summed up (`week`, on its Monday).
 */
export interface LevelLost {
  kind: "knockout" | "freeze" | "comeback" | "week";
  day: string;
  levels: number;
  key: string;
  quest?: Comeback;
  week?: WeekHealth;
}

/**
 * The knockouts, kept streaks and comebacks of the last KNOCKOUT_SHOWN_DAYS days, latest first: a row a day (each day
 * missed is its own; two knockouts on one day are one row with both their levels). The last knockout's row carries its
 * comeback while it is open. Last week's summary comes first, all this week, if anything happened in it.
 */
export function levelsLost(health: Pick<Health, "knockouts" | "freezes"> & Partial<Pick<Health, "comebacks" | "quest" | "lastWeek">>, today: string): LevelLost[] {
  const rows = new Map<string, LevelLost>();
  const add = (kind: LevelLost["kind"], drops: Health["knockouts"]) => {
    for (const { day, from, to } of drops) {
      if (daysBetween(day, today) >= KNOCKOUT_SHOWN_DAYS) continue;
      const key = `${kind}:${day}`;
      rows.set(key, { kind, day, levels: (rows.get(key)?.levels ?? 0) + Math.abs(from - to), key });
    }
  };
  add("knockout", health.knockouts);
  add("freeze", health.freezes);
  add("comeback", health.comebacks ?? []);
  const { quest } = health;
  const open = quest && rows.get(`knockout:${quest.day}`);
  if (open) open.quest = quest;
  const sorted = [...rows.values()].sort((a, b) => b.day.localeCompare(a.day));
  const week = health.lastWeek;
  const happened = week && (week.done > 0 || week.hits > 0 || week.rested > 0);
  return happened && daysBetween(week.to, today) <= 7 ? [{ kind: "week", day: addDays(week.to, 1), levels: week.levelTo - week.levelFrom, key: `week:${week.from}`, week }, ...sorted] : sorted;
}

// Dismissed notifications are this device's: the bell is a reminder, not part of the task.
const DISMISSED_KEY = "donegeon.dismissedNotifications";
// Notifications that need no answer, seen in the list (opened and closed) on this device: still listed, no longer counted.
const SEEN_KEY = "donegeon.seenNotifications";

function readKeys(storageKey: string): Set<string> {
  try {
    return new Set(JSON.parse(readStored(storageKey) ?? "[]") as string[]);
  } catch {
    // Kept by an older version in another shape: nothing kept, then.
    return new Set();
  }
}

// Storage full or blocked: what was kept lasts until the page is closed.
function saveKeys(storageKey: string, kept: Set<string>, shown: string[]) {
  const live = shown.filter((key) => kept.has(key));
  writeStored(storageKey, live.length ? JSON.stringify(live) : null);
}

export const readDismissed = () => readKeys(DISMISSED_KEY);

/**
 * Keeps only what still means something (`shown`: the keys of what the bell could show now): a dismissal of a
 * deadline since moved or done, or of yesterday's morning message, is forgotten.
 */
export const saveDismissed = (dismissed: Set<string>, shown: string[]) => saveKeys(DISMISSED_KEY, dismissed, shown);

export const readSeen = () => readKeys(SEEN_KEY);

/** As saveDismissed: a cheer read or a message gone is forgotten. */
export const saveSeen = (seen: Set<string>, shown: string[]) => saveKeys(SEEN_KEY, seen, shown);

// What came into Today by itself (a round due, a deadline near) and was taken out for the day, on this device: back tomorrow.
const NOT_TODAY_KEY = "donegeon.notToday";

/** The tasks taken out of Today for `day`; a list kept from another day is forgotten. */
export function readNotToday(day: string): Set<string> {
  try {
    const saved = JSON.parse(readStored(NOT_TODAY_KEY) ?? "null") as { day: string; ids: string[] } | null;
    return new Set(saved?.day === day ? saved.ids : []);
  } catch {
    return new Set();
  }
}

export function saveNotToday(day: string, ids: Set<string>) {
  writeStored(NOT_TODAY_KEY, ids.size ? JSON.stringify({ day, ids: [...ids] }) : null);
}
