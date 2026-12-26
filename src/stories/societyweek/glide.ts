import type { Craft } from './fold';

// How a paper plane flies: it trades height for speed and back, slowly loses
// both, and turns when it leans. Metres, seconds; the throw goes along -z, x is
// to the right. No drawing in here.

const G = 9.81;
/** Speed at which it carries its own weight (m/s). */
const TRIM = 5.6;
export const LEAN = 0.62;

export interface Warm {
  /** Rising air over something hot. */
  x: number;
  z: number;
  r: number;
  /** m/s */
  up: number;
}
export interface Air {
  /** Steady wind (m/s): to the right, and along the throw. */
  side: number;
  tail: number;
  warm: readonly Warm[];
}
export interface Plane {
  x: number;
  y: number;
  z: number;
  /** Through the air (m/s). */
  speed: number;
  /** Climbs (+) or falls (rad). */
  climb: number;
  /** 0 flies along the throw, + to the left (three.js yaw). */
  yaw: number;
  /** Leans to the right (+). */
  lean: number;
  time: number;
  down: boolean;
  /** Slides on the grass (m/s). */
  slide: number;
  /** In rising air now: 0..1. */
  lift: number;
  top: number;
}

/** Best power; more than that and the nose goes up too far. */
export const SWEET = 0.78;
/** Bar while the button is held: up, and down again. */
export const power = (held: number): number => {
  const t = (held / 1.05) % 2;
  return t < 1 ? t : 2 - t;
};

export function launch(
  strength: number,
  yaw: number,
  up: number,
  from: readonly [number, number, number],
  into = {} as Plane,
): Plane {
  // Too much, and it shakes the speed off again.
  const extra = Math.max(0, strength - 0.86);
  return Object.assign(into, {
    x: from[0],
    y: from[1],
    z: from[2],
    speed: 4 + 6.6 * Math.min(strength, 0.86) - 15 * extra,
    climb: up + extra * 3,
    yaw,
    lean: 0,
    time: 0,
    down: false,
    slide: 0,
    lift: 0,
    top: from[1],
  });
}

/** `turn` -1 left … 1 right, `nose` -1 down … 1 up. */
export function glide(
  p: Plane,
  craft: Craft,
  air: Air,
  turn: number,
  nose: number,
  gust: number,
  dt: number,
  ground = 0,
): void {
  if (p.down) {
    if (p.slide <= 0) return;
    p.x -= Math.sin(p.yaw) * p.slide * dt;
    p.z -= Math.cos(p.yaw) * p.slide * dt;
    p.slide = Math.max(0, p.slide - 7 * dt);
    p.lean *= Math.exp(-6 * dt);
    p.climb *= Math.exp(-9 * dt);
    return;
  }
  p.time += dt;
  const want =
    Math.max(-1, Math.min(1, turn)) * LEAN +
    craft.pull * 0.2 +
    gust * 0.16 * (1.3 - craft.clean);
  p.lean += (want - p.lean) * Math.min(1, dt * 4.2);
  // Lift grows with the square of the speed, and with the nose up.
  const lift = (G / TRIM ** 2) * (1 + 0.34 * nose) * Math.cos(p.lean);
  const drag =
    G / TRIM ** 2 / (6.2 + 4.6 * craft.clean) + Math.abs(nose) * 0.004;
  const v = Math.max(1.2, p.speed);
  p.speed += (-G * Math.sin(p.climb) - drag * v * v) * dt;
  p.climb += ((lift * v * v - G * Math.cos(p.climb)) / v) * dt;
  // Paper swings up and down less and less.
  p.climb +=
    (-0.11 - p.climb) *
    Math.min(
      1,
      dt * (0.6 + 0.6 * craft.clean) * Math.min(1, 0.25 + p.time * 0.7),
    );
  p.climb = Math.max(-1.25, Math.min(1.1, p.climb));
  p.yaw -= ((G * Math.tan(p.lean)) / Math.max(4, v)) * dt * 0.42;
  p.lift = 0;
  for (const w of air.warm) {
    const d = Math.hypot(p.x - w.x, p.z - w.z);
    if (d < w.r && p.y < 7) p.lift = Math.max(p.lift, 1 - (d / w.r) ** 2);
  }
  const flat = Math.cos(p.climb) * p.speed;
  let rise = 0;
  if (p.lift > 0)
    for (const w of air.warm)
      if (Math.hypot(p.x - w.x, p.z - w.z) < w.r) rise = Math.max(rise, w.up);
  p.x += (-Math.sin(p.yaw) * flat + air.side + gust * 0.35) * dt;
  p.z += (-Math.cos(p.yaw) * flat - air.tail) * dt;
  p.y += (Math.sin(p.climb) * p.speed + rise * p.lift) * dt;
  p.top = Math.max(p.top, p.y);
  if (p.y <= ground + 0.035) {
    p.y = ground + 0.035;
    p.down = true;
    p.slide = Math.min(3.2, flat * 0.5);
  }
}
/** Measured along the ground from the throwing line; behind it is nothing. */
export const distance = (p: Plane): number =>
  p.z > 0 ? 0 : Math.hypot(p.x, p.z);

/** A whole flight without hands, for the others and for tests. */
export function flight(
  craft: Craft,
  strength: number,
  up: number,
  air: Air = { side: 0, tail: 0, warm: [] },
  yaw = 0,
): number {
  const p = launch(strength, yaw, up, [0, 1.75, 0]);
  for (let i = 0; i < 60 * 40 && !(p.down && p.slide <= 0); i += 1)
    glide(p, craft, air, 0, 0, 0, 1 / 60);
  return distance(p);
}
