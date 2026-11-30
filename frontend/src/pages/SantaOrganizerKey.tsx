import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import { TileFrame } from "../components/Tiles/TileFrame";
import { ME, useMe } from "../hooks/useAuth";
import { SantaFrame } from "./SantaMe";
import { SANTA_RED, SecretSantaPage } from "./SecretSanta";

/**
 * /secretsanta in the Secret Santa build for Cloudflare (lib/santaOnly): the organizer types the key set on the Worker
 * (its ORGANIZER_KEY) once, and the device stays let in (a cookie); then the group, as in Donegeon. The words are my drafts.
 */
export function SantaOrganizerStart() {
  const { user, isLoading } = useMe();
  if (isLoading) return <SantaFrame><p className="santa-on-green text-center text-sm">Loading…</p></SantaFrame>;
  if (!user) return <SantaOrganizerKey />;
  return <SantaFrame wide><SecretSantaPage /></SantaFrame>;
}

function SantaOrganizerKey() {
  const queryClient = useQueryClient();
  const [key, setKey] = useState("");
  const enter = useMutation({
    mutationFn: (key: string) => api("/santa-organizer", { method: "POST", body: { key } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ME }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (key.trim()) enter.mutate(key.trim());
  }

  return (
    <SantaFrame>
      <TileFrame title="Secret Santa" color={SANTA_RED}>
        <form onSubmit={submit} className="space-y-3" noValidate data-santa-organizer-key>
          <label className="block space-y-1 text-sm">
            <span>The organizer's key</span>
            <input className="nes-input input" type="password" value={key} autoFocus autoComplete="current-password" onChange={(e) => (setKey(e.target.value), enter.reset())} />
          </label>
          <p className="text-xs text-stone-500">Only the organizer needs it. Everyone else opens the link they were sent.</p>
          {enter.error && <p className="text-sm text-red-600">{enter.error.message}</p>}
          <button className="nes-btn is-primary btn w-full" disabled={enter.isPending || !key.trim()}>
            Open
          </button>
        </form>
      </TileFrame>
    </SantaFrame>
  );
}
