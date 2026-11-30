import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clearJacksonMark } from "../../api/tasks";
import { TASKS } from "../../hooks/queryKeys";
import { useMe } from "../../hooks/useAuth";
import type { Task } from "../../types";

/**
 * The face of the user's assistant (JacksonBot, on their phone) on a task it added or changed through the API with
 * their login. Hovering or tapping it says what it did; the × takes the mark away. Gone once the task is ticked. The
 * face is the picture its app sent (only this account sees it); without one, a "J".
 */
export function JacksonChip({ task }: { task: Pick<Task, "id" | "isComplete" | "jacksonAt" | "jacksonNote"> }) {
  const { user } = useMe();
  const queryClient = useQueryClient();
  const clear = useMutation({
    mutationFn: () => clearJacksonMark(task.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: TASKS }),
  });
  if (!task.jacksonAt || task.isComplete || clear.isPending || clear.isSuccess) return null;
  const said = `Jackson ${task.jacksonNote ?? "changed this"}`;
  const face = user?.helperIconAt ? `/api/auth/me/helper-icon?v=${encodeURIComponent(user.helperIconAt)}` : null;
  return (
    <span className="pixel-chip inline-flex items-center gap-1 bg-red-50 py-0.5 pl-1 pr-1.5 text-xs text-red-800 dark:bg-red-950 dark:text-red-200" data-jackson>
      <span className="inline-flex items-center" data-tip title={said} aria-label={said} role="img">
        {face ? <img src={face} alt="" width={16} height={16} style={{ imageRendering: "pixelated" }} /> : <span className="font-bold">J</span>}
      </span>
      <button
        type="button"
        className="btn-quiet leading-none"
        aria-label="Take Jackson's mark off"
        title="Seen: take the mark off"
        onClick={(e) => {
          e.stopPropagation();
          clear.mutate();
        }}
      >
        ×
      </button>
    </span>
  );
}
