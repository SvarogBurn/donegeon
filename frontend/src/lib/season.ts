import { calmIn } from "./bigMoment";

/**
 * Winter decorations: every year from 1 December to 9 January the app dresses up for winter and Christmas (snow, a
 * garland, festive confetti…), then goes back to its own look by itself. One switch in Settings › Theme and design turns
 * them off (`profile.winterOff`); Distraction free takes them off too. On the page as html[data-winter] (AppShell),
 * which components/Winter/winter.css decorates from.
 */

/** Whether a day (YYYY-MM-DD) is in the winter season: 1 December to 9 January, both in. */
export function isWinter(day: string): boolean {
  const [, month, date] = day.split("-").map(Number);
  return month === 12 || (month === 1 && date <= 9);
}

/** Whether the winter decorations are switched off in the profile. */
export const winterOffIn = (profile: unknown) => ((profile ?? {}) as { winterOff?: unknown }).winterOff === true;

/** Whether the winter decorations show on a day: in season, not switched off, and not in Distraction free. */
export const winterShown = (day: string, profile: unknown) => isWinter(day) && !winterOffIn(profile) && !calmIn(profile);

/** Whether they are on the page now (html[data-winter], set by AppShell): for what is drawn outside React, like the confetti. */
export const winterOnPage = () => typeof document !== "undefined" && "winter" in document.documentElement.dataset;
