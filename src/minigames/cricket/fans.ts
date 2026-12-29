import { BoxGeometry, Matrix4 } from 'three';
import type { BufferGeometry, Mesh, Object3D } from 'three';
import { hash } from '../../systems/npc';
import type { Court } from '../sports/courts';
import { paintLook } from '../sports/look';
import { fuse, piece, rod, rot } from '../sports/props';
import type { Workshop } from '../sports/props';
import { places } from '../sports/stands';
import { Watchers } from '../sports/watchers';
import type { Mood, Place, Watcher } from '../sports/watchers';

// The people round the cricket ground. Besides those who stand there anyway
// (sports/stands.ts) a front row sits on chairs. They jump up at a six, some
// at once and some late, sit down again one after the other, wave, look at
// their phones, and now and then somebody walks over to the next group.

/** The chairs stand so far in front of a group (m), this far apart. */
const BEFORE = 0.98,
  APART = 0.78;
/** People on chairs in front of one group. */
const ROW = 4;
/** Height of the seat (m), as the chairs of sports/equipment.ts. */
const SEAT = 0.445;
/** So far from the chair somebody stands who got up from it (m). */
const STEP = 0.4;
/** Walking over to somebody (m/s). */
const STROLL = 1.25;
/** Share of the seated people who get up. */
const UP: Record<Applause, number> = { six: 0.9, wicket: 0.6, four: 0.35 };
export type Applause = 'six' | 'four' | 'wicket';

const near = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.z - b.z) < 0.66;

/** The front row: chairs before every group that stands (x, z, yaw). */
export function frontRow(stand: readonly Place[]): Place[] {
  const groups = new Map<number, Place[]>();
  for (const p of stand)
    if (p.seat === undefined)
      groups.set(p.group, [...(groups.get(p.group) ?? []), p]);
  return [...groups.values()].flatMap((all) => {
    if (all.length < ROW) return [];
    const n = all.length;
    const x = all.reduce((s, p) => s + p.x, 0) / n,
      z = all.reduce((s, p) => s + p.z, 0) / n,
      yaw = Math.atan2(
        all.reduce((s, p) => s + Math.sin(p.yaw), 0),
        all.reduce((s, p) => s + Math.cos(p.yaw), 0),
      );
    const { y, group } = all[0]!;
    const chairs = (before: number) =>
      Array.from({ length: ROW }, (_, i): Place => {
        const k = (i - (ROW - 1) / 2) * APART;
        return {
          x: x - Math.sin(yaw) * before + Math.cos(yaw) * k,
          z: z - Math.cos(yaw) * before - Math.sin(yaw) * k,
          y,
          yaw: yaw + ((i % 2) * 2 - 1) * 0.05,
          seat: SEAT,
          group,
        };
      });
    // Some stand further in front than others, and benches are there as well.
    let before = BEFORE;
    let row = chairs(before);
    while (before < 3 && row.some((c) => stand.some((s) => near(c, s))))
      row = chairs((before += 0.1));
    return row;
  });
}

/** Seconds until somebody has understood what happened: a few late, a few early. */
export function lateness(habit: number): number {
  if (habit < 0.2) return 0.05 + habit * 0.5;
  if (habit > 0.86) return 1 + (habit - 0.86) * 6;
  return 0.2 + (habit - 0.2) * 0.8;
}
/** Does somebody on a chair get up for it, and for how long (s)? */
export function standsUp(what: Applause, habit: number): number {
  // Not the same people as those who are early or late.
  const mind = (habit * 7.31) % 1;
  return mind < UP[what] ? 2.6 + ((habit * 3.7) % 1) * 3.4 : 0;
}

interface More {
  /** Seconds he still stands, though he has a chair. */
  stands: number;
  /** 0 sits, 1 stands before the chair. */
  up: number;
  /** Where he walks to, and how far he has come (m); back again after a talk. */
  way?: { x: number; z: number; far: number; gone: number; back: boolean };
  rests: number;
  /** Seconds before he sets off. */
  waits?: number;
}

export class Fans extends Watchers {
  private readonly more = new Map<Watcher, More>();
  private readonly chairs: Mesh | undefined;
  private what: Applause = 'four';

  constructor(root: Object3D, court: Court, shop: Workshop) {
    const stand = places('cricket', court);
    const row = frontRow(stand);
    super(root, [...stand, ...row], 'cricket');
    // Without a browser nobody sits there.
    if (typeof document === 'undefined') return;
    this.chairs = shop.mesh(fuse(row.flatMap(chair)), 'paint', paintLook);
    this.chairs.name = 'fan-chairs';
    this.chairs.receiveShadow = true;
    root.add(this.chairs);
  }

  /** What it is that they are glad or sorry about. */
  cheers(what: Applause, good: 0 | 1) {
    this.what = what;
    this.react(good, true);
  }
  /** It goes up and far: the quick ones are on their feet before it is over. */
  hopes() {
    this.what = 'six';
    for (const w of this.people)
      if (w.fan === 0 && w.place.seat !== undefined && w.habit < 0.3)
        this.of(w).stands = 3.2;
  }

  /**
   * It is over, or as good as over: some of those who stand have seen enough and
   * go home along the rope, behind the others.
   */
  empties(share: number) {
    let n = 0;
    for (const w of this.people) {
      if (w.place.seat !== undefined || (w.habit * 9.1) % 1 > share) continue;
      const m = this.of(w);
      if (m.way) continue;
      const to = this.friendOf(w, true);
      if (!to) continue;
      // Everybody stops a step before the one who went first.
      const k = Math.max(0.2, 1 - (n++ * 0.8) / to.far);
      m.way = {
        x: w.place.x + (to.x - w.place.x) * k,
        z: w.place.z + (to.z - w.place.z) * k,
        far: to.far * k,
        gone: 0,
        back: false,
      };
      // Not all on the same beat.
      m.rests = Infinity;
      m.waits = 0.6 + ((w.habit * 13.7) % 1) * 5;
    }
  }

  private of(w: Watcher): More {
    let m = this.more.get(w);
    if (!m) this.more.set(w, (m = { stands: 0, up: 0, rests: rest(w.habit) }));
    return m;
  }

  protected override start(w: Watcher, mood: Mood, longer = 1): void {
    super.start(w, mood, longer);
    w.wait = lateness(w.habit);
    if (w.place.seat === undefined) return;
    const m = this.of(w);
    const time = mood === 'clap' ? 0 : standsUp(this.what, w.habit);
    if (time) m.stands = w.wait + time;
  }

  protected override shape(w: Watcher): void {
    const { input } = this;
    const m = this.of(w);
    const { dt } = input;
    const { place, rig } = w;
    const { position, rotation } = rig.group;
    if (place.seat !== undefined) {
      m.stands = Math.max(0, m.stands - dt);
      const on = m.stands > 0 && w.wait <= 0.25;
      m.up += Math.min(dt / 0.55, Math.abs(Number(on) - m.up)) * (on ? 1 : -1);
      const k = m.up * m.up * (3 - 2 * m.up);
      position.x = place.x - Math.sin(place.yaw) * STEP * k;
      position.z = place.z - Math.cos(place.yaw) * STEP * k;
      if (on) {
        input.state = 'idle';
        if (input.act === 'crowd.sitCheer') input.act = 'crowd.cheer';
        else if (input.act === 'crowd.sitOhNo') input.act = 'crowd.ohNo';
        else if (input.act === 'crowd.sitApplaud') input.act = 'crowd.applaud';
        else if (m.up > 0.9) input.act = 'crowd.applaud';
      }
      return;
    }
    // Between the balls everybody has something small to do.
    if (w.next < 0 && !w.act) {
      const mind = (w.habit * 5.7) % 1;
      if (mind < 0.3) {
        input.activity = 'none';
        input.act = 'social.waveFar';
      } else if (mind < 0.45) input.activity = 'phone';
    }
    this.strolls(w, m, dt, position, rotation);
  }

  /** Over to the next group, a little talk there, and back. */
  private strolls(
    w: Watcher,
    m: More,
    dt: number,
    at: { x: number; z: number },
    turn: { y: number },
  ) {
    const { input } = this;
    if (!m.way) {
      if (w.habit < 0.84 || w.act || (m.rests -= dt) > 0) return;
      const to = this.friendOf(w);
      m.rests = rest(w.habit);
      if (!to) return;
      m.way = { ...to, gone: 0, back: false };
    }
    const { way } = m;
    if (m.waits && (m.waits = Math.max(0, m.waits - dt))) return;
    if (way.gone >= way.far) {
      input.activity = 'talk';
      if ((m.rests -= dt) > 0) return;
      if (way.back) {
        m.way = undefined;
        turn.y = w.place.yaw;
      } else {
        way.back = true;
        way.gone = 0;
      }
      m.rests = rest(w.habit);
      return;
    }
    const step = Math.min(STROLL * dt, way.far - way.gone);
    way.gone += step;
    const k = way.back ? 1 - way.gone / way.far : way.gone / way.far;
    at.x = w.place.x + (way.x - w.place.x) * k;
    at.z = w.place.z + (way.z - w.place.z) * k;
    const s = way.back ? -1 : 1;
    const arrives = way.gone >= way.far;
    const want = arrives
      ? w.place.yaw
      : Math.atan2(-(way.x - w.place.x) * s, -(way.z - w.place.z) * s);
    const d = Math.atan2(Math.sin(want - turn.y), Math.cos(want - turn.y));
    turn.y += arrives ? d : d * Math.min(1, dt * 7);
    input.state = 'walk';
    input.distance = step;
    input.act = undefined;
    input.activity = 'none';
    // Whoever goes home does not come back.
    if (arrives && m.rests < Infinity) m.rests = 7 + w.habit * 8;
  }

  /** A place behind the nearest other group on the same side of the ground, or the farthest. */
  private friendOf(w: Watcher, farthest = false) {
    let best: { x: number; z: number; far: number } | undefined;
    const behind = 0.9;
    for (const o of this.people) {
      const p = o.place;
      if (p.seat !== undefined || p.group === w.place.group) continue;
      // Only where they stand in one line: nobody walks over the field.
      if (Math.cos(p.yaw - w.place.yaw) < 0.8) continue;
      const x = p.x + Math.sin(p.yaw) * behind,
        z = p.z + Math.cos(p.yaw) * behind;
      const far = Math.hypot(x - w.place.x, z - w.place.z);
      if (far < (farthest ? 60 : 26) && (!best || far < best.far !== farthest))
        best = { x, z, far };
    }
    return best;
  }

  override dispose() {
    super.dispose();
    this.chairs?.removeFromParent();
    this.chairs?.geometry.dispose();
  }
}

const rest = (habit: number) => 12 + ((habit * 11.3) % 1) * 45;

const COLORS = [0xb9342b, 0x2c6ea8, 0xe8e4d8, 0x2f7d4f];
/** A plain plastic chair at a place, its front where the person looks. */
function chair(p: Place): BufferGeometry[] {
  const c = COLORS[hash(`chair:${p.group}`) % COLORS.length]!;
  const m = new Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z);
  const box = (
    size: readonly [number, number, number],
    at: readonly [number, number, number],
    turn?: Matrix4,
  ) => piece(new BoxGeometry(...size), c, 0.45, 0, at, turn);
  return [
    box([0.44, 0.03, 0.42], [0, 0.43, 0]),
    box([0.42, 0.4, 0.025], [0, 0.68, 0.225], rot(0.16)),
    ...[-0.19, 0.19].flatMap((x) => [
      piece(rod([x, 0, -0.2], [x * 0.93, 0.42, -0.17], 0.018), c, 0.45),
      piece(rod([x, 0, 0.22], [x * 0.93, 0.42, 0.17], 0.018), c, 0.45),
      box([0.035, 0.02, 0.36], [x * 1.12, 0.63, 0.02]),
    ]),
  ].map((g) => g.applyMatrix4(m));
}
