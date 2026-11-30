import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { TileFrame } from "../components/Tiles/TileFrame";
import { useFindMe, useSantaByCode, useSantas } from "../hooks/santa";
import { useMe } from "../hooks/useAuth";
import { readStored, writeStored } from "../lib/storage";
import { SantaOrganizer } from "./SantaGroup";
import { SantaFrame } from "./SantaMe";
import { SANTA_RED } from "./SecretSanta";

const keptKey = (code: string) => `donegeon.santa.${code}`;

/**
 * /secretsanta/:code, the group's link, with no login needed. Its organizer (logged in) gets their page here, so the
 * address bar holds the link they share; everyone else types their name as the organizer wrote it, whatever the
 * capitals, and goes to their own page. The device remembers whose it was, so the next time it goes straight there.
 * The words are my drafts.
 */
export function SantaLinkPage() {
  const { code = "" } = useParams();
  const { user, isLoading } = useMe();
  const santas = useSantas(!!user);
  const ownId = santas.data?.group?.code === code ? santas.data.group.id : null;
  const deciding = isLoading || (!!user && !santas.data && !santas.error);

  if (deciding) return <SantaFrame><p className="santa-on-green text-center text-sm">Loading…</p></SantaFrame>;
  if (ownId) return <SantaFrame wide><SantaOrganizer id={ownId} /></SantaFrame>;
  return <SantaJoin code={code} />;
}

function SantaJoin({ code }: { code: string }) {
  const { data, error } = useSantaByCode(code);
  const find = useFindMe();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [kept] = useState(() => readStored(keptKey(code)));

  if (kept) return <Navigate to={`/secretsanta/me/${kept}`} replace />;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    find.mutate({ code, name }, { onSuccess: ({ token }) => (writeStored(keptKey(code), token), void navigate(`/secretsanta/me/${token}`)) });
  }

  if (error) return <SantaFrame><p className="text-center text-sm text-red-300">{error.message}</p></SantaFrame>;
  if (!data) return <SantaFrame><p className="santa-on-green text-center text-sm">Loading…</p></SantaFrame>;

  return (
    <SantaFrame>
      <TileFrame title="Secret Santa" color={SANTA_RED}>
        <form onSubmit={submit} className="space-y-3" noValidate data-santa-join>
          {data.organizer && <p className="text-xs text-stone-500">Organized by {data.organizer}</p>}
          <label className="block space-y-1 text-sm">
            <span>Your name, as your organizer wrote it</span>
            <input className="nes-input input" value={name} maxLength={60} autoFocus onChange={(e) => (setName(e.target.value), find.reset())} data-santa-join-name />
          </label>
          {find.error && <p className="text-sm text-red-600">{find.error.message}</p>}
          <button className="nes-btn is-primary btn w-full" disabled={find.isPending || !name.trim()}>
            Go
          </button>
        </form>
      </TileFrame>
    </SantaFrame>
  );
}

/** /secretsanta/join/:code, the group's link as it was first sent: now /secretsanta/:code. */
export function SantaOldJoin() {
  const { code = "" } = useParams();
  return <Navigate to={`/secretsanta/${code}`} replace />;
}
