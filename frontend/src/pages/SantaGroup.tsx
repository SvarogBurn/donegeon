import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { Link, useNavigate } from "react-router";
import { DeleteOrKeep } from "../components/DeleteOrKeep";
import { TileFrame } from "../components/Tiles/TileFrame";
import { useDeleteSantaGroup, useDrawNames, useRemoveSantaMember, useSantaGroup, useSantaSaves, useUndoDraw } from "../hooks/santa";
import { useAutoSave } from "../hooks/useAutoSave";
import type { SantaGroup, SantaMember } from "../types";
import { drawnText, SANTA_RED } from "./SecretSanta";

/** A member's own link, whole, to be sent. */
export const memberLink = (token: string) => `${window.location.origin}/secretsanta/me/${token}`;
/** The group's link: the organizer's page for them, the name to type for everyone else. */
export const groupLink = (code: string) => `${window.location.origin}/secretsanta/${code}`;

/** A mail in the organizer's own mail app, ready to send: the server sends none. */
function mailTo(member: SantaMember) {
  const body = `Hi ${member.name}!\n\nYou're in a Secret Santa. Open your own link to see who you drew and to write what you'd like to get:\n\n${memberLink(member.token)}\n\nKeep the link to yourself: it's yours.`;
  return `mailto:${encodeURIComponent(member.email ?? "")}?subject=${encodeURIComponent("Secret Santa")}&body=${encodeURIComponent(body)}`;
}

/** Copies a text and says so on the button for a moment. */
function CopyButton({ text, label = "Copy link", ...rest }: { text: string; label?: string; [data: `data-${string}`]: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="nes-btn btn-small"
      {...rest}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? "Copied!" : label}
    </button>
  );
}

/** The phone's or computer's own share sheet with the link; where there is none, the link is copied instead. */
function ShareButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    if (navigator.share) {
      // Closed without sharing: nothing to do.
      await navigator.share({ title: "Secret Santa", text: "Type your name to see who you drew:", url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <button type="button" className="nes-btn is-primary btn-small" onClick={() => void share()} data-santa-share>
      {copied ? "Copied!" : "Share"}
    </button>
  );
}

/** An input that saves by itself (useAutoSave), with its refusal under it. Enter leaves it (so it saves), or does `onEnter`. */
function AutoInput({ value, onSave, delay, required, onEnter, ...rest }: { value: string; onSave: (text: string) => Promise<unknown>; delay?: number | null; required?: boolean; onEnter?: (input: HTMLInputElement) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onFocus" | "onBlur" | "required">) {
  const field = useAutoSave(value, onSave, { delay, required });
  return (
    <>
      <input
        className="nes-input input w-full !py-1 text-sm"
        value={field.draft}
        onChange={(e) => field.onChange(e.target.value)}
        onFocus={field.onFocus}
        onBlur={field.onBlur}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (onEnter) onEnter(e.currentTarget);
          else e.currentTarget.blur();
        }}
        {...rest}
      />
      {field.error && <span className="block text-xs text-red-600">{field.error}</span>}
    </>
  );
}

/**
 * One person: their name, saved as it is typed. A row with no person yet (the last one) adds them once a name is typed
 * in it, then goes on changing that same person. The rest (their own link, a Donegeon username, an email) is folded
 * away.
 */
function PersonRow({ group, member, onAdded, onRemoved, onEnter }: { group: SantaGroup; member: SantaMember | null; onAdded?: (id: string) => void; onRemoved?: () => void; onEnter: (input: HTMLInputElement) => void }) {
  const saves = useSantaSaves();
  const remove = useRemoveSantaMember();
  // The person added from this row, kept here too: they aren't in the group as loaded until it is asked for again, and a
  // name typed meanwhile is saved right after the adding, before this row is drawn again.
  const addedId = useRef<string | null>(null);
  async function saveName(name: string) {
    const id = member?.id ?? addedId.current;
    if (id) return saves.edit({ id: group.id, memberId: id, name });
    const added = await saves.add({ id: group.id, name });
    addedId.current = added.id;
    onAdded?.(added.id);
  }
  const save = (change: { username?: string; email?: string }) => saves.edit({ id: group.id, memberId: member!.id, ...change });

  return (
    <li className="space-y-1 border-t border-stone-200 py-2 first:border-t-0 dark:border-stone-800" data-santa-member={member?.name} {...(!member && !addedId.current && { "data-santa-new-row": "" })}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <AutoInput value={member?.name ?? ""} onSave={saveName} onEnter={onEnter} required maxLength={60} placeholder={member ? "Name" : "+ Type a name to add someone"} aria-label="Name" data-santa-name={member?.name ?? ""} />
        </div>
        {member && (
          <span className="mt-1.5 flex-none text-xs text-stone-500">
            {member.isOrganizer && "(you) · "}
            {member.hasWishlist ? "✓ Wishlist" : "No wishlist yet"}
          </span>
        )}
        {member && !group.assignedAt && (
          <button type="button" className="btn-quiet mt-1 flex-none" aria-label={`Take ${member.name} out`} title="Take out" onClick={() => remove.mutate({ id: group.id, memberId: member.id }, { onSuccess: onRemoved })}>
            ×
          </button>
        )}
      </div>
      {member && (
        <details className="text-xs" data-santa-more={member.name}>
          <summary className="cursor-pointer text-stone-500">Their own link · username · email</summary>
          <div className="mt-2 space-y-2 pl-3">
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 truncate">{memberLink(member.token)}</code>
              <CopyButton text={memberLink(member.token)} data-santa-copy={member.name} />
              {member.email && (
                <a className="nes-btn btn-small" href={mailTo(member)} data-santa-mail={member.name}>
                  Mail link
                </a>
              )}
            </div>
            <p className="text-stone-500">Optional: a Donegeon username puts whom they drew in their bell and on their profile, where they can write their wishlist too; an email gives a Mail link button.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-0.5">
                <span className="text-stone-500">Donegeon username</span>
                <AutoInput value={member.username ?? ""} onSave={(username) => save({ username })} maxLength={30} autoCapitalize="none" data-santa-username={member.name} />
              </label>
              <label className="space-y-0.5">
                <span className="text-stone-500">Email</span>
                <AutoInput value={member.email ?? ""} onSave={(email) => save({ email })} delay={null} type="email" maxLength={200} data-santa-email={member.name} />
              </label>
            </div>
          </div>
        </details>
      )}
    </li>
  );
}

/**
 * Everyone in the group, a row each, and an empty row at the end to add someone by typing their name. The rows added
 * here keep their place (and the field its focus) once the person is saved, at the end, in the order added. Enter in a
 * name goes on to the empty row, to type the next name straight away.
 */
function People({ group }: { group: SantaGroup }) {
  const [rows, setRows] = useState<{ key: string; id: string | null }[]>([{ key: "new-0", id: null }]);
  const nextKey = useRef(1);
  const addedIds = new Set(rows.map((row) => row.id));
  const added = (key: string, id: string) => setRows((now) => [...now.map((row) => (row.key === key ? { ...row, id } : row)), { key: `new-${nextKey.current++}`, id: null }]);
  const removed = (key: string) => setRows((now) => now.filter((row) => row.key !== key));

  const list = useRef<HTMLUListElement>(null);
  // Enter in the empty row: its person is being added, and the next empty row comes once they are.
  const focusNewRow = useRef(false);
  const newRowInput = () => list.current?.querySelector<HTMLInputElement>("[data-santa-new-row] input") ?? null;
  function nextName(input: HTMLInputElement) {
    const next = newRowInput();
    if (next && next !== input) return next.focus();
    if (next && !input.value.trim()) return;
    input.blur();
    if (next) focusNewRow.current = true;
  }
  useEffect(() => {
    if (!focusNewRow.current) return;
    focusNewRow.current = false;
    // Only when nothing else was picked meanwhile (or the adding was refused and its row is being fixed).
    if (document.activeElement && document.activeElement !== document.body) return;
    newRowInput()?.focus();
  }, [rows]);

  return (
    <ul ref={list}>
      {group.members
        .filter((member) => !addedIds.has(member.id))
        .map((member) => (
          <PersonRow key={member.id} group={group} member={member} onEnter={nextName} />
        ))}
      {rows
        .filter((row) => row.id || !group.assignedAt)
        .map((row) => (
          <PersonRow key={row.key} group={group} member={group.members.find((member) => member.id === row.id) ?? null} onAdded={(id) => added(row.key, id)} onRemoved={() => removed(row.key)} onEnter={nextName} />
        ))}
    </ul>
  );
}

/**
 * The organizer's page, at the group's own link (/secretsanta/<code>): the link to share, everyone in the group (each
 * name saved as it is typed), and the draw. It never shows who drew whom, so the organizer can play too. The words are
 * my drafts.
 */
export function SantaOrganizer({ id }: { id: string }) {
  const { data: group, error } = useSantaGroup(id);
  const draw = useDrawNames();
  const undo = useUndoDraw();
  const remove = useDeleteSantaGroup();
  const navigate = useNavigate();
  const [asking, setAsking] = useState<"draw" | "undo" | "delete" | null>(null);

  if (error) return <p className="text-sm text-red-600">Couldn't load your Secret Santa: {error.message}</p>;
  if (!group) return <p className="text-sm text-stone-500">Loading…</p>;
  const me = group.members.find((member) => member.isOrganizer);
  const tooFew = group.members.length < 3;
  const link = groupLink(group.code);

  return (
    <div className="space-y-4" data-santa-page="">
      <TileFrame title={`Secret Santa · ${group.members.length} ${group.members.length === 1 ? "person" : "people"}`} color={SANTA_RED}>
        <p className="mb-1 text-xs text-stone-500">Names save by themselves as you type.</p>
        <People group={group} />
        {group.assignedAt && <p className="pt-1 text-xs text-stone-500">To add or take out someone, undo the draw first.</p>}
        {/* The link under the names: the user's words. */}
        <div className="mt-3 space-y-2 border-t border-stone-200 pt-3 text-sm dark:border-stone-800">
          <p>Share the link with your friends/server. After they type in their name, they will see who they are a Secret Santa to and be able to input a wishlist.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input className="nes-input input min-w-0 flex-1 !py-1 text-xs" value={link} readOnly onFocus={(e) => e.currentTarget.select()} aria-label="Group link" data-santa-link />
            <CopyButton text={link} data-santa-copy-group="" />
            <ShareButton url={link} />
          </div>
          {me && (
            <Link className="inline-block underline" to={`/secretsanta/me/${me.token}`}>
              Your own page: who you drew, your wishlist
            </Link>
          )}
        </div>
      </TileFrame>

      <TileFrame title="The draw" color={SANTA_RED}>
        <div className="space-y-3 text-sm" data-santa-draw>
          <p data-santa-drawn={group.assignedAt ? "yes" : "no"}>{drawnText(group.assignedAt)}.</p>
          {asking === "draw" ? (
            <div className="flex flex-wrap items-center gap-2">
              <span>Draw the names now? Everyone gets someone at random, never themselves.</span>
              <button type="button" className="nes-btn is-primary btn-small" data-santa-draw-yes onClick={() => (draw.mutate(group.id), setAsking(null))}>
                Draw
              </button>
              <button type="button" className="btn-quiet" onClick={() => setAsking(null)}>
                Not yet
              </button>
            </div>
          ) : asking === "undo" ? (
            <div className="flex flex-wrap items-center gap-2">
              <span>Undo the draw? Everyone loses who they drew; the wishlists stay.</span>
              <button type="button" className="nes-btn is-error btn-small" onClick={() => (undo.mutate(group.id), setAsking(null))}>
                Undo draw
              </button>
              <button type="button" className="btn-quiet" onClick={() => setAsking(null)}>
                Keep it
              </button>
            </div>
          ) : group.assignedAt ? (
            <>
              <p className="text-xs text-stone-500">Opening the link, everyone sees who they drew. Nobody sees who drew them, you neither.</p>
              <button type="button" className="nes-btn btn-small" onClick={() => setAsking("undo")}>
                Undo draw
              </button>
            </>
          ) : (
            <>
              {tooFew && <p className="text-xs text-stone-500">Add at least 3 people to draw.</p>}
              <button type="button" className="nes-btn is-primary btn" disabled={tooFew || draw.isPending} onClick={() => setAsking("draw")} data-santa-assign>
                Assign
              </button>
            </>
          )}
        </div>
      </TileFrame>

      <div className="santa-on-green flex flex-wrap items-center justify-end gap-2 text-sm">
        {asking === "delete" ? (
          <>
            <span>Delete this Secret Santa, everyone in it and their wishlists?</span>
            <DeleteOrKeep onDelete={() => remove.mutate(group.id, { onSuccess: () => void navigate("/news") })} onKeep={() => setAsking(null)} />
          </>
        ) : (
          <button type="button" className="btn-quiet text-red-300 underline" onClick={() => setAsking("delete")}>
            Delete and start over
          </button>
        )}
      </div>
    </div>
  );
}
