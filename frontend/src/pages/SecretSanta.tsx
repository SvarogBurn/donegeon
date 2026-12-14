import { Link, useNavigate } from "react-router";
import { MusicToggle } from "../components/Music/MusicToggle";
import { ChristmasBackdrop, Garland, SantaTitle, SnowField } from "../components/Santa/Christmas";
import { useSantas, useStartSantaGroup } from "../hooks/santa";
import { useMe } from "../hooks/useAuth";
import { formatDay, localDay } from "../lib/dates";
import type { SantaGift } from "../types";

/** The Secret Santa boxes' red. */
export const SANTA_RED = "#ac3232";

/** "Names drawn on 01/12", or not yet. */
export const drawnText = (assignedAt: string | null) => (assignedAt ? `Names drawn on ${formatDay(localDay(new Date(assignedAt)))}` : "Names not drawn yet");

/** Each kind of gift as the organizer picks it, and wishes for it (the wishlist's placeholder). */
export const GIFT_KINDS: Record<SantaGift, { label: string; examples: [string, string] }> = {
  draw: { label: "Draw something", examples: ["a cat in a wizard hat", "my OC at the beach"] },
  write: { label: "Write a little story", examples: ["a knight who's scared of the dark", "us two as pirates"] },
  buy: { label: "Buy a gift", examples: ["fuzzy socks", "a book I've been eyeing"] },
};

const ONE_GIFT: Record<SantaGift, { doing: string; ask: string }> = {
  draw: { doing: "You're drawing for", ask: "What would YOU like drawn as your gift?" },
  write: { doing: "You're writing a story for", ask: "What would YOU like a story about?" },
  buy: { doing: "You're getting a gift for", ask: "What would YOU like as your gift?" },
};

/**
 * What a member's page says for the group's kinds of gift: "You're … <name>", the wishlist's question and its
 * placeholder. More than one kind: any of them, so the words fit all. A group from before the kinds of gift (a page kept
 * on the device from then, or a backend not yet restarted) has none: drawing, as the database's default.
 */
export function giftWords(gifts: SantaGift[] = []) {
  const kinds = gifts.length ? gifts : (["draw"] as const);
  // One kind: its two wishes; more: the first of each.
  const wishes = (kinds.length === 1 ? GIFT_KINDS[kinds[0]].examples : kinds.map((gift) => GIFT_KINDS[gift].examples[0])).join(", ");
  const placeholder = `${wishes[0].toUpperCase()}${wishes.slice(1)}…`;
  if (kinds.length === 1) return { ...ONE_GIFT[kinds[0]], placeholder };
  const names = { draw: "a drawing", write: "a story", buy: "a gift" };
  const list = kinds.map((gift) => names[gift]);
  const any = `${list.slice(0, -1).join(", ")} or ${list[list.length - 1]}`;
  return { doing: "You're the Secret Santa for", ask: `What would YOU like? ${any[0].toUpperCase()}${any.slice(1)}: any of them works.`, placeholder };
}

/**
 * /secretsanta, the page to send people to (from the News too, and /santa, /secret-santa): Christmas all round and one
 * big Start, the word over pine branches with no box round it. Logged in, it opens the user's own group (made the first time, the same one after) at its
 * link; logged out, it goes to log in first and comes back here. The button's word is the user's; the rest are my drafts.
 */
export function SantaStartPage() {
  const { user } = useMe();
  const santas = useSantas(!!user);
  const start = useStartSantaGroup();
  const navigate = useNavigate();
  const elsewhere = santas.data?.joined.find((member) => !member.own);

  function begin() {
    if (!user) return void navigate("/login", { state: { from: "/secretsanta" } });
    const code = santas.data?.group?.code;
    if (code) return void navigate(`/secretsanta/${code}`);
    start.mutate(undefined, { onSuccess: (group) => void navigate(`/secretsanta/${group.code}`) });
  }

  return (
    <div className="santa-page" data-santa-start>
      <ChristmasBackdrop />
      <Garland />
      <main className="flex flex-1 flex-col items-center justify-center gap-8 px-4 py-8 text-center">
        <SantaTitle>Secret Santa</SantaTitle>
        <div className="space-y-3">
          <button type="button" className="santa-start mx-auto" disabled={start.isPending} onClick={begin} data-santa-start-button>
            <span className="santa-start-word">Start</span>
          </button>
          {!user && <p className="santa-on-green text-xs">You'll log in to Donegeon first.</p>}
          {start.error && <p className="text-sm text-red-300">Couldn't start it: {start.error.message}</p>}
          {elsewhere && (
            <p className="santa-on-green text-xs">
              <Link className="underline" to={`/secretsanta/me/${elsewhere.token}`}>
                Your page in {elsewhere.organizer ?? "someone"}'s Secret Santa
              </Link>
            </p>
          )}
          <p className="santa-on-green flex justify-center">
            <MusicToggle className="p-1" labelled />
          </p>
        </div>
      </main>
      <SnowField />
    </div>
  );
}
