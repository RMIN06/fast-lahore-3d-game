import { Group, Vector3 } from 'three';
import type { Ray } from 'three';
import outdoor from '../../../data/details/outdoor.json';
import { lookTo, shake, slowMotion } from '../../fx/screen';
import { fxLoop, fxPlay } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { audioEngine } from '../../state/audio-store';
import type { PlayOptions } from '../../world/audio-engine';
import type { Athlete } from '../../minigames/sports/athlete';
import { DISMAY, EASY } from '../../minigames/sports/motion';
import type { Vec3 } from '../../minigames/types';
import { ground } from '../../minigames/world/routes';
import { walkMap } from '../../state/npc-store';
import { taskData, useTaskStore } from '../../state/task-store';
import { campusFurniture } from '../../systems/fixtures';
import { loadedCampus } from '../../world/campus';
import { cameraArmLength } from '../../systems/player-controller';
import type { SoundId } from '../../systems/audio-events';
import { footingAt } from '../../world/footing';
import {
  ASLEEP,
  BONK,
  CARRIES,
  DOORMAN,
  READING,
  SIT_DOWN,
  SLIDE,
  STAGGER,
} from '../scene/moves';
import { Papers, sheetAt } from '../scene/papers';
import {
  clamp,
  facing,
  handTo,
  headless,
  lerp,
  pose,
  smooth,
} from '../scene/set';
import { Kit, schoolBag, shutBook } from '../scene/things';
import { CharacterRig } from '../../world/character-mesh';
import { npcLook } from '../../world/npc-meshes';
import { duckUnder, RUN_LOW } from '../kit/duck';
import type { ExamDay, Piece } from './data';
import { doorOpen } from './rules';
import type { Scene, World } from './scene';
import { blocksOf, pillarOf, round, Track } from './track';
import type { Block, Place, Pot } from './track';
import { coveredLook } from '../covered';

// 7:56 in the morning. Everybody runs. The way is the way people really walk
// from the library to the room; what happens on it comes from the data.

const RUN = 6.3;
/** Metres before a set piece where it starts. */
const CROWD = 11;
/** The camera follows so far behind you. */
const BEHIND = 2.75;
/** You stop so far before the two who fall. */
const STAND = 2.9;
/** The two who fall need a longer way to be seen: metres before, seconds until. */
const COLLIDE = 13.5;
const HIT = 2;
/** So near the door a slide gets one in (m). */
const SLIDES = 5.4;
/** So many sit in the hall where the door opens. */
const SEATED = 8;
/** Papers one must catch for a look at somebody's notes. */
export const CATCH = 8;
const TOO_HIGH = 2.75;
const SHIRTS = [
  '#d9d4c7',
  '#7b2f3a',
  '#2f5b4c',
  '#c8973e',
  '#3f5f8f',
  '#6b4f7d',
  '#a8452f',
  '#8aa0ad',
];
const EXCUSES = [
  'Sorry yaar!',
  'Oye, dekh ke!',
  'Which room?!',
  'Is it Physics today?',
  'Mera admit card!',
  'I read nothing!',
];

interface Runner {
  who: Athlete;
  s: number;
  off: number;
  want: number;
  speed: number;
  /** How fast it really was in the last frame. */
  pace: number;
  /** Seconds that they still stagger. */
  hurt: number;
  bag: Group;
  /** In front of the lens: there, but not drawn. */
  close: boolean;
}
interface Trap {
  s: number;
  off: number;
  thing: Group;
  hit: boolean;
}
interface Spot {
  kind: Piece;
  s: number;
  begun: boolean;
}

export class RushScene implements Scene {
  done = false;
  goal = 'Run to the hall! A and D: past the others';
  readonly track: Track;
  s = 0;
  private off = 0;
  private side = 0;
  private speed = 2;
  private jump = -1;
  private trip = 0;
  private t = 0;
  /** Seconds until eight o'clock. */
  private left: number;
  private readonly all: number;
  private readonly you: Athlete;
  private readonly kit: Kit;
  private readonly papers: Papers;
  private readonly crowd: Runner[] = [];
  private readonly traps: Trap[] = [];
  private readonly spots: Spot[] = [];
  private readonly root = new Group();
  private readonly lanes: Float32Array;
  private plants: Block[] = [];
  private readonly here: Place = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
  private readonly p: Place = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
  private readonly eye = new Vector3();
  private readonly aim = new Vector3();
  private readonly tmp = new Vector3();
  private readonly breath: FxLoop;
  private readonly air: FxLoop;
  private notes = 0;
  // The scene that is on now.
  private on: Spot | undefined;
  private at = 0;
  /** How far you have come to the free side while two lie on the floor. */
  private apart = 0;
  private caught = 0;
  private wanted = CATCH;
  private readonly cast: Athlete[] = [];
  private readonly hand = [0, 0.3, 1.1, -0.3];
  private readonly grab = pose({ handR: [this.hand], reach: [[0, 1, 1]] }, 0.1);
  private grabFor = 0;
  private readonly pillar: ReturnType<typeof pillarOf>;
  private readonly book: Group;
  private bookFly = -1;
  private machine: Group | undefined;
  private rumble: FxLoop | undefined;
  private spit = 0;
  // The door
  private readonly door: { at: Vec3; id: string; s: number };
  private slide = -1;
  private late = false;
  private shut = 1;
  private ends = -1;
  private readonly guard: Athlete;
  private called = false;
  /** Everybody else sits already. */
  private readonly hall: CharacterRig[] = [];
  private readonly writes = {
    state: 'sit' as const,
    distance: 0,
    dt: 0,
    act: 'study.write' as const,
    table: 0.76,
    seat: 0.45,
  };

  constructor(
    private readonly w: World,
    private readonly day: ExamDay,
    from: Vec3,
    private readonly tell: (r: { late: boolean; notes: number }) => void,
  ) {
    const { set, random } = w;
    const kit = (this.kit = new Kit(set));
    const { root } = this;
    root.name = 'rush';
    set.group.add(root);
    const door = taskData().fixtures.find((f) => f.id === `door:${day.room}`);
    if (!door) throw new Error(`${day.room} has no door.`);
    const inX = Math.sin(door.yaw),
      inZ = Math.cos(door.yaw);
    const [dx, dy, dz] = door.position;
    const goal: Vec3 = [dx + inX * 2, dy, dz + inZ * 2];
    const before: Vec3 = [dx - inX * 1.2, dy, dz - inZ * 1.2];
    const way = walkMap.route?.(from, before) ?? [from, before];
    this.track = new Track([...way, goal]);
    const { track } = this;
    this.door = {
      at: door.position,
      id: door.id,
      s: track.length - 2,
    };
    this.lanes = this.measure();
    this.plants = blocksOf(this.pots());
    this.plan();
    this.pillar = this.spots.some((p) => p.kind === 'reader')
      ? this.pillarHere()
      : undefined;
    const near = Array.from({ length: Math.ceil(track.length / 2) }, (_, i) => {
      const at = track.at(i * 2, { x: 0, y: 0, z: 0, tx: 0, tz: 0 });
      return [at.x, at.y, at.z] as const;
    });
    set.curtain(([x, y, z]) =>
      near.some(
        (a) => Math.abs(a[1] - y) < 1.6 && Math.hypot(a[0] - x, a[2] - z) < 3.2,
      ),
    );

    this.papers = new Papers(170, random);
    root.add(this.papers.mesh);
    let landed = 0;
    this.papers.onLand = (s) => {
      if (this.t - landed < 0.09) return;
      landed = this.t;
      fxPlay('fx-exam-sheet', { at: [s.x, s.y, s.z], gain: 0.5 });
    };

    this.you = w.you;
    this.you.root.visible = true;
    headless(this.you, false);
    this.you.stand(EASY);
    // Not between the plants of the library.
    this.s = Math.min(5.5, track.length * 0.05);
    track.at(this.s, this.here);
    this.you.place(this.here.x, this.high(this.here), this.here.z, this.yaw());

    for (let i = 0; i < 11; i += 1) {
      const woman = i % 3 === 2;
      const who = set.person(
        `rush${i}`,
        woman ? 'female' : 'male',
        SHIRTS[i % SHIRTS.length]!,
        EASY,
      );
      const bag = schoolBag(kit, SHIRTS[(i * 3 + 1) % SHIRTS.length]!);
      bag.scale.setScalar(0.85);
      root.add(bag);
      const r: Runner = {
        who,
        s: 0,
        off: 0,
        want: 0,
        speed: 4,
        pace: 4,
        hurt: 0,
        bag,
        close: false,
      };
      this.crowd.push(r);
      this.send(r, 5 + i * 3.4);
    }
    this.lay();
    this.book = shutBook(kit, '#7d2b26');
    this.book.visible = false;
    root.add(this.book);

    this.guard = set.person('guard', 'male', '#d7dadf', DOORMAN, {
      person: 'teacher',
    });
    this.guard.place(
      dx + inX * 0.75 + inZ * 1.02,
      dy,
      dz + inZ * 0.75 - inX * 1.02,
      Math.atan2(inX, inZ),
    );

    // Eight o'clock comes when a good runner is just at the door.
    this.all = this.left =
      track.length / (RUN * 0.9) +
      this.spots.reduce(
        (a, p) => a + { collide: 10, reader: 1, sleeper: 0, copier: 4 }[p.kind],
        0,
      ) +
      2;
    this.breath = fxLoop('fx-exam-pant', { gain: 0 });
    this.air = fxLoop('fx-exam-flutter', { gain: 0 });
    set.cut();
    w.eyes.lids = 0;
    w.eyes.steam = 0;
    set.talk.cheer('Late! Late! Late!', false, 1.6);
    this.film(0.02);
  }

  // -------------------------------------------------------------- the way

  /** Free width on both sides, for every metre. */
  private measure() {
    const n = Math.ceil(this.track.length) + 1;
    const out = new Float32Array(n * 2);
    const q = walkMap.query;
    const at: Place = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
    for (let i = 0; i < n; i += 1) {
      this.track.at(i, at);
      for (const side of [0, 1]) {
        const k = side ? 1 : -1;
        let free = q ? 0.12 : 1;
        for (let d = 0.35; q && d <= 2.5; d += 0.35) {
          const x = at.x - at.tz * d * k,
            z = at.z + at.tx * d * k;
          const g = ground(q, [x, at.y, z], 0.4);
          if (
            !g ||
            Math.hypot(g[0] - x, g[2] - z) > 0.12 ||
            Math.abs(g[1] - at.y) > 0.6
          )
            break;
          free = d;
        }
        out[i * 2 + side] = free;
      }
    }
    return out;
  }
  /** How far to the left (0) or right (1) one can go here. */
  private free(s: number, side: 0 | 1) {
    const { lanes } = this;
    const i = clamp(Math.floor(s), 1, lanes.length / 2 - 3);
    return Math.min(
      lanes[(i - 1) * 2 + side]!,
      lanes[i * 2 + side]!,
      lanes[(i + 1) * 2 + side]!,
      lanes[(i + 2) * 2 + side]!,
    );
  }
  private lane = (s: number, off: number) => {
    const left = this.free(s, 0),
      right = this.free(s, 1);
    return clamp(round(this.plants, s, off, left, right), -left, right);
  };
  /** Plants on the way: how far along it and how far beside its middle. */
  private pots() {
    const { layouts } = taskData();
    const way = Array.from(
      { length: Math.floor(this.track.length * 2) },
      (_, i) => {
        const at: Place = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
        this.track.at(i / 2, at);
        return at;
      },
    );
    const out: Pot[] = [];
    for (const f of campusFurniture(loadedCampus.campus, layouts)) {
      if (!f.model.startsWith('plant')) continue;
      let least = 1.6,
        best = { s: -1, off: 0 };
      for (const [i, at] of way.entries()) {
        const dx = f.position[0] - at.x,
          dz = f.position[2] - at.z;
        const d = Math.hypot(dx, dz);
        if (d < least && Math.abs(f.position[1] - at.y) < 1)
          [least, best] = [d, { s: i / 2, off: dz * at.tx - dx * at.tz }];
      }
      if (best.s >= 0) out.push(best);
    }
    return out;
  }
  /** The side with more room: 1 or −1. */
  private roomy = (s: number) => (this.free(s, 1) >= this.free(s, 0) ? 1 : -1);
  private wide = (s: number) => this.free(s, 0) + this.free(s, 1);

  /** The ground under a place of the way. */
  private high(p: Place) {
    return footingAt([p.x, p.y, p.z], 0) ?? p.y;
  }
  private yaw(p: Place = this.here) {
    return Math.atan2(-p.tx, -p.tz);
  }

  /** Where each piece of the day happens. */
  private plan() {
    const { track } = this;
    const stairs = track.stairs();
    const L = stairs ? stairs.foot : this.door.s;
    const best = (from: number, to: number) => {
      let s = (from + to) / 2,
        most = 0;
      for (let k = Math.max(8, from); k <= to; k += 1)
        if (this.wide(k) > most + 0.2) [s, most] = [k, this.wide(k)];
      return s;
    };
    for (const kind of this.day.rush) {
      const s =
        kind === 'collide'
          ? best(L * 0.3, L * 0.48)
          : kind === 'copier'
            ? best(L * 0.62, L * 0.76)
            : kind === 'sleeper'
              ? best(L - 9, L - 4)
              : (this.pillarHere()?.s ?? -1);
      if (s > 0) this.spots.push({ kind, s, begun: false });
    }
    this.spots.sort((a, b) => a.s - b.s);
  }
  private pillarHere() {
    const taken = this.spots.filter((p) => p.kind !== 'reader').map((p) => p.s);
    return pillarOf(
      this.track,
      outdoor.solids,
      (s) =>
        s > 14 &&
        s < this.door.s - 20 &&
        taken.every((t) => Math.abs(t - s) > 11),
    );
  }
  private quiet(s: number) {
    return (
      s > this.door.s - 9 ||
      this.spots.some((p) => s > p.s - 5 && s < p.s + 3.5)
    );
  }

  /** Bags and books that somebody dropped. */
  private lay() {
    const { kit, root, w } = this;
    const foot = this.track.stairs()?.foot ?? this.door.s;
    let s = 15;
    while (s < this.door.s - 12) {
      const stair = s > foot - 1.5 && s < (this.track.stairs()?.top ?? 0) + 2;
      if (!stair && !this.quiet(s) && !this.quiet(s + 3)) {
        const off = this.lane(s, (w.random() - 0.5) * 1.6);
        this.track.at(s, this.p);
        const thing = new Group();
        const bag = schoolBag(kit, SHIRTS[Math.floor(w.random() * 8)]!);
        bag.rotation.x = -Math.PI / 2;
        bag.position.y = 0.1;
        thing.add(bag);
        thing.scale.setScalar(0.95);
        thing.position.set(
          this.p.x - this.p.tz * off,
          this.high(this.p),
          this.p.z + this.p.tx * off,
        );
        thing.rotation.y = w.random() * 6;
        root.add(thing);
        this.traps.push({ s, off, thing, hit: false });
      }
      s += 13 + w.random() * 9;
    }
  }

  /** Puts a runner somewhere before you. */
  private send(r: Runner, ahead: number) {
    const { random } = this.w;
    let s = this.s + ahead;
    while (this.quiet(s) && s < this.door.s) s += 2;
    const show = s < this.door.s - 6 && s > this.s + 3;
    r.who.root.visible = r.bag.visible = show;
    r.close = false;
    r.s = s;
    r.speed = random() < 0.25 ? -2.6 : 3.3 + random() * 1.9;
    r.off = r.want = this.lane(s, (random() - 0.5) * 3.4);
    r.hurt = 0;
    if (!show) return;
    this.track.at(s, this.p);
    r.who.place(
      this.p.x - this.p.tz * r.off,
      this.high(this.p),
      this.p.z + this.p.tx * r.off,
      this.yaw(this.p) + (r.speed < 0 ? Math.PI : 0),
    );
  }

  // --------------------------------------------------------------- controls

  key(code: string): boolean {
    if (code !== 'Space') return false;
    const to = this.door.s - this.s;
    if (to < SLIDES && to > 0.7 && this.slide < 0) {
      // Nobody slides through a door that is shut.
      if (this.ends >= 0 || this.late) return true;
      this.slide = 0;
      this.you.play(SLIDE);
      fxPlay('fx-exam-slide');
      slowMotion(0.4, 1.1);
    } else if (
      this.jump < 0 &&
      this.trip <= 0 &&
      this.slide < 0 &&
      to > SLIDES
    ) {
      this.jump = 0;
      this.step(1.2);
    }
    return true;
  }
  press(ray: Ray) {
    const { on, papers, you } = this;
    if (on?.kind !== 'collide' && on?.kind !== 'copier') return;
    const s = sheetAt(
      papers.sheets.filter((p) => p.y < you.at.y + TOO_HIGH),
      ray,
      0.2,
    );
    if (!s) {
      if (sheetAt(papers.sheets, ray))
        this.goal = 'Too high! Wait until they come down';
      return;
    }
    papers.take(s);
    this.grabFor = 0.45;
    handTo(you, this.hand, s.x, s.y, s.z);
    // The arm is as long as it is; the paper does the rest of the way.
    const [, x, y, z] = this.hand as [number, number, number, number];
    const far = Math.hypot(x - 0.2, y - 1.4, z),
      k = Math.min(1, 0.72 / far);
    this.hand[1] = 0.2 + (x - 0.2) * k;
    this.hand[2] = 1.4 + (y - 1.4) * k;
    this.hand[3] = z * k;
    if (you.motion !== this.grab) you.play(this.grab);
    fxPlay('fx-exam-snatch', { rate: 0.95 + 0.03 * this.caught });
    this.caught += 1;
    if (this.caught !== this.wanted) return;
    this.notes += 1;
    fxPlay('fx-exam-got');
    this.w.set.talk.cheer('You read one page on the way. It stays!', true, 2);
  }

  // ------------------------------------------------------------------ frame

  update(dt: number) {
    this.t += dt;
    if (this.ends < 0) this.left = Math.max(0, this.left - dt);
    this.begin(dt);
    if (this.on) this.play(dt);
    this.run(dt);
    this.others(dt);
    this.doorway(dt);
    this.papers.to.copy(this.you.palm(0, this.tmp));
    this.papers.update(dt);
    const flying = this.papers.count('air');
    this.air.set({ gain: Math.min(1, flying / 30) });
    this.film(dt);
    if (this.grabFor > 0 && (this.grabFor -= dt) <= 0) {
      if (this.you.motion === this.grab) this.you.motion = undefined;
    }
    if (this.bookFly >= 0) this.flyBook(dt);
  }

  private step(strength: number) {
    const indoor = this.here.y > 0.35;
    this.w.set.sound(
      (indoor ? 'run-tile' : 'run-concrete') as SoundId,
      undefined,
      0.34 * strength,
    );
  }

  private run(dt: number) {
    const { you, track, w, door } = this;
    const left = w.held.has('KeyA') || w.held.has('ArrowLeft'),
      right = w.held.has('KeyD') || w.held.has('ArrowRight');
    const busy = this.on?.kind === 'collide';
    this.trip = Math.max(0, this.trip - dt);
    let top = this.trip > 0 ? 1.6 : RUN;
    if (busy) {
      // Come to a stop before the two on the floor, as legs can do it.
      const rest = Math.max(0, this.on!.s - STAND - this.s);
      top =
        this.at > HIT + 0.45 && this.isOver
          ? RUN
          : Math.min(RUN, Math.sqrt(2 * 3.7 * rest));
      this.speed = Math.min(this.speed, top + 0.3);
    } else if (this.on?.kind === 'copier') top = RUN * 0.55;
    if (this.slide >= 0) top = RUN * 0.95;
    else if (door.s - this.s < 6 && this.s < door.s) {
      const gap = this.shut * 1.35;
      top =
        gap > 0.75
          ? RUN * 0.7
          : Math.min(RUN * 0.8, Math.max(0, (door.s - 0.75 - this.s) * 3));
    }
    if (this.ends >= 0) top = clamp((track.length - this.s) * 2.4, 0, top);
    this.speed +=
      (top - this.speed) * Math.min(1, dt * (top < this.speed ? 5 : 2.6));
    this.s = Math.min(track.length, this.s + this.speed * dt);
    this.side +=
      (((right ? 1 : 0) - (left ? 1 : 0)) * 3.1 - this.side) *
      Math.min(1, dt * 9);
    if (busy || this.slide >= 0 || this.s < this.past) this.side = 0;
    this.off = this.lane(this.s, this.off + this.side * dt);
    if (this.s > door.s - 5) this.off += (0 - this.off) * Math.min(1, dt * 5);
    track.at(this.s, this.here);
    const { here } = this;
    const x = here.x - here.tz * this.off,
      z = here.z + here.tx * this.off;
    you.follow(dt, x, z);
    const y = this.high(here);
    you.at.y += (y - you.at.y) * Math.min(1, dt * 16);
    you.face(dt, this.yaw() - this.side * 0.09, 7);
    you.look.set(x + here.tx * 9, y + 1.2, z + here.tz * 9);
    if (this.jump >= 0) {
      this.jump += dt;
      const u = this.jump / 0.62;
      you.hop = u < 1 ? 0.62 * 4 * u * (1 - u) : 0;
      if (u >= 1) {
        this.jump = -1;
        this.step(1.5);
      }
    } else if (you.footfall) this.step(0.6 + 0.4 * you.footfall);
    this.breath.set({
      gain: 0.25 + 0.5 * smooth(this.t / 14),
      rate: 0.9 + this.speed * 0.03,
    });
    for (const trap of this.traps) {
      if (trap.hit || Math.abs(trap.s - this.s) > 0.34) continue;
      if (Math.abs(trap.off - this.off) > 0.36 || you.hop > 0.14) continue;
      trap.hit = true;
      this.stumble(0.62);
      trap.thing.rotation.y += 1.3;
      trap.thing.position.x += here.tx * 0.7;
      trap.thing.position.z += here.tz * 0.7;
      w.set.talk.cheer('A bag! Space jumps.', false, 1.2);
    }
  }
  private get isOver() {
    return (
      this.caught >= this.wanted + 4 ||
      this.at > HIT + 11.5 ||
      (this.at > HIT + 3.75 && this.papers.count('air') === 0)
    );
  }

  private stumble(seconds: number) {
    this.trip = seconds;
    this.you.play(STAGGER);
    fxPlay('fx-exam-bump');
    shake(0.035, 0.3);
    const { x, y, z } = this.you.at;
    this.papers.burst(x, y + 1.1, z, y, 4, 3, 1.4);
    fxPlay('fx-exam-papersup', { gain: 0.35 });
  }

  private others(dt: number) {
    const { you, track, p } = this;
    for (const r of this.crowd) {
      if (r.s < this.s - 6 || r.s > this.s + 46) {
        // Only while there is room before the door.
        if (this.s < this.door.s - 26) this.send(r, 22 + this.w.random() * 14);
        else r.who.root.visible = r.bag.visible = r.close = false;
        continue;
      }
      if (!r.who.root.visible && !r.close) continue;
      r.hurt = Math.max(0, r.hurt - dt);
      let v = r.hurt > 0 ? 0.8 * Math.sign(r.speed) : r.speed;
      // They stop and stare when something happens before them, each in a place of their own.
      // Who comes from behind stops behind the camera, who comes towards you
      // stands on the other side and looks.
      const n = this.crowd.indexOf(r);
      const gap = (r.speed > 0 ? 6.6 : 3) + (n % 4) * 0.7;
      for (const o of this.spots) {
        if (o.kind !== 'collide' || (o.begun && this.on !== o)) continue;
        const to = (o.s - r.s) * Math.sign(r.speed);
        if (to < gap && to > gap - 1) {
          v = 0;
          if (r.pace) r.want = (n % 2 ? 1 : -1) * (1.4 + (n % 3) * 0.4);
        }
      }
      if (r.speed > 0 && r.s > this.door.s - 5.5) {
        // In through the door before you.
        r.want = 0;
        v *= 1.5;
        if (r.s > this.door.s + 1.8 || (this.ends >= 0 && !this.late)) {
          r.who.root.visible = r.bag.visible = r.close = false;
          continue;
        }
      }
      // Nobody runs over somebody who slides.
      if (r.speed > 0 && this.s > this.door.s - 14 && r.s < this.s)
        v = Math.min(v, r.s > this.s - 3.8 ? 0 : this.speed * 0.8);
      v = this.apartFrom(r, n, v, dt);
      r.pace = v;
      r.s += v * dt;
      const ds = r.s - this.s,
        off = r.off - this.off;
      r.off += (this.lane(r.s, r.want) - r.off) * Math.min(1, dt * 2.5);
      track.at(r.s, p);
      const x = p.x - p.tz * r.off,
        z = p.z + p.tx * r.off;
      r.who.follow(dt, x, z);
      const y = this.high(p);
      r.who.at.y += (y - r.who.at.y) * Math.min(1, dt * 14);
      r.who.face(dt, this.yaw(p) + (r.speed < 0 ? Math.PI : 0), 6);
      const dir = r.speed < 0 ? -1 : 1;
      r.who.look.set(x + p.tx * 6 * dir, y + 1.3, z + p.tz * 6 * dir);
      if (r.who.footfall && Math.abs(ds) < 9)
        this.w.set.sound(
          (p.y > 0.35 ? 'run-tile' : 'run-concrete') as SoundId,
          [x, y, z],
          0.2,
        );
      // The bag hangs on the back.
      const yaw = r.who.yaw;
      r.bag.position.set(
        x + Math.sin(yaw) * 0.2,
        y + 0.97 + 0.02 * Math.sin(this.t * 13 + r.off * 7),
        z + Math.cos(yaw) * 0.2,
      );
      r.bag.rotation.set(-0.12, yaw + Math.PI, 0, 'YXZ');
      // While papers fall, nobody stands between the camera and you.
      const near =
        (this.on?.kind === 'collide' ? 1.5 : 1.15) + (r.close ? 0.2 : 0);
      r.close = Math.hypot(x - this.eye.x, z - this.eye.z) < near;
      r.who.root.visible = r.bag.visible = !r.close;
      if (
        r.hurt <= 0 &&
        this.trip <= 0 &&
        this.slide < 0 &&
        this.ends < 0 &&
        !this.on &&
        Math.abs(ds) < 0.5 &&
        Math.abs(off) < 0.46 &&
        you.hop < 0.45
      ) {
        r.hurt = 0.9;
        r.want = r.off + (off >= 0 ? 0.7 : -0.7);
        r.who.play(STAGGER);
        this.off = this.lane(this.s, this.off - (off >= 0 ? 0.3 : -0.3));
        this.stumble(0.5);
        const words = EXCUSES[Math.floor(this.w.random() * EXCUSES.length)]!;
        this.w.set.say('Student', words, r.who, 'shout');
      }
    }
  }

  /** Nobody runs or stands inside another: the one behind waits and goes aside. */
  private apartFrom(r: Runner, n: number, v: number, dt: number) {
    const dir = Math.sign(r.speed);
    for (let i = 0; i < this.crowd.length; i += 1) {
      const o = this.crowd[i]!;
      if (o === r || !(o.who.root.visible || o.close)) continue;
      const ahead = (o.s - r.s) * dir,
        side = r.off - o.off;
      if (ahead > 1.3 || ahead < -0.3 || Math.abs(side) > 0.62) continue;
      if (ahead < 0 && i > n) continue;
      const to = side === 0 ? (n % 2 ? 1 : -1) : Math.sign(side);
      r.want = this.lane(r.s, r.want + to * dt * 3);
      // The way is narrow: one after the other.
      if (Math.sign(o.speed) === dir && ahead < 0.95)
        v = dir * Math.min(Math.abs(v), Math.abs(o.pace) * 0.85);
    }
    return v;
  }

  // -------------------------------------------------------------- the pieces

  private begin(dt: number) {
    if (this.on) return;
    const next = this.spots.find((p) => !p.begun);
    if (!next) return;
    const ahead = next.s - this.s;
    const near = next.kind === 'collide' ? COLLIDE : CROWD;
    if (ahead > near + 9) return;
    if (!this.cast.length) this.dress(next);
    if (next.kind === 'collide') this.approach(next.s, ahead, dt);
    if (ahead > near) return;
    next.begun = true;
    this.on = next;
    this.at = 0;
    this.caught = 0;
    this.wanted = next.kind === 'copier' ? 4 : CATCH;
    if (next.kind === 'collide') {
      // Whoever is just there gets through before it happens.
      for (const r of this.crowd) {
        const to = next.s - r.s;
        if (r.speed > 0 && to > -1.5 && to < 6.6) r.speed = 6.8;
        else if (r.speed < 0 && to > -3 && to < 3) r.speed = -5;
        else continue;
        r.want = this.roomy(next.s) * 1.5;
      }
      this.apart = this.off;
      this.goal = 'Oh no…';
    }
  }

  /** The two who will meet are on their way before you see why it matters. */
  private approach(s: number, ahead: number, dt: number) {
    const [a, b] = this.cast;
    if (!a || !b) return;
    const more = Math.max(0, ahead - COLLIDE);
    const mid = this.middle(s);
    this.beside(s + 8.5 + more * 0.7, mid, this.tmp);
    a.follow(dt, this.tmp.x, this.tmp.z);
    a.at.y = this.tmp.y;
    this.pile(a);
    this.beside(s - 6 - more * 0.55, mid * 1.5, this.tmp);
    b.follow(dt, this.tmp.x, this.tmp.z);
    b.at.y = this.tmp.y;
    b.face(dt, this.yaw(this.p), 6);
    this.pile(b);
  }
  /** Where they meet: on the free side of the way, so that you get past. */
  private middle = (s: number) => {
    const side = this.roomy(s);
    return side * Math.min(0.6, this.free(s, side > 0 ? 1 : 0) * 0.45);
  };
  /** The papers in their arms. */
  private pile(who: Athlete) {
    const pile = who.root.userData.pile as Group;
    pile.visible = true;
    who.world(this.tmp.set(0, 1.14, -0.31), pile.position);
    pile.rotation.y = who.yaw;
  }

  private actor(id: string, shirt: string, stance = EASY) {
    const a = this.w.set.person(`${id}:${this.day.day}`, 'male', shirt, stance);
    this.cast.push(a);
    return a;
  }
  /** World place beside the way: metres along it, metres to the right. */
  private beside(s: number, off: number, out: Vector3) {
    this.track.at(s, this.p);
    return out.set(
      this.p.x - this.p.tz * off,
      this.high(this.p),
      this.p.z + this.p.tx * off,
    );
  }

  private dress({ kind, s }: Spot) {
    const { tmp, kit } = this;
    if (kind === 'collide') {
      const a = this.actor('tall', '#e3ded0', CARRIES),
        b = this.actor('short', '#a8452f', CARRIES);
      const more = Math.max(0, s - this.s - COLLIDE);
      const mid = this.middle(s);
      this.beside(s + 8.5 + more * 0.7, mid, tmp);
      a.place(tmp.x, tmp.y, tmp.z, this.yaw(this.p) + Math.PI);
      this.beside(s - 6 - more * 0.55, mid * 1.5, tmp);
      b.place(tmp.x, tmp.y, tmp.z, this.yaw(this.p));
      for (const who of [a, b]) {
        const pile = new Group();
        kit.add(pile, kit.box(0.21, 0.16, 0.29), '#f6f2e6');
        pile.name = 'pile';
        this.root.add(pile);
        who.root.userData.pile = pile;
      }
    } else if (kind === 'reader' && this.pillar) {
      const r = this.actor('reader', '#3f5f8f', READING);
      const book = shutBook(kit, '#7d2b26');
      const hold = new Group();
      book.rotation.set(Math.PI / 2, 0, 0);
      hold.add(book);
      r.holdThing(hold);
      const { x, z } = this.pillar;
      this.track.at(s, this.p);
      // He comes along the way and does not follow its bend.
      const from = 4.2;
      r.place(
        x - this.p.tx * from,
        this.high(this.p),
        z - this.p.tz * from,
        this.yaw(this.p),
      );
    } else if (kind === 'sleeper') {
      for (const [i, off] of [0.25, -0.75].entries()) {
        const a = this.actor(`asleep${i}`, i ? '#c8973e' : '#2f5b4c', ASLEEP);
        this.beside(s + i * 1.7, this.lane(s, off), tmp);
        a.place(tmp.x, tmp.y, tmp.z, this.yaw(this.p) + (i ? 2.4 : 2.9));
      }
    } else if (kind === 'copier') {
      const right = this.free(s, 1) > this.free(s, 0) ? 1 : -1;
      const out = Math.min(2.3, Math.max(this.free(s, right > 0 ? 1 : 0), 1.1));
      this.machine = this.copier();
      this.beside(s, right * out, tmp);
      this.machine.position.copy(tmp);
      this.machine.rotation.y =
        this.yaw(this.p) + (right > 0 ? Math.PI / 2 : -Math.PI / 2) + Math.PI;
      this.root.add(this.machine);
      for (let i = 0; i < 4; i += 1) {
        const a = this.actor(`queue${i}`, SHIRTS[(i * 3 + 2) % 8]!, CARRIES);
        this.beside(
          s + 0.9 + i * 0.75,
          right * (out - 0.35 - 0.12 * (i % 2)),
          tmp,
        );
        a.place(
          tmp.x,
          tmp.y,
          tmp.z,
          facing(
            tmp.x,
            tmp.z,
            this.machine.position.x,
            this.machine.position.z,
          ),
        );
      }
      const { x, y, z } = this.machine.position;
      this.rumble = fxLoop('fx-exam-copier', {
        gain: 0.6,
        at: [x, y + 0.7, z],
      });
    }
  }

  private copier() {
    const { kit } = this;
    const g = new Group();
    kit.add(g, kit.box(0.62, 0.62, 0.6, 0.03), '#d8dadb', 0, 0.36);
    for (const y of [0.18, 0.36, 0.54])
      kit.add(g, kit.box(0.54, 0.014, 0.012), '#8b9094', 0, y, -0.302);
    kit.add(g, kit.box(0.66, 0.26, 0.62, 0.03), '#eceded', 0, 0.82);
    const lid = new Group();
    lid.name = 'lid';
    lid.position.set(0, 0.96, 0.28);
    kit.add(lid, kit.box(0.6, 0.06, 0.56, 0.02), '#4a4f55', 0, 0.03, -0.28);
    g.add(lid);
    kit.add(
      g,
      kit.box(0.2, 0.02, 0.12, 0.005),
      '#1f5a7a',
      0.2,
      0.955,
      -0.33,
      [0.5, 0, 0],
    );
    kit.add(
      g,
      kit.box(0.3, 0.02, 0.3, 0.006),
      '#c3c6c8',
      -0.46,
      0.72,
      0,
      [0, 0, 0.2],
    );
    const sign = kit.sign(0.5, 0.2, 256, (c, sw, sh) => {
      c.fillStyle = '#fdf6dd';
      c.fillRect(0, 0, sw, sh);
      c.fillStyle = '#b3261e';
      c.textAlign = 'center';
      c.font = '700 34px sans-serif';
      c.fillText('PHOTOCOPY', sw / 2, 44);
      c.fillStyle = '#222';
      c.font = '24px sans-serif';
      c.fillText('do not kick', sw / 2, 80);
    });
    sign.mesh.rotation.y = Math.PI;
    sign.mesh.position.set(0, 0.47, -0.304);
    g.add(sign.mesh);
    return kit.fuse(g);
  }

  private play(dt: number) {
    const { on } = this;
    const before = this.at;
    this.at += dt;
    if (on!.kind === 'collide') this.collide(dt, before);
    else if (on!.kind === 'reader') this.reader(dt, before);
    else if (on!.kind === 'sleeper') this.sleeper(before);
    else this.erupt(dt);
  }
  private end() {
    this.on = undefined;
    this.rumble?.stop(0.6);
    this.rumble = undefined;
    // They stay where they are until you are far away.
    this.gone.push(...this.cast);
    this.cast.length = 0;
    this.goal = 'Run! The door closes at eight';
  }
  private readonly gone: Athlete[] = [];
  /** Until here the two on the floor are beside you. */
  private past = -1;

  private collide(dt: number, before: number) {
    const [a, b] = this.cast as [Athlete, Athlete];
    const { s } = this.on!;
    const { tmp } = this;
    // You step aside: the camera sees both on the ground past your shoulder.
    const side = this.roomy(s);
    const place = this.lane(this.s, -0.75 * side);
    this.apart += clamp(place - this.apart, -0.7 * dt, 0.7 * dt);
    this.off = this.lane(this.s, this.apart);
    const mid = this.middle(s);
    this.beside(s, mid, tmp);
    const mx = tmp.x,
      my = tmp.y,
      mz = tmp.z;
    for (const [i, who] of [a, b].entries()) {
      if (this.at < HIT) {
        // Both are exactly there when it happens.
        const left = Math.max(0.05, HIT - this.at);
        const stop = i
          ? this.beside(s - 0.28, mid + 0.2 * side, tmp)
          : this.beside(s + 0.3, mid - 0.2 * side, tmp);
        const x = who.at.x + (stop.x - who.at.x) * Math.min(1, dt / left),
          z = who.at.z + (stop.z - who.at.z) * Math.min(1, dt / left);
        who.follow(dt, x, z);
        who.at.y = my;
        // Not quite face to face: both backs and both faces can be seen.
        who.face(
          dt,
          this.yaw() + (i ? -0.45 * side : Math.PI - 0.45 * side),
          5,
        );
        this.pile(who);
      } else (who.root.userData.pile as Group).visible = false;
      if (who.footfall && this.at < HIT)
        this.w.set.sound(
          'run-concrete' as SoundId,
          [who.at.x, my, who.at.z],
          0.5,
        );
    }
    if (before < HIT && this.at >= HIT) {
      slowMotion(0.3, 2.1);
      fxPlay('fx-exam-bump', { at: [mx, my + 1, mz], gain: 1.2 });
      fxPlay('fx-exam-papersup', { at: [mx, my + 1.4, mz], gain: 1.2 });
      shake(0.05, 0.5);
      a.play(SIT_DOWN);
      b.play(SIT_DOWN);
      this.papers.burst(mx, my + 1.2, mz, my, 62, 9.2, 2.6);
      // Some of them come over to you.
      this.track.at(s, this.p);
      this.papers.burst(mx, my + 1.2, mz, my, 26, 8, 1.2, 1, [
        -this.p.tx * 2.6,
        -this.p.tz * 2.6,
      ]);
      this.w.set.say('Usman', 'Mere notes!!', a, 'shout');
    }
    if (before < HIT + 0.55 && this.at >= HIT + 0.55)
      fxPlay('fx-exam-thud', { at: [mx, my, mz] });
    // They sit in their papers, and the friends around them cannot help it.
    if (before < HIT + 1.5 && this.at >= HIT + 1.5)
      this.laughs('fx-laugh-four', { at: [mx, my + 1.5, mz] });
    if (this.at > HIT + 0.6 && !this.isOver) {
      this.goal = `Click the papers out of the air! ${Math.min(this.caught, CATCH)} of ${CATCH}`;
      if (before < HIT + 3.75 && this.at >= HIT + 3.75)
        this.w.set.say('Hamid', 'Pakro, pakro! Chapter 7!', b, 'shout');
    }
    if (this.isOver && this.at > HIT + 3.75) {
      if (this.grabFor <= 0) {
        // You run past them on your side; those who looked go on, on theirs.
        this.past = s + 1.8;
        for (const r of this.crowd)
          if (Math.abs(r.s - s) < 9) r.want = side * 1.4;
        this.w.set.say(
          'Usman',
          this.caught >= CATCH
            ? 'Shukriya yaar! Look at page 4 while you run!'
            : 'Chhoro, run! It is nearly eight!',
          a,
        );
        this.end();
      }
    }
  }

  /** Friends laugh, but never where people pray. */
  private laughs(name: string, o: PlayOptions) {
    if (!audioEngine.quiet()) fxPlay(name, o);
  }

  private reader(dt: number, before: number) {
    const [r] = this.cast as [Athlete];
    const { pillar } = this;
    if (!pillar) return this.end();
    const HIT = 1.35;
    this.track.at(this.on!.s, this.p);
    const { tx, tz } = this.p;
    if (this.at < HIT) {
      const gap = pillar.r + 0.24;
      const left = Math.max(0.03, HIT - this.at);
      const x = pillar.x - tx * gap,
        z = pillar.z - tz * gap;
      const k = Math.min(1, dt / left);
      r.follow(dt, r.at.x + (x - r.at.x) * k, r.at.z + (z - r.at.z) * k);
      r.look.set(r.at.x + tx * 0.4, r.at.y + 1.3, r.at.z + tz * 0.4);
      if (r.footfall)
        this.w.set.sound(
          'run-concrete' as SoundId,
          [r.at.x, r.at.y, r.at.z],
          0.4,
        );
      if (this.at > 0.5) this.goal = 'Look at him…';
    }
    if (before < HIT && this.at >= HIT) {
      slowMotion(0.35, 0.9);
      fxPlay('fx-exam-bonk', {
        at: [pillar.x, r.at.y + 1.5, pillar.z],
        gain: 1.2,
      });
      r.play(BONK);
      const held = r.solver.propAt;
      r.world(this.tmp.copy(held), this.book.position);
      this.book.visible = true;
      this.bookFly = 0;
      for (const o of r.root.children[1]?.children ?? []) o.visible = false;
      r.stand(EASY);
    }
    if (before < 2.1 && this.at >= 2.1)
      this.w.set.say('Reader', 'Oh! Sorry, sir. I did not see you.', r);
    if (this.at > 2.4) this.end();
  }
  private flyBook(dt: number) {
    const b = this.book;
    const t = (this.bookFly += dt);
    const { tx, tz } = this.p;
    const floor = this.you.at.y + 0.01;
    if (b.position.y <= floor && t > 0.2) {
      b.position.y = floor;
      b.rotation.set(0, b.rotation.y, 0);
      this.bookFly = -1;
      const { x, y, z } = b.position;
      fxPlay('fx-exam-thud', { at: [x, y, z], gain: 0.5 });
      return;
    }
    b.position.x -= tx * dt * 0.9;
    b.position.z -= tz * dt * 0.9;
    b.position.y += (3.1 - 9.8 * t) * dt;
    b.rotation.x += dt * 9;
    b.rotation.z += dt * 4;
  }

  private sleeper(before: number) {
    const [a, b] = this.cast as [Athlete, Athlete];
    for (const [i, who] of [a, b].entries()) {
      // The body swings like a tree and never quite falls.
      const sway = Math.sin(this.t * 1.6 + i * 2) * 0.03;
      const { x, z } = who.at;
      who.look.set(
        x - Math.sin(who.yaw),
        who.at.y + 0.6 + sway,
        z - Math.cos(who.yaw),
      );
    }
    if (before < 0.1 && this.at >= 0.1)
      fxPlay('fx-exam-snore', { at: [a.at.x, a.at.y + 1.5, a.at.z] });
    this.goal = 'They sleep. Go around!';
    const near = Math.hypot(a.at.x - this.you.at.x, a.at.z - this.you.at.z);
    if (near < 1.5 && !this.woken) {
      this.woken = true;
      this.w.set.say('Sleeper', 'Present, sir!', a, 'shout');
      const row = [0, 0.26, 2.05, -0.12];
      a.play({
        ...pose({ handR: [row], reach: [[0, 1, 1]] }, 0.12),
        seconds: 1.6,
      });
      if (near < 0.75) this.stumble(0.4);
    }
    if (this.s > this.on!.s + 2.5) this.end();
  }
  private woken = false;
  /** Has run under the paper rain. */
  private bent = false;

  private erupt(dt: number) {
    const m = this.machine!;
    const START = 0.75,
      STOP = 3.4;
    const { x, y, z } = m.position;
    const lid = m.getObjectByName('lid')!;
    const angry =
      this.at < STOP
        ? smooth(this.at / START)
        : 1 - smooth((this.at - STOP) / 0.6);
    m.rotation.z = Math.sin(this.t * 61) * 0.02 * angry;
    m.scale.y = 1 + Math.sin(this.t * 47) * 0.012 * angry;
    lid.rotation.x =
      this.at > START
        ? 1.05 + Math.sin(this.t * 40) * 0.12 * angry
        : Math.sin(this.t * 50) * 0.05 * angry;
    this.rumble?.set({
      gain: 0.6 + angry,
      rate: 1 + angry * 0.7,
      at: [x, y + 0.7, z],
    });
    if (this.at >= START && this.at - dt < START) {
      fxPlay('fx-exam-eruption', { at: [x, y + 1, z], gain: 1.2 });
      shake(0.05, 0.6);
      slowMotion(0.5, 1.6);
      // One after the other, each with the arm that is nearer.
      this.cast.forEach((who, i) =>
        who.play(duckUnder(i % 2 ? 0 : 1, 3.1 + i * 0.2), -0.07 * i),
      );
      const [who] = this.cast;
      if (who)
        this.w.set.say('Queue', 'I pressed 2 copies, not 200!', who, 'shout');
    }
    // Under the paper rain one runs with a bent back.
    const ahead = this.on!.s - this.s;
    if (this.at > START && this.at < STOP + 1 && !this.bent && ahead < 4) {
      this.bent = true;
      if (ahead > -2 && !this.you.busy && this.jump < 0) this.you.play(RUN_LOW);
    }
    // Two hundred copies in the air: those in the queue laugh.
    if (this.at >= START + 1.6 && this.at - dt < START + 1.6)
      this.laughs('fx-laugh-one', { at: [x, y + 1.5, z] });
    if (this.at > START && this.at < STOP) {
      this.spit += dt * 34;
      const n = Math.floor(this.spit);
      this.spit -= n;
      const dx = this.you.at.x - x,
        dz = this.you.at.z - z;
      const l = Math.hypot(dx, dz) || 1;
      this.papers.burst(x, y + 1.05, z, y, n, 6.6, 1.5, 1, [
        (dx / l) * 1.7 + this.here.tx * 1.2,
        (dz / l) * 1.7 + this.here.tz * 1.2,
      ]);
    }
    if (this.at > START)
      this.goal = `Paper rain! Click some: ${Math.min(this.caught, this.wanted)} of ${this.wanted}`;
    if (this.at > 5.6 || this.s > this.on!.s + 9) this.end();
  }

  // ---------------------------------------------------------------- the door

  private doorway(dt: number) {
    const { door, w } = this;
    const to = door.s - this.s;
    const state = useTaskStore.getState().doors.doors.get(door.id);
    if (to < 22 && this.ends < 0) {
      if (!this.late)
        this.goal =
          this.slide >= 0
            ? 'Into the hall!'
            : to < SLIDES
              ? 'SPACE! Slide!'
              : 'The door is closing! Space right in front of it';
      this.guard.look.copy(this.you.at).setY(this.you.at.y + 1.4);
      if (!this.called) {
        this.called = true;
        this.fillHall();
        w.set.say(
          'Invigilator',
          'Eight o’clock. Door band!',
          this.guard,
          'shout',
        );
        const [x, y, z] = door.at;
        fxPlay('fx-exam-hinge', { at: [x, y + 1, z] });
      }
      const open = doorOpen(
        Math.max(0, to),
        clamp(this.left / (this.all * 0.2), 0, 1),
      );
      this.shut += (open - this.shut) * Math.min(1, dt * 6);
    }
    this.writes.dt = dt;
    for (const rig of this.hall) rig.move(this.writes);
    if (this.slide >= 0) {
      this.slide += dt;
    }
    const { x, y, z } = { x: door.at[0], y: door.at[1], z: door.at[2] };
    if (this.ends < 0 && this.s >= door.s + 0.45) {
      // Inside, and the door falls shut behind you.
      this.ends = 0;
      const slid = this.slide >= 0;
      w.set.talk.cheer(slid ? 'YES! Just in time!' : 'In time.', true, 1.8);
      this.goal = 'You are in!';
    } else if (
      this.ends < 0 &&
      this.slide < 0 &&
      to < 0.95 &&
      this.speed < 0.7
    ) {
      // Too slow: it is shut before your nose.
      this.waited += dt;
      this.shut += (0 - this.shut) * Math.min(1, dt * 12);
      if (this.waited > 0.12 && !this.late) {
        this.late = true;
        fxPlay('fx-exam-bang', { at: [x, y + 1, z] });
        shake(0.04, 0.4);
        this.you.play(DISMAY);
        this.goal = 'Shut. Knock, knock…';
        for (const d of [0.9, 1.15, 1.4])
          fxPlay('fx-exam-bump', { gain: 0.5, delay: d });
      }
      if (this.waited > 2.1) {
        w.set.say('Invigilator', 'Hmm. Late. Andar aao.', this.guard);
        fxPlay('fx-exam-hinge', { at: [x, y + 1, z] });
        this.ends = 0;
      }
    }
    if (this.ends >= 0) {
      this.ends += dt;
      if (this.late) this.shut += (0.9 - this.shut) * Math.min(1, dt * 5);
      else if (this.ends > 0.12) {
        const was = this.shut;
        this.shut = Math.max(0, this.shut - dt * 5);
        if (was > 0 && this.shut === 0) {
          fxPlay('fx-exam-bang', { at: [x, y + 1, z] });
          shake(0.05, 0.35);
        }
      }
      if (this.ends > 1.7 && !this.done) {
        this.done = true;
        this.tell({ late: this.late, notes: this.notes });
      }
    }
    if (state && (to < 24 || this.ends >= 0)) state.openness = this.shut;
    // Whoever was on the way stays behind.
    for (const who of this.gone)
      if (
        who.root.visible &&
        Math.hypot(who.at.x - this.you.at.x, who.at.z - this.you.at.z) > 22
      )
        who.root.visible = false;
  }
  private fillHall() {
    if (!this.w.set.drawn) return;
    const [x, , z] = this.door.at;
    const far = (p: Vec3) => Math.hypot(p[0] - x, p[2] - z);
    const seats = taskData()
      .fixtures.filter((f) => f.kind === 'seat' && f.spaceId === this.day.room)
      .sort((a, b) => far(a.position) - far(b.position))
      .slice(0, SEATED);
    for (const [i, seat] of seats.entries()) {
      const { body, look } = coveredLook(
        npcLook({
          id: `hall:${this.day.day}:${i}`,
          archetype: 'student',
          body: i % 3 === 1 ? 'female' : 'male',
          spawn: [0, 0, 0],
          spawnAt: 0,
          activities: [],
        }),
      );
      const rig = new CharacterRig(body, look);
      rig.minLevel = 1;
      rig.castShadow = false;
      rig.group.position.set(...seat.position);
      rig.group.rotation.y = seat.yaw;
      this.root.add(rig.group);
      this.hall.push(rig);
    }
  }
  private waited = 0;
  private inside = false;

  // ------------------------------------------------------------------ camera

  private film(dt: number) {
    const { eye, aim, you, track, p, here } = this;
    const { set } = this.w;
    const pace = this.speed / RUN;
    const { on } = this;
    let fov = 58 + 10 * pace,
      rate = 7;
    const bob = Math.sin(this.t * 11) * 0.02 * pace;
    const y = you.at.y;
    if (on?.kind === 'collide' && this.at > 1) {
      // Beside your shoulder, and up to where the papers are: you stand at the
      // edge of the picture and both on the ground in the middle.
      const up =
        smooth((this.at - HIT + 0.05) / 0.5) *
        (1 - smooth((this.at - HIT - 3.5) / 1.8));
      const side = this.roomy(on.s);
      const free = this.free(this.s, side > 0 ? 1 : 0) + 0.3;
      const o = side * Math.max(Math.min(free, 1.5), side * this.off + 1.15);
      const back = clamp(Math.abs(o - this.off) * 0.75, 0.75, 1.6);
      track.at(this.s - back, p);
      eye.set(p.x - p.tz * o, y + 1.72, p.z + p.tx * o);
      this.clear();
      track.at(on.s, p);
      aim.set(p.x, y + lerp(1.05, 2.35, up), p.z);
      fov = lerp(53, 68, up);
      rate = 5;
    } else if (this.ends >= 0 && !this.late) {
      // From inside the hall: you on the floor, and the door that falls shut.
      if (!this.inside) {
        this.inside = true;
        set.cut();
      }
      track.at(this.door.s, p);
      const far = 3.1 + this.ends * 0.25;
      eye.set(
        p.x + p.tx * far - p.tz * 0.75,
        this.door.at[1] + 1.25,
        p.z + p.tz * far + p.tx * 0.75,
      );
      this.clear();
      aim.set(
        lerp(p.x, you.at.x, 0.5),
        this.door.at[1] + 0.85,
        lerp(p.z, you.at.z, 0.5),
      );
      fov = 60;
      rate = 6;
    } else if (this.slide >= 0 || this.ends >= 0) {
      // Behind the shoes, through the gap, and over the bin beside the door.
      track.at(Math.min(this.s, this.door.s + 0.9) - 2.2, p);
      eye.set(p.x, y + 1.6, p.z);
      this.clear();
      track.at(this.s + 1.2, p);
      aim.set(p.x, y + 0.55, p.z);
      fov = 62;
      rate = 6;
    } else {
      // Behind you on the way itself; round a corner so near that one sees you.
      let back = BEHIND;
      for (; back > 1; back -= 0.35) {
        this.follow(back, y + bob);
        if (this.arm() > 0.98) break;
      }
      this.back +=
        (back - this.back) * Math.min(1, dt * (back < this.back ? 14 : 2.5));
      this.follow(this.back, y + bob);
      this.clear();
      rate = lerp(16, 7, smooth((this.back - 1.4) / (BEHIND - 1.4)));
      track.at(this.s + 3.6, p);
      aim.set(
        p.x - p.tz * this.off * 0.6,
        lerp(y, p.y, 0.6) + 1.12,
        p.z + p.tx * this.off * 0.6,
      );
      if (
        on?.kind === 'reader' &&
        this.pillar &&
        this.at > 0.3 &&
        this.at < 2.2
      ) {
        aim.lerp(this.tmp.set(this.pillar.x, y + 1.35, this.pillar.z), 0.75);
        fov = 48;
      } else if (on?.kind === 'copier' && this.machine) {
        aim.lerp(this.tmp.copy(this.machine.position).setY(y + 1.7), 0.4);
      }
    }
    // The view goes down with the head, and comes up slowly.
    const down = you.motion === RUN_LOW && you.t < RUN_LOW.seconds - 0.6;
    this.low += ((down ? 1 : 0) - this.low) * Math.min(1, dt * (down ? 9 : 4));
    eye.y -= 0.34 * this.low;
    aim.y -= 0.2 * this.low;
    set.roll = -this.side * 0.012;
    set.film(dt, eye, aim, fov, rate);
    set.bring(here.x, here.y + 0.02, here.z);
    this.kitLook(pace);
  }
  private back = BEHIND;
  /** How far the runner has ducked, 0..1. */
  private low = 0;
  private follow(back: number, y: number) {
    const { p, eye } = this;
    this.track.at(this.s - back, p);
    // In a door the camera goes through the middle.
    const room = smooth((this.wide(this.s - back) - 1.2) / 1.6);
    const o = this.lane(this.s - back, this.off * 0.75 * room);
    eye.set(p.x - p.tz * o, Math.max(p.y, y - 1.1) + 1.92, p.z + p.tx * o);
  }
  /** No wall between the camera and the runner. */
  private clear() {
    const { eye, you } = this;
    const k = this.arm();
    if (k >= 1) return;
    this.tmp.set(you.at.x, you.at.y + 1.55, you.at.z);
    eye.lerpVectors(this.tmp, eye, k);
  }
  /** The free share of the line from the runner to the camera, 0..1. */
  private arm(): number {
    const { eye, you } = this;
    const { R, world, player } = this.w.set.ctx;
    if (!walkMap.query) return 1;
    const pivot: Vec3 = [you.at.x, you.at.y + 1.55, you.at.z];
    const dx = eye.x - pivot[0],
      dy = eye.y - pivot[1],
      dz = eye.z - pivot[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    const back: Vec3 = [dx / l, dy / l, dz / l];
    return cameraArmLength(R, world, pivot, back, l, player.collider) / l;
  }
  private kitLook(pace: number) {
    const hurry = this.left < 8 && this.ends < 0 ? 0.35 : 0;
    lookTo({ edges: 0.12 * pace + hurry }, 0.4);
  }

  // --------------------------------------------------------------------- hud

  get clock() {
    return this.ends < 0
      ? { left: this.left, total: this.all, label: 'Door closes' }
      : undefined;
  }
  get chips() {
    return [
      {
        label: 'To the hall',
        value: `${Math.max(0, Math.round(this.door.s - this.s))} m`,
      },
      ...(this.on?.kind === 'collide' || this.on?.kind === 'copier'
        ? [{ label: 'Papers', value: String(this.caught), hot: true }]
        : []),
    ];
  }
  get keys() {
    if (this.on?.kind === 'collide')
      return [{ key: 'Click', label: 'catch a paper' }];
    if (this.late || this.ends >= 0) return [];
    const to = this.door.s - this.s;
    // Only while it works: before that Space jumps.
    if (to < SLIDES)
      return to > 0.7 && this.slide < 0
        ? [{ key: 'Space', label: 'slide!' }]
        : [];
    const aside = { key: 'A D', label: 'run to the side' };
    return this.on?.kind === 'copier'
      ? [{ key: 'Click', label: 'catch a paper' }, aside]
      : [aside, { key: 'Space', label: 'jump over bags' }];
  }
  /** Tests and films: the runners one can see, and the two who fall. */
  get people(): { crowd: Athlete[]; cast: readonly Athlete[] } {
    return {
      crowd: this.crowd.filter((r) => r.who.root.visible).map((r) => r.who),
      cast: this.cast,
    };
  }
  get state() {
    return `rush:${this.on?.kind ?? 'run'}:${this.s.toFixed(0)}`;
  }

  dispose() {
    this.breath.stop();
    this.air.stop();
    this.rumble?.stop();
    this.papers.dispose();
    for (const rig of this.hall) rig.dispose();
    this.root.removeFromParent();
    const { set } = this.w;
    for (const a of [
      ...this.crowd.map((r) => r.who),
      ...this.cast,
      ...this.gone,
      this.guard,
    ])
      a.root.visible = false;
    this.you.motion = undefined;
    this.you.hop = 0;
    this.you.root.visible = false;
    set.roll = 0;
    lookTo({ edges: 0 }, 0.2);
    const state = useTaskStore.getState().doors.doors.get(this.door.id);
    if (state) state.openness = 1;
  }
}
