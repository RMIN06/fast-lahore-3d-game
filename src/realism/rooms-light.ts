import { skyAt } from '../systems/sky';
import type { SkyLook } from '../systems/sky';
import type { Rect } from '../systems/interior';
import { lightCentres, SIDES } from './rooms-plan';
import type { Cell } from './rooms-plan';

/**
 * Light inside rooms, worked out once per vertex when a floor is built: ceiling panels
 * and windows are treated as small glowing areas, plus one soft bounce. Two channels stay
 * separate (lamps, daylight) so the clock only changes two shader colours at run time.
 * Pure maths, no three.js; safe to call from any thread.
 *
 * @example
 * const groups = lightGroups(planFloor(layout, floor));
 * lightAt(groups.get(cell)!, u, cell.y0, v, 0, 1, 0, [0, 0]); // [lamp, daylight] on the floor
 */
export interface RoomLight {
  /** x, z of every ceiling light; all hang at `y`. */
  lamps: Float32Array;
  y: number;
  /** Strength of one lamp so that the room reaches its level. */
  power: number;
  lampBounce: number;
  /** x, y, z, inward normal x, z, strength of every window. */
  windows: Float32Array;
  dayBounce: number;
}

const DAY_POWER = 3.4;
/** Lamps further away than this no longer matter (m). */
const REACH = 9;

const lampSum = (
  l: Pick<RoomLight, 'lamps' | 'y'>,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
): number => {
  const h = l.y - y;
  if (h <= 0.02) return 0;
  let sum = 0;
  for (let i = 0; i < l.lamps.length; i += 2) {
    const dx = l.lamps[i]! - x,
      dz = l.lamps[i + 1]! - z;
    const d2 = dx * dx + dz * dz + h * h;
    if (d2 > REACH * REACH) continue;
    const facing = dx * nx + h * ny + dz * nz;
    if (facing > 0) sum += (facing * h) / (d2 * (d2 + 0.12));
  }
  return sum / Math.PI;
};

/** Light of one space; pass every cell that shares its box (a hall and its open room). */
export function roomLight(cells: readonly Cell[]): RoomLight {
  const first = cells[0]!;
  const box = first.box,
    W = box.u1 - box.u0,
    D = box.v1 - box.v0;
  const s = first.light;
  const us = lightCentres(W, s.pitch[0], s.half[0], s.offset[0]),
    vs = lightCentres(D, s.pitch[1], s.half[1], s.offset[1]);
  const lamps = new Float32Array(
    us.flatMap((u) => vs.flatMap((v) => [box.u0 + u, box.v0 + v])),
  );
  const light: RoomLight = {
    lamps,
    y: first.y1,
    power: 0,
    lampBounce: 0,
    windows: new Float32Array(0),
    dayBounce: 0,
  };
  // The middle of the floor gets the level asked for.
  let mean = 0;
  for (const [fu, fv] of [
    [0.5, 0.5],
    [0.35, 0.4],
    [0.62, 0.55],
    [0.4, 0.65],
    [0.6, 0.35],
  ] as const)
    mean +=
      lampSum(light, box.u0 + W * fu, first.y0, box.v0 + D * fv, 0, 1, 0) / 5;
  if (mean > 0) {
    light.power = (s.level * 0.72) / mean;
    light.lampBounce = s.level * 0.36;
  } else light.lampBounce = s.level * 0.8; // no lamp fits: light from next door

  const windows: number[] = [];
  let flux = 0;
  for (const c of cells)
    for (const name of SIDES) {
      const side = c.sides[name],
        sign = name === 'u0' || name === 'v0' ? 1 : -1;
      for (const o of side.openings) {
        const glow =
          o.kind === 'window'
            ? c.window.frosted
              ? 0.6
              : 1
            : o.kind === 'entrance'
              ? 0.8
              : o.kind === 'open' && c.kind === 'hall' && o.b - o.a > 2.6
                ? 0.25
                : 0;
        if (!glow) continue;
        const area = (o.b - o.a) * (o.y1 - o.y0),
          mid = (o.a + o.b) / 2,
          along = name[0] === 'v';
        // Tall or wide openings count as two lights so nothing gets too hot close by.
        for (const f of [0.3, 0.7]) {
          const h = c.y0 + o.y0 + (o.y1 - o.y0) * f;
          windows.push(
            along ? mid : side.at,
            h,
            along ? side.at : mid,
            along ? 0 : sign,
            along ? sign : 0,
            (area * glow * DAY_POWER) / 2,
          );
        }
        flux += area * glow * DAY_POWER;
      }
    }
  light.windows = new Float32Array(windows);
  const surface = 2 * (W * D + (W + D) * (first.y1 - first.y0));
  light.dayBounce = Math.min(0.55, (1.1 * flux) / surface);
  return light;
}

/** Lamp and daylight arriving at a point with a unit normal; written to `out`. */
export function lightAt(
  l: RoomLight,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  out: [number, number],
): [number, number] {
  // Ceilings only get what bounces off the floor, but all of it, so white tiles stay white.
  const up = ny < -0.5 ? 1.75 : 1;
  let day = 0;
  const w = l.windows;
  for (let i = 0; i < w.length; i += 6) {
    const dx = w[i]! - x,
      dy = w[i + 1]! - y,
      dz = w[i + 2]! - z;
    const facing = dx * nx + dy * ny + dz * nz;
    const leaving = -(dx * w[i + 3]! + dz * w[i + 4]!);
    if (facing <= 0 || leaving <= 0) continue;
    const d2 = dx * dx + dy * dy + dz * dz;
    day += (w[i + 5]! * facing * leaving) / (Math.PI * d2 * (d2 + 0.5));
  }
  out[0] = l.power * lampSum(l, x, y, z, nx, ny, nz) + l.lampBounce * up;
  out[1] = Math.min(1.5, day) + l.dayBounce * up;
  return out;
}

export interface Levels {
  /** Lamp light on surfaces, and how bright a lamp itself looks. */
  panel: number;
  emit: number;
  /** Daylight from the windows, linear RGB. */
  day: [number, number, number];
  /** Direct sun on the floor, linear RGB, and its direction (world). */
  sun: [number, number, number];
  direction: [number, number, number];
  /** Brightness of the sky and garden seen through windows. */
  outside: number;
  /** Lamp light for people and furniture (hemisphere light intensity). */
  fill: number;
  /** 1 by day, 0 at night. */
  daytime: number;
}

/**
 * Light levels for a time of day. The camera exposure changes from day to night
 * outdoors; indoors that is undone so lamps look equally bright at any hour.
 */
export function roomLevels(
  minutes: number,
  look: SkyLook = skyAt(minutes),
): Levels {
  const steady = 0.95 / look.exposure;
  const lamps = 0.72 + 0.28 * (1 - look.day);
  const sky = look.middle.map((c, i) => c * 0.55 + look.light[i]! * 0.45);
  const lift =
    (Math.min(1.15, 0.92 / Math.max(...sky)) * look.day + 0.02) * steady;
  const direct = look.day > 0.5 ? (look.strength / 5.6) * 1.9 * steady : 0;
  return {
    panel: lamps * steady,
    emit: (2.4 + 0.5 * look.day) * steady,
    day: sky.map((c) => c * lift) as Levels['day'],
    sun: look.light.map((c) => c * direct) as Levels['sun'],
    direction: look.direction,
    outside: steady,
    fill: (1.5 * lamps + 0.8 * look.day) * steady,
    daytime: look.day,
  };
}

/**
 * How bright a hall looks to somebody outside, 0..1. By day eyes are set to the sun, so what
 * lies behind an open door is dark and only clears up in the last metres before the door.
 */
export function seenFromOutside(distance: number, daytime: number): number {
  const t = Math.min(1, Math.max(0, (distance - 1.5) / 7));
  return 1 - 0.65 * daytime * t * t * (3 - 2 * t);
}

const key = (r: Rect) =>
  [r.u0, r.u1, r.v0, r.v1].map((n) => n.toFixed(2)).join();

/** The light of every cell; cells sharing one box are lit together. */
export function lightGroups(cells: readonly Cell[]): Map<Cell, RoomLight> {
  const groups = new Map<string, Cell[]>();
  for (const c of cells)
    groups.set(key(c.box), [...(groups.get(key(c.box)) ?? []), c]);
  const out = new Map<Cell, RoomLight>();
  for (const list of groups.values()) {
    const light = roomLight(list);
    for (const c of list) out.set(c, light);
  }
  return out;
}
