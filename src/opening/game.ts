import * as THREE from 'three';
import { fxLoop, fxPlay, fxWant } from '../fx/sound';
import type { FxLoop } from '../fx/sound';
import { heartbeat, lookTo, shake, slowMotion } from '../fx/screen';
import { Guard } from '../minigames/bombfblock/guard';
import { DOWN, Hero, LIT, PLANT, SLAM } from '../minigames/bombfblock/hero';
import { placesOf } from '../minigames/bombfblock/places';
import type { Places } from '../minigames/bombfblock/places';
import { SafeLine, TABLE } from '../minigames/bombfblock/safe';
import { ToyBox, ToyKit } from '../minigames/bombfblock/toy';
import type { MiniGameContext, MiniGameHud, Vec3 } from '../minigames/types';
import { pretendNow } from '../minigames/world/conditions';
import { WorldGame } from '../minigames/world/flow';
import { Beacon } from '../minigames/world/marks';
import { Somebody } from '../minigames/world/people';
import {
  bearing,
  ground,
  pointAlong,
  progressOn,
  walk,
  wayLength,
} from '../minigames/world/routes';
import { air } from '../realism/atmosphere';
import type { MotionInput } from '../realism/people-motion';
import { useAppStore } from '../state/app-store';
import { FOV } from '../state/camera-store';
import { curtainOpen } from '../state/curtain';
import { usePlayerStore } from '../state/player-store';
import { walkMap } from '../state/npc-store';
import { strike } from '../state/weather-store';
import { playSound } from '../systems/audio-events';
import { playerConfigFor } from '../systems/player-controller';
import { pointInPolygon } from '../systems/campus-geometry';
import { DEFAULT_AVATAR } from '../systems/save';
import { WEATHERS } from '../systems/weather';
import { CharacterRig, personFor } from '../world/character-mesh';
import { loadedCampus } from '../world/campus';
import { outdoorBaseAt } from '../world/interiors';
import { clockLeft, clockText, linesOf, soft, STRANGER } from './script';
import type { LineId } from './script';
import { openingSeen, useOpeningStore } from './store';
import type { OpeningState } from './store';

// The opening of the game. The last night: rain, the last box, the red button. Then
// "four years earlier": the first day, a stranger who asks the way, and the campus
// belongs to the player. Films and play go over into each other without a cut to a menu.

type Stage =
  | 'load'
  | 'sky'
  | 'light'
  | 'runner'
  | 'back'
  | 'run'
  | 'caught'
  | 'plant'
  | 'boxes'
  | 'dash'
  | 'table'
  | 'black'
  | 'morning'
  | 'meet'
  | 'answer'
  | 'name'
  | 'eyes'
  | 'walk'
  | 'leave';

/** For browser tests and pictures: the running opening. */
export const live: { game?: LastNight | undefined } = {};

const NIGHT = 23 * 60 + 47;
/** So far one runs with the box, and how fast (m, m/s). */
const RUN = 105,
  PACE = { walk: 3.4, sprint: 6.3 },
  DAY_PACE = { walk: 2.2, sprint: 5 };
const REACH = 2.6,
  /** The guard starts so far before the corner (m). */
  AHEAD = 42,
  /** After being caught one stands so far back on the way (m). */
  BACK = 22;
const SECONDS = {
  sky: 5.4,
  light: 2.9,
  runner: 3.8,
  back: 2.6,
  boxes: 2.1,
  table: 5.4,
  black: 4.4,
  morning: 6.4,
  meet: 3.4,
  answer: 2.6,
  name: 2.8,
  eyes: 1.3,
};
/** Everything is drawn once behind the black (pictures). */
const WARM = 26;
const SKIP = 0.9;

const forward = (yaw: number): [number, number] => [
  -Math.sin(yaw),
  -Math.cos(yaw),
];

/** Does this way lead through a house? Its end is at a door. */
const indoors = (way: readonly Vec3[]): boolean => {
  const long = wayLength(way);
  for (let d = 4; d < long - 4; d += 2) {
    const { at } = pointAlong(way, d);
    const inside = loadedCampus.campus.buildings.some(
      (b) => b.footprint && pointInPolygon([at[0], at[2]], b.footprint),
    );
    if (inside) return true;
  }
  return false;
};

/** The player as others see them, for the films. */
class You {
  readonly rig: CharacterRig;
  private readonly motion: MotionInput = { state: 'idle', distance: 0, dt: 0 };
  constructor(parent: THREE.Object3D) {
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.rig = new CharacterRig(avatar.body, avatar);
    parent.add(this.rig.group);
  }
  update(dt: number, at: Vec3, yaw: number, speed: number) {
    const { group } = this.rig;
    group.position.set(...at);
    group.rotation.y = yaw;
    this.motion.state = speed > 2.8 ? 'run' : speed > 0.1 ? 'walk' : 'idle';
    this.motion.distance = speed * dt;
    this.motion.dt = dt;
    this.rig.move(this.motion);
  }
  dispose() {
    this.rig.group.removeFromParent();
    this.rig.dispose();
  }
}

export class LastNight extends WorldGame {
  override freeMovement = false;
  override ownsCamera = true;
  pace = PACE;
  quit = false;
  stage: Stage = 'load';
  /** Seconds in this stage. */
  s = 0;
  private readonly places: Places;
  private readonly body;
  private readonly words;
  private readonly kit = new ToyKit();
  private readonly you: You;
  private readonly hero: Hero;
  private readonly friend: Somebody;
  private readonly guard: Guard;
  private readonly table: SafeLine;
  private readonly mark: Beacon;
  private readonly boxes: ToyBox[] = [];
  /** The last box: on the back, in the hands, on the ground. */
  private readonly box: ToyBox;
  private readonly corner: number;
  /** From where one runs to the corner, and from there to the button. */
  private readonly way: Vec3[];
  private readonly long: number;
  private along = 0;
  private readonly home: { position: Vec3; yaw: number };
  private readonly goalDay: { block: string; door: Vec3 };
  private night?: (() => void) | undefined;
  private readonly loops: FxLoop[] = [];
  private gone = 0;
  private warm = 0;
  private held = 0;
  private leaving = -1;
  private beep = 0;
  private said = 0;
  private saidUntil = 0;
  private told = new Set<LineId>();
  private follow = 0;
  private hudAt = 0;
  private side: readonly [number, number] = [1, 0];
  private done = false;
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();

  constructor(ctx: MiniGameContext) {
    super(ctx);
    live.game = this;
    const app = useAppStore.getState(),
      { campus } = loadedCampus,
      query = walkMap.query!;
    this.body = app.profile?.avatar.body ?? DEFAULT_AVATAR.body;
    const spawn = app.spawn!;
    this.home = { position: [...spawn.position], yaw: spawn.yaw };
    this.places = placesOf(campus, query);
    this.goalDay = this.blockFor(spawn.position);
    this.words = linesOf(this.body, this.goalDay.block);
    fxWant('bomb', 'heart', 'societyweek');
    this.night = pretendNow({
      minutes: NIGHT,
      weather: WEATHERS.storm,
      hold: true,
      empty: true,
    });
    const mode = usePlayerStore.getState().mode;
    this.undo.push(() => {
      if (live.game === this) live.game = undefined;
      this.night?.();
      this.loops.forEach((l) => l.stop(0.3));
      air.uTorch.value.set(0, -1000, 0, 0);
      usePlayerStore.getState().setMode(mode);
      this.lens(FOV.first);
      if (!this.done) {
        ctx.player.teleport(this.home.position);
        ctx.player.setYaw(this.home.yaw);
      }
      useOpeningStore.getState().end();
    });

    const { corners, line, toBlock, start } = this.places;
    // The corner from which it is a good run to the button, and never a long one.
    const far = corners.map((c) => {
      const w = walk(query, c.at, line);
      return w ? Math.abs(wayLength(w) - 45) : Infinity;
    });
    this.corner = far.indexOf(Math.min(...far));
    // One comes from where the last box was hidden: a run past the cars and the trees.
    const to = corners[this.corner]!.at;
    let full: Vec3[] = [start, to],
      off = Infinity;
    for (const from of [start, ...this.places.hides.map((h) => h.at)]) {
      const w = walk(query, from, to);
      if (!w || indoors(w)) continue;
      const d = Math.abs(wayLength(w) - RUN);
      if (d < off) {
        off = d;
        full = w;
      }
    }
    const cut = Math.max(0, wayLength(full) - RUN);
    this.way = [pointAlong(full, cut).at];
    let sum = 0;
    for (let i = 1; i < full.length; i += 1) {
      sum += Math.hypot(
        full[i]![0] - full[i - 1]![0],
        full[i]![2] - full[i - 1]![2],
      );
      if (sum > cut) this.way.push(full[i]!);
    }
    this.long = wayLength(this.way);

    this.you = new You(this.root);
    this.hero = new Hero(this.root);
    const avatar = app.profile?.avatar ?? DEFAULT_AVATAR,
      mine = personFor(avatar.body, avatar),
      woman = this.body === 'female',
      friends = woman
        ? (['student_f2', 'student_f4'] as const)
        : (['student_m5', 'student_m2'] as const);
    const [fx, fz] = forward(toBlock);
    this.friend = new Somebody(
      this.root,
      friends[0] === mine ? friends[1] : friends[0],
      woman ? '#b3553a' : '#2f6f8f',
      [line[0] + fx * 0.5 - fz * 1.5, line[1], line[2] + fz * 0.5 + fx * 1.5],
      toBlock,
    );
    // He comes towards the corner while one runs to it: near enough to be afraid of.
    const { round } = this.places,
      around = wayLength(round),
      met = progressOn(round, to[0], to[2]).along / around;
    this.guard = new Guard(
      ctx,
      this.root,
      round,
      { pace: 1.3, sees: 12, wide: 22 },
      (met - AHEAD / around + 2) % 1,
    );
    this.table = new SafeLine(this.root, line, toBlock, 5.6);
    this.mark = new Beacon(this.root, 0xffc531, 1.1, 7);
    corners.forEach((c, i) => {
      const box = new ToyBox(this.root, this.kit);
      if (i !== this.corner) box.put(c.at, c.yaw);
      this.boxes.push(box);
    });
    this.box = this.boxes[this.corner]!;
    this.undo.push(() => {
      this.you.dispose();
      this.hero.dispose();
      this.friend.dispose();
      this.guard.dispose();
      this.table.dispose();
      this.boxes.forEach((b) => b.dispose());
      this.kit.dispose();
    });
    usePlayerStore.getState().setMode('first');
    ctx.player.teleport(this.way[0]!);
    this.show({ stage: 'load' });
  }

  // ---- small helpers

  private close() {
    openingSeen();
    this.quit = true;
  }
  /** A block the two can look for: not too near and not too far. */
  private blockFor(from: Vec3): { block: string; door: Vec3 } {
    const query = walkMap.query!;
    let best: { block: string; door: Vec3; off: number } | undefined;
    for (const b of loadedCampus.campus.buildings) {
      if (!/^[A-E]$/.test(b.id)) continue;
      for (const { position: p } of b.entries ?? []) {
        if (!p) continue;
        const door = ground(query, [p[0], outdoorBaseAt(p[0], p[1]), p[1]], 5),
          way = door && walk(query, from, door);
        if (!door || !way) continue;
        // Through no other house: they talk under the sky.
        if (indoors(way)) continue;
        // Block C when it suits: the story knows it as the first class.
        const off = Math.abs(wayLength(way) - 75) + (b.id === 'C' ? 0 : 20);
        if (!best || off < best.off) best = { block: b.id, door, off };
      }
    }
    return best ?? { block: 'C', door: from };
  }
  private show(part: Partial<OpeningState>) {
    useOpeningStore.setState(part);
  }
  private go(stage: Stage, film: boolean) {
    this.stage = stage;
    this.s = 0;
    this.ownsCamera = film;
    this.freeMovement = !film;
    this.show({
      stage,
      bars: film,
      ...(film ? { goal: undefined, keys: [], clock: undefined } : {}),
    });
  }
  /** Has this moment of the stage just come? */
  private now(at: number, dt: number) {
    return this.s >= at && this.s - dt < at;
  }
  private speak(id: LineId, seconds = 3) {
    if (this.told.has(id)) return;
    this.told.add(id);
    this.said += 1;
    this.saidUntil = this.t + seconds;
    this.show({ line: { ...this.words[id], key: this.said } });
  }
  /** The same, but nobody is interrupted for it. */
  private after(id: LineId, seconds: number) {
    if (this.t > this.saidUntil + 0.3) this.speak(id, seconds);
  }
  private lens(fov: number) {
    const cam = this.ctx.camera as THREE.PerspectiveCamera;
    if (cam.fov === undefined || Math.abs(cam.fov - fov) < 0.01) return;
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
  /** The camera of the films: held by a hand, never under the ground. */
  private look(eye: THREE.Vector3, aim: THREE.Vector3, fov: number, hand = 1) {
    const { camera } = this.ctx,
      { t } = this;
    camera.position.copy(eye);
    camera.position.x += 0.012 * hand * Math.sin(t * 1.9);
    camera.position.y = Math.max(
      outdoorBaseAt(eye.x, eye.z) + 0.25,
      eye.y + 0.014 * hand * Math.sin(t * 2.6 + 1),
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(aim);
    camera.rotateZ(0.006 * hand * Math.sin(t * 1.3));
    this.lens(fov);
    camera.updateMatrixWorld();
  }
  /** A light of the film: from here to there. */
  private lamp(from: THREE.Vector3, to: THREE.Vector3, power = 6) {
    const d = to.clone().sub(from).normalize();
    air.uTorch.value.set(from.x, from.y, from.z, power);
    air.uTorchDir.value.set(d.x, d.y, d.z, 0.86);
  }
  /** Where the eye would be behind the player, as PlayerRig places it. */
  private behind(
    at: Vec3,
    yaw: number,
    back: number,
    eye: THREE.Vector3,
    aim: THREE.Vector3,
  ) {
    const [fx, fz] = forward(yaw),
      y = at[1] + playerConfigFor(this.body).eyeHeight - 0.05,
      px = at[0] + Math.cos(yaw) * 0.35,
      pz = at[2] - Math.sin(yaw) * 0.35;
    eye.set(px - fx * back, y, pz - fz * back);
    aim.set(px + fx, y, pz + fz);
  }
  /** The free side for a camera beside somebody (x, z), `far` metres away. */
  private free(at: Vec3, yaw: number, far: number): readonly [number, number] {
    const { R, world, player } = this.ctx;
    let best: readonly [number, number] = [1, 0],
      most = -1;
    for (const a of [70, -70, 95, -95, 45, -45, 125, -125]) {
      const [x, z] = forward(yaw + (a * Math.PI) / 180);
      const hit = world.castRay(
        new R.Ray({ x: at[0], y: at[1] + 0.8, z: at[2] }, { x, y: 0, z }),
        far + 0.4,
        true,
        undefined,
        undefined,
        player.collider,
      );
      const room = hit ? hit.timeOfImpact - 0.4 : far;
      if (room > most + 0.1) {
        most = room;
        best = [x * Math.max(0.9, room), z * Math.max(0.9, room)];
      }
    }
    return best;
  }
  /** The box is strapped to the back and blinks. */
  private strap(at: Vec3, yaw: number, run: number) {
    const [fx, fz] = forward(yaw);
    this.box.group.position.set(
      at[0] - fx * 0.27,
      at[1] + 1.02 + run * 0.025 * Math.abs(Math.sin(this.t * 9)),
      at[2] - fz * 0.27,
    );
    this.box.group.rotation.set(0, yaw + Math.PI, 0);
  }
  private blink(dt: number, pause: number, at?: Vec3) {
    this.beep -= dt;
    if (this.beep < 0) {
      this.beep = pause;
      fxPlay('fx-bomb-beep', { gain: 0.6, ...(at ? { at } : {}) });
    }
    const on = this.beep > pause * 0.6 ? 1 : 0.1;
    this.boxes.forEach((b, i) => {
      if (i === this.corner || this.stage !== 'boxes') b.light(on, 0.5);
      b.tick(this.t);
    });
  }
  private drum(gain = 1) {
    fxPlay('fx-societyweek-dum', { gain, rate: 0.6 });
  }

  // ---- the play

  protected play(dt: number) {
    if (this.leaving >= 0) {
      this.leaving += dt;
      if (this.leaving > 0.5) this.close();
      return;
    }
    const { input } = this.ctx;
    this.s += dt;
    if (useOpeningStore.getState().line && this.t > this.saidUntil)
      this.show({ line: undefined });
    // Hold Space: over to the first day.
    // While one plays the same key jumps: there it has to be held longer.
    const may = this.stage !== 'walk' && this.stage !== 'leave';
    this.held = may && input.isHeld('jump') ? this.held + dt : 0;
    const skip = Math.min(1, this.held / (this.ownsCamera ? SKIP : 2 * SKIP));
    if (skip !== useOpeningStore.getState().skip) this.show({ skip });
    if (skip >= 1) {
      this.leaving = 0;
      heartbeat(0);
      lookTo({ black: 1 }, 0.4);
      this.show({ line: undefined, title: undefined });
      return;
    }
    if (this.stage === 'boxes') this.wake(dt);
    else if (this.stage === 'table') this.press(dt);
    else this[this.stage](dt);
  }

  private load() {
    // Every scene is drawn a few times behind the black, so that no film stops for a shader.
    const { line, middle, toBlock } = this.places,
      [fx, fz] = forward(toBlock),
      at = this.way[0]!;
    const n = this.warm % 4;
    this.you.update(0.03, at, 0, 4);
    this.strap(at, 0, 1);
    this.hero.show(true);
    this.hero.stand([at[0] + 1, at[1], at[2]], 0);
    this.friend.update(0.03);
    this.guard.update(0.001, at);
    this.boxes.forEach((b) => b.light(1, 0.7));
    if (n === 0)
      this.look(
        this.eye.set(line[0] - fx * 20, line[1] + 24, line[2] - fz * 20),
        this.aim.set(...middle),
        42,
      );
    else if (n === 1)
      this.look(
        this.eye.set(at[0], at[1] + 1.2, at[2] + 3),
        this.aim.set(at[0], at[1] + 1, at[2]),
        40,
      );
    else if (n === 2)
      this.look(
        this.eye.set(line[0] - fx * 2, line[1] + 1.5, line[2] - fz * 2),
        this.aim.set(line[0] + fx * 5, line[1] + 1, line[2] + fz * 5),
        50,
      );
    else
      this.look(
        this.eye.set(at[0], at[1] + 1.6, at[2] - 4),
        this.aim.set(at[0], at[1] + 1.4, at[2]),
        65,
      );
    if (curtainOpen()) this.warm += 1;
    if (
      this.warm < WARM ||
      !this.you.rig.ready ||
      !useOpeningStore.getState().read
    )
      return;
    this.hero.show(false);
    this.t = 0;
    this.go('sky', true);
    lookTo({ black: 1 }, 0);
    lookTo({ black: 0 }, 1.4);
    this.show({
      title: { kind: 'place', big: 'FAST, Lahore', small: 'The last night' },
    });
    this.drum(1.2);
  }

  /** From the clouds down to the block, with one lightning. */
  private sky(dt: number) {
    const { line, middle, toBlock } = this.places,
      [fx, fz] = forward(toBlock),
      k = soft(this.s / SECONDS.sky);
    if (this.now(0.9, dt)) strike(160);
    if (this.now(2.5, dt)) strike(300);
    if (this.now(4.2, dt)) {
      strike(120);
      this.drum(0.9);
    }
    const back = 34 - 20 * k,
      aside = 16 - 12 * k;
    this.eye.set(
      line[0] - fx * back - fz * aside,
      line[1] + 34 - 22 * k,
      line[2] - fz * back + fx * aside,
    );
    this.aim.set(middle[0], line[1] + 9 - 4 * k, middle[2]);
    this.look(this.eye, this.aim, 46 - 8 * k, 3);
    if (this.s < SECONDS.sky) return;
    this.show({ title: undefined });
    this.go('light', true);
  }
  /** The one who must not see it, from below, with his torch in the rain. */
  private light(dt: number) {
    const far = this.way[0]!;
    this.guard.update(dt, [far[0] + 400, far[1], far[2] + 400]);
    const [x, y, z] = this.guard.at,
      k = this.s / SECONDS.light;
    if (this.lead === undefined) {
      const { round } = this.places,
        { along } = progressOn(round, x, z);
      this.lead = pointAlong(round, Math.min(wayLength(round), along + 1)).yaw;
    }
    const [fx, fz] = forward(this.lead);
    this.origin ??= [x, y, z];
    const o = this.origin,
      d = 7.5 - 1.2 * k;
    this.eye.set(
      o[0] + fx * d + fz * 1.3,
      o[1] + 0.5,
      o[2] + fz * d - fx * 1.3,
    );
    this.aim.set(x, y + 1.25, z);
    this.look(this.eye, this.aim, 38, 2);
    if (this.now(1.1, dt)) strike(200);
    if (this.s < SECONDS.light) return;
    this.go('runner', true);
    this.speak('hurry', 3.4);
    playSound('phone-buzz');
  }
  private lead: number | undefined;
  private origin: Vec3 | undefined;

  /** On the way to the corner, as the films see it. */
  private runs(dt: number) {
    this.along = Math.min(this.long * 0.45, this.along + 5.4 * dt);
    const { at, yaw } = pointAlong(this.way, this.along);
    at[1] = outdoorBaseAt(at[0], at[2]);
    this.you.update(dt, at, yaw, 5.4);
    this.strap(at, yaw, 1);
    this.blink(dt, 0.9);
    return { at, yaw };
  }
  /** Low in front of the runner; the lightning shows the face. */
  private runner(dt: number) {
    const { at, yaw } = this.runs(dt),
      [fx, fz] = forward(yaw),
      k = this.s / SECONDS.runner,
      far = 4.6 - 1.7 * k;
    if (this.now(1.3, dt)) strike(300);
    this.eye.set(
      at[0] + fx * far + fz * 0.9,
      at[1] + 0.32 + 0.35 * k,
      at[2] + fz * far - fx * 0.9,
    );
    this.aim.set(at[0], at[1] + 1.05 + 0.25 * k, at[2]);
    // From the side, as a street lamp would: the face stays half in the dark.
    this.lamp(
      new THREE.Vector3(
        at[0] + fx * 2.4 - fz * 3,
        at[1] + 3,
        at[2] + fz * 2.4 + fx * 3,
      ),
      this.aim,
      2.4,
    );
    this.look(this.eye, this.aim, 40, 4);
    if (this.s >= SECONDS.runner) this.go('back', true);
  }
  /** Close on the box, then back until the player has the picture in hand. */
  private back(dt: number) {
    const { at, yaw } = this.runs(dt),
      k = soft(this.s / SECONDS.back);
    this.behind(at, yaw, 1.15 + 2.35 * k, this.eye, this.aim);
    this.eye.y -= 0.45 * (1 - k);
    this.aim.y -= 0.35 * (1 - k);
    this.lamp(
      this.eye.clone().setY(at[1] + 2),
      new THREE.Vector3(at[0], at[1] + 1, at[2]),
      2.2,
    );
    this.look(this.eye, this.aim, 44 + (FOV.third - 44) * k, 2 * (1 - k));
    if (this.s < SECONDS.back) return;
    this.take(at, yaw);
    this.go('run', false);
    this.gone = 0;
    heartbeat(88, 0.6);
    this.show({
      keys: [
        ['W', 'run'],
        ['Mouse', 'look'],
        ['Shift', 'faster'],
      ],
    });
  }
  /** The film ends and the player goes on in the same step. */
  private take(at: Vec3, yaw: number) {
    this.you.rig.group.visible = false;
    this.ctx.player.teleport([at[0], at[1] + 0.02, at[2]]);
    this.ctx.player.setYaw(yaw);
    usePlayerStore.getState().setMode('third');
    this.lens(FOV.third);
  }
  /** What the player does now: words, way and time, a few times a second. */
  private tell(dt: number, text: string, to: Vec3, clock?: number) {
    this.mark.move(to);
    this.mark.group.visible = true;
    this.mark.update(dt);
    this.hudAt -= dt;
    if (this.hudAt > 0) return;
    this.hudAt = 0.12;
    const { player } = this.ctx;
    this.show({
      goal: {
        text,
        metres: Math.round(this.away(to)),
        turn: Math.round(bearing(player.feet(), player.yaw(), to) * 20) / 20,
      },
      clock: clock === undefined ? undefined : clockText(clock),
    });
  }
  private yawOf(): number {
    // The body turns with the feet; close enough for a box on the back.
    return this.bodyYaw;
  }
  private bodyYaw = 0;
  private before: Vec3 | undefined;
  /** Box and light go with the player. */
  private carry(dt: number, box: boolean) {
    const feet = this.ctx.player.feet(),
      b = this.before ?? feet,
      dx = feet[0] - b[0],
      dz = feet[2] - b[2],
      moved = Math.hypot(dx, dz);
    this.before = feet;
    if (moved > 0.004 && moved < 1) {
      const want = Math.atan2(-dx, -dz);
      this.bodyYaw +=
        Math.atan2(
          Math.sin(want - this.bodyYaw),
          Math.cos(want - this.bodyYaw),
        ) * Math.min(1, dt * 10);
    }
    if (box)
      this.strap(
        feet,
        this.yawOf(),
        Math.min(1, moved / Math.max(dt, 0.001) / 4),
      );
    // The one torch of the picture is the guard's when he is near, else the player's phone.
    const g = this.guard.at;
    if (Math.hypot(g[0] - feet[0], g[2] - feet[2]) > 22) {
      const [fx, fz] = forward(this.ctx.player.yaw());
      this.lamp(
        new THREE.Vector3(
          feet[0] - fx * 1.2,
          feet[1] + 2.1,
          feet[2] - fz * 1.2,
        ),
        new THREE.Vector3(feet[0] + fx * 6, feet[1], feet[2] + fz * 6),
        5,
      );
    }
  }
  private run(dt: number) {
    if (this.s < 0.05) this.bodyYaw = this.ctx.player.yaw();
    this.gone += dt;
    const c = this.places.corners[this.corner]!,
      far = this.away(c.at),
      feet = this.ctx.player.feet();
    this.guard.update(dt, feet);
    this.carry(dt, true);
    this.blink(dt, Math.max(0.3, Math.min(1, far / 45)), feet);
    this.tell(
      dt,
      'Take the last box to F Block',
      c.at,
      clockLeft(105, this.gone),
    );
    if (this.now(2.2, dt)) this.speak('light', 3.2);
    if (this.now(7, dt)) strike(600);
    if (far < 24) this.after('near', 3);
    if (this.guard.sure >= 1) {
      this.guard.chase();
      this.told.delete('caught');
      this.speak('caught', 2.4);
      playSound('whistle-long', { strength: 0.8 });
      this.stage = 'caught';
      this.s = 0;
      return;
    }
    if (far > REACH) {
      if (this.s > 6) this.show({ keys: [] });
      return;
    }
    this.show({ keys: [['E', 'put the box down']] });
    if (this.ctx.input.take('interact', 0.25) === undefined) return;
    this.mark.group.visible = false;
    this.side = this.free(c.at, c.yaw, 2.3);
    this.hero.show(true);
    this.hero.plant(c.at, c.yaw, this.box);
    usePlayerStore.getState().setMode('first');
    this.go('plant', true);
  }
  /** He has seen the light: black for a moment, and on from a little way back. */
  private caught(dt: number) {
    const feet = this.ctx.player.feet();
    this.guard.update(dt, feet);
    this.carry(dt, true);
    if (this.now(1.1, dt)) lookTo({ black: 1 }, 0.35);
    if (this.now(1.6, dt)) {
      const c = this.places.corners[this.corner]!.at;
      const { at, yaw } = pointAlong(this.way, this.long - BACK);
      this.before = undefined;
      this.place(at, c);
      this.bodyYaw = yaw;
      this.guard.again(at);
      // He is tired now: nobody gets stuck here.
      this.guard.change({ pace: 1, sees: 7, wide: 18 });
      lookTo({ black: 0 }, 0.6);
    }
    if (this.s < 1.9) return;
    this.stage = 'run';
    this.s = 7.1;
    this.told.delete('again');
    this.speak('again', 2.4);
  }

  private plant(dt: number) {
    const c = this.places.corners[this.corner]!,
      [fx, fz] = forward(c.yaw),
      k = soft(this.s / PLANT);
    this.hero.update(dt);
    this.box.light(this.s > LIT ? 1 : 0.1, 0.9);
    this.box.tick(this.t);
    if (this.now(DOWN, dt)) {
      fxPlay('fx-bomb-set', { at: c.at });
      shake(0.02, 0.2);
    }
    if (this.now(LIT, dt)) fxPlay('fx-bomb-click', { at: c.at });
    const mx = c.at[0] + fx * 0.45,
      mz = c.at[2] + fz * 0.45;
    this.eye.set(
      mx + this.side[0] * (1 - 0.22 * k),
      c.at[1] + 1.05 - 0.55 * k,
      mz + this.side[1] * (1 - 0.22 * k),
    );
    this.aim.set(mx, c.at[1] + 0.75 - 0.4 * k, mz);
    this.lamp(this.eye.clone().setY(c.at[1] + 2), this.aim, 2.2);
    this.look(this.eye, this.aim, 42 - 6 * k, 2);
    if (this.s < PLANT) return;
    this.hero.drop();
    this.hero.show(false);
    this.box.put(this.box.at, c.yaw);
    this.go('boxes', true);
    this.boxes.forEach((b) => b.light(0, 1));
  }
  /** One after the other the other three wake up. */
  private wake(dt: number) {
    const others = [0, 1, 2, 3].filter((i) => i !== this.corner),
      each = SECONDS.boxes / 3,
      n = Math.min(2, Math.floor(this.s / each)),
      i = others[n]!,
      { at, yaw } = this.places.corners[i]!,
      box = this.boxes[i]!;
    for (let j = 0; j < 3; j += 1)
      if (this.now(j * each + 0.16, dt)) {
        fxPlay('fx-bomb-beep', { gain: 1.2, rate: 0.85 + 0.18 * j });
        this.drum(0.7);
      }
    const [fx, fz] = forward(yaw),
      k = this.s / each - n;
    box.light(k > 0.22 ? 1 : 0, 0.7);
    box.tick(this.t);
    // From outside, low, with the wall of the block behind it.
    this.eye.set(
      at[0] - fx * (1.5 - 0.25 * k) + fz * 0.35,
      at[1] + 0.42,
      at[2] - fz * (1.5 - 0.25 * k) - fx * 0.35,
    );
    this.aim.set(at[0], at[1] + 0.32, at[2]);
    this.lamp(this.eye.clone().setY(at[1] + 1.7), this.aim, 2.2);
    this.look(this.eye, this.aim, 38, 1);
    if (this.s < SECONDS.boxes) return;
    const c = this.places.corners[this.corner]!;
    this.before = undefined;
    this.gone = 0;
    const to = this.places.line,
      turn = Math.atan2(-(to[0] - c.at[0]), -(to[2] - c.at[2]));
    this.take(c.at, turn);
    this.bodyYaw = turn;
    this.friend.doing = 'social.waveFar';
    this.loops.push(fxLoop('fx-bomb-siren', { gain: 0.35 }));
    heartbeat(118, 0.9);
    this.go('dash', false);
  }
  private dash(dt: number) {
    this.gone += dt;
    const to: Vec3 = [
        this.table.button.x,
        this.places.line[1],
        this.table.button.z,
      ],
      far = this.away(to),
      feet = this.ctx.player.feet();
    this.guard.update(dt, feet);
    this.carry(dt, false);
    this.friend.update(dt);
    this.friend.face(feet);
    this.table.update(dt, this.t, true);
    this.blink(dt, 0.35);
    this.tell(dt, 'Get to the red button', to, clockLeft(30, this.gone, 3));
    if (this.now(0.4, dt)) this.speak('set', 2.6);
    if (this.now(3.4, dt)) this.speak('seen', 2.4);
    if (this.now(4.2, dt)) strike(350);
    if (far < 20) this.after('here', 2.4);
    if (far > REACH) {
      this.show({ keys: this.s < 5 ? [['Shift', 'run']] : [] });
      return;
    }
    this.show({ keys: [['E', 'press the button']] });
    if (this.ctx.input.take('interact', 0.25) === undefined) return;
    const { line, toBlock } = this.places,
      [fx, fz] = forward(toBlock),
      stand = TABLE - 0.62;
    this.mark.group.visible = false;
    this.hero.show(true);
    this.hero.stand(
      [line[0] + fx * stand, line[1], line[2] + fz * stand],
      toBlock,
    );
    usePlayerStore.getState().setMode('first');
    heartbeat(132, 1);
    this.go('table', true);
    this.speak('sure', 1.7);
  }
  /** The face over the button, the hand, and nothing more. */
  private tableAt = 3.9;
  private press(dt: number) {
    const { line, toBlock } = this.places,
      [fx, fz] = forward(toBlock),
      { button } = this.table,
      hit = this.tableAt + SLAM;
    this.hero.update(dt);
    this.friend.update(dt);
    this.friend.face([button.x, 0, button.z]);
    this.table.update(dt, this.t, true);
    this.blink(dt, Math.max(0.12, 0.4 - this.s * 0.07));
    if (this.now(1.9, dt)) this.speak('began', 2.6);
    if (this.now(0.9, dt)) strike(260);
    if (this.now(this.tableAt, dt)) {
      this.hero.do('press');
      slowMotion(0.4, 1.4);
    }
    if (this.s < 1.8) {
      // Over the shoulder: the button, and the block it is about.
      const k = soft(this.s / 1.8);
      this.eye.set(
        line[0] - fx * (1.5 - 0.3 * k) - fz * 0.75,
        line[1] + 1.85,
        line[2] - fz * (1.5 - 0.3 * k) + fx * 0.75,
      );
      this.aim.set(button.x + fx * 9, line[1] + 2.4, button.z + fz * 9);
      this.look(this.eye, this.aim, 48, 2);
    } else if (this.s < this.tableAt) {
      const k = (this.s - 1.8) / (this.tableAt - 1.8);
      this.eye.set(
        button.x + fx * (1.25 - 0.25 * k) + fz * 0.4,
        button.y + 0.18,
        button.z + fz * (1.25 - 0.25 * k) - fx * 0.4,
      );
      this.aim.set(line[0] + fx * 0.6, line[1] + 1.5, line[2] + fz * 0.6);
      this.look(this.eye, this.aim, 38 - 5 * k, 2);
    } else {
      // From above: the button and the hand that comes down on it.
      this.eye.set(
        button.x + fx * 0.34 + fz * 0.3,
        button.y + 0.62,
        button.z + fz * 0.34 - fx * 0.3,
      );
      this.aim.set(button.x - fx * 0.06, button.y, button.z - fz * 0.06);
      this.look(this.eye, this.aim, 40, 1);
    }
    this.lamp(
      new THREE.Vector3(
        button.x + fx * 1.8 + fz * 1.2,
        button.y + 1.5,
        button.z + fz * 1.8 - fx * 1.2,
      ),
      new THREE.Vector3(line[0] + fx * 0.6, line[1] + 1.4, line[2] + fz * 0.6),
      2.2,
    );
    if (this.s < hit) return;
    fxPlay('fx-bomb-press', { gain: 1.4 });
    lookTo({ black: 1 }, 0);
    heartbeat(0);
    this.go('black', true);
    this.show({ line: undefined });
  }

  // ---- four years earlier

  private black(dt: number) {
    if (this.now(0.5, dt)) {
      this.night?.();
      this.night = undefined;
      air.uTorch.value.set(0, -1000, 0, 0);
      this.hero.show(false);
      this.guard.dispose();
      this.table.group.visible = false;
      this.boxes.forEach((b) => (b.group.visible = false));
      this.ctx.player.teleport(this.home.position);
      this.ctx.player.setYaw(this.home.yaw);
      this.you.rig.group.visible = true;
      this.friend.doing = undefined;
      this.friend.put(this.comes().from);
    }
    if (this.now(1, dt)) {
      this.show({
        title: {
          kind: 'years',
          big: 'Four years earlier',
          small: 'Chaar saal pehle',
        },
      });
      this.drum(1.3);
    }
    // Behind the black the day is drawn already.
    if (this.s > 0.7) this.dayView(0, 0.001);
    if (this.s < SECONDS.black) return;
    this.go('morning', true);
    lookTo({ black: 0 }, 1.6);
    this.show({
      title: { kind: 'game', big: 'FAST LAHORE', small: 'Day one' },
    });
    this.drum(1.3);
  }
  private comesNow?: { from: Vec3; to: Vec3 };
  /** The stranger walks up from the side to where one talks. */
  private comes(): { from: Vec3; to: Vec3 } {
    if (this.comesNow) return this.comesNow;
    const { position: p, yaw } = this.home,
      [fx, fz] = forward(yaw),
      at = (ahead: number, aside: number): Vec3 =>
        ground(
          walkMap.query!,
          [
            p[0] + fx * ahead - fz * aside,
            p[1],
            p[2] + fz * ahead + fx * aside,
          ],
          2,
        ) ?? [p[0] + fx * ahead, p[1], p[2] + fz * ahead];
    return (this.comesNow = { from: at(8, 3), to: at(1.7, 0.25) });
  }
  /** From the sky down to somebody who stands there and knows nobody. */
  private dayView(k: number, dt: number) {
    const { position: p, yaw } = this.home,
      [fx, fz] = forward(yaw);
    this.you.update(dt, p, yaw, 0);
    const far = 62 - 56.5 * k,
      up = 40 * (1 - k) ** 1.5 + 1.7;
    this.eye.set(
      p[0] + fx * far + fz * (9 - 7.2 * k),
      p[1] + up,
      p[2] + fz * far - fx * (9 - 7.2 * k),
    );
    this.aim.set(p[0], p[1] + 1.4 + 5 * (1 - k), p[2]);
    this.look(this.eye, this.aim, 50 - 8 * k, 2);
  }
  private morning(dt: number) {
    this.dayView(soft(this.s / SECONDS.morning), dt);
    if (this.now(4.2, dt)) this.show({ title: undefined });
    if (this.now(4.4, dt)) {
      const { from, to } = this.comes();
      this.friend.goto(walk(walkMap.query!, from, to) ?? [from, to], 2.4);
    }
    this.friend.update(dt);
    if (this.s >= SECONDS.morning) this.go('meet', true);
  }
  /** Over a shoulder: `mine` the player's, else the stranger's. */
  private over(mine: boolean, dt: number) {
    const you = this.home.position,
      it = this.friend.at,
      [a, b] = mine ? [you, it] : [it, you],
      dx = b[0] - a[0],
      dz = b[2] - a[2],
      d = Math.hypot(dx, dz) || 1,
      x = dx / d,
      z = dz / d,
      k = Math.min(1, this.s / 3);
    this.you.update(
      dt,
      you,
      Math.atan2(-(it[0] - you[0]), -(it[2] - you[2])),
      0,
    );
    this.friend.face(you);
    this.friend.update(dt);
    this.eye.set(
      a[0] - x * (0.75 - 0.12 * k) - z * 0.5,
      a[1] + 1.68,
      a[2] - z * (0.75 - 0.12 * k) + x * 0.5,
    );
    this.aim.set(b[0], b[1] + 1.5, b[2]);
    this.look(this.eye, this.aim, 40, 1);
  }
  private meet(dt: number) {
    this.over(true, dt);
    if (this.now(0.5, dt)) this.speak('where', 2.8);
    if (this.s >= SECONDS.meet && !this.friend.walking) this.go('answer', true);
  }
  private answer(dt: number) {
    this.over(false, dt);
    if (this.now(0.2, dt)) this.speak('follow', 2.3);
    if (this.s >= SECONDS.answer) this.go('name', true);
  }
  private name(dt: number) {
    this.over(true, dt);
    if (this.now(0.2, dt)) this.speak('name', 2.6);
    if (this.now(0.6, dt)) this.friend.act('social.heart');
    if (this.s >= SECONDS.name) {
      this.eye0.copy(this.ctx.camera.position);
      this.turn0.copy(this.ctx.camera.quaternion);
      this.go('eyes', true);
    }
  }
  private readonly eye0 = new THREE.Vector3();
  private readonly turn0 = new THREE.Quaternion();
  private readonly turn1 = new THREE.Quaternion();
  /** The camera goes into the player's eyes, and the day is theirs. */
  private eyes(dt: number) {
    const { camera } = this.ctx,
      p = this.home.position,
      it = this.friend.at,
      yaw = Math.atan2(-(it[0] - p[0]), -(it[2] - p[2])),
      k = soft(this.s / SECONDS.eyes);
    this.friend.update(dt);
    this.you.rig.group.visible = k < 0.25;
    this.turn1.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
    camera.position.lerpVectors(
      this.eye0,
      this.eye.set(p[0], p[1] + playerConfigFor(this.body).eyeHeight, p[2]),
      k,
    );
    camera.quaternion.slerpQuaternions(this.turn0, this.turn1, k);
    this.lens(40 + (FOV.first - 40) * k);
    camera.updateMatrixWorld();
    if (this.s < SECONDS.eyes) return;
    this.you.rig.group.visible = false;
    this.ctx.player.teleport(p);
    this.ctx.player.setYaw(yaw);
    this.pace = DAY_PACE;
    this.go('walk', false);
    this.show({
      keys: [
        ['W A S D', 'walk'],
        ['Mouse', 'look around'],
        ['Shift', 'run'],
      ],
    });
  }
  private walk(dt: number) {
    const { block, door } = this.goalDay,
      feet = this.ctx.player.feet(),
      me = this.friend.at,
      off = Math.hypot(me[0] - feet[0], me[2] - feet[2]);
    this.follow -= dt;
    if (this.follow < 0) {
      this.follow = 0.4;
      if (off > 2.6)
        this.friend.goto(
          walk(walkMap.query!, me, feet),
          off > 7 ? 5 : off > 4 ? 3 : 1.9,
        );
      else {
        this.friend.goto(undefined);
        this.friend.face(feet);
      }
    }
    this.friend.update(dt);
    this.tell(dt, `Find Block ${block} together`, door);
    if (this.now(5, dt)) this.speak('walk1', 2.8);
    if (this.now(8, dt)) {
      this.speak('walk2', 2.6);
      this.show({ keys: [] });
    }
    if (this.now(14, dt)) this.speak('walk3', 3.2);
    // Whoever would rather look around is not held up.
    if (this.away(door) > 5 && this.s < 100) return;
    this.mark.group.visible = false;
    this.speak(this.s < 100 ? 'found' : 'alone', 2.8);
    this.friend.act('social.waveNear');
    this.show({ goal: undefined, keys: [] });
    this.stage = 'leave';
    this.s = 0;
    this.show({ stage: 'leave' });
  }
  /** A friend goes to class, and a number without a name writes. */
  private leave(dt: number) {
    if (this.now(1.6, dt)) {
      const { door } = this.goalDay;
      this.friend.goto(walk(walkMap.query!, this.friend.at, door), 2);
    }
    this.friend.update(dt);
    if (!this.friend.walking && this.s > 1.8)
      this.friend.rig.group.visible = false;
    if (this.now(3.4, dt)) {
      playSound('phone-buzz');
      this.show({
        message: STRANGER,
        keys: [
          ['P', 'your phone'],
          ['M', 'map'],
        ],
      });
    }
    if (this.now(6.2, dt)) this.speak('b3', 3.2);
    if (this.s < 9.6) return;
    this.done = true;
    this.close();
  }

  /** Esc: the pause menu of the campus. Everything waits. */
  override escape(): boolean {
    useAppStore.getState().setOverlay('pause');
    return true;
  }

  // ---- the screen is drawn by OpeningHud

  protected score() {
    return '';
  }
  protected status() {
    return '';
  }
  protected help() {
    return '';
  }
  protected extra() {
    return { state: this.stage };
  }
  override hud(): MiniGameHud {
    return { score: '', status: '', help: '' };
  }
}
