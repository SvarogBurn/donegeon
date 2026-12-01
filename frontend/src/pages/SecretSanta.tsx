import { Link, useNavigate } from "react-router";
import { ChristmasBackdrop, Garland, SantaTitle, SnowField } from "../components/Santa/Christmas";
import { useSantas, useStartSantaGroup } from "../hooks/santa";
import { useMe } from "../hooks/useAuth";
import { formatDay, localDay } from "../lib/dates";

/** The Secret Santa boxes' red. */
export const SANTA_RED = "#ac3232";

/** "Names drawn on 01/12", or not yet. */
export const drawnText = (assignedAt: string | null) => (assignedAt ? `Names drawn on ${formatDay(localDay(new Date(assignedAt)))}` : "Names not drawn yet");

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
        </div>
      </main>
      <SnowField />
    </div>
  );
}
