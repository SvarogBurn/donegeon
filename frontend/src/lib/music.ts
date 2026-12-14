// Background music: free recordings streamed from Wikimedia Commons (lib/musicTracks.ts), in the styles the user
// ticked of those their level has unlocked (8-bit from the start), each page playing the tracks that suit it first.
// With no connection, or a stream that won't come, the tune kept in the app plays (public/music), and the generated
// jazz band's tunes where they are on this computer (lib/generatedMusic: left out of Git, being AI-made, so a fresh
// clone and the deploy have none). Off until switched on (the ♪ in the task bar, or Settings › Theme and design), and
// kept per device. Nothing here may get in the way of the app: anything a browser refuses just stays silent, and
// starts at the next click or key (browsers, iPhones most of all, let sound start only from one).

import { DEFAULT_STYLES, STYLE_IDS, TRACKS, type MusicStyle, type StreamTrack, type TrackStyle } from "./musicTracks";
import { audio } from "./sounds";
import { readStored, writeStored } from "./storage";

export type MusicTheme = "tasks" | "news" | "notes" | "santa";

/** The theme for a page: News, Notes and Secret Santa have their own, every other page of the app the tasks'; logging in has none. */
export function themeForPath(path: string): MusicTheme | null {
  if (path === "/login" || path === "/signup") return null;
  if (path.startsWith("/news")) return "news";
  if (path.startsWith("/notes")) return "notes";
  if (path.startsWith("/secretsanta")) return "santa";
  return "tasks";
}

/** Anything that can play, as far as choosing goes. */
export interface Playable {
  id: string;
  styles: readonly TrackStyle[];
  mood: MusicTheme;
  /** Sung by a choir: plays only when "Choirs" is ticked. */
  choral?: boolean;
}

/** The styles that play: those ticked that are unlocked; with none of them, 8-bit. */
export function playingStyles(ticked: readonly MusicStyle[], unlocked: readonly MusicStyle[]): MusicStyle[] {
  const open = new Set<MusicStyle>([...DEFAULT_STYLES, ...unlocked]);
  const styles = ticked.filter((style) => open.has(style));
  return styles.length > 0 ? styles : [...DEFAULT_STYLES];
}

/** A page plays only its own tracks when it has at least this many in the styles playing; with fewer, all of them, so it isn't one track over and over. */
export const OWN_ENOUGH = 3;

/**
 * What may play on a page: Christmas music on Secret Santa's; elsewhere the tracks of the styles playing, the page's
 * own first (OWN_ENOUGH). Choirs only when `choral` (ticked in Settings).
 */
export function poolFor<T extends Playable>(theme: MusicTheme, items: readonly T[], styles: readonly MusicStyle[], choral = false): T[] {
  const allowed = choral ? items : items.filter((item) => !item.choral);
  if (theme === "santa") return allowed.filter((item) => item.styles.includes("christmas"));
  const wanted = new Set<TrackStyle>(styles);
  const ticked = allowed.filter((item) => item.styles.some((style) => wanted.has(style)));
  const own = ticked.filter((item) => item.mood === theme);
  return own.length >= OWN_ENOUGH ? own : ticked;
}

/** The next to play: any of the pool but the last few played (about half the pool's worth), so none comes round too soon. */
export function pickNext<T extends { id: string }>(pool: readonly T[], recent: readonly string[], random: () => number = Math.random): T | undefined {
  const keepOut = Math.min(pool.length - 1, Math.ceil(pool.length / 2));
  const avoid = new Set(keepOut > 0 ? recent.slice(-keepOut) : []);
  const fresh = pool.filter((item) => !avoid.has(item.id));
  const from = fresh.length > 0 ? fresh : pool;
  return from[Math.floor(random() * from.length)];
}

/** A tune of the generated band: what the band needs to play it is its own business. */
interface BandTune extends Playable {
  title: string;
  song: object;
}
interface Arranged {
  steps: number;
}

/** What the generated band offers (lib/generatedMusic/index.ts, on this computer only). */
interface Band {
  tunes: BandTune[];
  arrange(song: object): Arranged;
  stepTime(song: object, step: number): number;
  loopSeconds(song: object, arranged: Arranged): number;
  makeRoom(ctx: BaseAudioContext, out: AudioNode): AudioNode;
  playStep(ctx: BaseAudioContext, out: AudioNode, song: object, arranged: Arranged, step: number, start: number): void;
  beatSeconds(song: object): number;
}

// Empty where the folder isn't there (a fresh clone, the deploy): then there's no band.
const bandFiles = import.meta.glob<Band>("./generatedMusic/index.ts", { import: "band" });
let band: Band | null = null;
let loadingBand = false;

/** Fetches the band the first time music is wanted; its tunes join the rest from then on. */
function loadBand() {
  const load = Object.values(bandFiles)[0];
  if (!load || loadingBand) return;
  loadingBand = true;
  load().then(
    (loaded) => {
      band = loaded;
      everything = null;
    },
    () => {
      // No band, then.
    },
  );
}

/** One thing to play: a recording, or one of the band's tunes. `offline` when it needs no connection. */
interface Item extends Playable {
  title: string;
  artist?: string;
  offline: boolean;
  track?: StreamTrack;
  tune?: BandTune;
}

let everything: Item[] | null = null;
function items(): Item[] {
  everything ??= [
    ...TRACKS.map((track): Item => ({ id: track.id, title: track.title, artist: track.artist, styles: track.styles, mood: track.mood, choral: track.choral, offline: Boolean(track.offline), track })),
    ...(band?.tunes ?? []).map((tune): Item => ({ id: tune.id, title: tune.title, styles: tune.styles, mood: tune.mood, offline: true, tune })),
  ];
  return everything;
}

/** A recording at the measured loudness (its gain 0) plays at this; the band, which has no measure, at its own. Both under the tick sounds. */
const STREAM_LEVEL = 0.25;
const BAND_LEVEL = 0.5;
/** The crossfade between tracks, and the shorter fade out when the tab is hidden. */
const FADE = 0.6;
const PAUSE_FADE = 0.3;
/** A stream that stops coming for this long is given up for the next. */
const STALL_MS = 8000;
/** The band: how far ahead notes are put on the audio clock, how often that is topped up, and how many times round a tune plays. */
const AHEAD = 0.2;
/** In a hidden tab (playing in the background) the browser runs timers about once a second: the notes go further ahead. */
const AHEAD_HIDDEN = 1.5;
const TICK_MS = 40;
const ROUNDS = 2;
/** The device's own copy of the tune kept in the app, for playing with no connection. */
const OFFLINE_CACHE = "donegeon-music";

/** Something playing: it can be hushed while the tab is hidden, and stopped. */
interface Player {
  pause(): void;
  resume(): void;
  stop(): void;
  /** Plays again if it should be playing but isn't (the browser refused, or paused it): called from a click or key, or on coming back. */
  kick(): void;
}

interface Current {
  item: Item;
  player: Player;
  paused: boolean;
}

const ON_KEY = "donegeon.music";
const STYLES_KEY = "donegeon.music.styles";
const UNLOCKED_KEY = "donegeon.music.unlocked";
const CHORAL_KEY = "donegeon.music.choral";
const BACKGROUND_KEY = "donegeon.music.background";
let ticked: readonly MusicStyle[] | null = null;
let unlocked: readonly MusicStyle[] | null = null;
let theme: MusicTheme | null = null;
let current: Current | null = null;
/** The page the last track was picked for: a track picked on another page gives way to this one's own. */
let pickedFor: MusicTheme | null = null;
/** Tracks that failed to play, left out until the connection comes back or the music is switched on again. */
const failed = new Set<string>();
const recent: string[] = [];
const listeners = new Set<() => void>();
let wired = false;
/** A click or key has come: sound may start. */
let gestured = false;

const notify = () => listeners.forEach((listener) => listener());

/** For useSyncExternalStore: called when anything here changes (on or off, the styles, what is playing). */
export function onMusicChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** A yes or no kept on this device ("on", or nothing); changing it tells the listeners and the music. */
function storedFlag(key: string) {
  let value: boolean | null = null;
  return {
    get: (): boolean => (value ??= readStored(key) === "on"),
    set(next: boolean) {
      value = next;
      writeStored(key, next ? "on" : null);
      notify();
      sync();
    },
  };
}

const onFlag = storedFlag(ON_KEY);
const choralFlag = storedFlag(CHORAL_KEY);
const backgroundFlag = storedFlag(BACKGROUND_KEY);

/** Whether the music is switched on, on this device. */
export const musicOn = onFlag.get;

/** Switches the music on or off, here and for next time; switched on by a click, it starts at once, with every track tried again. */
export function setMusicOn(value: boolean) {
  if (value) {
    failed.clear();
    gestured = true;
  }
  onFlag.set(value);
}

/** Whether tracks sung by a choir may play (Settings: "Choirs"); off until ticked. */
export const choralOn = choralFlag.get;
export const setChoralOn = choralFlag.set;

/** Whether the music plays on while the app is out of sight (another tab, window, desktop or app); off until ticked. */
export const backgroundOn = backgroundFlag.get;
export const setBackgroundOn = backgroundFlag.set;

/** A list of styles as kept: the known ones, in the usual order. */
function stylesFrom(text: string | null): MusicStyle[] | null {
  try {
    const kept: unknown = JSON.parse(text ?? "null");
    return Array.isArray(kept) ? STYLE_IDS.filter((style) => kept.includes(style)) : null;
  } catch {
    return null;
  }
}

/** The styles ticked in Settings, on this device; 8-bit until changed. Some may not be unlocked (playingStyles leaves those out). */
export function tickedStyles(): readonly MusicStyle[] {
  ticked ??= stylesFrom(readStored(STYLES_KEY)) ?? DEFAULT_STYLES;
  return ticked;
}

export function setTickedStyles(styles: readonly MusicStyle[]) {
  ticked = STYLE_IDS.filter((style) => styles.includes(style));
  writeStored(STYLES_KEY, JSON.stringify(ticked));
  notify();
  sync();
}

/** The styles the character's level has unlocked (8-bit always); kept on the device too, so a visit starts with them before the level is in. */
export function unlockedStyles(): readonly MusicStyle[] {
  unlocked ??= stylesFrom(readStored(UNLOCKED_KEY)) ?? DEFAULT_STYLES;
  return unlocked;
}

/** From the character's progress (components/Music/MusicUnlocks.tsx). */
export function setUnlockedStyles(styles: readonly MusicStyle[]) {
  const next = STYLE_IDS.filter((style) => DEFAULT_STYLES.includes(style) || styles.includes(style));
  if (next.join() === unlockedStyles().join()) return;
  unlocked = next;
  writeStored(UNLOCKED_KEY, JSON.stringify(next));
  notify();
  sync();
}

/** What is playing now, for the ♪'s tooltip and Settings; null when nothing is. */
export interface NowPlaying {
  id: string;
  title: string;
  artist?: string;
}
let playing: NowPlaying | null = null;
export const nowPlaying = () => playing;

/** The theme of the page now on the screen (null: none); a track the new page may play too carries on. */
export function setMusicTheme(next: MusicTheme | null) {
  if (next === theme) return;
  theme = next;
  sync();
}

/** Skips to another track for the same page. */
export function skipTrack() {
  if (!current || !theme) return;
  end();
  next(theme);
  publish();
}

/** Whether the page may make a sound yet: browsers keep it silent until the first click or key. */
const activated = () => gestured || (typeof navigator !== "undefined" && navigator.userActivation?.hasBeenActive === true);
const online = () => typeof navigator === "undefined" || navigator.onLine !== false;
const visible = () => document.visibilityState === "visible";

/** Whether the music should be sounding now, as far as the page goes: in sight, or allowed to play in the background. */
const audible = () => visible() || backgroundOn();

/**
 * At every click or key, while it is still the browser's own event: the one moment a browser (an iPhone's above all)
 * lets sound start or come back. Wakes the audio, starts what should play, and plays again what was refused.
 */
function unlock() {
  gestured = true;
  if (!musicOn() || theme === null) return;
  try {
    audio();
  } catch {
    // No audio here.
  }
  sync();
  current?.player.kick();
}

/** Back in sight (shown again, the page restored, the window focused): carries on; what the browser won't allow yet waits for the next click. */
function cameBack() {
  sync();
  if (current && !current.paused && audible()) {
    try {
      audio();
    } catch {
      // No audio here.
    }
    current.player.kick();
  }
}

/** The page listens once for what changes whether, or what, music can play: being hidden or shown, the connection, and clicks and keys. */
function wire() {
  if (wired || typeof document === "undefined") return;
  wired = true;
  document.addEventListener("visibilitychange", cameBack);
  window.addEventListener("pageshow", cameBack);
  window.addEventListener("focus", cameBack);
  window.addEventListener("offline", sync);
  window.addEventListener("online", () => {
    failed.clear();
    sync();
  });
  // The events browsers count as the user's: a touch counts when it lifts, a mouse when it presses.
  for (const type of ["pointerup", "touchend", "click", "keydown"]) window.addEventListener(type, unlock, true);
}

/** What may play on a page now: with no connection only what is kept here, and never what failed; with nothing left, the tune kept in the app. */
function poolNow(page: MusicTheme): Item[] {
  const usable = items().filter((item) => !failed.has(item.id) && (item.offline || online()));
  const pool = poolFor(page, usable, playingStyles(tickedStyles(), unlockedStyles()), choralOn());
  return pool.length > 0 ? pool : usable.filter((item) => item.track?.offline);
}

/** Whether what plays may go on, on `page`: it may play there, and it is the page's own, or was picked there, or the page has none of its own. */
function keeps(item: Item, page: MusicTheme, pool: readonly Item[]) {
  if (!pool.some((other) => other.id === item.id)) return false;
  return pickedFor === page || item.mood === page || !pool.some((other) => other.mood === page);
}

/** Starts, pauses, changes or stops what plays, from the switch, the page, the styles, the tab being in sight, the connection, and activation. */
function sync() {
  wire();
  const page = musicOn() ? theme : null;
  if (page === null) {
    end();
    return publish();
  }
  loadBand();
  keepOffline();
  if (!activated() || !audible()) {
    if (current && !current.paused) {
      current.player.pause();
      current.paused = true;
    }
    return publish();
  }
  const still = current;
  if (still && keeps(still.item, page, poolNow(page))) {
    pickedFor = page;
    if (still.paused) {
      still.player.resume();
      still.paused = false;
    }
    return publish();
  }
  end();
  next(page);
  publish();
}

function end() {
  current?.player.stop();
  current = null;
}

/** Starts the next track for a page (on coming to the page, one of its own if it has any); when it ends, or fails, the one after. */
function next(page: MusicTheme) {
  const pool = poolNow(page);
  const own = pool.filter((item) => item.mood === page);
  const item = pickNext(pickedFor !== page && own.length > 0 ? own : pool, recent);
  pickedFor = page;
  if (!item) return;
  recent.push(item.id);
  if (recent.length > 30) recent.shift();
  const done = () => {
    if (current?.item !== item) return;
    current = null;
    sync();
  };
  const fail = () => {
    failed.add(item.id);
    done();
  };
  try {
    const player = item.tune && band ? playTune(band, item.tune, done) : playStream(item.track!, done, fail);
    current = { item, player, paused: false };
  } catch {
    // No music, then.
    failed.add(item.id);
  }
}

/** Tells the page and the listeners what plays now. */
function publish() {
  const item = current && !current.paused ? current.item : null;
  // On the page for the tests and for a look in the inspector.
  if (item && theme) {
    document.documentElement.dataset.music = theme;
    document.documentElement.dataset.musicTrack = item.id;
  } else {
    delete document.documentElement.dataset.music;
    delete document.documentElement.dataset.musicTrack;
  }
  if ((item?.id ?? null) === (playing?.id ?? null)) return;
  playing = item && { id: item.id, title: item.title, artist: item.artist };
  notify();
}

/** Moves a gain to `to` over `seconds`, from wherever it is. */
function ramp(gain: AudioParam, to: number, seconds: number) {
  const now = audio().currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(to, now + seconds);
}

const fileUrls = new Map<string, Promise<string | null>>();

/** A file kept in the app, from the device's own copy (fetched and kept the first time): a blob's address, so it plays with no connection. */
function keptUrl(src: string): Promise<string | null> {
  let url = fileUrls.get(src);
  if (!url) {
    url = (async () => {
      try {
        const cache = await caches.open(OFFLINE_CACHE);
        let response = await cache.match(src);
        if (!response) {
          const fetched = await fetch(src);
          if (!fetched.ok) return null;
          await cache.put(src, fetched.clone());
          response = fetched;
        }
        return URL.createObjectURL(await response.blob());
      } catch {
        return null;
      }
    })();
    fileUrls.set(src, url);
    // Not kept: tried again next time.
    void url.then((kept) => kept ?? fileUrls.delete(src));
  }
  return url;
}

/** Gets the tune kept in the app onto the device while there is a connection, for when there isn't. */
function keepOffline() {
  if (typeof caches === "undefined") return;
  for (const track of TRACKS) if (track.offline) void keptUrl(track.sources[0].src);
}

/** Plays a recording through the page's audio, so its loudness can be set and faded (an <audio>'s own volume can't be, on iPhones). */
function playStream(track: StreamTrack, onEnd: () => void, onFail: () => void): Player {
  const ctx = audio();
  const element = new Audio();
  element.crossOrigin = "anonymous";
  element.preload = "auto";
  const fader = ctx.createGain();
  fader.gain.value = 0;
  ctx.createMediaElementSource(element).connect(fader).connect(ctx.destination);
  const level = STREAM_LEVEL * 10 ** (track.gain / 20);
  const sources = track.sources.filter((source) => element.canPlayType(source.type) !== "");
  let index = 0;
  let paused = false;
  let stopped = false;
  /** It has played: a stall after that is the connection's, not the track's. */
  let started = false;
  let stall: ReturnType<typeof setTimeout> | undefined;

  const quiet = () => clearTimeout(stall);
  // Only while it could be heard: with the audio asleep (the app away, no click yet) nothing comes, and that's no fault of the track's.
  const watch = () => {
    quiet();
    if (paused || stopped || ctx.state !== "running" || !audible()) return;
    stall = setTimeout(() => finish(started ? onEnd : onFail), STALL_MS);
  };
  const finish = (then: () => void) => {
    if (stopped) return;
    stop();
    then();
  };
  // Refused (no click yet, or the app was away): it waits for the next click or key, which kicks it.
  const play = () => {
    element.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "NotAllowedError") quiet();
    });
  };
  const load = async () => {
    const source = sources[index];
    if (!source) return void setTimeout(() => finish(onFail), 0);
    const src = track.offline ? ((await keptUrl(source.src)) ?? source.src) : source.src;
    if (stopped) return;
    element.src = src;
    watch();
    if (!paused) play();
  };
  element.addEventListener("error", () => {
    if (stopped) return;
    index++;
    void load();
  });
  element.addEventListener("ended", () => finish(onEnd));
  element.addEventListener("waiting", watch);
  element.addEventListener("stalled", watch);
  element.addEventListener("playing", () => {
    started = true;
    quiet();
    if (!paused && !stopped) ramp(fader.gain, level, FADE);
  });
  element.addEventListener("timeupdate", quiet);

  function stop() {
    stopped = true;
    quiet();
    try {
      ramp(fader.gain, 0, FADE);
    } catch {
      // Already gone.
    }
    setTimeout(() => {
      element.pause();
      element.removeAttribute("src");
      element.load();
      fader.disconnect();
    }, FADE * 1000 + 100);
  }

  void load();
  return {
    pause() {
      paused = true;
      quiet();
      ramp(fader.gain, 0, PAUSE_FADE);
      setTimeout(() => paused && element.pause(), PAUSE_FADE * 1000);
    },
    resume() {
      paused = false;
      ramp(fader.gain, level, FADE);
      play();
      watch();
    },
    kick() {
      if (paused || stopped || !element.getAttribute("src") || !element.paused) return;
      play();
      watch();
    },
    stop,
  };
}

const arranged = new WeakMap<object, Arranged>();
/** A tune worked out once, the first time it plays. */
function arrangedOf(player: Band, song: object) {
  let ready = arranged.get(song);
  if (!ready) arranged.set(song, (ready = player.arrange(song)));
  return ready;
}

/** Plays one of the generated band's tunes, twice round (ROUNDS), its notes put on the audio clock a little ahead. */
function playTune(player: Band, tune: BandTune, onEnd: () => void): Player {
  const ctx = audio();
  const song = tune.song;
  const ready = arrangedOf(player, song);
  const fader = ctx.createGain();
  fader.gain.setValueAtTime(0, ctx.currentTime);
  fader.gain.linearRampToValueAtTime(BAND_LEVEL, ctx.currentTime + FADE);
  fader.connect(player.makeRoom(ctx, ctx.destination));
  let round = 0;
  let step = 0;
  // When the tune began, this time round.
  let begun = ctx.currentTime + 0.1;
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;

  const top = () => {
    // Hidden for a while, the clock ran on without us: carry on from now instead of rushing to catch up.
    if (begun + player.stepTime(song, step) < ctx.currentTime - 0.2) begun = ctx.currentTime + 0.05 - player.stepTime(song, step);
    const ahead = visible() ? AHEAD : AHEAD_HIDDEN;
    while (begun + player.stepTime(song, step) < ctx.currentTime + ahead) {
      player.playStep(ctx, fader, song, ready, step, begun);
      if (++step < ready.steps) continue;
      step = 0;
      begun += player.loopSeconds(song, ready);
      if (++round < ROUNDS) continue;
      // The last chord rings a breath, then the next.
      clearInterval(timer);
      const rest = Math.max(0, begun - ctx.currentTime) + 2 * player.beatSeconds(song);
      setTimeout(() => {
        if (stopped) return;
        stop();
        onEnd();
      }, rest * 1000);
      return;
    }
  };
  const run = () => {
    top();
    if (round >= ROUNDS) return;
    timer = setInterval(() => {
      try {
        top();
      } catch {
        clearInterval(timer);
      }
    }, TICK_MS);
  };

  function stop() {
    stopped = true;
    clearInterval(timer);
    try {
      ramp(fader.gain, 0, FADE);
    } catch {
      // Already gone.
    }
    setTimeout(() => fader.disconnect(), (FADE + AHEAD_HIDDEN + 0.5) * 1000);
  }

  run();
  return {
    pause() {
      clearInterval(timer);
      ramp(fader.gain, 0, PAUSE_FADE);
    },
    resume() {
      if (round >= ROUNDS) return;
      begun = ctx.currentTime + 0.1 - player.stepTime(song, step);
      ramp(fader.gain, BAND_LEVEL, FADE);
      run();
    },
    // Made on the audio clock: it sounds again as soon as the audio wakes (audio(), from the click).
    kick() {},
    stop,
  };
}
