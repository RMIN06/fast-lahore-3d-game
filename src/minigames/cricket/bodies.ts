import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Athlete, Motion } from '../sports/athlete';
import { CRICKET } from '../sports/courts';
import { catchFor } from '../sports/keeping';
import {
  BAT_DRIVE,
  BAT_LOFT,
  BAT_READY,
  BOWL,
  CATCH,
  CHEER,
  CROUCH,
  DISMAY,
  FIELD_READY,
  PICK_UP,
  THROW,
} from '../sports/motion';
import {
  APPEAL,
  BAT_BLOCK,
  BAT_CUT,
  BAT_GLANCE,
  BAT_PULL,
  BAT_SWEEP,
  DUCK,
  FREE_HANDS,
  KNEE_STOP,
  LEAVE,
  LOOK_BACK,
  RUN_WITH_BAT,
} from '../sports/motion-cricket';
import {
  BACKING_UP,
  CALL_RUN,
  CALL_WAIT,
  CATCH_HIGH,
  CATCH_LOW,
  CATCH_OVER,
  FLY_FORWARD,
  FLY_LEFT,
  FLY_RIGHT,
  FOLLOW_THROUGH,
  SET_OFF,
  STOP_LEFT,
  STOP_RIGHT,
  TAKE_AND_BREAK,
} from '../sports/motion-cricket-field';
import {
  BAT_FLICK,
  BAT_HOOK,
  BAT_PUNCH,
  BAT_SLIDE,
  BAT_SLOG_SWEEP,
  BAT_STEP_OUT,
  BAT_UPPER_CUT,
  clean,
  CREASE_TURN,
  FULL_DIVE,
  GLOVE_DIVE_LEFT,
  GLOVE_DIVE_RIGHT,
  jarred,
  join,
  KEEPER_TAKE,
  ONE_HAND_LEFT,
  ONE_HAND_RIGHT,
  REVIEW_SIGN,
  SIGNAL_TV,
  SLIDE_STOP_LEFT,
  SLIDE_STOP_RIGHT,
  THROW_ON_RUN,
  THROW_SIDE,
  WIND_UP,
} from '../sports/motion-cricket-more';
import { clamp } from '../sports/stage';
import type { Length, ShotName, Stroke } from './batting';
import { batPlane, kindOf, RUNUP } from './bowling';
import type { Cricket } from './game';
import { JOINED } from './joined';
import { now } from './match';
import {
  catchMove,
  dropMove,
  guardFor,
  landsAt,
  lies,
  soft,
  stopMove,
} from './moves';
import type { Meets } from './moves';
import type { Play, Runner } from './play';

// The people of a match: who is on the ground, and how they run, bowl, catch
// and bat. They only follow: `Play` says when and where (play.ts).

export const CLAY = 0xb8a079;
export const GRASS = 0x6f7a3c;
const SPEED = 5.4;

export const MOTIONS: Record<ShotName, Motion> = {
  'straight drive': BAT_DRIVE,
  'cover drive': BAT_DRIVE,
  'on drive': BAT_DRIVE,
  'big hit': BAT_LOFT,
  cut: BAT_CUT,
  'late cut': BAT_CUT,
  pull: BAT_PULL,
  sweep: BAT_SWEEP,
  glance: BAT_GLANCE,
  block: BAT_BLOCK,
  'back-foot punch': BAT_PUNCH,
  flick: BAT_FLICK,
  'slog sweep': BAT_SLOG_SWEEP,
  hook: BAT_HOOK,
  'upper cut': BAT_UPPER_CUT,
  'lofted drive': BAT_STEP_OUT,
};

/** The foot the bat is wound up on: back only when the ball is short. */
export const footFor = (length: Length): keyof typeof WIND_UP =>
  length === 'short' ? 'back' : 'front';
/** What the body does for a stroke: a drive at a short ball is a punch. */
export const strokeFor = (shot: ShotName, length: Length): Motion =>
  length === 'short' && MOTIONS[shot] === BAT_DRIVE ? BAT_PUNCH : MOTIONS[shot];
const kept = {
  clean: new Map<Motion, Motion>(),
  jarred: new Map<Motion, Motion>(),
};
/** A clean hit swings right through; a bad one stops with the bat askew. */
export function shaped(motion: Motion, s: Pick<Stroke, 'grade' | 'shot'>) {
  if (s.shot === 'block' || (s.grade !== 'perfect' && s.grade !== 'edge'))
    return motion;
  const how = s.grade === 'perfect' ? 'clean' : 'jarred';
  let m = kept[how].get(motion);
  if (!m) kept[how].set(motion, (m = { clean, jarred }[how](motion)));
  return m;
}

/** How far ahead of a runner his bat comes down (m). */
const AHEAD = new Map<Motion, number>([
  [CREASE_TURN, 1.49],
  [BAT_SLIDE, 1.46],
  [FULL_DIVE, 2.02],
]);
/** So far behind the line it comes down (m). */
const OVER = 0.25;
/** On the ground after the ball: a throw may come straight out of it. */
const DOWN: readonly Motion[] = [
  KNEE_STOP,
  SLIDE_STOP_LEFT,
  SLIDE_STOP_RIGHT,
  GLOVE_DIVE_LEFT,
  GLOVE_DIVE_RIGHT,
  ONE_HAND_LEFT,
  ONE_HAND_RIGHT,
  FLY_LEFT,
  FLY_RIGHT,
  FLY_FORWARD,
  STOP_LEFT,
  STOP_RIGHT,
];
/** Once begun for a ball they are not exchanged for each other. */
const CATCHES: ReadonlySet<Motion> = new Set([
  CATCH,
  CATCH_HIGH,
  CATCH_LOW,
  CATCH_OVER,
]);
/** Further to the side than this the keeper has to dive; for one hand (m). */
const DIVES = 0.75,
  STRETCH = 1.15;
/** The keeper's motion for a ball `side` metres to the right, `h` high. */
export function gloveFor(side: number, h: number): Motion {
  const far = Math.abs(side);
  if (far > STRETCH) return side > 0 ? ONE_HAND_RIGHT : ONE_HAND_LEFT;
  if (far > DIVES) return side > 0 ? GLOVE_DIVE_RIGHT : GLOVE_DIVE_LEFT;
  return h > 0.3 && h < 1.25 ? KEEPER_TAKE : catchFor(h);
}

/** Metres the bowler still has to run, `t` seconds after he set off. */
const RUN = (() => {
  const list: number[] = [];
  const gather = RUNUP - BOWL.contact;
  const speed = (t: number) =>
    t < gather
      ? SPEED * Math.min(1, (t / 0.75) ** 0.8)
      : SPEED + (2.3 - SPEED) * Math.min(1, (t - gather) / 0.42);
  let d = 0;
  for (let t = RUNUP; t > -0.01; t -= 0.01) {
    list.push(d);
    d += speed(Math.max(0, t - 0.005)) * 0.01;
  }
  return list;
})();
/** Metres before the crease, `before` seconds before the ball should leave. */
export function runLeft(before: number) {
  const i = clamp(before / 0.01, 0, RUN.length - 1);
  const k = Math.min(RUN.length - 2, Math.floor(i));
  return RUN[k]! + (RUN[k + 1]! - RUN[k]!) * (i - k);
}

const p = new Vector3();
/** Nobody is faster than this on the way to his place (m/s). */
const HURRY = 11;
/** So near to his place he stands there (m). */
const STANDS = 0.75;

export class Bodies {
  readonly you: Athlete;
  /** You, two of yours; two of theirs. */
  readonly ours: Athlete[] = [];
  readonly theirs: Athlete[] = [];
  seats = new Map<number, Athlete>();
  readonly fielders: Athlete[] = [];
  readonly keeper: Athlete;
  readonly theirBowler: Athlete;
  readonly umpire: Athlete;
  /** In the order of `play.men`, and of `play.runners`. */
  men: Athlete[] = [];
  pair: Athlete[] = [];
  readonly gear: Object3D[] = [];
  /** What every batter wears and holds. */
  readonly kit = new Map<Athlete, Object3D[]>();
  geared = true;
  /** Beaten: he shakes his head when the bat is down. */
  sighs = false;
  /** Where the ball was last heard or seen: they look there. */
  readonly seen = new Vector3();

  constructor(private readonly g: Cricket) {
    const { stage } = g;
    this.you = this.batter('you', stage.avatar.outfitColor, 0x16324f, true);
    this.ours.push(
      this.you,
      this.batter('ours-1', '#5f86a8', 0x16324f),
      this.batter('ours-2', '#3f6d8f', 0x16324f),
    );
    this.theirs.push(
      this.batter('theirs-1', '#a34a3c', 0x5a1c18),
      this.batter('theirs-2', '#b8663f', 0x5a1c18),
    );
    const whites = '#e8e6dc';
    for (let i = 0; i < CRICKET.fields.normal.length; i += 1)
      this.fielders.push(
        stage.athlete(`cricket-field-${i}`, whites, FIELD_READY),
      );
    this.keeper = stage.athlete('cricket-keeper', whites, CROUCH);
    this.pads(this.keeper, true);
    this.theirBowler = stage.athlete('cricket-bowler', whites, FREE_HANDS);
    this.umpire = stage.athlete('cricket-umpire', '#2b3138', FREE_HANDS);
  }

  /** Somebody with bat, helmet and pads. */
  batter(id: string, shirt: string, cap: number, you = false) {
    const { stage } = this.g;
    const { shop } = stage;
    const who = stage.athlete(
      `cricket-${id}`,
      shirt,
      RUN_WITH_BAT,
      you ? 'you' : 'other',
    );
    const bat = shop.bat(you ? 0x8c2a22 : 0x2a4a7a);
    const helmet = shop.helmet(0.104, cap);
    who.holdThing(bat);
    who.figure.hat = helmet;
    who.wear(helmet, 'head', undefined, new Vector3(0, 0.062, -0.002));
    const kit = [bat, helmet, ...this.pads(who)];
    this.kit.set(who, kit);
    if (you) this.gear.push(...kit);
    return who;
  }
  pads(who: Athlete, keeps = false): Object3D[] {
    const { shop } = this.g.stage;
    const list: Object3D[] = [];
    for (const [s, k] of [
      ['l', -1],
      ['r', 1],
    ] as const) {
      const pad = shop.pad(0.43, k),
        glove = keeps ? shop.keeperGlove(k) : shop.glove(k);
      who.wear(pad, `calf_${s}`, `foot_${s}`);
      who.wear(glove, `hand_${s}`, `middle_01_${s}`);
      list.push(pad, glove);
    }
    return list;
  }

  /** Bat, pads and helmet come off while you bowl. */
  dress(on: boolean) {
    if (on && !this.geared) for (const o of this.gear) o.visible = true;
    this.geared = on;
  }
  /** Who of the drawn people is which batter. */
  seat() {
    const m = this.g.match;
    if (!m) {
      this.pair = [this.ours[0]!, this.ours[1]!];
      return;
    }
    const i = now(m);
    const pool = this.g.batting ? this.ours : this.theirs;
    const two = [i.striker, i.other];
    for (const n of this.seats.keys())
      if (!two.includes(n)) this.seats.delete(n);
    for (const n of two) {
      if (this.seats.has(n)) continue;
      const taken = [...this.seats.values()];
      const free = pool.filter(
        (a) =>
          !taken.includes(a) &&
          (!this.g.batting || (a === this.you) === (n === 0)),
      );
      this.seats.set(n, free[0]!);
    }
    this.pair = two.map((n) => this.seats.get(n)!);
  }

  /** A motion that was put together from others, and what it is. */
  private readonly origin = new WeakMap<Motion, Motion>();
  plays(who: Athlete): Motion | undefined {
    return who.motion && (this.origin.get(who.motion) ?? who.motion);
  }
  /** Goes on with `to` out of the pose that `from` had at `was`. */
  private turns(who: Athlete, from: Motion, was: number, to: Motion) {
    const m = join(from, was, to, who.t);
    this.origin.set(m, this.origin.get(to) ?? to);
    who.motion = m;
  }
  /** `playFor`, but out of the present pose, however low that is. */
  private next(who: Athlete, motion: Motion, seconds: number) {
    const { motion: from, t } = who;
    who.playFor(motion, seconds);
    if (from) this.turns(who, from, t, motion);
  }

  /** He may begin with something else now. */
  private free(who: Athlete) {
    return !who.busy || soft(this.plays(who));
  }

  /** The ball jumps out of the hands of `k`. */
  drops(k: number) {
    const who = this.men[k]!;
    const { motion, goesOn } = dropMove(this.plays(who));
    if (who.motion && goesOn) {
      this.origin.set(who.motion, motion);
      if (this.plays(who) !== who.motion) who.motion = motion;
    } else this.next(who, motion, motion.contact);
  }
  /** Somebody calls for a run: the free hand shows it. */
  calls(run: boolean) {
    const { runners, legs } = this.g.play;
    // Whoever has the ball before his eyes calls: first the partner.
    const i = (legs + (run ? 1 : 0)) % 2;
    const who = this.pair[i]!;
    if (!this.free(who) || (run && runners[i]!.v > 3 && legs)) return;
    who.play(run ? CALL_RUN : CALL_WAIT);
    if (this.g.phase === 'play' && run)
      this.g.stage.sound(i ? 'call-high' : 'call-you', who.at, {
        strength: 0.3,
      });
  }
  /** Where a slide or a fall has raised its dust already. */
  private readonly landed = new WeakMap<Athlete, Motion>();
  /** Grass and dust where somebody comes down, and a little more as he slides. */
  private lands(who: Athlete) {
    const at = landsAt(this.plays(who));
    if (at === undefined || !who.motion || who.t < at) return;
    if (this.landed.get(who) === who.motion) return;
    this.landed.set(who, who.motion);
    p.copy(who.at);
    const hip = who.solver.joints.get('pelvis');
    if (hip) who.world(hip.at, p);
    this.g.scrapes(p, 0.8, GRASS);
    this.g.stage.sound('ball-bounce', p, {
      ball: 'football',
      surface: 'grass',
      strength: 0.35,
    });
  }

  /** The batter, or the bowler, asks for the pictures: arms make a T. */
  asks(batter: boolean) {
    const who = batter ? this.pair[0]! : this.men[this.g.play.bowler]!;
    who.play(REVIEW_SIGN);
  }
  /** The umpire draws a screen in the air. */
  screens() {
    this.umpire.play(SIGNAL_TV);
  }

  /** Bowler and keeper ask the umpire, arms out. */
  appeals() {
    for (const k of [this.g.play.bowler, this.g.play.keeper]) {
      const who = this.men[k]!;
      if (!who.busy || k === this.g.play.bowler) who.play(APPEAL);
    }
  }
  /** Who took the wicket, and for how long they have been glad (s). */
  hero: Athlete | undefined;
  joy = 0;
  /** After a wicket everybody runs to the one who took it. */
  rejoice(dt: number) {
    const { hero } = this;
    const { stage } = this.g;
    if (!hero || this.g.phase !== 'result') {
      if (hero) for (const who of this.men) who.hop = 0;
      this.hero = undefined;
      return false;
    }
    this.joy += dt;
    this.men.forEach((who, k) => {
      if (who === hero) {
        who.push(dt, 0, 0);
        who.hop =
          Math.max(0, 0.26 * Math.sin(this.joy * 7)) * Number(this.joy < 1.8);
        if (!who.busy) who.play(CHEER);
        return;
      }
      const turn = (k / this.men.length) * Math.PI * 2;
      const x = hero.at.x + Math.cos(turn) * 1.35,
        z = hero.at.z + Math.sin(turn) * 1.35;
      const left = who.go(dt, x, z, 5.6, 9);
      who.stand(FREE_HANDS);
      who.face(
        dt,
        Math.atan2(-(hero.at.x - who.at.x), -(hero.at.z - who.at.z)),
        8,
      );
      who.hop = left < 3 ? Math.max(0, 0.2 * Math.sin(this.joy * 6.5 + k)) : 0;
      if (!who.busy && left < 4) who.play(CHEER, 0.1 * (k % 3));
    });
    this.bats(dt);
    if (!this.umpire.busy) this.umpire.push(dt, 0, 0);
    for (const who of stage.athletes) stage.p(0, 0, 1.4, who.look);
    for (const who of this.men) who.look.copy(hero.at).setY(hero.at.y + 1.5);
    return true;
  }

  /**
   * What somebody still has to walk to the place where the game has him (m).
   * Only for friends (`glides`): in the game for one the picture is cut.
   */
  private readonly gaps = new Map<Athlete, { x: number; z: number }>();
  /** He is wherever he should be. */
  arrived(who: Athlete) {
    const gap = this.gaps.get(who);
    if (gap) gap.x = gap.z = 0;
  }
  /** On to the next ball: whatever he was doing comes to its end. */
  setsOff(who: Athlete) {
    who.relax();
    who.hop = 0;
    if (who.motion) who.t = Math.max(who.t, who.motion.seconds - 0.3);
  }
  far(who: Athlete): boolean {
    const gap = this.gaps.get(who);
    return gap !== undefined && Math.hypot(gap.x, gap.z) > 0.3;
  }
  /**
   * `p` is where he should be. When that is a leap away he runs there in about
   * `left` seconds, and `p` is where he is on this way.
   */
  private eases(dt: number, who: Athlete, left: number) {
    if (!this.g.glides) return;
    let gap = this.gaps.get(who);
    if (!gap) this.gaps.set(who, (gap = { x: 0, z: 0 }));
    const { at } = who;
    if (
      Math.hypot(p.x + gap.x - at.x, p.z + gap.z - at.z) >
      0.08 + HURRY * dt
    ) {
      gap.x = at.x - p.x;
      gap.z = at.z - p.z;
    }
    const d = Math.hypot(gap.x, gap.z);
    if (!d) return;
    const v = clamp(d / Math.max(0.2, left), Math.min(6, 1 + 3 * d), HURRY);
    const k = Math.max(0, 1 - (v * dt) / d);
    gap.x *= k;
    gap.z *= k;
    p.x += gap.x;
    p.z += gap.z;
  }
  /** Where somebody of the field should stand before the ball; in `p`. */
  private post(k: number) {
    const { stage, play, ground } = this.g;
    if (k === play.bowler)
      return stage.p(-ground.crease - runLeft(RUNUP), -0.75, 0, p);
    const m = this.g.whereIs(k);
    return stage.p(m.x, m.z, 0, p);
  }
  /** The field stands: everybody is at his place, the bowler at his mark. */
  get settled(): boolean {
    for (let k = 0; k < this.men.length; k += 1) {
      this.post(k);
      const { at } = this.men[k]!;
      if (Math.hypot(p.x - at.x, p.z - at.z) > STANDS) return false;
    }
    return true;
  }
  /** There is no time left to walk: they are there. */
  settle() {
    this.men.forEach((who, k) => {
      this.post(k);
      this.arrived(who);
      if (Math.hypot(p.x - who.at.x, p.z - who.at.z) > STANDS)
        who.place(p.x, this.g.stage.court.y, p.z, who.yaw);
    });
  }
  /** Seconds until the bowler sets off, and until the ball leaves his hand. */
  private get sets() {
    return this.g.phase === 'ready' ? Math.max(0, this.g.wait) : 0;
  }
  private get goes() {
    const { phase, clock } = this.g;
    return phase === 'ready' ? this.sets + RUNUP : Math.max(0, -clock);
  }

  /** Puts everybody where the play has them, without running there. */
  settlePeople() {
    const { stage, play } = this.g;
    for (const who of this.gaps.keys()) this.arrived(who);
    play.men.forEach((m, k) => {
      stage.p(m.x, m.z, 0, p);
      const who = this.men[k]!;
      who.place(p.x, stage.court.y, p.z, who.yaw);
    });
  }

  // ------------------------------------------------------------------- people

  update(dt: number) {
    // They walk by themselves (src/minigames/cricket/entrance.ts).
    if (this.g.phase === 'walk' || this.g.phase === 'toss') return;
    if (this.rejoice(dt)) return;
    const { seen } = this;
    const { stage, play, ground } = this.g;
    const { ball } = play;
    const before = this.g.phase === 'ready' || this.g.phase === 'runup';
    const bowler = this.men[play.bowler]!;
    if (before || this.g.phase === 'menu')
      seen.copy(bowler.at).setY(stage.court.y + 1.3);
    else stage.p(ball.x, ball.z, ball.y, seen);
    for (const who of stage.athletes) who.look.copy(seen);
    if (before || this.g.phase === 'menu')
      stage.p(ground.crease, 0, 1.4, bowler.look);
    for (let k = 0; k < this.men.length; k += 1)
      if (k === play.bowler) this.bowls(dt, bowler);
      else this.fields(dt, k);
    this.bats(dt);
    // After a boundary they turn to the people in front of them.
    if (this.g.phase === 'result' && play.done?.boundary)
      for (const who of this.pair) who.face(dt, stage.yaw + Math.PI, 5);
    if (!this.umpire.busy) this.umpire.push(dt, 0, 0);
  }

  /** Runs in, bowls, follows through; then he is a fielder like the others. */
  bowls(dt: number, who: Athlete) {
    const { stage, play, ground } = this.g;
    if (this.g.phase === 'menu') return who.push(dt, 0, 0);
    // Counted from the moment the ball should have left.
    const arm = this.g.clock + (this.g.phase === 'runup' ? 0 : this.g.slip);
    const { home } = play.men[play.bowler]!;
    const m = this.g.whereIs(play.bowler);
    const k = clamp(arm, 0, 1);
    const a =
      -ground.crease -
      runLeft(Math.max(0, -arm)) +
      (home[0] + ground.crease) * (1 - (1 - k) ** 2) +
      (m.x - home[0]);
    const b = -0.75 + (home[1] + 0.75) * k + (m.z - home[1]);
    stage.p(a, b, 0, p);
    this.eases(dt, who, this.sets + 0.4);
    who.follow(dt, p.x, p.z);
    if (this.g.phase === 'ready' && this.far(who))
      return who.face(dt, Math.atan2(-who.vx, -who.vz), 9);
    if (this.g.phase === 'runup' && !who.busy && arm >= -BOWL.contact)
      who.play(BOWL, arm + BOWL.contact);
    // The arm goes on across the body, two braking steps, and he is a fielder.
    if (who.motion === BOWL && arm > 0.2)
      this.next(who, FOLLOW_THROUGH, FOLLOW_THROUGH.contact);
    who.stand(arm > 0.5 ? FIELD_READY : FREE_HANDS);
    if (arm > -0.12 && this.stamped !== play) {
      // The front foot comes down with his whole weight.
      this.stamped = play;
      this.g.scrapes(who.at, 0.55);
    }
    if (arm < 1 || play.phase === 'flight') who.face(dt, stage.yaw);
    else this.acts(dt, play.bowler, who);
    if (arm < 0 && who.footfall > 1.4)
      stage.dust.puff(
        who.at.x,
        stage.court.y,
        who.at.z,
        0.16,
        CLAY,
        0,
        0,
        this.g.ctx.random,
      );
  }

  /** For which ball the bowler's front foot has landed. */
  private stamped: Play | undefined;

  fields(dt: number, k: number) {
    const { stage, play } = this.g;
    const who = this.men[k]!,
      m = this.g.whereIs(k);
    stage.p(m.x, m.z, 0, p);
    // There before the bowler sets off, not only when the ball leaves his hand.
    this.eases(dt, who, Math.max(1.2, this.sets));
    // A new field: they walk there, from far away they run.
    const far = this.g.glides ? 0 : Math.hypot(p.x - who.at.x, p.z - who.at.z);
    if (far > 0.7) who.go(dt, p.x, p.z, far > 12 ? HURRY : 7);
    else who.follow(dt, p.x, p.z);
    if (k === play.keeper && this.g.phase !== 'ready')
      who.stand(this.g.clock > 0.35 ? FIELD_READY : CROUCH);
    this.acts(dt, k, who);
  }

  /** Turning, catching, picking up and throwing. */
  acts(dt: number, k: number, who: Athlete) {
    const { stage, play, ground } = this.g;
    const { ball } = play;
    const left = play.due - play.t;
    const speed = Math.hypot(who.vx, who.vz);
    const { seen } = this;
    const toBall = Math.atan2(-(seen.x - who.at.x), -(seen.z - who.at.z));
    const mine =
      k === play.chaser &&
      play.holder < 0 &&
      !play.flying &&
      // A friend does it with his own hands (`grabs`).
      !play.steers(k);
    this.lands(who);
    // Down again after a jump.
    who.hop = Math.max(0, who.hop - 2.4 * dt);
    if (play.holder === k && play.away && play.phase === 'live') {
      stage.p((play.due - play.t < 2 ? 1 : -1) * ground.half, 0, 0, p);
      who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 8);
      // Straight up from the knee, when it has to go fast.
      const was = this.plays(who);
      const on = JOINED.bodies;
      const low = was && (DOWN.includes(was) || (on && was === PICK_UP));
      const up = low && who.untilContact < (was === PICK_UP ? -0.1 : -0.3);
      let throws = THROW;
      if (on && speed > 2.5) throws = THROW_ON_RUN;
      // Near, and the ball is low in the hand: from the side, no time lost.
      else if (on && low && p.distanceTo(who.at) < 22) throws = THROW_SIDE;
      if ((this.free(who) || up) && left < throws.contact)
        if (up && on) this.next(who, throws, Math.max(0.05, left));
        else who.playFor(throws, Math.max(0.05, left));
      return;
    }
    const doing = this.plays(who);
    // A ball over the shoulder: he does not turn round for it.
    const over = mine && play.catching && this.overHead(who, speed);
    if (doing === TAKE_AND_BREAK && who.untilContact < 0.02) {
      // With the ball round to the stumps, and down on the bails.
      const end = k === play.keeper ? 1 : -1;
      stage.p(end * ground.half, 0, 0.72, p);
      who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 16);
      const t = -who.untilContact;
      if (t > 0.05 && t < 0.34)
        for (const hand of ['handR', 'handL'] as const)
          who.reachFor(hand, p, 0.8);
    } else if (!lies(doing, who.t))
      who.face(
        dt,
        speed > 1.4 && (over || !(mine && left < 0.45))
          ? Math.atan2(-who.vx, -who.vz)
          : toBall,
        speed > 1.4 ? 9 : 5,
      );
    if (play.phase === 'dead' && play.done?.out) return;
    let motion: Motion | undefined,
      due = left;
    if (play.phase === 'live' && mine && play.catching) {
      const h = Math.max(0.1, ball.y + ball.vy * left - 4.9 * left * left);
      const meets = this.meets(who, h, over);
      const { side } = meets;
      motion =
        JOINED.bodies && k === play.keeper
          ? gloveFor(
              play.diving
                ? Math.sign(side) * Math.max(0.8, Math.abs(side))
                : side,
              h,
            )
          : catchMove(meets);
      // Over the head: off the ground for it.
      if (!play.diving && h > 1.98 && left < 0.3)
        who.hop = Math.max(who.hop, 0.34 * (1 - (left / 0.3) ** 2));
    } else if (play.phase === 'live' && mine) {
      if (left > -0.1 && ball.y < 1.2)
        // Once he is down he stays with it, however slow the ball gets.
        motion =
          who.motion === KNEE_STOP || (this.free(who) && ball.speed > 9)
            ? KNEE_STOP
            : PICK_UP;
      // Across the way of the ball at a run, or at full stretch: he slides.
      if (
        JOINED.bodies &&
        motion &&
        this.free(who) &&
        (play.diving || (speed > 3.2 && ball.speed > 6))
      )
        motion = stopMove(this.meets(who, 0.1, false));
    } else if (play.flying) {
      const end = play.flying === 1 ? play.keeper : play.bowler;
      // Somebody runs for this end: ball and bails in one movement.
      if (k === end)
        motion = play.runners.some((r) => r.end === play.flying && r.v > 0.6)
          ? TAKE_AND_BREAK
          : CATCH;
    } else if (
      k === play.keeper &&
      play.phase === 'flight' &&
      ball.x > batPlane(ground) - 1 &&
      play.stroke?.grade !== 'perfect' &&
      play.hitAt === Infinity
    ) {
      due = (play.men[k]!.x - 0.45 - ball.x) / Math.max(2, ball.vx);
      const h = Math.max(0.1, ball.y + ball.vy * due - 4.9 * due * due);
      if (JOINED.bodies) {
        stage.p(ball.x + ball.vx * due, ball.z + ball.vz * due, 0, p);
        motion = gloveFor(who.local(p, p).x, h);
      } else motion = catchFor(h);
    }
    if (!motion) return;
    // Whoever is down on one side does not change it for a few centimetres.
    if (
      doing &&
      doing !== motion &&
      doing !== KNEE_STOP &&
      DOWN.includes(doing)
    )
      motion = doing;
    // The feet are off the ground or the hands are up: it stays this catch.
    else if (mine && doing && who.busy && CATCHES.has(doing)) motion = doing;
    if (this.free(who) && due < motion.contact)
      if (who.motion) this.next(who, motion, Math.max(0.05, due));
      else who.playFor(motion, Math.max(0.05, due));
    if (this.plays(who) !== motion) return;
    who.aiming = true;
    const t = Math.max(0, due);
    stage.p(
      ball.x + ball.vx * t,
      ball.z + ball.vz * t,
      Math.max(
        0.05,
        ball.rolling ? ball.y : ball.y + ball.vy * t - 4.9 * t * t,
      ),
      who.aim,
    );
  }
  /** A friend reaches for the ball: standing, in the air or at full stretch. */
  grabs(who: Athlete, air: boolean) {
    const { stage, play } = this.g;
    const { ball } = play;
    if (who.motion && who.busy && who.untilContact > -0.4) return;
    stage.p(ball.x, ball.z, ball.y, p);
    const h = Math.max(0.1, p.y - stage.court.y);
    const { x: side, z } = who.local(p, p);
    const dives = Math.hypot(side, z) > 1.1;
    const meets: Meets = { side, ahead: -z, high: h, dives, behind: false };
    const motion = air ? catchMove(meets) : dives ? stopMove(meets) : PICK_UP;
    who.playFor(motion, 0.08);
    if (air && !dives && h > 1.98) who.hop = 0.3;
  }
  /** A friend throws. */
  hurls(who: Athlete) {
    who.playFor(THROW, 0.06);
  }
  private readonly met: Meets = {
    side: 0,
    ahead: 0,
    high: 0,
    dives: false,
    behind: false,
  };
  /** The ball at the moment he meets it, seen from where he will be then. */
  private meets(who: Athlete, high: number, behind: boolean): Meets {
    const { play, stage } = this.g;
    const { ball } = play;
    const t = Math.max(0, play.due - play.t);
    stage.p(ball.x + ball.vx * t, ball.z + ball.vz * t, 0, p);
    p.x -= who.vx * t;
    p.z -= who.vz * t;
    const { met } = this;
    who.local(p, p);
    met.side = p.x;
    met.ahead = -p.z;
    met.high = high;
    met.dives = play.diving;
    met.behind = behind;
    return met;
  }
  /** He runs the way the ball flies. */
  private overHead(who: Athlete, speed: number) {
    const { ball } = this.g.play;
    const { court } = this.g.stage;
    const fast = Math.hypot(ball.vx, ball.vz);
    if (speed < 2.4 || fast < 2) return false;
    const x = ball.vx * court.u[0] + ball.vz * court.v[0],
      z = ball.vx * court.u[1] + ball.vz * court.v[1];
    return (x * who.vx + z * who.vz) / (fast * speed) > 0.75;
  }

  /** Whose stroke the striker's body has begun already. */
  private struck: Play | undefined;
  /** The bat as it was before the click. */
  private wound: Motion | undefined;
  /** Who lies or slides at the line, and how far he is with it. */
  private readonly low = new Map<
    Athlete,
    { motion: Motion; t: number; sad?: boolean; dust?: number }
  >();

  /** Out after a dive: he gets up first, then he is sorry. */
  private rises(who: Athlete) {
    const now = this.plays(who);
    const was = this.low.get(who);
    if (now === FULL_DIVE || now === BAT_SLIDE) {
      if (now === FULL_DIVE && who.untilContact < -0.5) who.rate = 1.4;
      // Three puffs of clay behind him while he slides.
      const n = was?.dust ?? 0;
      const slides = n < 3 && who.untilContact < -0.09 * n;
      if (slides) this.g.scrapes(who.at, now === FULL_DIVE ? 0.9 : 0.5);
      this.low.set(who, {
        motion: who.motion!,
        t: who.t,
        sad: was?.sad ?? false,
        dust: (was?.dust ?? 0) + Number(slides),
      });
    } else if (was && now === DISMAY && !was.sad) {
      who.play(was.motion, was.t);
      was.sad = true;
    } else if (was) {
      this.low.delete(who);
      if (was.sad && !now && this.g.phase === 'result')
        who.play(DISMAY, 0, 0.9);
    }
  }

  /** Puts the right feet, and the quality of the hit, into the stroke. */
  private strikes(who: Athlete) {
    const { play } = this.g;
    if (play.phase === 'flight' && who.waiting) this.wound = who.motion;
    const s = play.stroke;
    if (!s || this.struck === play) return;
    this.struck = play;
    const from = this.wound;
    this.wound = undefined;
    if (who.motion !== MOTIONS[s.shot]) return;
    const m = shaped(strokeFor(s.shot, play.plan.length), s);
    if (from) this.turns(who, from, who.t, m);
    else who.motion = m;
  }

  /** The bat over the line: turning, sliding, or the whole body after it. */
  private grounds(who: Athlete, r: Runner & { slide?: boolean }) {
    const { play, ground } = this.g;
    const now = this.plays(who);
    if (now && AHEAD.has(now)) return;
    if (play.phase !== 'live' || r.v < 2.5) return;
    const d = Math.abs(r.end * ground.crease - r.x);
    const until = (m: Motion) => (d - AHEAD.get(m)! + OVER) / r.v;
    const more = play.wanted > play.legs + 1;
    let m: Motion | undefined;
    if (more) m = CREASE_TURN;
    else {
      const there = play.flying ? play.due - play.t : Infinity;
      const close = play.flying === r.end && there < until(FULL_DIVE) + 0.35;
      if (close) m = FULL_DIVE;
      else if (r.slide || play.flying || play.holder >= 0) m = BAT_SLIDE;
    }
    if (!m) return;
    const left = until(m);
    // Too late for it: he is as good as in.
    if (left <= m.contact && left > 0.12) who.playFor(m, left);
  }

  /** Upright until the bowler comes, then as this bowler wants it. */
  private guard() {
    const { play, phase } = this.g;
    if (phase === 'menu' || phase === 'ready') return BAT_READY;
    // Everybody sees where the keeper stands; the slower ball stays a secret.
    return guardFor(kindOf(play.setup.delivery.kind).back < 3);
  }
  /** Who still has to get going, out of the stroke or out of the stance. */
  private readonly waits = new Set<Athlete>();

  bats(dt: number) {
    const { stage, play, ground } = this.g;
    const { seen } = this;
    const [striker, partner] = this.pair as [Athlete, Athlete];
    const { crease } = ground;
    if (this.g.taking) {
      // From the edge of the pitch to the two ends.
      for (const [who, a, b] of [
        [striker, crease - 0.02, 0.36],
        [partner, -crease - 0.15, 1.5],
      ] as const) {
        stage.p(a, b, 0, p);
        const left = who.go(dt, p.x, p.z, 2.4, 6);
        const bat = stage.yaw + (who === striker ? Math.PI / 2 : 0);
        who.face(
          dt,
          left > 0.5 ? Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)) : bat,
          6,
        );
        if (left < 0.3 && who === striker) who.stand(this.guard());
      }
      return;
    }
    if (JOINED.bodies) {
      this.strikes(striker);
      this.rises(striker);
      this.rises(partner);
    }
    if (this.sighs && this.g.phase === 'result' && !striker.busy) {
      this.sighs = false;
      striker.play(LOOK_BACK);
    }
    if (play.phase === 'flight' || this.g.phase === 'menu') {
      if (
        this.g.lets &&
        this.g.phase === 'play' &&
        !striker.busy &&
        !play.passed &&
        this.g.clock > play.plan.bat - 0.42
      )
        // Under a bouncer at the body, otherwise the bat out of the way.
        striker.playFor(
          play.plan.height > 1.05 && Math.abs(play.plan.line) < 0.4
            ? DUCK
            : LEAVE,
          play.plan.bat - this.g.clock,
        );
      if (
        this.g.phase === 'play' &&
        !striker.busy &&
        !play.stroke &&
        !this.g.lets &&
        !play.passed &&
        this.g.clock > play.plan.bat - 0.62
      )
        // High at the back, so that the click brings a whole swing down.
        striker.windUp(
          JOINED.bodies ? WIND_UP[footFor(play.plan.length)] : BAT_DRIVE,
          0.2,
        );
      if (play.passed) striker.relax();
      if (this.g.glides) {
        stage.p(crease - 0.02, 0.36, 0, p);
        this.eases(dt, striker, this.goes - 0.5);
        striker.follow(dt, p.x, p.z);
        const walks = this.far(striker);
        striker.stand(walks ? RUN_WITH_BAT : this.guard());
        striker.face(
          dt,
          walks
            ? Math.atan2(-striker.vx, -striker.vz)
            : stage.yaw + Math.PI / 2,
          9,
        );
      } else {
        striker.push(dt, 0, 0);
        striker.stand(this.guard());
      }
      this.waits.add(striker).add(partner);
      const backs = this.g.phase === 'runup' || this.g.phase === 'play';
      partner.stand(backs ? BACKING_UP : RUN_WITH_BAT);
      // The partner backs up while the ball is on its way.
      const out = clamp((this.g.clock - 0.1) / 0.6, 0, 1) * 0.9;
      stage.p(-crease - 0.15 + out, 1.5, 0, p);
      this.eases(dt, partner, this.goes);
      partner.follow(dt, p.x, p.z);
      if (this.g.glides)
        partner.face(
          dt,
          this.far(partner) ? Math.atan2(-partner.vx, -partner.vz) : stage.yaw,
          9,
        );
      return;
    }
    play.runners.forEach((r, i) => {
      const who = i ? partner : striker;
      const runs = r.v > 0.6;
      const lane = i ? 1.6 : 0.95;
      const b0 = stage.b(who.at.x, who.at.z);
      const b = runs ? b0 + clamp(lane - b0, -2.2 * dt, 2.2 * dt) : b0;
      stage.p(r.x - (i ? 0.15 : 0.02), b, 0, p);
      this.eases(dt, who, 0.4);
      who.follow(dt, p.x, p.z);
      if (runs) {
        who.stand(RUN_WITH_BAT);
        if (
          this.waits.has(who) &&
          (this.free(who) || who.untilContact < -0.12)
        ) {
          // Low out of the blocks, whatever the bat was doing.
          this.waits.delete(who);
          this.next(who, SET_OFF, SET_OFF.contact);
        }
        if (who.footfall > 1.4 && Math.abs(r.x) < ground.crease)
          stage.dust.puff(who.at.x, stage.court.y, who.at.z, 0.2, CLAY);
        // Whatever the arms were doing, the legs have to go now.
        const m = this.plays(who);
        if (
          m &&
          m !== DISMAY &&
          m !== BAT_SLIDE &&
          m !== FULL_DIVE &&
          !soft(m) &&
          who.untilContact < (m === CREASE_TURN ? -0.2 : -0.12)
        )
          who.t = Math.max(who.t, who.motion!.seconds - 0.3);
        if (JOINED.bodies) this.grounds(who, r);
        stage.p(r.end * ground.half, lane, 0, p);
        who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 11);
      } else if (r.v < 0.2) this.waits.add(who);
      if (!runs && !who.busy && (i || play.legs)) {
        who.face(dt, Math.atan2(-(seen.x - who.at.x), -(seen.z - who.at.z)), 5);
      }
    });
  }
}
