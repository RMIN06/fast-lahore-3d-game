import * as THREE from 'three';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { Pointing } from '../free/pointing';
import type { Shot } from '../free/pointing';
import { Puffs } from '../board/puffs';
import { softEdge } from '../board/soft';
import { HIPS, WATCH } from '../chairush/moods';
import { drawKey, hideBody, Tag } from '../free/tag';
import { Athlete } from '../sports/athlete';
import type { Motion } from '../sports/athlete';
import { CHEER, DISMAY, EASY } from '../sports/motion';
import { Players } from '../sports/players';
import type {
  BoardHud,
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { Watchers } from '../sports/watchers';
import { Corner } from './corner';
import { AT, CloseBike } from './model';
import { Bike, grade, JOBS, mystery, PRAISE } from './rules';
import type { Job, Kick, Part } from './rules';

// A friend's motorbike will not start. Look, listen, test: the first press on
// a part goes near and looks, the second one touches it. What the bike does is
// decided in rules.ts, what it looks like in model.ts.

type Phase = 'story' | 'work' | 'runs' | 'end' | 'done';
export type RepairMode = 'friends' | 'mystery';
type P3 = readonly [number, number, number];
type View =
  'whole' | 'dash' | 'tap' | 'tank' | 'plug' | 'filter' | 'chain' | 'kick';

/** In the frame of the bike: x forward, z to its right; one looks from its left. */
const VIEWS: Record<View, { at: P3; look: P3; fov: number; wide: number }> = {
  whole: {
    at: [0.02, 1.18, -2.75],
    look: [-0.06, 0.745, 0],
    fov: 43.4,
    wide: 0.6,
  },
  dash: {
    at: [-0.16, 1.4, -0.2],
    look: [0.33, 0.94, 0.06],
    fov: 40,
    wide: 0.45,
  },
  tap: {
    at: [0.02, 0.76, -0.62],
    look: [0.06, 0.635, -0.05],
    fov: 34,
    wide: 0.4,
  },
  tank: { at: [-0.22, 1.3, -0.42], look: [0.1, 0.87, 0], fov: 38, wide: 0.45 },
  plug: {
    at: [0.36, 0.64, -0.68],
    look: [0.25, 0.5, -0.08],
    fov: 34,
    wide: 0.4,
  },
  filter: {
    at: [-0.26, 0.78, -0.82],
    look: [-0.19, 0.57, -0.08],
    fov: 36,
    wide: 0.42,
  },
  chain: {
    at: [-0.28, 0.46, -1.05],
    look: [-0.36, 0.26, -0.08],
    fov: 42,
    wide: 0.5,
  },
  kick: {
    at: [-1.25, 0.95, 1.25],
    look: [-0.12, 0.47, 0.05],
    fov: 42,
    wide: 0.5,
  },
};

interface Spot {
  part: Part;
  key: string;
  view: View;
  /** Middle and size of what the mouse takes. */
  at: P3;
  r: number;
  /** Where its sign stands, seen from near and from far. */
  sign: P3;
  far?: P3;
  word: (b: Bike) => string;
  name: string;
}
const SPOTS: readonly Spot[] = [
  {
    part: 'kick',
    key: 'K',
    view: 'kick',
    at: [-0.04, 0.22, -0.1],
    r: 0.05,
    sign: [-0.02, 0.3, 0.32],
    far: [-0.12, 0.03, -0.2],
    name: 'kick it',
    word: (b) => (b.running ? 'stop it' : 'kick it'),
  },
  {
    part: 'key',
    key: 'I',
    view: 'dash',
    at: AT.key,
    r: 0.05,
    sign: [0.3, 0.9, 0.12],
    far: [0.46, 1.07, -0.1],
    name: 'key',
    word: (b) => (b.key ? 'key off' : 'turn the key'),
  },
  {
    part: 'throttle',
    key: 'V',
    view: 'dash',
    at: AT.throttle,
    r: 0.07,
    sign: [0.14, 0.99, 0.3],
    name: 'throttle',
    word: (b) => (b.throttle ? 'let go' : 'hold open'),
  },
  {
    part: 'lid',
    key: 'L',
    view: 'tank',
    at: AT.lid,
    r: 0.05,
    sign: [0.08, 0.96, 0.1],
    far: [0.2, 0.98, -0.1],
    name: 'tank',
    word: (b) => (b.lidOn ? 'open' : 'shut'),
  },
  {
    part: 'bottle',
    key: 'O',
    view: 'tank',
    at: AT.bottle,
    r: 0.1,
    sign: [-0.02, 0.83, -0.14],
    far: [-0.2, 0.3, -0.62],
    name: 'petrol',
    word: () => 'pour petrol',
  },
  {
    part: 'tap',
    key: 'T',
    view: 'tap',
    at: AT.tap,
    r: 0.045,
    sign: [0.21, 0.575, -0.14],
    far: [0.08, 0.7, -0.2],
    name: 'fuel tap',
    word: (b) => (b.tapOpen ? 'shut' : 'open'),
  },
  {
    part: 'cap',
    key: 'C',
    view: 'plug',
    at: [AT.plug[0], AT.plug[1], AT.plug[2] - 0.03],
    r: 0.04,
    sign: [0.36, 0.435, -0.14],
    far: [0.39, 0.52, -0.2],
    name: 'plug cap',
    word: (b) => (b.capOn ? 'pull off' : 'press on'),
  },
  {
    part: 'plug',
    key: 'P',
    view: 'plug',
    at: [AT.plug[0] - 0.05, AT.plug[1] + 0.05, -0.2],
    r: 0.05,
    sign: [0.2, 0.405, -0.16],
    name: 'spark plug',
    word: (b) => (b.plugIn ? 'screw out' : 'screw in'),
  },
  {
    part: 'brush',
    key: 'B',
    view: 'plug',
    at: AT.brush,
    r: 0.09,
    sign: [0.155, 0.605, -0.16],
    far: [0.24, 0.12, -0.6],
    name: 'brush',
    word: () => 'clean it',
  },
  {
    part: 'panel',
    key: 'F',
    view: 'filter',
    at: [-0.2, 0.62, -0.1],
    r: 0.1,
    sign: [-0.33, 0.71, -0.14],
    far: [-0.22, 0.6, -0.16],
    name: 'cover',
    word: (b) => (b.panelOn ? 'cover off' : 'cover on'),
  },
  {
    part: 'filter',
    key: 'D',
    view: 'filter',
    at: AT.filter,
    r: 0.07,
    sign: [-0.05, 0.47, -0.14],
    name: 'air filter',
    word: () => 'knock it out',
  },
  {
    part: 'chain',
    key: 'N',
    view: 'chain',
    at: [-0.42, 0.28, -0.08],
    r: 0.13,
    sign: [-0.3, 0.44, -0.14],
    far: [-0.5, 0.4, -0.2],
    name: 'chain',
    word: (b) => (b.chainOn ? 'fine' : 'put it on'),
  },
  {
    part: 'gear',
    key: 'G',
    view: 'chain',
    at: AT.gear,
    r: 0.07,
    sign: [0.02, 0.16, -0.2],
    far: [0.12, 0.17, -0.26],
    name: 'first gear',
    word: () => 'first gear',
  },
];
const spotOf = (part: Part) => SPOTS.find((s) => s.part === part)!;

/** Still nothing: a slow shake of the head. */
const NO: Motion = {
  seconds: 1.5,
  contact: 0,
  fade: [0.2, 0.3],
  tracks: {
    head: [
      [0, 0.12, 0, 0],
      [0.25, 0.12, 0.34, 0],
      [0.6, 0.12, -0.34, 0],
      [0.95, 0.12, 0.28, 0],
      [1.3, 0.12, 0, 0],
    ],
  },
};
/** Two more who had nothing better to do: x, z in the frame of the bike. */
const OTHERS = [
  [1.45, 1.4],
  [2.12, 1.25],
] as const;

export class RepairSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  phase: Phase = 'story';
  job: Job;
  bike: Bike;
  round = 0;
  /** Things touched and kicks. */
  work = 0;
  hints = 0;
  private readonly grades: string[] = [];
  private readonly root = new THREE.Group();
  /** The bike's own frame, without its shaking. */
  private readonly frame = new THREE.Group();
  private readonly model = new CloseBike();
  private readonly pointing: Pointing;
  private readonly players = new Players();
  private friend: Athlete | undefined;
  private readonly friends = new Map<string, Athlete>();
  private readonly tags = new Map<Part, Tag>();
  private readonly smokes = {
    blue: new Puffs(56, '#8d9097'),
    black: new Puffs(24, '#191817'),
  };
  private readonly corner: Corner;
  private readonly others: Watchers;
  /** What everybody looks at, and seconds until your friend moves. */
  private readonly focus = new THREE.Vector3();
  private bored = 7;
  private moods = 0;
  private readonly shadow: THREE.Mesh;
  private readonly edge = softEdge();
  private readonly undoBody: () => void;
  private readonly back = new THREE.Matrix4();
  private view: View = 'whole';
  private near: Part | undefined;
  private hover: Part | undefined;
  private notes: string[] = [];
  private message = '';
  private t = 0;
  private time = 0;
  /** A kick on its way: what it brings is told after the lever is down. */
  private pending: { kick: Kick; t: number; from: View } | undefined;
  private idle = 0;
  private smokeIn = 0;
  private readonly shot: Shot = {
    at: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: 38,
  };
  private readonly v = new THREE.Vector3();
  private readonly ball = new THREE.Sphere();

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly mode: RepairMode,
  ) {
    const spot = ctx.spot ?? {
      position: [
        ctx.venue.center[0],
        ctx.venue.y,
        ctx.venue.center[1],
      ] as const,
      yaw: 0,
    };
    this.root.name = 'bike-repair';
    this.root.position.set(...spot.position);
    this.root.rotation.y = spot.yaw + Math.PI;
    this.corner = new Corner(this.model.shop);
    this.root.add(
      this.frame,
      this.model.root,
      this.corner.root,
      this.smokes.blue.points,
      this.smokes.black.points,
    );
    const flat = this.model.shop.own(new THREE.PlaneGeometry(1.9, 0.62));
    this.shadow = new THREE.Mesh(
      flat.rotateX(-Math.PI / 2),
      this.model.shop.material(
        'under',
        () =>
          new THREE.MeshBasicMaterial({
            color: 0,
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
            alphaMap: this.edge,
          }),
      ),
    );
    this.shadow.position.y = 0.004;
    this.root.add(this.shadow);
    this.root.updateMatrixWorld(true);
    this.back.copy(this.root.matrixWorld).invert();
    ctx.scene.add(this.root);
    this.undoBody = hideBody(ctx.scene);
    this.others = new Watchers(
      ctx.scene,
      OTHERS.map(([x, z]) => {
        const p = this.world(x, 0, z);
        return {
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: this.root.rotation.y + Math.atan2(x, z),
          group: 0,
        };
      }),
      'repair',
      { shadows: 2, body: 'male' },
    );
    for (const s of SPOTS) {
      const tag = new Tag(212, 52, 0.2);
      this.tags.set(s.part, tag);
      this.root.add(tag.sprite);
    }
    this.pointing = new Pointing(ctx, {
      move: (ray) => (this.hover = this.under(ray)),
      press: (ray) => {
        const p = this.under(ray);
        if (p) this.press(p);
      },
      key: (code, again) => this.key(code, again),
      wheel: (sign) => sign > 0 && this.away(),
      turn: () => {},
    });
    this.job = this.next();
    this.bike = new Bike(this.job.faults);
    this.begin(this.job);
    this.film(0);
  }

  private next(): Job {
    return this.mode === 'mystery'
      ? mystery(this.ctx.luck?.(`bike ${this.round}`) ?? this.ctx.random)
      : JOBS[this.round % JOBS.length]!;
  }
  private begin(job: Job) {
    this.job = job;
    this.bike = new Bike(job.faults);
    this.work = this.hints = 0;
    this.notes = [];
    this.message = '';
    this.near = undefined;
    this.view = 'whole';
    this.phase = 'story';
    this.model.setPaint(job.paint);
    if (this.friend) this.friend.root.visible = false;
    let a = this.friends.get(job.friend);
    if (!a) {
      a = new Athlete(
        this.players.figure({
          id: `fix-${job.friend}`,
          body: 'male',
          shirt: job.shirt,
        }),
        EASY,
      );
      this.friends.set(job.friend, a);
      this.ctx.scene.add(a.root);
    }
    this.friend = a;
    a.root.visible = true;
    // Behind the bike, beside the headlamp, looking at it and at you.
    const p = this.world(0.62, 0, 0.82);
    a.place(p.x, p.y, p.z, this.root.rotation.y + 0.45);
    a.stand(EASY);
  }

  private world(x: number, y: number, z: number, out = new THREE.Vector3()) {
    return out.set(x, y, z).applyMatrix4(this.root.matrixWorld);
  }

  // ----------------------------------------------------------------- touching

  private shown(s: Spot): boolean {
    if (this.phase !== 'work') return false;
    const { bike } = this;
    if (this.view === 'whole')
      return Boolean(s.far) && (s.part !== 'gear' || bike.running);
    if (this.view !== s.view) return s.part === 'kick' && this.view === 'plug';
    if (s.part === 'filter') return !bike.panelOn;
    if (s.part === 'bottle') return !bike.lidOn;
    if (s.part === 'brush') return !bike.plugIn;
    if (s.part === 'gear') return bike.running;
    return true;
  }
  private under(world: THREE.Ray): Part | undefined {
    const ray = world.applyMatrix4(this.back);
    let best: Part | undefined,
      least = Infinity;
    for (const s of SPOTS) {
      if (!this.shown(s)) continue;
      const tag = this.tags.get(s.part)!.sprite;
      // The sign counts as well as the thing.
      for (const [c, r] of [
        [this.v.set(...s.at), s.r],
        [tag.position, tag.scale.x * 0.36],
      ] as const) {
        this.ball.set(c, r);
        if (!ray.intersectsSphere(this.ball)) continue;
        const d = ray.distanceSqToPoint(this.ball.center) / (r * r);
        if (d < least) {
          least = d;
          best = s.part;
        }
      }
    }
    return best;
  }

  /** First near and look, then touch. */
  press(part: Part) {
    if (this.phase !== 'work' || this.pending) return;
    if (part === 'kick') {
      this.kick();
      return;
    }
    if (part === 'gear') {
      this.gear();
      return;
    }
    const s = spotOf(part);
    if (this.view !== s.view || this.near === undefined) {
      this.view = s.view;
      this.near = part;
      this.tell(this.bike.look(part));
      playSound('ui-toggle', { strength: 0.4 });
      return;
    }
    this.near = part;
    this.touch(part);
  }
  private touch(part: Part) {
    const { bike } = this;
    const had = bike.flows;
    const done = bike.use(part);
    if (!done.ok) {
      this.tell(done.text);
      playSound('ui-error', { strength: 0.35 });
      return;
    }
    this.work += 1;
    this.tell(done.text);
    const sounds: Partial<Record<Part, SoundId>> = {
      key: 'moto-lever',
      tap: 'moto-lever',
      lid: 'moto-lever',
      bottle: 'moto-fuel',
      cap: 'moto-lever',
      plug: 'moto-spanner',
      brush: 'moto-spanner',
      panel: 'moto-clunk',
      filter: 'moto-clunk',
      chain: 'moto-chain',
      throttle: 'moto-lever',
    };
    this.sound(sounds[part] ?? 'moto-lever', spotOf(part).at, 0.8);
    if (!had && bike.flows) this.sound('moto-fuel', AT.tap, 0.7);
  }
  private kick() {
    const { bike } = this;
    const was = bike.running;
    const from = this.view;
    const kick = bike.kick();
    this.work += 1;
    if (was) {
      this.tell(kick.text);
      this.sound('moto-lever', AT.key, 0.7);
      return;
    }
    if (bike.plugIn) {
      this.view = 'kick';
      this.near = undefined;
    }
    this.model.kick();
    this.message = '';
    this.pending = { kick, t: 0, from };
    this.sound(`moto-${kick.sound}`, AT.kick, 1);
    if (kick.sound === 'start') this.idle = 2.9;
  }
  private gear() {
    const done = this.bike.gear();
    this.view = 'chain';
    this.near = undefined;
    this.tell(done.text);
    if (this.bike.running) this.work += 1;
    if (!done.ok) {
      this.sound(
        this.bike.running ? 'moto-chain' : 'moto-lever',
        AT.chain,
        0.9,
      );
      return;
    }
    this.sound('moto-lever', AT.gear, 0.8);
    this.phase = 'runs';
    this.t = 0;
  }
  private away() {
    if (this.phase !== 'work' || this.view === 'whole') return;
    this.view = 'whole';
    this.near = undefined;
  }
  help() {
    if (this.phase !== 'work' || this.pending) return;
    this.hints += 1;
    const h = this.bike.hint();
    const s = spotOf(h.part);
    this.message = `${this.job.friend}: “${h.text}” (${s.key})`;
    this.hover = h.part;
    if (this.view !== s.view) this.away();
    playSound('talk-open', { strength: 0.4 });
  }

  private tell(text: string) {
    this.message = text;
    const n = this.notes.length + 1;
    // What one knows already is not written down twice in a row.
    if (this.notes.at(-1)?.endsWith(text)) return;
    this.notes.push(`${n}. ${text}`);
  }
  private sound(id: SoundId, at: P3, strength: number) {
    const p = this.world(...at, this.v);
    playSound(id, { at: [p.x, p.y, p.z], strength });
  }

  private key(code: string, again: boolean): boolean {
    if (this.phase !== 'work') return false;
    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      this.step(code === 'ArrowRight' ? 1 : -1);
      return true;
    }
    if (again) return code.startsWith('Arrow') || code === 'Space';
    if (code === 'ArrowDown' || code === 'Backspace') {
      this.away();
      return true;
    }
    if (code === 'Enter' || code === 'ArrowUp') {
      if (this.hover) this.press(this.hover);
      return true;
    }
    if (code === 'Space') {
      this.press('kick');
      return true;
    }
    if (code === 'KeyH') {
      this.help();
      return true;
    }
    const s = SPOTS.find((x) => `Key${x.key}` === code);
    if (!s) return false;
    this.press(s.part);
    return true;
  }
  /** Next sign to the right or left in the picture. */
  private step(by: number) {
    const row = SPOTS.filter((s) => this.shown(s)).sort(
      (a, b) =>
        this.tags.get(b.part)!.sprite.position.x -
        this.tags.get(a.part)!.sprite.position.x,
    );
    if (!row.length) return;
    if (this.view === 'kick') row.reverse();
    const i = row.findIndex((s) => s.part === this.hover);
    this.hover = row[i < 0 ? 0 : (i + by + row.length) % row.length]!.part;
  }
  act(id: string) {
    if (id === 'hint') this.help();
    else if (id === 'away') this.away();
    else if (id === 'kick') this.press('kick');
    else if (id === 'gear') this.press('gear');
  }

  // ------------------------------------------------------------- every frame

  update(dt: number) {
    const { input } = this.ctx,
      { bike } = this;
    this.time += dt;
    this.t += dt;
    const one = input.consume('choice1'),
      two = input.consume('choice2');
    if (this.phase === 'story') {
      if (one) {
        this.phase = 'work';
        this.message = `${this.job.friend}: “${this.job.story}”`;
      } else if (two) this.phase = 'done';
    } else if (this.phase === 'end') {
      if (one) {
        this.round += 1;
        this.begin(this.next());
      } else if (two) this.phase = 'done';
    } else if (this.phase === 'runs' && this.t > 5.5) this.finish();
    if (this.pending) this.wait(dt, this.pending);
    if (bike.running && this.phase !== 'done') {
      this.idle -= dt;
      if (this.idle <= 0) {
        this.idle = 2.3;
        this.sound('moto-idle', AT.pipeEnd, this.phase === 'runs' ? 1 : 0.8);
      }
    }
    this.smoke(dt);
    this.model.update(
      dt,
      bike,
      this.phase === 'runs' && this.t > 0.4,
      this.pointing.still,
    );
    this.people(dt);
    this.signs();
    this.film(dt);
  }
  private wait(dt: number, p: { kick: Kick; t: number; from: View }) {
    const before = p.t;
    p.t += dt;
    if (before < 0.2 && p.t >= 0.2) {
      if (p.kick.spark === 'blue') {
        this.model.spark();
        this.sound('moto-spark', AT.test, 1);
      }
      if (p.kick.smoke)
        for (let i = 0; i < 9; i += 1)
          this.puff(
            p.kick.smoke === 'black' ? 0.8 : 0.4,
            p.kick.smoke === 'black' ? 'black' : 'blue',
            this.bike.plugIn ? AT.pipeEnd : AT.plug,
          );
    }
    const slow = p.kick.sound === 'kick' ? 0.75 : 1.5;
    if (p.t < slow) return;
    this.pending = undefined;
    this.tell(p.kick.text);
    if (p.kick.sound === 'kick') {
      this.friend?.play(this.bike.kicks % 4 ? NO : DISMAY);
      if (this.bike.kicks % 3 === 0) this.others.gasp();
    }
    if (p.kick.sound === 'start') {
      this.friend?.play(CHEER);
      this.others.applaud();
      this.view = 'whole';
      // The first breath of the engine.
      for (let i = 0; i < 10; i += 1) this.puff(0.9, 'blue', AT.pipeEnd);
    }
  }
  private finish() {
    this.phase = 'end';
    this.view = 'whole';
    const g = grade(this.work, this.job.par, this.hints);
    this.grades.push(g);
    this.bike.running = false;
    playSound(g === 'ustad' ? 'applause' : 'ui-confirm', { strength: 0.6 });
  }

  private puff(strength: number, color: 'blue' | 'black', [x, y, z]: P3) {
    const a = Math.random() - 0.5,
      b = Math.random() - 0.5;
    // Out of the pipe to the back; from the open head to the side.
    const pipe = x < 0;
    this.smokes[color].emit({
      x: x + a * 0.03,
      y,
      z: z + b * 0.03,
      vx: pipe ? -0.75 - 0.5 * Math.random() : a * 0.3,
      vy: 0.1 + 0.12 * Math.random(),
      vz: pipe ? b * 0.3 : -0.35,
      life: 1.3 + 0.7 * Math.random(),
      from: 0.06,
      to: 0.5,
      thick: strength,
    });
  }
  private smoke(dt: number) {
    this.smokeIn -= dt;
    if (this.bike.running && this.smokeIn <= 0) {
      this.smokeIn = this.phase === 'runs' ? 0.07 : 0.13;
      this.puff(0.62, 'blue', AT.pipeEnd);
    }
    this.smokes.blue.update(dt);
    this.smokes.black.update(dt);
    this.corner.update(dt);
  }
  private people(dt: number) {
    const a = this.friend;
    if (!a) return;
    if (this.phase === 'runs' && !a.busy && this.t < 3.2) a.play(CHEER, 0, 1.1);
    // Looks at the bike, and at you while talking.
    const talks = this.phase === 'story' || this.phase === 'end';
    if (talks) this.world(0.1, 1.5, -2, a.look);
    else {
      const at = this.near ? spotOf(this.near).at : VIEWS.whole.look;
      this.world(at[0], at[1], at[2], a.look);
    }
    // They look at what you touch, and the time gets long.
    this.focus.lerp(
      talks ? this.world(0.4, 1.3, 0.4, this.v) : a.look,
      1 - Math.exp(-dt * 5),
    );
    this.others.update(dt, this.focus, this.ctx.camera);
    this.bored -= dt;
    if (this.phase === 'work' && this.bored < 0 && !a.busy && !this.pending) {
      a.play(this.moods % 2 ? HIPS : WATCH);
      this.moods += 1;
      this.bored = 10 + (this.moods % 3) * 4;
    }
    a.push(dt, 0, 0);
    a.update(dt);
  }

  private signs() {
    const { bike } = this;
    const whole = this.view === 'whole';
    for (const s of SPOTS) {
      const tag = this.tags.get(s.part)!;
      const on = (tag.sprite.visible = this.shown(s));
      if (!on) continue;
      const at =
        this.view === 'plug' && s.part === 'kick'
          ? ([0.12, 0.35, -0.18] as const)
          : whole
            ? s.far!
            : s.sign;
      tag.sprite.position.set(...at);
      tag.size(
        whole
          ? 0.27
          : this.view === 'chain'
            ? 0.17
            : this.view === 'kick'
              ? 0.24
              : 0.115,
      );
      const word = whole && s.part !== 'kick' ? s.name : s.word(bike),
        lit = s.part === this.hover;
      tag.draw(`${word}|${lit}`, (c) =>
        drawKey(c, tag.w, tag.h, s.key, word, lit),
      );
    }
    this.pointing.cursor(this.phase === 'work' && this.hover ? 'pointer' : '');
  }

  private film(dt: number) {
    const v = VIEWS[this.view];
    const { still, pointer } = this.pointing;
    this.shot.at.set(...v.at);
    this.shot.look.set(...v.look);
    if (!still && Math.abs(pointer.x) <= 1) {
      // The head moves a little with the mouse, to look past things.
      const d = this.shot.at.distanceTo(this.shot.look) * 0.07;
      this.shot.at.x -= pointer.x * d;
      this.shot.at.y += pointer.y * d * 0.6;
    }
    if (this.phase === 'runs' && !still) {
      // Once slowly round the running bike.
      const a = -Math.PI / 2 - 0.5 + Math.min(1, this.t / 5) * 0.95;
      this.shot.at.set(Math.cos(a) * 2.1, 0.95, Math.sin(a) * 2.1);
      this.shot.look.set(-0.05, 0.5, 0);
    }
    this.shot.at.applyMatrix4(this.root.matrixWorld);
    this.shot.look.applyMatrix4(this.root.matrixWorld);
    this.shot.fov = v.fov;
    this.pointing.film(dt, this.shot, 5, v.wide);
  }

  // ----------------------------------------------------------------- reading

  hud(): MiniGameHud {
    const { job, bike } = this;
    const total = this.mode === 'mystery' ? '' : ` of ${JOBS.length}`;
    let question: MiniGameHud['question'];
    if (this.phase === 'story')
      question = {
        text: `${job.friend}: “${job.story}”`,
        options: ['Let me look at it', 'Leave'],
      };
    else if (this.phase === 'end') {
      const last = this.mode === 'friends' && this.round === JOBS.length - 1;
      question = {
        text: `${job.answer}. ${PRAISE[this.grades.at(-1) as keyof typeof PRAISE]}\n${job.friend}: “${job.thanks}”`,
        options: last
          ? ['Start over with the first friend', 'Wash your hands and go']
          : ['Next friend', 'Wash your hands and go'],
      };
    }
    return {
      score: `${job.friend}’s bike`,
      status:
        this.phase === 'runs'
          ? 'Listen to that!'
          : this.phase === 'work'
            ? this.message
            : this.phase === 'story'
              ? `Friend ${this.round + 1}${total}. A small crowd is watching.`
              : 'It runs.',
      help: 'First press: go near and look. Second press: touch. Letters are on the signs; left and right with Enter work too. Space kicks, ↓ steps back, H asks your friend. Esc leaves.',
      ...(question ? { question } : {}),
      board: this.panel(bike),
    };
  }
  private panel(bike: Bike): BoardHud {
    const work = this.phase === 'work' && !this.pending;
    return {
      players: [
        {
          name: 'Your hands',
          note: `${this.work} ${this.work === 1 ? 'touch' : 'touches'}`,
          color: '#ffc978',
          active: work,
        },
        {
          name: 'The engine',
          note: bike.running ? 'runs' : bike.kicks ? 'silent' : 'not tried yet',
          color: bike.running ? '#3d9950' : '#8c2f28',
          active: bike.running,
        },
      ],
      moves: this.notes,
      wide: true,
      actions: [
        {
          id: 'kick',
          label: bike.running ? 'Stop it' : 'Kick start',
          key: 'K',
          disabled: !work,
        },
        {
          id: 'gear',
          label: 'First gear',
          key: 'G',
          disabled: !work || !bike.running,
        },
        { id: 'hint', label: 'Ask your friend', key: 'H', disabled: !work },
        {
          id: 'away',
          label: 'Step back',
          key: '↓',
          disabled: this.view === 'whole',
        },
      ],
      say: this.message,
      state: [
        this.phase,
        this.round,
        this.view,
        this.work,
        bike.running,
        bike.faults.join('+'),
      ].join('|'),
    };
  }

  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const n = this.grades.length,
      best = this.grades.filter((g) => g === 'ustad').length;
    return {
      summary: n
        ? `${n} ${n === 1 ? 'bike runs' : 'bikes run'} again${best ? `, ${best === n ? 'every one' : best} like an ustad` : ''}`
        : 'The bike still stands there',
      score: { repaired: n, ustad: best },
    };
  }

  dispose() {
    this.pointing.dispose();
    this.undoBody();
    for (const t of this.tags.values()) t.dispose();
    this.smokes.blue.dispose();
    this.smokes.black.dispose();
    this.corner.dispose();
    this.others.dispose();
    this.model.dispose();
    this.edge.dispose();
    for (const a of this.friends.values()) a.root.removeFromParent();
    this.players.dispose();
    this.root.removeFromParent();
  }
}

export const bikerepair: MiniGameDef = {
  id: 'bikerepair',
  title: 'The bike won’t start',
  modes: [
    { id: 'friends', label: 'Seven friends' },
    { id: 'mystery', label: 'Mystery faults' },
  ],
  start: (ctx, mode) =>
    new RepairSession(ctx, mode === 'mystery' ? 'mystery' : 'friends'),
};
