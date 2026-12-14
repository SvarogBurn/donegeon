import { useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router";
import { musicOn, nowPlaying, onMusicChange, setMusicTheme, themeForPath, tickedStyles, unlockedStyles } from "../lib/music";

/** Whether the background music is switched on, on this device (lib/music.ts). */
export function useMusicOn(): boolean {
  return useSyncExternalStore(onMusicChange, musicOn);
}

/** What is playing now (null: nothing). */
export const useNowPlaying = () => useSyncExternalStore(onMusicChange, nowPlaying);

/** The styles ticked in Settings, and those unlocked (8-bit always). */
export const useTickedStyles = () => useSyncExternalStore(onMusicChange, tickedStyles);
export const useUnlockedStyles = () => useSyncExternalStore(onMusicChange, unlockedStyles);

/** The music follows the page: each part of the app has its theme (themeForPath). Used once, in App. */
export function usePageMusic() {
  const { pathname } = useLocation();
  const theme = themeForPath(pathname);
  useEffect(() => setMusicTheme(theme), [theme]);
}
