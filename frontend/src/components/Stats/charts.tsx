import type { ReactNode } from "react";
import { formatDay } from "../../lib/dates";
import { heatCap, heatLevel, type FlowWeek } from "../../lib/stats";

// The stats page's charts. Colours come from the --chart, --heat and --series variables in index.css.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const Empty = ({ children }: { children: ReactNode }) => <p className="text-sm text-stone-500">{children}</p>;

/** A line of small print under a chart: what it counts. */
export const Note = ({ children }: { children: ReactNode }) => <p className="text-xs text-stone-500">{children}</p>;

export interface BarRow {
  label: string;
  value: number;
  /** Shown at the right instead of the plain value. */
  text?: string;
  color?: string;
}

/** Horizontal bars, one per row, measured against the longest. */
export function Bars({ rows, "aria-label": label }: { rows: BarRow[]; "aria-label": string }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1 text-xs tabular-nums" aria-label={label}>
      {rows.map((row) => (
        <li key={row.label} className="contents" data-bar={row.label} data-value={row.value} title={`${row.label}: ${row.text ?? row.value}`}>
          <span className="max-w-40 truncate">{row.label}</span>
          <span className="h-3" style={{ backgroundColor: "var(--chart-track)" }}>
            <span className="block h-full" style={{ width: `${(row.value / max) * 100}%`, backgroundColor: row.color ?? "var(--chart)" }} />
          </span>
          <span className="text-right">{row.text ?? row.value}</span>
        </li>
      ))}
    </ul>
  );
}

function HeatLegend() {
  return (
    <p className="flex items-center justify-end gap-[2px] text-xs text-stone-500" aria-hidden>
      <span className="mr-1">Less</span>
      {[0, 1, 2, 3, 4].map((level) => (
        <span key={level} className="size-[10px]" style={{ backgroundColor: `var(--heat-${level})` }} />
      ))}
      <span className="ml-1">More</span>
    </p>
  );
}

/**
 * A dot per day, a column per week, the newest week at the right: the more
 * done that day, the stronger the dot. When the box is too narrow for every
 * week, the oldest ones are cut off at the left. `bare`: only the dots, for a small copy. `ratings`: a task that asks for
 * a rating 1–10 (Task.asksRating) colours its days by the day's highest rating instead of by the count (see ratingColor).
 */
export function CalendarDots({ weeks, bare = false, label = "Tasks done per day over the last year", ratings }: { weeks: { day: string; count: number | null }[][]; bare?: boolean; label?: string; ratings?: Map<string, number> }) {
  const cap = heatCap(weeks.flat().map((cell) => cell.count ?? 0));
  const colorOf = (day: string, count: number) => (ratings && count > 0 ? ratingColor(ratings.get(day)) : `var(--heat-${heatLevel(count, cap)})`);
  const titleOf = (day: string, count: number) => {
    const rating = ratings?.get(day);
    return `${formatDay(day, true)}/${day.slice(0, 4)}: ${count} done${ratings && count > 0 ? (rating ? `, at worst ${rating} of 10` : ", not rated") : ""}`;
  };
  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        {!bare && (
          <div className="flex flex-none flex-col gap-[2px] pt-[14px] text-[8px] leading-[10px] text-stone-500" aria-hidden>
            {["M", "", "W", "", "F", "", "S"].map((name, i) => (
              <span key={i} className="h-[10px]">
                {name}
              </span>
            ))}
          </div>
        )}
        <div className="flex min-w-0 flex-1 justify-end gap-[2px] overflow-hidden" role="img" aria-label={label}>
          {weeks.map((week, w) => {
            const month = week[0].day.slice(5, 7);
            const startsMonth = w > 0 && weeks[w - 1][0].day.slice(5, 7) !== month;
            return (
              <div key={week[0].day} className="flex flex-none flex-col gap-[2px]">
                {!bare && (
                  <span className="h-[12px] w-[10px] text-[8px] leading-[12px] whitespace-nowrap text-stone-500">
                    {startsMonth ? MONTHS[Number(month) - 1] : ""}
                  </span>
                )}
                {week.map(({ day, count }) =>
                  count === null ? (
                    <span key={day} className="size-[10px]" />
                  ) : (
                    <span
                      key={day}
                      className="size-[10px]"
                      data-day={day}
                      data-count={count}
                      data-rating={ratings?.get(day)}
                      style={{ backgroundColor: colorOf(day, count) }}
                      title={titleOf(day, count)}
                    />
                  ),
                )}
              </div>
            );
          })}
        </div>
      </div>
      {!bare && <HeatLegend />}
    </div>
  );
}

/** A rating's dot: 1 the palest of the chart's colour, 10 all of it; a day pressed but not rated is grey. */
export const ratingColor = (rating: number | undefined) => (rating ? `color-mix(in srgb, var(--chart) ${10 + rating * 9}%, var(--chart-track))` : "#a8a29e");

/** Under dots coloured by rating: 1 to 10, and the grey of a day not rated. */
export function RatingLegend() {
  return (
    <p className="flex items-center justify-end gap-[2px] text-xs text-stone-500" aria-hidden data-rating-legend>
      <span className="mr-1">1</span>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((rating) => (
        <span key={rating} className="size-[10px]" style={{ backgroundColor: ratingColor(rating) }} />
      ))}
      <span className="ml-1">10</span>
      <span className="ml-2 size-[10px]" style={{ backgroundColor: ratingColor(undefined) }} />
      <span className="ml-1">not rated</span>
    </p>
  );
}

/**
 * Two columns per week, the newest at the right: what was written down beside what was done. Where the
 * first is the taller one the pile grew that week. The week still running is paler: it isn't over yet.
 */
export function PairColumns({ weeks }: { weeks: FlowWeek[] }) {
  const max = Math.max(1, ...weeks.flatMap((week) => [week.written, week.done]));
  const column = (value: number, color: string) => <span className="min-w-0 flex-1" style={{ height: `${(value / max) * 100}%`, minHeight: value > 0 ? 2 : 0, backgroundColor: color }} />;
  return (
    <div className="space-y-1 text-xs text-stone-500 tabular-nums">
      <div className="grid grid-cols-[auto_1fr] gap-x-2">
        <div className="flex flex-col justify-between text-right">
          <span>{max}</span>
          <span>0</span>
        </div>
        <ul className="flex h-24 items-end gap-[6px] border-b-2" style={{ borderColor: "var(--chart-track)" }} aria-label="Written down and done per week">
          {weeks.map((week) => (
            <li
              key={week.monday}
              className={`flex h-full min-w-0 flex-1 items-end gap-[2px] ${week.isPartial ? "opacity-50" : ""}`}
              data-flow-week={week.monday}
              data-written={week.written}
              data-done={week.done}
              title={`Week of ${formatDay(week.monday)}${week.isPartial ? " (so far)" : ""}: ${week.written} written down, ${week.done} done, ${week.open} open at its end`}
            >
              {column(week.written, "var(--series-other)")}
              {column(week.done, "var(--chart)")}
            </li>
          ))}
        </ul>
        <span />
        <div className="flex justify-between">
          <span>{formatDay(weeks[0].monday)}</span>
          <span>this week</span>
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-stone-900 dark:text-stone-100">
        {[
          ["Written down", "var(--series-other)"],
          ["Done", "var(--chart)"],
        ].map(([name, color]) => (
          <li key={name} className="flex items-center gap-1">
            <span className="size-[10px] flex-none" style={{ backgroundColor: color }} aria-hidden />
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Ratings 1–10 in the order they were given, oldest at the left: a line through them, a square on each, and lines at
 * 1, 5 and 10. Spaced by press, not by day, so a day of many presses doesn't squeeze them together (a task's page, PressLog).
 */
export function RatingLine({ points, label }: { points: { rating: number; title: string }[]; label: string }) {
  const width = 300;
  const height = 100;
  const pad = 6;
  const x = (i: number) => (points.length === 1 ? width / 2 : pad + (i * (width - 2 * pad)) / (points.length - 1));
  const y = (rating: number) => height - pad - ((rating - 1) * (height - 2 * pad)) / 9;
  return (
    <div className="flex gap-1 text-[10px] tabular-nums text-stone-500" data-rating-line={points.map((point) => point.rating).join(",")}>
      <div className="flex flex-col justify-between py-0.5 text-right" aria-hidden>
        <span>10</span>
        <span>5</span>
        <span>1</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-24 min-w-0 flex-1" role="img" aria-label={label}>
        {[1, 5, 10].map((line) => (
          <line key={line} x1={0} x2={width} y1={y(line)} y2={y(line)} stroke="var(--chart-track)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        <polyline points={points.map((point, i) => `${x(i)},${y(point.rating)}`).join(" ")} fill="none" stroke="var(--chart)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        {points.map((point, i) => (
          <rect key={i} x={x(i) - 2.5} y={y(point.rating) - 2.5} width={5} height={5} fill="var(--chart)">
            <title>{point.title}</title>
          </rect>
        ))}
      </svg>
    </div>
  );
}
