import { useAppStore } from '../state/app-store';

// Film tricks for all small games: black or red picture, shaking, slow motion,
// a heart that beats. `ScreenFx` draws them, `CameraFx` moves the camera, the
// host of the games slows the time. Everything is safe in unit tests.

export interface Look {
  /** 0..1: the picture goes black (words of a game stay readable over it). */
  black: number;
  /** 0..1: red light over everything. */
  red: number;
  /** 0..1: colours fade away. */
  grey: number;
  /** 0..1: dark edges, the middle stays clear. */
  edges: number;
  /** 0..1: white. Never more than three times a second. */
  white: number;
  /** Pixels of blur; expensive on a small laptop: short moments only. */
  blur: number;
}
const CLEAR: Look = {
  black: 0,
  red: 0,
  grey: 0,
  edges: 0,
  white: 0,
  blur: 0,
};
export const fx = {
  now: { ...CLEAR },
  goal: { ...CLEAR },
  /** Seconds each part needs for its way. */
  time: { ...CLEAR },
  shake: { strength: 0, left: 0, long: 1, speed: 18 },
  slow: { factor: 1, left: 0 },
  heart: { bpm: 0, strength: 1, since: 0, pulse: 0 },
};

/** `lookTo({ black: 1 }, 0.3)`: goes there in 0.3 s; 0 = at once. */
export function lookTo(to: Partial<Look>, seconds = 0.4): void {
  for (const key of Object.keys(to) as (keyof Look)[]) {
    fx.goal[key] = to[key]!;
    fx.time[key] = seconds;
    if (seconds <= 0) fx.now[key] = to[key]!;
  }
}
/** Shakes the camera: metres and seconds. 0.02 a door, 0.12 a fall, 0.5 an explosion. */
export function shake(strength: number, seconds: number, speed = 18): void {
  if (useAppStore.getState().settings.shake === false) return;
  const s = fx.shake;
  if (s.left > 0 && s.strength * (s.left / s.long) > strength) return;
  fx.shake = { strength, left: seconds, long: seconds, speed };
}
/** Time of the game runs at `factor` for so many real seconds. */
export function slowMotion(factor: number, seconds: number): void {
  fx.slow = { factor, left: seconds };
}
/** 0 stops it. 60 calm, 100 afraid, 150 caught. Sound and dark edges beat together. */
export function heartbeat(bpm: number, strength = 1): void {
  if (!fx.heart.bpm && bpm) fx.heart.since = 99;
  fx.heart.bpm = bpm;
  fx.heart.strength = strength;
}
/** Everything back to normal; the host calls it after every game as well. */
export function clearFx(seconds = 0.3): void {
  lookTo(CLEAR, seconds);
  heartbeat(0);
  fx.shake.left = 0;
  fx.slow.left = 0;
}
/** The player allows horror scenes (settings). Without it: the same scene, bright and short. */
export const mayScare = (): boolean =>
  useAppStore.getState().settings.scary !== false;

/** One picture further; `dt` in real seconds. Pure enough for tests. */
export function stepFx(dt: number, beat: () => void = () => undefined): void {
  for (const key of Object.keys(fx.now) as (keyof Look)[]) {
    const way = fx.goal[key] - fx.now[key];
    if (!way) continue;
    const full = key === 'blur' ? 8 : 1;
    const step = fx.time[key] > 0 ? (full * dt) / fx.time[key] : full;
    fx.now[key] =
      Math.abs(way) <= step
        ? fx.goal[key]
        : fx.now[key] + Math.sign(way) * step;
  }
  if (fx.shake.left > 0) fx.shake.left = Math.max(0, fx.shake.left - dt);
  if (fx.slow.left > 0) fx.slow.left = Math.max(0, fx.slow.left - dt);
  const h = fx.heart;
  h.pulse = Math.max(0, h.pulse - dt * 3.2);
  if (h.bpm > 0) {
    h.since += dt;
    if (h.since >= 60 / h.bpm) {
      h.since = 0;
      h.pulse = 1;
      beat();
    }
  }
}
export const gameSpeed = (): number => (fx.slow.left > 0 ? fx.slow.factor : 1);
