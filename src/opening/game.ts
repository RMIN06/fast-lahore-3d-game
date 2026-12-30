import * as THREE from 'three';
import { fxLoop, fxPlay, fxWant } from '../fx/sound';
import type { FxLoop } from '../fx/sound';
import { clearFx, heartbeat, lookTo, shake, slowMotion } from '../fx/screen';
import { Guard } from '../minigames/bombfblock/guard';
import { DOWN, Hero, LIT, PLANT, SLAM } from '../minigames/bombfblock/hero';
import { placesOf } from '../minigames/bombfblock/places';
import type { Places } from '../minigames/bombfblock/places';
import { SafeLine, TABLE } from '../minigames/bombfblock/safe';
import { ToyBox, ToyKit } from '../minigames/bombfblock/toy';
import type { MiniGameContext, MiniGameHud, Vec3 } from '../minigames/types';
import { pretendNow } from '../minigames/world/conditions';
import { WorldGame } from '../minigames/world/flow';
import { Somebody } from '../minigames/world/people';
import {
  ground,
  pointAlong,
  progressOn,
  walk,
  wayLength,
} from '../minigames/world/routes';
import type { ActName } from '../realism/acts';
import { air } from '../realism/atmosphere';
import type { MotionInput } from '../realism/people-motion';
import { useAppStore } from '../state/app-store';
import { FOV } from '../state/camera-store';
import { curtainOpen } from '../state/curtain';
import { usePlayerStore } from '../state/player-store';
import { walkMap } from '../state/npc-store';
import { strike } from '../state/weather-store';
import { playSound } from '../systems/audio-events';
import { pointInPolygon } from '../systems/campus-geometry';
import { playerConfigFor } from '../systems/player-controller';
import { DEFAULT_AVATAR } from '../systems/save';
import { WEATHERS } from '../systems/weather';
import { CharacterRig, personFor } from '../world/character-mesh';
import { wearOwnFace } from '../world/own-figure';
import { skinOf } from '../systems/wardrobe';
import { loadedCampus } from '../world/campus';
import { outdoorBaseAt } from '../world/interiors';
import { linesOf, otherBlock, rounded, soft, spring, vertigo } from './script';
import type { LineId } from './script';
import { openingSeen, useOpeningStore } from './store';
import type { OpeningState } from './store';

// "The last night": a film of a little more than a minute, and nothing to press.
// Storm, a guard with a torch, somebody who runs with the last box, the red button.
// Black. Four years earlier: the same friend, whom one does not know yet.
// Esc twice goes on to the next part.

const NIGHT = [
  'load',
  'sky',
  'light',
  'feet',
  'runner',
  'side',
  'rise',
  'hide',
  'plant',
  'boxes',
  'chase',
  'table',
] as const;
type Stage = (typeof NIGHT)[number] | 'black' | 'morning' | 'talk' | 'leave';

/** For browser tests and pictures: the running opening. */
export const live: { game?: LastNight | undefined } = {};

const MIDNIGHT = 23 * 60 + 47;
/** So long is the way to the corner (m), and so fast one runs in a film (m/s). */
const RUN = 105,
  PACE = 5.6,
  /** The guard starts so far before the corner (m). */
  AHEAD = 42,
  /** So near behind one he is in the chase (m). */
  BEHIND = 5.5;
const SECONDS = {
  sky: 4,
  light: 2.4,
  feet: 1.3,
  runner: 2.6,
  side: 2,
  rise: 2.4,
  hide: 5.1,
  boxes: 1.8,
  chase: 3.6,
  black: 3.9,
  morning: 3.8,
  leave: 4.6,
};
/** Behind the hedge: he calls, one sees the face, he goes on (s). */
const HIDE = { heard: 1.3, face: 1.95, goes: 3.75 };
/** Everything is drawn once behind the black (pictures). */
const WARM = 32;
/** Esc again within these seconds. */
const SURE = 3;

type Shot = 'mine' | 'theirs' | 'two' | 'low' | 'hands' | 'close';
interface Beat {
  line: LineId;
  shot: Shot;
  seconds: number;
  friend?: ActName;
  you?: ActName;
}
/** What the two say, and from where one sees it. */
const TALK: readonly Beat[] = [
  { line: 'where', shot: 'theirs', seconds: 2.3, friend: 'social.explainOne' },
  { line: 'first', shot: 'mine', seconds: 2.2, you: 'social.explain' },
  { line: 'lost', shot: 'two', seconds: 2.4, friend: 'social.laughHand' },
  { line: 'sleep', shot: 'mine', seconds: 2.3, you: 'social.explainOne' },
  { line: 'friends', shot: 'low', seconds: 2.5, friend: 'social.explain' },
  {
    line: 'name',
    shot: 'hands',
    seconds: 3,
    friend: 'social.shakeWarm',
    you: 'social.shakeWarm',
  },
  { line: 'remember', shot: 'close', seconds: 2.8 },
];

const forward = (yaw: number): [number, number] => [
  -Math.sin(yaw),
  -Math.cos(yaw),
];
const yawTo = (a: readonly number[], b: readonly number[]): number =>
  Math.atan2(-(b[0]! - a[0]!), -(b[2]! - a[2]!));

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

/** A heavy thing on a spring without swinging: `now` goes to `to` and keeps its speed. */
const drag = (
  now: THREE.Vector3,
  speed: THREE.Vector3,
  to: THREE.Vector3,
  ease: number,
  dt: number,
) => {
  now.x = pull(now, speed, to, 'x', ease, dt);
  now.y = pull(now, speed, to, 'y', ease, dt);
  now.z = pull(now, speed, to, 'z', ease, dt);
};
const pull = (
  now: THREE.Vector3,
  speed: THREE.Vector3,
  to: THREE.Vector3,
  axis: 'x' | 'y' | 'z',
  ease: number,
  dt: number,
): number => {
  const [value, left] = spring(now[axis] - to[axis], speed[axis], ease, dt);
  speed[axis] = left;
  return to[axis] + value;
};

/** The player as others see them. */
class You {
  readonly rig: CharacterRig;
  private readonly unface: () => void;
  private readonly motion: MotionInput = { state: 'idle', distance: 0, dt: 0 };
  /** What they do while standing. */
  doing?: ActName | undefined;
  constructor(parent: THREE.Object3D) {
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.rig = new CharacterRig(avatar.body, avatar);
    this.unface = wearOwnFace(this.rig, this.rig.person, skinOf(avatar));
    parent.add(this.rig.group);
  }
  get yaw() {
    return this.rig.group.rotation.y;
  }
  update(dt: number, at: Vec3, yaw: number, speed: number, snap = false) {
    const { group } = this.rig,
      turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)),
      m = this.motion;
    group.position.set(...at);
    group.rotation.y += snap ? turn : turn * Math.min(1, dt * 9);
    m.state = speed > 2.8 ? 'run' : speed > 0.1 ? 'walk' : 'idle';
    m.distance = speed * dt;
    m.dt = dt;
    m.act = speed > 0.1 ? undefined : this.doing;
    this.rig.move(m);
  }
  dispose() {
    this.unface();
    this.rig.group.removeFromParent();
    this.rig.dispose();
  }
}

/** Where one hides: the place, the direction of the low thing in front, and his walk behind it. */
interface Cover {
  at: Vec3;
  yaw: number;
  from: Vec3;
  stop: Vec3;
  to: Vec3;
  real: boolean;
}

export class LastNight extends WorldGame {
  override freeMovement = false;
  override ownsCamera = true;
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
  private readonly boxes: ToyBox[] = [];
  /** The last box: on the back, in the hands, on the ground. */
  private readonly box: ToyBox;
  private readonly corner: number;
  /** From where one runs to the corner, and from there to the button. */
  private readonly way: Vec3[];
  private readonly long: number;
  private readonly last: Vec3[];
  private along = 0;
  private aside = 1;
  private readonly cover: Cover;
  /** The camera of the last run, seen from its runner. */
  private readonly front: Vec3;
  private readonly home: { position: Vec3; yaw: number };
  private night?: (() => void) | undefined;
  private readonly loops: FxLoop[] = [];
  private warm = 0;
  private leaving = -1;
  private beep = 0;
  private said = 0;
  private saidUntil = 0;
  private sureUntil = 0;
  private beat = 0;
  private duff = 0;
  /** Esc went over the button: no bang. */
  private quiet = false;
  /** Where the camera should be and look; it follows softly, except at a cut. */
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly eyeNow = new THREE.Vector3();
  private readonly aimNow = new THREE.Vector3();
  /** How fast the camera moves: it has a weight, so it starts late and stops late. */
  private readonly eyeSpeed = new THREE.Vector3();
  private readonly aimSpeed = new THREE.Vector3();
  private readonly eyeWas = new THREE.Vector3();
  private readonly aimWas = new THREE.Vector3();
  private cut = true;
  /** The first picture after a cut: the camera is in the movement already. */
  private fresh = false;
  private side: readonly [number, number] = [1, 0];

  constructor(ctx: MiniGameContext) {
    super(ctx);
    live.game = this;
    const app = useAppStore.getState(),
      { campus } = loadedCampus,
      query = walkMap.query!;
    this.body = app.profile?.avatar.body ?? DEFAULT_AVATAR.body;
    this.eyes = playerConfigFor(this.body).eyeHeight;
    const spawn = app.spawn!;
    this.home = { position: [...spawn.position], yaw: spawn.yaw };
    this.places = placesOf(campus, query);
    this.words = linesOf(
      this.body,
      otherBlock(
        campus.buildings
          .filter((b) => /^[A-E]$/.test(b.id) && b.footprint)
          .map(({ id, footprint: f }) => ({
            id,
            at: [
              f!.reduce((sum, p) => sum + p[0], 0) / f!.length,
              f!.reduce((sum, p) => sum + p[1], 0) / f!.length,
            ] as const,
          })),
        [spawn.position[0], spawn.position[2]],
      ),
    );
    fxWant('bomb', 'heart', 'societyweek');
    this.night = pretendNow({
      minutes: MIDNIGHT,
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
      ctx.player.teleport(this.home.position);
      ctx.player.setYaw(this.home.yaw);
      clearFx(1.2);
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
    const cut = Math.max(0, wayLength(full) - RUN),
      way = [pointAlong(full, cut).at];
    let sum = 0;
    for (let i = 1; i < full.length; i += 1) {
      sum += Math.hypot(
        full[i]![0] - full[i - 1]![0],
        full[i]![2] - full[i - 1]![2],
      );
      if (sum > cut) way.push(full[i]!);
    }
    this.way = rounded(way);
    this.long = wayLength(this.way);
    this.last = rounded(walk(query, to, line) ?? [to, line]);
    this.cover = this.findCover();
    this.front = this.findFront();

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
      woman ? '#b3553a' : '#a5602b',
      [line[0] + fx * 0.5 - fz * 1.5, line[1], line[2] + fz * 0.5 + fx * 1.5],
      toBlock,
    );
    this.friend.rig.partner = this.you.rig;
    this.you.rig.partner = this.friend.rig;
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

  // ---- finding places

  /** Metres of free air from here in this direction. */
  private room(
    [x, y, z]: Readonly<Vec3>,
    dx: number,
    dy: number,
    dz: number,
    far: number,
  ): number {
    const { R, world, player } = this.ctx,
      d = Math.hypot(dx, dy, dz) || 1;
    const hit = world.castRay(
      new R.Ray({ x, y, z }, { x: dx / d, y: dy / d, z: dz / d }),
      far,
      true,
      undefined,
      undefined,
      player.collider,
    );
    return hit ? hit.timeOfImpact : far;
  }
  /** Can a camera here see the chest of somebody there? */
  private sees(eye: Readonly<Vec3>, at: Readonly<Vec3>): boolean {
    const from: Vec3 = [at[0], at[1] + 1.1, at[2]],
      d = [eye[0] - from[0], eye[1] - from[1], eye[2] - from[2]] as const,
      far = Math.hypot(...d) + 0.35;
    return this.room(from, ...d, far) >= far - 0.01;
  }
  /**
   * The part of a way, near `want` metres, in which a camera beside the runner
   * sees them best, and its side. `eye`: ahead, up, aside.
   */
  private spot(
    way: readonly Vec3[],
    want: number,
    metres: number,
    [ahead, up, beside]: readonly [number, number, number],
  ): { along: number; aside: number } {
    const long = wayLength(way);
    let best = { along: Math.min(want, long), aside: 1 },
      most = -Infinity;
    for (let from = 0; from <= long - metres; from += 3)
      for (const aside of [1, -1]) {
        let seen = 0;
        for (let n = 0; n <= 5; n += 1) {
          const { at, yaw } = pointAlong(way, from + (metres * n) / 5),
            [fx, fz] = forward(yaw);
          at[1] = outdoorBaseAt(at[0], at[2]);
          if (
            this.sees(
              [
                at[0] + fx * ahead + fz * beside * aside,
                at[1] + up,
                at[2] + fz * ahead - fx * beside * aside,
              ],
              at,
            )
          )
            seen += 1;
        }
        const score = seen * 12 - Math.abs(from - want);
        if (score > most) {
          most = score;
          best = { along: from, aside };
        }
      }
    return best;
  }
  /**
   * Where the camera runs in front of the last run (ahead, up, aside): no parked car
   * near the lens or between it and the runner. The low one is the best picture, so it
   * wins where it is as free as a higher one.
   */
  private findFront(): Vec3 {
    const run = (SECONDS.chase / 2) * PACE * 1.1;
    let best: Vec3 = [5.2, 0.7, 0.7],
      most = -Infinity;
    for (const up of [0.7, 1.3, 1.8])
      for (const ahead of [5.2, 4.2])
        for (const aside of [0.7, -0.7, 0.2, 1.4, -1.4]) {
          let free = 0;
          for (let n = 0; n <= 8; n += 1) {
            const { at, yaw } = pointAlong(this.last, BEHIND + (run * n) / 8),
              [fx, fz] = forward(yaw);
            at[1] = outdoorBaseAt(at[0], at[2]);
            const eye: Vec3 = [
              at[0] + fx * ahead + fz * aside,
              at[1] + up,
              at[2] + fz * ahead - fx * aside,
            ];
            // To both sides of the lens, and past both shoulders of the runner.
            const clear =
              this.room(eye, fz, 0, -fx, 1) >= 1 &&
              this.room(eye, -fz, 0, fx, 1) >= 1 &&
              [-0.5, 0, 0.5].every((x) =>
                this.sees(eye, [at[0] + fz * x, at[1], at[2] - fx * x]),
              );
            if (clear) free += 1;
          }
          const score = free - up * 0.4 - Math.abs(ahead - 5.2) * 0.2;
          if (score > most) {
            most = score;
            best = [ahead, up, aside];
          }
        }
    return best;
  }
  /** Something low beside the way (a car, a wall) with room behind it for the guard. */
  private findCover(): Cover {
    const query = walkMap.query!,
      stands = (x: number, z: number): Vec3 | undefined => {
        const y = outdoorBaseAt(x, z),
          g = ground(query, [x, y, z], 1);
        return g && Math.hypot(g[0] - x, g[2] - z) < 0.5
          ? [x, y, z]
          : undefined;
      };
    let best: Cover | undefined,
      most = -Infinity;
    for (let d = this.long - 48; d < this.long - 6; d += 1.5) {
      const { at, yaw } = pointAlong(this.way, Math.max(0, d)),
        [fx, fz] = forward(yaw);
      for (const o of [0, 1.5, -1.5, 3, -3]) {
        const p = stands(at[0] + fz * o, at[2] - fx * o);
        if (!p) continue;
        for (let a = 0; a < 16; a += 1) {
          const turn = (a / 16) * Math.PI * 2,
            [x, z] = forward(turn),
            low = this.room([p[0], p[1] + 0.5, p[2]], x, 0, z, 3);
          if (low < 0.35 || low > 1.1) continue;
          // Wide enough for somebody, and one looks over it.
          if (
            [0.4, -0.4].some(
              (w) =>
                this.room(
                  [p[0] + z * w, p[1] + 0.5, p[2] - x * w],
                  x,
                  0,
                  z,
                  3,
                ) > 1.6,
            )
          )
            continue;
          if (this.room([p[0], p[1] + 1.75, p[2]], x, 0, z, 9) < 9) continue;
          // He comes along behind it and stops right there.
          const stop = stands(p[0] + x * 6.4, p[2] + z * 6.4),
            one = stands(p[0] + x * 6.8 + z * 5, p[2] + z * 6.8 - x * 5),
            two = stands(p[0] + x * 6.8 - z * 5, p[2] + z * 6.8 + x * 5);
          if (!stop || !(one ?? two)) continue;
          // The two cameras at one's back see the hidden one, and him over the top.
          const seen = [
            [-2.5, 1.55, 0.9],
            [-3.1, 1.9, -0.8],
          ].filter(([ahead, up, aside]) => {
            const eye: Vec3 = [
              p[0] + x * ahead! + z * aside!,
              p[1] + up!,
              p[2] + z * ahead! - x * aside!,
            ];
            return (
              this.sees(eye, p) &&
              [stop, one, two].every(
                (q) => !q || this.sees(eye, [q[0], q[1] + 0.4, q[2]]),
              )
            );
          }).length;
          const back = this.room([p[0], p[1] + 1, p[2]], -x, 0, -z, 3);
          const score =
            back * 3 +
            seen * 14 -
            Math.abs(low - 0.65) * 6 -
            Math.abs(d - (this.long - 24)) * 0.15 +
            (one && two ? 4 : 0);
          if (score <= most) continue;
          most = score;
          best = {
            at: p,
            yaw: turn,
            from: one ?? two!,
            stop,
            to: two ?? one!,
            real: true,
          };
        }
      }
    }
    if (best) return best;
    const { at, yaw } = pointAlong(this.way, Math.max(0, this.long - 24)),
      [x, z] = forward(yaw);
    at[1] = outdoorBaseAt(at[0], at[2]);
    const beside = (a: number, b: number): Vec3 => {
      const px = at[0] + x * a + z * b,
        pz = at[2] + z * a - x * b;
      return [px, outdoorBaseAt(px, pz), pz];
    };
    return {
      at,
      yaw,
      from: beside(8, 5),
      stop: beside(8, 0),
      to: beside(8, -5),
      real: false,
    };
  }
  /** The free side for a camera beside somebody (x, z), `far` metres away. */
  private free(
    at: Vec3,
    yaw: number,
    far: number,
    high = 0.8,
    angles = [70, -70, 95, -95, 45, -45, 125, -125],
  ): readonly [number, number] {
    let best: readonly [number, number] = [1, 0],
      most = -1;
    for (const a of angles) {
      const [x, z] = forward(yaw + (a * Math.PI) / 180);
      const free =
        this.room([at[0], at[1] + high, at[2]], x, 0, z, far + 0.4) - 0.4;
      if (free > most + 0.1) {
        most = free;
        best = [x * Math.max(0.9, free), z * Math.max(0.9, free)];
      }
    }
    return best;
  }

  // ---- small helpers

  private close() {
    openingSeen();
    this.quit = true;
  }
  private show(part: Partial<OpeningState>) {
    useOpeningStore.setState(part);
  }
  private go(stage: Stage) {
    this.stage = stage;
    this.s = 0;
    this.cut = true;
    this.show({ stage });
  }
  /** Has this moment of the stage just come? */
  private now(at: number, dt: number) {
    return this.s >= at && this.s - dt < at;
  }
  private speak(id: LineId, seconds = 3) {
    this.said += 1;
    this.saidUntil = this.t + seconds;
    this.show({ line: { ...this.words[id], key: this.said } });
  }
  private lens(fov: number) {
    const cam = this.ctx.camera as THREE.PerspectiveCamera;
    if (cam.fov === undefined || Math.abs(cam.fov - fov) < 0.01) return;
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
  /**
   * One picture: from `eye` to `aim`. The camera follows them like something heavy
   * (`ease`, 1/s; 0 = exactly), is held by a hand and never goes under the ground.
   */
  private shoot(dt: number, fov: number, hand = 1, ease = 0, roll = 0) {
    const { camera } = this.ctx,
      { t, eyeNow, aimNow } = this;
    if (this.cut || !ease) {
      eyeNow.copy(this.eye);
      aimNow.copy(this.aim);
    } else {
      if (this.fresh && dt > 0) {
        this.eyeSpeed.subVectors(this.eye, this.eyeWas).divideScalar(dt);
        this.aimSpeed.subVectors(this.aim, this.aimWas).divideScalar(dt);
      }
      drag(eyeNow, this.eyeSpeed, this.eye, ease, dt);
      drag(aimNow, this.aimSpeed, this.aim, ease, dt);
    }
    this.fresh = this.cut || !ease;
    this.cut = false;
    this.eyeWas.copy(this.eye);
    this.aimWas.copy(this.aim);
    camera.position.set(
      eyeNow.x +
        0.01 * hand * (Math.sin(t * 1.7) + 0.5 * Math.sin(t * 3.1 + 2)),
      Math.max(
        outdoorBaseAt(eyeNow.x, eyeNow.z) + 0.16,
        eyeNow.y +
          0.011 * hand * (Math.sin(t * 2.3 + 1) + 0.5 * Math.sin(t * 4.1)),
      ),
      eyeNow.z + 0.01 * hand * Math.sin(t * 1.3 + 4),
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(aimNow);
    camera.rotateZ(roll + 0.005 * hand * Math.sin(t * 1.1));
    this.lens(fov);
    camera.updateMatrixWorld();
  }
  /** Sets the camera relative to somebody: metres ahead, up and aside of them. */
  private from(
    at: Readonly<Vec3>,
    yaw: number,
    ahead: number,
    up: number,
    aside: number,
    aimUp: number,
    aimAhead = 0,
  ) {
    const [fx, fz] = forward(yaw);
    this.eye.set(
      at[0] + fx * ahead + fz * aside,
      at[1] + up,
      at[2] + fz * ahead - fx * aside,
    );
    this.aim.set(at[0] + fx * aimAhead, at[1] + aimUp, at[2] + fz * aimAhead);
  }
  /** A light of the film: from here to there. */
  private lamp(from: THREE.Vector3, to: THREE.Vector3, power: number) {
    const d = to.clone().sub(from).normalize();
    air.uTorch.value.set(from.x, from.y, from.z, power);
    air.uTorchDir.value.set(d.x, d.y, d.z, 0.86);
  }
  /** From the side, as a street lamp would: a face stays half in the dark. */
  private lampBeside(at: Vec3, yaw: number, aside: number, power = 2.4) {
    const [fx, fz] = forward(yaw);
    this.lamp(
      new THREE.Vector3(
        at[0] + fx * 2.4 + fz * 3 * aside,
        at[1] + 3,
        at[2] + fz * 2.4 - fx * 3 * aside,
      ),
      new THREE.Vector3(at[0], at[1] + 1.2, at[2]),
      power,
    );
  }
  /** The box is strapped to the back and blinks. */
  private strap(at: Vec3, yaw: number, run: number, down = 0) {
    const [fx, fz] = forward(yaw),
      out = 0.27 - 0.09 * down;
    this.box.group.position.set(
      at[0] - fx * out,
      at[1] + 1.02 - 0.5 * down + run * 0.025 * Math.abs(Math.sin(this.t * 9)),
      at[2] - fz * out,
    );
    this.box.group.rotation.set(0.4 * down, yaw + Math.PI, 0, 'YXZ');
  }
  private blink(dt: number, pause: number, at?: Vec3) {
    this.beep -= dt;
    if (this.beep < 0) {
      this.beep = pause;
      fxPlay('fx-bomb-beep', { gain: 0.6, ...(at ? { at } : {}) });
    }
    const on = this.beep > pause * 0.6 ? 1 : 0.1;
    this.boxes.forEach((b) => {
      b.light(on, 0.5);
      b.tick(this.t);
    });
  }
  private drum(gain = 1, rate = 0.6) {
    fxPlay('fx-societyweek-dum', { gain, rate });
  }
  /** The duff under the run: two beats and a breath, faster and faster. */
  private pulse(dt: number, pause: number, gain = 0.7) {
    this.duff -= dt;
    if (this.duff > 0) return;
    this.beat = (this.beat + 1) % 3;
    this.duff = this.beat ? pause * 0.75 : pause * 1.5;
    this.drum(this.beat === 1 ? gain : gain * 0.6, this.beat === 1 ? 0.6 : 0.8);
  }
  /** The campus is drawn best around the player: they come along with the film. */
  private bring(at: Readonly<Vec3>) {
    this.ctx.player.teleport([at[0], at[1] + 0.02, at[2]]);
  }

  // ---- the film

  protected play(dt: number) {
    if (this.quit) return;
    if (this.leaving >= 0) {
      this.leaving += dt;
      if (this.leaving > 0.4) this.close();
      return;
    }
    this.s += dt;
    const shown = useOpeningStore.getState();
    if (shown.line && this.t > this.saidUntil) this.show({ line: undefined });
    if (shown.sure && this.t > this.sureUntil) this.show({ sure: false });
    // Three stages have names that belong to things already.
    if (this.stage === 'side') this.beside(dt);
    else if (this.stage === 'boxes') this.wake(dt);
    else if (this.stage === 'table') this.press(dt);
    else this[this.stage](dt);
  }

  /** Esc: a question first; the second one goes to the next part, never past all of it. */
  override escape(): boolean {
    if (this.leaving >= 0 || this.stage === 'load') return true;
    if (!useOpeningStore.getState().sure) {
      this.sureUntil = this.t + SURE;
      this.show({ sure: true });
      return true;
    }
    this.show({ sure: false, line: undefined, title: undefined });
    if ((NIGHT as readonly string[]).includes(this.stage)) {
      this.quiet = true;
      lookTo({ black: 1, edges: 0 }, 0.35);
      this.toBlack();
    } else {
      this.leaving = 0;
      lookTo({ black: 1 }, 0.3);
    }
    return true;
  }

  private load() {
    // Every scene is drawn a few times behind the black, so that no film stops for a shader.
    const { line, middle, toBlock } = this.places,
      at = this.way[0]!,
      n = this.warm % 6;
    this.you.update(0.03, at, 0, 4, true);
    this.strap(at, 0, 1);
    this.hero.show(true);
    this.hero.stand([at[0] + 1, at[1], at[2]], 0);
    this.friend.update(0.03);
    this.guard.update(0.001, at);
    this.boxes.forEach((b) => b.light(1, 0.7));
    if (n === 0) {
      this.from(line, toBlock, -30, 28, -9, 6);
      this.aim.set(...middle);
    } else if (n === 1) this.from(at, 0, -3, 1.2, 0, 1);
    else if (n === 2) this.from(line, toBlock, -2, 1.5, 0, 1, 5);
    else if (n === 3) this.from(this.guard.at, this.guard.yaw, 6, 0.5, 1, 1.2);
    else if (n === 4)
      this.from(this.cover.at, this.cover.yaw, -2, 1.3, 0.5, 1, 3);
    else this.from(pointAlong(this.way, this.long / 2).at, 0, 8, 5, 0, 1);
    this.cut = true;
    this.shoot(0.03, 50);
    if (curtainOpen()) this.warm += 1;
    if (
      this.warm < WARM ||
      !this.you.rig.ready ||
      !useOpeningStore.getState().read
    )
      return;
    this.hero.show(false);
    this.t = 0;
    this.go('sky');
    lookTo({ black: 1 }, 0);
    lookTo({ black: 0, edges: 0.35 }, 1);
    this.show({
      title: { kind: 'place', big: 'The last night', small: 'FAST, Lahore' },
    });
    this.drum(1.3, 0.5);
  }

  /** From the clouds down to the block, with lightning behind it. */
  private sky(dt: number) {
    const { line, middle, toBlock } = this.places,
      [fx, fz] = forward(toBlock),
      k = soft(this.s / SECONDS.sky);
    if (this.now(0.5, dt)) strike(160);
    if (this.now(2, dt)) {
      strike(220);
      this.drum(1, 0.5);
    }
    if (this.now(3.3, dt)) this.speak('out', 2.8);
    const back = 40 - 27 * k,
      aside = 24 - 21 * k;
    this.eye.set(
      line[0] - fx * back - fz * aside,
      line[1] + 38 - 33 * k,
      line[2] - fz * back + fx * aside,
    );
    this.aim.set(middle[0], line[1] + 10 - 4 * k, middle[2]);
    this.shoot(dt, 50 - 14 * k, 2, 7, 0.05 * (1 - k));
    if (this.s < SECONDS.sky) return;
    this.show({ title: undefined });
    this.lead = undefined;
    this.go('light');
    this.bring(this.guard.at);
  }
  private lead: number | undefined;
  private origin: Vec3 = [0, 0, 0];
  /** The one who must not see it: from below, and his torch goes over the lens. */
  private light(dt: number) {
    const { guard } = this,
      at = guard.at,
      k = this.s / SECONDS.light;
    if (this.lead === undefined) {
      const { round } = this.places,
        { along } = progressOn(round, at[0], at[2]),
        on = pointAlong(round, Math.min(wayLength(round), along + 1));
      this.lead = on.yaw;
      this.origin = at;
      guard.body.goto([at, pointAlong(round, along + 6).at], 0.9);
    }
    this.from(this.origin, this.lead, 7 - 2 * soft(k), 0.35, 0.9, 1.25);
    this.aim.set(at[0], at[1] + 1.3, at[2]);
    guard.act(
      dt,
      Math.atan2(-(this.eye.x - at[0]), -(this.eye.z - at[2])) +
        1.25 * (1 - soft(k * 1.25)),
      6,
    );
    this.shoot(dt, 36 - 4 * k, 1.5, 0, -0.04);
    if (this.now(1.2, dt)) strike(200);
    // Blinded for a moment.
    if (this.now(SECONDS.light - 0.45, dt)) lookTo({ white: 0.45 }, 0.4);
    if (this.s < SECONDS.light) return;
    lookTo({ white: 0 }, 0.12);
    this.run('feet', 6, [0.7, 0.3, 1.5]);
    this.drum(1.2);
    heartbeat(96, 0.6);
  }

  /** The next piece of the run, where a camera there sees it. */
  private run(
    stage: 'feet' | 'runner' | 'side' | 'rise',
    want: number,
    eye: readonly [number, number, number],
  ) {
    const s = this.spot(this.way, want, SECONDS[stage] * PACE, eye);
    this.along = s.along;
    this.aside = s.aside;
    this.go(stage);
    const { at, yaw } = pointAlong(this.way, this.along);
    this.bring(at);
    this.you.rig.group.visible = true;
    this.you.update(0.001, at, yaw, PACE, true);
  }
  private runs(dt: number) {
    this.along = Math.min(this.long, this.along + PACE * dt);
    const { at, yaw } = pointAlong(this.way, this.along);
    at[1] = outdoorBaseAt(at[0], at[2]);
    this.you.update(dt, at, yaw, PACE);
    this.strap(at, this.you.yaw, 1);
    this.blink(dt, 0.8);
    this.pulse(dt, 0.5 - 0.12 * (this.along / this.long));
    return { at, yaw: this.you.yaw };
  }
  /** Whoever carries the camera runs as well: a push with every step. */
  private steps(strength = 1) {
    const step = Math.abs(Math.sin(this.t * 9));
    this.eye.y += 0.045 * strength * (step - 0.6);
    this.aim.y += 0.02 * strength * (step - 0.6);
  }
  /** Shoes in the puddles. */
  private feet(dt: number) {
    const { at, yaw } = this.runs(dt);
    this.from(at, yaw, 0.7, 0.24, 1.5 * this.aside, 0.34, 0.15);
    this.lampBeside(at, yaw, this.aside, 2.6);
    this.shoot(dt, 42, 2, 14, 0.06 * this.aside);
    if (this.s < SECONDS.feet) return;
    this.run('runner', 18, [3.6, 0.6, 0.9]);
    this.speak('hurry', 2.5);
    playSound('phone-buzz');
  }
  /** Low in front of the runner; the lightning shows the face. */
  private runner(dt: number) {
    const { at, yaw } = this.runs(dt),
      k = this.s / SECONDS.runner;
    if (this.now(1.2, dt)) strike(260);
    this.from(
      at,
      yaw,
      4.6 - 2.3 * soft(k),
      // Low at first, then over whatever stands beside the way.
      0.4 + 0.95 * soft(Math.min(1, k * 1.6)),
      0.9 * this.aside,
      1.05 + 0.32 * k,
    );
    this.lampBeside(at, yaw, -this.aside);
    this.steps();
    this.shoot(dt, 40, 3, 10, -0.03 * this.aside);
    if (this.s < SECONDS.runner) return;
    this.run('side', 38, [0.3, 1.2, 5.2]);
    this.speak('light', 2);
  }
  /** Beside the runner, through whatever stands between. */
  private beside(dt: number) {
    const { at, yaw } = this.runs(dt);
    this.from(at, yaw, 0.9, 1.1, 5.2 * this.aside, 1.05, 0.5);
    this.lampBeside(at, yaw, this.aside, 2.2);
    this.shoot(dt, 27, 2, 9);
    if (this.s < SECONDS.side) return;
    this.run('rise', 52, [-5, 3.4, 0.6]);
  }
  /** Close on the box, then up and away: the block, and the light in front of it. */
  private rise(dt: number) {
    const { at, yaw } = this.runs(dt),
      k = soft(this.s / SECONDS.rise);
    if (this.now(1.1, dt)) strike(300);
    this.from(at, yaw, -1.3 - 6 * k, 1.35 + 3.6 * k, 0.6, 1.1, 7 * k);
    this.lamp(
      new THREE.Vector3(this.eye.x, at[1] + 2.2, this.eye.z),
      new THREE.Vector3(at[0], at[1] + 1, at[2]),
      2.2,
    );
    this.shoot(dt, 46 + 6 * k, 1.5, 11);
    if (this.s < SECONDS.rise) return;
    const c = this.cover;
    this.you.rig.group.visible = false;
    this.hero.show(true);
    this.hero.stand(c.at, c.yaw);
    this.hero.do('hide');
    this.guard.body.put(c.from);
    this.guard.yaw = yawTo(c.from, c.stop);
    this.guard.body.goto([c.from, c.stop], 2.3);
    this.duff = 9;
    heartbeat(124, 1);
    this.go('hide');
    this.bring(c.at);
    // For the face: from in front of the shoulder, never from behind.
    this.side = this.free(c.at, c.yaw, 0.9, 1.1, [72, -72, 58, -58, 88, -88]);
  }

  /** Behind something low. The light comes, stays, and goes again. */
  private hide(dt: number) {
    const { at, yaw, stop, to, from } = this.cover,
      { guard } = this,
      [fx, fz] = forward(yaw),
      down = soft(this.s / 0.4);
    this.hero.update(dt);
    this.strap(at, yaw, 0, down);
    this.box.light(this.s % 0.9 < 0.25 ? 1 : 0.1, 0.8);
    this.box.tick(this.t);
    const here = yawTo(guard.at, at);
    if (this.now(HIDE.heard, dt)) {
      this.speak('caught', 2);
      this.drum(1.3, 0.5);
    }
    if (this.now(3.3, dt)) strike(140);
    if (this.now(HIDE.goes, dt)) {
      this.speak('cat', 1.7);
      heartbeat(84, 0.6);
      guard.body.goto([stop, to], 1.5);
    }
    const looks =
      this.s < HIDE.heard
        ? yawTo(from, stop) + 0.35 * Math.sin(this.s * 3)
        : this.s < HIDE.goes
          ? here + 0.22 * Math.sin((this.s - HIDE.heard) * 2.1)
          : yawTo(stop, to);
    if (this.s > HIDE.heard && this.s < HIDE.goes) guard.body.face(at);
    guard.act(dt, looks, 5);
    if (this.s < HIDE.face) {
      // Over the back: the box blinks, and his light comes nearer.
      this.from(at, yaw, -2.5, 1.55, 0.9, 0.95, 3);
      this.shoot(dt, 44 - 3 * this.s, 1.5);
    } else if (this.s < HIDE.goes) {
      // The face; the light goes over it.
      if (this.now(HIDE.face, dt)) this.cut = true;
      const k = (this.s - HIDE.face) / (HIDE.goes - HIDE.face);
      // Near, with a wide lens: a post of the rope fence stands a metre away.
      const far = 0.94 - 0.06 * k;
      this.eye.set(
        at[0] + fx * 0.35 + this.side[0] * far,
        at[1] + 1,
        at[2] + fz * 0.35 + this.side[1] * far,
      );
      this.aim.set(at[0] + fx * 0.2, at[1] + 0.92, at[2] + fz * 0.2);
      this.shoot(dt, 54, 2);
    } else {
      if (this.now(HIDE.goes, dt)) this.cut = true;
      this.from(at, yaw, -3.1, 1.9, -0.8, 0.95, 4);
      this.shoot(dt, 38, 1.5);
    }
    if (this.s < SECONDS.hide) return;
    const c = this.places.corners[this.corner]!;
    this.side = this.free(c.at, c.yaw, 2.3);
    this.box.group.rotation.order = 'XYZ';
    this.hero.show(true);
    this.hero.plant(c.at, c.yaw, this.box);
    heartbeat(100, 0.8);
    this.go('plant');
    this.bring(c.at);
  }

  private plant(dt: number) {
    const c = this.places.corners[this.corner]!,
      [fx, fz] = forward(c.yaw);
    this.hero.update(dt);
    this.box.light(this.s > LIT ? 1 : 0.1, 0.9);
    this.box.tick(this.t);
    if (this.now(0.6, dt)) strike(240);
    if (this.now(DOWN, dt)) {
      fxPlay('fx-bomb-set', { at: c.at });
      shake(0.03, 0.25);
      this.drum(1.1, 0.5);
    }
    if (this.now(LIT, dt)) fxPlay('fx-bomb-click', { at: c.at });
    const mx = c.at[0] + fx * 0.45,
      mz = c.at[2] + fz * 0.45,
      near = this.s > 1.15;
    if (this.now(1.15, dt)) this.cut = true;
    const k = soft(near ? (this.s - 1.15) / (PLANT - 1.15) : this.s / 1.15),
      off = near ? 0.55 - 0.1 * k : 1.05 - 0.12 * k;
    this.eye.set(
      mx + this.side[0] * off,
      c.at[1] + (near ? 0.62 - 0.12 * k : 0.7 + 0.25 * k),
      mz + this.side[1] * off,
    );
    this.aim.set(mx, c.at[1] + (near ? 0.3 : 0.85 - 0.25 * k), mz);
    this.lamp(this.eye.clone().setY(c.at[1] + 2), this.aim, 2.2);
    this.shoot(dt, near ? 38 : 46, 1.5);
    if (this.s < PLANT) return;
    this.hero.drop();
    this.hero.show(false);
    this.box.put(this.box.at, c.yaw);
    this.go('boxes');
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
    for (let j = 0; j < 3; j += 1) {
      if (this.now(j * each, dt)) this.cut = true;
      if (this.now(j * each + 0.16, dt)) {
        fxPlay('fx-bomb-beep', { gain: 1.2, rate: 0.85 + 0.18 * j });
        this.drum(0.9 + 0.15 * j, 0.6 + 0.1 * j);
      }
    }
    const k = this.s / each - n,
      tilt = n % 2 ? -1 : 1;
    box.light(k > 0.22 ? 1 : 0, 0.7);
    box.tick(this.t);
    // From outside, low, with the wall of the block behind it.
    this.from(at, yaw, -1.7 + 0.5 * soft(k), 0.4, 0.35 * tilt, 0.32);
    this.lamp(this.eye.clone().setY(at[1] + 1.7), this.aim, 2.2);
    this.shoot(dt, 38, 0.5, 0, 0.07 * tilt);
    if (this.s < SECONDS.boxes) return;
    const { at: from, yaw: ahead } = pointAlong(this.last, BEHIND);
    this.along = BEHIND;
    this.you.rig.group.visible = true;
    this.you.update(0.001, from, ahead, PACE, true);
    this.guard.body.put(this.last[0]!);
    this.friend.doing = 'social.waveFar';
    this.loops.push(fxLoop('fx-bomb-siren', { gain: 0.35 }));
    heartbeat(132, 1);
    this.duff = 0;
    playSound('whistle-long', { strength: 0.8 });
    this.speak('set', 1.9);
    this.go('chase');
    this.bring(from);
  }

  /** The alarm, the whistle, and he is right behind. */
  private chase(dt: number) {
    const long = wayLength(this.last),
      half = SECONDS.chase / 2;
    if (this.now(0.35, dt)) strike(180);
    if (this.now(half, dt)) {
      this.cut = true;
      this.along = Math.max(this.along, long - half * PACE * 1.1 - 0.4);
      const { at, yaw } = pointAlong(this.last, this.along);
      this.you.update(0.001, at, yaw, PACE, true);
      this.guard.body.put(pointAlong(this.last, this.along - BEHIND).at);
      this.speak('seen', 1.8);
      strike(200);
    }
    this.along = Math.min(long, this.along + PACE * 1.1 * dt);
    const { at, yaw } = pointAlong(this.last, this.along);
    at[1] = outdoorBaseAt(at[0], at[2]);
    this.you.update(dt, at, yaw, this.along < long ? PACE * 1.1 : 0);
    const him = this.guard.body,
      { at: next, yaw: his } = pointAlong(
        this.last,
        Math.max(0.1, this.along - BEHIND),
      ),
      [sx, sz] = forward(his);
    // A little to the side, so that one sees him past the runner.
    next[0] += sz * 1.1;
    next[2] -= sx * 1.1;
    him.goto([him.at, next], PACE * 1.1);
    this.guard.act(dt, yawTo(him.at, at) + 0.16 * Math.sin(this.t * 9), 12);
    this.friend.face(at);
    this.friend.update(dt);
    this.table.update(dt, this.t, true);
    this.blink(dt, 0.3);
    this.pulse(dt, 0.34, 0.9);
    const turn = this.you.yaw;
    if (this.s < half) {
      // In front of the runner, with a long lens: he comes nearer.
      const [ahead, up, aside] = this.front;
      this.from(at, turn, ahead, up, aside, 1.15);
      this.steps(0.8);
      this.shoot(dt, 30, 4, 10, 0.03);
    } else {
      // At the back of the runner: the friend, the table, the block.
      this.from(at, turn, -2.1, 1.25, 0.8, 1.2, 5);
      this.steps(1.4);
      this.shoot(dt, 58, 5, 12, -0.04);
    }
    if (this.s < SECONDS.chase) return;
    const { line, toBlock } = this.places,
      [fx, fz] = forward(toBlock),
      stand = TABLE - 0.62;
    this.you.rig.group.visible = false;
    this.friend.doing = undefined;
    this.hero.show(true);
    this.hero.stand(
      [line[0] + fx * stand, line[1], line[2] + fz * stand],
      toBlock,
    );
    this.duff = 99;
    heartbeat(140, 1);
    this.go('table');
    // Far behind for now: he comes into the picture later.
    this.guard.body.put(this.last[0]!);
    this.bring(line);
    this.speak('sure', 1.6);
  }

  /** The button, the face while the world behind it comes near, the guard, the hand. */
  private press(dt: number) {
    const { line, toBlock } = this.places,
      [fx, fz] = forward(toBlock),
      { button } = this.table,
      face = 1.4,
      him = 3.7,
      hand = 4.6,
      face3 = new THREE.Vector3(
        line[0] + fx * 0.6,
        line[1] + 1.5,
        line[2] + fz * 0.6,
      );
    this.hero.update(dt);
    this.friend.update(dt);
    this.friend.face([button.x, 0, button.z]);
    this.table.update(dt, this.t, true);
    this.blink(dt, Math.max(0.12, 0.4 - this.s * 0.06));
    if (this.now(face, dt) || this.now(him, dt) || this.now(hand, dt))
      this.cut = true;
    if (this.now(1.7, dt)) this.speak('began', 2.6);
    if (this.now(1, dt)) strike(260);
    if (this.now(him, dt)) {
      // He nearly has them.
      this.guard.body.put([
        line[0] - fx * 6.5 + fz * 0.8,
        line[1],
        line[2] - fz * 6.5 - fx * 0.8,
      ]);
      slowMotion(0.5, 0.9);
      this.drum(1.2, 0.5);
    }
    if (this.now(hand, dt)) {
      this.hero.do('press');
      slowMotion(0.45, 1.3);
    }
    if (this.s >= him && this.s < hand) {
      const g = this.guard.body;
      g.goto([g.at, [line[0], line[1], line[2]]], 5);
      this.guard.act(dt, yawTo(g.at, line), 9);
      this.eye.set(
        line[0] + fx * 0.2 + fz * 1.1,
        line[1] + 0.9,
        line[2] + fz * 0.2 - fx * 1.1,
      );
      this.aim.set(g.at[0], g.at[1] + 1.25, g.at[2]);
      this.shoot(dt, 40, 3, 0, 0.05);
    } else {
      this.lamp(
        new THREE.Vector3(
          button.x + fx * 1.8 + fz * 1.2,
          button.y + 1.5,
          button.z + fz * 1.8 - fx * 1.2,
        ),
        face3,
        1.1,
      );
      if (this.s < face) {
        // Over the shoulder: the button, and the block it is about.
        this.from(
          line,
          toBlock,
          -1.6 + 0.35 * soft(this.s / face),
          1.85,
          -0.75,
          0,
        );
        this.aim.set(button.x + fx * 9, line[1] + 2.4, button.z + fz * 9);
        this.shoot(dt, 48, 2);
      } else if (this.s < him) {
        // The camera goes away while the lens comes near: only the world moves.
        const far = 0.95 + 1.15 * soft((this.s - face) / (him - face));
        this.eye.set(
          face3.x + fx * far + fz * 0.22,
          face3.y + 0.02,
          face3.z + fz * far - fx * 0.22,
        );
        this.aim.copy(face3);
        this.shoot(dt, vertigo(0.66, far), 1.5);
      } else {
        // From above: the button and the hand that comes down on it.
        this.eye.set(
          button.x + fx * 0.34 + fz * 0.3,
          button.y + 0.62,
          button.z + fz * 0.34 - fx * 0.3,
        );
        this.aim.set(button.x - fx * 0.06, button.y, button.z - fz * 0.06);
        this.shoot(dt, 40, 1);
      }
    }
    // The hand is down for a moment before everything is black.
    if (this.s < hand + SLAM + 0.1) return;
    fxPlay('fx-bomb-press', { gain: 1.4 });
    lookTo({ black: 1, edges: 0 }, 0);
    this.toBlack();
  }

  // ---- four years earlier

  /** The button is down. Nothing for a moment, then a bang nobody sees. */
  private toBlack() {
    heartbeat(0);
    slowMotion(1, 0);
    this.loops.splice(0).forEach((l) => l.stop(0.08));
    this.show({ line: undefined, title: undefined });
    this.go('black');
  }
  private black(dt: number) {
    if (this.now(0.7, dt) && !this.quiet) {
      fxPlay('fx-bomb-boom', { gain: 1.1 });
      fxPlay('fx-bomb-ringing', { gain: 0.6, delay: 0.5 });
    }
    if (this.now(0.3, dt)) {
      this.night?.();
      this.night = undefined;
      this.hero.show(false);
      this.guard.dispose();
      air.uTorch.value.set(0, -1000, 0, 0);
      this.table.group.visible = false;
      this.boxes.forEach((b) => (b.group.visible = false));
      this.bring(this.home.position);
      this.ctx.player.setYaw(this.home.yaw);
      this.you.rig.group.visible = true;
      this.you.doing = undefined;
      this.friend.doing = undefined;
      this.friend.put(this.ahead(8, 3));
    }
    if (this.now(this.quiet ? 0.5 : 1.5, dt)) {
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
    if (this.s > 0.4) this.dayView(0, 0.001);
    if (this.s < SECONDS.black - (this.quiet ? 1.3 : 0)) return;
    this.go('morning');
    lookTo({ black: 0, edges: 0.15 }, 1);
    this.show({
      title: { kind: 'place', big: 'Day one', small: 'Monday, 11:04' },
    });
  }
  /** A place in front of where the day begins: metres ahead and to the left. */
  private ahead(ahead: number, aside: number): Vec3 {
    const { position: p, yaw } = this.home,
      [fx, fz] = forward(yaw);
    return (
      ground(
        walkMap.query!,
        [p[0] + fx * ahead - fz * aside, p[1], p[2] + fz * ahead + fx * aside],
        2,
      ) ?? [p[0] + fx * ahead, p[1], p[2] + fz * ahead]
    );
  }
  /** From the sky down to somebody who stands there and knows nobody. */
  private dayView(k: number, dt: number) {
    const { position: p, yaw } = this.home;
    this.you.update(dt, p, yaw, 0, true);
    this.from(
      p,
      yaw,
      62 - 58.6 * k,
      40 * (1 - k) ** 1.5 + 1.55,
      14 - 12.6 * k,
      1.4 + 5 * (1 - k),
    );
    this.shoot(dt, 50 - 14 * k, 1.5);
  }
  private morning(dt: number) {
    this.dayView(soft(this.s / SECONDS.morning), dt);
    if (this.now(1.3, dt)) {
      const to = this.ahead(1.3, 0.15);
      this.friend.goto(
        walk(walkMap.query!, this.friend.at, to) ?? [this.friend.at, to],
        2.5,
      );
    }
    this.friend.update(dt);
    if (this.s < SECONDS.morning) return;
    this.show({ title: undefined });
    this.beat = -1;
    this.go('talk');
  }

  /** The two, face to face, each time from somewhere else. */
  private talk(dt: number): void {
    const you = this.home.position,
      it = this.friend.at,
      b = TALK[Math.max(0, this.beat)]!;
    if (this.beat < 0 || this.s > b.seconds) {
      this.beat += 1;
      const next = TALK[this.beat];
      if (!next) return this.farewell();
      this.s = 0;
      this.cut = true;
      this.speak(next.line, next.seconds - 0.25);
      this.friend.doing = next.friend;
      this.you.doing = next.you;
      if (next.shot === 'hands') {
        // Half a step: hands only reach so far.
        const d = Math.hypot(it[0] - you[0], it[2] - you[2]) || 1,
          k = 0.96 / d;
        this.friend.put([
          you[0] + (it[0] - you[0]) * k,
          it[1],
          you[2] + (it[2] - you[2]) * k,
        ]);
      }
      this.you.rig.group.visible = next.shot !== 'close';
      if (next.shot === 'close') {
        // It will be remembered: the same heart as in the night.
        heartbeat(64, 0.5);
        lookTo({ edges: 0.5 }, 1.2);
        this.drum(1.1, 0.5);
      }
      return this.talk(0);
    }
    const k = soft(this.s / b.seconds),
      toIt = yawTo(you, it),
      toYou = yawTo(it, you),
      mid: Vec3 = [(you[0] + it[0]) / 2, you[1], (you[2] + it[2]) / 2];
    this.you.update(dt, you, toIt, 0, this.s === 0);
    this.friend.face(you);
    this.friend.update(dt);
    switch (b.shot) {
      case 'theirs': // over the player's shoulder
        this.shoulder(you, toIt, k, -1);
        this.aim.set(it[0], it[1] + 1.5, it[2]);
        return this.shoot(dt, 38, 1);
      case 'mine': // over the shoulder of the other one
        this.shoulder(it, toYou, k, 1);
        this.aim.set(you[0], you[1] + 1.48, you[2]);
        return this.shoot(dt, 36, 1);
      case 'two': // half round both of them
        this.from(mid, toIt + 1.05 + 0.65 * k, 2.6 - 0.3 * k, 1.35, 0, 1.3);
        return this.shoot(dt, 42, 1);
      case 'low': // from below, with the sky and the houses behind
        this.from(you, toIt, -0.15, 1.02 + 0.1 * k, -0.62, 1.5);
        this.aim.set(it[0], it[1] + 1.46, it[2]);
        return this.shoot(dt, 46 - 5 * k, 1);
      case 'hands': {
        // The hands and both faces above them, a little nearer when they meet.
        this.from(mid, toIt + Math.PI / 2, 2.25 - 0.3 * k, 1.4, 0, 1.33);
        return this.shoot(dt, 40, 1);
      }
      case 'close': {
        // Nearer and nearer. She is smaller than he is.
        const face = this.body === 'female' ? 1.47 : 1.57;
        this.from(it, toYou, 1.15 - 0.25 * k, face, 0.16, face);
        return this.shoot(dt, 30 - 5 * k, 1.2);
      }
    }
  }
  /**
   * Over a shoulder. A head without hair to be seen, under a hijab, is a large smooth
   * shape from behind: there the camera stands so that it only cuts the edge.
   */
  private shoulder(at: Vec3, yaw: number, k: number, side: 1 | -1) {
    if (this.body === 'female')
      this.from(at, yaw, -0.42 + 0.1 * k, 1.6, side * 0.66, 1.5);
    else this.from(at, yaw, -0.78 + 0.15 * k, 1.65, side * 0.5, 1.5);
  }
  private farewell() {
    heartbeat(0);
    lookTo({ edges: 0 }, 0.8);
    this.friend.doing = undefined;
    this.you.doing = undefined;
    this.go('leave');
    this.speak('enjoy', 2.7);
    const to = this.ahead(7, 2.6);
    this.friend.goto(
      walk(walkMap.query!, this.friend.at, to) ?? [this.friend.at, to],
      1.7,
    );
  }
  /**
   * One goes, turns round once more, waves and runs to his class; the camera goes into
   * one's own eyes. When play begins he is a small figure far down the way.
   */
  private leave(dt: number) {
    const you = this.home.position,
      { yaw } = this.home,
      k = soft((this.s - 1.5) / (SECONDS.leave - 1.6)),
      [fx, fz] = forward(yaw);
    if (this.s <= dt) {
      this.you.rig.group.visible = true;
      this.behind = Math.min(
        2.5,
        this.room([you[0], you[1] + 1.9, you[2]], -fx, 0, -fz, 3) - 0.35,
      );
    }
    if (this.now(1.4, dt)) {
      this.friend.goto(undefined);
      this.friend.face(you);
      this.friend.doing = 'social.waveFar';
    }
    if (this.now(2.7, dt)) {
      const far = this.ahead(24, 2.6);
      this.friend.doing = undefined;
      this.friend.goto(
        walk(walkMap.query!, this.friend.at, far) ?? [this.friend.at, far],
        4.6,
      );
    }
    if (this.now(1.8, dt)) {
      this.show({
        title: { kind: 'game', big: 'FAST LAHORE', small: 'It begins now.' },
      });
      this.drum(1.4, 0.5);
    }
    this.friend.update(dt);
    this.you.update(dt, you, yaw, 0);
    this.from(
      you,
      yaw,
      -Math.max(0.6, this.behind) * (1 - k),
      this.eyes + 0.4 * (1 - k),
      -0.55 * (1 - k),
      this.eyes,
      8,
    );
    // The own head is not in the way of the own eyes.
    if (k > 0.55) this.you.rig.group.visible = false;
    this.shoot(dt, 46 + (FOV.first - 46) * k, 1 - k);
    if (this.s < SECONDS.leave) return;
    // This is the picture that play begins with: no black, only the bars open.
    this.close();
  }
  /** So high the player looks at the world. */
  private readonly eyes: number;
  /** Room for the camera at one's back in the last picture (m). */
  private behind = 0;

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
