import { useIsMutating } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CHANGES_SCOPE } from "../lib/offline/changes";
import { useOnline } from "../lib/offline/online";
import { dismissFailure, getServerStatus, onServerStatus, tryAgain as tryAgainNow } from "../lib/serverStatus";

/** Saving shows only when it takes this long: an ordinary click is saved before anyone could read it. */
const SAVING_NOTICE_MS = 1500;

const changes = (n: number) => (n === 1 ? "1 change" : `${n} changes`);

/** The notices that come and go with the server's state; its X puts one away until it next comes. */
type NoticeKey = "offline" | "saving" | "waking" | "database" | "blocked" | "down";

/**
 * The host's check, opened as a page of its own: the app's files come from the service worker, but /api never does
 * (vite.config.ts), so this reaches the host, which can show its check there and let this browser through. Coming back
 * to the app asks again at once (lib/serverStatus).
 */
const openHostCheck = () => void window.open("/api/health", "_blank", "noopener");

/**
 * One notice: a box folded to its band (index.css .band-notice: the box frame's own art, red for an alert), a badge at
 * its start saying what kind of news it is (`wait`, `saving`, `alert`), the news on one line as the band's title (all
 * of it in `full`, shown on hover), Try again where asking the server again may help (Open, for the host's check), and the box's X at its end, which puts it out of the way.
 */
function Notice({ name, badge, alert = false, full, tryAgain = false, open, onOk, children }: { name: string; badge: "wait" | "saving" | "alert"; alert?: boolean; full: string; tryAgain?: boolean; open?: () => void; onOk: () => void; children: ReactNode }) {
  return (
    <p role={alert ? "alert" : "status"} data-notice={name} data-tone={alert ? "alert" : undefined} className="band-notice">
      <span className="notice-badge" data-badge={badge} aria-hidden />
      <span className="notice-text" title={full}>
        {children}
      </span>
      {tryAgain && (
        <button type="button" className="band-button" onClick={tryAgainNow}>
          Try again
        </button>
      )}
      {open && (
        <button type="button" className="band-button" onClick={open}>
          Open
        </button>
      )}
      <button type="button" className="tile-button tile-button-x" title="Hide this" aria-label="Hide this" onClick={onOk} />
    </p>
  );
}

/**
 * Says so at the top of the page while offline (changes made meanwhile wait on the device and are saved once
 * it's back, even if the app is closed in between), while the server is being woken, when it can't be reached
 * at all, when the host's gate turns the app away (Open shows its check), when it answers but its database can't be (the changes wait the same way), while the waiting changes are being saved, and when a change was lost on the way or couldn't be saved.
 * Each has an X, to see what is under it: it then stays away until it comes again (the server woken and asleep again, say).
 * Changes keep waiting and saving all the same. The last stays until it is dismissed: whoever made the change may have looked away since.
 */
export function ServerStatus() {
  const { state, failure, databaseAway, blocked } = useSyncExternalStore(onServerStatus, getServerStatus);
  const online = useOnline();
  const waiting = useIsMutating({ predicate: (mutation) => mutation.options.scope?.id === CHANGES_SCOPE });

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (waiting === 0) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), SAVING_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [waiting === 0]);

  const offline = !navigator.onLine;
  const shows: Record<NoticeKey, boolean> = {
    offline,
    saving: !offline && online && state === "up" && slow && waiting > 0,
    waking: !offline && state === "waking",
    database: !offline && state === "down" && databaseAway,
    blocked: !offline && state === "down" && blocked,
    down: !offline && state === "down" && !databaseAway && !blocked,
  };
  // Put away with the X; once a notice has gone of itself, it shows again the next time it comes.
  const [hidden, setHidden] = useState<ReadonlySet<NoticeKey>>(new Set());
  const showing = (Object.keys(shows) as NoticeKey[]).filter((key) => shows[key]);
  const showingNow = showing.join();
  useEffect(() => {
    setHidden((was) => {
      const still = [...was].filter((key) => showing.includes(key));
      return still.length === was.size ? was : new Set(still);
    });
  }, [showingNow]);
  const hide = (key: NoticeKey) => () => setHidden((was) => new Set([...was, key]));
  const open = (key: NoticeKey) => shows[key] && !hidden.has(key);

  if (!showing.some(open) && !failure) return null;
  return createPortal(
    // Over everything, the tutorial too.
    <div data-server-status={state} className="pointer-events-none fixed inset-x-0 top-2 z-[80] flex flex-col items-center gap-1 px-2">
      {open("offline") && (
        <Notice name="offline" badge="wait" onOk={hide("offline")} full={waiting > 0 ? `Offline · ${changes(waiting)} waiting, saved when you're back.` : "Offline · your changes are saved when you're back."}>
          {waiting > 0 ? `Offline · ${changes(waiting)} waiting` : "Offline · changes save when you're back"}
        </Notice>
      )}
      {open("saving") && (
        <Notice name="saving" badge="saving" onOk={hide("saving")} full={`Saving ${changes(waiting)}…`}>
          Saving {changes(waiting)}…
        </Notice>
      )}
      {open("waking") && (
        <Notice name="waking" badge="wait" onOk={hide("waking")} full="Waking the server up… your changes will be saved as soon as it answers.">
          Waking the server up…
        </Notice>
      )}
      {open("database") && (
        <Notice name="database" badge="wait" tryAgain onOk={hide("database")} full={waiting > 0 ? `The database is resting · ${changes(waiting)} waiting, saved when it's back.` : "The database is resting · your changes are saved when it's back."}>
          {waiting > 0 ? `Database resting · ${changes(waiting)} waiting` : "Database resting"}
        </Notice>
      )}
      {open("blocked") && (
        <Notice name="blocked" badge="alert" alert open={openHostCheck} onOk={hide("blocked")} full={`The host in front of the server is turning the app away. Open its check in a new tab, pass it if it asks, and come back. ${waiting > 0 ? `${changes(waiting)} waiting on this device.` : "Changes wait on this device meanwhile."}`}>
          {waiting > 0 ? `The host is checking · ${changes(waiting)} waiting` : "The host is checking this browser"}
        </Notice>
      )}
      {open("down") && (
        <Notice name="down" badge="alert" alert tryAgain onOk={hide("down")} full={waiting > 0 ? `Can't reach the server. ${changes(waiting)} waiting on this device.` : "Can't reach the server."}>
          {waiting > 0 ? `Can't reach the server · ${changes(waiting)} waiting` : "Can't reach the server"}
        </Notice>
      )}
      {failure && (
        <Notice name="failure" badge="alert" alert onOk={dismissFailure} full={`${failure}.`}>
          {failure}
        </Notice>
      )}
    </div>,
    document.body,
  );
}
