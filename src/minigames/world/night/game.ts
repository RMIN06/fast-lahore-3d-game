import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { PerspectiveCamera } from 'three';
import { fxLoop, fxPlay, fxWant } from '../../../fx/sound';
import type { FxLoop } from '../../../fx/sound';
import {
  clearFx,
  heartbeat,
  lookTo,
  mayScare,
  shake,
  slowMotion,
} from '../../../fx/screen';
import { useAppStore } from '../../../state/app-store';
import { reward } from '../../../state/conduct-store';
import { walkMap } from '../../../state/npc-store';
import { pretend, showPower } from '../../../state/pretend';
import { playSound } from '../../../systems/audio-events';
import type { Body } from '../../../systems/character';
import { DEFAULT_AVATAR } from '../../../systems/save';
import { WEATHERS } from '../../../systems/weather';
import { loadedCampus } from '../../../world/campus';
import { drawnGroundAt } from '../../../world/footing';
import { Puffs } from '../../board/puffs';
import { OwnLimbs } from '../../hands/limbs';
import { yawTo } from '../../kit';
import { Athlete } from '../../sports/athlete';
import { CHEER, EASY } from '../../sports/motion';
import { Players } from '../../sports/players';
import { Workshop } from '../../sports/props';
import type { MiniGameContext, MiniGameHud, Vec3, WorldHud } from '../../types';
import { clockText, noteBest, stars, bestLine } from '../best';
import { placeAt, worldGames } from '../data';
import { WorldGame } from '../flow';
import { Beacon } from '../marks';
import { ground, pointAlong, walk, wayLength } from '../routes';
import { Cabinet, LEVER } from './box';
import type { Job } from './box';
import { Cord, Lever, starsOf } from './jobs';
import type { Did } from './jobs';
import { nightKeys } from './keys';
import { BHAO, CHUCKLE, FRIGHT, LAUGH, LIGHTS, UNDER_CHIN } from './moves';
import { Bin, Dynamo, makeBoard, makeMop, NightCat } from './things';
import { torchModel, TorchLight } from './torch';

// A power cut in the evening: quiet, a noise, the search, a fright, laughter.
// The whole night is one story told by `night()`; every `yield` waits, for
// seconds or until something is true. Rules of the work: jobs.ts.

export const start = (ctx: MiniGameContext) => new AfterDark(ctx);

export type Story = Generator<number | (() => boolean), void, void>;

const KEY = 'afterdark';
/** Twenty to ten in the evening. */
const LATE = 21 * 60 + 40;
export const REACH = 2.1;
const GUARD = 'Chacha Rafiq';
const TORCH = 5.5;
const EYES = 1.56;
/** Where one stands to work, in the frame of the box. */
const STAND = -1.12;
const WORK: readonly Job[] = ['cables', 'fuses', 'cables', 'generator'];
const LEVER_WEIGHT = [0.85, 1, 1.15, 1.3];
/** The generator stands beside the last box. */
const GENERATOR = [1.05, -0.1] as const;
const CORD_WAY = new Vector3(0.12, 0.62, -0.77);

const MAKE: Record<Job, string> = {
  cables: 'Put every torn cable back into the clamp of its own colour.',
  fuses: 'Pull the black fuses out and put new ones in.',
  generator:
    'Start the generator: hold E to pull the cord, let go, pull again.',
};

type Hands = 'none' | 'walk' | 'work' | 'lever' | 'cord' | 'empty';

export class AfterDark extends WorldGame {
  override freeMovement = false;
  override ownsCamera = true;
  private readonly shop = new Workshop();
  protected readonly boxes: Cabinet[];
  protected readonly beacon: Beacon;
  private readonly body: Body;
  private readonly friendName: string;
  private readonly limbs: OwnLimbs;
  private readonly torch = torchModel(this.shop);
  private readonly light: TorchLight;
  private readonly players = new Players();
  protected readonly friend: Athlete;
  private readonly guard: Athlete;
  private readonly guardTorch = torchModel(this.shop);
  private readonly paper: Athlete;
  protected readonly board = new Group();
  protected readonly bin: Bin;
  private readonly cat: NightCat;
  private readonly mop: Mesh;
  private readonly generator: Dynamo;
  private readonly ring: Mesh;
  private readonly smoke = new Puffs(40, '#8d8a86');
  private readonly sparks: LineSegments;
  private readonly loops: Record<'crickets' | 'hum', FxLoop>;
  private strain: FxLoop | undefined;
  private motor: FxLoop | undefined;

  private readonly story: Story;
  private until: number | (() => boolean) = 0;
  private hands: Hands = 'none';
  /** The torch has been found. */
  private has = false;
  private torchOn = false;
  private flicker = 0;
  private boost = 0;
  /** The light comes from somebody else's torch. */
  private stranger = false;
  protected done = 0;
  private dark = false;
  protected open: Cabinet | undefined;
  protected lever: Lever | undefined;
  protected cord: Cord | undefined;
  private lastCord = 0;
  private sparked = 0;
  protected wrongs = 0;
  protected quietSince = 0;
  protected together = false;
  private guardHere = false;
  private talk: { key: number; who?: string; text: string; until: number }[] =
    [];
  private key = 0;
  private readonly kept = bestLine(KEY, (v) => clockText(v, false));
  protected goal = 'Enjoy the quiet evening.';
  protected todo = 'watch';
  /** Hand on the plate of a box: right of the middle, and height. */
  private readonly pointer = new Vector2(0, 1);
  private readonly hand = new Vector3(0, 1, -0.05);
  private picked = -1;
  protected near = false;
  private readonly now = { at: new Vector3(), look: new Vector3() };
  private readonly from = { at: new Vector3(), look: new Vector3() };
  private readonly to = { at: new Vector3(), look: new Vector3() };
  private shotT = 1;
  private shotLong = 1;
  private turning: { yaw: number; left: number } | undefined;
  protected flash: { t: number; zone: number }[] = [];
  private mopT = -1;
  private boardT = -1;
  /** It comes to lie on the steps behind it: their slope (radians). */
  private boardUp = 0;
  /** The torch in a close view: weaker, or it burns the picture white. */
  private glare = 0.42;
  /** The guard holds his torch in front of himself, and both can laugh. */
  private friendly = false;
  /** The lamp of the way behind the camera in the last picture. */
  private fill = false;
  private behind = 0;
  private stopped = 0;
  private last: Vec3;
  private cardT = 0;
  private readonly scare = mayScare();
  private readonly way: (Vec3[] | undefined)[];
  private readonly v = new Vector3();
  private readonly w = new Vector3();
  private readonly q = new Quaternion();
  private readonly aim = new Vector3(0, 0, -1);
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly ahead = new Vector3();

  constructor(ctx: MiniGameContext) {
    super(ctx);
    fxWant('night');
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.body = avatar.body as Body;
    this.friendName = this.woman ? 'Hira' : 'Hamza';
    const { campus } = loadedCampus,
      query = walkMap.query!,
      { night } = worldGames;
    const from = (this.last = ground(query, placeAt(campus, night.start))!);
    const spots = night.breakers.map((b) => ({
      at: ground(query, placeAt(campus, b.at), 5)!,
      toward: placeAt(campus, b.faces),
    }));
    this.way = spots.map(({ at }, i) =>
      walk(query, i ? spots[i - 1]!.at : from, at),
    );
    this.pretend({
      minutes: LATE,
      weather: { ...WEATHERS.fair, cloud: 0.2 },
      hold: true,
      empty: true,
      power: spots.map(({ at }) => ({ x: at[0], z: at[2], on: 1 })),
    });
    this.view('first');
    this.boxes = spots.map(({ at, toward }, i) => {
      const y = drawnGroundAt(at[0], at[2]);
      return new Cabinet(
        ctx,
        this.root,
        i + 1,
        [at[0], y, at[2]],
        yawTo(at, toward),
        WORK[i]!,
        i === 0 ? 3 : 4,
      );
    });
    this.undo.push(() => this.boxes.forEach((b) => b.dispose()));
    this.boxes.forEach((b) => b.light(true));
    this.beacon = new Beacon(this.root, 0xffc978, 0.9, 4);
    this.beacon.group.visible = false;

    this.light = new TorchLight(this.root);
    this.undo.push(() => this.light.dispose());
    this.limbs = new OwnLimbs(avatar);
    this.limbs.thin = 0.84;
    this.root.add(this.limbs.root, this.torch.group);
    this.torch.group.visible = false;
    this.undo.push(() => this.limbs.dispose());

    // --- people: a friend, the guard, and a teacher of cardboard
    const person = (id: string, shirt: string, who?: 'guard' | 'teacher') => {
      const a = new Athlete(
        this.players.figure({
          id,
          body: who ? 'male' : this.body,
          shirt,
          ...(who ? { person: who } : {}),
        }),
        EASY,
      );
      a.root.visible = false;
      return a;
    };
    this.friend = person('night-friend', this.woman ? '#8c3f5e' : '#c98a2b');
    this.guard = person('night-guard', '#27324a', 'guard');
    this.guardTorch.group.rotation.x = -Math.PI / 2;
    const held = new Group();
    this.guardTorch.group.rotation.set(Math.PI / 2, 0, 0);
    held.add(this.guardTorch.group);
    this.guard.holdThing(held);
    this.paper = person('night-paper', '#6d7785', 'teacher');
    this.root.add(this.friend.root, this.guard.root);
    this.undo.push(() => this.players.dispose());
    this.board.add(this.paper.root, makeBoard(this.shop));
    this.paper.root.visible = true;
    this.paper.place(0, 0, 0, 0);
    this.root.add(this.board);
    this.standBoard(this.boxes[1]!, this.way[1]);

    // --- things
    const b = this.binPlace(this.way[1], this.boxes[1]!);
    this.bin = new Bin(this.shop, this.root, b.at, b.yaw);
    this.cat = new NightCat(this.root);
    this.undo.push(() => this.cat.dispose());
    this.mop = makeMop(this.shop);
    this.boxes[2]!.group.add(this.mop);
    this.stir(0);
    this.generator = new Dynamo(this.shop, this.boxes[3]!.group);
    this.generator.group.position.set(GENERATOR[0], 0, GENERATOR[1]);
    this.generator.pull(0, CORD_WAY);
    this.ring = new Mesh(
      new RingGeometry(0.03, 0.036, 32),
      new MeshBasicMaterial({
        color: 0xffd98a,
        transparent: true,
        opacity: 0.85,
        depthTest: false,
        fog: false,
      }),
    );
    this.ring.visible = false;
    this.ring.renderOrder = 20;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(90), 3));
    this.sparks = new LineSegments(
      g,
      new LineBasicMaterial({
        color: 0xbfe0ff,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    this.sparks.visible = this.sparks.castShadow = false;
    this.sparks.frustumCulled = false;
    this.root.add(this.ring, this.sparks, this.smoke.points);
    this.undo.push(() => this.shop.dispose());

    this.loops = {
      crickets: fxLoop('fx-night-crickets', { gain: 0.5 }),
      hum: fxLoop('fx-night-hum', { gain: 0.22 }),
    };
    this.undo.push(() => {
      for (const l of [...Object.values(this.loops), this.strain, this.motor])
        l?.stop(0.4);
      clearFx(0);
    });

    this.comeBack();
    this.place(from, spots[0]!.at);
    if (typeof window !== 'undefined') this.listen();
    this.story = this.night();
  }
  private get woman() {
    return this.body === 'female';
  }

  /** The camera belongs to the story; the player stands. */
  private get cinema() {
    return this.ownsCamera;
  }
  private set cinema(on: boolean) {
    this.ownsCamera = on;
    this.freeMovement = !on;
  }

  private listen() {
    this.ctx.listen(document, 'mousemove', (e) => {
      if (this.hands !== 'work') return;
      this.pointer.x += e.movementX * 0.0011;
      this.pointer.y -= e.movementY * 0.0011;
      this.pointer.x = Math.min(0.42, Math.max(-0.42, this.pointer.x));
      this.pointer.y = Math.min(1.35, Math.max(0.55, this.pointer.y));
      this.quietSince = 0;
    });
    this.ctx.listen(window, 'keydown', (e) => {
      if (this.hands !== 'work' || e.repeat) return;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.step(-1);
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.step(1);
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.step(1);
      if (e.code === 'KeyS' || e.code === 'ArrowDown') this.step(-1);
    });
  }
  /** A cable that is in and a clamp that is taken want no hand any more. */
  private wants(i: number) {
    const c = this.open?.cables;
    if (!c) return true;
    return c.hand === undefined ? c.in[i] === undefined : !c.used(i);
  }
  /** The keyboard moves the hand from one thing to the next, left to right. */
  private step(by: number) {
    const spots = this.open?.targets() ?? [];
    const order = spots
      .map((p, i) => ({ i, x: -p.x + (p.y < 0.8 ? 5 : 0) }))
      .filter(({ i }) => this.wants(i))
      .sort((a, b) => a.x - b.x);
    if (!order.length) return;
    const at = order.findIndex((o) => o.i === this.picked);
    const next =
      order[
        (Math.max(at, by > 0 ? -1 : 0) + by + order.length) % order.length
      ]!;
    const p = spots[next.i]!;
    this.pointer.set(-p.x, p.y);
    this.quietSince = 0;
  }

  // ------------------------------------------------------------- the places

  /** Beside the way to the second box, so that one comes past it. */
  private binPlace(way: Vec3[] | undefined, box: Cabinet) {
    const query = walkMap.query!;
    if (way) {
      const long = wayLength(way);
      for (const share of [0.5, 0.42, 0.6, 0.35, 0.7])
        for (const side of [1, -1]) {
          const p = pointAlong(way, long * share);
          const want: Vec3 = [
            p.at[0] + Math.cos(p.yaw) * 1.5 * side,
            p.at[1],
            p.at[2] - Math.sin(p.yaw) * 1.5 * side,
          ];
          const at = ground(query, want, 0.3);
          if (at) return { at, yaw: p.yaw + (side > 0 ? Math.PI : 0) };
        }
    }
    const at = box.world(-1.6, 0, -2.4);
    return { at: [at.x, at.y, at.z] as Vec3, yaw: box.yaw };
  }
  private standBoard(box: Cabinet, way: Vec3[] | undefined) {
    const query = walkMap.query!;
    // Not far from the box, looking at who comes.
    const from = way
      ? pointAlong(way, Math.max(0, wayLength(way) - 9)).at
      : box.at;
    let at: Vec3 | undefined;
    for (const [x, z] of [
      [1.7, -1.3],
      [-1.7, -1.3],
      [1.4, -2.2],
      [-1.4, -2.2],
    ] as const) {
      const p = box.world(x, 0, z);
      at = ground(query, [p.x, p.y, p.z], 0.35);
      if (at) break;
    }
    at ??= box.at;
    this.board.position.set(at[0], drawnGroundAt(at[0], at[2]), at[2]);
    const yaw = (this.board.rotation.y = yawTo(at, from));
    for (let d = 0.35; d < 1.85; d += 0.1) {
      const y = drawnGroundAt(
        at[0] + Math.sin(yaw) * d,
        at[2] + Math.cos(yaw) * d,
      );
      this.boardUp = Math.max(
        this.boardUp,
        Math.atan((y - this.board.position.y) / d),
      );
    }
  }
  /** Somebody stands at a place of a box, looking at another one. */
  private put(a: Athlete, box: Cabinet, x: number, z: number, look: Vector3) {
    const p = box.world(x, 0, z, this.w);
    const y = drawnGroundAt(p.x, p.z);
    a.place(p.x, y, p.z, yawTo([p.x, 0, p.z], [look.x, 0, look.z]));
    a.look.copy(look);
    a.root.visible = true;
  }

  // -------------------------------------------------------------- the camera

  /** From where the eyes are now to another place, in seconds. */
  private shot(at: Vector3, look: Vector3, seconds: number) {
    if (!this.cinema) {
      const { camera } = this.ctx;
      camera.updateMatrixWorld();
      this.now.at.setFromMatrixPosition(camera.matrixWorld);
      camera.getWorldDirection(this.now.look).add(this.now.at);
      this.cinema = true;
    }
    this.from.at.copy(this.now.at);
    // The same direction, as far away as the new thing: so it turns evenly.
    this.from.look
      .copy(this.now.look)
      .sub(this.now.at)
      .setLength(at.distanceTo(look))
      .add(this.now.at);
    this.to.at.copy(at);
    this.to.look.copy(look);
    this.shotT = seconds > 0 ? 0 : 1;
    this.shotLong = Math.max(seconds, 0.001);
  }
  private inBox(
    box: Cabinet,
    at: readonly [number, number, number],
    look: readonly [number, number, number],
    seconds: number,
  ) {
    this.shot(
      box.world(...at, new Vector3()),
      box.world(...look, new Vector3()),
      seconds,
    );
  }
  /** Back into your own head, where you stand. */
  private *home(seconds = 0.5): Story {
    const f = this.ctx.player.feet(),
      yaw = this.ctx.player.yaw();
    const eye = new Vector3(f[0], f[1] + EYES, f[2]);
    this.shot(
      eye,
      new Vector3(eye.x - Math.sin(yaw) * 2, eye.y, eye.z - Math.cos(yaw) * 2),
      seconds,
    );
    this.hands = 'walk';
    yield seconds;
    this.cinema = false;
  }
  private film(dt: number) {
    if (!this.cinema) return;
    this.shotT = Math.min(1, this.shotT + dt / this.shotLong);
    const s = this.shotT * this.shotT * (3 - 2 * this.shotT);
    this.now.at.lerpVectors(this.from.at, this.to.at, s);
    this.now.look.lerpVectors(this.from.look, this.to.look, s);
    const camera = this.ctx.camera as PerspectiveCamera;
    camera.position.copy(this.now.at);
    camera.lookAt(this.now.look);
  }
  /** Slowly over the quiet campus while the card is read. */
  whileCard(dt: number) {
    this.cardT += dt;
    // Up from the gate, over the way and its lamps.
    const [x, y, z] = this.last,
      yaw = this.ctx.player.yaw() + Math.sin(this.cardT * 0.13) * 0.22;
    const rise = 2.4 + Math.sin(this.cardT * 0.1) * 0.6;
    this.now.at.set(x + Math.sin(yaw) * 1.5, y + rise, z + Math.cos(yaw) * 1.5);
    this.now.look
      .copy(this.now.at)
      .add(this.w.set(-Math.sin(yaw) * 10, -0.2, -Math.cos(yaw) * 10));
    const camera = this.ctx.camera as PerspectiveCamera;
    camera.position.copy(this.now.at);
    camera.lookAt(this.now.look);
  }
  private middle(out: Vector3) {
    out.set(0, 0, 0);
    for (const b of this.boxes) out.add(this.v.set(...b.at));
    return out.divideScalar(this.boxes.length);
  }

  // --------------------------------------------------------------- the night

  protected override begin() {
    this.ctx.input.clear();
    this.cinema = false;
    this.t = 0;
  }
  protected message(text: string, who?: string, seconds = 5) {
    this.key += 1;
    this.talk = [
      ...this.talk.filter((l) => l.until > this.t),
      { key: this.key, text, until: this.t + seconds, ...(who ? { who } : {}) },
    ].slice(-2);
  }
  /** A voice of your own kind: `boo`, `laugh`, `gasp`. */
  private voice(
    what: 'boo' | 'laugh' | 'gasp',
    at?: Vec3,
    man = !this.woman,
    delay = 0,
  ) {
    fxPlay(`fx-night-${what}-${man ? 'man' : 'woman'}`, {
      ...(at ? { at } : {}),
      gain: 1,
      delay,
    });
  }

  protected *night(): Story {
    this.message(
      'A quiet evening. The last class ended long ago …',
      undefined,
      4,
    );
    yield 3.6;
    // One block after the other, and each one nearer.
    const f = this.ctx.player.feet();
    const order = this.boxes
      .map((b, i) => ({ i, d: Math.hypot(b.at[0] - f[0], b.at[2] - f[2]) }))
      .sort((a, b) => b.d - a.d);
    for (const { i } of order) {
      this.power(i, 0);
      fxPlay('fx-night-out', { at: this.boxes[i]!.at, gain: 1 });
      this.boxes[i]!.light(false);
      yield 0.62;
    }
    this.dark = true;
    this.loops.crickets.set({ gain: 0 });
    this.loops.hum.set({ gain: 0 });
    lookTo({ black: 0.92 }, 0.12);
    yield 0.5;
    this.voice('gasp');
    this.say('Light chali gayi!', 'bad', 2.4);
    this.goal = 'Find your torch.';
    yield 1.1;
    // The torch has a loose contact, like every torch.
    lookTo({ black: 0 }, 1.6);
    this.has = true;
    this.hands = 'walk';
    fxPlay('fx-night-click');
    yield 0.8;
    fxPlay('fx-night-click');
    this.message('Not now, please …', undefined, 2);
    yield 0.6;
    for (const last of [false, true]) {
      this.slap = 0.34;
      yield 0.24;
      fxPlay('fx-night-slap');
      this.torchOn = true;
      this.flicker = last ? 0.35 : 0.2;
      yield 0.2;
      if (!last) this.torchOn = false;
      yield 0.35;
    }
    playSound('phone-message');
    this.message(
      'Beta, four boxes tripped. Box 1 first, please. I am coming! I am … somewhere.',
      GUARD,
      7,
    );
    this.loops.crickets.set({ gain: 0.22 });
    yield* this.shift();
  }
  /** The four boxes, one after the other, and the light that comes back. */
  protected *shift(): Story {
    yield* this.walkTo(0);
    yield* this.unlock(0);
    yield* this.repair(0);
    yield* this.pull(0);
    this.message(
      'One. This is easy. Why do people say it is scary?',
      undefined,
      4,
    );

    this.next(1);
    yield* this.catJumps();
    yield* this.paperTeacher();
    yield* this.walkTo(1);
    yield* this.unlock(1);
    yield* this.repair(1);
    yield* this.pull(1);
    this.message('Do you hear steps? I am quite alone here …', undefined, 4);

    this.steps = true;
    yield* this.walkTo(2);
    this.steps = false;
    yield* this.unlock(2, this.mopFalls());
    yield* this.repair(2);
    yield* this.bhao();
    yield* this.pull(2);
    this.together = true;
    this.message(
      'Last box. I walk behind you. Because … of ghosts? No. Dogs.',
      this.friendName,
      5,
    );

    yield* this.walkTo(3);
    yield* this.unlock(3);
    yield* this.startIt();
    yield* this.pull(3);
    yield* this.finale();
  }

  private next(i: number) {
    this.beacon.move(this.boxes[i]!.at);
    this.beacon.group.visible = true;
    this.goal = `Go to switch box ${i + 1}.`;
    this.todo = 'walk';
  }
  /** From somewhere round the player: metres ahead, to the right and up. */
  private around(ahead: number, right: number, high = 0): Vec3 {
    const [x, y, z] = this.ctx.player.feet(),
      yaw = this.ctx.player.yaw();
    return [
      x - Math.sin(yaw) * ahead + Math.cos(yaw) * right,
      y + high,
      z - Math.cos(yaw) * ahead - Math.sin(yaw) * right,
    ];
  }
  /** What happens on the way to a box, at a share of the way: no way is empty. */
  private onTheWay(i: number): [share: number, () => void][] {
    const owl = () =>
      fxPlay('fx-night-owl', { at: this.around(9, -6, 7), gain: 1 });
    if (i === 0)
      return [
        [
          0.22,
          () => {
            owl();
            this.message('An owl. At least somebody is awake.', undefined, 3.5);
          },
        ],
        [
          0.58,
          () => {
            for (const delay of [0, 0.7, 1.3])
              fxPlay('fx-night-keys', { at: this.around(-9, 5, 1), delay });
            this.message('Keys? Chacha? … Nobody there.', undefined, 3.5);
          },
        ],
      ];
    if (i === 3)
      return [
        [
          0.3,
          () => this.message('That was my stomach. I swear.', this.friendName),
        ],
        [
          0.62,
          () => {
            owl();
            this.message(
              'Hai! What was … an owl. It laughs at us.',
              this.friendName,
              4,
            );
            this.friend.play(FRIGHT);
          },
        ],
      ];
    return [];
  }
  /** Until the player stands before the box and opens it. */
  protected *walkTo(i: number): Story {
    const box = this.boxes[i]!;
    this.next(i);
    this.ctx.input.consume('interact');
    const beats = this.onTheWay(i),
      far = this.away(box.at);
    yield () => {
      this.near = this.away(box.at) < REACH;
      if (beats[0] && 1 - this.away(box.at) / far > beats[0][0])
        beats.shift()![1]();
      this.todo = this.near ? 'open' : 'walk';
      this.goal = this.near
        ? 'Press E to open the box.'
        : `Go to switch box ${i + 1}.`;
      if (!this.near) {
        this.ctx.input.consume('interact');
        return false;
      }
      return this.ctx.input.consume('interact');
    };
    this.near = false;
    this.beacon.group.visible = false;
  }
  protected *unlock(i: number, surprise?: Story): Story {
    const box = this.boxes[i]!;
    this.open = box;
    this.todo = 'watch';
    this.goal = 'Open the switch box.';
    // You stand before it; the eyes go close.
    const p = box.world(0, 0, STAND);
    const at = ground(walkMap.query!, [p.x, p.y, p.z], 0.6);
    if (at) this.place(at, box.at);
    else this.ctx.player.setYaw(yawTo(this.ctx.player.feet(), box.at));
    this.inBox(box, [0.02, 1.36, -1.12], [0, 1.0, 0], 0.7);
    this.hands = 'empty';
    yield 0.6;
    fxPlay('fx-night-click', { at: box.at });
    yield 0.18;
    fxPlay('fx-night-creak', { at: box.at });
    this.swing = 1;
    if (surprise) yield* surprise;
    else yield 0.95;
    this.inBox(box, [0.02, 1.2, -0.84], [0, 0.98, 0.02], 0.5);
    yield 0.4;
  }
  protected *repair(i: number): Story {
    const box = this.boxes[i]!;
    this.hands = 'work';
    this.goal = MAKE[box.job];
    this.pointer.set(0, 0.98);
    this.quietSince = 0;
    this.ctx.input.clear();
    if (i === 0)
      this.message(
        'In a game only! Real boxes are for electricians.',
        undefined,
        5,
      );
    yield () => (box.cables ?? box.fuses)!.done;
    this.picked = -1;
    this.todo = 'watch';
    yield 0.5;
  }
  protected *pull(i: number): Story {
    const box = this.boxes[i]!;
    this.inBox(box, [-0.3, 1.42, -0.98], [-0.47, 1.0, -0.12], 0.55);
    this.hands = 'lever';
    this.goal = 'Pull the big lever down: hold E.';
    this.todo = 'lever';
    this.lever = new Lever(LEVER_WEIGHT[i]);
    this.ctx.input.clear();
    this.strain = fxLoop('fx-night-strain', { gain: 0 });
    yield () => this.lever!.home;
    this.strain.stop(0.1);
    this.strain = undefined;
    fxPlay('fx-night-clunk', { at: box.at, gain: 1.1 });
    shake(0.05, 0.25);
    this.todo = 'watch';
    this.goal = 'Look at the lamps!';
    this.switchedOn(i);
    if (i === 3) return;
    box.light(true);
    yield 0.35;
    // Look round: the lamps of this part come on.
    this.hands = 'none';
    this.inBox(box, [0.3, 3.1, -1.7], [-1.5, 2.2, -14], 1);
    yield 0.45;
    this.flash.push({ t: 0, zone: i });
    fxPlay('fx-night-block', { at: box.at, gain: 1 });
    this.loops.hum.set({ gain: 0.12 });
    this.say(['One!', 'Two!', 'Three!'][i]!, 'good', 1.6);
    yield 1.9;
    this.swing = 0;
    fxPlay('fx-night-creak', { at: box.at, rate: 1.2, gain: 0.6 });
    this.lever = undefined;
    this.ctx.player.setYaw(box.yaw);
    this.open = undefined;
    // The friend who came from behind makes room.
    if (i === 2)
      this.put(
        this.friend,
        box,
        -1.5,
        -1.7,
        box.world(0, 1.5, STAND, new Vector3()),
      );
    yield* this.home(0.6);
  }

  protected switchedOn(i: number) {
    void i;
    this.done += 1;
  }
  protected isOn(i: number) {
    return i < this.done;
  }
  /** The box one has to go to. */
  protected get goesTo() {
    return this.done;
  }
  protected newCord() {
    return new Cord();
  }

  // -------------------------------------------------------------- the frights

  protected *catJumps(): Story {
    const { bin } = this,
      p = bin.group.position,
      at: Vec3 = [p.x, p.y, p.z];
    yield () => this.away(at) < 4.4 || this.away(this.boxes[1]!.at) < 6;
    this.goal = 'What was that?';
    this.loops.crickets.set({ gain: 0 });
    if (this.scare) {
      this.flicker = 1.1;
      heartbeat(96, 0.7);
    }
    fxPlay('fx-night-paws', { at, gain: 0.8 });
    this.message('Something is there …', undefined, 2);
    this.lookAt(at);
    yield 1.35;
    // Bang.
    bin.fallen = 0.001;
    fxPlay('fx-night-bin', { at, gain: 1.2 });
    fxPlay('fx-night-yowl', { at, gain: 1.1, delay: 0.06 });
    const f = this.ctx.player.feet();
    const dx = f[0] - at[0],
      dz = f[2] - at[2],
      d = Math.max(0.5, Math.hypot(dx, dz));
    // Straight at you, past your ear, and there it sits down.
    const over: Vec3 = [f[0] - dz * 0.1, 0, f[2] + dx * 0.1];
    const away: Vec3 = [
      f[0] - (dx / d) * 0.9 + (dz / d) * 2,
      0,
      f[2] - (dz / d) * 0.9 - (dx / d) * 2,
    ];
    this.cat.leap(
      [at[0], 0, at[2]],
      over,
      ground(walkMap.query!, away, 1.2) ?? away,
    );
    if (this.scare) slowMotion(0.45, 0.5);
    if (this.scare) {
      shake(0.12, 0.4);
      fxPlay('fx-night-fright', { gain: 0.7 });
    }
    this.voice('gasp', undefined, undefined, 0.1);
    yield 0.5;
    heartbeat(0);
    const { cat } = this;
    yield 0.9;
    this.lookAt(cat.at);
    yield 0.7;
    this.message('The campus cat. It was only the campus cat.', undefined, 4);
    this.voice('laugh');
    playSound('meow', { at: cat.at, strength: 0.8, delay: 1 });
    this.loops.crickets.set({ gain: 0.25 });
    yield 1.4;
    this.next(1);
  }

  protected *paperTeacher(): Story {
    const p = this.board.position,
      at: Vec3 = [p.x, p.y, p.z];
    yield () => this.away(at) < 8.5 || this.away(this.boxes[1]!.at) < 3;
    if (this.scare) heartbeat(84, 0.5);
    this.message('Somebody stands there. Sir? So late?', undefined, 3);
    this.goal = 'Somebody stands at the box.';
    yield () => this.away(at) < 3.2 || this.away(this.boxes[1]!.at) < 1.6;
    this.message('Assalam o alaikum, sir … ?', undefined, 2);
    // Your eyes stay on him, two steps away.
    const f = this.ctx.player.feet(),
      face = new Vector3(p.x, p.y + 1.35, p.z),
      eye = new Vector3(f[0], f[1] + EYES, f[2]),
      far = Math.hypot(f[0] - p.x, f[2] - p.z);
    if (far < 1.9)
      eye.set(
        p.x + Math.sin(this.board.rotation.y + Math.PI) * 2.2,
        p.y + EYES,
        p.z + Math.cos(this.board.rotation.y + Math.PI) * 2.2,
      );
    this.glare = 0.6;
    this.lookAt(at);
    this.shot(eye, face, 0.45);
    yield 1.5;
    this.boardT = 0;
    if (this.scare) shake(0.04, 0.3);
    yield 0.62;
    fxPlay('fx-night-flop', { at, gain: 1.1 });
    this.voice('gasp');
    heartbeat(0);
    yield 0.9;
    // Over his feet: he smiles at the sky, as flat as a poster.
    const yaw = this.board.rotation.y,
      lying = (far: number, high: number) =>
        new Vector3(
          p.x + Math.sin(yaw) * far,
          p.y + high,
          p.z + Math.cos(yaw) * far,
        );
    this.shot(
      lying(-0.55, 1.75),
      lying(0.95, 0.95 * Math.tan(this.boardUp)),
      0.6,
    );
    this.message(
      'Cardboard! From the open house. I said salam to cardboard.',
      undefined,
      4,
    );
    this.voice('laugh');
    yield 2.1;
    yield* this.home(0.4);
    this.glare = 0.42;
  }

  protected *mopFalls(): Story {
    const box = this.boxes[2]!;
    yield 0.42;
    this.mopT = 0;
    if (this.scare) {
      fxPlay('fx-night-fright', { gain: 0.8 });
      shake(0.14, 0.5);
    }
    fxPlay('fx-night-mop', { at: box.at, gain: 1.2 });
    this.voice('gasp', undefined, undefined, 0.08);
    yield 1.3;
    this.message(
      'A mop. Of course. Where else would one keep a mop?',
      undefined,
      4,
    );
    yield 0.7;
    // Out of the way with it.
    this.mopT = 10;
    fxPlay('fx-night-flop', { at: box.at, gain: 0.5, delay: 0.25 });
    yield 0.6;
  }

  protected *bhao(): Story {
    const box = this.boxes[2]!;
    this.hands = 'empty';
    this.goal = 'Who breathes there?';
    if (this.scare) heartbeat(104, 0.8);
    const back = box.world(-0.1, 0, -2.2);
    fxPlay('fx-night-steps', { at: [back.x, back.y, back.z], gain: 0.7 });
    this.message('… did somebody breathe behind me?', undefined, 2);
    yield 1.2;
    const { friend } = this;
    const eye = box.world(0, 1.5, -1.0, new Vector3());
    this.put(friend, box, -0.08, -2.12, eye);
    friend.stand(BHAO);
    friend.update(0.5);
    const face = box.world(-0.08, 1.52, -2.12, new Vector3());
    this.shot(eye, face, this.scare ? 0.2 : 0.7);
    yield this.scare ? 0.13 : 0.5;
    this.voice('boo', [face.x, face.y, face.z]);
    this.message('BHAOOO!', this.friendName, 1.6);
    if (this.scare) {
      fxPlay('fx-night-fright', { gain: 0.9 });
      shake(0.16, 0.5);
      this.flicker = 0.4;
    }
    this.voice('gasp', undefined, undefined, 0.12);
    yield 1.15;
    heartbeat(0);
    this.goal = `It is only ${this.friendName}.`;
    friend.stand(EASY);
    friend.play(LAUGH);
    this.voice('laugh', [face.x, face.y, face.z]);
    yield 1.1;
    this.message('Your face! Yaar, your FACE!', this.friendName, 3.5);
    yield 2.2;
  }

  // -------------------------------------------------------------- the last box

  protected *startIt(): Story {
    const box = this.boxes[3]!,
      { generator: g } = this;
    const [gx, gz] = GENERATOR;
    this.inBox(box, [gx - 0.18, 1.5, -1.3], [gx - 0.06, 0.42, gz - 0.12], 0.7);
    this.hands = 'cord';
    this.goal = MAKE.generator;
    this.todo = 'cord';
    this.cord = this.newCord();
    this.ctx.input.clear();
    const { cord } = this;
    const eye = box.world(gx - 0.18, 1.45, -1.3, new Vector3());
    this.put(
      this.friend,
      box,
      gx + 1.1,
      -1.5,
      box.world(gx, 0.5, gz, new Vector3()),
    );
    this.message('Pull! With your whole weight!', this.friendName, 3);
    yield () => cord.pulls >= 2 && cord.p < 0.3;

    // The torch gives up. Then somebody stands there.
    this.todo = 'watch';
    this.hands = 'empty';
    this.message('Uff. Who invented this cord?', undefined, 2);
    yield 0.8;
    this.flicker = 0.5;
    yield 0.45;
    this.torchOn = false;
    this.goal = 'The torch is dead!';
    fxPlay('fx-night-click');
    if (this.scare) {
      lookTo({ black: 0.75 }, 0.05);
      heartbeat(112, 1);
      yield 1.5;
    } else yield 0.3;
    this.put(this.guard, box, gx - 1.15, -2.15, eye);
    this.guardHere = true;
    this.guard.stand(UNDER_CHIN);
    this.guard.update(0.5);
    const face = box.world(gx - 1.15, 1.56, -2.15, new Vector3());
    this.shot(eye, face, this.scare ? 0.25 : 0.8);
    yield 0.22;
    fxPlay('fx-night-click', { at: [face.x, face.y, face.z] });
    lookTo({ black: 0 }, 0.05);
    this.stranger = true;
    // Without scary scenes his lamp shines at him from the side at once.
    this.friendly = !this.scare;
    this.goal = 'Who is that?!';
    this.message('KAUN HAI?!', GUARD, 1.8);
    this.voice('boo', [face.x, face.y, face.z], true);
    if (this.scare) {
      fxPlay('fx-night-fright', { gain: 1 });
      shake(0.18, 0.6);
    }
    const f = this.friend;
    f.look.copy(face);
    f.play(FRIGHT);
    this.voice('gasp', undefined, undefined, 0.15);
    yield 1.5;
    heartbeat(0);
    this.friendly = true;
    this.goal = 'It is only the guard.';
    this.guard.play(FRIGHT);
    this.message('AAAH! … Oh. It is only you, beta.', GUARD, 3.4);
    this.voice('gasp', [face.x, face.y, face.z], true);
    yield 2;
    this.guard.stand(LIGHTS);
    this.guard.play(CHUCKLE);
    f.play(LAUGH);
    this.voice('laugh', [face.x, face.y, face.z], true);
    this.voice('laugh', undefined, undefined, 0.3);
    yield 1.9;
    this.message(
      'Your battery is dead, beta. Pull again, I give you light.',
      GUARD,
      5,
    );
    this.guard.look.copy(box.world(gx, 0.4, gz, new Vector3()));
    this.friendly = false;
    this.inBox(box, [gx - 0.18, 1.5, -1.3], [gx - 0.06, 0.42, gz - 0.12], 0.8);
    this.hands = 'cord';
    this.goal = MAKE.generator;
    this.todo = 'cord';
    this.ctx.input.clear();
    yield () => cord.runs;
    this.todo = 'watch';
    this.goal = 'It runs!';
    const m = g.group.getWorldPosition(new Vector3());
    this.motor = fxLoop('fx-night-generator', {
      gain: 0.8,
      at: [m.x, m.y + 0.4, m.z],
    });
    shake(0.03, 0.8);
    this.say('It runs!', 'good', 1.8);
    f.play(CHEER);
    yield 1.4;
    this.message('Now the big one. The main lever!', GUARD, 4);
  }

  protected *finale(): Story {
    const box = this.boxes[3]!;
    // For a moment even the last lamps go out.
    this.hands = 'none';
    for (let i = 0; i < 4; i += 1) this.power(i, 0);
    fxPlay('fx-night-out', { gain: 1 });
    this.boxes.forEach((b) => b.light(false));
    this.motor?.set({ rate: 0.6 });
    this.goal = 'Oh no …';
    this.message('… that was not me.', this.friendName, 1.8);
    yield 1.7;
    this.motor?.set({ rate: 1 });
    const middle = this.middle(new Vector3());
    const high = box.world(0, 0, -2, new Vector3());
    high.lerp(middle, -0.35).setY(box.at[1] + 30);
    this.has = false;
    middle.setY(box.at[1] + 2);
    // A blink, not a flight through the roofs. Then slowly nearer.
    lookTo({ black: 1 }, 0.12);
    yield 0.35;
    this.shot(high, middle, 0);
    yield 0.02;
    this.shot(high.clone().lerp(middle, 0.16), middle, 9);
    lookTo({ black: 0 }, 0.5);
    this.goal = 'Look!';
    yield 1.6;
    for (const i of [3, 0, 2, 1]) {
      this.flash.push({ t: 0, zone: i });
      this.boxes[i]!.light(true);
      fxPlay('fx-night-block', { gain: 1, delay: 0.05 });
      yield 0.95;
    }
    this.say('Light aa gayi!', 'good', 3);
    this.loops.crickets.set({ gain: 0.45 });
    this.loops.hum.set({ gain: 0.2 });
    yield 1.6;
    // Down again to the people.
    const cam = box.world(0.25, 1.62, -5.4, new Vector3());
    this.put(this.guard, box, -0.75, -2.1, cam);
    this.put(this.friend, box, 0.8, -2.0, cam);
    this.stranger = false;
    this.guard.stand(LIGHTS);
    this.friend.stand(EASY);
    lookTo({ black: 1 }, 0.2);
    yield 0.4;
    const group = box.world(0.05, 1.12, -1.6, new Vector3());
    this.shot(cam.clone().lerp(group, -0.25), group, 0);
    this.fill = true;
    yield 0.02;
    this.shot(cam, group, 4);
    lookTo({ black: 0 }, 0.4);
    yield 0.6;
    this.friend.play(CHEER);
    this.voice('laugh', box.at);
    this.message('Four boxes, one cat and one mop. Shabash!', GUARD, 4);
    yield 3.1;
    this.guard.play(CHUCKLE);
    this.message(
      'Come. The chai is hot, and nobody needs a torch now.',
      GUARD,
      4,
    );
    yield 3.4;
    this.end();
  }

  private end() {
    const time = this.t;
    const n = starsOf(time, this.wrongs);
    const best = noteBest(KEY, time, true);
    playSound('well-done');
    reward({
      mission: KEY,
      points: 10,
      bombs: 1,
      text: 'Mission done: +1 bomb',
    });
    this.finish({
      summary: `${stars(n)} The campus shines again`,
      score: { time, mistakes: this.wrongs, stars: n },
      details: [
        `${clockText(time, false)} with ${this.wrongs} ${this.wrongs === 1 ? 'spark' : 'sparks'}${best ? ' · your best so far' : ''}`,
        `The steps behind you were ${this.friendName}.`,
      ],
    });
  }

  // ------------------------------------------------------------- every frame

  private swing = 0;
  private slap = 0;
  protected steps = false;

  /** The eyes go there by themselves; the feet stay free. */
  private lookAt(at: readonly number[]) {
    this.turning = { yaw: yawTo(this.ctx.player.feet(), at), left: 0.45 };
  }

  protected play(dt: number) {
    this.talk = this.talk.filter((l) => l.until > this.t);
    // At most a few steps of the story in one picture.
    for (let i = 0; i < 6 && this.phase === 'play'; i += 1) {
      if (typeof this.until === 'number') {
        this.until -= i ? 0 : dt;
        if (this.until > 0) break;
      } else if (!this.until()) break;
      const next = this.story.next();
      this.until = next.done ? Infinity : next.value;
    }
    if (this.turning) {
      const { player } = this.ctx,
        { turning: o } = this;
      const d = Math.atan2(
        Math.sin(o.yaw - player.yaw()),
        Math.cos(o.yaw - player.yaw()),
      );
      player.setYaw(player.yaw() + d * (1 - Math.exp(-dt * 13)));
      if ((o.left -= dt) < 0) this.turning = undefined;
    }
    this.film(dt);
    this.ctx.camera.updateMatrixWorld();
    this.beacon.update(dt);
    this.lamps(dt);
    this.follow(dt);
    this.bin.update(dt);
    this.cat.update(dt, this.ctx.player.feet());
    this.stir(dt);
    if (this.steps) this.footsteps(dt);
    else this.last = this.ctx.player.feet();
    const box = this.open;
    if (box) {
      box.open += (this.swing - box.open) * (1 - Math.exp(-dt * 4.5));
      this.work(box, dt);
    }
    for (const b of this.boxes) {
      // Doors fall shut behind you.
      if (b !== box && b.open) b.open *= Math.exp(-dt * 4.5);
      b.update(dt);
    }
    this.crank(dt);
    this.shine(dt);
    this.arms(dt);
    this.smoke.update(dt);
    if (this.sparks.visible && (this.sparked -= dt) < 0)
      this.sparks.visible = false;
  }

  private power(i: number, on: number) {
    pretend.power[i]!.on = on;
    showPower();
  }
  /** Tubes flicker before they burn. */
  private lamps(dt: number) {
    if (!this.flash.length) return;
    for (const r of this.flash) {
      r.t += dt;
      const s = r.t;
      this.power(
        r.zone,
        s > 0.9
          ? 1
          : s < 0.16
            ? 0.7
            : s < 0.34
              ? 0
              : s < 0.5
                ? 0.85
                : s < 0.66
                  ? 0.1
                  : 0.9,
      );
    }
    this.flash = this.flash.filter((r) => r.t <= 0.9);
  }

  private work(box: Cabinet, dt: number) {
    const { input } = this.ctx;
    const pulls = input.isHeld('interact') || input.isHeld('primary');
    if (this.hands === 'lever' && this.lever) {
      const l = this.lever;
      l.update(dt, pulls);
      box.lever = l.p;
      this.strain?.set({ gain: l.load * 0.8, rate: 0.85 + l.p * 0.3 });
      if (l.load > 0.6) shake(0.012 * l.load, 0.1, 26);
      return;
    }
    if (this.hands !== 'work') return;
    this.quietSince += dt;
    const spots = box.targets();
    let best = -1,
      far = 0.115;
    spots.forEach((p, i) => {
      const d = Math.hypot(-p.x - this.pointer.x, p.y - this.pointer.y);
      if (d < far && this.wants(i)) [best, far] = [i, d];
    });
    this.picked = best;
    const spot = spots[best];
    const { ring } = this;
    // Somebody who does nothing for a while is shown the next thing.
    const { cables: c, fuses: f } = box;
    const next = c
      ? (c.next().clamp ?? c.next().end ?? -1)
      : f
        ? f.next() < 0
          ? f.holders.length
          : f.next()
        : -1;
    this.todo = `do ${next}`;
    const shown = spot ?? (this.quietSince > 7 ? spots[next] : undefined);
    ring.visible = Boolean(shown);
    if (shown) {
      box.world(shown.x, shown.y, shown.z - 0.03, ring.position);
      ring.quaternion.copy(this.ctx.camera.quaternion);
      ring.scale.setScalar(1 + Math.sin(this.t * 6) * 0.08);
    }
    this.v.set(-this.pointer.x, this.pointer.y, -0.05);
    if (spot) this.v.lerp(this.w.copy(spot).setZ(spot.z - 0.02), 0.6);
    this.hand.lerp(this.v, 1 - Math.exp(-dt * 18));
    box.carried.copy(this.hand);
    const e = input.consume('interact'),
      click = input.consume('primary');
    if (!e && !click) return;
    this.quietSince = 0;
    let did: Did;
    let sound = 'plug';
    if (c) {
      if (c.hand === undefined) {
        if (spot && c.take(best)) [did, sound] = ['good', 'wire'];
      } else if (spot) did = c.put(best);
      else {
        c.drop();
        fxPlay('fx-night-wire', { at: box.at, gain: 0.5 });
      }
    } else if (f && spot) {
      sound = 'fuse';
      did = best === f.holders.length ? f.reach() : f.touch(best);
    }
    if (did === 'good') fxPlay(`fx-night-${sound}`, { at: box.at });
    if (did === 'bad') this.zap(box, spot!);
  }
  private zap(box: Cabinet, spot: Vector3) {
    this.wrongs += 1;
    fxPlay('fx-night-zap', { at: box.at, gain: 1 });
    this.voice('gasp', undefined, undefined, 0.05);
    shake(0.06, 0.25);
    this.boost = 1;
    this.say(
      box.fuses ? 'Ouch! That one is still good' : 'Bzzt! Wrong colour',
      'bad',
      1.5,
    );
    const p = this.sparks.geometry.getAttribute('position') as BufferAttribute;
    box.world(spot.x, spot.y, spot.z - 0.04, this.v);
    for (let i = 0; i < p.count; i += 2) {
      const a = this.ctx.random() * Math.PI * 2,
        r = 0.02 + this.ctx.random() * 0.05,
        long = 0.02 + this.ctx.random() * 0.06;
      this.ctx.camera.getWorldDirection(this.w);
      this.right.crossVectors(this.w, UP).normalize();
      this.w
        .copy(this.right)
        .multiplyScalar(Math.cos(a))
        .addScaledVector(UP, Math.sin(a));
      p.setXYZ(
        i,
        this.v.x + this.w.x * r,
        this.v.y + this.w.y * r,
        this.v.z + this.w.z * r,
      );
      p.setXYZ(
        i + 1,
        this.v.x + this.w.x * (r + long),
        this.v.y + this.w.y * (r + long),
        this.v.z + this.w.z * (r + long),
      );
    }
    p.needsUpdate = true;
    this.sparks.visible = true;
    this.sparked = 0.12;
    this.puff(this.v, 3, 0.05);
    this.pointer.y = 0.98;
  }
  private puff(at: Vector3, n: number, size: number) {
    for (let i = 0; i < n; i += 1)
      this.smoke.emit({
        x: at.x + (this.ctx.random() - 0.5) * size,
        y: at.y,
        z: at.z + (this.ctx.random() - 0.5) * size,
        vy: 0.25 + this.ctx.random() * 0.2,
        vx: (this.ctx.random() - 0.5) * 0.2,
        life: 1.6,
        from: size,
        to: size * 6,
        thick: 0.35,
      });
  }

  /** Cord, wheel, smoke of the generator. */
  private crank(dt: number) {
    const { cord, generator: g } = this;
    g.update(dt);
    if (!cord) return;
    const { input } = this.ctx;
    const pulls =
      this.hands === 'cord' &&
      this.todo === 'cord' &&
      (input.isHeld('interact') || input.isHeld('primary'));
    if (pulls && this.lastCord < 0.02 && !cord.runs)
      fxPlay('fx-night-pull', { at: this.boxes[3]!.at });
    const did = cord.update(dt, pulls);
    if (!pulls && this.lastCord > 0.5 && cord.p <= 0.5)
      fxPlay('fx-night-rewind', { at: this.boxes[3]!.at, gain: 0.8 });
    this.lastCord = cord.p;
    g.pull(cord.p, CORD_WAY);
    g.turning +=
      ((cord.runs ? 14 : cord.wheel * 6) - g.turning) * Math.min(1, dt * 5);
    g.shaking += ((cord.runs ? 1 : 0) - g.shaking) * Math.min(1, dt * 4);
    if (did === 'cough' || did === 'start') {
      fxPlay('fx-night-cough', { at: this.boxes[3]!.at, gain: 1 });
      g.group.localToWorld(this.v.set(0.28, 0.42, 0.22));
      this.puff(this.v, 7, 0.08);
      g.shaking = 1.6;
    }
    if (did) shake(0.03, 0.15);
    if (did === 'pull') this.message('Nothing. Again!', undefined, 2);
    if (did === 'cough') this.message('It coughs! Again!', this.friendName, 2);
    if (cord.runs && Math.floor(this.t * 9) !== Math.floor((this.t - dt) * 9)) {
      g.group.localToWorld(this.v.set(0.28, 0.42, 0.22));
      this.puff(this.v, 1, 0.05);
    }
  }

  /** Mop and cardboard fall. */
  private stir(dt: number) {
    const { mop } = this;
    if (this.mopT < 0) {
      mop.position.set(0.18, 0.17, -0.02);
      mop.rotation.set(-0.02, 0, 0.05);
      mop.visible = true;
    } else if (this.mopT < 9) {
      this.mopT += dt;
      // Out of the door, hair first, right before your face.
      const s = Math.min(1, (this.mopT / 0.36) ** 2);
      const swing =
        Math.exp(-this.mopT * 2.2) * Math.sin(this.mopT * 11) * 0.12;
      mop.rotation.set(-0.02 - s * (0.62 + swing), 0, 0.05 - s * 0.2);
      mop.position.set(0.18 - s * 0.08, 0.17 + s * 0.12, -0.02 - s * 0.08);
    } else {
      this.mopT += dt;
      const s = Math.min(1, (this.mopT - 10) / 0.55);
      mop.rotation.set(-0.64 - s * 0.9, 0, -0.15 + s * 1.2);
      mop.position.set(0.1 + s * 0.8, 0.29 - s * 0.25, -0.1 - s * 0.35);
    }
    // Printed on cardboard: flat, and it does not breathe.
    if (!this.paper.here || this.boardT < 0) this.paper.update(0.02);
    this.paper.root.scale.z = 0.02;
    if (this.boardT >= 0) {
      this.boardT += dt;
      const s = Math.min(1, (this.boardT / 0.62) ** 2.2);
      this.board.rotation.order = 'YXZ';
      this.board.rotation.x = s * (1.54 - this.boardUp);
      this.board.position.y =
        drawnGroundAt(this.board.position.x, this.board.position.z) + s * 0.03;
    }
  }

  /** Friends and guards: they live, look and, if together, come along. */
  private follow(dt: number) {
    const { friend, guard } = this;
    if (friend.root.visible) {
      if (this.together && !this.cinema) {
        const f = this.ctx.player.feet();
        const d = Math.hypot(f[0] - friend.at.x, f[2] - friend.at.z);
        if (d > 16) {
          // Lost in the dark: comes running from behind.
          const yaw = this.ctx.player.yaw();
          const at = ground(
            walkMap.query!,
            [f[0] + Math.sin(yaw) * 6, f[1], f[2] + Math.cos(yaw) * 6],
            4,
          );
          if (at) friend.place(at[0], drawnGroundAt(at[0], at[2]), at[2], yaw);
        } else if (d > 2.1)
          friend.go(dt, f[0], f[2], Math.min(5.5, (d - 1.7) * 1.9), 9);
        else friend.push(dt, 0, 0);
        friend.at.y = drawnGroundAt(friend.at.x, friend.at.z);
        friend.face(dt, yawTo([friend.at.x, 0, friend.at.z], f), 5);
        friend.look.set(f[0], f[1] + 1.5, f[2]);
      }
      friend.update(dt);
    }
    if (this.guardHere) guard.update(dt);
  }

  /** Steps behind you, from the second box on: they stop a moment after you do. */
  private footsteps(dt: number) {
    const f = this.ctx.player.feet();
    const moved = Math.min(
      2,
      Math.hypot(f[0] - this.last[0], f[2] - this.last[2]),
    );
    const moving = moved / Math.max(dt, 1e-3) > 0.6;
    this.last = f;
    this.stopped = moving ? 0 : this.stopped + dt;
    if (this.stopped > 0.75) {
      if (this.behind > 20) {
        this.behind = -1e6;
        this.message('… and now they stopped too.', undefined, 3);
      }
      return;
    }
    const go = moving ? moved : dt * 1.4;
    this.behind += go;
    if (((this.behind % 1.5) + 1.5) % 1.5 >= go) return;
    const yaw = this.ctx.player.yaw();
    fxPlay('fx-night-steps', {
      at: [f[0] + Math.sin(yaw) * 6, f[1], f[2] + Math.cos(yaw) * 6],
      gain: this.scare ? 0.7 : 0.35,
    });
  }

  // --------------------------------------------------------- torch and hands

  private axes() {
    const e = this.ctx.camera.matrixWorld.elements;
    this.right.set(e[0]!, e[1]!, e[2]!).normalize();
    this.up.set(e[4]!, e[5]!, e[6]!).normalize();
    this.ahead.set(-e[8]!, -e[9]!, -e[10]!).normalize();
    return this.v.set(e[12]!, e[13]!, e[14]!);
  }

  private shine(dt: number) {
    const { light, torch, open: box } = this;
    if (this.fill) {
      const eye = this.axes();
      torch.group.visible = false;
      light.at
        .copy(eye)
        .addScaledVector(this.ahead, -1.2)
        .addScaledVector(this.right, -1)
        .setY(eye.y + 0.9);
      light.dir
        .copy(eye)
        .addScaledVector(this.ahead, 3.4)
        .sub(light.at)
        .normalize();
      light.strength = 3.6;
      light.shine();
      return;
    }
    if (this.stranger) return this.strangerShines(dt);
    const eye = this.axes();
    const left = this.hands !== 'walk';
    // Walking: low in the right hand. At a box: in the left one, beside the face.
    const { group } = torch;
    const bob = left ? 0 : Math.sin(this.t * 1.7) * 0.004;
    if (left)
      group.position
        .copy(eye)
        .addScaledVector(this.right, -0.24)
        .addScaledVector(this.up, -0.13)
        .addScaledVector(this.ahead, 0.36);
    else
      group.position
        .copy(eye)
        .addScaledVector(this.right, 0.19)
        .addScaledVector(this.up, -0.2 + bob)
        .addScaledVector(this.ahead, 0.42);
    // It points where the eyes look, a little late like a hand.
    if (box && this.hands === 'work')
      box.world(this.hand.x * 0.5, 0.5 + this.hand.y * 0.5, 0.05, this.w);
    else this.w.copy(eye).addScaledVector(this.ahead, this.cinema ? 1.4 : 7);
    this.w.sub(group.position).normalize();
    this.aim.lerp(this.w, 1 - Math.exp(-dt * 12)).normalize();
    this.flicker = Math.max(0, this.flicker - dt);
    this.boost = Math.max(0, this.boost - dt * 9);
    const shaky =
      this.flicker > 0
        ? Math.sin(this.t * 61) * Math.sin(this.t * 23) > -0.1
          ? 1
          : 0.08
        : 1;
    const near = this.cinema ? this.glare : 1;
    light.strength =
      this.torchOn && this.dark
        ? TORCH * shaky * near * (1 + this.boost * 2)
        : this.boost * 4;
    torch.glass.emissiveIntensity = this.torchOn ? 2.6 * shaky : 0;
    light.dir.copy(this.aim);
    light.turn(group.quaternion);
    light.at.copy(group.position).addScaledVector(this.aim, 0.085);
    light.shine();
  }
  /** The guard's torch lights his own face, later the work. */
  private strangerShines(dt: number) {
    const { light, guard, guardTorch } = this;
    const { group } = this.torch;
    const eye = this.axes();
    group.position
      .copy(eye)
      .addScaledVector(this.right, -0.24)
      .addScaledVector(this.up, -0.5)
      .addScaledVector(this.ahead, 0.36);
    const chin = this.hands === 'empty';
    guardTorch.group.updateWorldMatrix(true, false);
    if (this.friendly) {
      // He nearly dropped it: now it shines at him from the side, and shakes.
      const s = guard.busy ? 0.05 : 0.015;
      this.w.set(
        0.55 + s * Math.sin(this.t * 19),
        1.28 + s * Math.sin(this.t * 23),
        -1.05,
      );
      guard.world(this.w, light.at);
      this.w.set(0, 1.36, 0);
      guard.world(this.w, this.w).sub(light.at);
      light.strength = 2.4;
    } else if (chin) {
      this.w.set(0.04, 1.36, -0.27);
      guard.world(this.w, light.at);
      this.w.set(0, 1.62, -0.06);
      guard.world(this.w, this.w).sub(light.at);
      light.strength = 2.6;
    } else {
      this.w.set(0.24, 1.2, -0.45);
      guard.world(this.w, light.at);
      const box = this.boxes[3]!;
      if (this.hands === 'lever') box.world(LEVER.x, LEVER.y, 0, this.w);
      else if (this.hands === 'empty') this.w.copy(eye).setY(eye.y - 0.7);
      else box.world(GENERATOR[0], 0.4, GENERATOR[1], this.w);
      this.w.sub(light.at);
      light.strength = TORCH * 0.8;
    }
    light.dir
      .lerp(this.w.normalize(), chin ? 1 : 1 - Math.exp(-dt * 7))
      .normalize();
    guardTorch.glass.emissiveIntensity = 2.6;
    this.torch.glass.emissiveIntensity = 0;
    light.shine();
  }

  private arms(dt: number) {
    const { limbs, torch, open: box } = this;
    this.axes();
    limbs.look(this.ctx.camera);
    const side = this.hands === 'walk' ? 'r' : 'l',
      other = side === 'r' ? 'l' : 'r',
      out = side === 'r' ? 1 : -1;
    const holds = this.has && this.hands !== 'none' && !this.stranger;
    torch.group.visible = holds;
    if (holds) {
      const goal = limbs.hold(side, 'torch', 0.3);
      goal.grip = 'bar';
      goal.at.copy(torch.group.position);
      // Round the torch from outside and below, the thumb in front.
      goal.fingers
        .copy(this.right)
        .multiplyScalar(-out * 0.93)
        .addScaledVector(this.up, -0.36);
      goal.palm
        .copy(this.up)
        .multiplyScalar(0.93)
        .addScaledVector(this.right, -out * 0.36);
      goal.elbow = undefined;
    } else limbs.rest(side);
    this.slap = Math.max(0, this.slap - dt);
    if (this.slap > 0) {
      const goal = limbs.hold(other, 'slap', 0.2);
      goal.grip = 'flat';
      goal.at
        .copy(torch.group.position)
        .addScaledVector(this.up, 0.02 + Math.max(0, this.slap - 0.1) * 0.6);
      goal.fingers
        .copy(this.ahead)
        .addScaledVector(this.right, 0.5)
        .normalize();
      goal.palm.copy(this.up).negate();
    } else if (box && this.hands === 'work') {
      const full = box.cables?.hand !== undefined || Boolean(box.fuses?.hand);
      const goal = limbs.hold(other, 'work', 0.35);
      goal.grip = full ? 'pinch' : 'claw';
      box.world(
        this.hand.x,
        this.hand.y,
        this.hand.z - (full ? 0 : 0.035),
        goal.at,
      );
      box.toward(0.3, 0.52, 0.8, goal.fingers).normalize();
      box.toward(0.12, -0.84, 0.52, goal.palm).normalize();
      goal.elbow = undefined;
    } else if (box && this.hands === 'lever') {
      const goal = limbs.hold(other, 'lever', 0.4);
      goal.grip = 'bar';
      box.world(...box.gripAt(this.w).toArray(), goal.at);
      box
        .toward(0, 0.45 - (this.lever?.p ?? 0) * 0.5, 0.88, goal.fingers)
        .normalize();
      box
        .toward(0, -0.88, 0.45 - (this.lever?.p ?? 0) * 0.5, goal.palm)
        .normalize();
      limbs[other].strain = (this.lever?.load ?? 0) * 0.005;
    } else if (this.hands === 'cord') {
      const g = this.generator;
      const goal = limbs.hold(other, 'cord', 0.4);
      goal.grip = 'bar';
      g.group.localToWorld(goal.at.copy(g.grip));
      this.boxes[3]!.toward(0, -0.5, 0.86, goal.fingers).normalize();
      this.boxes[3]!.toward(0, -0.86, -0.5, goal.palm).normalize();
      limbs[other].strain =
        this.lastCord > 0.05 && this.lastCord < 1 ? 0.004 : 0;
    } else limbs.rest(other);
    limbs.update(dt);
    if (holds) {
      this.q.copy(torch.group.quaternion);
      limbs.bring(side, torch.group.position, this.q);
      torch.group.quaternion.copy(this.q);
    }
  }

  // ------------------------------------------------------------------- words

  override hud(): MiniGameHud {
    return { ...super.hud(), goal: this.goal, keys: this.keys() };
  }
  private keys() {
    const { open, lever, cord } = this;
    return nightKeys({
      hands: this.hands,
      cinema: this.cinema,
      near: this.near,
      cables: open?.cables,
      fuses: open?.fuses,
      picked: this.picked,
      pulls:
        this.hands === 'lever'
          ? !!lever && !lever.home
          : this.todo === 'cord' && !cord?.runs,
      out: (cord?.p ?? 0) >= 1,
    });
  }
  protected score() {
    return `${this.done} of ${this.boxes.length} boxes`;
  }
  protected status() {
    const c = this.open?.cables;
    if (this.hands === 'work' && c?.hand !== undefined)
      return `In your hand: the ${c.ends[c.hand]} cable`;
    if (this.hands === 'work' && this.open?.fuses?.hand)
      return this.open.fuses.hand === 'new'
        ? 'In your hand: a new fuse'
        : 'In your hand: a burnt fuse';
    return this.dark ? '' : 'All is well';
  }
  protected help() {
    switch (this.hands) {
      case 'work': {
        const c = this.open?.cables,
          f = this.open?.fuses;
        const what = c
          ? c.hand === undefined
            ? 'take the cable'
            : 'put it in'
          : f?.hand === 'burnt'
            ? 'at the tray: throw it away'
            : f?.hand
              ? 'put it in'
              : 'pull it out, or take a new one';
        return `Mouse or A / D: move your hand · E or click: ${what}`;
      }
      case 'lever':
        return 'Hold E or the mouse button: pull';
      case 'cord':
        return 'Hold E: pull the cord out · let go: it runs back';
      default:
        if (this.cinema) return 'Look!';
        return this.near
          ? 'E: open the box'
          : 'W A S D: walk · Shift: run · Mouse: look';
    }
  }
  protected extra(): Omit<WorldHud, 'brief' | 'flash'> {
    const { goesTo } = this;
    const box = this.boxes[goesTo];
    return {
      ...this.kept,
      captions: this.talk.map(({ key, who, text }) => ({
        key,
        text,
        ...(who ? { who } : {}),
      })),
      marks: this.boxes.map((_, i) => ({
        label: `Box ${i + 1}`,
        state: this.isOn(i) ? 'on' : i === goesTo && this.dark ? 'now' : 'next',
      })),
      ...(this.torchOn && box && !this.cinema && this.todo !== 'watch'
        ? {
            arrow: {
              angle: this.toward(box.at),
              text: `Box ${goesTo + 1} · ${Math.round(this.away(box.at))} m`,
            },
          }
        : {}),
      state: `${this.phase} done ${this.done} dark ${this.dark} box ${box ? box.at.map((v) => v.toFixed(2)).join(',') : '-'} todo ${this.todo} picked ${this.picked} power ${pretend.power.map((p) => p.on).join(',')}`,
    };
  }
}
const UP = new Vector3(0, 1, 0);
