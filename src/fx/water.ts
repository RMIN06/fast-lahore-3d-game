import { playSound } from '../systems/audio-events';
import { coverAt, roof } from '../systems/roof-map';
import { weatherLook } from '../state/weather-store';
import { drawnGroundAt } from '../world/footing';
import { groundTypeAt, HARD } from '../world/ground-map';
import type { GroundMap } from '../world/ground-map';
import groundJson from '../../data/details/ground.json';
import { fxPlay } from './sound';
import { poolAt, puddleAt } from './water-shape';
import type { Pool } from './water-shape';

// Water on the ground, for every game: where is it wet, how deep is the puddle,
// splash here. The picture is drawn by src/realism/rain.ts and splashes.ts from
// the very same numbers. Everything is safe in unit tests.
//
//   waterAt(x, z).depth           metres of water under a foot or a wheel, 0 none
//   splash('foot', [x, y, z])     a step; also 'wheel', 'drop', 'boat', 'fall'
//   ring([x, y, z], 0.4)          only a ring that runs outwards (paper boats)
//   const away = addPool({ x, z, r: 3, full: 1 })   a pool of your own; away() dries it
//   rainNow().gust                0..1, the same gust that bends the drops

/** A full puddle is this deep (m). */
export const DEEP = 0.05;
const GROUND = groundJson as GroundMap;
/** Above this height water runs off: steps, terraces, roofs (atmosphere.ts). */
const LOW = 0.24;
const NONE: readonly Pool[] = [];
/** At most four at a time; the ground shader reads them every frame. */
export const POOLS = 4;
export const pools: { list: readonly Pool[] } = { list: NONE };

/** Puts a pool on flat ground, also without rain. The result takes it away again. */
export function addPool(pool: Pool): () => void {
  pools.list = [...pools.list, pool].slice(-POOLS);
  return () => {
    pools.list = pools.list.filter((p) => p !== pool);
  };
}

export interface WaterHere {
  /** 0 dry .. 1 soaked ground. Dry under a roof. */
  wet: number;
  /** 0 none .. 1 the middle of a deep puddle. */
  puddle: number;
  /** The same in metres. */
  depth: number;
}
const here: WaterHere = { wet: 0, puddle: 0, depth: 0 };

/**
 * Water on the ground at (x, z). `y` is the height of the feet or wheels: on a
 * step or a roof there is none. The object is reused: read it at once.
 *
 * @example
 * if (waterAt(x, z).depth > 0.01) splash('wheel', [x, 0, z], { strength: v / 12 });
 */
export function waterAt(x: number, z: number, y?: number): WaterHere {
  const { wet } = weatherLook;
  const high = y ?? 0;
  const cover =
    wet > 0 && roof.map ? (coverAt(roof.map, x, z, Math.max(0, high)) ?? 0) : 0;
  here.wet = wet * (1 - cover);
  let pool = 0;
  if (high < LOW) {
    if (here.wet > 0.02 && groundTypeAt(GROUND, x, z) === HARD)
      pool = puddleAt(x, z, wet) * (1 - cover);
    for (const p of pools.list) pool = Math.max(pool, poolAt(x, z, p));
  }
  here.puddle = pool;
  here.depth = pool * DEEP;
  here.wet = Math.max(here.wet, pool);
  return here;
}

/** The nearest puddle at least `least` deep (0..1) within `reach` metres, for boats and jumps. */
export function nearestPuddle(
  x: number,
  z: number,
  reach = 12,
  least = 0.7,
): { x: number; z: number } | undefined {
  for (let r = 0; r <= reach; r += 0.5) {
    const n = Math.max(1, Math.round((Math.PI * 2 * r) / 0.5));
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2,
        px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r;
      if (waterAt(px, pz).puddle >= least && drawnGroundAt(px, pz) < LOW)
        return { x: px, z: pz };
    }
  }
  return undefined;
}

export interface RainHere {
  /** 0 dry .. 1 pouring. */
  rain: number;
  /** 0 .. 1 how wet the ground is; it dries slowly. */
  wet: number;
  /** 0 calm .. 1 the hardest gust of this moment. */
  gust: number;
  /** Wind with the gust in it (m/s, towards the east and the south). */
  wind: [number, number];
}
const now: RainHere = { rain: 0, wet: 0, gust: 0, wind: [0, 0] };
let clock = 0;
/** A gust a game wants now (umbrella!): strength 0..1 and how long still (s). */
const call = { strength: 0, left: 0, long: 1 };

/** Makes the wind blow hard for so many seconds, over the whole picture and in the sound. */
export function callGust(strength: number, seconds: number): void {
  call.strength = strength;
  call.left = call.long = seconds;
}
/** Wind of this moment. Smooth, never on a fixed beat. */
function gustAt(t: number): number {
  const slow =
    Math.sin(t * 0.31) + Math.sin(t * 0.173 + 1.7) + Math.sin(t * 0.077 + 4.1);
  const quick = Math.sin(t * 1.13 + Math.sin(t * 0.41) * 2) * 0.5;
  return Math.max(0, Math.min(1, (slow + quick) / 3.4 + 0.34));
}
/** Once a frame (src/game/Weather.tsx). */
export function stepRain(dt: number): void {
  clock += dt;
  let g = gustAt(clock);
  if (call.left > 0) {
    call.left -= dt;
    const k = Math.max(0, call.left / call.long);
    g = Math.max(g, call.strength * Math.min(1, (1 - k) * 6, k * 4));
  }
  now.gust = g;
  now.rain = weatherLook.rain;
  now.wet = weatherLook.wet;
  const blow = 0.55 + 1.35 * g;
  now.wind[0] = weatherLook.wind[0] * blow;
  now.wind[1] = weatherLook.wind[1] * blow;
}
/** Rain and wind of this moment. The object is reused. */
export const rainNow = (): Readonly<RainHere> => now;

// ---- splashes ----

/**
 * foot: a step. wheel: a sheet of water to the sides, give `dir` and speed.
 * drop: one fat drop. boat: a small bow wave. fall: somebody lands in it.
 */
export type SplashKind = 'foot' | 'wheel' | 'drop' | 'boat' | 'fall';
export interface Splash {
  kind: SplashKind;
  x: number;
  y: number;
  z: number;
  strength: number;
  /** Where the water flies, on the ground (x, z); 0 0 = all around. */
  dx: number;
  dz: number;
}
type Listener = (s: Splash) => void;
const listeners = new Set<Listener>();
/** The drawer of the splashes (or a test) listens here. */
export function onSplash(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
/** `ring` as an event of its own: strength is the radius in metres. */
const rings = new Set<Listener>();
export function onRing(listener: Listener): () => void {
  rings.add(listener);
  return () => void rings.delete(listener);
}

const event: Splash = {
  kind: 'foot',
  x: 0,
  y: 0,
  z: 0,
  strength: 1,
  dx: 0,
  dz: 0,
};
function fill(
  kind: SplashKind,
  at: readonly number[],
  strength: number,
  dir?: readonly [number, number],
) {
  event.kind = kind;
  event.x = at[0]!;
  event.y = at[1]!;
  event.z = at[2]!;
  event.strength = strength;
  event.dx = dir?.[0] ?? 0;
  event.dz = dir?.[1] ?? 0;
}

/**
 * Water flies up at a point, with its sound. `strength` 0..1 (a walking foot
 * 0.4, a running one 0.8, a car at 10 m/s 1). `at[1]` is the height of the water.
 */
export function splash(
  kind: SplashKind,
  at: readonly [number, number, number],
  o: {
    strength?: number;
    dir?: readonly [number, number];
    silent?: boolean;
  } = {},
): void {
  const strength = Math.max(0.05, Math.min(1.5, o.strength ?? 0.7));
  fill(kind, at, strength, o.dir);
  for (const l of listeners) l(event);
  if (o.silent) return;
  if (kind === 'wheel' || kind === 'fall')
    fxPlay(`fx-rain-${kind === 'wheel' ? 'wash' : 'flop'}`, {
      at,
      gain: 0.35 + 0.65 * Math.min(1, strength),
      rate: 0.94 + Math.random() * 0.12,
    });
  else if (kind === 'foot')
    playSound('puddle', { at, strength: Math.min(1, strength) });
  else
    fxPlay('fx-rain-plop', {
      at,
      gain: 0.3 + 0.5 * Math.min(1, strength),
      rate: 0.9 + Math.random() * 0.25,
    });
}

/** Only a ring on the water, `radius` metres wide at its end; no sound. */
export function ring(
  at: readonly [number, number, number],
  radius = 0.35,
): void {
  fill('boat', at, radius);
  for (const l of rings) l(event);
}
