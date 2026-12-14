/** Numbers the server and the app must agree on. */

/** The most an amount (a task's, a list's, Today's, the user's cap) can be set to. */
export const MAX_POINTS = 1_000_000_000;

/** What a task written straight into Today earns until the user sets another amount (User.todayPoints's default). */
export const DEFAULT_TODAY_POINTS = 2;

/** How long the page offers to undo a delete, a tick that hides a task, or a press. */
export const UNDO_WINDOW_MS = 10_000;

/**
 * How long a deleted task, list or note can still be brought back: a little past the page's undo, so an undo on a
 * slow connection still arrives in time. After that it is removed for good.
 */
export const RESTORABLE_MS = 60_000;

/** A ticked task stays in its list this long, shown as done so it can still be taken back; after that only the Done page has it. */
export const KEPT_WHEN_DONE_MS = 24 * 60 * 60 * 1000;

/**
 * The hours a reminder or notice can be set for, "HH:MM" on the user's clock: the server is kept awake only then
 * (a health check every 15 minutes from 07:00 to 22:00), and asleep it sends nothing.
 */
export const NOTIFY_FROM = "07:00";
export const NOTIFY_TO = "22:00";

/**
 * The start of a note's title or text sealed on the user's devices (Settings › Theme and design › Encrypt notes,
 * frontend/src/lib/noteCrypto.ts): base64 the server can't read follows it.
 */
export const SEALED_PREFIX = "sealed:v1:";
/**
 * Sent by every request of an app that opens sealed notes. An older one (a device still on a build from before) would
 * show the sealed words as they are and save them back as text: while the notes are encrypted, the server refuses it.
 */
export const OPENS_SEALED_HEADER = "X-Opens-Sealed";

/** The most reminders an account can have, and times a reminder can come in a day. */
export const MAX_REMINDERS = 50;
export const MAX_REMINDER_TIMES = 12;

/**
 * The first day the character can lose health (shared/health.ts): deadlines and rounds missed before it cost nothing,
 * so what was already overdue when health came in doesn't knock anyone out.
 */
export const HEALTH_SINCE = "2026-10-30";

/** What a cheer can say: picked, not typed, so there is nothing to moderate. */
export const CHEER_LINES = ["Keep going!", "Well done!", "You've got this!", "Nice streak!",
    "You avoided the dragon by a hair, you licky bastard!", "Spirit inside your pc is cheering for you!", "Pick up the sword and keep moving", 
    "Your magic is still inside you... or was that me?", "We are always more afraid than we wish to be, but we can always be braver than we expect.", "The dragon is not as scary as it seems", 
    "Dance a little bit in the morning", "Do fairies have tails or not? Are fairies even real? It's an eternal mystery, and thus an eternal adventure."
] as const;
export type CheerLine = (typeof CHEER_LINES)[number];
/** The longest a cheer's face can be, as a data URL: a push holds about 4 KB in all, the rest of a cheer about 300 bytes, and the largest face drawn 2.7 KB. */
export const FACE_ICON_MAX = 3400;
/** The longest the assistant's face (JacksonBot's chip on the tasks it changed) can be, as a PNG data URL: a small pixel picture. */
export const HELPER_ICON_MAX = 60_000;

/**
 * What a Secret Santa group gives each other, any of them (the organizer's pick, at least one): a drawing, a little
 * story written, a gift bought. A group made before there was a pick draws.
 */
export const SANTA_GIFTS = ["draw", "write", "buy"] as const;
export type SantaGift = (typeof SANTA_GIFTS)[number];

/**
 * How long a finished main task stays a task (on the Done page, in the search and the calendar) for an account with
 * User.deleteOldDone on (the default). After that it and its subtasks are swapped for DoneRecords, which keep only what
 * the stats and the level count with (backend/src/lib/archive.ts).
 */
export const DONE_KEPT_DAYS = 90;

/**
 * The most rows of each kind an account can have (live ones; a deleted row stops counting once it is deleted). The
 * tasks count the finished ones too, or creating and ticking would get round it.
 */
export const LIMITS = {
  task: 50_000,
  note: 5_000,
  noteFolder: 500,
  list: 500,
  folder: 100,
  goal: 500,
  tag: 500,
} as const;
export type LimitKind = keyof typeof LIMITS;

/** The most letters to the developers a user can send in a day: each is 1 exp, so this guards the level too. */
export const FEEDBACK_PER_DAY = 10;
