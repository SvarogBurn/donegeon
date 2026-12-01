import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useParams } from "react-router";
import { ChristmasBackdrop, GiftTag, Garland, SnowField, StarIcon } from "../components/Santa/Christmas";
import { TileControlsContext, TileFrame } from "../components/Tiles/TileFrame";
import { useClaimSantaPage, useSantaPage, useSantaSaves, useSantas, useSeenWishlist } from "../hooks/santa";
import { useAutoSave } from "../hooks/useAutoSave";
import { useMe } from "../hooks/useAuth";
import { readStored, writeStored } from "../lib/storage";
import type { SantaJoined, SantaPage } from "../types";
import { SANTA_RED } from "./SecretSanta";

/**
 * The Secret Santa pages opened by a link: no login, so no task bar; Christmas around them (components/Santa/Christmas:
 * the night with snow and the two half trees, the garland where the logo was, reindeer on the snow at the bottom), the box, and a way into the app.
 * `wide`: the organizer's page, which has a row per person.
 */
export function SantaFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { user } = useMe();
  return (
    <div className="santa-page">
      <ChristmasBackdrop />
      <main className={`mx-auto w-full space-y-4 px-4 pb-4 ${wide ? "max-w-3xl" : "max-w-md"}`} data-text="box">
        <Garland />
        {children}
        <p className="santa-on-green text-center text-xs">
          {user ? <Link className="underline" to="/news">Back to Donegeon</Link> : <>Secret Santa on <Link className="underline" to="/login">Donegeon</Link></>}
        </p>
      </main>
      <SnowField />
    </div>
  );
}

const WISHLIST_MAX = 2000;
const FOLDED_KEY = "donegeon.santaWishlistFolded";
const BOX_HEIGHT_KEY = "donegeon.santaWishlistHeight";

/** What they'd like, saved by itself as it is written (no button). */
function Wishlist({ token, saved }: { token: string; saved: string }) {
  const saves = useSantaSaves();
  const field = useAutoSave(saved, (wishlist) => saves.wishlist({ token, wishlist }), { delay: 800 });
  return (
    <div className="space-y-1" data-santa-wishlist>
      <textarea
        className="nes-textarea input min-h-32 w-full text-sm"
        value={field.draft}
        maxLength={WISHLIST_MAX}
        placeholder="A cat in a wizard hat, my OC at the beach…"
        onChange={(e) => field.onChange(e.target.value)}
        onFocus={field.onFocus}
        onBlur={field.onBlur}
      />
      {field.error ? <p className="text-sm text-red-600">{field.error}</p> : <p className={`text-xs ${field.saved ? "text-emerald-700 dark:text-emerald-400" : "text-stone-500"}`} {...(field.saved && { "data-santa-saved": "" })}>{field.saved ? "Saved" : "Saves by itself as you write."}</p>}
    </div>
  );
}

/**
 * What whom they draw would like, as gift tags drawn in Aseprite (GiftTag, components/Santa): one tag a line of
 * their wishlist, list marks ("- ", "* ", "1. ") taken off.
 */
function WishTags({ wishlist, minHeight }: { wishlist: string; minHeight?: number }) {
  const wishes = wishlist
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
  return (
    <ul className="santa-tags" data-santa-their-wishlist>
      {wishes.map((wish, i) => (
        <GiftTag key={i} index={i} minHeight={minHeight}>
          {wish}
        </GiftTag>
      ))}
    </ul>
  );
}

/**
 * Whom they drew, once the names are drawn, and what that person would like. `onGreen`: straight on the Christmas green
 * (their own link's page), not in a box, so no greys. `tagHeight`: how tall the gift tags are at least.
 */
function Drawn({ data, onGreen = false, tagHeight }: { data: SantaPage; onGreen?: boolean; tagHeight?: number }) {
  const muted = onGreen ? "" : "text-stone-500";
  if (!data.draws) return <p className={muted} data-santa-not-drawn>The names haven't been drawn yet. Come back to this link once they are.</p>;
  return (
    <div className="space-y-2" data-santa-draws={data.draws.name}>
      <p className={onGreen ? "santa-greeting santa-greeting-small" : undefined}>
        <StarIcon />
        You're drawing for <b className="text-base">{data.draws.name}</b>
      </p>
      {data.draws.wishlist ? (
        <WishTags wishlist={data.draws.wishlist} minHeight={tagHeight} />
      ) : (
        <p className={muted}>They haven't written what they'd like yet. Look again later.</p>
      )}
    </div>
  );
}

/**
 * The note over their own link's page when whom they draw changed their wishlist since they last looked: what it says
 * now, and what it said before (folded away). Closing it marks the new one seen. The words are my drafts.
 */
function WishChanged({ token, data }: { token: string; data: SantaPage }) {
  const seen = useSeenWishlist();
  // Closed here at once; the page asked again after the click no longer has `before`.
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const draws = data.draws;
  const open = !!draws && draws.before !== undefined && closedAt !== draws.wishlist;
  const close = () => {
    if (!draws) return;
    setClosedAt(draws.wishlist);
    seen.mutate({ token, wishlist: draws.wishlist });
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!open || !draws) return null;
  return createPortal(
    <div className="santa-popup-shade" onClick={close} data-santa-wish-changed>
      <div role="dialog" aria-modal="true" aria-labelledby="santa-wish-changed-title" className="santa-popup" onClick={(e) => e.stopPropagation()}>
        <p id="santa-wish-changed-title" className="santa-greeting santa-greeting-small">
          <StarIcon />
          {draws.wishlist ? (draws.before ? `${draws.name} changed their wish!` : `${draws.name} wrote their wish!`) : `${draws.name} took their wish away`}
        </p>
        {draws.wishlist && <div className="santa-popup-wish whitespace-pre-wrap">{draws.wishlist}</div>}
        {draws.before && (
          <details className="text-xs">
            <summary className="cursor-pointer">What it said before</summary>
            <div className="mt-1 whitespace-pre-wrap line-through opacity-70">{draws.before}</div>
          </details>
        )}
        <button type="button" className="nes-btn btn-small" autoFocus onClick={close}>
          Got it
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** Everyone else's wishlist, with no names, folded away. */
function NeedIdeas({ others }: { others: string[] }) {
  return (
    <details className="mt-3 text-sm" data-santa-others>
      <summary className="cursor-pointer text-xs text-stone-500">Need ideas? Here's what other people have written</summary>
      {others.length === 0 ? (
        <p className="mt-2 text-xs text-stone-500">Nobody else has written theirs yet.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {others.map((wish, i) => (
            <li key={i} className="border-l-4 border-stone-300 pl-3 whitespace-pre-wrap dark:border-stone-600">
              {wish}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

/**
 * Logged in: this page on the user's profile too (the Secret Santa box under their character). Offered while it is on
 * nobody's; said when it is on theirs.
 */
function OnProfile({ token, data }: { token: string; data: SantaPage }) {
  const { user } = useMe();
  const { data: santas } = useSantas(!!user);
  const claim = useClaimSantaPage();
  if (!user || !santas) return null;
  if (santas.joined.some((joined) => joined.token === token)) {
    return (
      <p className="santa-on-green text-center text-xs" data-santa-on-profile>
        This is on <Link className="underline" to="/user">your Donegeon profile</Link> too.
      </p>
    );
  }
  if (data.me.onAccount) return null;
  return (
    <div className="space-y-1 text-center text-xs">
      <button type="button" className="nes-btn btn-small" disabled={claim.isPending} onClick={() => claim.mutate(token)} data-santa-claim>
        Put this on my Donegeon profile
      </button>
      {claim.error && <p className="text-red-300">{claim.error.message}</p>}
    </div>
  );
}

/**
 * /secretsanta/me/:token, a member's own page, opened by their link with no login: whom they drew (once the names are
 * drawn) and what that person would like, and their own wishlist to write. The words are my drafts.
 */
export function SantaMePage() {
  const { token = "" } = useParams();
  const { data, error } = useSantaPage(token);
  // The wishlist box folded to its band (its minimize button, or a click on the band), remembered on this device.
  const [folded, setFolded] = useState(() => readStored(FOLDED_KEY) === "1");
  const toggleFolded = () => {
    writeStored(FOLDED_KEY, folded ? null : "1");
    setFolded(!folded);
  };
  // The wishlist box's height open: the gift tags above it are, as turned, at least half of it. Measured while it is
  // open and remembered, so folding it doesn't change the tags (folded on a first visit: about what it is open).
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxHeight, setBoxHeight] = useState(() => Number(readStored(BOX_HEIGHT_KEY)) || 330);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || folded || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const height = box.offsetHeight;
      // It can fire once more as the box folds, before this is let go.
      if (!height || box.querySelector(".tile-collapsed")) return;
      setBoxHeight(height);
      writeStored(BOX_HEIGHT_KEY, String(height));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [data, folded]);

  if (error) return <SantaFrame><p className="text-center text-sm text-red-300">{error.message}</p></SantaFrame>;
  if (!data) return <SantaFrame><p className="santa-on-green text-center text-sm">Loading…</p></SantaFrame>;

  return (
    <SantaFrame>
      <div className="santa-on-green space-y-3 text-center text-sm" data-santa-me={data.me.name}>
        <p className="santa-greeting">
          Hi {data.me.name}!
        </p>
        <Drawn data={data} onGreen tagHeight={boxHeight / 2} />
      </div>
      <div ref={boxRef}>
        <TileControlsContext.Provider
          value={{
            name: "Your wishlist",
            isPinned: false,
            isCollapsed: folded,
            onToggleCollapse: toggleFolded,
            onHide: toggleFolded,
            hideTitle: folded ? "Open this box" : "Fold this box to its band",
          }}
        >
          <TileFrame title="Your wishlist" color={SANTA_RED}>
            <p className="text-base font-semibold">What would YOU like drawn as your gift?</p>
            <p className="mb-2 text-xs text-stone-500">Whoever drew you sees this. Keep your link to yourself: it's yours.</p>
            <Wishlist token={token} saved={data.me.wishlist} />
            <NeedIdeas others={data.others} />
          </TileFrame>
        </TileControlsContext.Provider>
      </div>
      <OnProfile token={token} data={data} />
      <WishChanged token={token} data={data} />
    </SantaFrame>
  );
}

/** One Secret Santa the user is in, in the profile's box: whom they drew, and their own wishlist to write. */
function ProfileSanta({ joined, many }: { joined: SantaJoined; many: boolean }) {
  const { data, error } = useSantaPage(joined.token);
  return (
    <div className="space-y-3 border-t border-stone-200 pt-3 text-sm first:border-t-0 first:pt-0 dark:border-stone-800" data-santa-profile={joined.name}>
      {many && <p className="text-xs text-stone-500">{joined.own ? "Your Secret Santa" : `${joined.organizer ?? "Someone"}'s Secret Santa`}</p>}
      {error ? (
        <p className="text-red-600">{error.message}</p>
      ) : !data ? (
        <p className="text-stone-500">Loading…</p>
      ) : (
        <>
          <Drawn data={data} />
          <div className="space-y-1">
            <p className="text-xs">Your wishlist (whoever drew you sees it)</p>
            <Wishlist token={joined.token} saved={data.me.wishlist} />
            <NeedIdeas others={data.others} />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The user page's Secret Santa box (under the character): each Secret Santa the user is in by their username, whom they
 * drew and their wishlist, as on their own link's page. Nothing while they are in none. The words are my drafts.
 */
export function SantaProfileBox() {
  const { data } = useSantas();
  const joined = data?.joined ?? [];
  if (!joined.length) return null;
  return (
    <TileFrame title="Secret Santa" color={SANTA_RED} data-santa-profile-box>
      <div className="space-y-3">
        {joined.map((one) => (
          <ProfileSanta key={one.memberId} joined={one} many={joined.length > 1} />
        ))}
      </div>
    </TileFrame>
  );
}
