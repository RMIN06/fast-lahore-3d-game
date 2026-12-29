import type { PerspectiveCamera } from 'three';
import { z } from 'zod';
import groundJson from '../../../../data/details/ground.json';
import { fxLoop, fxPlay, fxWant } from '../../../fx/sound';
import type { FxLoop } from '../../../fx/sound';
import type { ActName } from '../../../realism/acts';
import type { PersonId } from '../../../realism/people';
import { playSound } from '../../../systems/audio-events';
import { pointInPolygon } from '../../../systems/campus-geometry';
import { readKept, writeKept } from '../../../systems/keep';
import { WEATHERS } from '../../../systems/weather';
import { walkMap } from '../../../state/npc-store';
import { usePlayerStore } from '../../../state/player-store';
import { pretend, showPower } from '../../../state/pretend';
import { loadedCampus } from '../../../world/campus';
import { drawnGroundAt } from '../../../world/footing';
import { groundTypeAt, PLANTED } from '../../../world/ground-map';
import type { GroundMap } from '../../../world/ground-map';
import { outdoorBaseAt } from '../../../world/interiors';
import type { MiniGameContext, MiniGameHud, Vec3, WorldHud } from '../../types';
import { bestOf, clockText, noteBest, stars, bestLine } from '../best';
import { placeAt, worldGames } from '../data';
import { LastSeconds, WorldGame } from '../flow';
import { Somebody } from '../people';
import { insideBuilding } from '../rain/van';
import { ground, pointAlong, walk, wayLength } from '../routes';
import { SideArc } from './arc';
import { bestView, Evening, eveningMinute, SUN_DOWN } from './evening';
import { fogKeys } from './keys';
import {
  ANSWER_S,
  arcFor,
  castOf,
  FRIEND,
  pauseOf,
  placeAll,
  Pointers,
  roundPoints,
  ROUNDS,
  SHOUT_EVERY_S,
  SIGN_POINTS,
  starsOf,
  NEAR,
  WRONG_S,
} from './rules';
import type { Voice } from './rules';
import { SIGN_WORDS, signPlaces, Signs } from './signs';

export const start = (ctx: MiniGameContext) => new FogFriend(ctx);

const KEY = 'fogfriend';
const GROUND = groundJson as GroundMap;
/** Film of the beginning, and the one when Zain is found (s). */
const OPENING_S = 4,
  FOUND_S = 2.6;
/** The lamps on the way go on one part after the other: how far away, and when (s). */
const LIGHTS = [
  [4, 0.35],
  [19, 0.95],
  [34, 1.5],
  [52, 2.05],
] as const;
/** So far one sees while he is found (m). */
const OPENED = 40;
/** Closer or further is told this often in the first round (s), if it changed so much (m). */
const WARM_S = 6,
  WARM_M = 1.5;
const captionsKept = z.boolean();
/** Everybody wears a winter colour: nobody can be told by it from afar. */
const CAST: readonly (readonly [PersonId, string])[] = [
  ['student_m2', '#4a4f57'],
  ['cafe', '#6d5c46'],
  ['student_m3', '#3d4a5a'],
  ['student_f4', '#5a4650'],
  ['student_m4', '#46505c'],
];

/** What strangers do while they wait. */
const DOING: Partial<Record<Voice['call'], ActName>> = {
  'call-seller': 'cafe.warm',
};
/** This far from every wall (m). */
const WALL = 1.5;
const AROUND = Array.from({ length: 8 }, (_, i) => [
  Math.cos((i / 4) * Math.PI) * WALL,
  Math.sin((i / 4) * Math.PI) * WALL,
]);
/** In a building or close to its wall. */
export const byWall = (x: number, z: number): boolean => {
  const { campus } = loadedCampus;
  return (
    insideBuilding(campus, x, z) ||
    AROUND.some(([a, b]) => insideBuilding(campus, x + a!, z + b!))
  );
};

/** Places where people may stand, all outdoors: a net of points on the paths, no place of prayer. */
export function fogSpots(from: Vec3): Vec3[] {
  const { campus } = loadedCampus;
  const query = walkMap.query!;
  const closed = campus.areas.filter(
    (a) => a.polygon && /masjid|prayer|water/.test(a.kind),
  );
  const boundary = campus.boundary.polygon ?? [];
  const out: Vec3[] = [];
  for (const ref of worldGames.fog.around) {
    const middle = placeAt(campus, ref);
    for (let x = -24; x <= 24; x += 8)
      for (let dz = -24; dz <= 24; dz += 8) {
        const at = ground(query, [middle[0] + x, 0, middle[2] + dz], 2);
        if (!at) continue;
        const high = at[1] - outdoorBaseAt(at[0], at[2]);
        if (high > 0.6 || high < -0.3) continue;
        const p: [number, number] = [at[0], at[2]];
        if (!pointInPolygon(p, boundary)) continue;
        if (closed.some((a) => pointInPolygon(p, a.polygon!))) continue;
        if (byWall(at[0], at[2])) continue;
        if (groundTypeAt(GROUND, at[0], at[2]) === PLANTED) continue;
        if (out.some((o) => Math.hypot(o[0] - at[0], o[2] - at[2]) < 5))
          continue;
        const way = walk(query, from, at);
        // Not behind a wall with the way round being endless.
        if (!way || wayLength(way) > 220) continue;
        out.push(at);
      }
  }
  return out;
}

interface Caller {
  who: Somebody;
  voice: Voice;
  next: number;
  /** Asked already: keeps quiet. */
  known: boolean;
  /** The next sign is a clap, not a call. */
  clap: boolean;
  /** Looks another way after this many seconds. */
  look: number;
}

type Film = { kind: 'opening' | 'found'; t: number; from: number; way: number };

export class FogFriend extends WorldGame {
  override freeMovement = true;
  override ownsCamera = false;
  private readonly from: Vec3;
  private readonly spots: Vec3[];
  /** Those with a lamp close by: whoever stands there is a dark shape before its light. */
  private readonly lit: Vec3[];
  protected readonly evening: Evening;
  private readonly arc = new SideArc();
  protected readonly signs: Signs;
  private readonly pointers: Pointers;
  protected callers: Caller[] = [];
  protected round = -1;
  /** Where Zain began the last round: from there friends all measure the next. */
  protected zain: Vec3 | undefined;
  protected used = 0;
  protected found = 0;
  protected total = 0;
  protected things = 0;
  protected shout = 0;
  private strolled = false;
  protected pause = 0;
  private lesson = 0;
  /** What the player chose with key 1; before that the first round has captions. */
  private chosen = readKept('fog-captions', captionsKept.optional(), undefined);
  private lines: NonNullable<WorldHud['captions']> = [];
  private lineKey = 0;
  private lineEnds: number[] = [];
  protected wrong = 0;
  protected film: Film | undefined;
  private readonly view0: number;
  private lights = 0;
  /** The next call shows exactly where. */
  protected exact = false;
  /** The light leads round a hedge now; and when it looks for the way again (s). */
  private guide = false;
  private guideT = 0;
  private warmT = 0;
  private warmD = 0;
  private modeBefore: 'first' | 'third' | undefined;
  private drip = 2;
  private readonly hum: FxLoop;

  constructor(ctx: MiniGameContext) {
    super(ctx);
    fxWant('night', 'rain', 'laugh');
    this.pretend({
      weather: { ...WEATHERS.fog, sight: ROUNDS[0]!.sight },
      minutes: eveningMinute(SUN_DOWN[0]),
      hold: true,
      empty: true,
    });
    this.comeBack();
    this.pointers = new Pointers(ctx.random);
    const query = walkMap.query!;
    this.from = ground(
      query,
      placeAt(loadedCampus.campus, worldGames.fog.start),
    )!;
    this.spots = fogSpots(this.from);
    this.evening = new Evening(this.root, ROUNDS[0]!.sight);
    this.undo.push(() => this.evening.dispose());
    const { lamps } = this.evening;
    this.lit = this.spots.filter((s) =>
      lamps.some(([x, , z]) => Math.hypot(x - s[0], z - s[2]) < 7),
    );
    this.signs = new Signs(this.root);
    this.undo.push(() => this.signs.dispose());
    this.view0 = bestView(lamps, this.from);
    this.place(this.from, this.along(10));
    // A generator somewhere behind the blocks.
    this.hum = fxLoop('fx-night-generator', {
      gain: 0.16,
      cutoff: 420,
      at: [this.from[0] + 70, 1, this.from[2] - 50],
      ref: 30,
    });
    this.undo.push(() => {
      this.clear();
      this.hum.stop(0.4);
      this.arc.dispose();
      this.endThird();
    });
  }
  /** A place so many metres ahead in the first picture. */
  private along(d: number): Vec3 {
    const [x, y, z] = this.from;
    return [x - Math.sin(this.view0) * d, y, z - Math.cos(this.view0) * d];
  }
  private get captions() {
    return this.chosen ?? this.round <= 0;
  }

  private clear() {
    for (const c of this.callers) c.who.dispose();
    this.callers = [];
  }

  /** While the card is read: the evening, and the friend's call now and then, so that one knows it. */
  whileCard(dt: number) {
    this.light(dt);
    if (this.phase !== 'brief') return;
    this.lesson -= dt;
    if (this.lesson > 0) return;
    this.lesson = 6.5;
    playSound('call-friend', { strength: 0.75 });
    playSound('clap-friend', { strength: 0.75, delay: 2.2 });
  }
  protected override begin() {
    this.newRound();
    this.startFilm('opening');
    this.dark(LIGHTS.length);
    this.evening.seeNow(60);
    this.evening.see(ROUNDS[0]!.sight, 3.6);
    this.evening.torch = false;
    fxPlay('fx-laugh-one', {
      at: this.callers[0]!.who.at,
      gain: 0.5,
      delay: 2.4,
    });
  }
  private toggle() {
    if (!this.ctx.input.consume('choice1')) return;
    this.chosen = !this.captions;
    writeKept('fog-captions', this.chosen);
    playSound('ui-toggle');
    this.say(this.chosen ? 'Captions on' : 'Captions off');
  }

  // --------------------------------------------------------------- the light

  private light(dt: number) {
    const { player, camera } = this.ctx,
      friend = this.callers[0];
    this.evening.update(dt);
    let close = 7;
    for (const c of this.callers) close = Math.min(close, this.away(c.who.at));
    this.evening.soft = Math.max(0.3, close / 7);
    this.evening.hold(player.feet(), camera, player.yaw());
    if (friend) {
      const [x, y, z] = friend.who.at,
        yaw = friend.who.rig.group.rotation.y;
      // He holds it before his chest and swings it a little.
      const swing = Math.sin(this.t * 1.7) * 0.12;
      this.evening.friend(
        x - Math.sin(yaw) * 0.34 + Math.cos(yaw) * (0.2 + swing),
        y + (this.film?.kind === 'found' ? 1.5 : 1.2),
        z - Math.cos(yaw) * 0.34 - Math.sin(yaw) * (0.2 + swing),
      );
    }
  }
  /** The last `n` parts of the lamps on the way are still out. */
  private dark(n: number) {
    this.lights = LIGHTS.length - n;
    pretend.power = n
      ? LIGHTS.map(([d], i) => {
          const [x, , z] = this.along(d);
          return { x, z, on: i < this.lights ? 1 : 0 };
        })
      : [];
    showPower();
  }

  // ---------------------------------------------------------------- the film

  private startFilm(kind: Film['kind']) {
    const f = this.ctx.player.feet(),
      z = this.callers[0]!.who.at;
    // It begins where one looks from, and goes round the side that is free.
    const from = Math.atan2(f[0] - z[0], f[2] - z[2]);
    let way = 0;
    if (kind === 'found')
      for (const side of [1, -1]) {
        const free = [0.4, 0.8, 1.2, 1.6].every((a) => {
          const [x, , y] = this.round2(from, side * a);
          return !byWall(x, y);
        });
        if (free) {
          way = side;
          break;
        }
      }
    this.film = { kind, t: 0, from, way };
    this.ownsCamera = true;
    this.freeMovement = false;
    if (kind === 'found' && usePlayerStore.getState().mode === 'first') {
      // The lens sees both of them.
      this.modeBefore = 'first';
      usePlayerStore.getState().setMode('third');
    }
  }
  private endThird() {
    if (this.modeBefore && usePlayerStore.getState().mode === 'third')
      usePlayerStore.getState().setMode(this.modeBefore);
    this.modeBefore = undefined;
  }
  private endFilm() {
    this.film = undefined;
    this.ownsCamera = false;
    this.freeMovement = true;
    this.endThird();
    this.evening.torch = true;
  }
  /** A place on the circle round the player and Zain. */
  private round2(from: number, turn: number): Vec3 {
    const f = this.ctx.player.feet(),
      z = this.callers[0]!.who.at,
      a = from + 0.35 + turn;
    const x = (f[0] + z[0]) / 2,
      y = (f[2] + z[2]) / 2;
    return [x + Math.sin(a) * 2.9, f[1] + 1.62, y + Math.cos(a) * 2.9];
  }
  private shoot(dt: number) {
    const film = this.film;
    if (!film) return;
    film.t += dt;
    const camera = this.ctx.camera as PerspectiveCamera;
    if (film.kind === 'opening') {
      for (let i = this.lights; i < LIGHTS.length; i += 1)
        if (film.t >= LIGHTS[i]![1]) {
          const at = this.along(LIGHTS[i]![0]);
          this.dark(LIGHTS.length - i - 1);
          fxPlay('fx-night-block', { at: [at[0], 3, at[2]], gain: 0.55 });
        }
      if (this.ctx.input.consume('interact') || film.t >= OPENING_S) {
        this.dark(0);
        this.endFilm();
        this.evening.seeNow(ROUNDS[0]!.sight);
        return;
      }
      // Down from above the lawn, over the way with its lamps, to the eyes.
      const k = film.t / OPENING_S,
        s = k * k * (3 - 2 * k);
      const [x, y, z] = this.along(-7 * (1 - s)),
        to = this.along(26);
      camera.position.set(x, y + 1.65 + 3.4 * (1 - s), z);
      camera.lookAt(to[0], to[1] + 1.65 + 1.2 * (1 - s), to[2]);
      return;
    }
    const k = Math.min(1, film.t / FOUND_S),
      s = k * k * (3 - 2 * k);
    const [x, y, z] = this.round2(film.from, film.way * s * 1.75);
    const f = this.ctx.player.feet(),
      his = this.callers[0]!.who.at;
    camera.position.set(x, y, z);
    camera.lookAt((f[0] + his[0]) / 2, f[1] + 1.32, (f[2] + his[2]) / 2);
    if (film.t >= FOUND_S) this.endFilm();
  }

  protected newRound() {
    this.clear();
    this.round += 1;
    this.used = 0;
    this.strolled = false;
    const plan = ROUNDS[this.round]!;
    const { luck, player } = this.ctx;
    const random = luck?.(`round ${this.round}`) ?? this.ctx.random;
    const feet = luck ? (this.zain ?? this.from) : player.feet();
    let places: Vec3[] | undefined;
    // A beginner can walk straight to the voice.
    const query = walkMap.query!;
    const straight = this.spots.filter((at) => {
      if (!plan.direct) return true;
      const d = Math.hypot(at[0] - feet[0], at[2] - feet[2]);
      if (d < plan.near || d > plan.far) return false;
      const way = walk(query, feet, at);
      return Boolean(way && wayLength(way) <= plan.direct * d);
    });
    const best = straight.filter((s) => this.lit.includes(s));
    // Best under the lamps, else anywhere outdoors.
    for (let i = 0; i < 40 && !places; i += 1)
      places =
        i < 20
          ? placeAll(plan, feet, this.lit, random, best)
          : placeAll(plan, feet, this.spots, random, straight);
    // Somebody may have run to the far end of the campus: then from the start again.
    places ??= placeAll(plan, this.from, this.spots, random) ?? [this.from];
    this.zain = places[0];
    // Thicker from round to round; the weather goes there by itself.
    pretend.weather = { ...WEATHERS.fog, sight: plan.sight };
    pretend.minutes = eveningMinute(SUN_DOWN[this.round]!);
    this.evening.setRound(this.round, plan.sight);
    this.exact = false;
    this.guide = false;
    this.warmT = 0;
    const cast = [FRIEND, ...castOf(plan)];
    this.callers = places.map((at, i) => {
      const [person, color] = CAST[i]!;
      const who = new Somebody(this.root, person, color, at, random() * 6.28);
      who.doing = DOING[cast[i]!.call];
      return {
        who,
        voice: cast[i]!,
        next: i === 0 ? 1.5 : 3 + 3 * i * random() + i,
        known: false,
        clap: false,
        look: 2 + random() * 4,
      };
    });
    this.warmD = this.away(places[0]!);
    this.lay(feet, places[0]!);
    const top = this.round ? undefined : bestOf(KEY);
    this.say(
      `Round ${this.round + 1} of ${ROUNDS.length}: where is Zain?${top ? ` Your best: ${top} points` : ''}`,
      'plain',
      2.4,
    );
  }

  /** His things lie on the way to him. */
  private lay(feet: Vec3, zain: Vec3) {
    const way = walk(walkMap.query!, feet, zain);
    const free = (p: Vec3) => {
      const at = ground(walkMap.query!, p, 0.3);
      return (
        Boolean(at) &&
        groundTypeAt(GROUND, p[0], p[2]) !== PLANTED &&
        !byWall(p[0], p[2])
      );
    };
    this.signs.put(
      way ? signPlaces(way, free) : [],
      zain,
      drawnGroundAt,
      (i, x, y, z, on) => this.evening.glint(i, x, y, z, on),
    );
  }

  /** Behind a long hedge a beginner is shown the way round it: the next stretch of the path. */
  private wayRound(friend: Caller): Vec3 | undefined {
    if (!ROUNDS[this.round]!.warm) return undefined;
    const { at } = friend.who,
      d = this.away(at),
      way = walk(walkMap.query!, this.ctx.player.feet(), at);
    if (!way || (!this.guide && wayLength(way) < 1.5 * d + 4)) return undefined;
    // As far along it as one can walk in one line.
    const feet = this.ctx.player.feet();
    let to = pointAlong(way, 3).at;
    for (let far = 5; far <= 25; far += 2) {
      const p = pointAlong(way, far).at;
      if (Math.hypot(p[0] - feet[0], p[2] - feet[2]) < far * 0.96) break;
      to = p;
    }
    return to;
  }

  /** The light stays at the edge and shows the way, until he is found: else one walks into the same hedge again. */
  private lead(dt: number, friend: Caller) {
    if (!this.guide) return;
    this.guideT -= dt;
    if (this.guideT > 0) return;
    this.guideT = 0.3;
    const to = friend.known ? undefined : this.wayRound(friend);
    this.guide = Boolean(to);
    if (to) this.arc.show(this.toward(to), '255, 226, 150', 0.8);
  }

  private speak(c: Caller, why: 'time' | 'answer') {
    const { voice } = c;
    const clap = Boolean(voice.clap) && (why === 'time' ? c.clap : false);
    c.clap = !c.clap;
    const [x, y, z] = c.who.at;
    playSound(clap ? voice.clap! : voice.call, {
      at: [x, y + 1.6, z],
      strength: why === 'answer' ? 1 : 0.85,
    });
    c.next = pauseOf(voice === FRIEND, this.ctx.random);
    if (voice === FRIEND) {
      c.who.act('social.waveFar');
      this.guide ||= Boolean(this.wayRound(c));
      const side = arcFor(
        ROUNDS[this.round]!,
        this.toward(c.who.at),
        this.exact,
        this.ctx.random,
      );
      if (this.guide)
        this.say('No way through here: follow the light', 'plain', 2);
      else if (side !== undefined)
        this.arc.show(side, this.exact ? '255, 226, 150' : undefined);
      this.exact = false;
    }
    if (this.captions)
      this.caption(
        clap ? voice.clapWords! : voice.words,
        this.toward(c.who.at),
        voice === FRIEND && why === 'answer' ? 'Zain' : undefined,
      );
  }
  private caption(text: string, angle?: number, who?: string) {
    this.lines = [
      ...this.lines,
      {
        key: (this.lineKey += 1),
        text,
        ...(angle === undefined ? {} : { angle }),
        ...(who ? { who } : {}),
      },
    ].slice(-3);
    this.lineEnds = [...this.lineEnds, this.t + 4].slice(-3);
  }

  protected play(dt: number) {
    this.toggle();
    while (this.lineEnds.length && this.lineEnds[0]! < this.t) {
      this.lineEnds.shift();
      this.lines = this.lines.slice(1);
    }
    for (const c of this.callers) {
      c.who.update(dt);
      c.look -= dt;
      if (c.look > 0 || c.known || c.who.walking) continue;
      // Everybody looks for somebody.
      c.look = 3 + this.ctx.random() * 4;
      const a = this.ctx.random() * 6.28,
        { at } = c.who;
      c.who.face([at[0] + Math.sin(a), at[1], at[2] + Math.cos(a)]);
    }
    this.signs.update(dt);
    this.arc.update(dt);
    this.shoot(dt);
    this.light(dt);
    this.drops(dt);
    if (this.film?.kind === 'opening') {
      this.ctx.input.consume('primary');
      return;
    }
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause > 0) return;
      if (this.round + 1 >= ROUNDS.length) this.end();
      else this.newRound();
      return;
    }
    const plan = ROUNDS[this.round]!;
    this.used += dt;
    this.shout -= dt;
    const friend = this.callers[0]!;
    for (const c of this.callers) {
      if (c.known) continue;
      c.next -= dt;
      if (c.next <= 0) this.speak(c, 'time');
    }
    if (plan.strolls && !this.strolled && this.used > plan.strolls) {
      this.strolled = true;
      this.stroll(friend);
    }
    const { input } = this.ctx;
    if (input.consume('primary') && this.shout <= 0) {
      this.shout = SHOUT_EVERY_S;
      playSound('call-you', { strength: 0.7 });
      this.say('Zaaain!', 'plain', 0.9);
      friend.next = Math.min(friend.next, ANSWER_S);
      friend.clap = false;
      // The others think they are meant, a little later.
      for (const c of this.callers.slice(1))
        if (!c.known && this.ctx.random() < 0.45)
          c.next = Math.min(c.next, ANSWER_S + 1.6 + this.ctx.random() * 1.5);
    }
    this.look();
    this.lead(dt, friend);
    if (plan.warm) this.warm(dt, friend);
    if (input.consume('interact')) this.ask();
    if (this.pause <= 0 && this.used >= plan.limit) {
      this.say('Time is over: Zain comes to you. Next round!', 'bad', 3);
      playSound('too-bad');
      this.pause = 4;
      this.come(friend);
    }
  }
  /** Out of the fog and up to the player. */
  private come(friend: Caller) {
    friend.known = true;
    const feet = this.ctx.player.feet(),
      way = walk(walkMap.query!, friend.who.at, feet);
    if (!way) return;
    const long = wayLength(way),
      first = Math.max(0, long - 15),
      last = long - 1.4;
    if (last <= first) return;
    const part: Vec3[] = [];
    for (let d = first; d < last; d += 0.7) part.push(pointAlong(way, d).at);
    part.push(pointAlong(way, last).at);
    friend.who.put(part[0]!);
    friend.who.goto(part, 3.9);
  }
  /** One of his things is close: it is picked up with the eyes. */
  protected look() {
    const i = this.signs.beside(this.ctx.player.feet());
    if (i < 0) return;
    const s = this.signs.list[i]!;
    s.found = true;
    this.things += 1;
    this.total += SIGN_POINTS;
    this.exact = true;
    this.evening.glint(i, 0, 0, 0, false);
    playSound('checkpoint', { strength: 0.6 });
    this.say(`${SIGN_WORDS[s.kind]} +${SIGN_POINTS}`, 'good', 2.4);
    // He is heard soon, and this time the light shows exactly where.
    const friend = this.callers[0]!;
    friend.next = Math.min(friend.next, 1.6);
  }
  private warm(dt: number, friend: Caller) {
    this.warmT += dt;
    if (this.warmT < WARM_S) return;
    this.warmT = 0;
    const d = this.away(friend.who.at),
      nearer = this.warmD - d;
    this.warmD = d;
    if (Math.abs(nearer) < WARM_M || this.exact) return;
    this.say(
      nearer > 0 ? 'Closer!' : 'Further away',
      nearer > 0 ? 'good' : 'plain',
      1.3,
    );
  }
  /** The fog drips from the trees. */
  private drops(dt: number) {
    this.drip -= dt;
    if (this.drip > 0) return;
    const { random, player } = this.ctx;
    this.drip = 1.5 + random() * 4;
    const [x, y, z] = player.feet(),
      a = random() * 6.28,
      d = 3 + random() * 8;
    fxPlay('fx-rain-plop', {
      at: [x + Math.sin(a) * d, y + 0.2, z + Math.cos(a) * d],
      gain: 0.22,
    });
  }
  /** The friend walks to a place nearby. */
  private stroll(friend: Caller) {
    const { at } = friend.who;
    const near = this.spots.filter((s) => {
      const d = Math.hypot(s[0] - at[0], s[2] - at[2]);
      return d > 9 && d < 26;
    });
    const { luck } = this.ctx;
    const random = luck?.(`stroll ${this.round}`) ?? this.ctx.random;
    const to = near[Math.floor(random() * near.length)];
    const way = to && walk(walkMap.query!, at, to);
    if (way && wayLength(way) < 45) friend.who.goto(way, 1.35);
  }

  protected nearest(): Caller | undefined {
    let best: Caller | undefined,
      least = NEAR;
    for (const c of this.callers) {
      const d = this.away(c.who.at);
      if (d < least && !c.known) {
        least = d;
        best = c;
      }
    }
    return best;
  }
  /** Close by, the player says the name; nobody is touched. */
  protected ask() {
    const c = this.nearest();
    if (!c) return;
    c.who.goto(undefined);
    c.who.face(this.ctx.player.feet());
    c.known = true;
    if (c.voice === FRIEND) {
      const p = roundPoints(this.used, ROUNDS[this.round]!.limit);
      this.total += p;
      this.found += 1;
      playSound('well-done');
      this.say(`Zain: "Finally! I called ten times, yaar!" +${p}`, 'good', 2.8);
      this.pause = 3;
      c.who.act('social.waveNear');
      const { player } = this.ctx,
        f = player.feet(),
        { at } = c.who;
      player.setYaw(Math.atan2(-(at[0] - f[0]), -(at[2] - f[2])));
      this.startFilm('found');
      this.evening.see(OPENED, 0.9);
      return;
    }
    this.wrong += 1;
    this.used += WRONG_S;
    playSound('ui-error');
    this.point(c);
  }
  /** A stranger knows where somebody called, or thinks so. */
  private point(c: Caller) {
    const right = this.pointers.right(c.voice),
      { at } = c.who,
      his = this.callers[0]!.who.at;
    const way =
      Math.atan2(his[0] - at[0], his[2] - at[2]) +
      (right ? 0 : (this.ctx.random() < 0.5 ? 1 : -1) * 1.9);
    const there: Vec3 = [
      at[0] + Math.sin(way) * 20,
      at[1],
      at[2] + Math.cos(way) * 20,
    ];
    c.who.face(there);
    c.who.act('social.point');
    this.arc.show(this.toward(there), '150, 200, 255', 2.2);
    this.say(
      `"${c.voice.oops} Somebody called over there!" +${WRONG_S} s`,
      'bad',
      3.6,
    );
  }

  private end() {
    const n = starsOf(this.total, this.found);
    const best = noteBest(KEY, this.total);
    this.finish({
      summary: `${stars(n)} Found Zain ${this.found} of ${ROUNDS.length} times`,
      score: { points: this.total, found: this.found, stars: n },
      details: [
        `${this.total} points, ${this.things} of his things seen${best && this.total ? ' · your best so far' : ''}`,
        `${this.wrong} wrong ${this.wrong === 1 ? 'person' : 'people'} asked in ${clockText(this.t, false)}`,
      ],
    });
  }

  protected score() {
    return `${this.total} points`;
  }
  protected status() {
    const plan = ROUNDS[Math.max(0, this.round)]!;
    return `Round ${Math.max(1, this.round + 1)} of ${ROUNDS.length} · ${clockText(Math.max(0, plan.limit - this.used), false)} left`;
  }
  protected help() {
    if (this.film?.kind === 'opening') return 'E: skip';
    return this.phase === 'play' && this.nearest()
      ? 'E: ask "Zain?"'
      : `Click: shout for Zain · E: ask somebody near you · 1: captions ${this.captions ? 'off' : 'on'} · Esc: leave`;
  }
  /** The one thing to do now. */
  private goal(): string | undefined {
    if (this.film || this.pause > 0 || this.phase !== 'play') return undefined;
    if (this.nearest()) return 'E: ask "Zain?"';
    const friend = this.callers[0];
    return friend && this.away(friend.who.at) < ROUNDS[this.round]!.sight * 0.6
      ? 'He is near. Look for his torch'
      : 'Listen: where is Zain?';
  }
  override hud(): MiniGameHud {
    return {
      ...super.hud(),
      goal: this.goal(),
      keys: fogKeys({
        near: Boolean(this.nearest()),
        ready: this.shout <= 0,
        pause: this.pause > 0,
        captions: this.captions,
        film: this.film?.kind === 'opening',
      }),
    };
  }
  private readonly closing = new LastSeconds(15);
  private readonly kept = bestLine(KEY, (v) => `${v} points`);
  protected extra() {
    const friend = this.callers[0];
    const plan = ROUNDS[this.round];
    const urgent =
      this.phase === 'play' &&
      plan !== undefined &&
      this.pause <= 0 &&
      this.closing.update(plan.limit - this.used);
    return {
      ...(urgent ? { urgent: 'status' as const } : {}),
      ...this.kept,
      captions: this.lines,
      marks: ROUNDS.map((_, i) => ({
        label: `Round ${i + 1}`,
        state:
          i < this.round
            ? ('on' as const)
            : i === this.round
              ? ('now' as const)
              : ('next' as const),
      })),
      meters: [
        {
          label: 'Shout',
          value: 1 - Math.max(0, this.shout) / SHOUT_EVERY_S,
          tone: this.shout > 0 ? ('plain' as const) : ('good' as const),
          note: this.shout > 0 ? 'breathe' : 'ready',
        },
      ],
      state: `${this.phase} round ${this.round + 1} found ${this.found} friend ${friend ? friend.who.at.map((v) => v.toFixed(2)).join(',') : '-'} others ${this.callers.length - 1} things ${this.things} film ${this.film?.kind ?? '-'}`,
    };
  }
}
