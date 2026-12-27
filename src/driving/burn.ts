import { create } from 'zustand';
import type { Campus, Vec2 } from '../types/campus';
import { campusFixtures } from '../systems/fixtures';
import type { InteriorLayout } from '../systems/interior';
import type { Dodge } from './hook';
import type { Motion } from './motion';

// A vehicle that is finished burns for a while, with a loud warning, and then
// goes up. These are the rules on plain numbers: where a fire may be, how long
// it waits for people, and how everybody runs away from it. Nobody is ever hurt
// but the player. damage.ts brings them into the world.

/** The ring runs down in this time (s), and the longest wait for people after it. */
export const RING = 7,
  LONGER = 6;
/** Nobody may be nearer than this when it goes up (m). */
export const CLEAR = 9;
/** Everybody nearer than this runs. */
export const FLEE = 18;
/** No fire nearer than this to a place of prayer, or to people who pray or sit. */
export const HOLY = 25;
/** The way out of a burning vehicle takes no longer (s). */
export const HURRY_OUT = 0.7;

export interface Spot3 {
  x: number;
  y: number;
  z: number;
}

// ---- where ----

/** Places of prayer: areas from above, and single mats in the buildings. */
export interface QuietPlaces {
  areas: readonly (readonly Vec2[])[];
  mats: readonly Spot3[];
}
export function quietPlaces(
  campus: Campus,
  layouts: readonly InteriorLayout[],
): QuietPlaces {
  return {
    areas: campus.areas.flatMap((a) =>
      a.polygon && (a.kind === 'masjid' || a.kind === 'prayer')
        ? [a.polygon]
        : [],
    ),
    mats: campusFixtures(campus, layouts as InteriorLayout[]).flatMap((f) =>
      f.kind === 'prayer'
        ? [{ x: f.position[0], y: f.position[1], z: f.position[2] }]
        : [],
    ),
  };
}

/** Metres to a polygon from above; 0 inside. */
export function awayFrom(area: readonly Vec2[], x: number, z: number): number {
  let inside = false,
    least = Infinity;
  for (let i = 0, j = area.length - 1; i < area.length; j = i, i += 1) {
    const [ax, az] = area[i]!,
      [bx, bz] = area[j]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax)
      inside = !inside;
    const dx = bx - ax,
      dz = bz - az;
    const t = Math.min(
      1,
      Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)),
    );
    least = Math.min(least, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return inside ? 0 : least;
}

/** May something burn here? `still`: people who pray or sit now. */
export function mayBurn(
  at: Spot3,
  quiet: QuietPlaces,
  still: Iterable<Spot3>,
): boolean {
  // In a basement or a hall there is no way out for the smoke.
  if (at.y < -1) return false;
  for (const a of quiet.areas) if (awayFrom(a, at.x, at.z) < HOLY) return false;
  for (const m of quiet.mats)
    if (Math.hypot(m.x - at.x, m.z - at.z) < HOLY) return false;
  for (const p of still)
    if (Math.hypot(p.x - at.x, p.z - at.z) < HOLY) return false;
  return true;
}

// ---- how long ----

/** One fire: the ring, the wait for people, and how it ends. */
export class Burn {
  /** Seconds since it began. */
  t = 0;
  over = false;
  private beep = 0;

  /** 1 at the start … 0 when the ring is empty. */
  get left(): number {
    return Math.max(0, 1 - this.t / RING);
  }

  /**
   * @param near an invented person is nearer than CLEAR
   * @param quiet somebody prays or sits near it now
   * @returns how it ends, once
   */
  update(
    dt: number,
    near: boolean,
    quiet: boolean,
  ): 'blast' | 'out' | undefined {
    if (this.over) return undefined;
    this.t += dt;
    const end = quiet
      ? 'out'
      : this.t < RING
        ? undefined
        : !near
          ? 'blast'
          : this.t >= RING + LONGER
            ? 'out'
            : undefined;
    this.over = end !== undefined;
    return end;
  }

  /** Is it time for the next beep? They come faster and faster. */
  beeps(dt: number): boolean {
    this.beep -= dt;
    if (this.beep > 0) return false;
    this.beep = 0.16 + 0.74 * this.left;
    return true;
  }
}

// ---- who runs ----

interface Runner extends Dodge {
  id: string;
  /** Where they are (the plan of the day walks on without them). */
  wx: number;
  wz: number;
  /** Their way now, and seconds until they look for a new one. */
  dx: number;
  dz: number;
  look: number;
  /** Not all start in the same moment. */
  wait: number;
  seen: boolean;
}
export interface Person3 {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Prays or sits: stays. */
  stays: boolean;
}
type Free = (
  x: number,
  y: number,
  z: number,
  fx: number,
  fz: number,
) => boolean;

const RUN = 3.7,
  WALK = 1.5;
/** Straight away first, then more and more to the side. */
const TURNS = [0, 0.6, -0.6, 1.2, -1.2, 1.7, -1.7];
// hook.ts names no running yet; Npcs.tsx hands the word on as it is.
const RUNS: string = 'run';

/** Everybody near a fire runs away from it, watches, and walks back later. */
export class Flight {
  private readonly runners = new Map<string, Runner>();
  private count = 0;

  of(id: string): Dodge | undefined {
    return this.runners.get(id);
  }
  get busy(): boolean {
    return this.runners.size > 0;
  }

  /** @param fire undefined: it is over, they walk back. */
  update(
    dt: number,
    people: Iterable<Person3>,
    fire: Spot3 | undefined,
    free: Free,
    before: (id: string) => Dodge | undefined = () => undefined,
  ): void {
    for (const r of this.runners.values()) r.seen = false;
    for (const p of people) {
      let r = this.runners.get(p.id);
      if (p.stays) {
        if (r) this.runners.delete(p.id);
        continue;
      }
      if (
        !r &&
        fire &&
        Math.abs(p.y - fire.y) < 3 &&
        Math.hypot(p.x - fire.x, p.z - fire.z) < FLEE
      )
        r = this.start(p, before(p.id));
      if (!r) continue;
      r.seen = true;
      if (fire) this.away(r, p, dt, fire, free);
      else if (this.home(r, p, dt)) this.runners.delete(p.id);
    }
    for (const r of this.runners.values())
      if (!r.seen) this.runners.delete(r.id);
  }

  private start(p: Person3, was: Dodge | undefined): Runner {
    this.count += 1;
    const r: Runner = {
      id: p.id,
      x: was?.x ?? 0,
      y: 0,
      z: was?.z ?? 0,
      yaw: undefined,
      state: 'idle',
      moved: 0,
      wx: p.x + (was?.x ?? 0),
      wz: p.z + (was?.z ?? 0),
      dx: 0,
      dz: 0,
      look: 0,
      wait: ((this.count * 0.618) % 1) * 0.5,
      seen: true,
    };
    this.runners.set(p.id, r);
    return r;
  }

  private away(r: Runner, p: Person3, dt: number, fire: Spot3, free: Free) {
    r.wait -= dt;
    r.moved = 0;
    const ox = r.wx - fire.x,
      oz = r.wz - fire.z,
      d = Math.hypot(ox, oz) || 1;
    if (r.wait <= 0 && d < FLEE) {
      r.look -= dt;
      if (r.look <= 0) {
        r.look = 0.22;
        r.dx = r.dz = 0;
        const way = Math.atan2(oz, ox);
        for (const turn of TURNS) {
          const x = Math.cos(way + turn),
            z = Math.sin(way + turn);
          if (!free(r.wx + x * 0.95, p.y, r.wz + z * 0.95, r.wx, r.wz))
            continue;
          r.dx = x;
          r.dz = z;
          break;
        }
      }
      const step = r.dx || r.dz ? RUN * dt : 0;
      r.wx += r.dx * step;
      r.wz += r.dz * step;
      r.moved = step;
    }
    r.state = r.moved ? (RUNS as Dodge['state']) : 'idle';
    r.yaw = r.moved ? Math.atan2(-r.dx, -r.dz) : Math.atan2(ox, oz);
    r.x = r.wx - p.x;
    r.z = r.wz - p.z;
  }

  /** True when they are where the plan has them. */
  private home(r: Runner, p: Person3, dt: number): boolean {
    const dx = p.x - r.wx,
      dz = p.z - r.wz,
      d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    const step = Math.min(d, WALK * dt * (d > 3 ? 2 : 1.2));
    r.wx += (dx / d) * step;
    r.wz += (dz / d) * step;
    r.x = r.wx - p.x;
    r.z = r.wz - p.z;
    r.moved = step;
    r.state = d > 3 ? (RUNS as Dodge['state']) : 'walk';
    r.yaw = Math.atan2(-dx, -dz);
    return false;
  }

  clear(): void {
    this.runners.clear();
  }
}

// ---- what others may ask ----

/** How a real vehicle is, for its sound and for the way in and out. */
export interface Wear {
  /** 0 new … 100 finished. */
  damage: number;
  /** Its engine never starts again. */
  dead: boolean;
  burning: boolean;
}
export const wears = new WeakMap<Motion, Wear>();
/** The engine stays off. */
export const isDead = (m: Motion): boolean => wears.get(m)?.dead ?? false;
/** Out of it, now. */
export const isBurning = (m: Motion): boolean => wears.get(m)?.burning ?? false;

/** Where it burns now; whoever stands beside it gets hurt. */
export const fireNow: { at: Spot3 | undefined } = { at: undefined };

/** For the screen; written a few times a second. */
export interface FireSign {
  /** `in`: get out! `near`: get away! `dead`: the engine is gone, no fire. */
  show: 'in' | 'near' | 'dead' | undefined;
  /** The ring: 1 full … 0. */
  left: number;
  /** Damage of the driven vehicle, for the lamp on the dial. */
  damage: number;
}
export const useFireStore = create<FireSign>(() => ({
  show: undefined,
  left: 1,
  damage: 0,
}));
