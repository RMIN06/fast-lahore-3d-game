import { create } from 'zustand';
import {
  FAIR,
  readWeather,
  towards,
  usualWeather,
  WEATHERS,
} from '../systems/weather';
import type { Weather, WeatherName, WeatherReport } from '../systems/weather';
import { season } from '../systems/time';
import { useClockStore } from './clock-store';
import { pretend, skyMinutes } from './pretend';

// Real weather goes with real Lahore time; on the fast day the player picks it.
// Without news, and on a fine fast day, winter mornings begin with some mist.

const ADDRESS = '/api/weather';
const ASK_EVERY_MS = 15 * 60_000;
/** After a failure: sooner, but without hammering. */
const ASK_AGAIN_MS = 4 * 60_000;
/** An answer that takes longer than this is no answer. */
const ANSWER_MS = 10_000;

interface WeatherState {
  /** What the service last said; undefined until then or when it does not answer. */
  report: WeatherReport | undefined;
  /** The player's choice for the fast day. */
  picked: WeatherName;
  pick: (picked: WeatherName) => void;
}

export const useWeatherStore = create<WeatherState>((set) => ({
  report: undefined,
  picked: 'fair',
  pick: (picked) => set({ picked }),
}));

let usual: Weather = FAIR,
  usualFor = -1;
/** A usual day of the season at this hour; worked out four times a game minute. */
function usualNow(): Weather {
  const key = season.day * 10_000 + Math.floor(skyMinutes() * 4);
  if (key !== usualFor) {
    usualFor = key;
    usual = usualWeather(skyMinutes());
  }
  return usual;
}

/** The weather a story shows for a while instead. */
export const heldWeather: { current?: Weather | undefined } = {};

/** The weather to draw now. */
export function weatherNow(): Weather {
  if (heldWeather.current) return heldWeather.current;
  if (pretend.weather) return pretend.weather;
  const { report, picked } = useWeatherStore.getState();
  if (useClockStore.getState().live) return report ?? usualNow();
  return picked === 'fair' ? usualNow() : WEATHERS[picked];
}

/**
 * The weather as it is drawn and heard this frame, on its way to `weatherNow`.
 * Not in the store: it changes every frame.
 */
export const weatherLook = {
  ...FAIR,
  /** The last lightning: when (s of its own clock, 0 never) and how far away (m). */
  flashAt: 0,
  flashFar: 1000,
  /** How wet the ground is, 0..1: it dries slowly after the rain. */
  wet: 0,
};
/** Seconds until news is nearly all in the picture, and until the ground is wet or dry again. */
const CHANGE_S = 14,
  SOAK_S = 25,
  DRY_S = 240;
let seconds = 0,
  nextFlash = 0,
  begun = false;

/** The weather in the picture, to be put back exactly by `restoreWeather`. */
export const keepWeather = () => ({ ...weatherLook, begun });
export function restoreWeather(kept: ReturnType<typeof keepWeather>): void {
  const { begun: was, ...look } = kept;
  begun = was;
  // A lightning of the past does not strike again.
  Object.assign(weatherLook, look, { flashAt: 0 });
  nextFlash = 0;
}
/** The next frame shows the weather as it is, not on its way: nobody has seen any yet. */
export const weatherAtOnce = (): void => {
  begun = false;
};

/** Moves the weather on by one frame. */
export function advanceWeather(delta: number): void {
  const to = weatherNow();
  // The first picture is already right; later the weather changes slowly.
  const share = begun ? 1 - Math.exp((-delta * 3) / CHANGE_S) : 1;
  Object.assign(weatherLook, towards(weatherLook, to, share));
  const { rain } = weatherLook;
  if (!begun) weatherLook.wet = Math.min(1, rain * 2);
  else {
    const goal = Math.min(1, rain * 2),
      speed = delta / (goal > weatherLook.wet ? SOAK_S : DRY_S);
    weatherLook.wet +=
      Math.sign(goal - weatherLook.wet) *
      Math.min(speed, Math.abs(goal - weatherLook.wet));
  }
  begun = true;
  seconds += delta;
  if (!to.thunder) nextFlash = 0;
  else if (!nextFlash) nextFlash = seconds + 3 + Math.random() * 6;
  else if (seconds > nextFlash) {
    weatherLook.flashAt = seconds;
    weatherLook.flashFar = 500 + 2600 * Math.random();
    nextFlash = seconds + 9 + 22 * Math.random();
  }
}

/**
 * A game wants a lightning now, `far` metres away. Never two within 1.4 s, so
 * the picture never flashes more than three times a second. False: too soon.
 */
export function strike(far: number): boolean {
  if (weatherLook.flashAt && seconds - weatherLook.flashAt < 1.4) return false;
  weatherLook.flashAt = seconds;
  weatherLook.flashFar = far;
  nextFlash = Math.max(nextFlash, seconds + 6);
  return true;
}

let sheltering = false;
/** Is it raining so that one looks for a roof? A little slow to change its mind. */
export function isWet(): boolean {
  const { rain } = weatherLook;
  sheltering = sheltering ? rain > 0.04 : rain > 0.15;
  return sheltering;
}

/** 0..1: how bright the last lightning still is. It flickers twice. */
export function flash(): number {
  const t = seconds - weatherLook.flashAt;
  if (!weatherLook.flashAt || t > 0.5) return 0;
  const near = Math.max(0.25, 1 - weatherLook.flashFar / 3400);
  return (
    near *
    (t < 0.08 ? 1 : t < 0.14 ? 0.15 : Math.max(0, 0.8 - (t - 0.14) * 2.4))
  );
}

async function ask(): Promise<boolean> {
  try {
    const reply = await fetch(ADDRESS, {
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    if (!reply.ok) throw new Error(String(reply.status));
    // The address also answers when it has no news itself.
    const report = readWeather(await reply.json(), Date.now());
    if (!report) throw new Error('no weather');
    useWeatherStore.setState({ report });
    return true;
  } catch {
    // Offline, no news, or a computer without this address (development): an old
    // report is kept while it is fresh, then the season's usual weather returns.
    const { report } = useWeatherStore.getState();
    if (report && Date.now() - report.at > 3 * 3600_000)
      useWeatherStore.setState({ report: undefined });
    return false;
  }
}

/** Keeps the report fresh while Lahore time is on. Returns a function that stops it. */
export function followWeather(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined,
    run = 0;
  const next = async () => {
    const mine = ++run;
    const well = useClockStore.getState().live ? await ask() : true;
    // Whoever was asked before the last switch of the clock sets no timer.
    if (mine === run)
      timer = setTimeout(() => void next(), well ? ASK_EVERY_MS : ASK_AGAIN_MS);
  };
  const again = () => {
    clearTimeout(timer);
    void next();
  };
  again();
  const stop = useClockStore.subscribe((s, p) => {
    if (s.live && !p.live) again();
  });
  return () => {
    run += 1;
    clearTimeout(timer);
    stop();
  };
}
