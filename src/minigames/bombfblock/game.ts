import * as THREE from 'three';
import './film.css';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { lookTo, shake } from '../../fx/screen';
import type { PersonId } from '../../realism/people';
import { audioEngine } from '../../state/audio-store';
import { reward, useConductStore } from '../../state/conduct-store';
import { walkMap } from '../../state/npc-store';
import { playSound } from '../../systems/audio-events';
import { FAIR } from '../../systems/weather';
import { loadedCampus } from '../../world/campus';
import { outdoorBaseAt } from '../../world/interiors';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  Vec3,
  WorldHud,
} from '../types';
import { WorldGame } from '../world/flow';
import { Beacon } from '../world/marks';
import { Somebody } from '../world/people';
import { ground, walk } from '../world/routes';
import { into, outOf } from './block';
import { Cup } from './cup';
import { bombData } from './data';
import {
  coverAt,
  cuesOf,
  kiteView,
  lineView,
  paceAt,
  REPLAY,
  shotsOf,
  viewAt,
} from './film';
import type { Cue, Shot, View } from './film';
import { Flock } from './flock';
import { Guard } from './guard';
import { DOWN, Hero, LIT, PLANT, SLAM } from './hero';
import { placesOf } from './places';
import type { Places } from './places';
import { mostHeld, NEED, URDU } from './rules';
import { SafeLine } from './safe';
import { ToyBox, ToyKit } from './toy';
import { BIG, CORNERS, LATE, LONG } from './wreck/fall';
import { heightAt, netOf } from './wreck/heap';
import { Show } from './wreck/show';

// Bomb F Block. The university wants the old block gone and took the cheapest
// offer: the students. Four toy boxes, four corners, one guard whom nobody told;
// next day everybody is sent out, a button, a countdown, and the block comes down.

export type Step =
  | 'find'
  | 'plant'
  | 'dark'
  | 'out'
  | 'button'
  | 'count'
  | 'show'
  | 'again'
  | 'ruins';

/** For films and browser tests: the running game, a camera and a moment to stop at. */
export const live: {
  game?: BombGame | undefined;
  eye?: readonly number[] | undefined;
  hold?: number | undefined;
} = {};

const EVENING = 19 * 60 + 40,
  AFTERNOON = 16 * 60 + 25;
const FRIEND = 'Bilal',
  GUARD = 'Chacha Rafiq',
  VOICE = 'Megaphone';
const PEOPLE = 14;
const CAST: readonly PersonId[] = [
  'student_m1',
  'student_f1',
  'student_m2',
  'student_f2',
  'teacher',
  'student_m3',
  'student_f3',
  'student_m4',
  'student_f4',
  'student_m5',
];
const SHIRTS = [
  '#2f6f8f',
  '#8a3b4a',
  '#4b7a4a',
  '#c08a2e',
  '#5a4a86',
  '#b3553a',
  '#33506b',
];
/** Seconds of the picture of the door before one runs oneself. */
const DOOR_SHOT = 5;
/** So long it stays black between the evening and the next day (s). */
const NIGHT = 3.4;
const COUNT = 10;
const REACH = 2.6;

interface Runner {
  body: Somebody;
  wait: number;
  way: Vec3[];
  inside: boolean;
}

export class BombGame extends WorldGame {
  override freeMovement = true;
  override ownsCamera = false;
  step: Step = 'find';
  /** Seconds in this step. */
  private s = 0;
  readonly show: Show;
  private readonly at: Places;
  private readonly kit = new ToyKit();
  private readonly hidden: {
    box: ToyBox;
    where: string;
    at: Vec3;
    beep: number;
  }[] = [];
  private readonly placed: (ToyBox | undefined)[] = [
    undefined,
    undefined,
    undefined,
    undefined,
  ];
  private readonly rings: Beacon[];
  /** Boxes in the bag. */
  have: number;
  caught = 0;
  private guard?: Guard | undefined;
  private chasing = 0;
  private readonly hero: Hero;
  private planting?:
    | {
        corner: number;
        box: ToyBox;
        t: number;
        heard: number;
        eye: readonly [number, number];
      }
    | undefined;
  private safe?: SafeLine;
  private readonly crowd: Runner[] = [];
  private inside = PEOPLE;
  private readonly loops: Partial<
    Record<'siren' | 'rumble' | 'alarm', FxLoop>
  > = {};
  private flock?: Flock;
  private count = COUNT + 1;
  private beepAt = 0;
  /** Way from the box in the countdown to its camera. */
  private near4?: readonly [number, number];
  /** Seconds since the first blast. */
  private bang = -1;
  private shots: Shot[] = [];
  private cues: Cue[] = [];
  private cue = 0;
  private waited = 0;
  private warm = 0;
  private cup?: Cup;
  private lines: { key: number; who?: string; text: string; until: number }[] =
    [];
  private key = 0;
  private readonly view1: View = { eye: [0, 0, 0], aim: [0, 0, 0], fov: 50 };
  private readonly fov: number;
  private own = false;
  private readonly page = globalThis.document?.documentElement;
  private paid = false;

  constructor(ctx: MiniGameContext) {
    super(ctx, { goal: '', steps: [], keys: [] });
    this.phase = 'play';
    live.game = this;
    this.undo.push(() => {
      if (live.game === this) live.game = undefined;
    });
    this.fov = (ctx.camera as THREE.PerspectiveCamera).fov ?? 60;
    fxWant('bomb');
    const { campus } = loadedCampus;
    this.at = placesOf(campus, walkMap.query!);
    this.pretend({ minutes: EVENING, weather: FAIR, hold: true, empty: true });
    this.view('first');
    this.show = new Show(
      this.root,
      this.at.block,
      ctx.renderer?.capabilities.getMaxAnisotropy() ?? 4,
    );
    this.undo.push(() => this.show.dispose(this.sky()));
    this.undo.push(() => this.kit.dispose());
    this.hero = new Hero(this.root);
    this.undo.push(() => this.hero.dispose());
    this.undo.push(() => {
      this.guard?.dispose();
      this.crowd.forEach((p) => p.body.dispose());
      this.hidden.forEach((h) => h.box.dispose());
      this.placed.forEach((b) => b?.dispose());
      this.planting?.box.dispose();
      this.safe?.dispose();
      this.cup?.dispose();
      Object.values(this.loops).forEach((l) => l.stop(0.4));
      audioEngine.setCalm(1);
      this.page?.classList.remove('playing-film');
      this.lens(this.fov);
    });
    this.have = mostHeld(useConductStore.getState().progress.bombs);
    this.rings = this.at.corners.map((c) => {
      const b = new Beacon(this.root, 0xff6a3c, 1.1, 6);
      b.move(c.at);
      b.group.visible = false;
      return b;
    });
    if (this.have < NEED) this.hide();
    const look = this.have < NEED ? this.hidden[0]!.at : this.at.middle;
    this.place(this.at.start, look);
    this.tell(
      'The university wants F Block gone and took the cheapest offer. Us.',
      FRIEND,
      6,
    );
    if (this.have >= NEED) this.go('plant');
  }

  // ---- small helpers

  private sky(): THREE.Scene {
    let top: THREE.Object3D = this.root;
    while (top.parent) top = top.parent;
    return top as THREE.Scene;
  }
  private tell(text: string, who?: string, seconds = 5) {
    this.key += 1;
    this.lines = [
      ...this.lines,
      { key: this.key, text, until: this.t + seconds, ...(who ? { who } : {}) },
    ].slice(-2);
  }
  private go(step: Step) {
    this.step = step;
    this.s = 0;
    if (step === 'plant') this.night();
  }
  /** The picture is a film now: no plates over it. */
  private film(on: boolean) {
    this.own = on;
    this.page?.classList.toggle('playing-film', on);
    if (!on) this.lens(this.fov);
  }
  /**
   * Where a low camera sees `at` without a wall, tree or car between: the way
   * from there to the camera (x, z). `yaw` is the direction of the block,
   * `turn` the angle to it that would be nicest (degrees).
   */
  private clear(
    at: Vec3,
    yaw: number,
    far: number,
    turn: number,
  ): readonly [number, number] {
    const { R, world, player } = this.ctx;
    let best: readonly [number, number] = [
        Math.sin(yaw) * far,
        Math.cos(yaw) * far,
      ],
      most = -Infinity;
    for (let a = -165; a <= 180; a += 15) {
      const b = yaw + (a * Math.PI) / 180,
        dx = -Math.sin(b),
        dz = -Math.cos(b);
      const hit = world.castRay(
        new R.Ray(
          { x: at[0], y: at[1] + 0.5, z: at[2] },
          { x: dx, y: 0, z: dz },
        ),
        far + 0.5,
        true,
        undefined,
        undefined,
        player.collider,
      );
      const free = hit ? Math.max(0, hit.timeOfImpact - 0.4) : far;
      const good =
        Math.min(1, free / far) * 3 - Math.abs(Math.abs(a) - turn) / 90;
      if (good <= most) continue;
      most = good;
      const d = Math.max(0.9, Math.min(far, free));
      best = [dx * d, dz * d];
    }
    return best;
  }
  private lens(fov: number) {
    const cam = this.ctx.camera as THREE.PerspectiveCamera;
    if (cam.fov === undefined || Math.abs(cam.fov - fov) < 0.01) return;
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
  private aim(v: View) {
    const cam = this.ctx.camera;
    cam.position.set(...v.eye);
    // Never under the ground.
    cam.position.y = Math.max(
      cam.position.y,
      outdoorBaseAt(v.eye[0], v.eye[2]) + 0.5,
    );
    cam.lookAt(v.aim[0], v.aim[1], v.aim[2]);
    this.lens(v.fov);
    cam.updateMatrixWorld();
  }
  private look(eye: readonly number[], aim: readonly number[], fov: number) {
    for (let a = 0; a < 3; a += 1) {
      this.view1.eye[a] = eye[a]!;
      this.view1.aim[a] = aim[a]!;
    }
    this.view1.fov = fov;
    this.aim(this.view1);
  }

  // ---- find

  private hide() {
    for (const h of this.at.hides) {
      const box = new ToyBox(this.root, this.kit);
      box.put(h.at, this.ctx.random() * 6);
      this.hidden.push({
        box,
        where: h.where,
        at: h.at,
        beep: this.ctx.random(),
      });
    }
    this.near();
  }
  /** Nearest first: that one gets the arrow and the hint. */
  private near() {
    const f = this.ctx.player.feet();
    const d = (p: Vec3) => Math.hypot(p[0] - f[0], p[2] - f[2]);
    this.hidden.sort((a, b) => d(a.at) - d(b.at));
  }
  private find(dt: number) {
    const { input } = this.ctx;
    let close: (typeof this.hidden)[number] | undefined;
    for (const h of this.hidden) {
      const d = this.away(h.at);
      h.beep -= dt;
      if (h.beep < 0) {
        h.beep = 1.5;
        if (d < 45)
          fxPlay('fx-bomb-beep', {
            at: [h.at[0], h.at[1] + 0.3, h.at[2]],
            gain: 0.8,
          });
      }
      h.box.light(h.beep > 1.28 ? 1 : 0.12, 1.1 + Math.min(3, d * 0.05));
      if (d < REACH && (!close || d < this.away(close.at))) close = h;
    }
    if (this.s % 2 < dt) this.near();
    if (close && input.consume('interact')) {
      this.hidden.splice(this.hidden.indexOf(close), 1);
      close.box.dispose();
      this.have += 1;
      reward({ bombs: 1, text: `Box ${this.have} of ${NEED}` });
      fxPlay('fx-bomb-set', { gain: 0.9, rate: 1.15 });
      fxPlay('fx-bomb-beep', { delay: 0.18, rate: 1.2 });
      this.say(`${this.have} of ${NEED}`, 'good', 1.6);
      if (this.have === 1)
        this.tell(
          'One! I dropped the others on the way here. Sorry, yaar.',
          FRIEND,
        );
      if (this.have >= NEED) {
        this.hidden.splice(0).forEach((h) => h.box.dispose());
        this.go('plant');
      } else this.near();
    }
  }

  // ---- plant

  private night() {
    this.tell('Now one box at each corner of F Block.', FRIEND, 5);
    this.guard = new Guard(
      this.ctx,
      this.root,
      this.at.round,
      bombData.guard,
      0.5,
    );
  }
  private next(): number {
    let best = -1;
    this.at.corners.forEach((c, i) => {
      if (this.placed[i]) return;
      if (best < 0 || this.away(c.at) < this.away(this.at.corners[best]!.at))
        best = i;
    });
    return best;
  }
  private plant(dt: number) {
    const { input, player } = this.ctx,
      guard = this.guard!;
    guard.update(dt, player.feet());
    this.blink(dt);
    this.rings.forEach((r, i) => {
      r.group.visible = !this.placed[i] && !this.planting;
      if (r.group.visible) r.update(dt);
    });
    if (this.s > 5.4 && this.s - dt <= 5.4)
      this.tell(
        `Nobody told ${GUARD}. He thinks we steal chairs. Stay out of his light.`,
        FRIEND,
        7,
      );
    if (this.chasing > 0) return this.chased(dt);
    if (guard.sure >= 1) return this.found();
    const p = this.planting;
    if (p) {
      p.t += dt;
      this.hero.update(dt);
      const c = this.at.corners[p.corner]!;
      const fx = -Math.sin(c.yaw),
        fz = -Math.cos(c.yaw);
      // Low beside the box, the block high above.
      const k = Math.min(1, p.t / PLANT);
      this.look(
        [
          c.at[0] + fx * 0.45 + p.eye[0] * (1 - 0.18 * k),
          c.at[1] + 0.56 - 0.1 * k,
          c.at[2] + fz * 0.45 + p.eye[1] * (1 - 0.18 * k),
        ],
        [c.at[0] + fx * 0.35, c.at[1] + 0.62 - 0.2 * k, c.at[2] + fz * 0.35],
        52,
      );
      const cueAt = [DOWN, LIT, LIT + 0.16];
      while (p.heard < 3 && p.t >= cueAt[p.heard]!) {
        const at = p.box.at;
        if (p.heard === 0) fxPlay('fx-bomb-set', { at });
        if (p.heard === 1) fxPlay('fx-bomb-click', { at });
        if (p.heard === 2) {
          fxPlay('fx-bomb-beep', { at, gain: 1.3 });
          p.box.light(1, 0.9);
        }
        p.heard += 1;
      }
      if (p.t >= PLANT) {
        this.placed[p.corner] = p.box;
        p.box.put([p.box.at[0], c.at[1], p.box.at[2]], c.yaw);
        this.up();
        this.have -= 1;
        const n = this.placed.filter(Boolean).length;
        this.say(
          n < NEED ? `${n} of ${NEED} corners` : 'Sab set.',
          'good',
          1.8,
        );
        if (n >= NEED) {
          this.go('dark');
          lookTo({ black: 1 }, 0.9);
        }
      } else if (!input.isHeld('interact')) {
        p.box.dispose();
        this.up();
        this.say('Hold E until the lamp is on', 'plain', 1.8);
      }
      return;
    }
    const n = this.next();
    if (n < 0) return;
    const c = this.at.corners[n]!;
    if (this.away(c.at) < REACH && input.isHeld('interact')) {
      input.consume('interact');
      const box = new ToyBox(this.root, this.kit);
      this.planting = {
        corner: n,
        box,
        t: 0,
        heard: 0,
        eye: this.clear(
          [
            c.at[0] - Math.sin(c.yaw) * 0.45,
            c.at[1],
            c.at[2] - Math.cos(c.yaw) * 0.45,
          ],
          c.yaw,
          2.1,
          75,
        ),
      };
      this.hero.show(true);
      this.hero.plant(c.at, c.yaw, box);
      this.film(true);
    }
  }
  /** On the feet again. */
  private up() {
    this.planting = undefined;
    this.hero.drop();
    this.hero.show(false);
    this.film(false);
  }
  private blink(dt: number) {
    this.beepAt -= dt;
    const on = this.beepAt > 1.05;
    if (this.beepAt < 0) {
      this.beepAt = 1.25;
      for (const b of this.placed)
        if (b && this.away(b.at) < 22)
          fxPlay('fx-bomb-beep', { at: b.at, gain: 0.5, by: `box${b.at[0]}` });
    }
    for (const b of this.placed) b?.light(on ? 1 : 0.08, 0.9);
  }
  private found() {
    this.caught += 1;
    this.chasing = 0.001;
    if (this.planting) {
      this.planting.box.dispose();
      this.up();
    }
    this.guard!.chase();
    playSound('whistle-long', { strength: 0.8 });
    this.tell('Oye! Kaun hai? Put the chairs back!', GUARD, 4);
    this.say('He has seen you', 'bad', 1.6);
  }
  private chased(dt: number) {
    const before = this.chasing;
    this.chasing += dt;
    if (before < 1.5 && this.chasing >= 1.5) lookTo({ black: 1 }, 0.35);
    if (before < 2.1 && this.chasing >= 2.1) {
      this.place(this.at.start, this.at.middle);
      this.guard!.again(this.at.start);
      this.guard!.update(0.01, this.at.start);
    }
    if (this.chasing >= 2.5) {
      this.chasing = 0;
      lookTo({ black: 0 }, 0.6);
      this.tell(
        'He walked you to the car park. The boxes are still in your bag.',
        undefined,
        5,
      );
    }
  }

  // ---- the next day

  private dark(dt: number) {
    if (this.s < 1) {
      this.guard?.update(dt, [0, 0, 0]);
      return;
    }
    if (this.guard) {
      this.guard.dispose();
      this.guard = undefined;
      this.rings.forEach((r) => (r.group.visible = false));
      this.pretend({
        minutes: AFTERNOON,
        weather: FAIR,
        hold: true,
        empty: true,
      });
      this.stage();
      this.film(true);
    }
    const { show } = this;
    if (show.failed) {
      lookTo({ black: 0 }, 0.5);
      this.finish({
        summary: 'The boxes only said "pop". Please try once more.',
        score: { caught: this.caught },
      });
      return;
    }
    if (!show.ready) {
      this.waited += dt;
      return;
    }
    // Everything is drawn once behind the black: no hitch later.
    if (this.warm < 16) {
      this.warmUp();
      return;
    }
    if (this.s < NIGHT) return;
    this.rush();
  }
  /** Table, tape, people: all of it while it is black. */
  private stage() {
    const { line, toBlock, outs } = this.at;
    this.safe = new SafeLine(this.root, line, toBlock, 5.6);
    this.flock = new Flock(this.root, this.at.round4, this.ctx.random);
    this.flock.set(-1);
    this.shots = shotsOf(this.at.block, line, toBlock);
    const query = walkMap.query!;
    const fx = -Math.sin(toBlock),
      fz = -Math.cos(toBlock);
    for (let i = 0; i < PEOPLE; i += 1) {
      const side = i % 2 ? 1 : -1,
        n = Math.floor(i / 2),
        aside = side * (2.1 + 0.95 * n + 0.25 * this.ctx.random()),
        ahead = 4.7 - (n % 3) * 1.25 + 0.3 * this.ctx.random();
      const want: Vec3 = [
        line[0] + fx * ahead - fz * aside,
        line[1],
        line[2] + fz * ahead + fx * aside,
      ];
      const to = ground(query, want, 3) ?? line,
        // Most of them through the big gate.
        door = outs[i % 5 === 4 ? i % outs.length : this.gateDoor()]!,
        way = walk(query, door, to) ?? [door, to];
      const person = CAST[i % CAST.length]!;
      const body = new Somebody(
        this.root,
        person,
        SHIRTS[i % SHIRTS.length]!,
        door,
        0,
      );
      body.rig.group.visible = false;
      this.crowd.push({
        body,
        wait: i * 0.62 + this.ctx.random() * 0.3,
        way,
        inside: true,
      });
    }
  }
  /** The door nearest to the safe line. */
  private gateDoor(): number {
    const { outs, line } = this.at;
    let best = 0;
    outs.forEach((o, i) => {
      const b = outs[best]!;
      if (
        Math.hypot(o[0] - line[0], o[2] - line[2]) <
        Math.hypot(b[0] - line[0], b[2] - line[2])
      )
        best = i;
    });
    return best;
  }
  private warmUp() {
    const { show } = this,
      n = this.warm;
    this.warm += 1;
    if (n === 0) show.begin();
    const times = [-1, 0.2, 2.1, BIG + 0.1, BIG + 1.5, BIG + 3, BIG + 5, LATE];
    const t = times[n % times.length]!;
    this.flock!.set(1);
    this.crowd.forEach((p) => (p.body.rig.group.visible = true));
    this.hero.show(true);
    this.hero.stand(this.at.line, this.at.toBlock);
    if (n < 8) viewAt(this.shots, t, LONG, this.view1);
    else kiteView(this.at.block, n / 16, this.view1);
    this.aim(this.view1);
    show.set(t, this.ctx.camera, this.sky(), 0.3);
    if (n < 15) return;
    show.set(-1, this.ctx.camera, this.sky(), 0);
    this.flock!.set(-1);
    this.hero.show(false);
    this.crowd.forEach((p) => (p.body.rig.group.visible = false));
  }

  // ---- everybody out

  private rush() {
    this.go('out');
    const { gate, line } = this.at;
    this.place(gate, line);
    lookTo({ black: 0 }, 0.7);
    this.loops.siren = fxLoop('fx-bomb-siren', {
      at: [this.at.middle[0], 14, this.at.middle[2]],
      ref: 26,
      gain: 0.9,
    });
    this.tell('F Block, sab bahar! Everybody out. Bring your chai!', VOICE, 6);
  }
  private run(dt: number) {
    for (const p of this.crowd) {
      p.wait -= dt;
      if (p.inside && p.wait <= 0) {
        p.inside = false;
        this.inside -= 1;
        p.body.rig.group.visible = true;
        p.body.goto(p.way, 3.5 + this.ctx.random() * 0.8);
        if (this.inside === 0) {
          this.tell('F Block is empty. I counted twice.', VOICE, 6);
          fxPlay('fx-bomb-click', { gain: 1.2 });
        }
      }
      if (p.inside) continue;
      if (!p.body.walking) p.body.face(this.at.middle);
      p.body.update(dt);
    }
  }
  private out(dt: number) {
    this.run(dt);
    this.blink(dt);
    this.safe!.update(dt, this.t, false);
    if (this.own) {
      const { block } = this.at,
        [x0, x1, z0] = block.plan.room,
        mx = (x0 + x1) / 2,
        k = this.s / DOOR_SHOT;
      this.look(
        outOf(block, mx - 5.5, 1.5, z0 - 15.5 - 3 * k),
        outOf(block, mx + 0.6, 4.6 - 1.2 * k, z0),
        58,
      );
      if (this.s < DOOR_SHOT) return;
      this.film(false);
      this.say('Run!', 'plain', 1.4);
    }
    const there = this.away(this.at.line) < 4;
    if (this.inside > 0 || this.crowd.some((p) => p.body.walking) || !there)
      return;
    this.go('button');
    this.loops.siren?.stop(1.6);
    delete this.loops.siren;
    this.tell('You carried the boxes. You press it.', FRIEND, 6);
  }

  // ---- the button

  private wait4(dt: number) {
    this.run(dt);
    this.blink(dt);
    this.safe!.update(dt, this.t, true);
    if (this.away(this.at.line) > REACH || !this.ctx.input.consume('interact'))
      return;
    for (let i = 0; i < NEED; i += 1) useConductStore.getState().takeBomb();
    this.go('count');
    this.film(true);
    this.lines = [];
    this.hero.show(true);
    this.hero.stand(this.at.line, this.at.toBlock);
    this.hero.do('press');
    this.count = COUNT + 1;
  }
  private counting(dt: number) {
    const before = this.s - dt;
    this.run(dt);
    this.hero.update(dt);
    this.safe!.update(dt, this.t, false);
    if (before < SLAM && this.s >= SLAM) {
      this.safe!.press(true);
      fxPlay('fx-bomb-press', { gain: 1.2 });
      shake(0.015, 0.2);
    }
    if (before < 1.15 && this.s >= 1.15) this.safe!.press(false);
    // Ten seconds; each has its number and the boxes beep faster and faster.
    const left = COUNT - (this.s - 1.4);
    if (left <= COUNT) {
      const now = Math.ceil(left);
      if (now < this.count && now >= 0) {
        this.count = now;
        if (now > 0) {
          this.say(
            `${now} · ${URDU[now - 1]!}`,
            now <= 3 ? 'bad' : 'plain',
            0.95,
          );
          fxPlay('fx-bomb-beep', { gain: 1.5, rate: 0.7 });
        }
      }
      this.beepAt -= dt;
      const pause = Math.max(0.07, 0.075 * left + 0.05);
      if (this.beepAt < 0) {
        this.beepAt = pause;
        if (left < 9.5) fxPlay('fx-bomb-beep', { gain: 0.55, rate: 1.15 });
      }
      for (const b of this.placed)
        b?.light(this.beepAt > pause * 0.5 ? 1 : 0.1, 1);
    }
    this.countView(left);
    if (left > 0) return;
    this.go('show');
    this.bang = 0;
    this.cues = cuesOf(this.at.block, this.show.film!.hits, this.at.cars);
    this.cue = 0;
    this.loops.alarm = fxLoop('fx-bomb-alarm', {
      at: this.at.cars,
      ref: 9,
      gain: 0,
    });
    this.loops.rumble = fxLoop('fx-bomb-rumble', { gain: 0 });
  }
  /** Hand, box, empty door, people: the last ten seconds. */
  private countView(left: number) {
    const { line, toBlock, block, corners } = this.at,
      { button } = this.safe!;
    if (left > 8.6) {
      const e = lineView(line, toBlock, -2.2, 1.5, 0.95);
      return this.look(e, [button.x, button.y + 0.3, button.z], 44);
    }
    if (left > 6.2) {
      // A box from near, the block above it.
      const box = this.placed[1] ?? this.placed[2]!,
        c = corners[this.placed.indexOf(box)]!,
        [bx, by, bz] = box.at,
        k = (8.6 - left) / 2.4;
      const fx = -Math.sin(c.yaw),
        fz = -Math.cos(c.yaw);
      // From outside, the wall behind it.
      const e = (this.near4 ??= this.clear(box.at, c.yaw, 1.7, 155));
      return this.look(
        [bx + e[0] * (1 - 0.2 * k), by + 0.28, bz + e[1] * (1 - 0.2 * k)],
        [bx + fx * 0.6, by + 0.75, bz + fz * 0.6],
        50,
      );
    }
    if (left > 4.2) {
      const [x0, x1, z0] = block.plan.room,
        k = (6.2 - left) / 2;
      return this.look(
        outOf(block, (x0 + x1) / 2 + 3, 1.9, z0 - 17 + 2 * k),
        outOf(block, (x0 + x1) / 2, 6.2, z0),
        56,
      );
    }
    if (left > 2.6) {
      // Faces of the people.
      const e = lineView(line, toBlock, -9.5, 1.5, -2.4),
        a = lineView(line, toBlock, -1, 1.35, -0.4);
      return this.look(e, a, 46);
    }
    viewAt(this.shots, -1 + (2.6 - left) * 0.3, LONG, this.view1);
    this.aim(this.view1);
  }

  // ---- the fall

  private crowdDo(
    act:
      | 'photo.squat'
      | 'crowd.ohNo'
      | 'crowd.cheer'
      | 'crowd.applaud'
      | undefined,
    share = 1,
  ) {
    this.crowd.forEach((p, i) => {
      if ((i * 0.618) % 1 < share) p.body.doing = act;
    });
  }
  /** What the body feels at certain moments. */
  private feel(from: number, to: number) {
    const at = (t: number) => from < t && to >= t;
    CORNERS.forEach((t, i) => {
      if (!at(t + 0.001)) return;
      shake(0.09 + i * 0.015, 0.55, 22);
      lookTo({ white: i === 2 ? 0.3 : 0.16 }, 0);
      lookTo({ white: 0 }, 0.28);
      if (i === 0) {
        this.crowdDo('crowd.ohNo', 0.6);
        for (const b of this.placed) b?.group.position.setY(-5);
      }
    });
    if (at(BIG)) {
      lookTo({ white: 0.55 }, 0);
      lookTo({ white: 0 }, 0.5);
      shake(0.42, 5.2, 17);
      this.crowdDo('photo.squat');
      this.hero.do('duck');
    }
    if (at(BIG + 0.35)) audioEngine.setCalm(0.55);
    if (at(BIG + 5.2)) audioEngine.setCalm(1);
    if (at(BIG + 5.6)) this.crowdDo('crowd.ohNo', 0.5);
    if (at(LATE - 2.2)) this.crowdDo(undefined);
    if (at(LATE + 1.42)) {
      shake(0.2, 1.3, 15);
      this.crowdDo('photo.squat', 0.7);
    }
    if (at(LATE + 3.5)) {
      this.crowdDo('crowd.cheer', 0.65);
      this.hero.do('cheer');
      playSound('crowd-roar', { strength: 0.8 });
    }
    if (at(LATE + 4.4))
      this.crowd.forEach((p) => (p.body.doing ??= 'crowd.applaud'));
  }
  private hear(rate = 1, gain = 1) {
    const list = this.cues,
      [ex, , ez] = this.view1.eye;
    while (this.cue < list.length && list[this.cue]!.t <= this.bang) {
      const c = list[this.cue]!;
      this.cue += 1;
      // Sound needs its time, but nobody waits longer than a moment.
      const delay = c.at
        ? Math.min(0.22, Math.hypot(c.at[0] - ex, c.at[2] - ez) / 340)
        : 0;
      fxPlay(c.name, {
        ...(c.at ? { at: c.at, range: [16, 420] } : {}),
        gain: (c.gain ?? 1) * gain,
        rate: (c.rate ?? 1) * rate,
        delay,
        cutoff: this.dull(c.t),
        vital: c.name.endsWith('boom'),
      });
    }
  }
  /** After the big bang everything sounds as if under water, and comes back slowly (Hz). */
  private dull(t: number): number {
    if (this.step !== 'show' || t < BIG + 0.2) return 20000;
    return 500 * 40 ** Math.min(1, Math.max(0, (t - BIG - 3.6) / 4));
  }
  private noise(rate = 1, gain = 1) {
    const s = this.bang - BIG;
    const roll =
      Math.min(1, Math.max(0, (s - 0.2) / 0.7)) *
      Math.exp(-Math.max(0, s - 3.4) * 0.55);
    const cutoff = this.dull(this.bang);
    this.loops.rumble?.set({ gain: 1.5 * roll * gain, rate, cutoff });
    this.loops.alarm?.set({
      at: this.at.cars,
      ref: 9,
      gain: this.bang > 1.2 ? 0.75 * gain : 0,
      rate,
      cutoff,
    });
  }
  private falling(dt: number) {
    const before = this.bang;
    this.bang = live.hold ?? this.bang + dt;
    const t = this.bang;
    this.feel(before, t);
    this.hear();
    this.noise();
    this.run(dt);
    this.hero.update(dt);
    this.safe!.update(dt, this.t, false);
    this.flock!.set(t - 0.1);
    viewAt(this.shots, t, LONG, this.view1);
    this.aim(this.view1);
    this.show.set(t, this.ctx.camera, this.sky(), coverAt(t, this.fromWalls()));
    if (live.hold !== undefined) return;
    if (t > LATE - 1 && before <= LATE - 1) this.tell('… khatam?', FRIEND, 2.4);
    if (t > LATE + 2.2 && before <= LATE + 2.2)
      this.tell('Ab khatam.', FRIEND, 2.6);
    if (t < LONG + 0.8) {
      if (t > LONG && before <= LONG) lookTo({ black: 1 }, 0.6);
      return;
    }
    this.earn();
    this.go('again');
    this.bang = REPLAY.from;
    this.cue = this.cues.findIndex((c) => c.t >= REPLAY.from);
    this.crowdDo(undefined);
    this.hero.show(false);
    lookTo({ black: 0 }, 0.5);
    this.tell('Once more, from above. E goes on.', undefined, 4);
  }
  /** How far the camera stands from the walls (m). */
  private fromWalls(): number {
    const { eye } = this.view1,
      { block } = this.at,
      [x0, x1, z0, z1] = block.plan.room,
      [x, , z] = into(block, eye);
    return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  }
  /** The block is down: this counts, also when somebody leaves now. */
  private earn() {
    if (this.paid) return;
    this.paid = true;
    reward({
      mission: 'bombfblock',
      points: 50,
      text: 'F Block is gone: 50 points',
    });
  }
  private replay(dt: number) {
    const slow = paceAt(this.bang);
    this.bang = live.hold ?? this.bang + dt * slow;
    const t = this.bang,
      s = (t - REPLAY.from) / (REPLAY.to - REPLAY.from);
    this.hear(0.45 + 0.5 * slow, 0.75);
    this.noise(0.5 + 0.45 * slow, 0.6);
    this.run(dt);
    this.flock!.set(20);
    kiteView(this.at.block, Math.min(1, s), this.view1);
    this.aim(this.view1);
    this.show.set(t, this.ctx.camera, this.sky(), 0);
    if (live.hold !== undefined) return;
    if (t < REPLAY.to && !(this.s > 0.6 && this.ctx.input.consume('interact')))
      return;
    // Everything lies still when one walks in: no second fall of the last pillar.
    this.bang = LONG;
    lookTo({ black: 1 }, 0.4);
    this.go('ruins');
  }

  // ---- in the ruins

  private walkable = false;
  private ruins(dt: number) {
    if (!this.walkable) {
      if (this.s < 0.5) return;
      this.walkable = true;
      this.open();
      return;
    }
    this.bang += dt;
    this.run(dt);
    this.noise(1, 0.5);
    this.show.set(
      this.bang,
      this.ctx.camera,
      this.sky(),
      0.16 * Math.exp(-this.s / 40),
    );
    const cup = this.cup!;
    cup.update(this.t);
    if (this.s > 3 && this.s - dt <= 3)
      this.tell('Something is still standing in there. It steams.', FRIEND, 7);
    if (this.away(cup.at) < REACH && this.ctx.input.consume('interact')) {
      playSound('piece-lift', { strength: 0.8 });
      this.finish({
        summary: 'F Block is gone. One cup of chai survived, still hot.',
        score: { points: 50, caught: this.caught },
        details: [
          'Four boxes, four corners, one button.',
          this.caught
            ? `${GUARD} saw you ${this.caught === 1 ? 'once' : `${this.caught} times`}.`
            : `${GUARD} never saw you.`,
          'Nobody was inside. F Block stands again when you look the next time.',
        ],
      });
    }
  }
  /** The walls no longer stop anybody; the heap carries the player. */
  private open() {
    const { ctx } = this,
      { block } = this.at,
      [x0, x1, z0, z1] = block.plan.room,
      heap = this.show.heap!;
    const base = block.plan.levels[0]!;
    const shut: { setEnabled(on: boolean): void }[] = [];
    ctx.world.forEachCollider((c) => {
      if (!c.isEnabled() || c.handle === ctx.player.collider.handle) return;
      // Round pillars and walls are nets: they stand where their corners are.
      const corners = c.vertices() as Float32Array | null | undefined;
      if (corners?.length) {
        let top = -Infinity;
        for (let i = 0; i < corners.length; i += 3) {
          const [u, , v] = into(block, [
            corners[i]!,
            corners[i + 1]!,
            corners[i + 2]!,
          ]);
          if (u < x0 - 2.5 || u > x1 + 3.5 || v < z0 - 3.5 || v > z1 + 2.5)
            return;
          top = Math.max(top, corners[i + 1]!);
        }
        if (top < base + 0.35) return;
        c.setEnabled(false);
        shut.push(c);
        return;
      }
      const { x, y, z } = c.translation();
      const [u, , v] = into(block, [x, y, z]);
      const half = c.halfExtents() as {
        x: number;
        y: number;
        z: number;
      } | null;
      if (!half) return;
      const near =
        u >= x0 - 2.5 && u <= x1 + 3.5 && v >= z0 - 3.5 && v <= z1 + 2.5;
      // Floors, steps and the ground stay.
      const wall = near && y + half.y >= base + 0.35;
      // Rails in front of the block lie under the ruins now.
      const rail =
        Math.min(half.x, half.z) <= 0.2 &&
        half.y < 1 &&
        y + half.y > 0.35 &&
        heightAt(heap, u, v) > 0.1;
      if (!wall && !rail) return;
      c.setEnabled(false);
      shut.push(c);
    });
    this.undo.push(() => {
      shut.forEach((c) => c.setEnabled(true));
      // The walls are back: nobody may stand in the middle of a room or a wall.
      this.place(this.at.back, this.at.middle);
    });
    const { points, index } = netOf(heap, (x, y, z) => outOf(block, x, y, z));
    const net = ctx.world.createCollider(
      ctx.R.ColliderDesc.trimesh(points, index).setFriction(0.9),
    );
    this.undo.push(() => ctx.world.removeCollider(net, false));
    // Not far from the front, on a place where one can stand well.
    let best = Infinity,
      cx = (x0 + x1) / 2,
      cz = z0 + 9;
    for (let x = x0 + 14; x < x1 - 14; x += 1)
      for (let z = z0 + 5; z < z0 + 15; z += 1) {
        const y = heightAt(heap, x, z),
          tilt =
            Math.abs(heightAt(heap, x + 1, z) - heightAt(heap, x - 1, z)) +
            Math.abs(heightAt(heap, x, z + 1) - heightAt(heap, x, z - 1));
        const bad = tilt * 3 + Math.abs(x - (x0 + x1) / 2) * 0.05 - y * 0.15;
        if (bad < best) {
          best = bad;
          cx = x;
          cz = z;
        }
      }
    this.cup = new Cup(this.root, outOf(block, cx, heightAt(heap, cx, cz), cz));
    this.film(false);
    this.place(this.at.back, this.cup.at);
    lookTo({ black: 0 }, 0.9);
  }

  // ---- every frame

  protected play(dt: number) {
    this.s += dt;
    if (this.lines.some((l) => l.until <= this.t))
      this.lines = this.lines.filter((l) => l.until > this.t);
    switch (this.step) {
      case 'find':
        this.find(dt);
        break;
      case 'plant':
        this.plant(dt);
        break;
      case 'dark':
        this.dark(dt);
        break;
      case 'out':
        this.out(dt);
        break;
      case 'button':
        this.wait4(dt);
        break;
      case 'count':
        this.counting(dt);
        break;
      case 'show':
        this.falling(dt);
        break;
      case 'again':
        this.replay(dt);
        break;
      case 'ruins':
        this.ruins(dt);
    }
    this.free();
    const e = live.eye;
    if (e) this.look(e.slice(0, 3), e.slice(3, 6), e[6] ?? 60);
  }
  /** Who holds the camera and the legs: the player or the film. */
  private free() {
    this.ownsCamera = this.own || live.eye !== undefined;
    this.freeMovement =
      !this.own &&
      this.chasing === 0 &&
      this.step !== 'dark' &&
      (this.step !== 'ruins' || this.walkable);
  }
  /** For films and tests: straight to a step, with everything it needs. */
  jump(to: 'plant' | 'dark') {
    this.have = NEED;
    this.hidden.splice(0).forEach((h) => h.box.dispose());
    if (this.step === 'find') this.go('plant');
    if (to === 'plant') return;
    this.at.corners.forEach((c, i) => {
      const box = (this.placed[i] ??= new ToyBox(this.root, this.kit));
      const fx = -Math.sin(c.yaw),
        fz = -Math.cos(c.yaw);
      box.put([c.at[0] + fx * 0.6, c.at[1], c.at[2] + fz * 0.6], c.yaw);
    });
    this.go('dark');
    lookTo({ black: 1 }, 0);
  }

  get pace() {
    return { walk: 3, sprint: 7 };
  }

  // ---- on the screen

  private goal(): string {
    switch (this.step) {
      case 'find': {
        const h = this.hidden[0];
        return h
          ? `Find ${NEED - this.have} more: one box is ${h.where}`
          : 'Find the boxes';
      }
      case 'plant': {
        if (this.chasing) return 'Caught!';
        const n = this.next();
        return n < 0
          ? 'Done'
          : `Put a box at ${this.at.corners[n]!.name}. Hold E there`;
      }
      case 'dark':
        return this.show.ready || this.s < 5
          ? 'Next day, 4:25 in the afternoon'
          : `Next day. The boxes are getting ready … ${Math.round(this.show.share * 100)} %`;
      case 'out':
        return this.inside > 0
          ? `Run to the safe line. Still inside F Block: ${this.inside}`
          : 'F Block is empty. Go behind the safe line';
      case 'button':
        return this.away(this.at.line) > REACH
          ? 'Go to the red button'
          : 'Press the red button: E';
      case 'count':
      case 'show':
        return '';
      case 'again':
        return 'E: go on';
      case 'ruins':
        return 'Walk into the ruins and find what survived';
    }
  }
  private target(): Vec3 | undefined {
    if (this.own) return undefined;
    if (this.step === 'find') return this.hidden[0]?.at;
    if (this.step === 'plant') {
      const n = this.next();
      return n < 0 ? undefined : this.at.corners[n]!.at;
    }
    if (this.step === 'out' || this.step === 'button') return this.at.line;
    return this.step === 'ruins' ? this.cup?.at : undefined;
  }
  protected score() {
    const n = this.placed.filter(Boolean).length;
    if (this.step === 'find') return `${this.have} / ${NEED}`;
    if (this.step === 'plant') return `${n} / ${NEED}`;
    if (this.step === 'out' || this.step === 'button')
      return String(this.inside);
    return this.step === 'ruins' ? '50' : '';
  }
  protected status() {
    if (this.step === 'find') return 'boxes in your bag';
    if (this.step === 'plant') return 'corners ready';
    if (this.step === 'out' || this.step === 'button')
      return this.inside ? 'people still inside' : 'nobody inside';
    return this.step === 'ruins' ? 'points' : '';
  }
  protected help() {
    if (this.step === 'find') return 'E picks a box up · Shift runs';
    if (this.step === 'plant') return 'Hold E: put the box down · Shift runs';
    if (this.step === 'ruins') return 'E takes it';
    return 'Shift runs';
  }
  protected extra(): Omit<WorldHud, 'brief' | 'flash'> {
    const to = this.target(),
      sure = this.guard?.sure ?? 0;
    return {
      ...(to
        ? {
            arrow: {
              angle: this.toward(to),
              text: `${Math.round(this.away(to))} m`,
            },
          }
        : {}),
      ...(this.step === 'plant'
        ? {
            meters: [
              {
                label: 'The guard',
                value: sure,
                tone: sure > 0.6 ? 'bad' : sure > 0.05 ? 'warn' : 'good',
                note: sure > 0.05 ? 'sees something' : 'sees nothing',
              },
            ],
          }
        : {}),
      captions: this.lines.map(({ key, who, text }) => ({
        key,
        text,
        ...(who ? { who } : {}),
      })),
      state: `${this.step} ${this.have} ${this.placed.filter(Boolean).length} ${this.bang.toFixed(1)}`,
    };
  }
  override hud(): MiniGameHud {
    return { ...super.hud(), goal: this.goal() || undefined };
  }
}

export const bombfblock: MiniGameDef = {
  id: 'bombfblock',
  title: 'Bomb F Block',
  modes: [{ id: 'boom', label: 'The big boom' }],
  start: (ctx) => new BombGame(ctx),
};
