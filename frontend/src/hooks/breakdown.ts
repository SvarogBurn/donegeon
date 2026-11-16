import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { suggestBreakdown } from "../api/breakdown";
import { openBreakdown } from "../lib/breakdown";
import { newId } from "../lib/offline/changes";
import { findNode } from "../lib/optimisticToggle";
import type { TaskTreeNode } from "../types";
import { useChange } from "./mutations";
import { TASKS } from "./queryKeys";

/** Steps suggested for a task. Nothing is saved: a call made again replaces the one before (only the last one's answer is heard). */
export const useSuggestBreakdown = () => useMutation({ mutationFn: suggestBreakdown });

/**
 * Adds the steps kept as subtasks of the task, in their order, after the subtasks it has. Each is an ordinary new task
 * (shown at once, works offline); the titles go in as written, shortcuts and all left as text.
 */
export function useAddSteps() {
  const queryClient = useQueryClient();
  const { mutate } = useChange("add");
  return useCallback(
    (taskId: string, titles: string[]) => {
      const parent = findNode(queryClient.getQueryData<TaskTreeNode[]>(TASKS) ?? [], taskId);
      const before = parent?.children ?? [];
      let after = before.at(-1)?.id ?? null;
      titles.forEach((title, i) => {
        const id = newId();
        mutate({ tags: [], goals: [], task: { id, title, parentId: taskId, listId: null, index: before.length + i, after } });
        after = id;
      });
    },
    [queryClient, mutate],
  );
}

/** Opens the breakdown panel for a task there is (the ⋯ menu's "Break it down"). */
export function useOpenBreakdown() {
  const queryClient = useQueryClient();
  return useCallback(
    (node: TaskTreeNode) => {
      const parent = node.parentId ? findNode(queryClient.getQueryData<TaskTreeNode[]>(TASKS) ?? [], node.parentId) : null;
      openBreakdown({ taskId: node.id, title: node.title, notes: node.notes ?? undefined, parent: parent?.title, existing: node.children.map((child) => child.title) });
    },
    [queryClient],
  );
}
