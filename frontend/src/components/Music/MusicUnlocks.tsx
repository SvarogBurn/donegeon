import { useEffect, useMemo } from "react";
import { useBarProgress } from "../Character/useUnlocks";
import { normalizeProfile } from "../../lib/character/profile";
import { unlockedMusic } from "../../lib/character/unlocks";
import { setUnlockedStyles } from "../../lib/music";
import { STYLE_IDS } from "../../lib/musicTracks";
import type { User } from "../../types";

/** Tells the music which styles the character's level has unlocked (lib/character/unlocks.ts), once the level is in. Draws nothing. */
export function MusicUnlocks({ user }: { user: User }) {
  const progress = useBarProgress()?.progress;
  const seen = useMemo(() => normalizeProfile(user.profile).seen ?? [], [user.profile]);
  // As text, so it is the same from one render to the next while nothing changes.
  const styles = progress ? unlockedMusic(progress, seen).join() : null;
  useEffect(() => {
    if (styles !== null) setUnlockedStyles(STYLE_IDS.filter((style) => styles.split(",").includes(style)));
  }, [styles]);
  return null;
}
