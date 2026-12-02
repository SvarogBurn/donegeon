import { useEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router";
import { DeleteOrKeep } from "../components/DeleteOrKeep";
import { PixelCheckbox } from "../components/PixelCheckbox";
import { TileFrame } from "../components/Tiles/TileFrame";
import { useDeleteSantaGroup, useDrawNames, useRemoveSantaMember, useSantaGroup, useSantaSaves, useSetSantaGroup, useSetSantaRules, useUndoDraw } from "../hooks/santa";
import { useAutoSave } from "../hooks/useAutoSave";
import { sliderIn } from "../lib/frameTones";
import { SANTA_GIFTS } from "../../../shared/constants";
import type { SantaGift, SantaGroup, SantaMember } from "../types";
import { drawnText, GIFT_KINDS, SANTA_RED } from "./SecretSanta";

/** A member's own link, whole, to be sent. */
export const memberLink = (token: string) => `${window.location.origin}/secretsanta/me/${token}`;
/** The group's link: the organizer's page for them, the name to type for everyone else. */
export const groupLink = (code: string) => `${window.location.origin}/secretsanta/${code}`;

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
 * in it, then goes on changing that same person. The rest (their own link, a Donegeon username) is folded away.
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
  const save = (change: { username?: string }) => saves.edit({ id: group.id, memberId: member!.id, ...change });

  return (
    <li className="space-y-1 border-t border-stone-200 py-2 first:border-t-0 dark:border-stone-800" data-santa-member={member?.name} {...(!member && !addedId.current && { "data-santa-new-row": "" })}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <AutoInput value={member?.name ?? ""} onSave={saveName} onEnter={onEnter} required maxLength={60} placeholder={member ? "Name" : "+ Type a name to add someone"} aria-label="Name" data-santa-name={member?.name ?? ""} />
        </div>
        {member && (
          <span className="mt-1.5 flex-none text-xs text-stone-500">
            {member.isOrganizer && (group.wishlists ? "(you) · " : "(you)")}
            {group.wishlists && (member.hasWishlist ? "✓ Wishlist" : "No wishlist yet")}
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
          <summary className="cursor-pointer text-stone-500">Their own link · username</summary>
          <div className="mt-2 space-y-2 pl-3">
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 truncate">{memberLink(member.token)}</code>
              <CopyButton text={memberLink(member.token)} data-santa-copy={member.name} />
            </div>
            <p className="text-stone-500">Optional: a Donegeon username puts whom they drew in their bell and on their profile, where they can write their wishlist too.</p>
            <label className="block max-w-xs space-y-0.5">
              <span className="text-stone-500">Donegeon username</span>
              <AutoInput value={member.username ?? ""} onSave={(username) => save({ username })} maxLength={30} autoCapitalize="none" data-santa-username={member.name} />
            </label>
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

/** A switch's track while off. */
const SWITCH_OFF = "#a8a29e";

/**
 * The app's pixel slider (assets/buttons/20x10slider_*, as the lists' Task / Reward switch): red and on the right when
 * on, grey and on the left when off. data-kind only borrows that switch's knob position. Named by `labelledBy`.
 */
function SantaSwitch({ on, labelledBy, disabled, onToggle, ...rest }: { on: boolean; labelledBy: string; disabled?: boolean; onToggle: () => void; [data: `data-${string}`]: string }) {
  const color = on ? SANTA_RED : SWITCH_OFF;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      className="kind-switch mt-1 flex-none disabled:cursor-default disabled:opacity-50"
      data-kind={on ? "reward" : "task"}
      style={{ backgroundImage: sliderIn(color), "--tone": color } as CSSProperties}
      disabled={disabled}
      onClick={onToggle}
      {...rest}
    >
      <span />
    </button>
  );
}

/**
 * What the group gives each other (one kind or more, ticked; the last can't be unticked), and whether they write
 * wishlists. Both any time, the draw done or not: they change only what everyone's page says and shows. The words are
 * my drafts.
 */
function Gifts({ group }: { group: SantaGroup }) {
  const setGroup = useSetSantaGroup();
  // Ticked here at once, while it saves.
  const [ticked, setTicked] = useState<SantaGift[] | null>(null);
  // None on a group kept from before the kinds of gift (see giftWords): drawing, the database's default.
  const gifts = ticked ?? group.gifts ?? ["draw"];
  const toggle = (gift: SantaGift) => {
    const next = gifts.includes(gift) ? gifts.filter((one) => one !== gift) : SANTA_GIFTS.filter((one) => one === gift || gifts.includes(one));
    if (!next.length) return;
    setTicked(next);
    setGroup.mutate({ id: group.id, gifts: next }, { onSettled: () => setTicked(null) });
  };
  return (
    <TileFrame title="The gifts" color={SANTA_RED}>
      <div className="space-y-3 text-sm" data-santa-gifts>
        <div className="space-y-1">
          <p className="font-semibold">What will everyone make or get for the person they draw?</p>
          <p className="text-xs text-stone-500">Pick one or more: with more, each Santa picks.</p>
          <ul className="mt-2 space-y-1">
            {SANTA_GIFTS.map((gift) => {
              const on = gifts.includes(gift);
              const last = on && gifts.length === 1;
              return (
                <li key={gift}>
                  <label className={`flex items-center gap-3 py-1 ${last ? "cursor-default" : "cursor-pointer"}`} title={last ? "Pick another first" : undefined}>
                    <PixelCheckbox small checked={on} disabled={last} onChange={() => toggle(gift)} data-santa-gift={gift} />
                    <span>{GIFT_KINDS[gift].label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="flex items-start gap-3 border-t border-stone-200 pt-3 dark:border-stone-800">
          <div className="min-w-0 flex-1">
            <p id="santa-wishlists" className="font-semibold">Wishlists</p>
            <p className="text-xs text-stone-500">{group.wishlists ? "On: everyone can write what they'd like." : "Off: no wishlists, everyone gets just a name. Any already written come back if you turn this on."}</p>
          </div>
          <SantaSwitch on={group.wishlists} labelledBy="santa-wishlists" disabled={setGroup.isPending} onToggle={() => setGroup.mutate({ id: group.id, wishlists: !group.wishlists })} data-santa-wishlists={group.wishlists ? "on" : "off"} />
        </div>
      </div>
    </TileFrame>
  );
}

/** "Ana, Bo and Cy". */
const namesText = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/**
 * Whom one person won't draw, ticked in a list of everyone else, over the page (as the note on a member's own page,
 * SantaMe's WishChanged). Saved only with Save; Escape, the shade or Cancel leave it as it was. The one they are set to
 * draw can't be ticked.
 */
function ExcludePopup({ group, member, onClose }: { group: SantaGroup; member: SantaMember; onClose: () => void }) {
  const setRules = useSetSantaRules();
  const [ticked, setTicked] = useState(() => new Set(member.excludes));
  const others = group.members.filter((other) => other.id !== member.id);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const toggle = (id: string) =>
    setTicked((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const save = () => setRules.mutate({ id: group.id, memberId: member.id, excludes: others.filter((other) => ticked.has(other.id)).map((other) => other.id) }, { onSuccess: onClose });
  return createPortal(
    <div className="santa-popup-shade" onClick={onClose} data-santa-exclude-popup={member.name}>
      <div role="dialog" aria-modal="true" aria-labelledby="santa-exclude-title" className="santa-popup santa-popup-form" onClick={(e) => e.stopPropagation()}>
        <p id="santa-exclude-title" className="santa-greeting santa-greeting-small">
          {member.name} won't draw
        </p>
        <ul className="santa-check-list">
          {others.map((other) => {
            const paired = member.pairedId === other.id;
            return (
              <li key={other.id}>
                <label className={`santa-check-row ${ticked.has(other.id) ? "is-checked" : ""} ${paired ? "is-disabled" : ""}`}>
                  <PixelCheckbox small checked={ticked.has(other.id)} disabled={paired} onChange={() => toggle(other.id)} data-santa-exclude={other.name} />
                  <span className="min-w-0 flex-1 truncate">{other.name}</span>
                  {paired && <span className="text-xs opacity-75">(will draw)</span>}
                </label>
              </li>
            );
          })}
        </ul>
        {setRules.error && <p className="text-sm text-red-300">{setRules.error.message}</p>}
        <div className="flex w-full gap-2">
          <button type="button" className="nes-btn btn-small flex-1" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="nes-btn is-primary btn-small flex-1" disabled={setRules.isPending} onClick={save} data-santa-exclude-save>
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** One person's rules: whom they will draw (anyone, or one picked), and whom they won't (opens ExcludePopup). */
function RuleRow({ group, member, locked }: { group: SantaGroup; member: SantaMember; locked: boolean }) {
  const setRules = useSetSantaRules();
  const [excluding, setExcluding] = useState(false);
  const others = group.members.filter((other) => other.id !== member.id);
  const nameOf = (id: string) => group.members.find((other) => other.id === id)?.name ?? "";
  const drawnBy = (id: string) => group.members.find((other) => other.id !== member.id && other.pairedId === id);
  const excluded = member.excludes.map(nameOf).filter(Boolean);
  return (
    <li className="space-y-2 border-t border-stone-200 py-3 first:border-t-0 dark:border-stone-800" data-santa-rules={member.name}>
      <label className="block space-y-1">
        <span className="font-semibold">{member.name} will draw</span>
        <select
          className="nes-input input w-full !py-1 text-sm"
          value={member.pairedId ?? ""}
          disabled={locked || setRules.isPending}
          onChange={(e) => setRules.mutate({ id: group.id, memberId: member.id, pairedId: e.target.value || null })}
          data-santa-paired={member.name}
        >
          <option value="">Anyone</option>
          {others.map((other) => {
            const taken = drawnBy(other.id);
            return (
              <option key={other.id} value={other.id} disabled={!!taken || member.excludes.includes(other.id)}>
                {other.name}
                {taken ? ` (drawn by ${taken.name})` : member.excludes.includes(other.id) ? " (won't draw)" : ""}
              </option>
            );
          })}
        </select>
      </label>
      <div className="space-y-1">
        <span className="block font-semibold">{member.name} won't draw</span>
        <button type="button" className="nes-input input santa-pick-field" disabled={locked} onClick={() => setExcluding(true)} data-santa-excludes={member.name}>
          <span className={`min-w-0 flex-1 truncate ${excluded.length ? "" : "text-stone-500"}`}>{excluded.length ? namesText(excluded) : "Select names to exclude"}</span>
          <span aria-hidden>›</span>
        </button>
      </div>
      {setRules.error && <p className="text-xs text-red-600">{setRules.error.message}</p>}
      {excluding && <ExcludePopup group={group} member={member} onClose={() => setExcluding(false)} />}
    </li>
  );
}

/**
 * The organizer's rules for the draw, before it: whether members may ask to draw a wishlist (a switch; none while
 * wishlists are off), and who will draw whom or won't (folded away, open once any is set). The words are my drafts.
 */
function DrawRules({ group }: { group: SantaGroup }) {
  const setGroup = useSetSantaGroup();
  const locked = !!group.assignedAt;
  const anyRule = group.members.some((member) => member.pairedId || member.excludes.length);
  // Open at first when any rule is set; after that, as the organizer leaves it.
  const [openAtFirst] = useState(anyRule);
  return (
    <TileFrame title="Draw rules" color={SANTA_RED}>
      <div className="space-y-3 text-sm" data-santa-draw-rules>
        {locked && <p className="text-xs text-stone-500">Undo the draw first to change these.</p>}
        {group.wishlists && (
          <div className="flex items-start gap-3 border-b border-stone-200 pb-3 dark:border-stone-800">
            <div className="min-w-0 flex-1">
              <p id="santa-wish-picks" className="font-semibold">Let people pick whom they draw by wishlist</p>
              <p className="text-xs text-stone-500">
                {group.wishPicks ? "On: on their own page, everyone can ask to draw a wishlist they like. Whoever asks first gets that person." : "Off: nobody can ask to draw a wishlist; the draw only follows your rules below."}
              </p>
            </div>
            <SantaSwitch on={group.wishPicks} labelledBy="santa-wish-picks" disabled={locked || setGroup.isPending} onToggle={() => setGroup.mutate({ id: group.id, wishPicks: !group.wishPicks })} data-santa-wish-picks={group.wishPicks ? "on" : "off"} />
          </div>
        )}
        <details open={openAtFirst || undefined}>
          <summary className="cursor-pointer font-semibold">Pairs and exclusions (optional)</summary>
          <p className="mt-1 text-xs text-stone-500">Set who will draw whom, or who won't draw someone (their partner, say). The draw keeps these, before anyone's wishlist pick.</p>
          {group.members.length < 2 ? (
            <p className="mt-2 text-xs text-stone-500">Add people first.</p>
          ) : (
            <ul className="mt-1">
              {group.members.map((member) => (
                <RuleRow key={member.id} group={group} member={member} locked={locked} />
              ))}
            </ul>
          )}
        </details>
      </div>
    </TileFrame>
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
  const anyRule = group.members.some((member) => member.pairedId || member.excludes.length);

  return (
    <div className="space-y-4" data-santa-page="">
      <TileFrame title={`Secret Santa · ${group.members.length} ${group.members.length === 1 ? "person" : "people"}`} color={SANTA_RED}>
        <p className="mb-1 text-xs text-stone-500">Names save by themselves as you type.</p>
        <People group={group} />
        {group.assignedAt && <p className="pt-1 text-xs text-stone-500">To add or take out someone, undo the draw first.</p>}
        {/* The link under the names: the user's words. */}
        <div className="mt-3 space-y-2 border-t border-stone-200 pt-3 text-sm dark:border-stone-800">
          <p>Share the link with your friends/server. After they type in their name, they will see who they are a Secret Santa to{group.wishlists ? " and be able to input a wishlist" : ""}.</p>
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

      <Gifts group={group} />

      <DrawRules group={group} />

      <TileFrame title="The draw" color={SANTA_RED}>
        <div className="space-y-3 text-sm" data-santa-draw>
          <p data-santa-drawn={group.assignedAt ? "yes" : "no"}>{drawnText(group.assignedAt)}.</p>
          {asking === "draw" ? (
            <div className="flex flex-wrap items-center gap-2">
              <span>Draw the names now? Everyone gets someone at random, never themselves{anyRule ? ", following your pairs and exclusions" : ""}.</span>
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
