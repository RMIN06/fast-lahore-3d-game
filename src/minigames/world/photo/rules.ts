/**
 * Picture hunt: how well a photograph matches the picture. Place, direction and
 * zoom count; direction and zoom only once one stands near the right place.
 * Pure rules.
 */
export const PICTURES = 5,
  /** Tries for one picture; the best one counts. */
  TRIES = 3;
/** The frame of the camera takes this share of the screen's height (world-hud.css). */
export const FRAME = 0.76;
/** Lens of the game in first person (degrees, up and down). */
export const LENS = 75;
export const ZOOM = { least: 1, most: 3 } as const;
/** Asking for the way costs this many points of the picture. */
export const HINT_COST = 15;

const RAD = Math.PI / 180;
/** Lens (degrees) of the whole screen at this zoom, and of the picture in the frame. */
export const screenLens = (zoom: number): number =>
  (2 * Math.atan(Math.tan((LENS / 2) * RAD) / zoom)) / RAD;
export const pictureLens = (zoom: number): number =>
  (2 * Math.atan((FRAME * Math.tan((LENS / 2) * RAD)) / zoom)) / RAD;

export interface Match {
  /** Metres from the right place. */
  distance: number;
  /** Angle between the two directions (radians). */
  turn: number;
  /** Zoom of the player divided by the right one. */
  zoom: number;
}

/** 1 up to `good`, falling to 0 at `bad`. */
const fall = (v: number, good: number, bad: number) => {
  const t = Math.max(0, Math.min(1, (v - good) / (bad - good)));
  return 1 - t * t * (3 - 2 * t);
};
export interface Closeness {
  place: number;
  direction: number;
  zoom: number;
}
export function closeness(m: Match): Closeness {
  return {
    place: fall(m.distance, 0.7, 9),
    direction: fall(m.turn / RAD, 1.5, 24),
    zoom: fall(Math.abs(Math.log(m.zoom)), 0.05, 0.6),
  };
}
/** 0..100 for one photograph. */
export function photoScore(m: Match): number {
  const c = closeness(m);
  const there = Math.min(1, c.place * 2);
  return Math.round(
    100 * (0.45 * c.place + there * (0.38 * c.direction + 0.17 * c.zoom)),
  );
}

/** Angle between two directions given as yaw and pitch (three.js, radians). */
export function turnBetween(
  yawA: number,
  pitchA: number,
  yawB: number,
  pitchB: number,
): number {
  const dot =
    Math.sin(pitchA) * Math.sin(pitchB) +
    Math.cos(pitchA) * Math.cos(pitchB) * Math.cos(yawA - yawB);
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}

/** How warm somebody is, without giving the place away. */
export function warmth(distance: number): {
  text: string;
  value: number;
  tone: 'good' | 'warn' | 'bad' | 'plain';
} {
  const value = Math.max(0.03, 1 - Math.log1p(distance) / Math.log1p(160));
  if (distance < 1.2) return { text: 'Here!', value: 1, tone: 'good' };
  if (distance < 6) return { text: 'Hot', value, tone: 'good' };
  if (distance < 22) return { text: 'Warm', value, tone: 'warn' };
  if (distance < 60) return { text: 'Cool', value, tone: 'plain' };
  return { text: 'Cold', value, tone: 'bad' };
}

export interface Round {
  /** Best photograph of every picture so far. */
  scores: number[];
  tries: number;
  best: number;
  hint: boolean;
}
export const newRound = (): Round => ({
  scores: [],
  tries: 0,
  best: 0,
  hint: false,
});
/** One photograph taken. True when the next picture comes: good enough, or no tries left. */
export function shoot(r: Round, score: number): boolean {
  r.tries += 1;
  r.best = Math.max(r.best, Math.max(0, score - (r.hint ? HINT_COST : 0)));
  if (score < 90 && r.tries < TRIES) return false;
  next(r);
  return true;
}
/** Goes on with what there is (also for giving up on a picture). */
export function next(r: Round): void {
  r.scores.push(r.best);
  r.tries = 0;
  r.best = 0;
  r.hint = false;
}
export const totalOf = (r: Round) => r.scores.reduce((a, b) => a + b, 0);
export const starsOf = (total: number): 0 | 1 | 2 | 3 =>
  total >= 420 ? 3 : total >= 300 ? 2 : total >= 150 ? 1 : 0;

/** A few of many, in an order that keeps the walks short. */
export function chooseSpots<T extends { at: readonly number[] }>(
  all: readonly T[],
  from: readonly number[],
  random: () => number,
  count = PICTURES,
): T[] {
  const pool = [...all];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const left = pool.slice(0, count),
    out: T[] = [];
  let here = from;
  while (left.length) {
    const far = (s: T) => Math.hypot(s.at[0]! - here[0]!, s.at[2]! - here[2]!);
    left.sort((a, b) => far(a) - far(b));
    const spot = left.shift()!;
    out.push(spot);
    here = spot.at;
  }
  return out;
}

/** From here on a photograph of a friend counts for all. */
export const FOR_ALL = 70;
/**
 * A friend has a good photograph of picture `i` of `spots`. Pictures still to
 * be taken lose this one, a worse photograph gets better. True: it was yours just now.
 */
export function photoOfFriend<T>(
  r: Round,
  spots: T[],
  i: number,
  score: number,
): boolean {
  const at = r.scores.length;
  if (i < at) {
    r.scores[i] = Math.max(r.scores[i]!, score);
    return false;
  }
  spots.splice(at, 0, ...spots.splice(i, 1));
  r.scores.push(score);
  if (i !== at) return false;
  r.tries = 0;
  r.best = 0;
  r.hint = false;
  return true;
}
