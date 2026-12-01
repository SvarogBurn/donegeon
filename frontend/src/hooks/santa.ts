import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import * as santaApi from "../api/santa";
import { refresh } from "../lib/offline/changes";
import { refuse } from "../lib/refusal";
import { useInvalidating } from "./mutations";
import { SANTA } from "./queryKeys";

/** The user's group and the ones they are in; also the bell's, so asked for again now and then. */
export const useSantas = (enabled = true) => useQuery({ queryKey: SANTA, queryFn: santaApi.getSantas, enabled, refetchInterval: 5 * 60_000 });
export const useSantaGroup = (id: string) => useQuery({ queryKey: [...SANTA, "group", id], queryFn: () => santaApi.getSantaGroup(id) });
/** A member's own page, by their link: asked for again on coming back, so a draw made meanwhile shows. */
export const useSantaPage = (token: string) => useQuery({ queryKey: [...SANTA, "me", token], queryFn: () => santaApi.getSantaPage(token), staleTime: 0, retry: false });
export const useSantaByCode = (code: string) => useQuery({ queryKey: [...SANTA, "code", code], queryFn: () => santaApi.getSantaByCode(code), retry: false });

// The organizer's changes refresh the group and the list. A refusal shows next to the click.
const useSantaChange = <TArgs, TResult>(change: (args: TArgs) => Promise<TResult>, quiet = false) => useInvalidating(change, [SANTA], quiet ? undefined : refuse);

export const useStartSantaGroup = () => useSantaChange(santaApi.startSantaGroup, true);
export const useDeleteSantaGroup = () => useSantaChange(santaApi.deleteSantaGroup);
export const useRemoveSantaMember = () => useSantaChange(santaApi.removeSantaMember);
export const useSetSantaGroup = () => useSantaChange(santaApi.setSantaGroup);
export const useSetSantaRules = () => useSantaChange(santaApi.setSantaRules, true);
export const useDrawNames = () => useSantaChange(santaApi.drawNames);
export const useUndoDraw = () => useSantaChange(santaApi.undoDraw);
export const useFindMe = () => useSantaChange(santaApi.findMe, true);
export const useSeenWishlist = () => useSantaChange(santaApi.seenWishlist, true);
export const useWantToDraw = () => useSantaChange(santaApi.wantToDraw, true);
export const useClaimSantaPage = () => useSantaChange(santaApi.claimSantaPage, true);

/**
 * The fields that save by themselves (useAutoSave): a person added or changed by the organizer, a wishlist. Called
 * straight, not as mutations, so a save still goes out when its field is gone; then Secret Santa is asked for again. A
 * refusal shows on the field.
 */
export function useSantaSaves() {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const after = <T,>(sent: Promise<T>) => sent.finally(() => void refresh(queryClient, [SANTA]));
    return {
      add: (args: Parameters<typeof santaApi.addSantaMember>[0]) => after(santaApi.addSantaMember(args)),
      edit: (args: Parameters<typeof santaApi.editSantaMember>[0]) => after(santaApi.editSantaMember(args)),
      wishlist: (args: Parameters<typeof santaApi.saveWishlist>[0]) => after(santaApi.saveWishlist(args)),
    };
  }, [queryClient]);
}
