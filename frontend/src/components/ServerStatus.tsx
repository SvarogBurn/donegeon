import { useIsMutating } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CHANGES_SCOPE } from "../lib/offline/changes";
import { useOnline } from "../lib/offline/online";
import { dismissFailure, getServerStatus, onServerStatus, tryAgain } from "../lib/serverStatus";

/** Saving shows only when it takes this long: an ordinary click is saved before anyone could read it. */
const SAVING_NOTICE_MS = 1500;

const changes = (n: number) => (n === 1 ? "1 change" : `${n} changes`);

/** The notices that come and go with the server's state; OK puts one away until it next comes. */
type NoticeKey = "offline" | "saving" | "waking" | "database" | "down";

/**
 * One notice: the drawn scroll (index.css .scroll-notice, assets/notices/), a picture at its start saying what kind of
 * news it is (`alert`: something is wrong; `wait`: waiting; none: just saying), and OK at its end, which puts it out of
 * the way.
 */
function Notice({ name, tone, alert = false, onOk, children }: { name: string; tone?: "alert" | "wait"; alert?: boolean; onOk: () => void; children: ReactNode }) {
  return (
    <p role={alert ? "alert" : "status"} data-notice={name} className="scroll-notice">
      {tone && <span className="scroll-icon" data-tone={tone} aria-hidden />}
      <span className="min-w-0">{children}</span>
      <button type="button" className="scroll-ok" title="Hide this" onClick={onOk}>
        <span className="scroll-ok-text">OK</span>
      </button>
    </p>
  );
}

/**
 * Says so at the top of the page while offline (changes made meanwhile wait on the device and are saved once
 * it's back, even if the app is closed in between), while the server is being woken, when it can't be reached
 * at all, when it answers but its database can't be (the changes wait the same way), while the waiting changes are being saved, and when a change was lost on the way or couldn't be saved.
 * Each has OK, to see what is under it: it then stays away until it comes again (the server woken and asleep again, say).
 * Changes keep waiting and saving all the same. The last stays until it is dismissed: whoever made the change may have looked away since.
 */
export function ServerStatus() {
  const { state, failure, databaseAway } = useSyncExternalStore(onServerStatus, getServerStatus);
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
    down: !offline && state === "down" && !databaseAway,
  };
  // Put away with OK; once a notice has gone of itself, it shows again the next time it comes.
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
        <Notice name="offline" tone="wait" onOk={hide("offline")}>
          {waiting > 0 ? `Offline · ${changes(waiting)} waiting, saved when you're back.` : "Offline · your changes are saved when you're back."}
        </Notice>
      )}
      {open("saving") && (
        <Notice name="saving" onOk={hide("saving")}>
          Saving {changes(waiting)}…
        </Notice>
      )}
      {open("waking") && (
        <Notice name="waking" tone="wait" onOk={hide("waking")}>
          Waking the server up… your changes will be saved as soon as it answers.
        </Notice>
      )}
      {open("database") && (
        <Notice name="database" tone="wait" onOk={hide("database")}>
          {waiting > 0 ? `The database is resting · ${changes(waiting)} waiting, saved when it's back.` : "The database is resting · your changes are saved when it's back."}{" "}
          <button type="button" className="underline" onClick={tryAgain}>
            Try again
          </button>
        </Notice>
      )}
      {open("down") && (
        <Notice name="down" tone="alert" alert onOk={hide("down")}>
          {waiting > 0 ? `Can't reach the server. ${changes(waiting)} waiting on this device.` : "Can't reach the server."}{" "}
          <button type="button" className="underline" onClick={tryAgain}>
            Try again
          </button>
        </Notice>
      )}
      {failure && (
        <Notice name="failure" tone="alert" alert onOk={dismissFailure}>
          {failure}.
        </Notice>
      )}
    </div>,
    document.body,
  );
}
