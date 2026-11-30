export const TASKS = ["tasks"];
// What was done before yesterday is loaded apart from the task trees. These sit under their key, so whatever refreshes the trees refreshes them.
export const DONE = [...TASKS, "done"];
export const STATS = [...TASKS, "stats"];
// The same rows for the calendar's days gone by, kept apart and not under the tasks' key: they are every task there is,
// the biggest answer, and a change made today doesn't change those days. A task change only marks them out of date
// (refresh in lib/offline/changes), so they are asked for again when the calendar is next opened or the page comes back.
export const PAST_DONE = ["pastDone"];
export const GOALS = ["goals"];
export const TAGS = ["tags"];
export const LISTS = ["lists"];
export const FOLDERS = ["folders"];
// The free-standing notes and the Notes page's folders, in one answer.
export const NOTES = ["notes"];
export const COUNTDOWN = ["countdown"];
export const PRESSURE = ["pressure"];
export const POINTS = ["points"];
// Other people: your friends' cards, what is waiting in the bell, who you blocked. Never kept on the
// device (main.tsx), so an ex-friend's card isn't either.
export const PEOPLE = ["people"];
export const LAYOUT = ["layout"];
// Any change to a task can change the countdown tables, the dashboard totals, the point balance, and how many tasks a
// list holds (which decides whether deleting it asks first).
export const TASK_DATA = [TASKS, COUNTDOWN, PRESSURE, POINTS, LISTS];
// A story event's page (+ the event's id): the user's story, and everyone's once it is closed.
export const STORIES = ["stories"];
// The developers' inbox of letters from the suggestion box.
export const FEEDBACK = ["feedback"];
/** Under FEEDBACK, so a letter sent refreshes both. */
export const FEEDBACK_SENT = ["feedback", "sent"];
// Secret Santa: the user's groups, one group's page (+ "group", id), a member's own page (+ "me", token), a group's link (+ "code").
export const SANTA = ["santa"];
