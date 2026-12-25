// What the bat does with the ball: aim, moment and the kind of ball decide,
// nothing else. The same click always gives the same shot.
//
// Directions are seen by the batter: 0 is straight back over the bowler, +90°
// the off side (right), −90° the leg side (left), 180° behind.

export type How = 'ground' | 'loft' | 'block';
export type Length = 'full' | 'good' | 'short' | 'toss';
export type ShotName =
  | 'straight drive'
  | 'cover drive'
  | 'on drive'
  | 'cut'
  | 'late cut'
  | 'pull'
  | 'sweep'
  | 'glance'
  | 'block'
  | 'big hit';
export type Fit = 'right' | 'fair' | 'wrong';
export type Grade = 'perfect' | 'good' | 'edge' | 'miss';

export const DEG = Math.PI / 180;
/** Angle into −π…π. */
export const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** Seconds around the moment the ball is at the bat. */
export const PERFECT = 0.045,
  GOOD = 0.09,
  EDGE = 0.145;
/** A good, not perfect, one goes this far off the aim at most. */
const OFF = 15 * DEG;
/** Clicks earlier than this are not meant for this ball. */
export const TOO_SOON = 0.36;

const POWER = { ground: 30.5, loft: 30, block: 3.4 } as const;
const FITS: Record<Fit, { window: number; speed: number }> = {
  right: { window: 1.2, speed: 1 },
  fair: { window: 1, speed: 0.93 },
  wrong: { window: 0.72, speed: 0.8 },
};

/** The shot that belongs to a direction and a length. */
export function shotFor(aim: number, how: How, length: Length): ShotName {
  if (how === 'block') return 'block';
  const d = wrap(aim) / DEG;
  if (Math.abs(d) <= 60 && how === 'loft') return 'big hit';
  if (Math.abs(d) <= 18) return 'straight drive';
  if (d > 0) return d <= 58 ? 'cover drive' : d <= 118 ? 'cut' : 'late cut';
  if (d >= -50) return 'on drive';
  if (d >= -128) return length === 'full' ? 'sweep' : 'pull';
  return 'glance';
}

/**
 * Does the shot suit the ball? Full: drive or sweep. Short: cut or pull. A
 * ball wide of the off stump does not go to leg, one on the pads not to off.
 * `line` is where it passes the bat (m, + is the leg side).
 */
export function fitOf(shot: ShotName, length: Length, line: number): Fit {
  const drive =
    shot === 'straight drive' ||
    shot === 'cover drive' ||
    shot === 'on drive' ||
    shot === 'big hit';
  let v: number;
  if (shot === 'block') v = 1;
  else if (drive)
    v = length === 'full' || length === 'toss' ? 1 : length === 'good' ? 0 : -1;
  else if (shot === 'sweep') v = 1;
  else if (shot === 'cut' || shot === 'pull')
    v = length === 'short' ? 1 : length === 'full' ? -1 : 0;
  // Fine ones only use the pace of the ball.
  else v = length === 'full' ? 0 : 0.5;
  const off = shot === 'cut' || shot === 'late cut' || shot === 'cover drive';
  const leg =
    shot === 'pull' ||
    shot === 'sweep' ||
    shot === 'glance' ||
    shot === 'on drive';
  if (off && line > 0.12) v -= 1;
  if (leg && line < -0.32) v -= 1;
  if (off && line < -0.25) v += 0.5;
  if (leg && line > 0.05) v += 0.5;
  return v >= 1 ? 'right' : v >= 0 ? 'fair' : 'wrong';
}

export interface Stroke {
  grade: Grade;
  shot: ShotName;
  fit: Fit;
  /** Seconds after the right moment; negative is early. */
  error: number;
  /** Speed off the bat (m/s), direction and angle upwards (rad). */
  speed: number;
  angle: number;
  up: number;
}

export interface Meets {
  length: Length;
  line: number;
}

/** What a click `error` seconds after the right moment does. */
export function stroke(
  error: number,
  aim: number,
  how: How,
  ball: Meets,
  power = 1,
): Stroke {
  const e = Math.abs(error);
  const shot = shotFor(aim, how, ball.length);
  const fit = fitOf(shot, ball.length, ball.line);
  const { window, speed: share } = FITS[fit];
  const wide = window * (how === 'block' ? 1.45 : 1);
  const perfect = PERFECT * wide,
    good = GOOD * wide,
    edge = EDGE * wide;
  const early = error < 0;
  const base = { shot, fit, error };
  if (e > edge)
    return { ...base, grade: 'miss', speed: 0, angle: wrap(aim), up: 0 };
  // The bat comes round from the off side to leg: too early is further to leg,
  // too late further to off.
  const side = early ? -1 : 1;
  if (how === 'block') {
    const v = e <= good ? POWER.block : 7;
    return {
      ...base,
      grade: e <= perfect ? 'perfect' : e <= good ? 'good' : 'edge',
      speed: v,
      angle: wrap(aim * 0.4 + (e <= perfect ? 0 : side * e * 4)),
      up: -0.25,
    };
  }
  const full = POWER[how] * share * power;
  const lift = how === 'loft' ? 36 * DEG : 0.015;
  if (e <= perfect)
    return {
      ...base,
      grade: 'perfect',
      speed: full,
      angle: wrap(aim),
      up: lift,
    };
  if (e <= good) {
    const k = (e - perfect) / (good - perfect);
    return {
      ...base,
      grade: 'good',
      speed: full * (0.86 - 0.24 * k),
      angle: wrap(aim + side * OFF * k),
      // Early gets under it, late squeezes it down.
      up:
        lift +
        (how === 'loft'
          ? (early ? 14 : -7) * DEG * k
          : early
            ? 0.1 * k
            : -0.02),
    };
  }
  const k = (e - good) / (edge - good);
  if (early)
    // Leading edge: high up, not far, over the leg side of the aim.
    return {
      ...base,
      grade: 'edge',
      speed: full * (how === 'loft' ? 0.62 : 0.42) * (1 - 0.35 * k),
      angle: wrap(aim - OFF - 0.5 * k),
      up: (how === 'loft' ? 58 : 40) * DEG,
    };
  // Outside edge: thin and behind, the later the finer.
  return {
    ...base,
    grade: 'edge',
    speed: 15 + 3 * k,
    angle: wrap((138 + 34 * k) * DEG),
    up: how === 'loft' ? 0.3 : 0.1 - 0.14 * k,
  };
}

/** "Perfect", "A little early", … */
export function timingWord(s: Pick<Stroke, 'grade' | 'error'>): string {
  const side = s.error < 0 ? 'early' : 'late';
  return s.grade === 'perfect'
    ? 'Perfect'
    : s.grade === 'good'
      ? `A little ${side}`
      : s.grade === 'edge'
        ? `Too ${side}: edge`
        : `Far too ${side}`;
}
