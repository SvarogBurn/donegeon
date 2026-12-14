import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { defaultShouldDehydrateQuery, MutationCache, QueryClient, type Mutation } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { del, get, set } from "idb-keyval";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { isUnreachable } from "./api/client";
import { ServerStatus } from "./components/ServerStatus";
import { installFrameTones } from "./lib/frameTones";
import { changesWaiting, CHANGES_SCOPE, registerChanges } from "./lib/offline/changes";
import { installOnlineManager } from "./lib/offline/online";
import { reportFailure } from "./lib/serverStatus";
import { installStandalone } from "./lib/standalone";
import "@fontsource/press-start-2p";
// The fonts that can be picked for the text in the boxes or the notes (lib/fonts.ts): only the Latin letters, in
// regular and bold, since the service worker keeps every font file it is given. Each is only fetched once it is used.
import "@fontsource/atkinson-hyperlegible/latin-400.css";
import "@fontsource/atkinson-hyperlegible/latin-700.css";
import "@fontsource/opendyslexic/latin-400.css";
import "@fontsource/opendyslexic/latin-700.css";
// Times New Roman where the device has it (Windows, Macs); elsewhere Tinos, made to the same letter widths. Italic too,
// as a serif's italic is its own letters.
import "@fontsource/tinos/latin-400.css";
import "@fontsource/tinos/latin-700.css";
import "@fontsource/tinos/latin-400-italic.css";
import "@fontsource/tinos/latin-700-italic.css";
// index.css first: it declares the cascade-layer order that styles/nes.scss slots into.
import "./index.css";
import "./styles/nes.scss";
import { registerSW } from "virtual:pwa-register";
import { PEOPLE } from "./hooks/queryKeys";

installFrameTones();
installOnlineManager();
installStandalone();

/** The fields that take typing: words written there and not saved yet (a note saves when it is left) would go in a reload. */
const TYPED = 'textarea, input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"])';
const isTyping = () => document.activeElement instanceof HTMLElement && (document.activeElement.isContentEditable || document.activeElement.matches(TYPED));
let reloading = false;
/**
 * A new deploy took over the page: it reloads into it once nothing is being typed (when the field is left), a second
 * later, so a change just made is kept in IndexedDB first (the persister below) and sent again after the reload.
 */
function reloadIntoNewDeploy() {
  if (reloading) return;
  reloading = true;
  const tryReload = () =>
    setTimeout(() => {
      if (isTyping()) return;
      document.removeEventListener("focusout", tryReload);
      window.location.reload();
    }, 1000);
  document.addEventListener("focusout", tryReload);
  tryReload();
}

// The app's files are kept on the device by a service worker (vite.config.ts); a new deploy reloads into itself.
registerSW({
  immediate: true,
  onNeedReload: reloadIntoNewDeploy,
  // The browser only asks for a new deploy when the page is opened, and an installed app is mostly brought back from
  // the background instead: ask again whenever it comes back into view.
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && navigator.onLine) registration.update().catch(() => {});
    });
  },
});
// The browser looks for a new deploy by itself as soon as the page is opened, before registerSW listens, so workbox may
// never hear of it. Whoever found it, a new worker taking over a page that had one reloads the page into it.
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener("controllerchange", reloadIntoNewDeploy);

/** How long what was fetched is kept on the device, to show when there is no connection. */
const KEEP_MS = 7 * 24 * 60 * 60_000;

const queryClient = new QueryClient({
  // No change is lost to the connection without a word, whichever part of the page made it.
  mutationCache: new MutationCache({ onError: (error) => isUnreachable(error) && reportFailure(error.message) }),
  defaultOptions: {
    queries: {
      // Every change made here asks again for what it touched: coming back to the page asks for everything again only
      // after a minute (another device's changes show by then, and what other people did: a cheer, a friend request).
      staleTime: 60_000,
      retry: 1,
      gcTime: KEEP_MS,
      // While changes wait to be sent, what the server has is behind the page: asking would undo them on screen.
      // The last one to be saved asks for everything it touched (lib/offline/changes).
      refetchOnMount: () => changesWaiting(queryClient) === 0,
      refetchOnWindowFocus: () => changesWaiting(queryClient) === 0,
      refetchOnReconnect: () => changesWaiting(queryClient) === 0,
    },
  },
});
registerChanges(queryClient);

// What the queries fetched, kept in IndexedDB. Logging out or in empties the cache (hooks/useAuth), and with it this copy.
const persister = createAsyncStoragePersister({
  storage: { getItem: get<string>, setItem: set, removeItem: del },
  key: "donegeon.cache",
  // Soon after each change, so a reload (or the app closed) a moment later still finds it.
  throttleTime: 250,
});
const persistOptions = {
  persister,
  maxAge: KEEP_MS,
  // Raise when what is kept changes shape: an older copy is thrown away.
  buster: "1",
  dehydrateOptions: {
    // Search answers aren't worth keeping, and other people's cards aren't this device's to keep.
    shouldDehydrateQuery: (query: Parameters<typeof defaultShouldDehydrateQuery>[0]) =>
      defaultShouldDehydrateQuery(query) && query.queryKey[1] !== "search" && query.queryKey[0] !== PEOPLE[0],
    // The changes not saved yet, the one being sent too: if the app closes before the answer, it is sent again.
    shouldDehydrateMutation: (mutation: Mutation<unknown, Error, unknown, unknown>) =>
      mutation.state.status === "pending" && mutation.options.scope?.id === CHANGES_SCOPE,
  },
};

/**
 * Once the kept copy is read back: everything in it is from before, so it is shown and asked for again (the account
 * too: it may have logged out on another device). The changes that were waiting go out first, in their order (paused
 * ones, and one that was on its way when the app closed); everything is asked for again once they're through.
 */
function resumeChanges() {
  queryClient.invalidateQueries({ refetchType: "none" });
  const waiting = queryClient.getMutationCache().getAll().filter((mutation) => mutation.state.status === "pending");
  if (waiting.length === 0) return;
  void Promise.allSettled(waiting.map((mutation) => mutation.continue())).then(() => queryClient.invalidateQueries());
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
      // The account may have changed or logged out on another device since this copy was kept.
      onSuccess={resumeChanges}
    >
      <BrowserRouter>
        <App />
      </BrowserRouter>
      <ServerStatus />
    </PersistQueryClientProvider>
  </StrictMode>,
);
