import type { PlantKind } from '../../realism/manifest';
import type { Vec3 } from '../types';

// Keeps leaves out of the way between the lens and the late runner. Walls have
// boxes for the rays of the camera, bushes and crowns have none. The plants stay
// as they are: the lens comes closer, then higher, then to the side.

/** The leaves of one kind at size 1: how far out, and from where to where (m). */
export interface Leaves {
  r: number;
  low: number;
  high: number;
}
/**
 * Read off the models (rush-view.test.ts compares). Not here: what stays below
 * the knee, crowns that begin above every lens, and the ivy arch: one runs
 * through it, and the lens behind.
 */
export const LEAVES: Partial<Record<PlantKind, Leaves>> = {
  shade: { r: 3.9, low: 2.1, high: 11 },
  mango: { r: 4.2, low: 2, high: 9 },
  ashoka: { r: 1.1, low: 0, high: 10 },
  cycad: { r: 1, low: 0, high: 1.7 },
  banana: { r: 1.4, low: 0.4, high: 3.4 },
  ladypalm: { r: 1, low: 0, high: 1.9 },
  blossom: { r: 3, low: 2.1, high: 5.4 },
  hedge: { r: 0.55, low: 0, high: 1.25 },
  redhedge: { r: 0.55, low: 0, high: 0.95 },
  column: { r: 0.3, low: 0, high: 2 },
  ball: { r: 0.65, low: 0.1, high: 1.35 },
  topiary: { r: 0.68, low: 0.1, high: 2.15 },
  rose: { r: 0.5, low: 0, high: 1.15 },
  pot: { r: 0.6, low: 0.5, high: 1.2 },
  yucca: { r: 0.7, low: 0, high: 1.6 },
  lollipop: { r: 0.46, low: 0.9, high: 1.9 },
  thuja: { r: 0.6, low: 0, high: 1.4 },
  weeping: { r: 2.1, low: 1.5, high: 5.3 },
  umbrella: { r: 2.3, low: 1.6, high: 3.3 },
};
/** Middle size of the kinds whose size is thrown with dice. */
const SIZE = 1.02;

interface Plant {
  readonly kind: PlantKind;
  readonly x: number;
  readonly z: number;
  readonly y?: number;
  readonly s?: number;
}
export interface Leaf extends Leaves {
  x: number;
  z: number;
}

/** The lens keeps this far off the leaves (m). */
const EDGE = 0.15;
const CELL = 4;
const cell = (x: number, z: number) =>
  (Math.floor(x / CELL) + 2048) * 4096 + Math.floor(z / CELL) + 2048;

/** All leaves of the campus, found by place. */
export class LeafMap {
  private readonly cells = new Map<number, Leaf[]>();

  constructor(plants: readonly Plant[]) {
    for (const p of plants) {
      const l = LEAVES[p.kind];
      if (!l) continue;
      const s = p.s ?? SIZE,
        y = p.y ?? 0;
      const leaf = {
        x: p.x,
        z: p.z,
        r: l.r * s,
        low: y + l.low * s,
        high: y + l.high * s,
      };
      const far = leaf.r + EDGE;
      for (
        let x = Math.floor((p.x - far) / CELL);
        x * CELL <= p.x + far;
        x += 1
      )
        for (
          let z = Math.floor((p.z - far) / CELL);
          z * CELL <= p.z + far;
          z += 1
        ) {
          const key = cell(x * CELL, z * CELL);
          const there = this.cells.get(key);
          if (there) there.push(leaf);
          else this.cells.set(key, [leaf]);
        }
    }
  }

  /** Those that can be between two places at most 4 m apart; `out` is emptied first. */
  between(ax: number, az: number, bx: number, bz: number, out: Leaf[]) {
    out.length = 0;
    const x1 = Math.floor(Math.max(ax, bx) / CELL),
      z1 = Math.floor(Math.max(az, bz) / CELL);
    for (let x = Math.floor(Math.min(ax, bx) / CELL); x <= x1; x += 1)
      for (let z = Math.floor(Math.min(az, bz) / CELL); z <= z1; z += 1) {
        const there = this.cells.get(cell(x * CELL, z * CELL));
        if (!there) continue;
        for (const l of there) if (!out.includes(l)) out.push(l);
      }
    return out;
  }
}

/** Is this place in the leaves, `more` metres wider than they are? */
export const inLeaves = (
  l: Leaf,
  x: number,
  y: number,
  z: number,
  more = 0,
): boolean =>
  y > l.low - more &&
  y < l.high + more &&
  (x - l.x) ** 2 + (z - l.z) ** 2 < (l.r + more) ** 2;

/**
 * How far one gets from `a` along (dx, dy, dz) before the leaves begin (0..1),
 * 1 = all the way. Leaves round `a` itself do not count: no lens helps there.
 */
export function freeOf(
  l: Leaf,
  ax: number,
  ay: number,
  az: number,
  dx: number,
  dy: number,
  dz: number,
  more = 0,
): number {
  if (inLeaves(l, ax, ay, az, more)) return 1;
  const r = l.r + more,
    ox = ax - l.x,
    oz = az - l.z;
  const a = dx * dx + dz * dz,
    b = ox * dx + oz * dz,
    c = ox * ox + oz * oz - r * r;
  let from = 0,
    to = 1;
  if (a < 1e-9) {
    if (c >= 0) return 1;
  } else {
    const d = b * b - a * c;
    if (d <= 0) return 1;
    const root = Math.sqrt(d);
    from = Math.max(from, (-b - root) / a);
    to = Math.min(to, (-b + root) / a);
  }
  const low = l.low - more,
    high = l.high + more;
  if (Math.abs(dy) < 1e-9) {
    if (ay <= low || ay >= high) return 1;
  } else {
    const p = (low - ay) / dy,
      q = (high - ay) / dy;
    from = Math.max(from, Math.min(p, q));
    to = Math.min(to, Math.max(p, q));
  }
  return from < to ? from : 1;
}

/** It comes no closer than this for a plant. */
export const SHORTEST = 1.3;
export const LIFT = 0.7;
const SWING = 0.4;
/** Closer within 0.12 s, back within 0.8 s (m/s), and never more in one picture. */
const IN = { arm: 12, lift: 7, side: 4 };
const OUT = { arm: 1.8, lift: 0.9, side: 0.5 };
const STEP = 0.2;

const towards = (v: number, to: number, rate: number, dt: number) => {
  const most = Math.min(STEP, rate * dt);
  return v + Math.min(most, Math.max(-most, to - v));
};

export class LeafLens {
  /** What the lens gives now: shorter, higher, to the side (m). */
  cut = 0;
  lift = 0;
  side = 0;
  private readonly near: Leaf[] = [];

  constructor(private readonly map: LeafMap) {}

  /** Part of the way from `aim` to such a lens that is free (0..1). */
  private free(aim: Vec3, x: number, y: number, z: number): number {
    let k = 1;
    for (const l of this.near)
      k = Math.min(
        k,
        freeOf(
          l,
          aim[0],
          aim[1],
          aim[2],
          x - aim[0],
          y - aim[1],
          z - aim[2],
          EDGE,
        ),
      );
    return k;
  }

  /**
   * Moves `eye` out of the leaves on its way to `aim`. `open`: under the sky;
   * in a building nothing grows. `jump`: a cut to another picture, at once.
   */
  move(dt: number, aim: Vec3, eye: Vec3, open: boolean, jump = false): void {
    const dx = eye[0] - aim[0],
      dy = eye[1] - aim[1],
      dz = eye[2] - aim[2];
    const far = Math.hypot(dx, dy, dz),
      flat = Math.hypot(dx, dz);
    if (far < 1e-3 || flat < 1e-3) return;
    const shortest = Math.min(far, SHORTEST);
    // To the right of the picture, on the ground.
    const rx = dz / flat,
      rz = -dx / flat;
    let cut = 0,
      lift = 0,
      side = 0;
    if (open) {
      this.map.between(
        Math.min(aim[0], eye[0]) - SWING,
        Math.min(aim[2], eye[2]) - SWING,
        Math.max(aim[0], eye[0]) + SWING,
        Math.max(aim[2], eye[2]) + SWING,
        this.near,
      );
      const k = this.near.length ? this.free(aim, eye[0], eye[1], eye[2]) : 1;
      if (k * far >= shortest - 1e-6) cut = (1 - k) * far;
      else {
        cut = far - shortest;
        const s = shortest / far;
        const ok = (up: number, by: number) =>
          this.free(
            aim,
            aim[0] + dx * s + rx * by,
            aim[1] + dy * s + up,
            aim[2] + dz * s + rz * by,
          ) >= 1;
        const first = this.side < 0 ? -SWING : SWING;
        if (ok(LIFT / 2, 0)) lift = LIFT / 2;
        else if (ok(LIFT, 0)) lift = LIFT;
        else if (ok(LIFT, first)) [lift, side] = [LIFT, first];
        else if (ok(LIFT, -first)) [lift, side] = [LIFT, -first];
        else if (ok(0, first)) side = first;
        else if (ok(0, -first)) side = -first;
      }
    }
    if (jump) [this.cut, this.lift, this.side] = [cut, lift, side];
    else {
      this.cut = towards(this.cut, cut, cut > this.cut ? IN.arm : OUT.arm, dt);
      this.lift = towards(
        this.lift,
        lift,
        lift > this.lift ? IN.lift : OUT.lift,
        dt,
      );
      this.side = towards(
        this.side,
        side,
        Math.abs(side) > Math.abs(this.side) ? IN.side : OUT.side,
        dt,
      );
    }
    // A wall may have brought the lens closer than any plant would.
    const s = Math.max(shortest, far - this.cut) / far;
    eye[0] = aim[0] + dx * s + rx * this.side;
    eye[1] = aim[1] + dy * s + this.lift;
    eye[2] = aim[2] + dz * s + rz * this.side;
  }
}

let known: { plants: readonly Plant[]; map: LeafMap } | undefined;
/** The map of these plants; made once for each campus. */
export const leafMapOf = (plants: readonly Plant[]): LeafMap =>
  (known?.plants === plants
    ? known
    : (known = { plants, map: new LeafMap(plants) })
  ).map;
