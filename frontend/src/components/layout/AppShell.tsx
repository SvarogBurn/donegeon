import { useEffect } from "react";
import { Navigate, Outlet } from "react-router";
import type { TextFont } from "../../types";
import { useNotesKeyCheck } from "../../hooks/notesKey";
import { useMe, useWinter } from "../../hooks/useAuth";
import { calmIn } from "../../lib/bigMoment";
import { BACKGROUNDS, backgroundIn, barsIn, boxesIn, calmLook, themeOf, type BackgroundId, type BarFillId } from "../../lib/backgrounds";
import { FONT_STACKS, textFont } from "../../lib/fonts";
import { useOnline } from "../../lib/offline/online";
import { useAppLayout } from "../../lib/standalone";
import { BigMoment } from "../BigMoment";
import { BreakdownPanel } from "../BreakdownPanel";
import { BreakReminder } from "../BreakReminder";
import { KeyCursor } from "../KeyCursor";
import { NotificationPlanner } from "../Notifications/NotificationPlanner";
import { CardPublisher } from "../People/CardPublisher";
import { RefusalPopup } from "../RefusalPopup";
import { RatePopup } from "../TaskTree/RatePopup";
import { TapTips } from "../TapTips";
import { PageSnow } from "../Winter/Winter";
import { LearnHints } from "../Tutorial/Learn";
import { Tutorial } from "../Tutorial/Tutorial";
import { NavBar } from "./NavBar";
import { MusicUnlocks } from "../Music/MusicUnlocks";

/**
 * One of the account's fonts on the page: data-box-font / data-notes-font says which (none: the pixel font), and
 * --box-font / --notes-font holds it.
 */
function useTextFont(setting: "boxFont" | "notesFont", font: TextFont) {
  useEffect(() => {
    if (font === "pixel") return;
    const html = document.documentElement;
    const property = setting === "boxFont" ? "--box-font" : "--notes-font";
    html.dataset[setting] = font;
    html.style.setProperty(property, FONT_STACKS[font]);
    return () => {
      delete html.dataset[setting];
      html.style.removeProperty(property);
    };
  }, [setting, font]);
}

/**
 * The account's background, task bars and boxes on the page (lib/backgrounds.ts, index.css): data-background says which
 * background (none: the theme's), --page-bg holds a picture, data-theme the theme White or Black forces (the phone's
 * bars, theme-color, in its colour too), data-bars the bars' and data-boxes the boxes' (their own theme: useBarTheme,
 * useBoxTheme).
 */
function usePageLook(id: BackgroundId, bars: BarFillId, boxes: BarFillId) {
  useEffect(() => {
    if (id === "default") return;
    const html = document.documentElement;
    const background = BACKGROUNDS.find((b) => b.value === id)!;
    const theme = themeOf(background);
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map((meta) => meta.content);
    html.dataset.background = id;
    if ("image" in background) html.style.setProperty("--page-bg", `url("${background.image}")`);
    if (theme) html.dataset.theme = theme;
    if ("color" in background) for (const meta of metas) meta.content = background.color;
    return () => {
      delete html.dataset.background;
      delete html.dataset.theme;
      html.style.removeProperty("--page-bg");
      metas.forEach((meta, i) => (meta.content = before[i]));
    };
  }, [id]);
  useEffect(() => {
    if (bars === "default") return;
    const html = document.documentElement;
    html.dataset.bars = bars;
    return () => {
      delete html.dataset.bars;
    };
  }, [bars]);
  useEffect(() => {
    if (boxes === "default") return;
    const html = document.documentElement;
    html.dataset.boxes = boxes;
    return () => {
      delete html.dataset.boxes;
    };
  }, [boxes]);
}

/** Distraction free on the page, as data-calm, for what index.css stills then (the tutorial's nudging arrow, the news paper's lift). */
function useCalmPage(calm: boolean) {
  useEffect(() => {
    if (!calm) return;
    const html = document.documentElement;
    html.dataset.calm = "";
    return () => {
      delete html.dataset.calm;
    };
  }, [calm]);
}

/** The winter decorations (lib/season.ts: 1 December to 9 January) on the page, as data-winter, which components/Winter/winter.css decorates from. */
function useWinterPage(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const html = document.documentElement;
    html.dataset.winter = "";
    return () => {
      delete html.dataset.winter;
    };
  }, [on]);
}

/** Wraps every logged-in page; sends anonymous visitors to /login. */
export function AppShell() {
  const { user, isLoading, error } = useMe();
  const online = useOnline();
  const usesAppLayout = useAppLayout();
  // Distraction free puts the simple font in the pixel one's place, and the theme's own for a picture or a see-through fill; the settings stay as saved.
  const calm = calmIn(user?.profile);
  const calmFont = (font: TextFont) => (calm && font === "pixel" ? "plain" : font);
  const look = [backgroundIn(user?.profile), barsIn(user?.profile), boxesIn(user?.profile)] as const;
  // The account's fonts, on the page itself so that popups drawn outside the shell follow them too (see index.css).
  useTextFont("boxFont", calmFont(textFont(user?.boxFont)));
  useTextFont("notesFont", calmFont(textFont(user?.notesFont)));
  usePageLook(...(calm ? calmLook(...look) : look));
  useCalmPage(calm);
  useWinterPage(useWinter());
  useNotesKeyCheck();

  if (isLoading && !online) return <p className="p-8 text-center text-sm text-stone-500">You're offline, and nothing was kept on this device yet.</p>;
  if (isLoading) return <p className="p-8 text-center text-sm text-stone-500" data-loading="app">Loading…</p>;
  // An account kept on the phone still shows when the server can't be asked about it.
  if (error && !user) return <p className="p-8 text-center text-sm text-red-600">Can't reach the server: {error.message}</p>;
  if (!user) return <Navigate to="/login" replace />;

  return (
    <>
      <PageSnow />
      {/* The bottom padding is the room the task bar covers (--bar-h, set by NavBar); installed, the top strip's too (--top-h),
          and the "+" standing up out of the bottom bar (24px, PLUS_ABOVE in AppBars; inside it in Distraction free). */}
      <main className={`px-4 ${usesAppLayout ? `pt-[calc(var(--top-h,4rem)+1rem)] ${calm ? "pb-[calc(var(--bar-h,5rem)+1.5rem)]" : "pb-[calc(var(--bar-h,5rem)+24px+1.5rem)]"}` : "pt-6 pb-[calc(var(--bar-h,5rem)+1.5rem)]"}`}>
        <Outlet />
      </main>
      <NavBar user={user} />
      <Tutorial user={user} />
      <RefusalPopup />
      <RatePopup />
      <BreakdownPanel />
      <TapTips />
      <KeyCursor />
      <LearnHints />
      <BigMoment />
      <BreakReminder />
      <NotificationPlanner />
      <CardPublisher user={user} />
      <MusicUnlocks user={user} />
    </>
  );
}
