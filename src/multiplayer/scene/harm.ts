import type { Object3D } from 'three';
import { ExtraGuard } from '../../fight/extra';
import type { Seen } from '../../fight/extra';
import { EXTRA } from '../../fight/fight';
import { fighting } from '../../fight/hook';
import type { Bout } from '../../fight/hook';
import { useHealthStore } from '../../state/health-store';
import { crowd } from '../../state/salam-store';
import type { MotionInput } from '../../realism/people-motion';
import { MOST_LOOKERS } from '../net/notes';
import type { FightAct, Note } from '../net/notes';
import { useRoomStore, wire } from '../store';

// Friends see that somebody is hurt, and a fight with somebody of the campus: the
// blows, the man who fights and the guard. Every fight belongs to the page of the
// one who began it; the others only show it. Whoever hits a friend says so, and
// the page of the friend says what it does: he may have jumped aside.

/** The man and the guard are told so often while they move (ms). */
const BOUT_MS = 200;
/** Those who look on hardly move: so often, and only when something is new (ms). */
const LOOK_MS = 500;
/** News of health at most so often, and again after this time (ms). */
const WELL_MS = 500,
  AGAIN_MS = 2500;
/** Without a word for so long it is over: his page was closed, or the word was lost (ms). */
const FORGET_MS = 6000;
/** Health is told in steps, so that coming back needs few words. */
const STEP = 5;
/** Lost at once: then the body shows it. */
const FELT = 4;
/** How long the body flinches (s). */
const FLINCH = 0.4;
/** Down on the ground he stays in this moment of `fight.down` (s). */
const LIES_AT = 1.6;
/** From one news to the next the man goes on softly (s). */
const GLIDE = 0.24,
  GLIDE_LOOK = 0.55;

type Row = Extract<Note, { k: 'bout' }>['v'][number];

export interface Wellness {
  /** 0..100 in steps of 5. */
  health: number;
  down: boolean;
}

/** Somebody of the campus in the fight of a friend. */
class Guest implements Seen {
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: Seen['state'] = 'idle';
  moved = 0;
  act: Seen['act'];
  actTime: number | undefined;
  private left = 0;
  private readonly bout: Bout;

  constructor(
    private to: Row,
    private readonly glide = GLIDE,
  ) {
    [, this.x, this.y, this.z, this.yaw] = to;
    this.bout = {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      state: 'idle',
      moved: 0,
      act: undefined,
      actTime: undefined,
    };
    this.hear(to);
  }
  hear(to: Row): void {
    this.to = to;
    this.left = this.glide;
    const [, , , , , state, act, t] = to;
    this.state = state;
    // The same act goes on by itself, unless it has begun anew.
    const same = act === this.act && t >= (this.actTime ?? 0) - GLIDE * 2;
    if (!same) this.actTime = act ? t : undefined;
    this.act = act || undefined;
  }
  step(dt: number): void {
    const [, x, y, z, yaw] = this.to;
    const k = this.left <= dt ? 1 : dt / this.left;
    this.left = Math.max(0, this.left - dt);
    const dx = (x - this.x) * k,
      dz = (z - this.z) * k;
    this.x += dx;
    this.y += (y - this.y) * k;
    this.z += dz;
    this.moved = Math.hypot(dx, dz);
    if (this.moved > 2) this.moved = 0;
    const turn = yaw - this.yaw;
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    if (this.actTime !== undefined) this.actTime += dt;
  }
  beside(plan: readonly [number, number, number]): Bout {
    const { bout } = this;
    bout.x = this.x - plan[0];
    bout.y = this.y - plan[1];
    bout.z = this.z - plan[2];
    bout.yaw = this.yaw;
    bout.state = this.state;
    bout.moved = this.moved;
    bout.act = this.act;
    bout.actTime = this.actTime;
    return bout;
  }
}

/** What is known of one friend. */
interface Hurt {
  well: Wellness;
  wellAt: number;
  act: FightAct | undefined;
  /** Seconds into it. */
  time: number;
  actAt: number;
  flinch: number | undefined;
  /** Seconds on the ground. */
  lies: number;
  guests: Map<string, Guest>;
  boutAt: number;
  lookers: Map<string, Guest>;
  lookAt: number;
}
const FINE: Wellness = { health: 100, down: false };

const short = (v: number) => Math.round(v * 100) / 100;
export const rowOf = (m: Seen & { id: string }): Row => [
  m.id,
  short(m.x),
  short(m.y),
  short(m.z),
  short(Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw))),
  m.state === 'walk' || m.state === 'run' ? m.state : 'idle',
  (m.act ?? '') as FightAct | '',
  short(Math.min(60, m.actTime ?? 0)),
];
export const wellOf = (health: number, down: boolean): Wellness => ({
  // Never "fine" while something is missing, and never at the end before it is.
  health: down
    ? 0
    : Math.min(100, Math.max(STEP, Math.floor(health / STEP) * STEP)),
  down,
});

export class Harm {
  private readonly friends = new Map<string, Hurt>();
  private readonly guard: ExtraGuard;
  private readonly stops: (() => void)[];

  // What was said last.
  private said: Wellness = FINE;
  private saidAt = -Infinity;
  private act: FightAct | undefined;
  private actTime = 0;
  private actAt = -Infinity;
  private boutAt = -Infinity;
  private bouts = false;
  private lookAt = -Infinity;
  private looks = '[]';

  constructor(
    root: Object3D,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.guard = new ExtraGuard(root);
    fighting.guests = (id) => {
      const plan = crowd.people.get(id)?.npc.position;
      if (!plan) return undefined;
      for (const f of this.friends.values()) {
        const g = f.guests.get(id) ?? f.lookers.get(id);
        if (g) return g.beside(plan);
      }
      return undefined;
    };
    this.stops = [
      wire.onNote((from, note) => this.hear(from, note)),
      useRoomStore.subscribe((s, was) => {
        if (s.peers === was.peers) return;
        const here = new Set(s.peers.map((p) => p.id));
        for (const id of this.friends.keys())
          if (!here.has(id)) this.friends.delete(id);
      }),
    ];
  }

  // ---- your own ----

  private tell(now: number): void {
    const { status, peers } = useRoomStore.getState();
    if (status !== 'in' || !peers.length) return;
    this.tellHealth(now);
    this.tellAct(now);
    this.tellBout(now);
    this.tellLookers(now);
  }
  private tellHealth(now: number): void {
    const { health, down } = useHealthStore.getState();
    const well = wellOf(health, down !== undefined);
    const { said } = this;
    const news = well.health !== said.health || well.down !== said.down;
    const past = now - this.saidAt;
    // A hit and the end of it at once, the slow way back less often.
    const soon = well.down !== said.down || well.health < said.health;
    if (news ? !soon && past < WELL_MS : well.health === 100) return;
    if (!news && past < AGAIN_MS) return;
    this.said = well;
    this.saidAt = now;
    wire.sendNote(
      { k: 'well', h: well.health, down: well.down },
      'well',
      news ? undefined : { again: true },
    );
  }
  private tellAct(now: number): void {
    const { own } = fighting;
    const act = own?.act as FightAct | undefined;
    const time = own?.act ? own.time : 0;
    const news = act !== this.act || time < this.actTime - 0.05;
    this.act = act;
    this.actTime = time;
    if (!news && (!act || now - this.actAt < AGAIN_MS)) return;
    this.actAt = now;
    wire.sendNote(
      { k: 'act', a: act ?? '', t: short(Math.min(60, time)) },
      'act',
      news ? undefined : { again: true },
    );
  }
  private tellBout(now: number): void {
    const cast = fighting.cast?.() ?? [];
    if (!cast.length && !this.bouts) return;
    if (cast.length && now - this.boutAt < BOUT_MS) return;
    this.boutAt = now;
    this.bouts = cast.length > 0;
    // Only the newest place counts.
    wire.sendNote({ k: 'bout', v: cast.slice(0, 4).map(rowOf) }, 'bout');
  }

  private tellLookers(now: number): void {
    const past = now - this.lookAt;
    if (past < LOOK_MS) return;
    const all = fighting.lookers?.() ?? [];
    if (!all.length && this.looks === '[]') return;
    const v = all.slice(0, MOST_LOOKERS).map(rowOf);
    const looks = JSON.stringify(v);
    const news = looks !== this.looks;
    if (!news && past < AGAIN_MS) return;
    this.looks = looks;
    this.lookAt = now;
    wire.sendNote({ k: 'look', v }, 'look', news ? undefined : { again: true });
  }

  // ---- the friends ----

  private hear(from: string, note: Note): void {
    if (note.k === 'hit') {
      if (note.to === useRoomStore.getState().you)
        fighting.struck?.(from, note.b);
      return;
    }
    if (
      note.k !== 'well' &&
      note.k !== 'act' &&
      note.k !== 'bout' &&
      note.k !== 'look'
    )
      return;
    const now = this.now();
    let f = this.friends.get(from);
    if (!f)
      this.friends.set(
        from,
        (f = {
          well: FINE,
          wellAt: now,
          act: undefined,
          time: 0,
          actAt: now,
          flinch: undefined,
          lies: 0,
          guests: new Map(),
          boutAt: now,
          lookers: new Map(),
          lookAt: now,
        }),
      );
    if (note.k === 'well') {
      if (f.well.health - note.h >= FELT && !note.down) f.flinch = 0;
      if (note.down && !f.well.down) f.lies = 0;
      f.well = { health: note.h, down: note.down };
      f.wellAt = now;
    } else if (note.k === 'act') {
      // Said again while it goes on: nothing jumps.
      if (note.a !== (f.act ?? '') || note.t < f.time - 0.6) f.time = note.t;
      f.act = note.a || undefined;
      f.actAt = now;
    } else {
      const looks = note.k === 'look';
      if (looks) f.lookAt = now;
      else f.boutAt = now;
      const list = looks ? f.lookers : f.guests;
      const here = new Set(note.v.map((r) => r[0]));
      for (const id of list.keys()) if (!here.has(id)) list.delete(id);
      for (const row of note.v) {
        const known = list.get(row[0]);
        if (known) known.hear(row);
        else list.set(row[0], new Guest(row, looks ? GLIDE_LOOK : GLIDE));
      }
    }
  }

  /** Every picture, before the friends are drawn. */
  update(dt: number): void {
    const now = this.now();
    this.tell(now);
    let guard: Guest | undefined;
    for (const f of this.friends.values()) {
      if (now - f.wellAt > FORGET_MS) f.well = FINE;
      if (now - f.actAt > FORGET_MS) f.act = undefined;
      if (now - f.boutAt > FORGET_MS) f.guests.clear();
      if (now - f.lookAt > FORGET_MS) f.lookers.clear();
      f.time += dt;
      f.lies += dt;
      if (f.flinch !== undefined && (f.flinch += dt) > FLINCH)
        f.flinch = undefined;
      for (const g of f.guests.values()) g.step(dt);
      for (const g of f.lookers.values()) g.step(dt);
      guard ??= f.guests.get(EXTRA);
    }
    if (guard) this.guard.show(guard, dt);
    else this.guard.hide();
  }

  /** For the bar under his name; undefined: he is well. */
  health(id: string): number | undefined {
    const h = this.friends.get(id)?.well.health ?? 100;
    return h < 100 ? h : undefined;
  }
  /** What the body does because of it; false: nothing. */
  pose(id: string, motion: MotionInput): boolean {
    const f = this.friends.get(id);
    if (!f) return false;
    if (f.well.down) {
      motion.act = 'fight.down';
      motion.actTime = Math.min(f.lies, LIES_AT);
    } else if (f.act) {
      motion.act = f.act;
      motion.actTime = f.time;
    } else if (f.flinch !== undefined) {
      motion.act = 'fight.hit';
      motion.actTime = f.flinch;
    } else return false;
    return true;
  }

  dispose(): void {
    this.stops.forEach((f) => f());
    fighting.guests = undefined;
    this.guard.hide();
    this.friends.clear();
  }
}
