import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useParams } from "react-router";
import { MusicToggle } from "../components/Music/MusicToggle";
import { ChristmasBackdrop, GiftTag, Garland, SnowField, StarIcon } from "../components/Santa/Christmas";
import { TileFrame } from "../components/Tiles/TileFrame";
import { useClaimSantaPage, useSantaPage, useSantaSaves, useSantas, useSeenWishlist, useWantToDraw } from "../hooks/santa";
import { useAutoSave } from "../hooks/useAutoSave";
import { useMe } from "../hooks/useAuth";
import { readStored, writeStored } from "../lib/storage";
import type { SantaJoined, SantaPage } from "../types";
import { giftWords, SANTA_RED } from "./SecretSanta";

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
        <p className="santa-on-green flex items-center justify-center gap-2 text-center text-xs">
          <span>{user ? <Link className="underline" to="/news">Back to Donegeon</Link> : <>Secret Santa on <Link className="underline" to="/login">Donegeon</Link></>}</span>
          <MusicToggle className="p-1" labelled />
        </p>
      </main>
      <SnowField />
    </div>
  );
}

const WISHLIST_MAX = 2000;
const BOX_HEIGHT_KEY = "donegeon.santaWishlistHeight";

/**
 * What they'd like, saved by itself as it is written (no button). `placeholder`: wishes for the group's kinds of gift.
 * `className`: the field's look; NES's white field by default (on the link page's white paper).
 */
function Wishlist({ token, saved, placeholder, className = "nes-textarea input min-h-32 w-full text-sm" }: { token: string; saved: string; placeholder: string; className?: string }) {
  const saves = useSantaSaves();
  const field = useAutoSave(saved, (wishlist) => saves.wishlist({ token, wishlist }), { delay: 800 });
  return (
    <div className="space-y-1" data-santa-wishlist>
      <textarea
        className={className}
        value={field.draft}
        maxLength={WISHLIST_MAX}
        placeholder={placeholder}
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
 * Whom they drew, once the names are drawn, said for the group's kinds of gift, and what that person would like (with
 * wishlists on). `onGreen`: straight on the Christmas green (their own link's page), not in a box, so no greys.
 * `tagHeight`: how tall the gift tags are at least.
 */
function Drawn({ data, onGreen = false, tagHeight }: { data: SantaPage; onGreen?: boolean; tagHeight?: number }) {
  const muted = onGreen ? "" : "text-stone-500";
  if (!data.draws) return <p className={muted} data-santa-not-drawn>The names haven't been drawn yet. Come back to this link once they are.</p>;
  return (
    <div className="space-y-2" data-santa-draws={data.draws.name}>
      <p className={onGreen ? "santa-greeting santa-greeting-small" : undefined}>
        <StarIcon />
        {giftWords(data.group.gifts).doing} <b className="text-base">{data.draws.name}</b>
      </p>
      {!data.group.wishlists ? null : data.draws.wishlist ? (
        <>
          <p className={onGreen ? "santa-greeting santa-greeting-small" : undefined}>They're wishing for:...</p>
          <WishTags wishlist={data.draws.wishlist} minHeight={tagHeight} />
        </>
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

const TAKEN_NOTE = "Someone already asked for this one. You can still ask, in case they change their mind.";

/**
 * Everyone else's wishlist, with no names, folded away. Before the draw, if the organizer allows it, one of them can be
 * asked for: whoever asks first for a wishlist draws its writer (one each; asking for another replaces it). The words
 * are my drafts.
 */
function NeedIdeas({ token, data }: { token: string; data: SantaPage }) {
  const want = useWantToDraw();
  const { others } = data;
  // Only before the draw, and while the organizer lets people pick.
  const asking = !data.group.assignedAt && data.group.wishPicks;
  const ask = (id: string | null) => want.mutate({ token, id });
  // Asked for someone whose wishlist is empty now, so it isn't among these.
  const emptied = asking && data.me.wants && !others.some((other) => other.mine);
  return (
    <details className="mt-3 text-sm" data-santa-others>
      <summary className="cursor-pointer text-xs text-stone-500">{asking ? "Need ideas? Here's what other people have written (you can ask to draw one)" : "Need ideas? Here's what other people have written"}</summary>
      {asking && <p className="mt-2 text-xs text-stone-500">Like one? Ask to draw it: if you're the first to ask, you'll most likely get that person when the names are drawn.</p>}
      {emptied && (
        <div className="mt-2 space-y-1 text-xs" data-santa-wanted>
          <p>You asked to draw someone whose wishlist is empty now.{data.me.wants!.taken && ` ${TAKEN_NOTE}`}</p>
          <button type="button" className="nes-btn btn-small" disabled={want.isPending} onClick={() => ask(null)}>
            Take it back
          </button>
        </div>
      )}
      {others.length === 0 ? (
        <p className="mt-2 text-xs text-stone-500">Nobody else has written theirs yet.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {others.map((other) => (
            <li
              key={other.id}
              className={`border-l-4 pl-3 ${asking && other.mine ? "border-emerald-600" : "border-stone-300 dark:border-stone-600"}`}
              {...(asking && other.mine && { "data-santa-wanted": "" })}
            >
              <div className="whitespace-pre-wrap">{other.wishlist}</div>
              {asking && (
                <div className="mt-1 space-y-1 text-xs">
                  {other.taken && <p className="text-stone-500">{TAKEN_NOTE}</p>}
                  <button type="button" className="nes-btn btn-small" disabled={want.isPending} onClick={() => ask(other.mine ? null : other.id)} data-santa-want={other.mine ? "mine" : ""}>
                    {other.mine ? "Reserved. Take it back?" : "I'd like to get this!"}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {want.error && <p className="mt-2 text-xs text-red-600">{want.error.message}</p>}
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
 * drawn) and what that person would like, and their own wishlist to write (none of it while the organizer has wishlists
 * off: then only whom they drew). The words are my drafts.
 */
export function SantaMePage() {
  const { token = "" } = useParams();
  const { data, error } = useSantaPage(token);
  // The wishlist paper's height: the gift tags above it are, as turned, at least half of it. Remembered, so the tags
  // have it on the next visit before it is measured.
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxHeight, setBoxHeight] = useState(() => Number(readStored(BOX_HEIGHT_KEY)) || 330);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const height = box.offsetHeight;
      if (!height) return;
      setBoxHeight(height);
      writeStored(BOX_HEIGHT_KEY, String(height));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [data]);

  if (error) return <SantaFrame><p className="text-center text-sm text-red-300">{error.message}</p></SantaFrame>;
  if (!data) return <SantaFrame><p className="santa-on-green text-center text-sm">Loading…</p></SantaFrame>;
  const words = giftWords(data.group.gifts);

  return (
    <SantaFrame>
      <div className="santa-on-green space-y-3 text-center text-sm" data-santa-me={data.me.name}>
        <p className="santa-greeting">
          Hi {data.me.name}!
        </p>
        <Drawn data={data} onGreen tagHeight={boxHeight / 2} />
      </div>
      {data.group.wishlists && (
        <section ref={boxRef} className="santa-paper" aria-label="Your wishlist">
          <p className="text-base font-semibold">{words.ask}</p>
          <p className="mb-2 text-xs text-stone-500">Whoever drew you sees this. Keep your link to yourself: it's yours.</p>
          <Wishlist token={token} saved={data.me.wishlist} placeholder={words.placeholder} />
          <NeedIdeas token={token} data={data} />
        </section>
      )}
      <OnProfile token={token} data={data} />
      {data.group.wishlists && <WishChanged token={token} data={data} />}
    </SantaFrame>
  );
}

/** The wishlist field in the profile's box: see-through on the box's own fill, as the fields for adding a task (TaskForm, TitleEditor). */
const BOX_FIELD =
  "block min-h-32 w-full resize-y rounded border border-dashed border-stone-300 bg-transparent px-1.5 py-2 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 dark:border-stone-700 dark:focus:bg-stone-950 dark:focus:ring-emerald-400";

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
          {data.group.wishlists && (
            <div className="space-y-1">
              <p className="text-xs">Your wishlist (whoever drew you sees it)</p>
              <Wishlist token={joined.token} saved={data.me.wishlist} placeholder={giftWords(data.group.gifts).placeholder} className={BOX_FIELD} />
              <NeedIdeas token={joined.token} data={data} />
            </div>
          )}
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
