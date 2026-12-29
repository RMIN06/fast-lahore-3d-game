import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import './film.css';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { lookTo, shake } from '../../fx/screen';
import { air } from '../../realism/atmosphere';
import type { PersonId } from '../../realism/people';
import { audioEngine } from '../../state/audio-store';
import { useAppStore } from '../../state/app-store';
import { reward, useConductStore } from '../../state/conduct-store';
import { usePlayerStore } from '../../state/player-store';
import { FOV } from '../../state/camera-store';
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
import { nearest } from '../../driving/api';
import type { Circle } from '../../driving/parts';
import { carFor } from '../free/car';
import { LastNight } from '../../opening/game';
import { LAST_NIGHT } from '../../opening/script';
import { bestOf, clockText, noteBest } from '../world/best';
import { LastSeconds, WorldGame } from '../world/flow';
import { Beacon } from '../world/marks';
import { Somebody } from '../world/people';
import { ground, walk, wayLength } from '../world/routes';
import { into, outOf } from './block';
import {
  CATCHES,
  findTime,
  Fuse,
  keener,
  plantTime,
  tour,
  WARN,
} from './clock';
import { coverSkin, COVER, CoverUp } from './covers';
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
import { DOWN, Hands, Hero, LIT, PLANT, PULL, SLAM, TAKE } from './hero';
import { placesOf } from './places';
import type { Hide, Places } from './places';
import {
  BOX_FIRST,
  CAR_WAIT,
  carSafe,
  isFilm,
  mayRide,
  mostHeld,
  NEED,
  URDU,
} from './rules';
import type { Step } from './rules';
import { SafeLine, TABLE } from './safe';
import { beepPause, NEAR, pick, Search } from './search';
import { HOLDS, Seeker } from './seeker';
import { melt, part, Thud, ToyBox, ToyKit } from './toy';
import { BIG, CORNERS, LATE, LONG } from './wreck/fall';
import { cupPlace, openRuins } from './ruins';
import { Show } from './wreck/show';

// Bomb F Block. The university wants the old block gone and took the cheapest
// offer: the students. Four toy boxes, four corners, one guard whom nobody told;
// next day everybody is sent out, a button, a countdown, and the block comes down.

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
/** So long the fall may give no news before the game gives up (s). */
const PATIENCE = 60;
const COUNT = 10;
const REACH = 2.6;
/** The box one walks to stays the same until another is so much nearer (m). */
const LOYAL = 8;
/** The hero stands so far in front of the point of the line, at the table (m). */
const AT_TABLE = TABLE - 0.62;
/** When the button works the view goes to the table once (s), and one stands so far from it (m). */
const TURN = 0.9,
  BEFORE_TABLE = 1.9;
/** The cup stands on a heap of bricks: in view, not at one's feet (m). */
const PLINTH = 0.55;
/** One look at the cup before the end (s). */
const SIP = 1.5;
/** The end when it is lost: black, the picture, and the card (s). */
const LOST = { dark: 0.5, card: 6.5, skip: 1.5 } as const;
/** One hears that he is near (m). */
const HEARS = 32;
/** Evenings won, among the best results of this browser. */
const EVENINGS = 'bombfblock-evenings';
/** In the ruins the dust is this old at once, and ages this much faster at first (s). */
const DUST = { from: 21, faster: 2.2, until: 6 } as const;

/** One box that waits to be found. */
export interface Hidden {
  readonly hide: Hide;
  readonly box: ToyBox;
  readonly cover: CoverUp;
  readonly search: Search;
  readonly at: Vec3;
  beep: number;
  /** Seconds since its last beep. */
  since: number;
  wall?: RAPIER.Collider | undefined;
}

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
  protected s = 0;
  readonly show: Show;
  protected readonly at: Places;
  protected readonly kit = new ToyKit();
  private readonly skin = coverSkin();
  /** The one the arrow and the hint are about stands first. */
  protected readonly hidden: Hidden[] = [];
  /** The box that is being picked up. */
  protected taking?:
    { it: Hidden; t: number; from: Vec3; thud: boolean } | undefined;
  private readonly hands: Hands;
  private readonly thud: Thud;
  protected found1 = false;
  /** Somebody has been told how to search without an arrow. */
  private told = false;
  protected readonly placed: (ToyBox | undefined)[] = [
    undefined,
    undefined,
    undefined,
    undefined,
  ];
  private readonly rings: Beacon[];
  /** Boxes in the bag. */
  have: number;
  caught = 0;
  protected guard?: Guard | undefined;
  protected chasing = 0;
  /** While one looks for the boxes somebody looks for them as well. */
  protected seeker?: Seeker | undefined;
  private seekAt = 0;
  /** What is left of the evening. */
  protected fuse?: Fuse | undefined;
  private readonly ticks = new LastSeconds(WARN);
  /** Evenings won before this one: each makes the next one harder. */
  protected readonly evening: number;
  private why: 'time' | 'caught' = 'time';
  private collector?: Somebody;
  private readonly hero: Hero;
  protected planting?:
    | {
        corner: number;
        box: ToyBox;
        t: number;
        heard: number;
        eye: readonly [number, number];
      }
    | undefined;
  protected safe?: SafeLine;
  private readonly crowd: Runner[] = [];
  protected inside = PEOPLE;
  /** The same people from above, for the brakes; the last one is the table. */
  private readonly circles: Circle[] = [];
  private readonly car = carFor({
    people: () => this.fromAbove(),
    accident: () => this.stand(),
    safe: () => this.own || isFilm(this.step),
  });
  /** Seconds that everybody has waited for the car. */
  private carWait = 0;
  private readonly loops: Partial<
    Record<'siren' | 'rumble' | 'alarm', FxLoop>
  > = {};
  private flock?: Flock;
  private count = COUNT + 1;
  private beepAt = 0;
  /** Way from the box in the countdown to its camera. */
  private near4?: readonly [number, number];
  /** The view goes to the table. */
  protected turn?:
    | {
        eye: THREE.Vector3;
        look: THREE.Quaternion;
        /** Where one stands then, and what one sees from there. */
        at: Vec3;
        eye1: THREE.Vector3;
        look1: THREE.Quaternion;
      }
    | undefined;
  /** Brought to the table: held keys do not run on past the button. */
  private stays = false;
  /** Seconds since the cup was taken, and the way from it to the eyes. */
  protected sip?: { t: number; way: readonly [number, number] } | undefined;
  private glow?: THREE.Sprite;
  /** Seconds since the first blast. */
  private bang = -1;
  private shots: Shot[] = [];
  private cues: Cue[] = [];
  private cue = 0;
  /** Seconds without news from the fall that is being worked out. */
  private waited = 0;
  private share = 0;
  private warm = 0;
  protected cup?: Cup;
  private lines: { key: number; who?: string; text: string; until: number }[] =
    [];
  private key = 0;
  private readonly view1: View = { eye: [0, 0, 0], aim: [0, 0, 0], fov: 50 };
  protected own = false;
  private readonly page = globalThis.document?.documentElement;
  private paid = false;
  private sign?: ReturnType<typeof useConductStore.getState>['won'];

  constructor(ctx: MiniGameContext) {
    super(ctx, { goal: '', steps: [], keys: [] });
    this.phase = 'play';
    live.game = this;
    this.undo.push(() => {
      if (live.game === this) live.game = undefined;
    });
    fxWant('bomb');
    const { campus } = loadedCampus;
    this.at = placesOf(campus, walkMap.query!, this.hideouts());
    this.pretend({ minutes: EVENING, weather: FAIR, hold: true, empty: true });
    this.view('first');
    this.show = new Show(
      this.root,
      this.at.block,
      ctx.renderer?.capabilities.getMaxAnisotropy() ?? 4,
    );
    this.undo.push(() => this.show.dispose(this.sky()));
    this.undo.push(() => {
      this.kit.dispose();
      this.skin.dispose();
    });
    this.thud = new Thud(this.root, this.kit);
    this.hands = new Hands(this.root, this.skin);
    this.undo.push(() => this.hands.dispose());
    this.hero = new Hero(this.root);
    this.undo.push(() => this.hero.dispose());
    this.undo.push(() => {
      this.offDuty();
      this.sendAway();
      if (this.collector) air.uTorch.value.set(0, -1000, 0, 0);
      this.collector?.dispose();
      this.crowd.forEach((p) => p.body.dispose());
      this.hidden.splice(0).forEach((h) => this.clearAway(h));
      if (this.taking) this.clearAway(this.taking.it);
      this.placed.forEach((b) => b?.dispose());
      this.planting?.box.dispose();
      this.safe?.dispose();
      this.cup?.dispose();
      Object.values(this.loops).forEach((l) => l.stop(0.4));
      audioEngine.setCalm(1);
      this.showWon();
      this.page?.classList.remove('playing-film');
      this.lens(FOV.first);
    });
    this.have = this.held();
    this.evening = this.evenings();
    this.rings = this.at.corners.map((c) => {
      const b = new Beacon(this.root, 0xff6a3c, 1.1, 6);
      b.move(c.at);
      b.group.visible = false;
      return b;
    });
    if (this.have < NEED) this.hide();
    const look = this.have < NEED ? this.hidden[0]!.at : this.at.middle;
    this.comeBack();
    // Out of the car before the player stands where they stood.
    this.undo.push(() => this.car.dispose());
    this.place(this.at.start, look);
    this.tell(
      'The university wants F Block gone and took the cheapest offer. Us.',
      FRIEND,
      6,
    );
    if (this.evening > 0)
      this.say(`Evening ${this.evening + 1}. Less time`, 'plain', 2.6);
    if (this.have >= NEED) this.go('plant');
    else this.setFuse('find');
  }

  // ---- what a group of friends does in another way (src/multiplayer/games)

  protected hideouts() {
    return bombData.hides;
  }
  /** Boxes in the bag at the start. */
  protected held() {
    return mostHeld(useConductStore.getState().progress.bombs);
  }
  /** How often the block has come down already. */
  protected evenings() {
    return bestOf(EVENINGS) ?? 0;
  }
  /** So many catches end the evening. */
  protected get patience(): number {
    return CATCHES;
  }
  /** Does somebody go about while one looks for the boxes? */
  protected get searched(): boolean {
    return true;
  }
  /** The clock has run out here. */
  protected over(dt: number): boolean {
    void dt;
    return this.fuse?.out ?? false;
  }
  /** The four bombs are used up. */
  protected spend() {
    for (let i = 0; i < NEED; i += 1) useConductStore.getState().takeBomb();
  }
  /** This box is yours now. */
  protected picks(h: Hidden) {
    void h;
  }
  protected hire() {
    this.guard = new Guard(
      this.ctx,
      this.root,
      this.at.round,
      keener(bombData.guard, this.evening),
      0.5,
    );
    this.guard.onCough = () => this.cough(this.guard!);
  }
  protected patrol(dt: number, player: readonly number[]) {
    this.guard?.update(dt, player);
  }
  /** How sure the guard is that he sees somebody, 0..1. */
  protected get sure() {
    return this.guard?.sure ?? 0;
  }
  /** Two boxes stand: now he begins to wonder. */
  protected wonders() {
    this.guard!.suspect(Math.floor(this.ctx.random() * 3));
  }
  protected chases() {
    this.guard!.chase();
    // The first evening forgives a little.
    if (this.caught === 2 && this.evening === 0)
      this.guard!.change({ ...bombData.guard, ...bombData.guard.easy });
  }
  /** Back to his round. */
  protected resumes() {
    this.guard?.again(this.at.start);
  }
  protected offDuty() {
    this.guard?.dispose();
    this.guard = undefined;
  }
  /** Everybody who plays has come to the safe line. */
  protected gathered(there: boolean) {
    return there;
  }
  protected cough(guard: Guard) {
    const { at } = guard;
    playSound('cough-low', { at: [at[0], at[1] + 1.5, at[2]] });
    this.tell('Khh-hm! … Who is there?', GUARD, 2.4);
  }

  // ---- small helpers

  private sky(): THREE.Scene {
    let top: THREE.Object3D = this.root;
    while (top.parent) top = top.parent;
    return top as THREE.Scene;
  }
  protected tell(text: string, who?: string, seconds = 5) {
    this.key += 1;
    this.lines = [
      ...this.lines,
      { key: this.key, text, until: this.t + seconds, ...(who ? { who } : {}) },
    ].slice(-2);
  }
  /** E just now. One pressed long before, or far away, must not set anything off. */
  protected pressed() {
    return this.ctx.input.take('interact', 0.25) !== undefined;
  }
  protected go(step: Step) {
    this.step = step;
    this.s = 0;
    if (step !== 'find') this.sendAway();
    if (step === 'plant') this.night();
    else if (step !== 'find') this.fuse = undefined;
  }
  private readonly long = (a: Vec3, b: Vec3): number => {
    const way = walk(walkMap.query!, a, b);
    return way ? wayLength(way) : 1.4 * Math.hypot(a[0] - b[0], a[2] - b[2]);
  };
  private setFuse(step: 'find' | 'plant') {
    const { corners, start } = this.at;
    if (step === 'find') {
      const stops = this.hidden.map((h) => h.hide.stand);
      this.fuse = new Fuse(
        findTime(tour(start, stops, this.long), stops.length, this.evening),
      );
      return;
    }
    const feet = this.ctx.player.feet(),
      there = Math.min(...corners.map((c) => this.long(feet, c.at)));
    const [first, ...rest] = corners.map((c) => c.at);
    this.fuse = new Fuse(
      plantTime(there, tour(first!, rest, this.long), NEED, this.evening),
    );
  }
  /** The clock of the evening. True: it is over. */
  private burn(dt: number): boolean {
    const { fuse } = this;
    if (!fuse) return false;
    if (fuse.update(dt)) {
      this.say(`${WARN} seconds!`, 'bad', 1.8);
      this.tell('Jaldi! The night is nearly over!', FRIEND, 4);
    }
    this.ticks.update(fuse.left);
    // What one has begun may be finished.
    if (this.planting || this.taking || this.chasing > 0) return false;
    if (!this.over(dt)) return false;
    this.lose('time');
    return true;
  }
  /** The picture is a film now: no plates over it. */
  private film(on: boolean) {
    this.own = on;
    this.page?.classList.toggle('playing-film', on);
    // It is played with one's own eyes, whatever the view was before.
    if (!on) this.lens(FOV.first);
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
    const { R, world, luck } = this.ctx;
    // Friends look for the same boxes.
    const random = luck?.('boxes') ?? this.ctx.random;
    for (const hide of pick(this.at.hides, NEED - this.have, random)) {
      const box = new ToyBox(this.root, this.kit),
        { at, foot, yaw, lift, cover } = hide;
      // Never quite straight: somebody has thrown it there.
      box.put(at, yaw + (random() - 0.5) * 0.3);
      const half = COVER[cover].solid?.(lift);
      const wall =
        half &&
        world.createCollider(
          R.ColliderDesc.cuboid(...half)
            .setTranslation(foot[0], foot[1] + half[1], foot[2])
            .setRotation({
              x: 0,
              y: Math.sin(yaw / 2),
              z: 0,
              w: Math.cos(yaw / 2),
            }),
        );
      this.hidden.push({
        hide,
        box,
        cover: new CoverUp(this.root, this.skin, cover, foot, yaw, lift),
        search: new Search(),
        at,
        beep: random(),
        since: 9,
        wall,
      });
    }
    this.near();
    this.drawAll(true);
  }
  /**
   * Everything of the search is drawn once at the start, wherever one looks, the
   * hands and the dust deep under the ground: the first find must not stop.
   */
  private drawAll(on: boolean) {
    for (const h of this.hidden)
      for (const g of [h.box.group, h.cover.group])
        g.traverse((o) => (o.frustumCulled = !on));
    this.hands.warm(on);
    this.thud.warm(on);
  }
  protected open(h: Hidden) {
    // At once: nobody gets stuck between a cover and a wall.
    if (h.wall?.isValid()) this.ctx.world.removeCollider(h.wall, true);
    h.wall = undefined;
  }
  protected clearAway(h: Hidden) {
    this.open(h);
    h.cover.dispose();
    h.box.dispose();
  }
  /** Nearest first: that one gets the arrow and the hint. */
  private near() {
    const f = this.ctx.player.feet();
    const now = this.hidden[0];
    const d = (h: Hidden) =>
      Math.hypot(h.at[0] - f[0], h.at[2] - f[2]) - (h === now ? LOYAL : 0);
    this.hidden.sort((a, b) => d(a) - d(b));
    // Nobody has to guess how it works: the arrow shows the first one itself.
    if (!this.found1) this.hidden.forEach((h, i) => (h.search.led = i === 0));
  }
  private sendAway() {
    this.seeker?.dispose();
    this.seeker = undefined;
  }
  /** Somebody else looks for the boxes: from the first find on. */
  private searching(dt: number) {
    const next = this.hidden[0];
    if (!this.searched || !this.found1 || !next) return;
    const { player } = this.ctx,
      feet = player.feet();
    if (!this.seeker) {
      const { easy, ...hard } = bombData.guard;
      const plan = this.evening ? hard : { ...hard, ...easy };
      const s = (this.seeker = new Seeker(
        this.ctx,
        this.root,
        walkMap.query!,
        this.at.gate,
        keener(plan, this.evening),
      ));
      s.onRun = () => {
        playSound('whistle-long', { strength: 0.7 });
        this.tell('Oye! Ruko! What do you have in that bag?', GUARD, 4);
        this.say('Run!', 'bad', 1.6);
      };
      s.onLost = () => this.tell('Hah … hah … these young people …', GUARD, 3);
      this.seekAt = 0;
      this.tell(
        `${GUARD} has heard the beeping. He looks for the boxes too. Stay out of his light!`,
        FRIEND,
        7,
      );
    }
    const s = this.seeker;
    this.seekAt -= dt;
    if (this.seekAt <= 0) {
      this.seekAt = 1;
      s.seek(next.hide.area, feet);
    }
    // In a car nobody looks like a thief of boxes.
    if (this.car.riding) s.lose();
    s.update(dt, feet, this.car.riding ? 0 : 1);
    if (s.runs && !this.taking && this.away(s.at) < HOLDS) this.nabbed();
  }
  /** He has somebody by the sleeve. */
  private nabbed() {
    this.caught += 1;
    this.chasing = 0.001;
    this.seeker!.lose();
    this.lines = [];
    this.say('He has you', 'bad', 1.6);
  }
  protected find(dt: number) {
    if (this.chasing > 0) return this.chased(dt);
    if (this.s > 0.3 && this.s - dt <= 0.3) this.drawAll(false);
    this.thud.update(dt);
    if (this.taking) this.take(dt);
    let close: Hidden | undefined;
    for (const h of this.hidden) {
      const d = this.away(h.at);
      h.search.update(dt, d);
      h.beep -= dt;
      h.since += dt;
      if (h.beep < 0) {
        h.beep = beepPause(d);
        h.since = 0;
        if (d < 45)
          fxPlay('fx-bomb-beep', {
            at: [h.at[0], h.at[1] + 0.3, h.at[2]],
            gain: 0.8,
          });
      }
      h.box.light(h.since < 0.22 ? 1 : 0.1, 0.62 + Math.min(0.9, d * 0.025));
      h.box.tick(this.t);
      if (d < REACH && (!close || d < this.away(close.at))) close = h;
    }
    if (this.s % 2 < dt) this.near();
    this.searching(dt);
    if (this.chasing > 0) return;
    const first = this.hidden[0];
    if (first?.search.alone && !this.told) {
      this.told = true;
      this.tell('It beeps. Look behind and under things.', FRIEND, 6);
    }
    if (
      this.s > 7 &&
      this.s - dt <= 7 &&
      !this.car.riding &&
      nearest(this.ctx.player.feet(), 60)
    )
      this.tell('Far to walk? Take a car or a motorbike: E.', FRIEND, 6);
    if (!close && !this.taking && this.car.offer() && this.pressed())
      this.car.take();
    if (close && !this.car.riding && !this.taking && this.pressed()) {
      this.hidden.splice(this.hidden.indexOf(close), 1);
      this.found1 = true;
      this.picks(close);
      this.near();
      this.open(close);
      this.taking = {
        it: close,
        t: 0,
        from: this.ctx.player.feet(),
        thud: false,
      };
      this.hands.begin(close.at);
      fxPlay('fx-bomb-click', { at: close.at, rate: 0.7 });
    }
  }
  /** The cover makes way, two hands lift the box, and it goes into the bag. */
  private take(dt: number) {
    const now = this.taking!,
      { it } = now;
    now.t += dt;
    const { t } = now;
    it.cover.open(Math.min(1, t / TAKE.open) ** 0.8);
    if (!now.thud && t > TAKE.open * 0.8) {
      now.thud = true;
      this.thud.at(...it.hide.foot);
      fxPlay('fx-bomb-set', { at: it.at, gain: 0.5, rate: 1.4 });
    }
    // Its lamp blinks twice: found.
    const blink = (t - 0.5) / 0.2;
    it.box.light(blink > 0 && blink % 1 < 0.55 ? 1 : 0.1, 0.5);
    it.box.tick(this.t);
    this.hands.take(t, it.box, this.eyes());
    // Whoever walks on is not held back.
    const walks = this.away(now.from) > 0.25;
    if (t < TAKE.soon || (t < TAKE.end && !walks)) return;
    this.taking = undefined;
    this.hands.end();
    this.clearAway(it);
    this.bag();
  }
  private readonly chest = new THREE.PerspectiveCamera();
  /** The own eyes, also when one sees oneself from behind. */
  private eyes(): THREE.Camera {
    if (usePlayerStore.getState().mode !== 'third') return this.ctx.camera;
    const { player } = this.ctx,
      [x, y, z] = player.feet();
    this.chest.position.set(x, y + 1.6, z);
    this.chest.rotation.set(0, player.yaw(), 0);
    return this.chest;
  }
  protected bag() {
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
    if (this.have >= NEED) this.go('plant');
  }

  // ---- plant

  private night() {
    this.tell('Now one box at each corner of F Block.', FRIEND, 5);
    this.hire();
    this.setFuse('plant');
  }
  protected next(): number {
    let best = -1;
    this.at.corners.forEach((c, i) => {
      if (this.placed[i]) return;
      if (best < 0 || this.away(c.at) < this.away(this.at.corners[best]!.at))
        best = i;
    });
    return best;
  }
  protected plant(dt: number) {
    const { input, player } = this.ctx;
    this.patrol(dt, player.feet());
    this.blink(dt);
    this.thud.update(dt);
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
    if (this.sure >= 1) return this.found();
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
      // Flat for a moment when it lands, and when the straps are pulled.
      const bump = (at: number, long: number) =>
        p.t < at ? 0 : Math.max(0, 1 - (p.t - at) / long);
      p.box.squeeze(bump(DOWN, 0.16) + bump(PULL, 0.22));
      p.box.tick(this.t);
      if (p.t >= DOWN)
        p.box.light(
          p.t >= LIT ? 1 : p.t % 0.24 < 0.13 ? 0.8 : 0.15,
          p.t >= LIT ? 0.9 : 0.5,
          p.t >= LIT ? 1 : 0,
        );
      const cueAt = [DOWN, PULL, LIT, LIT + 0.16];
      while (p.heard < 4 && p.t >= cueAt[p.heard]!) {
        const at = p.box.at;
        if (p.heard === 0) {
          fxPlay('fx-bomb-set', { at });
          this.thud.at(...at);
        }
        if (p.heard === 1) fxPlay('fx-bomb-click', { at, rate: 0.75 });
        if (p.heard === 2) fxPlay('fx-bomb-click', { at });
        if (p.heard === 3) fxPlay('fx-bomb-beep', { at, gain: 1.3 });
        p.heard += 1;
      }
      if (p.t >= PLANT) {
        this.placed[p.corner] = p.box;
        p.box.squeeze(0);
        p.box.put([p.box.at[0], c.at[1], p.box.at[2]], p.box.group.rotation.y);
        this.up();
        this.have -= 1;
        this.stands();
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
      // The star looks a little towards the camera.
      const [ex, ez] = this.planting.eye,
        off = Math.atan2(ex, ez) - c.yaw;
      this.hero.plant(
        c.at,
        c.yaw,
        box,
        0.95 * Math.sin(Math.atan2(Math.sin(off), Math.cos(off))),
      );
      this.film(true);
    }
  }
  /** One more box stands at its corner. */
  protected stands() {
    const n = this.placed.filter(Boolean).length;
    this.say(n < NEED ? `${n} of ${NEED} corners` : 'Sab set.', 'good', 1.8);
    if (n < NEED && (n === 2 || this.evening > 0)) this.wonders();
    if (n < NEED) return;
    this.go('dark');
    lookTo({ black: 1 }, 0.9);
  }
  /** On the feet again. */
  protected up() {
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
    for (const b of this.placed) {
      b?.light(on ? 1 : 0.08, 0.9);
      b?.tick(this.t);
    }
  }
  protected found() {
    this.caught += 1;
    this.chasing = 0.001;
    if (this.planting) {
      this.planting.box.dispose();
      this.up();
    }
    this.chases();
    playSound('whistle-long', { strength: 0.8 });
    this.tell('Oye! Kaun hai? Put the chairs back!', GUARD, 4);
    this.say('He has seen you', 'bad', 1.6);
  }
  private chased(dt: number) {
    const before = this.chasing;
    this.chasing += dt;
    if (this.chasing >= 2.1 && this.caught >= this.patience)
      return this.lose('caught');
    if (before < 1.5 && this.chasing >= 1.5) lookTo({ black: 1 }, 0.35);
    if (before < 2.1 && this.chasing >= 2.1) {
      this.place(this.at.start, this.at.middle);
      if (this.step === 'plant') {
        this.resumes();
        this.patrol(0.01, this.at.start);
      }
    }
    if (this.chasing >= 2.5) {
      this.chasing = 0;
      lookTo({ black: 0 }, 0.6);
      const last = this.caught === this.patience - 1;
      this.tell(
        last
          ? 'Back at the car park. Once more, and the evening is over.'
          : 'He walked you to the car park. The boxes are still in your bag.',
        undefined,
        6,
      );
    }
  }

  // ---- lost

  protected lose(why: 'time' | 'caught') {
    if (this.step === 'lost') return;
    this.why = why;
    this.chasing = 0;
    if (this.planting) {
      this.planting.box.dispose();
      this.up();
    }
    this.lines = [];
    this.offDuty();
    this.rings.forEach((r) => (r.group.visible = false));
    this.go('lost');
    this.film(true);
    this.hold();
    lookTo({ black: 1 }, LOST.dark - 0.1);
    fxPlay('fx-bomb-click', { gain: 1.2, rate: 0.5 });
  }
  /** Till the black is there the picture stays. */
  private hold() {
    const { camera } = this.ctx,
      { x, y, z } = camera.position;
    const ahead = new THREE.Vector3(0, 0, -5).applyQuaternion(
      camera.quaternion,
    );
    this.look([x, y, z], [x + ahead.x, y + ahead.y, z + ahead.z], FOV.first);
  }
  /** He has collected everything, and the block stands behind him. */
  private lostView(dt: number) {
    if (this.s < LOST.dark) return this.hold();
    const { gate, back } = this.at,
      dx = back[0] - gate[0],
      dz = back[2] - gate[2],
      d = Math.hypot(dx, dz) || 1,
      [ux, uz] = [dx / d, dz / d];
    if (!this.collector) {
      this.collector = new Somebody(
        this.root,
        'guard',
        '#39424c',
        gate,
        Math.atan2(-ux, -uz),
      );
      this.hidden.splice(0).forEach((h) => this.clearAway(h));
      // The boxes in a row beside him, their lamps out.
      for (let i = 0; i < NEED; i += 1) {
        const box = (this.placed[i] ??= new ToyBox(this.root, this.kit)),
          side = 0.95 + i * 0.62;
        box.put(
          [
            gate[0] - uz * side + ux * 0.3,
            gate[1],
            gate[2] + ux * side + uz * 0.3,
          ],
          Math.atan2(ux, uz) + (i - 1.5) * 0.14,
        );
        box.light(0.02, 0.4);
      }
      lookTo({ black: 0 }, 0.6);
      this.say('F Block still stands', 'bad', 3.4);
      this.tell(
        this.why === 'time'
          ? 'Subah ho gayi, beta. Take your toys and go home.'
          : 'Three times, beta! Take your toys and go home.',
        GUARD,
        5.5,
      );
    }
    this.collector.update(dt);
    // His lamp stands on the ground and lights the two of them.
    air.uTorch.value.set(
      gate[0] + ux * 4.5 - uz * 2.2,
      gate[1] + 1.9,
      gate[2] + uz * 4.5 + ux * 2.2,
      6,
    );
    air.uTorchDir.value.set(-ux * 0.97, -0.2, -uz * 0.97, 0.75);
    const k = Math.min(1, (this.s - LOST.dark) / (LOST.card - LOST.dark)),
      far = 5.6 - 1.1 * k * (2 - k);
    this.look(
      [
        gate[0] + ux * far - uz * 1.7,
        gate[1] + 1.35,
        gate[2] + uz * far + ux * 1.7,
      ],
      [gate[0] - uz * 0.9, gate[1] + 1.45, gate[2] + ux * 0.9],
      50,
    );
    const on = this.s > LOST.dark + LOST.skip && this.pressed();
    if (this.s >= LOST.card || on) this.lost();
  }
  protected lost() {
    this.finish({
      summary:
        this.why === 'time'
          ? 'Time is up. F Block still stands.'
          : `${GUARD} caught you ${this.caught} times. F Block still stands.`,
      score: { points: 0, caught: this.caught },
      details: this.advice(),
    });
  }
  protected advice(): string[] {
    return [
      'The boxes you found stay in your bag for the next try.',
      this.why === 'time'
        ? 'Take a car for the long ways. It beeps faster when you are near.'
        : 'Walk behind him, never in his light. In a car he does not mind you.',
    ];
  }

  // ---- the next day

  private dark(dt: number) {
    if (this.s < 1) {
      this.patrol(dt, [0, 0, 0]);
      return;
    }
    if (this.guard) {
      this.offDuty();
      this.rings.forEach((r) => (r.group.visible = false));
      this.pretend({
        minutes: AFTERNOON,
        weather: FAIR,
        hold: true,
        empty: true,
      });
      // The next day the cars stand at their places again.
      this.car.tidy();
      this.stage();
      this.film(true);
    }
    const { show } = this;
    if (!show.ready) {
      if (show.share !== this.share) this.waited = 0;
      this.share = show.share;
      this.waited += dt;
      if (this.waited > PATIENCE) this.dud();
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
  /** Without the fall there is nothing to play for: say so at once. */
  private dud() {
    lookTo({ black: 0 }, 0.5);
    this.finish({
      summary: 'The boxes only said "pop". Please try once more.',
      score: { caught: this.caught },
    });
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
        wait: i * 0.5 + this.ctx.random() * 0.3,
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
  private atTable() {
    const { line, toBlock } = this.at;
    this.hero.stand(lineView(line, toBlock, 0, 0, AT_TABLE), toBlock);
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
    this.atTable();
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
    this.lines = [];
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
        p.body.goto(p.way, 4.7 + this.ctx.random() * 0.9);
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
  protected out(dt: number) {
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
    if (this.car.offer() && this.pressed()) this.car.take();
    const there = !this.car.riding && this.away(this.at.line) < 4;
    if (this.inside > 0 || this.crowd.some((p) => p.body.walking)) return;
    if (!this.gathered(there)) return;
    // Not for ever: it may be stuck, or burnt out.
    if (!this.carBack() && (this.carWait += dt) < CAR_WAIT) return;
    this.toButton();
  }
  protected toButton() {
    this.go('button');
    this.loops.siren?.stop(1.6);
    delete this.loops.siren;
    this.tell('You carried the boxes. You press it.', FRIEND, 6);
    // The table comes into view by itself, except for those who want a calm picture.
    this.toTable();
  }
  /** Is the car that one came with out of the way of the block? */
  private carBack(): boolean {
    const { last } = this.car,
      { line, toBlock, middle } = this.at;
    return !last || carSafe(last[0], last[1], line, toBlock, middle);
  }
  /** Everybody who is out, and the table. */
  private fromAbove(): readonly Circle[] {
    const list = this.circles;
    let n = 0;
    const put = (x: number, y: number, z: number, r: number) => {
      const c = (list[n] ??= { x, y, z, r });
      c.x = x;
      c.y = y;
      c.z = z;
      c.r = r;
      n += 1;
    };
    for (const p of this.crowd)
      if (!p.inside) put(p.body.at[0], p.body.at[1], p.body.at[2], 0.4);
    if (this.safe) {
      const { button } = this.safe;
      put(button.x, this.at.line[1], button.z, 0.8);
    }
    list.length = n;
    return list;
  }
  /** After an accident: at the start of the step, with everything found so far. */
  private stand() {
    const { start, middle, gate, line, back } = this.at;
    this.car.forget();
    this.carWait = 0;
    if (this.step === 'find')
      this.place(start, this.hidden[0]?.at ?? this.at.middle);
    if (this.step === 'plant') {
      if (this.planting) {
        this.planting.box.dispose();
        this.up();
      }
      this.place(start, middle);
      this.resumes();
    }
    if (this.step === 'out') this.place(gate, line);
    if (this.step === 'button') this.place(line, this.table());
    if (this.step === 'ruins') this.place(back, middle);
  }
  private toTable() {
    if (useAppStore.getState().settings.shake === false) return;
    const { line, toBlock } = this.at,
      { camera, player } = this.ctx,
      feet = player.feet();
    const at = ground(
      walkMap.query!,
      lineView(line, toBlock, 0, 0, TABLE - BEFORE_TABLE),
      1,
    );
    if (!at) return;
    // From behind oneself there is no way of the camera: one simply stands there.
    this.stays = true;
    if (usePlayerStore.getState().mode === 'third')
      return this.place(at, this.table());
    const tall = Math.max(1.4, Math.min(1.9, camera.position.y - feet[1])),
      eye1 = new THREE.Vector3(at[0], at[1] + tall, at[2]),
      { button } = this.safe!;
    this.turn = {
      eye: camera.position.clone(),
      look: camera.quaternion.clone(),
      at,
      eye1,
      // Level, as one stands there afterwards.
      look1: new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(
          eye1,
          new THREE.Vector3(button.x, eye1.y, button.z),
          camera.up,
        ),
      ),
    };
  }

  // ---- the button

  protected wait4(dt: number) {
    this.run(dt);
    this.blink(dt);
    this.safe!.update(dt, this.t, true);
    const { turn } = this;
    let early = false;
    if (turn) {
      const k = Math.min(1, this.s / TURN),
        s = k * k * (3 - 2 * k),
        { camera } = this.ctx;
      camera.position.lerpVectors(turn.eye, turn.eye1, s);
      camera.quaternion.slerpQuaternions(turn.look, turn.look1, s);
      camera.updateMatrixWorld();
      // Whoever presses on the way there need not wait.
      early = this.pressed();
      if (k < 1 && !early) return;
      this.turn = undefined;
      this.place(turn.at, this.table());
    }
    if (this.away(this.table()) > REACH || !(early || this.pressed())) return;
    this.push();
  }
  /** The red button. */
  protected push() {
    this.go('count');
    this.film(true);
    this.lines = [];
    this.hero.show(true);
    this.atTable();
    this.hero.do('press');
    this.count = COUNT + 1;
  }
  private table(): Vec3 {
    const { button } = this.safe!;
    return [button.x, button.y, button.z];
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
      const e = lineView(line, toBlock, -2.2, 1.5, 0.95 + AT_TABLE);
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
      this.earn();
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
    this.showWon();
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
  /**
   * The big blast: the four bombs are used up and the mission counts, both at
   * once. Whoever leaves before keeps the bombs, whoever leaves after has won.
   */
  private earn() {
    if (this.paid) return;
    this.paid = true;
    const store = useConductStore;
    this.spend();
    noteBest(EVENINGS, this.evening + 1);
    const { won } = store.getState();
    reward({
      mission: 'bombfblock',
      points: 50,
      text: 'F Block is gone: 50 points',
    });
    // The picture belongs to the block now: the sign comes when it is down.
    this.sign = store.getState().won;
    store.setState({ won });
  }
  private showWon() {
    if (this.sign) useConductStore.setState({ won: this.sign });
    this.sign = undefined;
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
    if (t < REPLAY.to && !(this.s > 0.6 && this.pressed())) return;
    // Everything lies still when one walks in, and most of the dust has gone.
    this.bang = Math.max(LONG, DUST.from);
    lookTo({ black: 1 }, 0.4);
    this.lines = [];
    this.go('ruins');
  }

  // ---- in the ruins

  protected walkable = false;
  /** Bricks under the cup, laid by the fall itself. */
  private plinth([x, y, z]: Vec3) {
    const { random } = this.ctx,
      rows = 5,
      high = (PLINTH + 0.25) / rows;
    const bricks = Array.from({ length: rows * 4 }, (_, i) => {
      const r = Math.floor(i / 4),
        wide = 0.27 + 0.05 * (rows - r);
      return part(
        new THREE.BoxGeometry(wide, high * 0.94, wide * 0.9),
        [0xa4573f, 0x8f4833, 0xb7a68c][i % 3]!,
        [
          ((i % 2) - 0.5) * wide * 1.02,
          -0.25 + (r + 0.5) * high,
          ((Math.floor(i / 2) % 2) - 0.5) * wide * 0.92,
        ],
        [0, (random() - 0.5) * 0.3, 0],
      );
    });
    const heap = new THREE.Mesh(melt(bricks), this.skin);
    heap.position.set(x, y, z);
    heap.castShadow = heap.receiveShadow = true;
    this.root.add(heap);
  }
  /** One look at it from near: that is what stayed. */
  private look2(dt: number) {
    const now = this.sip!,
      [x, y, z] = this.cup!.at;
    now.t += dt;
    const d = 1 - 0.32 * Math.min(1, now.t / SIP);
    this.look(
      [x + now.way[0] * d, y + 0.78, z + now.way[1] * d],
      [x, y + 0.46, z],
      46,
    );
    if (now.t >= SIP) this.won();
  }
  protected ruins(dt: number) {
    if (!this.walkable) {
      if (this.s < 0.5) return;
      this.walkable = true;
      this.enter();
      return;
    }
    this.bang += dt * (this.s < DUST.until ? DUST.faster : 1);
    this.run(dt);
    this.noise(1, 0.5);
    this.show.set(
      this.bang,
      this.ctx.camera,
      this.sky(),
      0.02 + 0.14 * Math.exp(-this.s / 2),
    );
    const cup = this.cup!;
    cup.update(this.t);
    this.glow!.scale.setScalar(1.5 + 0.18 * Math.sin(this.t * 2.6));
    if (this.sip) return this.look2(dt);
    if (this.s > 2 && this.s - dt <= 2)
      this.tell(
        'Something still steams in there. Find the cup in the rubble.',
        FRIEND,
        8,
      );
    if (this.away(cup.at) < REACH && this.pressed()) this.drink();
  }
  /** The cup is found. */
  protected drink() {
    const { at } = this.cup!;
    playSound('piece-lift', { strength: 0.8 });
    const f = this.ctx.player.feet(),
      dx = f[0] - at[0],
      dz = f[2] - at[2],
      far = Math.hypot(dx, dz) || 1;
    this.sip = { t: 0, way: [(dx / far) * 1.05, (dz / far) * 1.05] };
    this.film(true);
  }
  protected won() {
    const quick = noteBest('bombfblock', Math.round(this.t), true);
    this.finish({
      summary: 'F Block is gone. One cup of chai survived.',
      score: { points: 50, caught: this.caught },
      details: [
        'Four boxes, four corners, one button.',
        this.caught
          ? `${GUARD} saw you ${this.caught === 1 ? 'once' : `${this.caught} times`}.`
          : `${GUARD} never saw you.`,
        'Nobody was inside. F Block stands again the next evening, and that one is shorter.',
        quick
          ? `New best: ${clockText(this.t, false)}`
          : `Done in ${clockText(this.t, false)} · your best ${clockText(bestOf('bombfblock') ?? this.t, false)}`,
      ],
    });
  }
  /** The walls no longer stop anybody; the heap carries the player. */
  private enter() {
    const { ctx } = this,
      { block } = this.at,
      heap = this.show.heap!;
    const close = openRuins(ctx.R, ctx.world, block, heap, ctx.player.collider);
    this.undo.push(() => {
      close();
      // The walls are back: nobody may stand in the middle of a room or a wall.
      this.place(this.at.back, this.at.middle);
    });
    const [x, y, z] = cupPlace(block, heap);
    this.plinth([x, y, z]);
    this.cup = new Cup(this.root, [x, y + PLINTH, z]);
    const glow = (this.glow = new THREE.Sprite(this.kit.warm));
    glow.userData.shared = true;
    glow.position.set(...this.cup.at);
    glow.position.y += 0.5;
    this.root.add(glow);
    this.film(false);
    this.place(this.at.back, this.cup.at);
    lookTo({ black: 0 }, 0.9);
  }

  // ---- every frame

  protected play(dt: number) {
    if (this.show.failed) return this.dud();
    this.s += dt;
    if (this.lines.some((l) => l.until <= this.t))
      this.lines = this.lines.filter((l) => l.until > this.t);
    if (this.burn(dt)) {
      this.free();
      return;
    }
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
        break;
      case 'lost':
        this.lostView(dt);
    }
    this.free();
    const e = live.eye;
    if (e) this.look(e.slice(0, 3), e.slice(3, 6), e[6] ?? 60);
  }
  /**
   * Who holds the camera and the legs: the player, the film or a car. Every step
   * goes through here once a frame.
   */
  private free() {
    this.ownsCamera =
      this.own || this.turn !== undefined || live.eye !== undefined;
    this.freeMovement =
      !this.own &&
      !(this.step === 'button' && this.stays) &&
      this.chasing === 0 &&
      this.step !== 'dark' &&
      (this.step !== 'ruins' || this.walkable);
    this.car.update(
      mayRide(this.step, this.own),
      !this.taking && !this.hidden.some((h) => this.away(h.at) < BOX_FIRST),
    );
  }
  /** For films and tests: straight to a step, with everything it needs. */
  jump(to: 'plant' | 'dark') {
    this.have = NEED;
    this.hidden.splice(0).forEach((h) => this.clearAway(h));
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

  protected goal(): string {
    if (this.step === 'find') {
      if (this.chasing) return 'Caught!';
      if (this.seeker?.runs) return 'Run! Or get into a car';
    }
    switch (this.step) {
      case 'lost':
        return '';
      case 'find': {
        const h = this.hidden[0];
        if (!h || this.taking) return 'Got it!';
        return h.search.alone
          ? `One box is ${h.hide.where}. Listen, look behind and under things`
          : `Find ${NEED - this.have} more: one box is ${h.hide.where}`;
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
          : this.car.riding && this.away(this.at.line) < 12
            ? 'Stop here and get out: E'
            : this.away(this.at.line) < 4 && !this.carBack()
              ? 'Move the car back too, behind the tape'
              : this.away(this.at.line) < 4
                ? 'F Block is empty. Wait until everybody is here'
                : 'F Block is empty. Go behind the safe line';
      case 'button':
        return !this.turn && this.away(this.table()) > REACH
          ? 'Go to the table with the red button'
          : 'Press the red button: E';
      case 'count':
      case 'show':
        return '';
      case 'again':
        return 'E: go on';
      case 'ruins':
        if (this.sip) return 'Still hot!';
        return this.cup && this.away(this.cup.at) < REACH
          ? 'Take the cup: E'
          : 'Find the cup in the rubble';
    }
  }
  private target(): Vec3 | undefined {
    if (this.own) return undefined;
    if (this.step === 'find') {
      const h = this.hidden[0];
      if (!h || this.taking || h.search.pointer === 'none') return undefined;
      return h.search.pointer === 'area' ? h.hide.area : h.at;
    }
    if (this.step === 'plant') {
      const n = this.next();
      return n < 0 ? undefined : this.at.corners[n]!.at;
    }
    if (this.step === 'out') return this.at.line;
    if (this.step === 'button') return this.table();
    return this.step === 'ruins' ? this.cup?.at : undefined;
  }
  protected score() {
    if (this.fuse) return clockText(Math.ceil(this.fuse.left), false);
    if (this.step === 'out' || this.step === 'button')
      return String(this.inside);
    return this.step === 'ruins' ? '50' : '';
  }
  protected status(): string {
    if (this.step === 'find')
      return `${this.have} of ${NEED} boxes in your bag`;
    if (this.step === 'plant')
      return `${this.placed.filter(Boolean).length} of ${NEED} corners ready`;
    if (this.step === 'out' || this.step === 'button')
      return this.inside ? 'people still inside' : 'nobody inside';
    return this.step === 'ruins' ? 'points' : '';
  }
  private rideHelp(walk: string) {
    const to = this.car.offer();
    return to ? `E: ${to} · ${walk}` : walk;
  }
  /** The key that helps now stands first, and only where it works. */
  protected help() {
    if (this.step === 'again') return 'E: go on';
    // A vehicle shows its own keys.
    if (this.own || this.car.riding) return '';
    const walk = 'WASD: walk · Shift: run';
    if (this.step === 'find')
      return this.hidden.some((h) => this.away(h.at) < REACH)
        ? `E: pick the box up · ${walk}`
        : this.rideHelp(walk);
    if (this.step === 'out') return this.rideHelp(walk);
    const to = this.target();
    if (!to || this.away(to) > REACH) return walk;
    if (this.step === 'plant')
      return this.chasing ? '' : `Hold E: put the box down · ${walk}`;
    if (this.step === 'button') return `E: press the red button · ${walk}`;
    if (this.step === 'ruins') return `E: take the cup · ${walk}`;
    return walk;
  }
  protected extra(): Omit<WorldHud, 'brief' | 'flash'> {
    const to = this.target(),
      { sure } = this,
      h = this.step === 'find' ? this.hidden[0] : undefined,
      meters: NonNullable<WorldHud['meters']> = [];
    // The same for the eyes: it jumps with every beep, faster and faster.
    if (h && !this.taking && this.away(h.at) < NEAR)
      meters.push({
        label: 'It beeps',
        value: Math.max(0, 1 - h.since / 0.45),
        tone: 'plain',
        note: 'faster = nearer',
      });
    const { seeker } = this;
    if (
      this.step === 'plant' ||
      (seeker && (seeker.runs || this.away(seeker.at) < HEARS))
    ) {
      const k = seeker?.runs ? 1 : (seeker?.sure ?? sure);
      meters.push({
        label: 'The guard',
        value: k,
        tone: k > 0.6 ? 'bad' : k > 0.05 ? 'warn' : 'good',
        note: seeker?.runs
          ? 'runs after you'
          : k > 0.05
            ? 'sees something'
            : 'sees nothing',
      });
    }
    return {
      ...(to
        ? {
            arrow: {
              angle: this.toward(to),
              text: `${Math.round(this.away(to))} m`,
            },
          }
        : {}),
      ...(meters.length ? { meters } : {}),
      ...(this.fuse?.late ? { urgent: 'score' as const } : {}),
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
  // The story begins with this game's last evening (src/opening).
  start: (ctx, mode) =>
    mode === LAST_NIGHT ? new LastNight(ctx) : new BombGame(ctx),
};
