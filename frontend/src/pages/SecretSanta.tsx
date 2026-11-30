import { useEffect, useRef } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { ChristmasBackdrop, Garland, SantaTitle, SnowField } from "../components/Santa/Christmas";
import { useSantas, useStartSantaGroup } from "../hooks/santa";
import { useMe } from "../hooks/useAuth";
import { formatDay, localDay } from "../lib/dates";

/** The Secret Santa boxes' red. */
export const SANTA_RED = "#ac3232";

/** "Names drawn on 01/12", or not yet. */
export const drawnText = (assignedAt: string | null) => (assignedAt ? `Names drawn on ${formatDay(localDay(new Date(assignedAt)))}` : "Names not drawn yet");

/**
 * Straight to the user's own group (each account has one, made the first time), whose page is its link. Someone with no
 * group of their own who is in another's by their username goes to their page there. The Cloudflare build's /secretsanta
 * (pages/SantaOrganizerKey), once the key is typed; Donegeon's own /secretsanta is SantaStartPage below.
 */
export function SecretSantaPage() {
  const santas = useSantas();
  const start = useStartSantaGroup();
  const asked = useRef(false);
  const data = santas.data;
  const elsewhere = data && !data.group ? data.joined.find((member) => !member.own) : undefined;
  const wantsGroup = !!data && !data.group && !elsewhere;

  useEffect(() => {
    if (!wantsGroup || asked.current) return;
    asked.current = true;
    start.mutate();
  }, [wantsGroup, start]);

  const code = data?.group?.code ?? start.data?.code;
  if (code) return <Navigate to={`/secretsanta/${code}`} replace />;
  if (elsewhere) return <Navigate to={`/secretsanta/me/${elsewhere.token}`} replace />;
  const error = santas.error ?? start.error;
  if (error) return <p className="text-sm text-red-300">Couldn't open Secret Santa: {error.message}</p>;
  return <p className="santa-on-green text-sm">Loading…</p>;
}

/**
 * /secretsanta, the page to send people to (from the News too, and /santa, /secret-santa): Christmas all round and one
 * big round Start button. Logged in, it opens the user's own group (made the first time, the same one after) at its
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
            Start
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
