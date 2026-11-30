import type { TaskTreeNode } from "../types";

/** A big task: a hard deadline and at least two subtasks. */
export function isBigTask(node: Pick<TaskTreeNode, "deadlineType" | "deadlineDate" | "children">) {
  return node.deadlineType === "hard" && Boolean(node.deadlineDate) && node.children.length >= 2;
}

/** The same for a task done again and again: persistent, with at least two subtasks. */
export function isBigHabit(node: Pick<TaskTreeNode, "isPersistent" | "children">) {
  return node.isPersistent && node.children.length >= 2;
}

type PageNode = Pick<TaskTreeNode, "deadlineType" | "deadlineDate" | "isPersistent" | "children" | "notes" | "asksRating">;

/** Tasks with their own page: big tasks and big habits, tasks with a note, and habits that ask for a rating (their presses are listed there). */
export function hasTaskPage(node: PageNode) {
  return isBigTask(node) || isBigHabit(node) || Boolean(node.notes) || (node.isPersistent && Boolean(node.asksRating));
}

/** Any deadline, hard or soft, opens its page from the deadline boxes too, to be edited there; its row in a list still goes by hasTaskPage. */
export function hasDeadlinePage(node: PageNode) {
  return hasTaskPage(node) || Boolean(node.deadlineDate);
}
