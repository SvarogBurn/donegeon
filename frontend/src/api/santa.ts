import type { SantaGift, SantaGroup, SantaJoined, SantaPage } from "../types";
import { api } from "./client";

const at = (id: string) => `/santa/${encodeURIComponent(id)}`;

export type SantaOwn = { id: string; code: string };

/** The user's own group (if they have one yet), and the groups they are in by their username. */
export const getSantas = () => api<{ group: SantaOwn | null; joined: SantaJoined[] }>("/santa");
export const getSantaGroup = (id: string) => api<SantaGroup>(at(id));
/** The user's group: made the first time, the same one after. */
export const startSantaGroup = () => api<SantaOwn>("/santa", { method: "POST" });
export const deleteSantaGroup = (id: string) => api(at(id), { method: "DELETE" });

export type SantaMemberInput = { name?: string; username?: string; email?: string };
export const addSantaMember = ({ id, ...body }: SantaMemberInput & { id: string }) => api<{ id: string }>(`${at(id)}/members`, { method: "POST", body });
export const editSantaMember = ({ id, memberId, ...body }: SantaMemberInput & { id: string; memberId: string }) => api(`${at(id)}/members/${encodeURIComponent(memberId)}`, { method: "PATCH", body });
export const removeSantaMember = ({ id, memberId }: { id: string; memberId: string }) => api(`${at(id)}/members/${encodeURIComponent(memberId)}`, { method: "DELETE" });
/** The organizer's picks: members may ask to draw someone by their wishlist, what they give, whether there are wishlists. */
export const setSantaGroup = ({ id, ...body }: { id: string; wishPicks?: boolean; gifts?: SantaGift[]; wishlists?: boolean }) => api(at(id), { method: "PATCH", body });
/** One person's rules: whom they will draw (null = anyone), whom they won't. */
export const setSantaRules = ({ id, memberId, ...body }: { id: string; memberId: string; pairedId?: string | null; excludes?: string[] }) => api(`${at(id)}/members/${encodeURIComponent(memberId)}/rules`, { method: "PATCH", body });
export const drawNames = (id: string) => api<{ assignedAt: string }>(`${at(id)}/assign`, { method: "POST" });
export const undoDraw = (id: string) => api(`${at(id)}/unassign`, { method: "POST" });
/** A member's own page put on the user's profile (their username written on it). */
export const claimSantaPage = (token: string) => api(`/santa/claim/${encodeURIComponent(token)}`, { method: "POST" });

// The links, which need no login.
const link = (token: string) => `/santa-link/me/${encodeURIComponent(token)}`;
export const getSantaPage = (token: string) => api<SantaPage>(link(token));
export const saveWishlist = ({ token, wishlist }: { token: string; wishlist: string }) => api(`${link(token)}/wishlist`, { method: "PUT", body: { wishlist } });
/** Before the draw: asks to draw whoever wrote the wishlist `id` (its key on this page); null takes it back. */
export const wantToDraw = ({ token, id }: { token: string; id: string | null }) => api<{ taken: boolean }>(`${link(token)}/want`, { method: "PUT", body: { id } });
/** The note that their wishlist changed, closed: `wishlist` (the one shown) is now seen. */
export const seenWishlist = ({ token, wishlist }: { token: string; wishlist: string }) => api(`${link(token)}/seen`, { method: "POST", body: { wishlist } });
export const getSantaByCode = (code: string) => api<{ organizer: string | null; assignedAt: string | null }>(`/santa-link/group/${encodeURIComponent(code)}`);
export const findMe = ({ code, name }: { code: string; name: string }) => api<{ token: string }>(`/santa-link/group/${encodeURIComponent(code)}/who`, { method: "POST", body: { name } });
