import { skinOf } from '../../../systems/wardrobe';
import { Quaternion, Vector3 } from 'three';
import type { Object3D, PerspectiveCamera } from 'three';
import groundJson from '../../../../data/details/ground.json';
import { callGust, addPool, rainNow, splash, waterAt } from '../../../fx/water';
import { heartbeat, lookTo, shake, slowMotion } from '../../../fx/screen';
import { fxLoop, fxPlay, fxWant } from '../../../fx/sound';
import type { FxLoop } from '../../../fx/sound';
import type { ActName } from '../../../realism/acts';
import type { PersonId } from '../../../realism/people';
import { look as rainLook } from '../../../realism/rain-look';
import { useAppStore } from '../../../state/app-store';
import { reward } from '../../../state/conduct-store';
import { walkMap } from '../../../state/npc-store';
import { usePlayerStore } from '../../../state/player-store';
import { strike, weatherLook } from '../../../state/weather-store';
import { useWorldStore } from '../../../state/world-store';
import { playSound } from '../../../systems/audio-events';
import { proportions } from '../../../systems/character';
import { coverAt, roof } from '../../../systems/roof-map';
import { DEFAULT_AVATAR } from '../../../systems/save';
import { WEATHERS } from '../../../systems/weather';
import type { Weather } from '../../../systems/weather';
import { loadedCampus } from '../../../world/campus';
import { drawnGroundAt } from '../../../world/footing';
import { groundTypeAt, HARD } from '../../../world/ground-map';
import type { GroundMap } from '../../../world/ground-map';
import { outdoorBaseAt } from '../../../world/interiors';
import type { MiniGameContext, MiniGameHud, Vec3 } from '../../types';
import { clockText, noteBest, stars, bestLine } from '../best';
import { placeAt, worldGames } from '../data';
import { Countdown, LastSeconds, WorldGame } from '../flow';
import { Beacon, GroundMarks } from '../marks';
import { Somebody } from '../people';
import { ground, progressOn, walkVia, wayLength } from '../routes';
import { crownCover, dryUnderTrees } from './cover';
import type { Crown } from './cover';
import { Folder } from './folder';
import { rainKeys } from './keys';
import { builtMeshes, Roofs } from './roofs';
import {
  closing,
  drench,
  FALL_S,
  folding,
  gain,
  gustOf,
  missing,
  newDash,
  newStorm,
  PAGES,
  points,
  rate,
  stepDash,
  stepStorm,
  targetTime,
  turnBack,
} from './rules';
import { fist, Umbrella } from './umbrella';
import { insideBuilding, lanesBeside, reachOf, Van } from './van';

const GROUND = groundJson as GroundMap;
/** Roofs are looked for on a grid (m); dry places are shown when they are this far apart. */
const GRID = 3.5,
  APART = 7,
  SHOWN = 24;
const ARRIVED = 2.4;
/** The office shuts at five. */
const FIVE = 17 * 60;
const TIGHT = { walk: 1.7, sprint: 1.7 },
  LYING = { walk: 0, sprint: 0 };
/** Seconds of the two last scenes. */
const HANDED = 5,
  SOAKED = 4.2;

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
const turnTo = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function start(ctx: MiniGameContext, mode: string) {
  const { campus } = loadedCampus;
  const query = walkMap.query!;
  const route =
    worldGames.rain.find((r) => r.id === mode) ?? worldGames.rain[0]!;
  const [from, via, to] = [route.from, route.via, route.to].map((p) =>
    ground(query, placeAt(campus, p))!,
  ) as [Vec3, Vec3, Vec3];
  const way = walkVia(query, [from, via, to])!;
  return new RainDash(ctx, route, { from, via, to }, way);
}

/** A friend who is there keeps the office open so long for the others (s). */
const HOLDS = 10;

type Stage = 'play' | 'handed' | 'soaked' | 'late';

class RainDash extends WorldGame {
  // Read by the browser test.
  readonly dash = newDash();
  readonly storm = newStorm();
  readonly to: Vec3;
  readonly via: Vec3;
  readonly trees: Vec3[];
  readonly vans: Van[] = [];

  private readonly from: Vec3;
  private readonly target: number;
  private closes: number;
  private readonly facts: number[] = [];
  private readonly goal: Beacon;
  private readonly dry: GroundMarks;
  private readonly count = new Countdown((s) => this.say(s, 'plain', 0.9));
  private readonly key: string;
  private readonly sky: Weather;
  private readonly crowns: readonly Crown[];
  private readonly umbrella: Umbrella;
  private readonly folder: Folder;
  private readonly second: Object3D;
  private readonly friend: Somebody;
  private readonly clerk: Somebody;
  private readonly names: { friend: string; clerk: string };
  private readonly drum: FxLoop;
  private readonly eyeHigh: number;
  private readonly camera: PerspectiveCamera;

  private stage: Stage = 'play';
  private stageT = 0;
  private met = false;
  private cover = 0;
  /** The same without the trees: only a roof brings the umbrella back. */
  private roofed = 0;
  private readonly roofs: Roofs;
  private mapped: unknown;
  private last: Vec3;
  private speed = 0;
  private heading = 0;
  private turning = 0;
  private tight = false;
  private hold = 0;
  private lag = 0;
  private bob = 0;
  private warning = 0;
  private hinted = { over: false, van: false, slip: false, burst: false };
  private rumble = 0;
  private caption:
    { key: number; who?: string; text: string; until: number } | undefined;
  private captions = 0;
  private readonly fallEye = new Vector3();
  /** 0 upright .. 1 the umbrella lies beside somebody who fell. */
  private tip = 0;
  private readonly endEye = new Vector3();
  private readonly endLook = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();

  constructor(
    ctx: MiniGameContext,
    private readonly route: (typeof worldGames.rain)[number],
    stops: { from: Vec3; via: Vec3; to: Vec3 },
    private readonly way: readonly Vec3[],
  ) {
    super(ctx, { goal: '', steps: [], keys: [] });
    // The host has shown the start card already.
    this.phase = 'play';
    this.from = stops.from;
    this.via = stops.via;
    this.to = stops.to;
    this.target = targetTime(wayLength(way));
    this.closes = closing(this.target);
    this.key = `raindash:${route.id}`;
    this.camera = ctx.camera as PerspectiveCamera;
    this.last = this.from;
    fxWant('rain');
    this.view('first');

    this.sky = { ...WEATHERS.storm, rain: this.storm.rain, thunder: false };
    this.pretend({
      weather: this.sky,
      minutes: FIVE - Math.ceil(this.closes / 60) - 1,
      hold: true,
    });
    roof.map = undefined;
    roof.want = true;
    this.undo.push(() => {
      roof.want = false;
      roof.map = undefined;
      rainLook.uShelter.value.z = 0;
    });

    this.goal = new Beacon(this.root, 0xffc978, 2.1);
    this.goal.move(this.via);
    this.dry = new GroundMarks(this.root, 'ring', 0x7fe3e0, SHOWN, 2.6, 0.7);
    // The plants belong to the campus, above the scene of this game.
    let top: Object3D = ctx.scene;
    while (top.parent) top = top.parent;
    const plants = top.getObjectByName('plants');
    this.crowns = (plants?.userData.crowns as Crown[] | undefined) ?? [];
    this.roofs = new Roofs(builtMeshes(top));
    this.trees = dryUnderTrees(walkMap.query!, this.crowns, APART);

    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.eyeHigh = proportions(avatar.body).eyeHeight;
    this.umbrella = new Umbrella(this.root, skinOf(avatar), avatar.outfitColor);
    this.folder = new Folder(skinOf(avatar), avatar.outfitColor);
    this.root.add(this.folder.group);
    this.second = fist(skinOf(avatar), avatar.outfitColor, true);
    this.second.visible = false;
    this.root.add(this.second);
    this.undo.push(() => this.folder.dispose());

    // Women meet women here, men meet men. In the office sits staff, no student.
    const woman = avatar.body === 'female';
    this.names = woman
      ? { friend: 'Areeba', clerk: 'Miss Sana' }
      : { friend: 'Hamza', clerk: 'Usman sahib' };
    const people: [PersonId, PersonId] = woman
      ? ['student_f2', 'student_f4']
      : ['student_m2', 'teacher'];
    this.friend = this.waiting(people[0], '#6b3f3a', this.via, way, true);
    this.clerk = this.waiting(people[1], '#3c4654', this.to, way, false);
    this.undo.push(() => {
      this.friend.dispose();
      this.clerk.dispose();
    });

    for (const lane of lanesBeside(walkMap.query!, GROUND, way, (x, z) =>
      insideBuilding(loadedCampus.campus, x, z),
    )) {
      const van = new Van(ctx, this.root as never, lane, drawnGroundAt);
      this.vans.push(van);
      this.undo.push(
        addPool({ x: lane.pool[0], z: lane.pool[2], r: 2.1, full: 1 }),
        () => van.dispose(),
      );
    }
    this.drum = fxLoop('fx-rain-umbrella', { gain: 0 });
    this.undo.push(() => this.drum.stop(0.3));
    this.comeBack();
    this.place(this.from, way[1] ?? this.via);
    this.lag = ctx.player.yaw();
    this.folder.show(this.dash.pages, 0);
  }

  /** Somebody at a door, a step beside the way, who looks at who comes. */
  private waiting(
    person: PersonId,
    color: string,
    at: Vec3,
    way: readonly Vec3[],
    middle: boolean,
  ): Somebody {
    const i = middle
      ? way.reduce(
          (best, p, k) =>
            Math.hypot(p[0] - at[0], p[2] - at[2]) <
            Math.hypot(way[best]![0] - at[0], way[best]![2] - at[2])
              ? k
              : best,
          0,
        )
      : way.length - 1;
    const before = way[Math.max(0, i - 1)]!;
    const dx = before[0] - at[0],
      dz = before[2] - at[2],
      l = Math.hypot(dx, dz) || 1;
    const query = walkMap.query!;
    const side = [1.1, -1.1, 0.6]
      .map((s) =>
        ground(query, [at[0] - (dz / l) * s, at[1], at[2] + (dx / l) * s], 0.6),
      )
      .find(Boolean);
    const who = new Somebody(this.root, person, color, side ?? at, 0);
    who.face(before);
    return who;
  }

  // ---- what the host asks ----

  override ownsCamera = false;
  override freeMovement = true;
  get pace() {
    if (this.dash.down > 0) return LYING;
    return this.tight ? TIGHT : undefined;
  }
  whileCard(dt: number) {
    this.goal.update(dt);
    this.lookAround();
    this.hands(dt, 0);
    this.friend.update(dt);
    this.clerk.update(dt);
  }

  private speak(who: string | undefined, text: string, seconds = 4) {
    this.caption = {
      key: ++this.captions,
      ...(who ? { who } : {}),
      text,
      until: this.t + seconds,
    };
  }

  // ---- one frame ----

  forFriends() {
    return this.facts;
  }
  fromFriend(_fact: number, name: string) {
    if (this.phase === 'brief') return false;
    this.closes += HOLDS;
    if (this.stage === 'play')
      this.say(
        `${name} is there and keeps the door open: +${HOLDS} s`,
        'good',
        2.4,
      );
    return true;
  }

  protected play(dt: number) {
    this.goal.update(dt);
    this.dry.update(dt);
    this.lookAround();
    this.friend.update(dt);
    this.clerk.update(dt);
    this.stageT += dt;
    if (this.stage !== 'play') return this.lastScene(dt);
    // The umbrella is over one's own head: this game is played with one's own eyes.
    if (usePlayerStore.getState().mode !== 'first')
      usePlayerStore.getState().setMode('first');

    const { dash, storm } = this;
    const feet = this.ctx.player.feet();
    if (this.count.running) {
      if (this.away(this.from) > 0.6) this.ctx.player.teleport([...this.from]);
      this.last = this.ctx.player.feet();
      this.count.update(dt);
      this.hands(dt, 0);
      return;
    }
    this.move(dt, feet);
    this.tight =
      dash.down <= 0 &&
      !dash.over &&
      (this.ctx.input.isHeld('primary') || this.ctx.input.isHeld('secondary'));
    this.weather(dt);

    const inside = Boolean(useWorldStore.getState().location.buildingId);
    const seen = inside
      ? 1
      : roof.map && coverAt(roof.map, feet[0], feet[2], feet[1]);
    // While the picture from above is on its way, the last answer stays.
    if (seen !== undefined)
      this.cover +=
        (Math.max(seen, crownCover(this.crowns, feet[0], feet[2])) -
          this.cover) *
        Math.min(1, dt * 7);
    this.roofed +=
      ((inside ? 1 : this.roofs.over(feet)) - this.roofed) *
      Math.min(1, dt * 7);
    const floor = drawnGroundAt(feet[0], feet[2]);
    const steps = feet[1] - floor < 0.12;
    const water =
      inside || !steps ? 0 : waterAt(feet[0], feet[2], feet[1]).puddle;
    const events = stepDash(dash, dt, {
      cover: this.cover,
      roofed: this.roofed,
      rain: weatherLook.rain,
      speed: this.speed,
      turning: this.turning,
      puddle: water,
      smooth: steps && groundTypeAt(GROUND, feet[0], feet[2]) === HARD,
      gust: Math.max(gustOf(storm), 0.3 * rainNow().gust),
      tight: this.tight,
    });
    this.happened(events, feet);

    if (dash.over && this.ctx.input.consume('interact')) this.flick();
    for (const van of this.vans) this.drive(van, dt, feet);
    this.last = feet;
    this.hands(dt, gustOf(storm));
    this.drum.set({
      gain: dash.over
        ? 0
        : (1 - this.cover) * Math.min(1, weatherLook.rain) * 1.1,
    });
    if (dash.down > 0) this.fallen();

    if (!dash.pages) return this.go('soaked');
    if (dash.time > this.closes) return this.go('late');
    // The last fifteen seconds beat in one's ears.
    const left = this.closes - dash.time;
    heartbeat(left < 15 ? 130 : 0, 0.8);
    if (!this.met && this.away(this.via) < ARRIVED) this.meet();
    else if (this.met && this.away(this.to) < ARRIVED) {
      this.facts.push(1);
      this.go('handed');
    }
  }

  private move(dt: number, feet: Vec3) {
    const dx = feet[0] - this.last[0],
      dz = feet[2] - this.last[2],
      moved = Math.hypot(dx, dz);
    // A smooth speed: physics moves in steps of its own.
    this.speed +=
      (Math.min(7, moved / Math.max(dt, 1e-3)) - this.speed) *
      Math.min(1, dt * 9);
    let turn = 0;
    if (moved > 0.01 && this.speed > 1) {
      const heading = Math.atan2(-dx, -dz);
      turn = Math.abs(turnTo(this.heading, heading)) / Math.max(dt, 1e-3);
      this.heading = heading;
    }
    this.turning += (Math.min(20, turn) - this.turning) * Math.min(1, dt * 7);
    this.bob += moved * 2.4;
  }

  private weather(dt: number) {
    const { storm } = this;
    for (const e of stepStorm(storm, dt, this.ctx.random)) {
      if (e === 'gust-soon') {
        this.warning = 1.3;
        fxPlay('fx-rain-flap', { gain: 0.5, rate: 0.8 });
        this.say(
          storm.gusts < 2 ? 'A gust! Hold the mouse button' : 'A gust!',
          'bad',
          1.5,
        );
      } else if (e === 'gust') {
        callGust(storm.gustHard, storm.gustLong);
        fxPlay('fx-rain-flap', { gain: 0.9 });
      } else if (e === 'burst-soon') {
        this.say('Cloudburst coming: under a roof!', 'bad', 3);
        fxPlay('thunder', { gain: 0.6 });
      } else if (e === 'burst') {
        if (strike(320 + 300 * this.ctx.random())) this.rumble = 0.9;
        if (!this.hinted.burst) {
          this.hinted.burst = true;
          this.speak(
            undefined,
            'The rain comes from the side now. The blue rings are dry places.',
            5,
          );
        }
      } else this.say('It eases off. Go!', 'good', 1.8);
    }
    (this.sky as { rain: number }).rain = storm.rain;
    this.warning -= dt;
    if (this.rumble > 0) {
      this.rumble -= dt;
      if (this.rumble <= 0) shake(0.05, 0.8, 11);
    }
  }

  private happened(events: readonly string[], feet: Vec3) {
    const { dash } = this;
    for (const e of events) {
      if (e === 'splash')
        splash('foot', [feet[0], feet[1] + 0.01, feet[2]], {
          strength: 0.35 + this.speed / 8,
        });
      else if (e === 'creak') fxPlay('fx-rain-flap', { gain: 1, rate: 1.15 });
      else if (e === 'over') {
        fxPlay('fx-rain-over');
        shake(0.05, 0.35);
        this.say(
          dash.sheltered
            ? 'It turned over! Press E three times'
            : 'It turned over! E three times, or get under a roof',
          'bad',
          3,
        );
      } else if (e === 'folds') {
        fxPlay('fx-rain-flap', { gain: 0.45, rate: 1.3 });
        fxPlay('fx-rain-flap', { gain: 0.55, rate: 1.45, delay: 0.45 });
        this.say('Dry here: it folds back', 'good', 1.6);
      } else if (e === 'back') {
        fxPlay('fx-rain-back');
        fxPlay('fx-rain-shake', { gain: 0.6, delay: 0.12 });
        this.umbrella.shake();
        this.say('Back in shape', 'good', 1.2);
      } else if (e === 'slip') {
        fxPlay('fx-rain-slip');
        fxPlay('fx-rain-flop', { delay: 0.42 });
        this.say('Splat!', 'bad', 1.4);
        if (!this.hinted.slip) {
          this.hinted.slip = true;
          this.speak(
            undefined,
            'Wet tiles are slippery: jump over deep water, and turn slowly when you run.',
            5,
          );
        }
      } else if (e === 'up') shake(0.02, 0.2);
      else {
        playSound('paper-wet', { strength: 0.9 });
        if (e === 'page')
          this.say(
            dash.pages === 1
              ? 'Only one dry page left!'
              : `A page is soaked! ${dash.pages} left`,
            'bad',
          );
      }
    }
  }

  /** One press: the ribs give way with a flap, the third brings it back. */
  private flick() {
    if (this.dash.down > 0) return;
    if (turnBack(this.dash)) {
      fxPlay('fx-rain-back');
      this.umbrella.shake();
      this.say('Back in shape', 'good', 1.2);
    } else fxPlay('fx-rain-flap', { gain: 0.8, rate: 1.2 });
    shake(0.02, 0.15);
  }

  private meet() {
    this.met = true;
    gain(this.dash);
    playSound('checkpoint');
    fxPlay('page');
    this.goal.move(this.to);
    this.friend.face(this.ctx.player.feet());
    this.speak(
      this.names.friend,
      `Yaar, you forgot page five at my place! Now run to ${this.route.end}, they close at five.`,
      5.5,
    );
    this.say('+1 page', 'good', 1.6);
  }

  private drive(van: Van, dt: number, feet: Vec3) {
    const { lane } = van;
    if (van.phase === 'waits') {
      const along = progressOn(this.way, feet[0], feet[2]).along;
      // It arrives at the pool when the player does.
      if (
        lane.along - along < 11 &&
        lane.along - along > -2 &&
        Math.hypot(feet[0] - lane.pool[0], feet[2] - lane.pool[2]) < 16
      ) {
        van.start();
        this.say(
          this.hinted.van ? 'The van!' : 'A van! Keep away from the pool',
          'bad',
          2.4,
        );
        this.hinted.van = true;
      }
    }
    van.update(dt, feet);
    if (!van.splashes) return;
    const [x, y, z] = lane.pool,
      hard = Math.min(1.4, van.speed / 7);
    for (const side of [-1, 1])
      for (const step of [-1, 0, 1])
        splash(
          'wheel',
          [
            x + lane.dx * step - lane.dz * side * 0.7,
            Math.max(y, 0) + 0.02,
            z + lane.dz * step + lane.dx * side * 0.7,
          ],
          {
            strength: hard,
            dir: [
              -lane.dz * side * 0.95 + lane.dx * 0.35,
              lane.dx * side * 0.95 + lane.dz * 0.35,
            ],
            silent: side + step !== -1,
          },
        );
    const reach = reachOf(lane, feet[0], feet[2], van.speed);
    if (reach < 0.05) return this.say('Bach gaye! Not a drop', 'good', 1.8);
    fxPlay('fx-rain-drench', { gain: 0.5 + 0.5 * reach });
    // The sheet comes down right in front of the eyes, from the pool towards them.
    const tx = feet[0] - x,
      tz = feet[2] - z,
      tl = Math.hypot(tx, tz) || 1;
    for (const near of [0.35, 0.6, 0.85])
      splash('wheel', [x + tx * near, Math.max(y, 0) + 0.05, z + tz * near], {
        strength: 1.5 * reach,
        dir: [(tx / tl) * 0.7, (tz / tl) * 0.7],
        silent: true,
      });
    const safe = this.tight && !this.dash.over;
    this.happened(drench(this.dash, reach, this.tight), feet);
    shake(safe ? 0.03 : 0.08, 0.4);
    if (safe) this.say('The umbrella took it. Zabardast!', 'good', 2);
    else {
      this.say(reach > 0.4 ? 'Drenched!' : 'Splashed!', 'bad', 1.6);
      lookTo({ blur: 2 + 3 * reach }, 0);
      lookTo({ blur: 0 }, 0.9);
    }
  }

  // ---- hands, umbrella and file ----

  private hands(dt: number, gust: number) {
    const { camera, dash, umbrella: u, folder, a, b, q, q2 } = this;
    const c = u.cloth;
    const ease = (now: number, to: number, speed: number) =>
      now + (to - now) * Math.min(1, dt * speed);
    this.hold = ease(this.hold, this.tight ? 1 : 0, 9);
    c.time += dt;
    c.gust = ease(c.gust, Math.max(gust, 0.25 * rainNow().gust), 6);
    c.strain = ease(c.strain, dash.strain, 14);
    // Each press brings it a third of the way back.
    c.over = ease(c.over, dash.over ? 0.55 + 0.15 * dash.toTurn : 0, 11);
    // Under a roof the ribs go back one by one; they stay there while it swings up again.
    if (dash.over) c.back = ease(c.back, folding(dash), 24);
    else if (c.over < 0.02) c.back = 0;
    // The view turns, the arm follows a moment later.
    const yaw = this.ctx.player.yaw();
    this.lag += turnTo(this.lag, yaw) * Math.min(1, dt * 11);
    const [wx, wz] = rainNow().wind;
    // Wind in the frame of the umbrella: -z is ahead, x to the right.
    const sin = Math.sin(this.lag),
      cos = Math.cos(this.lag);
    const wr = wx * cos - wz * sin,
      wb = wx * sin + wz * cos,
      wl = Math.hypot(wr, wb) || 1;
    c.wind = Math.atan2(wb, wr);
    // Inside out it hangs ahead, where one sees what has happened to it.
    const o = smooth(c.over * 1.6);
    const pull =
      Math.min(1, c.strain * 1.1 + c.gust * 0.35) *
      (1 - this.hold) *
      (1 - 0.75 * o);

    const step = Math.sin(this.bob) * 0.012,
      low = 1 - Math.abs(Math.cos(this.bob)) * 0.012;
    const h = this.hold;
    // Hand low on the right, tip over the head; tight: lower and against the rain ahead.
    a.set(
      0.21 - 0.06 * h - 0.03 * o + (wr / wl) * 0.05 * pull,
      (-0.25 - 0.02 * h - 0.03 * o) * low,
      -0.43 - 0.03 * h - 0.05 * o + step,
    );
    b.set(
      0.1 - 0.02 * h - 0.06 * o + (wr / wl) * 0.24 * pull,
      0.5 - 0.1 * h - 0.05 * pull - 0.24 * o,
      -0.28 - 0.17 * h - 0.66 * o + (wb / wl) * 0.24 * pull + step,
    );
    if (c.shut > 0) {
      a.lerp(this.fallEye.set(0.26, -0.5, -0.45), c.shut);
      b.lerp(this.fallEye.set(0.2, -0.05, -0.75), c.shut);
    }
    // Whoever falls lets it tip over to the side, on the ground.
    const lies = dash.down > 0 && FALL_S - dash.down < 1.25;
    this.tip = ease(this.tip, lies ? 1 : 0, lies ? 8 : 5);
    if (this.tip > 0.001) {
      a.lerp(this.fallEye.set(0.5, -0.32, -0.62), this.tip);
      b.lerp(this.fallEye.set(1.2, -0.12, -1.05), this.tip);
    }
    const shiver = c.strain * 0.008;
    a.x += Math.sin(c.time * 47) * shiver;
    a.y += Math.sin(c.time * 39 + 1) * shiver;
    q.setFromAxisAngle(UP, this.lag);
    b.sub(a).normalize();
    q2.setFromUnitVectors(UP, b);
    u.group.quaternion.multiplyQuaternions(q, q2);
    u.group.position.copy(a).applyQuaternion(q).add(camera.position);
    u.shape();
    u.group.updateMatrixWorld();
    u.drip(dt, (1 - this.cover) * weatherLook.rain * (1 - c.over), wx, wz);
    // No drops fall through the cloth.
    const { x, y, z } = camera.position;
    rainLook.uShelter.value.set(
      x + sin * -0.2,
      z + cos * -0.2,
      dash.over || c.shut > 0.5 || dash.down > 0 ? 0 : 0.62,
      y + 0.45,
    );
    // The second hand comes to the stick, the file goes under the arm.
    this.second.visible = h > 0.05;
    this.second.quaternion.copy(u.group.quaternion);
    this.second.position
      .copy(b.multiplyScalar(0.085 + 0.12 * (1 - h)))
      .applyQuaternion(q)
      .add(u.group.position);
    const f = folder.group;
    a.set(
      -0.3 - 0.08 * h,
      -0.29 - 0.32 * h + Math.cos(this.bob) * 0.008,
      -0.56,
    );
    f.position.copy(a).applyQuaternion(q).add(camera.position);
    q2.setFromAxisAngle(SIDE, -0.42);
    f.quaternion.multiplyQuaternions(q, q2);
    q2.setFromAxisAngle(UP, 0.32);
    f.quaternion.multiply(q2);
    folder.show(dash.pages, dash.wet / 100);
  }

  /** Feet away, the sky, the ground; and up again. */
  private fallen() {
    const { camera } = this,
      feet = this.ctx.player.feet(),
      t = FALL_S - this.dash.down;
    const down = smooth(t / 0.45) * (1 - smooth((t - 1) / 0.7));
    const kick = smooth(t / 0.25) * (1 - smooth((t - 0.3) / 0.9));
    if (t > 0.42 && t - this.stageDt() <= 0.42) {
      splash('fall', [feet[0], drawnGroundAt(feet[0], feet[2]), feet[2]], {
        strength: 1.1,
        silent: true,
      });
      shake(0.12, 0.45);
    }
    camera.rotation.set(0, 0, 0);
    camera.rotation.order = 'YXZ';
    camera.position.set(
      feet[0],
      feet[1] + this.eyeHigh * (1 - 0.66 * down),
      feet[2],
    );
    camera.rotation.set(
      this.ctx.player.pitch() * (1 - down) + 0.62 * kick,
      this.ctx.player.yaw(),
      0.4 * down,
    );
  }
  private frame = 0;
  private stageDt() {
    return this.frame;
  }
  override update(dt: number) {
    this.frame = dt;
    super.update(dt);
    // On the ground and in the last scene the game leads the eye.
    this.ownsCamera = this.dash.down > 0 || this.stage !== 'play';
    this.freeMovement = this.stage === 'play';
  }

  // ---- the end ----

  private go(stage: Stage) {
    this.stage = stage;
    this.stageT = 0;
    this.tight = false;
    heartbeat(0);
    this.drum.set({ gain: 0 });
    this.endEye.copy(this.camera.position);
    const { dash } = this;
    this.camera.getWorldDirection(this.endLook).add(this.camera.position);
    if (stage === 'handed') {
      playSound('checkpoint');
      this.clerk.face(this.ctx.player.feet());
      this.speak(
        this.names.clerk,
        dash.pages >= 5
          ? 'Bone dry? In this storm? Shabash, beta!'
          : dash.pages >= 3
            ? `${dash.pages} pages dry. Bohat acha, that counts.`
            : 'I will iron it first. But it is in time, theek hai.',
        HANDED,
      );
    } else if (stage === 'soaked') {
      slowMotion(0.45, 1.6);
      lookTo({ grey: 0.75, edges: 0.5 }, 1);
      playSound('too-bad');
      this.speak(undefined, 'Assignment ka halwa ban gaya.', SOAKED);
    } else {
      lookTo({ grey: 0.6, edges: 0.5 }, 1);
      playSound('too-bad');
      this.speak(
        undefined,
        'Five o’clock. The shutter of the office comes down.',
        SOAKED,
      );
    }
  }

  private lastScene(dt: number) {
    const t = this.stageT,
      { camera, umbrella: u, folder } = this;
    const skip = t > 1 && this.ctx.input.consume('interact');
    if (this.stage === 'handed') {
      // A step towards the desk, eyes on who takes the file.
      const [x, y, z] = this.clerk.at;
      this.a.set(this.endEye.x - x, 0, this.endEye.z - z);
      const far = Math.max(0.01, this.a.length());
      this.a.multiplyScalar(1.45 / far);
      const k = smooth(t / 1.3);
      camera.position.set(
        this.endEye.x + (x + this.a.x - this.endEye.x) * k,
        this.endEye.y + (y + this.eyeHigh - this.endEye.y) * k,
        this.endEye.z + (z + this.a.z - this.endEye.z) * k,
      );
      this.b.set(x, y + this.eyeHigh - 0.13, z);
      camera.rotation.order = 'YXZ';
      camera.lookAt(this.b.lerpVectors(this.endLook, this.b, k));
      this.ctx.player.setYaw(camera.rotation.y);
      const shut = u.cloth.shut;
      u.cloth.shut = smooth((t - 0.7) / 0.7);
      if (shut === 0 && u.cloth.shut > 0) {
        fxPlay('fx-rain-shake', { delay: 0.45 });
        fxPlay('fx-rain-flap', { gain: 0.6 });
      }
      this.dash.over = false;
      this.dash.strain = 0;
      this.hands(dt, 0);
      // The file goes over: ahead, up to the hands, and away.
      const give = smooth((t - 1.6) / 1);
      this.a.set(-0.27 + 0.25 * give, -0.27 + 0.06 * give, -0.5 - 0.62 * give);
      this.q.setFromAxisAngle(UP, this.lag);
      folder.group.position
        .copy(this.a)
        .applyQuaternion(this.q)
        .add(camera.position);
      folder.group.visible = t < 3;
      if (t >= 3 && t - dt < 3) {
        fxPlay('page');
        fxPlay('page', { delay: 0.35 });
        const act: ActName =
          this.dash.pages >= 3 ? 'social.nod' : 'social.giggle';
        this.clerk.act(act);
      }
      if (t > HANDED || skip) this.close(true);
      return;
    }
    // Soaked or too late: the arms sink, the pages slip out of the file.
    this.hands(dt, 0);
    if (this.stage === 'soaked') {
      const f = folder.group,
        drop = Math.max(0, t - 0.4);
      f.position.y -= Math.min(1.3, 2.2 * drop * drop);
      f.rotateX(-Math.min(1.1, drop * 1.4));
      const on = 0.4 + Math.sqrt(1.15 / 2.2);
      if (t >= on && t - dt < on) {
        const { x, y, z } = f.position;
        splash('fall', [x, y, z], { strength: 0.7 });
      }
      camera.rotation.x += (-0.75 - camera.rotation.x) * Math.min(1, dt * 1.8);
    } else {
      u.group.position.y -= 0.12 * smooth(t);
      const [x, y, z] = this.to;
      this.b.set(x, y + 1.4, z);
      this.endLook.lerp(this.b, Math.min(1, dt * 1.5));
      camera.rotation.order = 'YXZ';
      camera.lookAt(this.endLook);
    }
    if (t > SOAKED || skip) this.close(false);
  }

  private close(there: boolean) {
    const d = this.dash;
    const n = there ? rate(d, this.target) : 0;
    const p = there ? points(d, this.target) : 0;
    const why = missing(d, this.target, (s) => clockText(s, false));
    const best = there && noteBest(this.key, p);
    if (there) {
      playSound('well-done');
      reward({
        mission: 'raindash',
        points: 10,
        bombs: 1,
        text: 'Mission done: +1 bomb',
      });
    }
    const times = (k: number, one: string, more: string) =>
      `${k} ${k === 1 ? one : more}`;
    this.finish({
      summary: there
        ? `${stars(n)} ${d.pages} of ${PAGES} pages dry in ${clockText(d.time)}`
        : this.stage === 'late'
          ? 'The office has closed. Kal phir aana!'
          : 'The assignment is soup. Better luck with the next cloud!',
      score: { pages: d.pages, time: d.time, points: p, stars: n },
      details: [
        ...(why ? [why] : []),
        `${p} points${best ? ' · your best so far' : ''}`,
        `${times(d.turned, 'time', 'times')} the umbrella turned over, ${times(d.slips, 'fall', 'falls')}, ${times(d.drenched, 'splash from the van', 'splashes from the van')}.`,
      ],
    });
  }

  /** A new picture from above: where is it dry around here? */
  private lookAround() {
    this.roofs.step();
    const { map } = roof;
    if (!map || map === this.mapped) return;
    this.mapped = map;
    const query = walkMap.query;
    const spots: { at: Vec3 }[] = this.trees.map((at) => ({ at }));
    const half = map.side / 2 - 2;
    const [mx, mz] = map.at;
    for (let x = Math.ceil((mx - half) / GRID) * GRID; x < mx + half; x += GRID)
      for (
        let z = Math.ceil((mz - half) / GRID) * GRID;
        z < mz + half;
        z += GRID
      ) {
        if ((coverAt(map, x, z, 0) ?? 0) < 1) continue;
        if (spots.some((s) => Math.hypot(s.at[0] - x, s.at[2] - z) < APART))
          continue;
        const at = query && ground(query, [x, 0, z], 0.4);
        // Out in the open: rooms are dry anyway, and so is what lies under a floor.
        const high = at ? at[1] - outdoorBaseAt(at[0], at[2]) : 1;
        if (at && high < 0.5 && high > -0.3) spots.push({ at });
      }
    const f = this.ctx.player.feet();
    spots.sort(
      (a, b) =>
        Math.hypot(a.at[0] - f[0], a.at[2] - f[2]) -
        Math.hypot(b.at[0] - f[0], b.at[2] - f[2]),
    );
    this.dry.set(spots.slice(0, SHOWN));
  }

  // ---- the screen ----

  private goalLine() {
    if (this.stage === 'handed') return 'Hand it in';
    if (this.stage !== 'play') return 'Too late for this one';
    if (this.dash.over)
      return this.dash.sheltered
        ? 'Wait a moment: the umbrella recovers'
        : 'Press E three times, or get under a roof';
    return this.met
      ? `Take the assignment to ${this.route.end}`
      : `Fetch the last page from ${this.names.friend} at ${this.route.viaName}`;
  }
  override hud(): MiniGameHud {
    return { ...super.hud(), goal: this.goalLine(), keys: this.keys() };
  }
  private keys() {
    if (this.stage === 'play')
      return rainKeys(this.dash, this.storm, this.tight);
    return this.stageT > 1 ? ([['E', 'go on']] as const) : [];
  }
  protected score() {
    return clockText(Math.max(0, this.closes - this.dash.time), false);
  }
  protected status() {
    const { dash } = this;
    if (this.stage !== 'play') return '';
    if (dash.down > 0) return 'You slipped';
    if (dash.over && dash.sheltered) return 'Dry here: the umbrella folds back';
    if (dash.over)
      return `Umbrella over: E ${dash.toTurn} times, or get under a roof`;
    if (this.cover > 0.85) return 'Dry here: the file is drying';
    if (this.storm.burst > 0) return 'Cloudburst: find a roof!';
    return this.tight
      ? 'Umbrella tight, slow steps'
      : 'Until the office closes';
  }
  protected help() {
    return 'Shift: run · hold the mouse: umbrella tight · Space: jump over water';
  }
  private readonly closing = new LastSeconds(15);
  private kept?: { best?: string };
  protected extra() {
    const { wet, pages, time, strain, over, sheltered } = this.dash;
    const urgent =
      this.stage === 'play' && this.closing.update(this.closes - time);
    // From red to green while the roof brings it back.
    const bent = over ? 1 - folding(this.dash) : strain;
    const goal = this.met ? this.to : this.via;
    const name = this.met ? this.route.end : this.route.viaName;
    const said = this.caption && this.t < this.caption.until;
    return {
      wet: Math.min(0.75, wet / 130) + (over ? 0.15 : 0),
      ...(this.kept ??= bestLine(this.key, (v) => `${v} points`)),
      ...(urgent ? { urgent: 'score' as const } : {}),
      meters: [
        {
          label: 'Wet',
          value: wet / 100,
          tone:
            wet > 64
              ? ('bad' as const)
              : wet > 28
                ? ('warn' as const)
                : ('good' as const),
          note: `${Math.round(wet)} %`,
        },
        {
          label: 'Umbrella',
          value: bent,
          tone:
            bent > 0.7
              ? ('bad' as const)
              : bent > 0.35
                ? ('warn' as const)
                : ('good' as const),
          note: over
            ? sheltered
              ? 'folds back'
              : 'inside out'
            : strain > 0.35
              ? 'bending'
              : 'fine',
        },
      ],
      marks: Array.from({ length: PAGES }, (_, i) => ({
        label: `p.${i + 1}`,
        state: i < pages ? ('on' as const) : ('off' as const),
      })),
      ...(this.stage === 'play'
        ? {
            arrow: {
              angle: this.toward(goal),
              text: `${name.replace(/^the /, '')} ${Math.round(this.away(goal))} m`,
            },
          }
        : {}),
      ...(said
        ? {
            captions: [
              {
                key: this.caption!.key,
                text: this.caption!.text,
                ...(this.caption!.who ? { who: this.caption!.who } : {}),
              },
            ],
          }
        : {}),
      state: `${this.stage} wet ${wet.toFixed(1)} pages ${pages} cover ${this.cover.toFixed(2)} roof ${this.roofed.toFixed(2)} time ${time.toFixed(1)} strain ${strain.toFixed(2)}${over ? ' over' : ''}${this.met ? ' met' : ''}`,
    };
  }
}

const UP = new Vector3(0, 1, 0),
  SIDE = new Vector3(1, 0, 0);
