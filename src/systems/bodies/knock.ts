import { smooth } from './spring';

// Somebody is pushed, or thrown up a little by a car: a step or two, or a short
// flight and a landing on the feet, or a roll; then he stands again and nothing
// hurts. The whole way is worked out at the moment of the push, as a function of
// time: everybody in a room who knows the same few numbers sees the same.
// Pure maths, unit tested.

export interface Knock {
  /** Speed the person gets along the ground (m/s, world axes). */
  vx: number;
  vz: number;
  /** Speed upwards (m/s); left out: worked out from the push. */
  up?: number;
  /** 0..1, small differences between one push and the next. */
  seed?: number;
}

export interface KnockPlan {
  kind: 'stumble' | 'feet' | 'roll';
  /** Until he stands again (s). */
  seconds: number;
  /** Where he ends, from the place of the push (m). */
  x: number;
  z: number;
  /** Way of the flight, one metre long. */
  dx: number;
  dz: number;
  /** Speed at the start (m/s), along the ground and up. */
  speed: number;
  up: number;
  /** Until the ground is touched, and how long he rolls (s). */
  air: number;
  roll: number;
}

export interface KnockMoment {
  /** From the place of the push (m). */
  x: number;
  z: number;
  /** `feet`, `stumble`: soles above the ground. `roll`: only told while `free`, see `centre`. */
  y: number;
  /** Turned over so far, about the axis across the flight (rad); a whole turn at the end of a roll. */
  angle: number;
  /** Height of the middle of the body (m), as far as `free` says. */
  centre: number;
  /** 1 while the middle of the body flies or rolls, 0 when the legs carry it. */
  free: number;
  /** 0..1: how much the body is turned so that it rolls forward or backward, not over its side. */
  aligned: number;
  /** 0..1: arms and legs pulled in. */
  tuck: number;
  /** 0..1: how much the arms are thrown out. */
  arms: number;
  /** Seconds since the feet carry again; below 0 before that. */
  landed: number;
  done: boolean;
}

const G = 9.81;
/** Slower than this one only takes a step; from ROLL on one rolls (m/s). */
export const STUMBLE = 1.6,
  ROLL = 4;
/** No car throws anybody faster or higher than this: it is a game (m/s). */
const FASTEST = 5,
  HIGHEST = 4.1;
/** Middle of the body, standing and rolled up (m). */
const STANDING = 0.95,
  ROLLED = 0.4;
/** After the landing until he stands (s). */
export const RISE = 1.05;
/** Speed that is left after the flight, and the way it goes on the feet. */
const KEPT = 0.72,
  CATCH = 0.24;

export function planKnock(k: Knock): KnockPlan {
  const wanted = Math.hypot(k.vx, k.vz);
  const speed = Math.min(wanted, FASTEST);
  const dx = wanted > 1e-6 ? k.vx / wanted : 0,
    dz = wanted > 1e-6 ? k.vz / wanted : -1;
  const seed = k.seed ?? 0.5;
  const kind =
    (k.up ?? 0) < 1 && wanted < STUMBLE
      ? 'stumble'
      : wanted < ROLL
        ? 'feet'
        : 'roll';
  const plan: KnockPlan = {
    kind,
    seconds: 0,
    x: 0,
    z: 0,
    dx,
    dz,
    speed,
    up:
      kind === 'stumble'
        ? 0
        : Math.min(
            HIGHEST,
            Math.max(k.up ?? 1.1 + 0.38 * speed + 0.3 * (seed - 0.5), 1),
          ),
    air: 0,
    roll: 0,
  };
  if (kind === 'stumble') plan.seconds = 0.75;
  else if (kind === 'feet') {
    plan.air = (2 * plan.up) / G;
    plan.seconds = plan.air + RISE;
  } else {
    plan.air =
      (plan.up + Math.sqrt(plan.up ** 2 + 2 * G * (STANDING - ROLLED))) / G;
    plan.roll = 0.68 + 0.1 * seed;
    plan.seconds = plan.air + plan.roll + RISE;
  }
  const way = wayAt(plan, plan.seconds);
  plan.x = dx * way;
  plan.z = dz * way;
  return plan;
}

/** Ground covered while the speed changes evenly from a to b in `span` seconds, after t of them. */
const evenly = (a: number, b: number, span: number, t: number): number => {
  if (span <= 0) return 0;
  const at = Math.min(Math.max(t, 0), span);
  return a * at + ((b - a) * at * at) / (2 * span);
};

/** Way from the place of the push after t seconds (m). */
function wayAt(p: KnockPlan, t: number): number {
  if (p.kind === 'stumble') return evenly(p.speed, 0, 0.5, t);
  const after = p.speed * KEPT;
  const flown = evenly(p.speed, after, p.air, t);
  if (p.kind === 'feet')
    return flown + evenly(after * 0.45, 0, CATCH, t - p.air);
  return (
    flown +
    evenly(after, after * 0.3, p.roll, t - p.air) +
    evenly(after * 0.3, 0, CATCH, t - p.air - p.roll)
  );
}

/** Angle at which a roll meets the ground (rad): on the back of the shoulders. */
const TOUCH = 2.5;
const TURN = 2 * Math.PI;

export const newMoment = (): KnockMoment => ({
  x: 0,
  z: 0,
  y: 0,
  angle: 0,
  centre: STANDING,
  free: 0,
  aligned: 0,
  tuck: 0,
  arms: 0,
  landed: -1,
  done: false,
});

/** What the body does `t` seconds after the push; written to `out` and given back. */
export function knockAt(
  p: KnockPlan,
  t: number,
  out: KnockMoment,
): KnockMoment {
  const way = wayAt(p, t);
  out.x = p.dx * way;
  out.z = p.dz * way;
  out.done = t >= p.seconds;
  out.y = out.angle = out.free = out.aligned = out.tuck = out.arms = 0;
  out.centre = STANDING;
  out.landed = -1;
  if (t < 0 || out.done) {
    if (out.done) out.landed = t - (p.air + p.roll);
    return out;
  }
  if (p.kind === 'stumble') {
    // Over the feet in the way of the push, and back.
    const u = t / p.seconds;
    out.angle = 0.055 * p.speed * Math.sin(Math.PI * Math.sqrt(u)) * (1 - u);
    out.arms = 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.2));
    return out;
  }
  const u = Math.min(t / p.air, 1);
  if (p.kind === 'feet') {
    out.landed = t - p.air;
    if (t < p.air) {
      out.y = Math.max(p.up * t - (G * t * t) / 2, 0);
      out.arms = smooth(u * 4);
      out.tuck = 0.45 * Math.sin(Math.PI * u);
      out.angle = -0.06 * p.speed * Math.sin(Math.PI * u) * (1 - 0.4 * u);
    } else out.arms = 1 - smooth(out.landed / 0.3);
    return out;
  }
  const rolled = p.air + p.roll;
  out.landed = t - rolled;
  out.aligned =
    t < rolled ? smooth(u * 1.6) : 1 - smooth((t - rolled - 0.25) / 0.7);
  if (t < p.air) {
    out.free = 1;
    out.centre = STANDING + p.up * t - (G * t * t) / 2;
    out.angle = TOUCH * u ** 1.4;
    out.tuck = smooth((u - 0.25) / 0.7);
    out.arms = smooth(u * 5) * (1 - out.tuck);
    out.y = Math.max(out.centre - STANDING, 0);
  } else if (t < rolled) {
    const r = (t - p.air) / p.roll;
    // As fast as in the air when it touches, slower when the feet come down.
    const begin = ((TOUCH * 1.4) / p.air) * p.roll,
      way2 = TURN - TOUCH;
    const s = Math.min(begin / way2, 2.4);
    const e = 0.55;
    const r2 = r * r,
      r3 = r2 * r;
    out.angle =
      TOUCH +
      way2 * ((r3 - 2 * r2 + r) * s + (3 * r2 - 2 * r3) + (r3 - r2) * e);
    out.free = 1;
    out.centre = ROLLED;
    out.tuck = 1;
  } else {
    out.angle = TURN;
    out.free = 1 - smooth(out.landed / 0.16);
    out.centre = ROLLED;
    out.tuck = 1 - smooth(out.landed / 0.3);
  }
  return out;
}
