import { useEffect, useState } from "react";
import { useEditPress, useTaskPresses } from "../../hooks/tasks";
import { formatDay, pad2 } from "../../lib/dates";
import { plainFirstLine } from "../../lib/markup";
import type { PressDetail, TaskTreeNode } from "../../types";
import { StatFrame } from "../Stats/boxes/common";
import { Empty, RatingLine } from "../Stats/charts";

/** How many presses the list shows at first, and how many more each "Show more" adds. */
const SHOWN = 30;
/** How many of the last rated presses the line goes through. */
const IN_CHART = 60;

const FIELD = "border-2 border-stone-300 bg-white px-1 py-0.5 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100";

const clock = (at: string) => {
  const date = new Date(at);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
};

/** A start or end time, saved when the field is left (a time picker changes it a part at a time); emptied = none. */
function TimeField({ value, onSave, label, name }: { value: string | null; onSave: (time: string | null) => void; label: string; name: string }) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);
  const save = () => {
    const next = text === "" ? null : text;
    if (next !== value) onSave(next);
  };
  return <input type="time" className={FIELD} value={text} onChange={(e) => setText(e.target.value)} onBlur={save} aria-label={label} data-press-time={name} />;
}

function PressRow({ press, onEdit }: { press: PressDetail; onEdit: (changes: Partial<PressDetail>) => void }) {
  const day = formatDay(press.day, true);
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1" data-press-row={press.id}>
      <span className="w-32 shrink-0" title={`Pressed at ${clock(press.createdAt)}`}>
        {day} <span className="text-stone-500">{clock(press.createdAt)}</span>
      </span>
      <select className={FIELD} value={press.rating ?? ""} onChange={(e) => onEdit({ rating: e.target.value === "" ? null : Number(e.target.value) })} aria-label={`Rating on ${day}, 1 the least`} data-press-rating-field>
        <option value="">–</option>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((rating) => (
          <option key={rating} value={rating}>
            {rating}
          </option>
        ))}
      </select>
      <span className="flex items-center gap-1">
        <TimeField value={press.startTime} onSave={(startTime) => onEdit({ startTime })} label={`Started on ${day}`} name="start" />
        <span aria-hidden>–</span>
        <TimeField value={press.endTime} onSave={(endTime) => onEdit({ endTime })} label={`Ended on ${day}`} name="end" />
      </span>
    </li>
  );
}

/**
 * On the page of a persistent task that asks for a rating (Task.asksRating): the ratings as a line, then every press,
 * newest first, with its rating and when it started and ended, each changed in place (offline too: the editPress change).
 * Its words are drafts.
 */
export function PressLog({ node }: { node: TaskTreeNode }) {
  const { data } = useTaskPresses(node.id);
  const { mutate: editPress } = useEditPress();
  const [shown, setShown] = useState(SHOWN);
  const presses = data?.presses ?? [];
  if (!node.asksRating && !presses.some((press) => press.rating !== null)) return null;
  const newestFirst = [...presses].reverse();
  const rated = presses.filter((press): press is PressDetail & { rating: number } => press.rating !== null).slice(-IN_CHART);
  const name = plainFirstLine(node.title);

  return (
    <StatFrame title="Intensity" color="#c8423b" aria-label="Intensity" className="min-w-0">
      <div className="space-y-3 text-xs tabular-nums" data-press-log>
        {rated.length > 0 ? (
          <RatingLine
            points={rated.map((press) => ({ rating: press.rating, title: `${formatDay(press.day, true)} ${clock(press.createdAt)}: ${press.rating}` }))}
            label={`${name}: the last ${rated.length} ratings, 1 to 10, oldest first`}
          />
        ) : (
          <Empty>No ratings yet.</Empty>
        )}
        {presses.length > 0 && (
          <ul className="divide-y divide-stone-200 dark:divide-stone-800" aria-label={`Every time "${name}" was pressed, newest first`}>
            {newestFirst.slice(0, shown).map((press) => (
              <PressRow key={press.id} press={press} onEdit={(changes) => editPress({ id: node.id, completionId: press.id, changes })} />
            ))}
          </ul>
        )}
        {presses.length > shown && (
          <button type="button" className="btn-quiet underline" onClick={() => setShown(shown + SHOWN)}>
            Show more ({presses.length - shown} older)
          </button>
        )}
      </div>
    </StatFrame>
  );
}
