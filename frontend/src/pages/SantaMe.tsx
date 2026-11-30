import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { BaubleIcon, ChristmasBackdrop, Garland, SnowField, StarIcon } from "../components/Santa/Christmas";
import { TileFrame } from "../components/Tiles/TileFrame";
import { useClaimSantaPage, useSantaPage, useSantaSaves, useSantas } from "../hooks/santa";
import { useAutoSave } from "../hooks/useAutoSave";
import { useMe } from "../hooks/useAuth";
import { DONEGEON_URL, SANTA_ONLY } from "../lib/santaOnly";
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
          {/* The Secret Santa build for Cloudflare has no other page: Donegeon itself is elsewhere. */}
          {SANTA_ONLY ? <>Secret Santa on <a className="underline" href={DONEGEON_URL}>Donegeon</a></> : user ? <Link className="underline" to="/news">Back to Donegeon</Link> : <>Secret Santa on <Link className="underline" to="/login">Donegeon</Link></>}
        </p>
      </main>
      <SnowField />
    </div>
  );
}

const WISHLIST_MAX = 2000;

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

/** Whom they drew, once the names are drawn, and what that person would like. */
function Drawn({ data }: { data: SantaPage }) {
  if (!data.draws) return <p className="text-stone-500" data-santa-not-drawn>The names haven't been drawn yet. Come back to this link once they are.</p>;
  return (
    <div className="space-y-2" data-santa-draws={data.draws.name}>
      <p>
        <StarIcon />
        You're drawing for <b className="text-base">{data.draws.name}</b>
      </p>
      {data.draws.wishlist ? (
        <div className="border-l-4 border-stone-300 pl-3 whitespace-pre-wrap dark:border-stone-600" data-santa-their-wishlist>
          {data.draws.wishlist}
        </div>
      ) : (
        <p className="text-stone-500">They haven't written what they'd like yet. Look again later.</p>
      )}
    </div>
  );
}

/** Everyone else's wishlist, with no names, folded away. */
function NeedIdeas({ others }: { others: string[] }) {
  return (
    <details className="mt-3 text-sm" data-santa-others>
      <summary className="cursor-pointer text-xs text-stone-500">Need ideas?</summary>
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
 * nobody's; said when it is on theirs. Not in the Cloudflare build, which has no accounts.
 */
function OnProfile({ token, data }: { token: string; data: SantaPage }) {
  const { user } = useMe();
  const { data: santas } = useSantas(!!user && !SANTA_ONLY);
  const claim = useClaimSantaPage();
  if (!user || SANTA_ONLY || !santas) return null;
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

  if (error) return <SantaFrame><p className="text-center text-sm text-red-300">{error.message}</p></SantaFrame>;
  if (!data) return <SantaFrame><p className="santa-on-green text-center text-sm">Loading…</p></SantaFrame>;

  return (
    <SantaFrame>
      <TileFrame title="Secret Santa" color={SANTA_RED}>
        <div className="space-y-3 text-sm" data-santa-me={data.me.name}>
          <p>
            <BaubleIcon />
            Hi {data.me.name}!
          </p>
          <Drawn data={data} />
        </div>
      </TileFrame>
      <TileFrame title="What would you like drawn?" color={SANTA_RED}>
        <p className="mb-2 text-xs text-stone-500">Whoever drew you sees this. Keep your link to yourself: it's yours.</p>
        <Wishlist token={token} saved={data.me.wishlist} />
        <NeedIdeas others={data.others} />
      </TileFrame>
      <OnProfile token={token} data={data} />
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
