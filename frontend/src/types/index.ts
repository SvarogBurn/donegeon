import type { DeadlineToday, FeedbackKind, HitKind, ListKind, RepeatUnit, ShareKey, TextFont, TickedTasks } from "../../../shared/enums";
import type { EventState } from "../../../shared/events";
import type { SantaGift } from "../../../shared/constants";
import type { Health as HealthRules, RestRange } from "../../../shared/health";

// The fixed choices are shared with the server (shared/enums.ts).
export type { DeadlineToday, FeedbackKind, HitKind, ListKind, RepeatUnit, SantaGift, ShareKey, TextFont, TickedTasks };

// The rest is mirrored by hand from what the server sends (its Prisma models); the rules both sides follow are in shared/.
import type { DashboardLayout } from "../lib/tileLayout";
import type { SealedKey } from "../lib/noteCrypto";

export interface User {
  id: string;
  username: string;
  tickedTasks: TickedTasks;
  /** Lists show their tasks soonest date first (deadline, or the next day of a schedule), those without a date under them. */
  sortByDeadline: boolean;
  deadlineToday: DeadlineToday;
  /** False until the tutorial was finished or skipped: it shows while this is false. */
  tutorialSeen: boolean;
  /** The most points the balance can hold; null (the default) = no cap. */
  pointsCap: number | null;
  /** The points system switched off: nothing earned or spent, and no points shown. Missing in an account kept on the device from before (= on). */
  pointsOff?: boolean;
  /** Main tasks finished more than DONE_KEPT_DAYS ago are deleted, kept in the stats as records; on unless switched off. */
  deleteOldDone?: boolean;
  /** The character's health switched off: no hearts, and nothing missed costs any. Missing in an account kept on the device from before (= on). */
  healthOff?: boolean;
  /** The streak freeze switched off: a day with nothing done breaks the streak instead of costing a level. Missing in an account kept on the device from before (= on). */
  freezeOff?: boolean;
  /** Days off (a rest day, an exam week): nothing missed on them costs health, and the streak goes on across them. Missing in an account kept on the device from before (= none). */
  restDays?: RestRange[];
  /** People switched off: you see nobody and nobody sees you. Missing in an account kept on the device from before (= on). */
  peopleOff?: boolean;
  /** What the card shows besides the character, title and level; what is shown is what is seen. Missing in an account kept on the device from before (= nothing). */
  shares?: ShareKey[];
  /** Cheers switched off: none sent, none received. Missing in an account kept on the device from before (= on). */
  cheersOff?: boolean;
  /** A reminder to take a break after every so many tasks done in a day; null (the default) = none. */
  breakEvery: number | null;
  /** Theme: the font of the text inside the boxes (task notes too); "pixel" (the default) = the pixel font. Missing in an account kept on the device from before. */
  boxFont?: TextFont;
  /** Theme: the font of the Notes page's notes (title and text). */
  notesFont?: TextFont;
  /** Whether the Notes tab (notes of their own, on no task) is shown; off by default. */
  notesTab: boolean;
  /** Whether the News tab (the newspaper) is shown; on by default. Missing in an account kept on the device from before (= on). */
  newsTab?: boolean;
  /** Whether the Stats and Calendar tabs are shown; on by default. Missing in an account kept on the device from before (= on). */
  statsTab?: boolean;
  calendarTab?: boolean;
  /** The character at the top of the user's page as saved; null = the defaults. Read it with normalizeProfile (lib/character/profile.ts). */
  profile: unknown;
  /** The task bar's items in the user's own order, each side of the logo, as saved; null = the default. Read it with resolveTaskBar (lib/taskBar.ts). */
  taskBar: unknown;
  /** The colours picked for the built-in boxes, by box key; null = none picked. Read it with useBoxColors (hooks/useAuth.ts). */
  boxColors: Record<string, string> | null;
  /** Whether the built-in boxes show their colour button; off (the default), they keep the colours picked. */
  boxColorEdit: boolean;
  /** Whether a persistent task's ⋯ menu offers asking for a rating 1–10 on each press (Task.asksRating). Missing in an account kept on the device from before. */
  ratingsOn?: boolean;
  /** The dashboard's deadlines box as saved; null = the defaults. Read it with normalizeDeadlineTable (lib/deadlineTable.ts). Missing in an account kept on the device from before. */
  deadlineTable?: unknown;
  /** Which notifications the account gets, and when, as saved; null = the defaults. Read it with normalizeNotifications (lib/notifySettings.ts). Missing in an account kept on the device from before. */
  notifications?: unknown;
  /** The notes key sealed with the notes passphrase while the Notes page's notes are encrypted (lib/noteCrypto); null = they aren't. Missing in an account kept on the device from before. */
  notesKey?: SealedKey | null;
  /** One of the developers' accounts: its page has the inbox of the suggestion box. */
  isDev: boolean;
  /** When the user's assistant (JacksonBot) last sent its face for its chip; null = none sent, a plain mark. Missing in an account kept on the device from before. */
  helperIconAt?: string | null;
}

/** The character's health (shared/health.ts) as GET /tasks/hp works it out, with the last few hits, newest first. */
export interface Health extends HealthRules {
  off: boolean;
  freezeOff: boolean;
  /** The rest days as saved. */
  rest: RestRange[];
  recent: { day: string; damage: number; title: string; kind: HitKind }[];
}

/** A message from the suggestion box, as a developer's inbox shows it. */
/** A story written for one of the newspaper's story events (news/events/). */
export interface Story {
  id: string;
  title: string;
  /** In the markup of a note. */
  text: string;
  words: number;
  createdAt: string;
  updatedAt: string;
}

/** An event's page: the user's own story, and once the event is closed everyone's, with who wrote them. */
export interface EventStories {
  state: EventState;
  mine: Story | null;
  stories: (Story & { username: string })[];
}

export interface FeedbackLetter {
  id: string;
  /** Who sent it. */
  username: string;
  kind: FeedbackKind;
  subject: string;
  message: string;
  createdAt: string;
}

export interface Goal {
  id: string;
  name: string;
  description: string | null;
  isArchived: boolean;
  createdAt: string;
}

/** A free-form label; like a goal, any task can carry several. */
export interface Tag {
  id: string;
  name: string;
}


/** A user-made folder of top-level tasks. */
export interface List {
  id: string;
  name: string;
  position: number;
  /** Items in a task list add points when done; items in a reward list cost points. */
  kind: ListKind;
  /** What an item is worth unless it has its own amount. */
  defaultPoints: number;
  /** The colour picked for its box, "#rrggbb"; null = the kind's own (blue for tasks, orange for rewards). */
  color: string | null;
  /** Its main tasks when the lists were loaded, those finished long ago too. */
  taskCount: number;
}

/** A tab of the user's own in the task bar: a page of views, copies of boxes that live elsewhere. */
export interface Folder {
  id: string;
  name: string;
  /** The colour of its icon, "#rrggbb"; null = the icon as drawn. */
  color: string | null;
  /** How its page arranges its boxes. */
  layout: DashboardLayout | null;
  /** The boxes it shows, by key: "list:<id>" (the list stays on the Tasks page too) or "stat:<name>" (a box of the stats). */
  views: string[];
}

/** A note of its own, not on any task (the Notes page). */
export interface Note {
  id: string;
  /** May be empty: its box then says "Note". */
  title: string;
  text: string;
  /** The Notes page folder it is in; null = only under "All". */
  noteFolderId: string | null;
  /** Its own font; null (or none, from an older answer) = the one picked for notes. */
  font?: TextFont | null;
  /** Its text size (one of FONT_SIZES); null (or none) = 12, the font's own. */
  fontSize?: number | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

/** A folder for notes only, on the Notes page: a top-level one along the top of the page, a subfolder inside its folder. */
export interface NoteFolder {
  id: string;
  name: string;
  /** The colour of its icon, "#rrggbb"; null = the icon as drawn. */
  color: string | null;
  /** The folder it is in; null = a top-level one. */
  parentId: string | null;
  position: number;
}


export interface Task {
  id: string;
  parentId: string | null;
  /** Set on top-level tasks only; subtasks belong to their parent's list. */
  listId: string | null;
  /** Any task can carry several goals and several tags; both are empty by default. */
  goalIds: string[];
  tagIds: string[];
  title: string;
  notes: string | null;
  startDate: string | null;
  deadlineDate: string | null;
  deadlineType: "hard" | "soft" | null;
  isComplete: boolean;
  completedAt: string | null;
  /** The user's calendar day the task was completed on, "YYYY-MM-DD". */
  completedOn: string | null;
  /** A hand-set amount; null = the list's default (a main task), or what its main task hands down, if anything (a subtask). */
  points: number | null;
  /** Top-level tasks only: subtasks without their own amount are worth what this task is. */
  pointsToSubtasks: boolean;
  /** A habit left out of the Stats page's Habits box and the Consistency stat. */
  hideInStats: boolean;
  /** A persistent task whose presses each ask for a rating 1–10 (TaskPress.rating). Missing in trees kept on the device from before. */
  asksRating?: boolean;
  /** The day it was marked for Today; null = not in Today. */
  todaySince: string | null;
  /** The day of the Week box it is planned for; null = not in it. */
  weekDay: string | null;
  /** Its place on that day of the Week box, apart from its place in its list. */
  weekPosition: number;
  /** Top-level tasks only: done again and again with a button instead of ticked once. */
  isPersistent: boolean;
  /** Not a task: a title and a line between the main tasks of a list. */
  isDivider: boolean;
  /** A persistent task on a schedule: due again every so many units. null = no schedule. */
  repeatEvery: number | null;
  repeatUnit: RepeatUnit;
  /** The next round is counted from the day it was done, instead of keeping to the planned days. */
  repeatAfterDone: boolean;
  /** Keeping to the planned days: every round missed is still to be done, one press each, instead of skipped. */
  repeatMakeUp: boolean;
  /** Rounds moved to another day in the Week box: planned day -> the day it is done on instead. Null = none. */
  roundMoves: Record<string, string> | null;
  /** The day the next round is due, "YYYY-MM-DD"; set while repeatEvery is. */
  nextDue: string | null;
  position: number;
  /** The moment it was written down. */
  createdAt: string;
  /** When the user's assistant (JacksonBot) last added or changed it, and what it did in its own words; null = it didn't, or the user tapped the mark away. */
  jacksonAt?: string | null;
  jacksonNote?: string | null;
}

/** One press of a persistent task's "done it" button. */
export interface TaskPress {
  id: string;
  day: string;
  createdAt: string;
  /** 1–10 on a task that asks for it; null or missing = not rated. */
  rating?: number | null;
}

/** A press as its task's page reads it: with its rating and when it started and ended ("HH:MM", null = not given). */
export interface PressDetail extends TaskPress {
  rating: number | null;
  startTime: string | null;
  endTime: string | null;
}

/** What can be changed on a press after it. */
export type PressEdit = Partial<Pick<PressDetail, "rating" | "startTime" | "endTime">>;

export interface PointsSummary {
  balance: number;
  /** What a task written straight into Today is worth, unless it has its own amount. */
  todayPoints: number;
  /** Newest first. */
  transactions: { id: string; type: "earned" | "redeemed" | "reversal"; amount: number; title: string; createdAt: string }[];
}

/** Where a task stands on one day: Days left / Left / Per day. */
export interface Pace {
  /** Days to work in, the day and the deadline day both counted: 1 on the deadline day, 0 or less after it. */
  daysLeft: number;
  remaining: number;
  /** null = work left but no days left. */
  perDay: number | null;
}

export interface TaskTreeNode extends Task {
  children: TaskTreeNode[];
  descendantCount: number;
  descendantDoneCount: number;
  /** Today's pace, for tasks with a deadline (hard or soft). */
  pace: Pace | null;
  /** What the task is worth right now; 0 = nothing, as for a subtask that was given no points. */
  value: number;
  /** Whether that is earned or spent: the kind of the list its main task is in. */
  valueKind: ListKind;
  /** Presses of a persistent task, oldest first: those since yesterday, or of the day that was asked for. */
  completions: TaskPress[];
}

/** A task the search found. */
export interface SearchResult extends Pick<Task, "id" | "title" | "isComplete" | "completedOn" | "isPersistent"> {
  /** Titles of the tasks it sits under, outermost first; empty for a main task. */
  path: string[];
  /** The ids of those same tasks: what has to be unfolded for it to show. */
  pathIds: string[];
  /** The list its main task is in; null for one that lives only in Today. */
  listId: string | null;
}

/** A few days of the Done page, newest first. */
export interface DonePage {
  /** The days in it, on each of which something was ticked. */
  days: string[];
  /** The whole trees holding what was ticked on those days. */
  tasks: TaskTreeNode[];
  /** What to ask the days after these with; null = there are none. */
  next: string | null;
}

/** A task as the server hands it to the stats: every task there is, each cut down to what they count with. */
export type StatRow = Pick<
  Task,
  | "id"
  | "parentId"
  | "listId"
  | "title"
  | "startDate"
  | "deadlineDate"
  | "deadlineType"
  | "isComplete"
  | "completedOn"
  | "isPersistent"
  | "repeatEvery"
  | "repeatUnit"
  | "hideInStats"
  | "asksRating"
  | "createdAt"
  | "goalIds"
  | "tagIds"
> & {
  /** The moment it was ticked; null while it is open. */
  completedAt: string | null;
  /** The day of each press of a persistent task. */
  pressDays: string[];
  /** The moment of each of those presses, in the same order. */
  pressTimes: string[];
  /** The rating 1–10 of each of those presses (null = none), on a task that asks for one; missing from before. */
  pressRatings?: (number | null)[];
  /** The ticks of rounds gone by, taken off a persistent task's subtask by the next round: still done. */
  roundTicks?: { day: string; at: string }[];
  /** What is left of a task finished more than DONE_KEPT_DAYS ago: counted as it was, with no title or page. */
  archived?: true;
};

export interface CountdownRow extends Pace {
  date: string;
  doneThatDay: number;
}

export interface Countdown {
  totalTasks: number;
  startDate: string;
  deadlineDate: string;
  today: string;
  rows: CountdownRow[];
}

export interface PressureItem extends Pace {
  taskId: string;
  title: string;
  deadlineDate: string;
}

export interface PressureSummary {
  totalOutstanding: number;
  perDayToday: number;
  items: PressureItem[];
}

/** One deadline's own numbers on one day of the dashboard's table; perDay null = overdue (work left, no days left). */
export interface DeadlinePace {
  remaining: number;
  perDay: number | null;
}

export type CombinedItem = { taskId: string; title: string; deadlineDate: string; deadlineType: "hard" | "soft" };

export interface CombinedRow {
  date: string;
  doneThatDay: number;
  remaining: number;
  /** Sum of each deadline's pace; overdue work counts in full. */
  perDay: number;
  overdue: boolean;
  /** Each deadline's own pace, in the order of `items`; null while it isn't running that day. */
  paces: (DeadlinePace | null)[];
}

/** The dashboard's table: every deadline, hard and soft (unless left out), added up day by day. */
export interface CombinedCountdown {
  today: string;
  totalTasks: number;
  /** Soonest deadline first. */
  items: CombinedItem[];
  rows: CombinedRow[];
}

/** A group the user is in by their username: their own page's link, and whom they draw once names are drawn. */
export interface SantaJoined {
  memberId: string;
  name: string;
  token: string;
  /** The organizer's name in the group. */
  organizer: string | null;
  /** The user's own group. */
  own: boolean;
  assignedAt: string | null;
  draws: string | null;
}

export interface SantaMember {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  token: string;
  isOrganizer: boolean;
  hasWishlist: boolean;
  /** Set by the organizer: whom they will draw (null = anyone). */
  pairedId: string | null;
  /** Set by the organizer: whom they won't draw. */
  excludes: string[];
}

/** The organizer's page: never who draws whom. */
export interface SantaGroup {
  id: string;
  code: string;
  assignedAt: string | null;
  /** Whether members may ask to draw someone by their wishlist. */
  wishPicks: boolean;
  /** What they give each other, one or more. */
  gifts: SantaGift[];
  /** Whether members write wishlists at all. */
  wishlists: boolean;
  members: SantaMember[];
}

/**
 * Someone else's wishlist on a member's page, with no name. `id`: its key on this page, to ask to draw it by (before the
 * draw); `mine`: the one they asked for; `taken`: someone else asked for it first.
 */
export interface SantaOther {
  id: string;
  wishlist: string;
  mine: boolean;
  taken: boolean;
}

/** A member's own page, opened by their link. */
export interface SantaPage {
  /** wishPicks: the organizer lets members ask to draw a wishlist; gifts: what they give; wishlists: off, none is shown or written. */
  group: { assignedAt: string | null; wishPicks: boolean; gifts: SantaGift[]; wishlists: boolean };
  /** onAccount: on someone's Donegeon profile (by username). wants: the wishlist they asked to draw (it may be empty now). */
  me: { name: string; wishlist: string; onAccount: boolean; wants: { wishlist: string; taken: boolean } | null };
  /** before: their wishlist as last seen here, when they have changed it since ("" = they had none). */
  draws: { name: string; wishlist: string; before?: string } | null;
  /** Everyone else's wishlist, with no names. */
  others: SantaOther[];
}
