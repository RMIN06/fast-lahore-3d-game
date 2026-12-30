import { lookTo, mayScare, shake } from '../fx/screen';
import { fxLoop, fxPlay } from '../fx/sound';
import type { FxLoop } from '../fx/sound';
import { parkedField } from '../realism/vehicles';
import { physicsRef, useMiniGameStore } from '../state/minigame-store';
import { useHealthStore } from '../state/health-store';
import type { Hurt } from '../state/health-store';
import { walkMap } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { crowd } from '../state/salam-store';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { home as sendHome, mayDrive } from './api';
import {
  Burn,
  CLEAR,
  fireNow,
  FLEE,
  Flight,
  LONGER,
  mayBurn,
  quietPlaces,
  RING,
  useFireStore,
  wears,
} from './burn';
import type { Person3, QuietPlaces, Spot3 } from './burn';
import { driveEvents } from './events';
import type { Blast, Crash } from './events';
import type { Parked, Vehicle } from './fleet';
import { driver } from './hook';
import type { Dodge } from './hook';
import { garages } from './model';
import type { Side, VehicleModel } from './model';
import type { DrivePart, DriveView } from './parts';
import { round } from './sharing';
import type { Wreck, WreckState } from './sharing';
import { SPECS } from './specs';
import type { VehicleSpec } from './specs';

// Dents, cracked windows, smoke, fire and the blast. First the numbers of one
// vehicle and of all of them, without a picture; then the part of driving that
// shows them. Nothing of this is saved: a new visit has whole vehicles.

export const FINISHED = 100,
  SMOKES = 60,
  BATTERED = 30;
/** The most one hit can do. */
const MOST = 45;
const DENTS = 4;
/** Deepest dent (m). */
export const DEEP = 0.12;
/** Windows are whole again after this time (s). */
export const GLASS_BACK = 60;
/** A wreck stays so long (s), and at least until the player is so far away (m). */
export const WRECK_STAYS = 90,
  WRECK_NEAR = 40;
/** A blast reaches vehicles so far away, and does so much to them. */
const BLAST_AT = 8,
  BLAST_DOES = 40;
export const BLAST_RADIUS = 9;

/** A dent in the frame of the vehicle: x to the nose, z to its right. */
export interface Dent {
  x: number;
  y: number;
  z: number;
  depth: number;
  /** In a side; otherwise in the front or the back. */
  side: boolean;
}
export type Glass = 'whole' | 'cracked' | 'gone';
/** Windows by the side they look to: front, back, right (+z), left. */
export type Panes = readonly [Glass, Glass, Glass, Glass];
export const WHOLE: Panes = ['whole', 'whole', 'whole', 'whole'];
const LEVELS: readonly Glass[] = ['whole', 'cracked', 'gone'];
/** Is a place (frame of the vehicle) in a side, or in the front or the back? */
const inSide = ([hx, hz]: readonly [number, number], x: number, z: number) =>
  hz - Math.abs(z) < hx - Math.abs(x);
export type State = 'new' | 'dented' | 'battered' | 'smoking' | 'finished';

export const stateOf = (damage: number): State =>
  damage >= FINISHED
    ? 'finished'
    : damage >= SMOKES
      ? 'smoking'
      : damage >= BATTERED
        ? 'battered'
        : damage > 0
          ? 'dented'
          : 'new';
/** What is left of the top speed. */
export const paceOf = (damage: number): number =>
  damage >= SMOKES ? 0.7 : damage >= BATTERED ? 0.9 : 1;

/** What a hit at so many m/s does. Bumps while parking do nothing. */
export const harm = (speed: number, bike = false): number =>
  speed <= 4 ? 0 : Math.min(MOST, (speed - 4) ** 2 * 0.55 * (bike ? 1.4 : 1));
/** Share of a hit between two: the light one is thrown about more. */
export const share = (mine: number, other: number): number =>
  Math.min(1, (2 * other) / (mine + other));

/** How one vehicle is. */
export class Condition {
  damage = 0;
  readonly dents: Dent[] = [];
  readonly panes: [Glass, Glass, Glass, Glass] = [...WHOLE];
  /** Counts windows that got worse, for the sound; and how bad the last was. */
  broke = 0;
  last: Glass = 'whole';
  /** Seconds until the windows are whole again. */
  glassLeft = 0;
  /** The engine is gone for good. */
  dead = false;
  /** It has been on fire. */
  burnt = false;
  /** … and it went up. */
  boom = false;
  /** The page of a friend tells how it goes on: here nothing decides when it goes up. */
  led = false;
  /** Seconds since it was finished. */
  since = 0;
  /** Counts the changes one can see. */
  looks = 0;

  constructor(
    readonly id: string,
    readonly spec: VehicleSpec,
  ) {}

  /** The worst of its windows. */
  get glass(): Glass {
    return LEVELS[Math.max(...this.panes.map((g) => LEVELS.indexOf(g)))]!;
  }
  /** @returns how much worse it is now. */
  hit(speed: number, part: number, x: number, z: number): number {
    const v = speed * part;
    if (!this.burnt) {
      // Only the window on the side of the hit; the others come with heavy damage.
      const pane = inSide(this.spec.half, x, z)
        ? z > 0
          ? 2
          : 3
        : x > 0
          ? 0
          : 1;
      if (v >= 10) this.breakGlass(pane, 'gone');
      else if (v >= 6) this.breakGlass(pane, 'cracked');
    }
    const n = Math.min(
      FINISHED - this.damage,
      harm(speed, this.spec.kind === 'bike') * part,
    );
    if (n <= 0) return 0;
    this.add(n);
    this.dent(x, z, Math.min(DEEP, 0.03 + n * 0.0028));
    return n;
  }
  add(n: number, most = FINISHED): void {
    const before = stateOf(this.damage);
    this.damage = Math.max(this.damage, Math.min(most, this.damage + n));
    if (stateOf(this.damage) === before) return;
    this.looks += 1;
    if (this.damage >= SMOKES) this.crackAll();
  }
  /** A blast, or one bump too many: no window stays whole. */
  crackAll(): void {
    if (!this.burnt)
      this.panes.forEach((_, i) => this.breakGlass(i, 'cracked'));
  }
  /** Never better than it is. */
  private breakGlass(pane: number, to: Glass): void {
    this.glassLeft = GLASS_BACK;
    if (LEVELS.indexOf(to) <= LEVELS.indexOf(this.panes[pane]!)) return;
    this.panes[pane] = this.last = to;
    this.broke += 1;
    this.looks += 1;
  }
  /** As a friend's page has it, when that is worse. @returns whether something is new */
  worsen(w: Wreck): boolean {
    const mine: WreckState = this.burnt ? 2 : this.dead ? 1 : 0;
    const worse = BADNESS[w.state] > BADNESS[mine];
    if (!worse && w.damage <= this.damage) return false;
    this.damage = Math.max(this.damage, w.damage);
    if (w.dents.length)
      this.dents.splice(
        0,
        this.dents.length,
        ...w.dents.slice(0, DENTS).map(([x, z, depth, side]) => ({
          x,
          y: this.spec.kind === 'bike' ? 0.55 : 0.58,
          z,
          depth: Math.min(DEEP, depth),
          side: side === 1,
        })),
      );
    if (!this.burnt)
      this.panes.forEach((_, i) =>
        this.breakGlass(i, LEVELS[Number(w.panes[i])] ?? 'whole'),
      );
    this.looks += 1;
    return true;
  }
  /** On the skin of the box nearest to (x, z); near an old one that gets deeper. */
  private dent(x: number, z: number, depth: number): void {
    const [hx, hz] = this.spec.half;
    const side = inSide(this.spec.half, x, z);
    const at: Dent = {
      x: side ? Math.max(-hx, Math.min(hx, x)) : Math.sign(x || 1) * hx,
      y: this.spec.kind === 'bike' ? 0.55 : 0.58,
      z: side ? Math.sign(z || 1) * hz : Math.max(-hz, Math.min(hz, z)),
      depth,
      side,
    };
    this.looks += 1;
    const known = this.dents.find(
      (d) => d.side === side && Math.hypot(d.x - at.x, d.z - at.z) < 0.4,
    );
    if (known) known.depth = Math.min(DEEP, known.depth + depth * 0.6);
    else if (this.dents.length < DENTS) this.dents.push(at);
    else {
      // The least of them makes room.
      let least = 0;
      this.dents.forEach((d, i) => {
        if (d.depth < this.dents[least]!.depth) least = i;
      });
      if (this.dents[least]!.depth < depth) this.dents[least] = at;
    }
  }
  /** @param seen somebody would see the windows come back */
  update(dt: number, seen: boolean): void {
    if (this.dead) this.since += dt;
    if (this.glass === 'whole' || this.burnt) return;
    this.glassLeft -= dt;
    if (this.glassLeft > 0 || seen) return;
    this.panes.fill('whole');
    this.looks += 1;
  }
  finish(burnt: boolean): void {
    this.damage = FINISHED;
    this.dead = true;
    this.looks += 1;
    if (!burnt) return;
    this.burnt = true;
    this.panes.fill('gone');
  }
  /** Time to stand whole at its place again? */
  repaired(away: number): boolean {
    return this.dead && this.since > WRECK_STAYS && away > WRECK_NEAR;
  }
}

/** The head lamps that a dent in the front has reached; a light has only one. */
export function brokenLamps({ dents, spec, burnt }: Condition): Side {
  if (burnt) return 'both';
  let right = false,
    left = false;
  for (const d of dents) {
    if (spec.kind === 'bike') {
      right ||= !d.side && d.x > 0;
      continue;
    }
    // In the front, or in a wing just behind the lamp.
    if (d.x < spec.half[0] * (d.side ? 0.8 : 0) || d.depth < 0.035) continue;
    const reach = 0.25 + d.depth * 3;
    right ||= spec.half[1] * 0.75 - d.z < reach;
    left ||= spec.half[1] * 0.75 + d.z < reach;
  }
  return right && left ? 'both' : right ? 'right' : left ? 'left' : 'none';
}
/** A bent front pulls to the side of its deepest dent: how much (rad, left is positive). */
export function bentOf({ damage, dents, spec }: Condition): number {
  if (damage < BATTERED || spec.kind === 'bike') return 0;
  let worst: Dent | undefined;
  for (const d of dents)
    if (d.x > 0 && d.depth > (worst?.depth ?? 0.05)) worst = d;
  if (!worst || Math.abs(worst.z) < spec.half[1] * 0.25) return 0;
  return -Math.sign(worst.z) * Math.min(0.007, 0.05 * worst.depth);
}

/** Which state is worse; one on fire is not burnt out yet. */
const BADNESS: Readonly<Record<WreckState, number>> = {
  0: 0,
  1: 1,
  3: 2,
  2: 3,
};
/** A fire that a friend tells about, when his word about its end is lost (s). */
const FORGOTTEN = RING + LONGER + 3;

/** All vehicles that have something, by the name that stays (`home ?? id`). */
export class Ledger {
  readonly all = new Map<string, Condition>();
  get(id: string): Condition | undefined {
    return this.all.get(id);
  }
  of(id: string, spec: VehicleSpec): Condition {
    let c = this.all.get(id);
    if (!c) this.all.set(id, (c = new Condition(id, spec)));
    return c;
  }
  /** Both of a crash; a wall takes nothing. Returns what each has got. */
  crash(
    speed: number,
    a: { id: string; spec: VehicleSpec; x: number; z: number },
    b?: { id: string; spec: VehicleSpec; x: number; z: number },
  ): [number, number] {
    if (speed <= 4) return [0, 0];
    const [m, n] = [a.spec.mass, b?.spec.mass ?? Infinity];
    const first = this.of(a.id, a.spec).hit(
      speed,
      b ? share(m, n) : 1,
      a.x,
      a.z,
    );
    const second = b
      ? this.of(b.id, b.spec).hit(speed, share(n, m), b.x, b.z)
      : 0;
    return [first, second];
  }
}

// ---- in the world ----

/** Models for damaged ones nobody has driven, at most. */
export const MODELS = 3;
/** They come and go at these distances to the player (m). */
const SHOWN = 42,
  HIDDEN = 60;
/** So near a fire it hurts (m from its middle). */
const HOT = 3.2;
/** Only the nearest ones smoke. */
const SMOKERS = 4;

interface Place extends Spot3 {
  yaw: number;
}
interface Found {
  spec: VehicleSpec;
  at: Place;
}
const into = (p: Place, x: number, z: number) => {
  const cos = Math.cos(p.yaw),
    sin = Math.sin(p.yaw);
  return {
    x: (x - p.x) * cos - (z - p.z) * sin,
    z: (x - p.x) * sin + (z - p.z) * cos,
  };
};

export class Wearing implements DrivePart {
  readonly ledger = new Ledger();
  private readonly off: (() => void)[];
  /** Taken out of the parked ones here, only to show the damage. */
  private readonly mine = new Set<Vehicle>();
  /** Which picture each model shows. */
  private readonly drawn = new WeakMap<VehicleModel, number>();
  private readonly flight = new Flight();
  private quiet: QuietPlaces | undefined;
  private fire:
    | { burn: Burn; id: string; loop: FxLoop; red: boolean; look: number }
    | undefined;
  private wait = 0;
  private tell = 0;
  private smokeWait = 0;
  private readonly smokers: string[] = [];
  private flashLeft = 0;
  private before: ((id: string) => Dodge | undefined) | undefined;
  private wrapped = false;
  private readonly persons: Person3[] = [];
  private readonly pool: Person3[] = [];
  private near = false;
  private sits = false;
  private readonly blast: Blast = {
    x: 0,
    y: 0,
    z: 0,
    radius: BLAST_RADIUS,
    vehicle: '',
  };
  private readonly heatFrom: [number, number] = [0, 0];
  private readonly heat: Hurt = { amount: 0, by: 'fire', from: this.heatFrom };
  /** The most a vehicle that rolls out may still do (m/s). */
  private rolling = Infinity;
  private rollingId = '';

  constructor(private readonly d: DriveView) {
    this.off = [
      driveEvents.onCrash((c) => this.crashed(c)),
      driveEvents.onBlast((b) => this.blown(b)),
      driveEvents.onSeen((c) => this.crunch(c)),
    ];
  }

  // ---- friends ----

  describe(c: Condition): Omit<Wreck, 'id' | 'mine'> {
    const state: WreckState =
      this.fire?.id === c.id ? 3 : c.burnt ? 2 : c.dead ? 1 : 0;
    return {
      // The fire begins in the next picture: then it is told.
      damage: state ? FINISHED : Math.min(FINISHED - 1, round(c.damage, 10)),
      dents: c.dents.map((d) => [
        round(d.x),
        round(d.z),
        round(d.depth, 1000),
        d.side ? 1 : 0,
      ]),
      panes: c.panes.map((g) => LEVELS.indexOf(g)).join(''),
      state,
      boom: c.boom,
    };
  }
  /** A friend's page says how the vehicle `id` is; false when it is not here. */
  hear(id: string, w: Wreck): boolean {
    const v = this.find(id);
    if (!v) return false;
    const c = this.ledger.of(id, v.spec);
    const burns = this.fire?.id === id;
    const broke = c.broke;
    if (!c.worsen(w)) return true;
    this.wait = 0;
    this.shatter(id, v, broke, 0, 0);
    if (w.state === 2) {
      c.boom = w.boom;
      if (burns) this.told = w.boom ? 'blast' : 'out';
      else c.finish(true);
    } else if (w.state === 1) c.finish(false);
    else if (w.state === 3) c.led = true;
    return true;
  }
  /** It has another name now: a friend took it, or has left it here. */
  rename(from: string, to: string): void {
    const { all } = this.ledger;
    const c = all.get(from);
    if (from === to || !c) return;
    all.delete(from);
    const now = this.ledger.of(to, c.spec);
    now.worsen({ ...this.describe(c), id: to, mine: false });
    if (c.dead) now.finish(c.burnt);
    if (this.fire?.id === from) this.fire.id = to;
  }
  /** How the led fire has ended, until the next picture. */
  private told: 'blast' | 'out' | undefined;

  private crunch(c: Crash): void {
    if (c.speed > 6)
      fxPlay('fx-drive-crunch', {
        at: [c.x, c.y + 0.6, c.z],
        gain: Math.min(1.1, 0.35 + c.speed / 16),
      });
    else fxPlay('fx-drive-bump', { at: [c.x, c.y + 0.6, c.z], gain: 0.6 });
    this.d.effects.crash(c.x, c.y, c.z, Math.min(1, c.speed / 9));
  }

  // ---- who is it ----

  private real(id: string): Vehicle | undefined {
    const { real, friends } = this.d.fleet;
    const its = (v: Vehicle) => (v.home ?? v.id) === id;
    return friends.find(its) ?? real.find(its);
  }
  private parked(id: string): Parked | undefined {
    return this.d.fleet.parked.find((p) => p.id === id && !p.gone);
  }
  /** Real or parked. The answer is used again unless `out` is given. */
  private find(id: string, out: Found = this.found): Found | undefined {
    const v = this.real(id);
    const p = v ? undefined : this.parked(id);
    if (!v && !p) return undefined;
    out.spec = v ? v.spec : SPECS[p!.kind];
    out.at = v ? v.motion : p!;
    return out;
  }
  private readonly found = {} as Found;
  private readonly otherFound = {} as Found;

  // ---- hits ----

  private crashed(c: Crash): void {
    if (c.what === 'bush') return;
    const a = this.find(c.vehicle);
    if (!a) return;
    const { car } = this.d;
    const driven = car && (car.home ?? car.id);
    // The one that was hit tells it as well (pushing.ts): the crash of the driver
    // counts for both. Two that nobody drives tell what each of them has got.
    if (!c.driven && driven !== undefined && c.other === driven) return;
    const b =
      c.driven && c.other !== undefined
        ? this.find(c.other, this.otherFound)
        : undefined;
    const broke = [this.brokeOf(c.vehicle), this.brokeOf(c.other)];
    const did = this.ledger.crash(
      c.speed,
      { id: c.vehicle, spec: a.spec, ...into(a.at, c.x, c.z) },
      b && { id: c.other!, spec: b.spec, ...into(b.at, c.x, c.z) },
    );
    if (did[0] + did[1] <= 0) return;
    this.wait = 0;
    if (c.speed > 6)
      fxPlay('fx-drive-crunch', {
        at: [c.x, c.y + 0.6, c.z],
        gain: Math.min(1.1, 0.35 + c.speed / 16),
      });
    this.shatter(c.vehicle, a, broke[0]!, c.nx, c.nz);
    if (b) this.shatter(c.other!, b, broke[1]!, -c.nx, -c.nz);
  }
  private brokeOf(id: string | undefined): number {
    return (id !== undefined && this.ledger.get(id)?.broke) || 0;
  }
  private shatter(
    id: string,
    v: Found,
    was: number,
    nx: number,
    nz: number,
  ): void {
    const c = this.ledger.get(id);
    if (v.spec.kind === 'bike' || !c || c.broke === was) return;
    const now = c.last;
    const y = v.at.y + v.spec.height * 0.72;
    fxPlay('fx-drive-window', {
      at: [v.at.x, y, v.at.z],
      gain: now === 'gone' ? 1 : 0.4,
    });
    if (now === 'gone')
      this.d.effects.shards(v.at, v.spec.half, y, nx * 1.5, nz * 1.5);
  }

  /** Every vehicle near a blast gets something, but none begins to burn. */
  private blown(b: Blast): void {
    // His page says it of each of them.
    if (b.told) return;
    const reach = (id: string, spec: VehicleSpec, at: Place) => {
      if (id === b.vehicle || Math.abs(at.y - b.y) > 3) return;
      if (Math.hypot(at.x - b.x, at.z - b.z) > BLAST_AT) return;
      const c = this.ledger.of(id, spec);
      c.add(BLAST_DOES, FINISHED - 1);
      c.crackAll();
    };
    const { real, friends } = this.d.fleet;
    for (const v of [...real, ...friends])
      reach(v.home ?? v.id, v.spec, v.motion);
    for (const p of this.d.fleet.parked)
      if (!p.gone) reach(p.id, SPECS[p.kind], p);
    this.wait = 0;
  }

  // ---- every picture ----

  update(dt: number, d: DriveView): void {
    if (!this.ledger.all.size) {
      if (useFireStore.getState().damage || useFireStore.getState().show)
        this.sign(d, true);
      return this.people(dt, undefined);
    }
    const [px, , pz] = usePlayerStore.getState().position;
    for (const c of this.ledger.all.values()) {
      const at = this.find(c.id)?.at;
      if (!at) {
        // A game has taken its vehicle away.
        this.ledger.all.delete(c.id);
        if (this.fire?.id === c.id) this.stop();
        continue;
      }
      const away = Math.hypot(at.x - px, at.z - pz);
      c.update(dt, away < 25 && this.inView(at));
      if (c.damage >= FINISHED && !c.dead && this.fire?.id !== c.id)
        this.finished(c, at);
    }
    this.burning(dt, d, px, pz);
    for (const v of d.fleet.real) this.dress(v);
    for (const v of d.fleet.friends) this.dress(v);
    if (d.car) this.slow(d.car, dt);
    this.smoke(dt, px, pz);
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.5;
      this.models(px, pz);
      this.repair(d, px, pz);
    }
    this.sign(d, (this.tell -= dt) <= 0);
  }

  /** Before the eyes? */
  private inView(at: Spot3): boolean {
    const e = this.d.camera.matrixWorld.elements;
    return (
      (at.x - e[12]!) * -e[8]! +
        (at.y - e[13]!) * -e[9]! +
        (at.z - e[14]!) * -e[10]! >
      0
    );
  }

  /** The model shows what has happened, and the sound knows it. */
  private dress(v: Vehicle): void {
    const c = this.ledger.get(v.home ?? v.id);
    let w = wears.get(v.motion);
    if (!c) {
      if (w) wears.delete(v.motion);
      v.motion.bent = 0;
      return;
    }
    if (!w)
      wears.set(v.motion, (w = { damage: 0, dead: false, burning: false }));
    w.damage = c.damage;
    w.burning = this.fire?.id === c.id;
    w.dead = c.dead || w.burning;
    const { model } = v;
    if (!model || this.drawn.get(model) === c.looks) return;
    this.drawn.set(model, c.looks);
    v.motion.bent = bentOf(c);
    model.look({
      dents: c.dents,
      glass: c.panes,
      burnt: c.burnt,
      dark: brokenLamps(c),
    });
  }

  /** A battered engine pulls less; a dead one lets it roll out. */
  private slow(v: Vehicle, dt: number): void {
    const m = v.motion,
      w = wears.get(m);
    const id = v.home ?? v.id;
    if (!w?.dead) {
      this.rolling = Infinity;
      const most = v.spec.top * paceOf(w?.damage ?? 0);
      if (m.ahead <= most) return;
      const k = Math.max(most / m.speed, 1 - (6 * dt) / m.speed);
      m.vx *= k;
      m.vz *= k;
      return;
    }
    if (this.rollingId !== id || this.rolling === Infinity) {
      this.rollingId = id;
      this.rolling = m.speed;
    }
    this.rolling = Math.max(0, Math.min(this.rolling, m.speed) - 3.2 * dt);
    if (m.speed <= this.rolling) return;
    const k = this.rolling / m.speed;
    m.vx *= k;
    m.vz *= k;
  }

  /** The nearest that smoke, a puff now and then for each of them. */
  private smoke(dt: number, px: number, pz: number): void {
    this.smokeWait -= dt;
    if (this.smokeWait > 0) return;
    const { smokers } = this;
    smokers.length = 0;
    for (const c of this.ledger.all.values()) {
      if (c.damage < SMOKES || this.fire?.id === c.id) continue;
      // A wreck goes on for a while.
      if (c.dead && c.since > 40) continue;
      smokers.push(c.id);
      if (smokers.length >= SMOKERS) break;
    }
    this.smokeWait = 0.17 * Math.max(1, smokers.length * 0.7);
    for (const id of smokers) {
      const v = this.find(id)!,
        c = this.ledger.get(id)!;
      const { at, spec } = v;
      if (Math.hypot(at.x - px, at.z - pz) > 70) continue;
      const nose = spec.kind === 'bike' ? 0.1 : spec.half[0] * 0.72;
      this.d.effects.fumes(
        at.x + Math.cos(at.yaw) * nose,
        at.y + spec.height * 0.6,
        at.z - Math.sin(at.yaw) * nose,
        (c.damage - SMOKES) / (FINISHED - SMOKES),
      );
    }
  }

  /**
   * Damaged ones close by get a model of their own, a few at most, and give it
   * back when nobody is near.
   */
  private models(px: number, pz: number): void {
    const { fleet } = this.d;
    for (const v of this.mine) {
      const m = v.motion,
        c = v.home === undefined ? undefined : this.ledger.get(v.home);
      if (v === this.d.car || !fleet.real.includes(v) || !c) {
        this.mine.delete(v);
        continue;
      }
      if (c.dead || this.fire?.id === v.home) continue;
      if (Math.hypot(m.x - px, m.z - pz) < HIDDEN) continue;
      const p = fleet.parked.find((q) => q.id === v.home);
      // Pushed away it stays what it is, or it would jump back.
      if (!p) continue;
      const own = parkedField.current?.spots[p.field ?? -1] ?? p;
      if (Math.hypot(own.x - m.x, own.z - m.z) > 0.3) continue;
      this.mine.delete(v);
      fleet.remove(v);
      fleet.back(p.id);
    }
    if (this.mine.size >= MODELS) return;
    let best: Parked | undefined,
      worst = BATTERED - 0.01;
    for (const c of this.ledger.all.values()) {
      if (c.damage <= worst) continue;
      const p = this.parked(c.id);
      if (!p || Math.hypot(p.x - px, p.z - pz) > SHOWN) continue;
      best = p;
      worst = c.damage;
    }
    if (best) this.take(best);
  }
  private take(p: Parked): Vehicle {
    const { fleet } = this.d;
    const v = fleet.take(p);
    fleet.settle(v);
    v.motion.rest(0);
    this.mine.add(v);
    // Its new box is known after a step only, and a car may be beside it.
    physicsRef.current?.world.step();
    void garages.current?.make(p.kind, p.colour).then(
      (model) => {
        if (!model) return;
        if (!fleet.real.includes(v) || v.model) model.dispose();
        else v.model = model;
      },
      (e: unknown) => console.warn('The vehicle could not be shown', e),
    );
    return v;
  }

  /** A wreck nobody looks at stands repaired at its place. */
  private repair(d: DriveView, px: number, pz: number): void {
    for (const c of this.ledger.all.values()) {
      const at = this.find(c.id)?.at;
      if (!at || !c.repaired(Math.hypot(at.x - px, at.z - pz))) continue;
      const v = this.real(c.id);
      if (v && (v.home === undefined || v === d.car)) continue;
      if (v && d.fleet.friends.includes(v)) continue;
      this.ledger.all.delete(c.id);
      if (v) sendHome(c.id);
      return;
    }
  }

  // ---- fire ----

  /** At 100: fire where it may be, otherwise it only smokes and is dead. */
  private finished(c: Condition, at: Place): void {
    if (this.fire) {
      // One at a time.
      if (this.fire.id !== c.id) c.damage = FINISHED - 1;
      return;
    }
    const game = Boolean(useMiniGameStore.getState().active) && !mayDrive();
    this.gather(at);
    if (!this.quiet) {
      const { campus } = loadedCampus;
      this.quiet = quietPlaces(campus, interiorLayouts(campus));
    }
    if (
      game ||
      !mayBurn(
        at,
        this.quiet,
        this.persons.filter((p) => p.stays),
      )
    ) {
      c.finish(false);
      return;
    }
    const p = this.parked(c.id);
    if (p) this.take(p);
    const v = this.real(c.id);
    if (v && v !== this.d.car) v.alarm = 7;
    this.fire = {
      burn: new Burn(),
      id: c.id,
      loop: fxLoop('fx-drive-fire', {
        gain: 0,
        at: [at.x, at.y, at.z],
        ref: 6,
      }),
      red: false,
      look: 0,
    };
    c.dead = true;
    c.looks += 1;
  }

  private burning(dt: number, d: DriveView, px: number, pz: number): void {
    if (this.flashLeft > 0) {
      this.flashLeft -= dt;
      if (this.flashLeft <= 0) lookTo({ white: 0 }, 0.18);
    }
    const { fire } = this;
    const v = fire && this.find(fire.id);
    if (!fire || !v) {
      fireNow.at = undefined;
      this.people(dt, undefined);
      return;
    }
    const { at, spec } = v;
    fireNow.at = at;
    this.people(dt, at);
    fire.look -= dt;
    if (fire.look <= 0) {
      fire.look = 0.2;
      this.watch(at);
    }
    const inside = d.car !== undefined && (d.car.home ?? d.car.id) === fire.id;
    const close = Math.hypot(at.x - px, at.z - pz);
    const rise = Math.min(1, fire.burn.t / 2.5);
    d.effects.blaze(at, spec, rise, dt);
    fire.loop.set({ at: [at.x, at.y + 0.6, at.z], gain: 0.35 + 0.65 * rise });
    if (fire.burn.beeps(dt) && (inside || close < 14))
      fxPlay(
        'fx-drive-beep',
        inside ? { gain: 0.9 } : { at: [at.x, at.y + 0.8, at.z] },
      );
    // It is hot beside it, and after a moment in it.
    if (inside ? fire.burn.t > 3 : close < HOT) {
      const { heat } = this;
      heat.amount = 6 * dt;
      this.heatFrom[0] = at.x;
      this.heatFrom[1] = at.z;
      useHealthStore.getState().hurt(heat);
    }
    // Red edges while one still sits in it.
    if (inside && mayScare()) {
      fire.red = true;
      lookTo({ red: 0.1 + 0.12 * (1 - fire.burn.left) }, 0.3);
    } else if (fire.red) {
      fire.red = false;
      lookTo({ red: 0 }, 0.3);
    }
    const c = this.ledger.get(fire.id)!;
    const own = fire.burn.update(dt, this.near, this.sits);
    // The fire of a friend goes up when his page says so, or never where people sit.
    const end = !c.led
      ? own
      : this.sits
        ? 'out'
        : (this.told ?? (c.since > FORGOTTEN ? 'out' : undefined));
    this.told = undefined;
    if (!end) return;
    const { id } = fire;
    this.stop();
    c.finish(true);
    c.boom = end === 'blast';
    if (end === 'out') return;
    d.effects.boom(at.x, at.y + 0.5, at.z);
    fxPlay('fx-drive-blast', { at: [at.x, at.y + 0.8, at.z], gain: 1.2 });
    shake(0.4 * Math.max(0.12, 1 - close / 45), 0.7, 22);
    if (mayScare() && close < 40) {
      lookTo({ white: 0.35 * (1 - close / 50) }, 0);
      this.flashLeft = 0.04;
    }
    this.real(id)?.motion.shove(0.5, 0.3);
    const { blast } = this;
    blast.x = at.x;
    blast.y = at.y;
    blast.z = at.z;
    blast.vehicle = id;
    blast.told = c.led;
    driveEvents.blast(blast);
  }

  /** The fire itself is over; the wreck stays. */
  private stop(): void {
    const { fire } = this;
    if (!fire) return;
    fire.loop.stop(0.6);
    if (fire.red) lookTo({ red: 0 }, 0.3);
    this.fire = undefined;
    fireNow.at = undefined;
  }

  /** Is anybody too near, and does anybody sit or pray now? */
  private watch(at: Spot3): void {
    this.gather(at);
    this.near = this.sits = false;
    for (const p of this.persons) {
      if (Math.abs(p.y - at.y) > 4) continue;
      if (p.stays) {
        this.sits = true;
        continue;
      }
      const a = driver.dodge?.(p.id);
      const x = p.x + (a?.x ?? 0),
        z = p.z + (a?.z ?? 0);
      if (Math.hypot(x - at.x, z - at.z) < CLEAR) this.near = true;
    }
    // Runners of a game are only in the list of circles, and so is everybody else
    // where the plan has them: they count when nobody of the crowd stands there.
    for (const c of this.d.people) {
      if (this.near) break;
      if (Math.hypot(c.x - at.x, c.z - at.z) >= CLEAR) continue;
      if (Math.abs(c.y - at.y) > 4) continue;
      this.near = !this.persons.some(
        (p) => Math.hypot(p.x - c.x, p.z - c.z) < 7,
      );
    }
  }

  /** Everybody of the campus within reach of a fire, where the plan has them. */
  private gather(at: Spot3): void {
    let n = 0;
    for (const [id, s] of crowd.people) {
      const p = s.npc.position;
      if (Math.abs(p[0] - at.x) > 26 || Math.abs(p[2] - at.z) > 26) continue;
      const one = (this.pool[n] ??= {
        id: '',
        x: 0,
        y: 0,
        z: 0,
        stays: false,
      });
      this.persons[n] = one;
      one.id = id;
      one.x = p[0];
      one.y = p[1];
      one.z = p[2];
      one.stays =
        s.motion.activity === 'pray' ||
        (s.motion.state === 'sit' && !this.flight.of(id));
      n += 1;
    }
    this.persons.length = n;
  }

  /** They run from it, and later they walk back. */
  private people(dt: number, fire: Spot3 | undefined): void {
    if (!fire && !this.flight.busy) {
      this.unwrap();
      return;
    }
    if (!this.wrapped) {
      this.wrapped = true;
      this.before = driver.dodge;
      driver.dodge = this.dodge;
    }
    if (fire) this.last = fire;
    this.gather(this.last);
    this.flight.update(dt, this.persons, fire, this.free, this.before);
  }
  private last: Spot3 = { x: 0, y: 0, z: 0 };
  private readonly dodge = (id: string): Dodge | undefined =>
    this.flight.of(id) ?? this.before?.(id);
  private unwrap(): void {
    if (!this.wrapped) return;
    this.wrapped = false;
    if (driver.dodge === this.dodge) driver.dodge = this.before;
    this.before = undefined;
  }
  /** On the walking map, and nothing solid in between. */
  private readonly free = (
    x: number,
    y: number,
    z: number,
    fx: number,
    fz: number,
  ): boolean => {
    const near = walkMap.query?.findClosestPoint(
      { x, y, z },
      { halfExtents: { x: 0.5, y: 0.8, z: 0.5 } },
    );
    if (
      near &&
      (!near.success || Math.hypot(near.point.x - x, near.point.z - z) > 0.3)
    )
      return false;
    return this.d.around.open({ x: fx, y, z: fz }, { x, y, z });
  };

  // ---- the screen ----

  private sign(d: DriveView, now: boolean): void {
    if (!now) return;
    this.tell = 0.1;
    const { fire } = this;
    const c = d.car && this.ledger.get(d.car.home ?? d.car.id);
    const [px, , pz] = usePlayerStore.getState().position;
    const at = fireNow.at;
    const show = !fire
      ? c?.dead
        ? 'dead'
        : undefined
      : c && fire.id === c.id
        ? 'in'
        : at && Math.hypot(at.x - px, at.z - pz) < FLEE - 4
          ? 'near'
          : undefined;
    const left = fire ? Math.round(fire.burn.left * 100) / 100 : 1,
      damage = Math.round(c?.damage ?? 0);
    const s = useFireStore.getState();
    if (s.show !== show || s.left !== left || s.damage !== damage)
      useFireStore.setState({ show, left, damage });
  }

  // ---- the end ----

  home(id?: string): void {
    for (const c of [...this.ledger.all.values()]) {
      if (id !== undefined && c.id !== id) continue;
      this.ledger.all.delete(c.id);
      if (this.fire?.id === c.id) this.stop();
      const v = this.real(c.id);
      if (!v) continue;
      this.mine.delete(v);
      wears.delete(v.motion);
      // One that a game has placed stays: whole again.
      if (v.model) {
        v.model.look({ dents: [], glass: WHOLE, burnt: false, dark: false });
        this.drawn.delete(v.model);
      }
    }
    if (id !== undefined) return;
    this.stop();
    this.flight.clear();
    this.unwrap();
    useFireStore.setState({ show: undefined, left: 1, damage: 0 });
  }

  /** For the tests in the browser: `__drive.parts[3].set('yard:12', 65)`. */
  set(id: string, damage: number): void {
    const v = this.find(id);
    if (!v) return;
    const c = this.ledger.of(id, v.spec);
    while (c.damage < Math.min(damage, 90) && c.dents.length < DENTS)
      if (
        !c.hit(
          9.5,
          1,
          v.spec.half[0] * (c.dents.length % 2 ? -1 : 1),
          (c.dents.length - 1.5) * 0.5,
        )
      )
        break;
    c.damage = damage;
    c.looks += 1;
    this.wait = 0;
  }

  dispose(): void {
    this.home();
    this.off.forEach((f) => f());
  }
}
