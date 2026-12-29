import * as THREE from 'three';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { lookTo, shake } from '../../fx/screen';
import { useAppStore } from '../../state/app-store';
import { reward } from '../../state/conduct-store';
import { DEFAULT_AVATAR } from '../../systems/save';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import type { Body } from '../../systems/character';
import { Pointing } from '../free/pointing';
import type { Shot } from '../free/pointing';
import { Puffs } from '../board/puffs';
import { softEdge } from '../board/soft';
import { HIPS, WATCH } from '../chairush/moods';
import { drawKey, hideBody, Tag } from '../free/tag';
import { OwnLimbs } from '../hands/limbs';
import { placeOf } from '../places';
import { Athlete } from '../sports/athlete';
import type { Motion } from '../sports/athlete';
import { CHEER, DISMAY, EASY } from '../sports/motion';
import { Players } from '../sports/players';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { Watchers } from '../sports/watchers';
import {
  actOf,
  ease,
  Fixer,
  gripHand,
  otherGrip,
  plugHand,
  VIEWS,
} from './acts';
import type { Cue, P3, View } from './acts';
import { Corner } from './corner';
import { card } from './card';
import { AT, CloseBike } from './model';
import { BITE, Honour, Lap, PUSHING, PushStart, RIDING } from './ride';
import type { Pose2 } from './ride';
import { AGAIN_HINT } from '../../ui/world/again';
import { ownBest } from '../world/best';
import { Bike, grade, JOBS, mystery, PRAISE } from './rules';
import type { Job, Kick, Part } from './rules';
import { Splash } from './splash';
import { DEAD, FACE, HAAN, HORN, kickSays, PUSH, RIDE, SAID } from './words';

// A friend's motorbike will not start. You kneel beside it, look, listen and
// work with your own two hands: hold the button and they do it. What the bike
// does is decided in rules.ts, what the hands do in acts.ts, the push start and
// the lap of honour in ride.ts.

type Phase = 'work' | 'push' | 'ride' | 'end' | 'done';
export type RepairMode = 'friends' | 'mystery';

interface Spot {
  part: Part;
  view: View;
  /** Middle and size of what the mouse takes. */
  at: P3;
  r: number;
  name: (b: Bike) => string;
}
/** What can be touched, and from where. */
const SPOTS: readonly Spot[] = [
  {
    part: 'key',
    view: 'key',
    at: AT.key,
    r: 0.05,
    name: (b) => (b.key ? 'Turn the key off' : 'Turn the key'),
  },
  {
    part: 'horn',
    view: 'dash',
    at: [0.245, 1.02, -0.26],
    r: 0.045,
    name: (b) => (b.honks ? 'Hit it!' : 'Horn'),
  },
  {
    part: 'throttle',
    view: 'dash',
    at: AT.throttle,
    r: 0.07,
    name: (b) =>
      b.throttle ? 'Let the throttle go' : 'Hold the throttle open',
  },
  {
    part: 'lid',
    view: 'tank',
    at: AT.lid,
    r: 0.055,
    name: (b) => (b.lidOn ? 'Open the tank' : 'Shut the tank'),
  },
  {
    part: 'bottle',
    view: 'tank',
    at: AT.bottle,
    r: 0.1,
    name: () => 'Pour petrol',
  },
  {
    part: 'tap',
    view: 'tap',
    at: [AT.tap[0], AT.tap[1] - 0.012, AT.tap[2]],
    r: 0.05,
    name: (b) => (b.tapOpen ? 'Shut the fuel tap' : 'Open the fuel tap'),
  },
  {
    part: 'cap',
    view: 'plug',
    at: AT.plug,
    r: 0.045,
    name: (b) => (b.capOn ? 'Pull the plug cap off' : 'Press the plug cap on'),
  },
  {
    part: 'plug',
    view: 'plug',
    at: AT.plug,
    r: 0.05,
    name: (b) => (b.plugIn ? 'Unscrew the plug' : 'Screw the plug in'),
  },
  {
    part: 'brush',
    view: 'plug',
    at: AT.eyes,
    r: 0.05,
    name: () => 'Clean the plug',
  },
  {
    part: 'panel',
    view: 'filter',
    at: [-0.2, 0.62, -0.1],
    r: 0.1,
    name: (b) => (b.panelOn ? 'Take the cover off' : 'Put the cover on'),
  },
  {
    part: 'filter',
    view: 'filter',
    at: AT.filter,
    r: 0.065,
    name: () => 'Knock the filter out',
  },
  {
    part: 'chain',
    view: 'chain',
    at: [-0.42, 0.25, -0.08],
    r: 0.13,
    name: (b) => (b.chainOn ? 'Look at the chain' : 'Put the chain on'),
  },
  {
    part: 'screw',
    view: 'screw',
    at: AT.screw,
    r: 0.035,
    name: () => 'Shiny screw',
  },
];
const spotOf = (part: Part) => SPOTS.find((s) => s.part === part);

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
/** Duck! It fires. */
const DUCK: Motion = {
  seconds: 1.4,
  contact: 0.15,
  fade: [0.08, 0.5],
  tracks: {
    hip: [[0, 0, -0.26, 0.05]],
    turn: [[0, 0.3, 0, 0]],
    spine: [[0, 0.5, 0, 0]],
    head: [[0, 0.3, 0, 0]],
    reach: [[0, 1, 1]],
    handL: [[0, -0.14, 1.36, -0.22]],
    handR: [[0, 0.14, 1.36, -0.22]],
    elbowL: [[0, -0.9, 0.1, -0.4]],
    elbowR: [[0, 0.9, 0.1, -0.4]],
  },
};
/** Two more who had nothing better to do: x, z in the frame of the bike. */
const OTHERS = [
  [1.55, 1.75],
  [2.2, 1.45],
] as const;
/** Where your friend stands: behind the bike, beside the headlamp. */
const FRIEND = [0.62, 0.86] as const;
/** Seconds of a kick: foot up, down it goes, and what comes of it. */
const STAMP = 0.62,
  HEARD = 1.35;
/** Seconds without a touch until your friend says something. */
const IDLE = 15;
const SPLASH_WAIT = 0.75,
  WIPE = 1.7;

export class RepairSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  phase: Phase = 'work';
  job: Job;
  bike: Bike;
  round = 0;
  /** Which bike of the row this is, and those that run (of all friends). */
  private number = 0;
  private readonly ran = new Set<number>();
  private readonly facts: number[] = [];
  /** Things touched and kicks. */
  work = 0;
  hints = 0;
  private readonly body: Body;
  private readonly grades: string[] = [];
  /** Where the bike is repaired. */
  private readonly root = new THREE.Group();
  /** The bike itself: rides away from there. */
  private readonly stand = new THREE.Group();
  readonly model = new CloseBike();
  readonly limbs: OwnLimbs;
  readonly fixer: Fixer;
  private readonly pointing: Pointing;
  private readonly players = new Players();
  private friend: Athlete | undefined;
  private rider: Athlete | undefined;
  private readonly friends = new Map<string, Athlete>();
  private readonly tag = new Tag(420, 60, 0.2);
  private readonly dots: THREE.Sprite[] = [];
  private readonly dot: THREE.CanvasTexture | undefined;
  private readonly smokes = {
    blue: new Puffs(72, '#a3a6ab'),
    black: new Puffs(48, '#171615'),
    dust: new Puffs(48, '#a8926e'),
  };
  private readonly corner: Corner;
  private readonly others: Watchers;
  private readonly splash = new Splash();
  private splashT = 0;
  private readonly drop: THREE.Mesh;
  private dropT = 9;
  /** What everybody looks at, and seconds until your friend moves. */
  private readonly focus = new THREE.Vector3();
  private bored = 7;
  private moods = 0;
  private readonly shadow: THREE.Mesh;
  private readonly edge = softEdge();
  private readonly undoBody: () => void;
  private readonly back = new THREE.Matrix4();
  view: View = 'whole';
  /** The part one is bent over. */
  near: Part | undefined;
  hover: Part | undefined;
  /** Seconds the button is down on a part; −1: it has done its work, let go first. */
  private held = 0;
  private pressing = false;
  private refused = false;
  private rub = 0;
  private readonly lastPointer = new THREE.Vector2();
  private said: { who?: string; text: string; key: number; left: number }[] =
    [];
  private keys = 0;
  private lines = 0;
  /** Nothing is wrong any more, as far as anybody can see. */
  private fine = false;
  private t = 0;
  private time = 0;
  private nextTell = 5;
  /** The camera looks at what gives itself away. */
  private glance: { part: Part; t: number } | undefined;
  /** A kick on its way: what it brings is told after the lever is down. */
  private pending:
    { kick: Kick; t: number; from: View; near: Part | undefined } | undefined;
  /** Seconds until an engine that turns nothing dies. */
  private stall = 0;
  /** Seconds in which the player has touched nothing. */
  private idle = 0;
  /** Seconds since the horn sticks. */
  private honked = 0;
  private smokeIn = 0;
  private engine: FxLoop | undefined;
  private revs = 0;
  private horn: FxLoop | undefined;
  private hoot = false;
  private wind: FxLoop | undefined;
  private pour: FxLoop | undefined;
  // Push start and lap.
  private readonly lap: Lap;
  private readonly probe: Pose2 = { x: 0, z: 0, a: 0, bend: 0 };
  private readonly here: Pose2 = { x: 0, z: 0, a: 0, bend: 0 };
  push = new PushStart();
  honour: Honour;
  /** Metres from where it stood. */
  way = 0;
  private rolled = 0;
  private lean = 0;
  private readonly inside: 1 | -1;
  private readonly place = placeOf('bike-yard');
  private won = false;
  private readonly shot: Shot = {
    at: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: 38,
  };
  private cut = false;
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly flat = new THREE.Vector2();
  private readonly ball = new THREE.Sphere();

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly mode: RepairMode,
  ) {
    fxWant('bike');
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.body = avatar.body as Body;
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
    this.stand.rotation.order = 'YXZ';
    this.corner = new Corner(this.model.shop);
    this.stand.add(this.model.root);
    this.root.add(this.corner.root);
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
    this.stand.add(this.shadow);
    this.drop = new THREE.Mesh(
      this.model.shop.own(
        new THREE.SphereGeometry(0.0038, 10, 8).scale(1, 1.5, 1),
      ),
      this.model.shop.material(
        'drop',
        () =>
          new THREE.MeshStandardMaterial({ color: 0xb8741a, roughness: 0.05 }),
      ),
    );
    this.drop.visible = false;
    this.root.add(this.drop);
    this.root.updateMatrixWorld(true);
    this.back.copy(this.root.matrixWorld).invert();
    ctx.scene.add(
      this.root,
      this.stand,
      this.smokes.blue.points,
      this.smokes.black.points,
      this.smokes.dust.points,
      this.splash.mesh,
    );
    this.undoBody = hideBody(ctx.scene);
    this.limbs = new OwnLimbs(avatar);
    this.limbs.thin = 0.8;
    this.limbs.most = 1.03;
    ctx.scene.add(this.limbs.root);
    this.fixer = new Fixer(this.model, this.limbs, this.stand);
    this.fixer.onCue = (cue, at) => this.cue(cue, at);

    // The lap: out along the line the bike stands on, back along the other one.
    const { place } = this,
      [px, , pz] = spot.position;
    const dx = px - place.center[0],
      dz = pz - place.center[1];
    const along = dx * place.u[0] + dz * place.u[1],
      across = dx * place.v[0] + dz * place.v[1];
    const yaw = this.root.rotation.y,
      ahead = Math.cos(yaw) * place.u[0] - Math.sin(yaw) * place.u[1];
    const way = ahead >= 0 ? 1 : -1,
      half = place.width / 2 - 0.75,
      line = Math.max(-half, Math.min(half, across));
    this.lap = new Lap([along, line], way, line < 0 ? half : -half, [
      -place.length / 2 + 3.4,
      place.length / 2 - 3.2,
    ]);
    this.honour = new Honour(this.lap);
    this.lap.at(this.lap.length * 0.5, this.probe);
    this.inside = this.sideOf();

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
      { shadows: 2, body: this.body },
    );
    this.root.add(this.tag.sprite);
    this.dot = dotTexture();
    for (let i = 0; i < SPOTS.length; i += 1) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.dot ?? null,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        }),
      );
      s.renderOrder = 19;
      s.visible = false;
      this.dots.push(s);
      this.root.add(s);
    }
    this.pointing = new Pointing(ctx, {
      move: (ray) => (this.hover = this.under(ray)),
      press: (ray) => this.mouseDown(ray),
      release: () => this.hold(false),
      key: (code, again) => this.key(code, again),
      wheel: (sign) => sign > 0 && this.away(),
      turn: () => {},
    });
    this.job = this.next();
    this.bike = new Bike(this.job.faults, this.job.cold);
    this.begin(this.job);
    this.film(0);
  }

  private next(): Job {
    this.number = this.pick();
    return this.mode === 'mystery'
      ? mystery(this.ctx.luck?.(`bike ${this.number}`) ?? this.ctx.random)
      : JOBS[this.number % JOBS.length]!;
  }
  /** Friends share one row of bikes: everybody takes one that nobody has done. */
  private pick(): number {
    const { count, index } = this.ctx.friends ?? { count: 1, index: 0 };
    if (count === 1) return this.round;
    if (this.mode === 'mystery') return this.round * count + index;
    const first = Math.floor((index * JOBS.length) / count) + this.round;
    for (let i = 0; i < JOBS.length; i += 1)
      if (!this.ran.has((first + i) % JOBS.length))
        return (first + i) % JOBS.length;
    return first % JOBS.length;
  }
  forFriends() {
    return this.facts;
  }
  fromFriend(bike: number, name: string) {
    this.ran.add(bike);
    this.say(`${name} has one running: ${this.ran.size} together.`);
    return true;
  }
  private get allRun() {
    return (
      this.ctx.friends !== undefined &&
      this.mode === 'friends' &&
      this.ran.size >= JOBS.length
    );
  }
  get name() {
    return this.body === 'female' ? this.job.her : this.job.friend;
  }
  private begin(job: Job) {
    this.job = job;
    this.bike = new Bike(job.faults, job.cold);
    this.work = this.hints = 0;
    this.said = [];
    this.near = this.hover = this.glance = this.pending = undefined;
    this.view = 'whole';
    this.phase = 'work';
    this.fine = false;
    this.held = 0;
    this.pressing = false;
    this.way = this.rolled = this.lean = this.t = 0;
    this.stall = this.idle = this.honked = 0;
    this.nextTell = 7;
    this.push = new PushStart();
    this.honour = new Honour(this.lap);
    this.fixer.stop();
    this.limbs.rest('l');
    this.limbs.rest('r');
    this.model.setPaint(job.paint);
    this.model.reset(this.bike);
    this.stand.position.copy(this.root.position);
    this.stand.rotation.set(0, this.root.rotation.y, 0);
    this.stand.updateMatrixWorld(true);
    this.corner.root.visible = true;
    if (this.rider) this.rider.root.visible = false;
    if (this.friend) this.friend.root.visible = false;
    let a = this.friends.get(this.name);
    if (!a) {
      a = new Athlete(
        this.players.figure({
          id: `fix-${this.name}`,
          body: this.body,
          shirt: job.shirt,
        }),
        EASY,
      );
      this.friends.set(this.name, a);
      this.ctx.scene.add(a.root);
    }
    this.friend = a;
    a.root.visible = true;
    const p = this.world(FRIEND[0], 0, FRIEND[1]);
    a.place(p.x, p.y, p.z, this.root.rotation.y + 0.45);
    a.stand(EASY);
    this.say(job.story, this.name, 9);
  }

  /** From the place of the repair into the world. */
  private world(x: number, y: number, z: number, out = new THREE.Vector3()) {
    return out.set(x, y, z).applyMatrix4(this.root.matrixWorld);
  }
  /** From the bike, wherever it is. */
  private onBike([x, y, z]: P3, out = this.v) {
    return out.set(x, y, z).applyMatrix4(this.stand.matrixWorld);
  }

  /** Something is on your face. */
  get splashing() {
    return this.splash.on;
  }

  // ------------------------------------------------------------------- words

  private say(text: string, who?: string, seconds = 6) {
    this.said = this.said.filter((s) => Boolean(s.who) !== Boolean(who));
    this.keys += 1;
    this.said.push({
      text,
      key: this.keys,
      left: seconds,
      ...(who ? { who } : {}),
    });
    if (who) playSound('talk-open', { strength: 0.35 });
  }
  private friendSays(list: readonly string[] | string, seconds = 4.5) {
    const text =
      typeof list === 'string' ? list : list[this.lines++ % list.length]!;
    this.say(text, this.name, seconds);
  }

  // ----------------------------------------------------------------- touching

  shown(s: Spot): boolean {
    if (this.phase !== 'work' || this.pending) return false;
    const { bike } = this;
    if (this.fixer.act) return false;
    if (s.part === 'plug' && bike.plugIn && bike.capOn) return false;
    if (s.part === 'filter' && bike.panelOn) return false;
    if (s.part === 'brush' && (bike.plugIn || bike.capOn)) return false;
    if (s.part === 'bottle' && bike.lidOn) return this.view === 'whole';
    if (this.view === 'whole')
      return s.part !== 'brush' && s.part !== 'throttle';
    return this.view === s.view;
  }
  /** Where its dot is now. */
  private dotAt(s: Spot, out: THREE.Vector3) {
    const { model, bike } = this;
    if (s.part === 'cap')
      out
        .set(0, 0.02, 0)
        .applyQuaternion(model.cap.quaternion)
        .add(model.cap.position);
    else if (s.part === 'plug' && !bike.plugIn)
      // The hole it goes back into.
      out.set(...AT.plug);
    else if (s.part === 'brush')
      out
        .set(0, 0.03, 0)
        .applyQuaternion(model.plug.quaternion)
        .add(model.plug.position);
    else if (s.part === 'panel') out.copy(model.panel.position);
    else if (s.part === 'lid') out.copy(model.lid.position);
    else if (s.part === 'bottle') {
      out.copy(model.bottle.position);
      out.y += 0.12;
      if (this.view === 'tank') out.set(-0.05, 0.86, -0.2);
    } else out.set(...s.at);
    return out;
  }
  private under(world: THREE.Ray): Part | undefined {
    const ray = world.applyMatrix4(this.back);
    let best: Part | undefined,
      least = Infinity;
    for (const s of SPOTS) {
      if (!this.shown(s)) continue;
      // Small things are easier to meet than they look.
      const r = Math.max(s.r, this.view === 'whole' ? 0.075 : 0.03);
      this.ball.set(this.dotAt(s, this.w), r);
      if (!ray.intersectsSphere(this.ball)) continue;
      const d = ray.distanceSqToPoint(this.ball.center) / (r * r);
      if (d < least) {
        least = d;
        best = s.part;
      }
    }
    return best;
  }
  private mouseDown(ray: THREE.Ray) {
    if (this.phase === 'push') {
      this.clutch();
      return;
    }
    const p = this.under(ray);
    if (!p) return;
    this.press(p);
    this.hold(true);
  }
  /** The mouse button is down on something. */
  hold(on: boolean) {
    this.pressing = on;
  }

  /** Goes near and looks; kept down, the hands begin. */
  press(part: Part) {
    if (this.phase !== 'work' || this.pending || this.stall > 0) return;
    this.idle = 0;
    if (part === 'kick') {
      this.kick();
      return;
    }
    if (part === 'gear') {
      this.getOn();
      return;
    }
    if (this.fixer.act) return;
    const s = spotOf(part);
    if (!s) return;
    this.glance = undefined;
    this.held = 0;
    this.refused = false;
    this.hover = part;
    if (this.near === part && this.view === s.view) return;
    const known = this.view === s.view;
    this.view = s.view;
    this.near = part;
    if (part === 'lid' && this.bike.lidOn)
      this.fx(this.bike.tank > 0 ? 'full' : 'hollow', [0.12, 0.8, -0.1]);
    this.say(this.bike.look(part), undefined, 7);
    if (!known) playSound('ui-toggle', { strength: 0.3 });
  }
  /** The button is down for this part. */
  private get holding() {
    const { held } = this.pointing;
    return this.pressing || held.has('KeyE') || held.has('Enter');
  }

  /** Starts a job of the hands; false when it makes no sense now. */
  start(part: Part): boolean {
    const can = this.bike.can(part);
    const act = actOf(part, this.bike);
    if (!can.ok || !act) {
      this.say(can.text, undefined, 5);
      playSound('ui-error', { strength: 0.3 });
      return false;
    }
    if (part === 'chain' && this.bike.chainOn) return false;
    this.fixer.begin(part, act, this.bike);
    return true;
  }

  private hands(dt: number) {
    const { fixer, bike } = this;
    const down = this.holding && !this.pending;
    // How fast the mouse rubs, in pictures per second.
    const { pointer } = this.pointing;
    const speed = Math.min(
      6,
      this.lastPointer.distanceTo(pointer) / Math.max(dt, 1e-3),
    );
    this.lastPointer.copy(pointer);
    this.rub += (speed * 0.4 - this.rub) * Math.min(1, dt * 6);
    if (!down) {
      this.held = 0;
      this.refused = false;
    }
    if (fixer.act) {
      const { part, act } = fixer;
      if (fixer.work(dt, down, this.rub)) this.finish(part!);
      else if (
        !down &&
        (act?.stays ? fixer.p > 0 && !this.lingers(dt) : fixer.p === 0)
      ) {
        fixer.stop();
        this.keepHands();
      } else if (down) this.linger = 0;
      return;
    }
    if (!down || this.held < 0 || !this.near) return;
    this.held += dt;
    // First one looks, then one touches.
    if (this.held < 0.3 || this.refused) return;
    if (!this.start(this.near)) this.refused = true;
    void bike;
  }
  private linger = 0;
  private lingers(dt: number) {
    this.linger += dt;
    return this.linger < 1.2;
  }
  private finish(part: Part) {
    const { bike, fixer } = this;
    const had = bike.flows,
      bad = bike.faults.length;
    const done = bike.use(part);
    fixer.stop();
    this.keepHands();
    this.held = -1;
    this.work += part === 'horn' ? 0 : 1;
    this.say(done.text, undefined, 7);
    if (!had && bike.flows) this.sound('moto-fuel', AT.tap, 0.7);
    if (part === 'brush') {
      this.model.look.soot = bike.soot;
      this.model.look.wet = bike.plugWet ? 1 : 0;
    }
    if (part === 'horn') {
      this.setHorn(bike.honks);
      if (bike.honks) this.friendSays(HORN.on);
      else if (bad >= 0 && done.text.startsWith('Silence'))
        this.friendSays(HORN.off);
    }
    if (part === 'screw') this.dirty('oil');
    if (part === 'chain') this.model.look.chain = 1;
    const left = bike.faults.length;
    if (left < bad && !left && bike.plugIn && bike.capOn) {
      this.fine = true;
      // The sign would offer to undo it, and the next step is a kick.
      this.hover = undefined;
      this.friendSays(HAAN, 6);
    }
  }
  /** Hands that go on holding something: the plug, the throttle. */
  private keepHands() {
    const { bike, limbs, fixer } = this;
    if (this.view === 'plug' && !bike.plugIn && !bike.capOn) plugHand(fixer);
    else if (!limbs.l.free) limbs.rest('l');
    if (bike.throttle && this.view === 'dash') gripHand(fixer);
    else if (!limbs.r.free) limbs.rest('r');
  }
  private dirty(kind: 'oil' | 'petrol') {
    this.splash.hit(kind, this.ctx.random() * 97);
    this.splashT = 0;
    this.fx('splat', undefined, 1);
    this.near = undefined;
    this.friendSays(FACE[kind], 5);
    this.friend?.play(CHEER);
    this.others.applaud();
  }

  kick() {
    if (
      this.phase !== 'work' ||
      this.pending ||
      this.splash.on ||
      this.stall > 0
    )
      return;
    this.idle = 0;
    if (this.bike.wants) {
      this.getOn();
      return;
    }
    const { bike } = this;
    const from = this.view,
      near = this.near;
    this.fixer.stop();
    this.glance = undefined;
    const kick = bike.kick();
    this.work += 1;
    this.view = 'kick';
    this.near = undefined;
    this.said = this.said.filter((s) => !s.who);
    this.pending = { kick, t: 0, from, near };
  }
  /** Repaired: on the seat, and off. */
  private getOn() {
    const { bike } = this;
    const rolls = bike.running;
    const done = bike.gear();
    if (!done.ok) {
      this.say(done.text, undefined, 6);
      if (rolls && !bike.running) {
        // It roars for a moment, and only then it dies.
        bike.running = true;
        this.stall = 1.3;
        this.revs = 1.9;
        this.sound('moto-chain', AT.chain, 1);
        this.friendSays(SAID.chain);
        this.look('chain');
        return;
      }
      playSound('ui-error', { strength: 0.3 });
      // The open tank is all that is left: the eyes go there.
      if (!bike.lidOn) {
        this.view = 'tank';
        this.near = this.hover = 'lid';
      }
      return;
    }
    this.fixer.stop();
    this.limbs.rest('l', 0.1);
    this.limbs.rest('r', 0.1);
    this.view = 'whole';
    this.near = this.hover = undefined;
    this.cut = true;
    this.t = 0;
    this.corner.root.visible = true;
    this.mount();
    if (rolls) this.go();
    else {
      this.phase = 'push';
      this.friendSays(PUSH.go, 3);
      this.friend?.stand(PUSHING);
      playSound('ui-confirm', { strength: 0.4 });
    }
  }
  private mount() {
    if (!this.rider) {
      const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
      this.rider = new Athlete(
        this.players.figure({
          id: 'fix-you',
          body: this.body,
          shirt: avatar.outfitColor,
          avatar,
        }),
        RIDING,
      );
      this.stand.add(this.rider.root);
    }
    this.rider.root.visible = true;
    this.rider.place(-0.2, 0, 0, -Math.PI / 2);
  }
  private clutch() {
    const { push } = this;
    if (this.phase !== 'push' || push.since < 0.5) return;
    const what = push.bite();
    this.fx('clutch', AT.gear);
    shake(what === 'start' ? 0.02 : 0.035, 0.35);
    if (what === 'slow') this.friendSays(PUSH.slow, 2.4);
    if (what === 'fast') this.friendSays(PUSH.fast, 2.4);
    if (what === 'cough') {
      this.sound('moto-cough', AT.pipeEnd, 1);
      this.cloud(9, 0.5, 'blue');
      this.friendSays(PUSH.cough[push.coughs - 1]!, 2.4);
    }
    if (what === 'start') {
      this.bike.running = true;
      this.sound('moto-start', AT.pipeEnd, 1);
      this.cloud(14, 0.9, 'blue');
      this.friendSays(PUSH.start, 3);
      this.go();
    }
  }
  private go() {
    this.phase = 'ride';
    this.t = 0;
    this.honour.v = this.push.v;
    this.revs = 1.4;
    this.others.applaud();
    this.friend?.stand(EASY);
    this.friend?.play(CHEER);
    playSound('applause', { strength: 0.5 });
  }

  away() {
    if (this.phase !== 'work' || this.view === 'whole' || this.fixer.act)
      return;
    this.view = 'whole';
    this.near = undefined;
    this.glance = undefined;
    this.keepHands();
  }
  /** Bends down to a part and says nothing about it yet. */
  private look(part: Part) {
    const s = spotOf(part);
    if (s) this.glance = { part, t: 0 };
  }
  help() {
    if (this.phase !== 'work' || this.pending || this.fixer.act) return;
    this.hints += 1;
    this.idle = 0;
    const h = this.bike.hint();
    this.say(h.text, this.name, 8);
    this.hover = h.part;
    const s = spotOf(h.part);
    if (s && this.view !== s.view) {
      this.view = s.view;
      this.near = h.part;
    }
  }

  // ------------------------------------------------------------------ sounds

  private spotV: [number, number, number] = [0, 0, 0];
  private placeOfSound(at: P3) {
    const p = this.onBike(at);
    this.spotV[0] = p.x;
    this.spotV[1] = p.y;
    this.spotV[2] = p.z;
    return this.spotV;
  }
  private sound(id: SoundId, at: P3, strength: number) {
    playSound(id, { at: [...this.placeOfSound(at)], strength });
  }
  private fx(name: string, at?: P3, gain = 1) {
    fxPlay(`fx-bike-${name}`, {
      gain,
      ...(at ? { at: [...this.placeOfSound(at)] } : {}),
    });
  }
  private cue(cue: Cue, at: P3) {
    if (cue === 'chain') this.sound('moto-chain', at, 0.8);
    else if (cue === 'twist') this.sound('moto-lever', at, 0.8);
    else if (cue === 'lay') this.fx('grab', at, 1.2);
    else if (cue === 'horn') {
      this.setHorn(true);
      this.hoot = true;
    } else if (cue === 'pour') {
      this.pour ??= fxLoop('fx-bike-pour', { at: [...this.placeOfSound(at)] });
    } else this.fx(cue, at);
    if (cue === 'knock')
      for (let i = 0; i < 9; i += 1)
        this.puff('dust', at, 0.5 * this.model.look.dust + 0.06, 0.14, 0.12);
    if (cue === 'scrub')
      for (let i = 0; i < 2; i += 1)
        this.puff(
          'black',
          AT.eyes,
          0.28 * Math.max(this.model.look.soot, 0.1),
          0.05,
          0.05,
        );
  }
  private setHorn(on: boolean) {
    if (on && !this.horn)
      this.horn = fxLoop('fx-bike-horn', {
        at: [...this.placeOfSound(AT.horned)],
      });
    if (!on && this.horn) {
      this.horn.stop(0.05);
      this.horn = undefined;
    }
  }
  private loops(dt: number) {
    const { bike } = this;
    const runs = bike.running && this.phase !== 'done';
    if (runs) {
      this.engine ??= fxLoop('fx-bike-engine', { gain: 0 });
      const want =
        this.phase === 'ride'
          ? 0.9 + 0.22 * this.honour.v + 0.5 * this.honour.gas
          : bike.throttle
            ? 2.1
            : 1;
      this.revs += (want - this.revs) * Math.min(1, dt * 3.5);
      this.engine.set({
        rate: this.revs,
        gain: 0.8 + 0.28 * this.revs,
        at: this.placeOfSound(AT.pipeEnd),
      });
    } else if (this.engine) {
      this.engine.stop(0.12);
      this.engine = undefined;
    }
    if (this.phase === 'ride' && this.honour.v > 0.4) {
      this.wind ??= fxLoop('fx-bike-ride', { gain: 0 });
      this.wind.set({
        gain: Math.min(1.2, this.honour.v / 5),
        rate: 0.7 + this.honour.v * 0.08,
      });
    } else if (this.wind) {
      this.wind.stop();
      this.wind = undefined;
    }
    if (
      this.pour &&
      !this.model.stream.visible &&
      this.fixer.part !== 'bottle'
    ) {
      this.pour.stop(0.1);
      this.pour = undefined;
    } else if (this.pour)
      this.pour.set({ gain: this.model.stream.visible ? 1 : 0 });
    // Short press: it hoots as long as the thumb is down.
    if (this.hoot && this.fixer.part !== 'horn' && this.phase === 'work') {
      this.hoot = false;
      this.setHorn(bike.honks);
    }
    this.horn?.set({ at: this.placeOfSound(AT.horned) });
  }

  private key(code: string, again: boolean): boolean {
    if (this.phase === 'push') {
      if (code !== 'Space' && code !== 'KeyE' && code !== 'Enter') return false;
      if (!again) this.clutch();
      return true;
    }
    if (this.phase === 'ride')
      return code.startsWith('Arrow') || code === 'Space';
    if (this.phase !== 'work') return false;
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'KeyA' ||
      code === 'KeyD'
    ) {
      this.step(code === 'ArrowRight' || code === 'KeyD' ? 1 : -1);
      return true;
    }
    if (again) return code.startsWith('Arrow') || code === 'Space';
    if (code === 'ArrowDown' || code === 'KeyS' || code === 'Backspace') {
      this.away();
      return true;
    }
    if (code === 'Enter' || code === 'KeyE') {
      if (this.bike.wants || (this.bike.running && !this.hover))
        this.press('gear');
      else if (this.hover) this.press(this.hover);
      return true;
    }
    if (code === 'Space') {
      if (this.bike.running) this.press('gear');
      else this.press('kick');
      return true;
    }
    if (code === 'KeyH') {
      this.help();
      return true;
    }
    return false;
  }
  /** Next thing to the right or left in the picture. */
  private step(by: number) {
    const row = SPOTS.filter((s) => this.shown(s)).sort(
      (a, b) => this.dotAt(b, this.v).x - this.dotAt(a, this.w).x,
    );
    if (!row.length) return;
    const i = row.findIndex((s) => s.part === this.hover);
    this.hover = row[i < 0 ? 0 : (i + by + row.length) % row.length]!.part;
  }

  // ------------------------------------------------------------- every frame

  whileCard(dt: number) {
    this.model.update(dt, this.bike, this.pointing.still);
    this.people(dt);
    this.film(dt);
    this.limbs.look(this.ctx.camera);
    this.limbs.update(dt);
  }

  update(dt: number) {
    const { input } = this.ctx,
      { bike } = this;
    this.time += dt;
    this.t += dt;
    for (const s of this.said) s.left -= dt;
    if (this.said.some((s) => s.left <= 0))
      this.said = this.said.filter((s) => s.left > 0);
    if (this.phase === 'end') {
      if (input.consume('choice1')) {
        if (this.allRun) {
          this.phase = 'done';
          return;
        }
        this.round += 1;
        this.begin(this.next());
      } else if (input.consume('choice2')) this.phase = 'done';
    }
    if (this.phase === 'work') {
      if (this.pending) this.wait(dt, this.pending);
      this.tells(dt);
      this.waits(dt);
      if (this.splash.on) this.wipe(dt);
      else this.hands(dt);
      if (this.glance && (this.glance.t += dt) > 2.4) this.glance = undefined;
    }
    if (this.phase === 'push') this.pushing(dt);
    if (this.phase === 'ride') this.riding(dt);
    this.model.update(dt, bike, this.pointing.still);
    this.model.root.position.y = this.model.quake.y;
    this.model.root.rotation.x = this.model.quake.z;
    this.smoke(dt);
    this.people(dt);
    this.signs();
    this.film(dt);
    this.limbs.look(this.ctx.camera);
    this.limbs.update(dt);
    this.fixer.bring();
    this.splash.update(dt, (this.ctx.camera as THREE.PerspectiveCamera).aspect);
    this.loops(dt);
  }

  /** Somebody who does nothing gets a word from the friend, later the next step. */
  private waits(dt: number) {
    const { bike } = this;
    this.honked = bike.honks ? this.honked + dt : 0;
    if (this.stall > 0 && (this.stall -= dt) <= 0) {
      bike.running = false;
      this.sound('moto-cough', AT.pipeEnd, 0.8);
      this.cloud(6, 0.4, 'blue');
    }
    if (this.pending || this.splash.on || this.fixer.act || this.holding) {
      this.idle = 0;
      return;
    }
    const before = this.idle;
    this.idle += dt;
    const at = (when: number) => before < when && this.idle >= when;
    const tell = bike.tell();
    if (at(IDLE) && bike.kicks && tell) {
      this.say(tell.text, this.name, 7);
      this.hover = tell.part;
      if (this.view === 'whole') this.look(tell.part);
    } else if (at(IDLE * (bike.kicks && tell ? 2 : 1))) {
      const h = bike.hint();
      this.say(bike.kicks ? h.text : 'Go on, give it one kick!', this.name, 7);
      this.hover = spotOf(h.part) && bike.kicks ? h.part : undefined;
      if (this.view !== 'whole' && spotOf(h.part)?.view !== this.view)
        this.away();
      this.idle = 0.01;
    }
  }

  /** The faulty part gives itself away while nobody asks. */
  private tells(dt: number) {
    const { bike } = this;
    if (this.dropT < 9) {
      this.dropT += dt;
      const fall = 0.505 - 4.9 * this.dropT * this.dropT;
      this.drop.visible = fall > 0.008;
      this.drop.position.set(0.055, fall, -0.012);
      if (!this.drop.visible) {
        this.fx('drip', [0.055, 0.01, 0], 0.9);
        this.dropT = 9;
      }
    }
    this.nextTell -= dt;
    if (this.nextTell > 0 || this.pending) return;
    this.nextTell = 7;
    const tell = bike.tell()?.part;
    if (!tell) return;
    if (
      !bike.capOn &&
      bike.key &&
      bike.plugIn &&
      !this.fixer.act &&
      bike.faults.includes('cap')
    ) {
      this.model.spark();
      this.sound('moto-spark', AT.loose, 0.6);
      this.nextTell = 1.6;
    } else if (bike.faults.includes('flooded')) {
      this.dropT = 0;
      this.nextTell = 1.5;
    } else if (bike.faults.includes('chain')) {
      this.sound('moto-chain', AT.chain, 0.45);
      this.nextTell = 6;
    }
  }

  private wipe(dt: number) {
    const { splash, limbs } = this;
    this.splashT += dt;
    if (this.splashT < SPLASH_WAIT) return;
    const before = Math.floor(splash.wiped);
    if (this.splashT > SPLASH_WAIT + 0.25)
      splash.wiped = Math.min(3, splash.wiped + (dt * 3) / WIPE);
    if (before !== Math.floor(splash.wiped) || splash.wiped === 0) {
      if (splash.wiped < 3) this.fx('wipe');
    }
    // The cloth goes over the picture, a hand's length before the eyes.
    const camera = this.ctx.camera as THREE.PerspectiveCamera;
    splash.cloth(this.flat);
    const far = 0.24,
      tall = far * Math.tan((camera.fov * Math.PI) / 360);
    this.w
      .set(this.flat.x * tall * camera.aspect, this.flat.y * tall, -far)
      .applyMatrix4(camera.matrixWorld);
    const goal = limbs.hold('r', 'rag', 0.25);
    goal.at.copy(this.w);
    goal.grip = 'flat';
    goal.fingers.set(-0.45, 0.88, -0.15).transformDirection(camera.matrixWorld);
    goal.palm.set(0, 0.1, 1).transformDirection(camera.matrixWorld);
    this.model.held.add('rag');
    const { rag } = this.model;
    rag.position.copy(this.w).applyMatrix4(this.back);
    camera.getWorldQuaternion(rag.quaternion);
    rag.quaternion.premultiply(this.turnBack.setFromRotationMatrix(this.back));
    rag.rotateX(Math.PI / 2);
    if (splash.wiped >= 3) {
      limbs.rest('r');
      this.model.held.delete('rag');
      this.work = Math.max(0, this.work);
    }
  }
  private readonly turnBack = new THREE.Quaternion();

  private wait(dt: number, p: NonNullable<RepairSession['pending']>) {
    const before = p.t;
    p.t += dt;
    const { model, limbs, fixer, bike } = this;
    const at = (when: number) => before < when && p.t >= when;
    // Both hands on the handles, the foot on the lever, all the weight on it.
    gripHand(fixer);
    otherGrip(fixer);
    model.held.add('lever');
    const down =
      ease(p.t, STAMP - 0.12, STAMP) - ease(p.t, STAMP + 0.12, STAMP + 0.5);
    model.down = down;
    const leg = limbs.legs.r;
    // Only when the eyes are over the bike: from aside it would be a leg without a body.
    this.world(...VIEWS.kick.at, this.w);
    leg.on = this.w.distanceTo(this.ctx.camera.position) < 0.3;
    const lift =
      0.16 * (1 - ease(p.t, 0.15, 0.42)) +
      0.12 * ease(p.t, STAMP + 0.35, STAMP + 0.7);
    const a = down * 1.45;
    // Middle of the rubber: it swings round the shaft.
    const px = -0.035,
      py = 0.212;
    leg.at.set(
      AT.kick[0] + px * Math.cos(a) - py * Math.sin(a) + 0.01,
      AT.kick[1] + px * Math.sin(a) + py * Math.cos(a) + 0.012 + lift,
      AT.kick[2] + 0.075,
    );
    leg.hip.set(-0.62, 1.0 - 0.1 * down, 0.15);
    leg.knee.set(1, 0.35, 0.35);
    leg.toes.set(0.96, -0.22 - 0.15 * down, 0.2);
    // The other one stands on the ground.
    const other = limbs.legs.l;
    other.on = leg.on;
    other.at.set(-0.16, 0.012, -0.34);
    other.hip.set(-0.62, 0.98 - 0.08 * down, -0.13);
    other.knee.set(1, 0.1, -0.35);
    other.toes.set(0.97, 0, -0.25);
    const m = this.stand.matrixWorld;
    for (const l of [leg, other]) {
      l.at.applyMatrix4(m);
      l.hip.applyMatrix4(m);
      l.knee.transformDirection(m);
      l.toes.transformDirection(m);
    }

    if (at(STAMP - 0.1)) {
      model.kick();
      this.fx('stamp', AT.kick);
      this.sound(`moto-${p.kick.sound}`, AT.kick, 1);
      shake(0.012, 0.25);
    }
    if (at(STAMP + 0.06)) {
      const { kick } = p;
      if (kick.spark === 'blue') {
        model.spark();
        this.sound('moto-spark', AT.test, 1);
      }
      if (kick.smoke)
        this.cloud(
          kick.smoke === 'black' ? 14 : 8,
          kick.smoke === 'black' ? 0.85 : 0.4,
          kick.smoke === 'black' ? 'black' : 'blue',
        );
      if (kick.bang) {
        this.fx('bang', AT.pipeEnd);
        shake(0.05, 0.45);
        lookTo({ white: 0.25 }, 0);
        lookTo({ white: 0 }, 0.18);
        this.friend?.play(DUCK);
        this.others.gasp();
      }
      if (bike.faults.includes('filter') && !kick.bang)
        this.fx('wheeze', AT.filter);
      if (bike.faults.includes('chain')) this.sound('moto-chain', AT.chain, 1);
      if (kick.splash) this.dirty('petrol');
      if (kick.sound === 'start') this.revs = 2;
    }
    if (p.t < (p.kick.sound === 'kick' ? HEARD : HEARD + 0.45)) return;
    this.pending = undefined;
    leg.on = limbs.legs.l.on = false;
    model.held.delete('lever');
    this.view = p.from === 'kick' ? 'whole' : p.from;
    this.near = p.near;
    this.keepHands();
    this.say(p.kick.text, undefined, 8);
    if (p.kick.sound === 'start') {
      this.friend?.play(CHEER);
      this.others.applaud();
      this.view = 'whole';
      this.near = undefined;
      this.cloud(10, 0.9, 'blue');
      this.friendSays('It runs! Sit down, go!');
      return;
    }
    if (bike.wants) {
      this.view = 'whole';
      this.near = undefined;
      this.friend?.play(CHEER);
      this.friendSays(PUSH.go, 7);
      return;
    }
    if (p.kick.splash) return;
    if (!p.kick.bang) this.friend?.play(bike.kicks % 3 ? NO : DISMAY);
    if (bike.kicks % 3 === 0) this.others.gasp();
    const f = bike.faults[0];
    const extra = kickSays(p.kick, this.lines);
    if (extra) this.friendSays(extra);
    else if (f && bike.kicks === 1) this.friendSays(SAID[f], 6);
    else if (!f)
      this.friendSays(p.kick.sound === 'cough' ? PUSH.cough[0] : 'Once more!');
    else this.friendSays(DEAD);
    // Twice in vain: your friend points at what is odd.
    if (f && bike.kicks >= 2 && bike.plugIn && p.from === 'whole') {
      const tell = bike.tell()!;
      this.look(tell.part);
      this.say(tell.text, this.name, 7);
      this.hover = tell.part;
    }
  }

  // ------------------------------------------------------ push start and lap

  private sideOf(): 1 | -1 {
    this.lap.at(0, this.here);
    for (let s = 0; s < this.lap.length; s += 0.5) {
      const { bend } = this.lap.at(s, this.probe);
      if (bend) return bend > 0 ? 1 : -1;
    }
    return 1;
  }
  /** Puts the bike on its line. */
  private along(steer: number) {
    const { place, here } = this;
    this.model.parked = false;
    this.lap.at(this.way, here);
    const [x, , z] = place.point(here.x, here.z);
    this.stand.position.set(x, this.root.position.y, z);
    const base = Math.atan2(place.u[1], place.u[0]) + here.a;
    this.stand.rotation.set(this.lean, -base, 0);
    this.stand.updateMatrixWorld(true);
    this.model.turnBar(-steer);
    this.model.roll(this.way - this.rolled);
    this.rolled = this.way;
  }
  private pushing(dt: number) {
    const { push } = this;
    const wasReady = push.ready,
      wasPuffed = push.puffed;
    if (this.t > 1.1) push.update(dt);
    const before = Math.floor(this.way / 1.1);
    this.way += push.v * dt;
    if (Math.floor(this.way / 1.1) !== before)
      this.sound('moto-roll', [0, 0.1, 0], 0.7);
    // A bike that somebody pushes wobbles.
    const wobble = Math.sin(this.time * 3.1) * 0.05 * Math.min(1, push.v / 2);
    this.honour.steer +=
      (Math.atan(1.2 * this.lap.at(this.way + 0.5, this.probe).bend) * 0.8 -
        this.honour.steer) *
      Math.min(1, dt * 4);
    this.lean +=
      (wobble + 0.05 * this.honour.steer - this.lean) * Math.min(1, dt * 5);
    this.along(this.honour.steer + wobble * 1.6);
    if (!wasReady && push.ready && push.coughs < 1)
      this.friendSays(PUSH.now, 1.2);
    if (!wasPuffed && push.puffed) this.friendSays(PUSH.tired, 2.4);
  }
  /** Where the lap ends (m). */
  private stopAt = 0;
  private riding(dt: number) {
    const { held } = this.pointing;
    const { honour, ctx } = this;
    if (this.t - dt <= 0)
      this.stopAt =
        this.way > this.lap.length * 0.4
          ? this.lap.length * 2
          : this.lap.length;
    const open = held.has('KeyW') || held.has('ArrowUp') || this.pressing;
    honour.update(dt, this.way, open, this.probe, this.stopAt);
    this.way += honour.v * dt;
    this.lean = honour.lean;
    this.along(honour.steer);
    this.model.grip.rotation.y = 0;
    const hoots = held.has('KeyH');
    if (hoots !== Boolean(this.horn)) this.setHorn(hoots);
    if (Math.floor(this.t / 4.2) !== Math.floor((this.t - dt) / 4.2))
      this.friendSays(RIDE, 3);
    // An E from the repair is still waiting there: it must not end the lap.
    const enough = ctx.input.consume('interact');
    const skip = this.t > 2.5 && (enough || held.has('KeyE'));
    if (
      (this.stopAt - this.way < 0.12 && honour.v < 0.4) ||
      skip ||
      this.t > 40
    )
      this.over();
  }
  private over() {
    this.setHorn(false);
    if (!this.facts.includes(this.number)) this.facts.push(this.number);
    this.ran.add(this.number);
    this.phase = 'end';
    this.t = 0;
    this.model.parked = true;
    this.cut = true;
    this.view = 'whole';
    this.way = this.rolled = this.lean = 0;
    this.stopAt = 0;
    this.honour.steer = 0;
    this.stand.position.copy(this.root.position);
    this.stand.rotation.set(0, this.root.rotation.y, 0);
    this.stand.updateMatrixWorld(true);
    this.model.turnBar(0);
    if (this.rider) this.rider.root.visible = false;
    const a = this.friend!;
    const p = this.world(FRIEND[0], 0, FRIEND[1]);
    a.place(p.x, p.y, p.z, this.root.rotation.y + 0.45);
    a.stand(EASY);
    a.play(CHEER);
    const g = grade(this.work, this.job.par, this.hints);
    this.grades.push(g);
    this.bike.running = false;
    this.said = [];
    this.pointing.held.clear();
    playSound(g === 'ustad' ? 'applause' : 'ui-confirm', { strength: 0.6 });
    if (!this.won) {
      this.won = true;
      reward({
        mission: 'bikerepair',
        points: 10,
        bombs: 1,
        text: 'Mission done: +1 bomb',
      });
    }
  }

  // ------------------------------------------------------------------- smoke

  private cloud(n: number, thick: number, kind: 'blue' | 'black') {
    for (let i = 0; i < n; i += 1)
      this.puff(kind, this.bike.plugIn ? AT.pipeEnd : AT.plug, thick, 0.03, 1);
  }
  private puff(
    kind: 'blue' | 'black' | 'dust',
    at: P3,
    thick: number,
    wide: number,
    blow: number,
  ) {
    const r = () => Math.random() - 0.5;
    const o = this.onBike(at, this.w);
    // Out of the pipe to the back; from the open head to the side.
    const pipe = at === AT.pipeEnd;
    this.v
      .set(
        pipe ? -0.75 - 0.6 * Math.random() : r() * 0.3,
        0,
        pipe ? r() * 0.3 : -0.35,
      )
      .multiplyScalar(blow)
      .transformDirection(this.stand.matrixWorld)
      .multiplyScalar(blow * (pipe ? 0.9 : 0.35));
    this.smokes[kind].emit({
      x: o.x + r() * wide,
      y: o.y + r() * wide,
      z: o.z + r() * wide,
      vx: this.v.x,
      vy:
        kind === 'dust'
          ? -0.05 - 0.1 * Math.random()
          : 0.1 + 0.14 * Math.random(),
      vz: this.v.z,
      life: 1.1 + 0.8 * Math.random(),
      from: pipe ? 0.06 : 0.03,
      to: pipe ? 0.55 : 0.2,
      thick,
    });
  }
  private smoke(dt: number) {
    this.smokeIn -= dt;
    if (this.bike.running && this.smokeIn <= 0) {
      this.smokeIn = this.phase === 'ride' ? 0.06 : 0.12;
      this.puff('blue', AT.pipeEnd, 0.42, 0.02, 1);
    }
    this.smokes.blue.update(dt);
    this.smokes.black.update(dt);
    this.smokes.dust.update(dt);
    this.corner.update(dt);
  }

  // ------------------------------------------------------------------ people

  private people(dt: number) {
    const a = this.friend;
    if (!a) return;
    const { phase } = this;
    if (phase === 'push') {
      // Behind the rail, as fast as the bike.
      this.onBike([-1.5, 0, 0], this.v);
      const yaw = this.stand.rotation.y - Math.PI / 2;
      if (this.t < 1.1) {
        a.go(dt, this.v.x, this.v.z, 2.6);
        if (this.t < 0.05)
          a.place(this.v.x, this.root.position.y, this.v.z, yaw);
      } else a.follow(dt, this.v.x, this.v.z);
      a.face(dt, yaw, 7);
      this.onBike([1, 1.1, 0], a.look);
      a.update(dt);
    } else {
      const talks = phase === 'end' || this.said.some((s) => s.who);
      if (phase === 'ride') this.onBike([0, 1.1, 0], a.look);
      else if (talks) this.world(0.1, 1.45, -2, a.look);
      else {
        const s = this.near && spotOf(this.near);
        const at = s ? s.at : VIEWS.whole.look;
        this.world(at[0], at[1], at[2], a.look);
      }
      if (phase === 'ride') {
        if (!a.busy && this.t < 6) a.play(CHEER, 0, 1.1);
        a.face(dt, Math.atan2(a.at.x - a.look.x, a.at.z - a.look.z), 3);
      }
      this.bored -= dt;
      if (phase === 'work' && this.bored < 0 && !a.busy && !this.pending) {
        a.play(this.moods % 2 ? HIPS : WATCH);
        this.moods += 1;
        this.bored = 10 + (this.moods % 3) * 4;
      }
      a.push(dt, 0, 0, 6);
      a.update(dt);
    }
    // They look at what you touch, and after you when you ride.
    this.focus.lerp(
      phase === 'push' || phase === 'ride'
        ? this.onBike([0, 1, 0], this.v)
        : a.look,
      1 - Math.exp(-dt * 5),
    );
    this.others.update(dt, this.focus, this.ctx.camera);
    const { rider } = this;
    if (rider?.root.visible) {
      rider.look.set(6, 1.1, 0);
      if (phase === 'push' && this.push.since < 0.4)
        rider.look.set(-3, 1.2, 0.6);
      rider.update(dt);
    }
  }

  // ----------------------------------------------------------------- picture

  private signs() {
    let lit: Spot | undefined;
    const camera = this.ctx.camera as THREE.PerspectiveCamera;
    const eye = this.v.copy(camera.position).applyMatrix4(this.back);
    SPOTS.forEach((s, i) => {
      const dot = this.dots[i]!;
      const on = (dot.visible =
        this.shown(s) && !this.splash.on && !this.glance);
      if (!on) return;
      this.dotAt(s, dot.position);
      const far =
        eye.distanceTo(dot.position) * Math.tan((camera.fov * Math.PI) / 360);
      const hot = s.part === this.hover;
      dot.scale.setScalar(
        far * (hot ? 0.09 : 0.055 + 0.006 * Math.sin(this.time * 3 + i)),
      );
      dot.material.opacity = hot ? 1 : 0.72;
      if (hot) lit = s;
    });
    const { tag } = this;
    tag.sprite.visible = Boolean(lit);
    if (lit) {
      this.dotAt(lit, tag.sprite.position);
      const far =
        eye.distanceTo(tag.sprite.position) *
        Math.tan((camera.fov * Math.PI) / 360);
      tag.size(far * 0.68);
      tag.sprite.position.y += far * 0.13;
      const near = this.near === lit.part && this.view === lit.view;
      const word =
        near && this.bike.can(lit.part).ok
          ? `Hold: ${lower(lit.name(this.bike))}`
          : lit.name(this.bike);
      tag.draw(`${word}|${near}`, (c) =>
        drawKey(c, tag.w, tag.h, 'E', word, near),
      );
    }
    this.pointing.cursor(this.phase === 'work' && this.hover ? 'pointer' : '');
  }

  private film(dt: number) {
    const { still, pointer } = this.pointing;
    const { shot } = this;
    const moving = this.phase === 'push' || this.phase === 'ride';
    if (moving) {
      this.chase(dt);
      return;
    }
    const s = this.glance && spotOf(this.glance.part);
    const v = VIEWS[s ? s.view : this.view];
    shot.at.set(...v.at);
    shot.look.set(...v.look);
    if (!still && Math.abs(pointer.x) <= 1 && !this.fixer.act) {
      // The head moves a little with the mouse, to look past things.
      const d = shot.at.distanceTo(shot.look) * 0.06;
      shot.at.x -= pointer.x * d;
      shot.at.y += pointer.y * d * 0.6;
    }
    if (this.phase === 'end' && !still) {
      const a = -Math.PI / 2 + 0.35 * Math.sin(this.t * 0.3);
      // The menu stands in the middle: bike and friend beside it, at the left.
      const x = Math.cos(a),
        z = Math.sin(a);
      shot.at.set(x * 3.3, 1.3, z * 3.3);
      shot.look.x += z * 1.25;
      shot.look.z -= x * 1.25;
    }
    shot.at.applyMatrix4(this.root.matrixWorld);
    shot.look.applyMatrix4(this.root.matrixWorld);
    shot.fov = v.fov;
    const rate = this.cut ? 1e6 : this.view === 'kick' ? 9 : 5;
    this.cut = false;
    this.pointing.film(dt, shot, rate, v.wide);
  }
  private readonly turnY = new THREE.Matrix4();
  /** Camera of push start and lap: beside it, then from the seat, then beside it. */
  private chase(dt: number) {
    const { shot, stand, inside } = this;
    const seat =
      this.phase === 'ride' && this.t > 2.6 && this.stopAt - this.way > 7;
    if (this.rider) this.rider.root.visible = !seat;
    if (seat) {
      // Your own eyes over your own hands.
      this.onBike([-0.3, 1.43, 0], shot.at);
      const look = this.v.set(1, 1.18 - 0.02 * Math.sin(this.time * 23), 0);
      shot.look.copy(look).applyMatrix4(stand.matrixWorld);
      shot.fov = 66;
      gripHand(this.fixer);
      otherGrip(this.fixer);
      this.pointing.film(dt, shot, 1e6, 0);
      const { camera } = this.pointing;
      camera.up.set(0, Math.cos(this.lean * 0.6), 0);
      camera.rotateZ(-this.lean * 0.6);
      this.wasSeat = true;
      return;
    }
    if (this.wasSeat) {
      this.limbs.rest('l', 0.05);
      this.limbs.rest('r', 0.05);
      this.wasSeat = false;
      this.cut = true;
    }
    // Only the heading of the bike, not its wobble.
    this.turnY.makeRotationY(stand.rotation.y).setPosition(stand.position);
    const ride = this.phase === 'ride';
    shot.at
      .set(ride ? 1.5 : 1.75, ride ? 0.95 : 1.15, inside * (ride ? 2.5 : 2.9))
      .applyMatrix4(this.turnY);
    shot.look.set(ride ? -0.05 : -0.5, 0.82, 0).applyMatrix4(this.turnY);
    shot.fov = 46;
    this.pointing.film(dt, shot, this.cut ? 1e6 : 4.2, 0.5);
    this.cut = false;
  }
  private wasSeat = false;

  // ----------------------------------------------------------------- reading

  private aim(): string | undefined {
    const { bike, name } = this;
    if (this.phase === 'push')
      return this.push.puffed
        ? `${name} needs some air. Wait.`
        : 'Press Space when the needle is in the green.';
    if (this.phase === 'ride')
      return 'It runs! Once round the yard. W: more gas, H: horn.';
    if (this.phase !== 'work') return undefined;
    if (this.splash.on) return 'Wipe your face.';
    if (this.stall > 0) return 'It runs, but nothing moves …';
    if (!bike.lidOn && (bike.running || bike.wants))
      return 'Shut the tank first: hold the mouse on its lid.';
    if (bike.running) return 'It runs! Get on: Space.';
    if (bike.wants) return `Get on, ${name} pushes: Space.`;
    if (bike.honks && this.honked < 4) return 'The horn is stuck. Hit it!';
    if (!bike.kicks) return 'Kick the bike once: Space. Then look and listen.';
    if (this.fixer.act) return 'Keep holding.';
    if (this.fine && !bike.faults.length) return 'Try it: kick with Space.';
    if (this.near)
      return 'Hold the mouse on a part to work on it. S: step back.';
    return 'Find what is wrong. Click a part to look at it.';
  }

  /** What a key or the mouse does at this moment. */
  private keysNow(): [key: string, does: string][] {
    const { bike, phase } = this;
    if (phase === 'push')
      return this.push.puffed
        ? []
        : [['Space', this.push.ready ? 'NOW!' : 'wait for the green']];
    if (phase === 'ride') {
      const out: [string, string][] = [
        ['Hold W', 'more gas'],
        ['Hold H', 'horn'],
      ];
      if (this.t > 2.5) out.push(['E', 'end the lap']);
      return out;
    }
    if (phase !== 'work' || this.splash.on || this.pending || this.stall > 0)
      return [];
    const { act } = this.fixer;
    if (act)
      return act.rub
        ? [
            ['Hold click or E', 'keep holding'],
            ['Mouse', 'rub it'],
          ]
        : [['Hold click or E', 'keep holding']];
    const goes: [string, string] = [
      'Space',
      bike.running || bike.wants ? 'get on' : 'kick start',
    ];
    const near = this.near && spotOf(this.near),
      repaired = this.fine && !bike.faults.length;
    // Hands work on the part one is bent over. What is repaired is left alone.
    const work: [string, string] =
      near && !repaired && this.view === near.view && bike.can(near.part).ok
        ? ['Hold click or E', lower(near.name(bike))]
        : ['Click', 'look at a part'];
    const out: [string, string][] =
      repaired || !bike.kicks || bike.running ? [goes, work] : [work, goes];
    out.push(['A / D', 'next part']);
    if (this.view !== 'whole') out.push(['S', 'step back']);
    out.push(['H', 'ask your friend']);
    return out;
  }

  hud(): MiniGameHud {
    const { job, name } = this;
    const total = this.mode === 'mystery' ? '' : ` of ${JOBS.length}`;
    const score = `${name}’s bike`,
      status =
        this.phase === 'end'
          ? 'It runs.'
          : this.bike.honks
            ? 'The horn is stuck: hit it!'
            : this.ctx.friends
              ? `${this.ran.size}${total} run, all friends together`
              : `Bike ${this.round + 1}${total}`;
    if (this.phase === 'end') {
      const last =
        !this.ctx.friends &&
        this.mode === 'friends' &&
        this.round === JOBS.length - 1;
      return {
        score,
        status,
        help: 'Press a number or click',
        keys: [['1 / 2', 'choose']],
        question: {
          menu: 'It runs!',
          text: `${job.answer}. ${PRAISE[this.grades.at(-1) as keyof typeof PRAISE]} ${name}: “${job.thanks}”`,
          options: last
            ? ['Start over with the first friend', 'Wash your hands and go']
            : ['Next friend', 'Wash your hands and go'],
          low: true,
        },
      };
    }
    const { act, p } = this.fixer;
    const goal = this.aim();
    return {
      score,
      status,
      help:
        this.phase === 'push'
          ? 'Space or click: let the clutch go'
          : this.phase === 'ride'
            ? 'W more gas · H horn · E enough'
            : 'Click: look · Hold: do it · Space: kick · S: step back · H: ask your friend',
      keys: this.keysNow(),
      ...(goal ? { goal } : {}),
      ...(act && p > 0 ? { charge: p } : {}),
      world: {
        low: true,
        captions: this.said.map(({ key, who, text }) => ({
          key,
          text,
          ...(who ? { who } : {}),
        })),
        ...(act
          ? {
              meters: [
                { label: 'Your hands', value: p, tone: 'good' as const },
              ],
            }
          : {}),
        ...(this.phase === 'push'
          ? {
              panel: {
                title: 'Push start',
                text: 'Speed',
                options: [],
                needle: {
                  at: Math.min(1, this.push.v / 3.4),
                  from: BITE[0] / 3.4,
                  to: BITE[1] / 3.4,
                },
                foot: 'Space in the green',
              },
            }
          : {}),
        state: [
          this.phase,
          this.round,
          this.view,
          this.work,
          this.bike.running,
          this.bike.faults.join('+'),
          this.bike.wants,
        ].join('|'),
      },
    };
  }

  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const n = this.grades.length,
      best = this.grades.filter((g) => g === 'ustad').length;
    return (this.made ??= {
      details: [
        ownBest(`bikerepair:${this.mode}`, n, 'bikes in one visit'),
        AGAIN_HINT,
      ],
      summary: n
        ? `${n} ${n === 1 ? 'bike runs' : 'bikes run'} again${best ? ` · ${best === n ? 'every one' : best} like an ustad` : ''}`
        : 'The bike still stands there',
      score: { repaired: n, ustad: best },
    });
  }
  private made?: MiniGameResult;

  dispose() {
    for (const loop of [this.engine, this.horn, this.wind, this.pour])
      loop?.stop(0.1);
    this.pointing.dispose();
    this.undoBody();
    this.tag.dispose();
    this.dot?.dispose();
    for (const d of this.dots) d.material.dispose();
    this.smokes.blue.dispose();
    this.smokes.black.dispose();
    this.smokes.dust.dispose();
    this.splash.dispose();
    this.corner.dispose();
    this.others.dispose();
    this.limbs.dispose();
    this.model.dispose();
    this.edge.dispose();
    for (const a of this.friends.values()) a.root.removeFromParent();
    this.rider?.root.removeFromParent();
    this.players.dispose();
    this.stand.removeFromParent();
    this.root.removeFromParent();
  }
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** A small ring of light: here is something to look at. */
function dotTexture() {
  if (typeof document === 'undefined') return undefined;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(32, 32, 22, 0, 7);
  g.lineWidth = 9;
  g.strokeStyle = '#0c113099';
  g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = '#ffd68f';
  g.stroke();
  g.beginPath();
  g.arc(32, 32, 7, 0, 7);
  g.fillStyle = '#fff3d6';
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const bikerepair: MiniGameDef = {
  id: 'bikerepair',
  title: 'The bike won’t start',
  modes: [
    { id: 'friends', label: 'Seven friends' },
    { id: 'mystery', label: 'Mystery faults' },
  ],
  card,
  start: (ctx, mode) =>
    new RepairSession(ctx, mode === 'mystery' ? 'mystery' : 'friends'),
};
