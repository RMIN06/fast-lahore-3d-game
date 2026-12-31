import type { DriveView } from './parts';
import type { Condition, Wearing } from './damage';
import type { Fleet, Vehicle } from './fleet';
import { usePlayerStore } from '../state/player-store';

// What friends in a room must know of vehicles: how bent they are, where those
// stand that were pushed, and which are back at their place. Plain numbers in both
// directions; src/multiplayer/scene/wrecks.ts sends them. A vehicle is named by its
// parking place, which is the same on every computer.

/** 0 it runs, 1 finished, 2 burnt out, 3 on fire. */
export type WreckState = 0 | 1 | 2 | 3;
export interface Wreck {
  /** Its parking place; '' when it has none that friends know. */
  id: string;
  /** The one the sender drives now. */
  mine: boolean;
  damage: number;
  /** x, z, depth (m), 1 for a dent in a side. */
  dents: [number, number, number, number][];
  /** Four digits for front, back, right, left: 0 whole, 1 cracked, 2 gone. */
  panes: string;
  state: WreckState;
  /** Burnt out with a blast. */
  boom: boolean;
}
/** Where one stands or slides that was pushed. */
export interface Stand {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Of a motorbike that lies (rad). */
  lean: number;
}

const PLACE = /^(yard|cellar):\d{1,4}$/;
export const isPlace = (id: string): boolean => PLACE.test(id);
/** The picture before the eyes does not change so near (m). */
const NEAR = 30;

export const round = (v: number, n = 100): number => Math.round(v * n) / n;
const keyOf = (w: Wreck) => `${w.damage}|${w.state}`;

export class Sharing {
  /** What the friends know of each condition. */
  private readonly said = new Map<string, string>();
  /** Those that slide here because of this player. */
  private readonly sliding = new Map<string, true>();

  constructor(
    private readonly d: DriveView,
    private readonly wearing: Wearing,
    private readonly sendHome: (id: string) => void,
  ) {}
  private get fleet(): Fleet {
    return this.d.fleet;
  }

  // ---- what happened here ----

  /** Those that got worse since the last call, or all that have something. */
  wrecks(all = false): Wreck[] {
    const { ledger } = this.wearing;
    for (const id of this.said.keys())
      if (!ledger.all.has(id)) this.said.delete(id);
    const out: Wreck[] = [];
    for (const c of ledger.all.values()) {
      if (c.damage <= 0) continue;
      const w = this.describe(c);
      if (!w) continue;
      const key = keyOf(w);
      if (!all && this.said.get(c.id) === key) continue;
      this.said.set(c.id, key);
      out.push(w);
    }
    return out;
  }
  private describe(c: Condition): Wreck | undefined {
    const { car } = this.d;
    const mine = car !== undefined && (car.home ?? car.id) === c.id;
    const id = isPlace(c.id) ? c.id : '';
    return mine || id ? { ...this.wearing.describe(c), id, mine } : undefined;
  }

  /** Those that slide now, and those that have just come to rest. */
  stands(): { slide: Stand[]; rest: Stand[] } {
    const slide: Stand[] = [],
      rest: Stand[] = [];
    const now = new Set<string>();
    for (const a of this.fleet.awake) {
      const id = a.parked?.id ?? a.real?.home;
      if (id === undefined || !isPlace(id)) continue;
      now.add(id);
      // That one the page of a friend moves.
      if (a.led) this.sliding.delete(id);
      else {
        this.sliding.set(id, true);
        slide.push(standOf(id, a.motion, a.motion.down));
      }
    }
    for (const id of this.sliding.keys()) {
      if (now.has(id)) continue;
      this.sliding.delete(id);
      const s = this.standing(id);
      if (s) rest.push(s);
    }
    return { slide, rest };
  }
  private standing(id: string): Stand | undefined {
    const v = this.fleet.real.find((r) => r.home === id);
    if (v)
      return v === this.d.car
        ? undefined
        : standOf(id, v.motion, v.motion.down);
    const p = this.fleet.parked.find((q) => q.id === id && !q.gone);
    return p && standOf(id, p, p.lean ?? 0);
  }
  /** All that do not stand at their own place: for somebody who has just come. */
  moved(): Stand[] {
    const ids = new Set<string>();
    for (const [p] of this.fleet.moved) if (!p.gone) ids.add(p.id);
    for (const v of this.fleet.real) if (v.home) ids.add(v.home);
    return [...ids].flatMap((id) => (isPlace(id) && this.standing(id)) || []);
  }

  // ---- what happened at a friend's ----

  /**
   * @param from the friend who says it
   * @returns false when that vehicle is not here yet
   */
  take(from: string, w: Wreck, late = false): boolean {
    let id = w.id;
    if (w.mine) {
      const v = this.friend(from);
      if (v) id = v.home ?? v.id;
      // He may have got out before his vehicle was seen here.
      else if (!late) return false;
    }
    if (!id || !this.wearing.hear(id, w)) return false;
    const c = this.wearing.ledger.get(id);
    const now = c && this.describe(c);
    if (now) this.said.set(id, keyOf(now));
    return true;
  }
  /** @returns false when it has to wait */
  put(s: Stand, rests: boolean): boolean {
    return this.fleet.lead(s.id, s, rests);
  }
  /** A friend's page has put it back at its place, whole. */
  home(id: string): 'done' | 'ridden' | 'later' {
    const { fleet, d } = this;
    if (fleet.friends.some((v) => v.home === id)) return 'ridden';
    const v = fleet.real.find((r) => r.home === id);
    const p = fleet.parked.find((q) => q.id === id);
    if (v && v === d.car) return 'done';
    const known =
      v !== undefined ||
      (p !== undefined && fleet.moved.has(p)) ||
      this.wearing.ledger.get(id) !== undefined;
    if (!known) return 'done';
    const at = v?.motion ?? p;
    const [x, , z] = usePlayerStore.getState().position;
    if (at && Math.hypot(at.x - x, at.z - z) < NEAR) return 'later';
    this.sendHome(id);
    return 'done';
  }

  // ---- the vehicles friends drive ----

  private friend(peer: string): Vehicle | undefined {
    return this.fleet.friends.find((v) => v.id === nameOf(peer));
  }
  /** A friend drives this one: it can be bent and burn like those that stand here. */
  drives(
    peer: string,
    v: Pick<Vehicle, 'spec' | 'motion' | 'model' | 'colour'>,
    home: string | undefined,
    was: string | undefined,
  ): Vehicle {
    this.gone(this.friend(peer));
    const made: Vehicle = {
      ...v,
      id: nameOf(peer),
      home,
      body: undefined,
      handle: -1,
      engine: true,
      lights: false,
      stand: 0,
      door: 0,
      alarm: 0,
    };
    this.fleet.friends.push(made);
    if (was !== undefined) this.wearing.rename(was, home ?? made.id);
    return made;
  }
  /** He has got out: `now` is the one that stands here instead. */
  gone(v: Vehicle | undefined, now?: Vehicle): void {
    const { friends } = this.fleet;
    const i = v ? friends.indexOf(v) : -1;
    if (i < 0) return;
    friends.splice(i, 1);
    if (now) this.wearing.rename(v!.home ?? v!.id, now.home ?? now.id);
  }
}

const nameOf = (peer: string) => `friend:${peer}`;
const standOf = (
  id: string,
  { x, y, z, yaw }: { x: number; y: number; z: number; yaw: number },
  lean = 0,
): Stand => ({
  id,
  x: round(x),
  y: round(y),
  z: round(z),
  yaw: round(Math.atan2(Math.sin(yaw), Math.cos(yaw))),
  lean: round(lean),
});
