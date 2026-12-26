import type { Block } from './wreck/show';
import { BIG, CORNERS, LATE } from './wreck/fall';
import type { Hit } from './wreck/fall';
import { outOf } from './block';
import type { Vec3 } from '../types';

// The film of the demolition: where the camera stands at every moment, how much
// dust hangs around it, and what one hears. Pure numbers, all from the plan of
// the block and the place of the safe line.

export interface Shot {
  /** Seconds since the first blast at which it begins. */
  from: number;
  eye: Vec3;
  aim: Vec3;
  fov: number;
  /** At its end; without them the camera stands still. */
  eye2?: Vec3;
  aim2?: Vec3;
  fov2?: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Behind the player and the table, over the heads of the people. */
export function lineView(
  at: Vec3,
  yaw: number,
  back: number,
  up: number,
  side = 0,
): Vec3 {
  const fx = -Math.sin(yaw),
    fz = -Math.cos(yaw);
  return [
    at[0] - fx * back - fz * side,
    at[1] + up,
    at[2] - fz * back + fx * side,
  ];
}

export function shotsOf(block: Block, line: Vec3, yaw: number): Shot[] {
  const [x0, x1, z0, z1] = block.plan.room,
    mx = (x0 + x1) / 2,
    mz = (z0 + z1) / 2,
    top = block.plan.levels.at(-1)!;
  const p = (x: number, y: number, z: number) => outOf(block, x, y, z);
  const front = p(mx, top * 0.42, z0);
  return [
    {
      from: -99,
      eye: lineView(line, yaw, 3.9, 1.95, 1.15),
      aim: front,
      fov: 46,
      eye2: lineView(line, yaw, 3.3, 1.9, 1),
      fov2: 42,
    },
    // The two corners at the back, from the air.
    {
      from: CORNERS[2] - 0.22,
      eye: p(x1 + 34, 30, z1 + 30),
      aim: p(mx, 3, mz + 4),
      fov: 50,
      eye2: p(x1 + 30, 29, z1 + 33),
    },
    // Back to the people. Nothing happens. Then everything.
    {
      from: CORNERS[3] + 0.75,
      eye: lineView(line, yaw, 3.6, 1.8, -1.2),
      aim: front,
      fov: 44,
      eye2: lineView(line, yaw, 3.3, 1.7, -1.1),
      fov2: 40,
    },
    // Near and low: the wave of dust comes over the camera.
    {
      from: BIG + 1.75,
      eye: p(mx - 0.5, 1.3, z0 - 22),
      aim: p(mx + 1, 8.5, z0),
      fov: 64,
      eye2: p(mx - 1, 1.5, z0 - 27),
      aim2: p(mx + 1, 6, z0),
    },
    {
      from: BIG + 4.15,
      eye: lineView(line, yaw, 4.2, 2.1, 1.3),
      aim: p(mx, top * 0.5, z0),
      fov: 52,
      eye2: lineView(line, yaw, 3.8, 2, 1.2),
      fov2: 48,
    },
    // Everybody believes that it is over.
    {
      from: LATE - 1.1,
      eye: p(mx + 1.5, 2.1, z0 - 26),
      aim: p(mx, 6.5, z0),
      fov: 56,
      eye2: p(mx + 1.5, 1.9, z0 - 27.5),
      aim2: p(mx, 4, z0),
    },
    {
      from: LATE + 3.3,
      eye: lineView(line, yaw, 3.4, 1.75, -1.4),
      aim: front,
      fov: 44,
      eye2: lineView(line, yaw, 4.4, 2.3, -1.4),
    },
  ];
}

export interface View {
  eye: [number, number, number];
  aim: [number, number, number];
  fov: number;
}
/** Writes the camera at `t` into `out`; the number of the shot comes back. */
export function viewAt(
  shots: readonly Shot[],
  t: number,
  end: number,
  out: View,
): number {
  let n = 0;
  while (n < shots.length - 1 && t >= shots[n + 1]!.from) n += 1;
  const s = shots[n]!,
    from = Math.max(s.from, -1),
    to = shots[n + 1]?.from ?? end,
    k = Math.min(1, Math.max(0, (t - from) / Math.max(0.1, to - from)));
  for (let a = 0; a < 3; a += 1) {
    out.eye[a] = mix(s.eye[a]!, (s.eye2 ?? s.eye)[a]!, k);
    out.aim[a] = mix(s.aim[a]!, (s.aim2 ?? s.aim)[a]!, k);
  }
  out.fov = mix(s.fov, s.fov2 ?? s.fov, k);
  return n;
}

/** When the wave of dust has come `away` metres from the walls (s after the first blast). */
export function waveAt(away: number): number {
  // 20 m/s at first, braked by the air as in clouds.ts.
  const s = Math.min(0.96, (away * 0.3) / 20);
  return BIG + 1 - Math.log(1 - s) / 0.3;
}
/** 0..1: how thick the dust is around somebody `away` metres from the walls. */
export function coverAt(t: number, away: number): number {
  const come = waveAt(away),
    since = t - come;
  return (
    smooth(-0.7, 1.1, since) *
    Math.exp(-Math.max(0, since - 0.6) / 1.9) *
    Math.min(1, Math.exp(-(away - 25) / 95))
  );
}

export interface Cue {
  t: number;
  name: string;
  at?: Vec3;
  gain?: number;
  rate?: number;
}
/** Every sound of the fall, in its order. The hits are those that one sees. */
export function cuesOf(block: Block, hits: readonly Hit[], cars: Vec3): Cue[] {
  const [x0, x1, z0, z1] = block.plan.room,
    out: Cue[] = [];
  const middle = outOf(block, (x0 + x1) / 2, 4, (z0 + z1) / 2);
  (
    [
      [x1, z0],
      [x0, z0],
      [x0, z1],
      [x1, z1],
    ] as const
  ).forEach(([x, z], i) => {
    const at = outOf(block, x, 3, z);
    out.push({
      t: CORNERS[i]!,
      name: 'fx-bomb-crack',
      at,
      gain: 1.3,
      rate: 1 - i * 0.03,
    });
    out.push({ t: CORNERS[i]! + 0.12, name: 'fx-bomb-glass', at, gain: 0.9 });
    out.push({ t: CORNERS[i]! + 0.3, name: 'fx-bomb-windows', gain: 0.8 });
  });
  out.push({ t: 0.25, name: 'fx-bomb-wings', at: cars, gain: 1 });
  out.push({ t: BIG, name: 'fx-bomb-boom', gain: 1.15 });
  out.push({
    t: BIG + 0.12,
    name: 'fx-bomb-glass',
    at: middle,
    gain: 1.6,
    rate: 0.9,
  });
  out.push({ t: BIG + 0.35, name: 'fx-bomb-windows', gain: 1.3 });
  out.push({ t: BIG + 0.5, name: 'fx-bomb-ringing', gain: 1 });
  out.push({ t: BIG + 1.2, name: 'fx-bomb-stones', at: middle, gain: 1.4 });
  out.push({ t: BIG + 2.2, name: 'fx-bomb-wind', gain: 1 });
  out.push({ t: BIG + 5, name: 'fx-bomb-stones', at: middle, gain: 1 });
  // The hardest hits, not more than about four a second.
  let last = -1;
  for (const h of [...hits].sort((a, b) => a.t - b.t)) {
    if (h.t < last + 0.24 || h.t < BIG + 0.4) continue;
    last = h.t;
    out.push({
      t: h.t,
      name: 'fx-bomb-slab',
      at: outOf(block, h.x, Math.max(0.5, h.y), h.z),
      gain: Math.min(1.5, 0.6 + h.power / 400),
      rate: 0.85 + ((h.x * 7.3) % 1) * 0.3,
    });
  }
  out.push({
    t: LATE + 0.1,
    name: 'fx-bomb-stones',
    at: outOf(block, (x0 + x1) / 2, 6, z0),
    gain: 0.8,
  });
  out.push({
    t: LATE + 1.5,
    name: 'fx-bomb-boom',
    at: outOf(block, (x0 + x1) / 2, 2, z0 - 5),
    gain: 0.55,
    rate: 1.25,
  });
  return out.sort((a, b) => a.t - b.t);
}

/** Speed of the second look, from the air: slow where it matters. */
export const REPLAY = { from: BIG - 0.7, to: BIG + 8.5 };
export const paceAt = (t: number): number =>
  t < BIG + 2.6 ? 0.32 : mix(0.32, 1.1, smooth(BIG + 2.6, BIG + 5, t));

/** The camera of the second look circles the block like a kite. `s`: 0..1. */
export function kiteView(block: Block, s: number, out: View): void {
  const [x0, x1, z0, z1] = block.plan.room,
    mx = (x0 + x1) / 2,
    mz = (z0 + z1) / 2,
    a = mix(-2.35, -1.05, s),
    far = mix(74, 70, s);
  const e = outOf(
      block,
      mx + Math.cos(a) * far,
      mix(27, 42, s),
      mz + Math.sin(a) * far,
    ),
    l = outOf(block, mx, mix(6, 2, s), mz - 3);
  for (let i = 0; i < 3; i += 1) {
    out.eye[i] = e[i]!;
    out.aim[i] = l[i]!;
  }
  out.fov = 50;
}
