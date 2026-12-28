import { useAppStore } from '../../state/app-store';
import { dcNotice, reward, useConductStore } from '../../state/conduct-store';
import { clearFx, heartbeat, lookTo, mayScare } from '../../fx/screen';
import type { Athlete } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import { COURSES, Registration } from './courses';
import { Office, office, plainOffice } from './dc-scene';
import { Fright } from './fright';
import type { ClassroomHud } from './hud';
import { LIVES, Mind, newWatch, sight, tickWatch } from './mind';
import type { Step } from './mind';
import { ownDesk } from './own-desk';
import { PhoneProp } from './phone';
import { playerStance } from './poses';
import { fillSeats } from './room';
import type { Classroom, Seat } from './room';
import { STILL } from './fright-poses';
import { first, plain, second, third } from './scare';
import type { Victim } from './scare';
import { Director, wait } from './script';
import type { Scene } from './script';
import { ClassStage, clamp, ease, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import type { Habits, Teacher, Tell } from './teachers';

// "Don't get caught": a silent class, one lamp over the board, and a page on
// the phone that closes with the bell. Hold to work, let go to hide. What
// happens to somebody who is seen is told in scare.ts. The screen never tells
// when the teacher turns: one hears it. Every look has a sound before it.

export const CLASS_SECONDS = 108;
/** The strictest teacher leaves less time to work, so the class is longer. */
const LONG_CLASS = 128;
/** The second teacher leaves less time than the easy one. */
const SHORT_CLASS = 99;
const CALLERS = ['Ammi', 'Abbu', 'Chachu'];
/** A phone that rings this long is heard at the board (s). */
const RING = 3;
/** The lesson after the last course is safe: one long look, then the bell. */
const LAST_LOOK = 3.4;

/** The way to the office can be left after so long (s). */
const OFFICE_WAIT = 1.5;
/** Last words of both first scenes. */
const NEXT_TIME = 'Next time you go to the office.';

type Told = 'first' | 'second' | 'third' | 'office';
type Phase = 'wait' | 'class' | 'caught' | 'safe' | 'bell';

/** The same people as in the other games, but nobody laughs in this class. */
const STRICT: Record<
  string,
  {
    name: string;
    walk: number;
    /** Sees a phone so many times quicker than in the other games. */
    eyes: number;
    /** Seconds for a turn, when it is quicker than in the other games. */
    turn?: number;
    talk: string[];
    look: string[];
  }
> = {
  khansi: {
    name: 'Sir Khamosh',
    walk: 0.3,
    eyes: 1,
    talk: ['Write this down.', 'Nobody speaks.', 'The next line.'],
    look: ['Quiet.', 'I am listening.'],
  },
  achanak: {
    name: "Ma'am Saaya",
    walk: 0.36,
    eyes: 2.8,
    turn: 0.7,
    talk: ['Copy this.', 'Not a sound.', 'One more line.'],
    look: ['Eyes on the board.', 'I hear something.'],
  },
  radar: {
    name: 'Sir Nazar',
    walk: 0.42,
    eyes: 2.6,
    talk: ['Write.', 'No questions now.', 'Continue.'],
    look: ['I see all of you.', 'Somebody is not writing.'],
  },
};

/** Each warning makes the teacher quicker and harder to read. */
export const harder = (h: Habits, caught: number): Habits => {
  const k = 0.86 ** caught;
  return {
    ...h,
    write: [
      [h.write[0][0] * k, h.write[0][1] * k],
      [h.write[1][0] * k, h.write[1][1] * k],
    ],
    silent: Math.min(0.3, h.silent + 0.07 * caught),
    turn: h.turn * 0.93 ** caught,
    eyes: h.eyes * 1.08 ** caught,
  };
};

type Range = readonly [from: number, to: number];
/** The shortest sign of the hard teachers: hiding takes 0.26 s (s). */
export const SHORT_SIGN: Range = [0.45, 0.62];
/** Walking speed, new for each walk (m/s). */
const PACE: Range = [0.7, 1.6],
  CALM_PACE: Range = [0.8, 1.1];
const within = ([a, b]: Range, random: () => number) => a + (b - a) * random();

/**
 * The plan of the teacher, with a sign before everything that can end a class:
 * no look, half turn or walk begins without one.
 */
export class Heard {
  private told = false;
  private next_: Step | undefined;

  constructor(
    private readonly mind: Mind,
    private readonly sign: Range,
    private readonly random: () => number,
  ) {}

  next(progress: number): Step {
    const step = this.next_ ?? this.mind.next(progress);
    this.next_ = undefined;
    if (step.do === 'write' || step.do === 'tell' || this.told) {
      this.told = step.do === 'tell';
      return step;
    }
    this.told = true;
    this.next_ = step;
    return {
      do: 'tell',
      tell: 'pause',
      seconds: within(this.sign, this.random),
      honest: true,
    };
  }
  /** Somebody was heard: a look, at once after its sign. */
  alarm() {
    this.next_ = undefined;
    this.told = false;
    this.mind.alarm();
  }
}

/** Nothing can be heard: the sounds stand on the screen as words. */
const deaf = () => {
  const { volume, audio } = useAppStore.getState().settings;
  return volume * (audio?.effects ?? 1) < 0.02;
};
/** Names the sound, not the danger. */
const SOUND_OF: Record<Tell, string> = {
  cough: '*khh-khh*',
  pause: '(the marker stops)',
  watch: '(the marker stops)',
  cap: '(the marker clicks)',
};

/** A chair next to a way between the rows, with the board well in view. */
export function aisleSeat(room: Classroom): {
  seat: Seat;
  aisle: number;
  side: number;
} {
  const middle = (room.board.x0 + room.board.x1) / 2;
  const row = Math.min(2, room.rows.length - 2);
  const wayOf = (s: Seat) =>
    room.aisles.reduce(
      (a, b) => (Math.abs(b - s.x) < Math.abs(a - s.x) ? b : a),
      room.aisles[0] ?? s.x - 1,
    );
  const cost = (s: Seat) =>
    Math.abs(s.row - row) * 3 +
    Math.abs(s.x - middle) * 0.5 +
    Math.abs(wayOf(s) - s.x) * 4;
  const seat = room.seats.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  const aisle = wayOf(seat);
  return { seat, aisle, side: aisle < seat.x ? -1 : 1 };
}

/** A question keeps the teacher so long, and one may ask so often (s). */
const ASKED = 4.5,
  ASK_EVERY = 18;

export class SneakGame implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly stage: ClassStage;
  private readonly fright: Fright;
  private readonly office: Office;
  private readonly director = new Director();
  /** Strange moments in the middle of the lesson, each of them once. */
  private readonly odd = new Director();
  private readonly oddAt: { wall: number; dark: number; behind: boolean };
  /** The phone has been out for so long (s). */
  private outFor = 0;
  private readonly you: Athlete;
  private readonly hand = playerStance();
  private readonly phone: PhoneProp;
  private readonly seat: Seat;
  private readonly side: number;
  private readonly teacher: TeacherActor;
  private readonly victim: Victim;
  readonly page: Registration;
  /** For friends: courses 0…, 100… caught, 200… a question for the teacher. */
  private readonly facts: number[] = [];
  private askedAt = -ASK_EVERY;
  private mind: Heard;
  /** The first teacher: always warned by the class, and never for nothing. */
  private readonly calm: boolean;
  /** The class stiffens at this turn. */
  private warned = false;
  /** The class stiffens for nothing in so many seconds. */
  private falseIn = Infinity;
  /** This walk: speed (m/s), and when and how long it stops on the way (s). */
  private readonly stride = { pace: 1, stopAt: Infinity, stop: 0 };
  /** The notice of the office has been written. */
  private noticed = false;
  private habits: Habits;
  private watch = newWatch();
  private step: Step | undefined;
  private phase: Phase = 'wait';
  /** In this phase (s). */
  private t = 0;
  private readonly length: number;
  private left: number;
  private caught = 0;
  /** Behind the start card (s). */
  private onCard = 0;
  private scene: Told = 'first';
  /** The course that the last catch has cost. */
  private lost: string | undefined;
  private seen = 0;
  private outcome: MiniGameResult | undefined;
  private ring = -1;
  private caller = '';
  private readonly callAt: number;
  private called = false;
  private talkAt = 4;
  private breathAt = 0;
  private hideHead = false;
  private pitch = -0.05;
  /** The own body is not drawn when the view goes over the shoulder. */
  private bodyThere = true;
  /** The phone in the dark scenes; undefined: the hand decides. */
  private phoneThere: boolean | undefined;
  private readonly scare = mayScare();

  constructor(
    private readonly ctx: MiniGameContext,
    mode: string,
  ) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    this.fright = new Fright(stage);
    const { seat, aisle, side } = aisleSeat(room);
    this.seat = seat;
    this.side = side;
    const id =
      mode === 'day'
        ? stage.avatar.body === 'female'
          ? 'achanak'
          : 'khansi'
        : mode;
    const base = TEACHERS.find((t) => t.id === id) ?? TEACHERS[0]!;
    const own = STRICT[base.id]!;
    // Who plays the first time in "My class" gets the habits of the easy one.
    const first =
      mode === 'day' &&
      !useConductStore.getState().progress.missions.includes('sneakphone');
    const calm = (this.calm = first || base.id === 'khansi');
    const habits: Habits = calm
      ? { ...TEACHERS[0]!.habits, walk: STRICT.khansi!.walk }
      : {
          ...base.habits,
          walk: own.walk,
          eyes: base.habits.eyes * own.eyes,
          turn: own.turn ?? base.habits.turn,
        };
    const who: Teacher = {
      ...base,
      name: own.name,
      talk: own.talk,
      look: own.look,
      habits,
    };
    this.length = this.left = calm
      ? CLASS_SECONDS
      : id === 'radar'
        ? LONG_CLASS
        : SHORT_CLASS;
    this.habits = who.habits;
    this.page = new Registration(1 + 0.6 * ((ctx.friends?.count ?? 1) - 1));
    this.mind = this.plan();
    this.you = stage.athlete(
      'you',
      'male',
      stage.avatar.outfitColor,
      this.hand,
      { you: true },
    );
    this.you.place(seat.x, 0, seat.z, 0);
    this.phone = new PhoneProp(stage);
    this.you.holdThing(this.phone.root);

    this.teacher = new TeacherActor(stage, who, ctx.random);
    this.strides();
    this.teacher.board.fill(1);
    this.teacher.write(Infinity);
    this.teacher.onStep = () => {
      const { x, z } = this.teacher;
      const far = Math.hypot(x - seat.x, z - seat.z);
      this.fright.step(x, z, far < 4 ? 1.1 : 0.85);
    };

    stage.work = 'write';
    const others = fillSeats(room, seat, 24, room.spaceId);
    stage.fill(others);
    stage.bring(others);
    ownDesk(stage, seat);
    stage.limit.yaw = 2.5;
    const odd = ctx.luck?.('moments') ?? ctx.random;
    this.callAt = 24 + odd() * 22;
    this.oddAt = {
      wall: this.length * within([0.28, 0.5], odd),
      dark: this.length * within([0.58, 0.8], odd),
      behind: true,
    };
    this.victim = {
      fright: this.fright,
      teacher: this.teacher,
      seat,
      side,
      aisle,
      phone: (there) => {
        this.phoneThere = there;
      },
      say: (text, seconds) =>
        stage.talk.say(who.name, text, 'top', 'say', seconds),
      body: (there) => {
        this.bodyThere = there;
      },
      lit: () => this.lit(0.4),
    };
    this.office = new Office(stage);
    this.lit(0);
  }

  /** The light of the lesson: one lamp over the board. Weaker every time. */
  private lit(seconds: number) {
    const { gloom } = this.fright;
    const { board } = this.stage.room;
    if (!this.scare) return;
    gloom.to(0.2 - this.caught * 0.045, 0.24 - this.caught * 0.05, seconds);
    gloom.lamp.x = (board.x0 + board.x1) / 2;
    gloom.lamp.y = 2.75;
    gloom.lamp.z = 1.15;
    gloom.lamp.power = 0.62;
  }

  private plan() {
    // Friends all have the same teacher.
    const random = this.ctx.luck?.('teacher') ?? this.ctx.random;
    return new Heard(
      new Mind(this.habits, random),
      this.calm ? this.habits.lead : SHORT_SIGN,
      random,
    );
  }

  /** Every walk between the rows has its own speed, and may stop on the way. */
  private strides() {
    const { teacher, stride } = this;
    const { body } = teacher;
    const go = body.go.bind(body);
    body.go = (dt, x, z, top, grip) => {
      if (teacher.doing !== 'walk') return go(dt, x, z, top, grip);
      const stands =
        teacher.t > stride.stopAt && teacher.t < stride.stopAt + stride.stop;
      return go(dt, x, z, stands ? 0 : stride.pace, grip);
    };
  }

  /** The last time: the hand, then the office. A key goes past the second part. */
  private *sentOut(): Scene {
    const { fright, victim, scare } = this;
    if (scare) yield* third(victim);
    else yield* plain(victim, 'Again. Out.', true);
    this.scene = 'office';
    this.t = 0;
    yield* scare
      ? office(fright, this.office)
      : plainOffice(fright, this.office);
    scenes.add('office');
  }

  /** Once, however the scene ends. */
  private notice() {
    if (this.noticed) return;
    this.noticed = true;
    dcNotice('Used the phone in class twice');
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.stage.forget();
  }

  // ------------------------------------------------------------------ caught

  private wasCaught() {
    const { stage, victim, director } = this;
    this.caught += 1;
    this.facts.push(100 + this.facts.length);
    this.odd.cut();
    this.lost = this.page.done ? COURSES[this.page.done - 1] : undefined;
    this.page.lose();
    this.watch.wanted = false;
    this.ring = -1;
    stage.talk.clear();
    this.go('caught');
    const last = this.caught >= LIVES;
    // One of two at random, but never the one of the last time.
    this.scene = last
      ? 'third'
      : before
        ? before === 'first'
          ? 'second'
          : 'first'
        : this.ctx.random() < 0.5
          ? 'first'
          : 'second';
    if (!last) before = this.scene;
    const scene = last
      ? this.sentOut()
      : !this.scare
        ? plain(victim, `Give me that. ${NEXT_TIME}`, false)
        : this.scene === 'first'
          ? first(victim)
          : second(victim);
    this.phoneThere = true;
    director.play(scene, () => this.after(last));
  }

  private after(last: boolean) {
    const { stage, fright } = this;
    this.phoneThere = undefined;
    this.bodyThere = true;
    // In the light the desk stays in the picture until the result comes.
    const stays = last && !this.scare;
    if (!stays) fright.shot.on = false;
    if (last) {
      if (!stays) this.office.show(false);
      for (const lamp of fright.gloom.lamps) lamp.power = 0;
      fright.gloom.shine(0, 0, 0, 0, 0, 1, 0);
      if (this.scare) lookTo({ black: 1 }, 0);
      this.notice();
      // The letter falls; when it was the last one, WASTED comes over it.
      const { wasted } = useConductStore.getState();
      this.director.play(wait(wasted ? 3 : 1.5), () => {
        this.outcome = this.sum('Sent to the DC office');
      });
      return;
    }
    this.lit(0.4);
    if (this.lost) stage.talk.cheer(`${this.lost} is gone`, false, 2.4);
    for (const m of stage.mates) m.turn = 0;
    this.habits = harder(this.teacher.who.habits, this.caught);
    this.mind = this.plan();
    this.falseIn = Infinity;
    this.watch = newWatch();
    this.step = { do: 'write', seconds: 4 };
    this.talkAt = 6;
    this.go('class');
  }

  /** Seen to the end in this visit: it can be skipped at once. */
  private get knows() {
    if (this.noticed) return false;
    if (this.caught < LIVES) return scenes.has(this.scene);
    return (
      scenes.has('office') || (this.scene === 'office' && this.t > OFFICE_WAIT)
    );
  }

  /** For tests and for players who know the scene. */
  private skip() {
    const { fright, teacher, director } = this;
    clearFx(0.2);
    fright.door.release();
    fright.cloak.off();
    fright.gloom.shine(0, 0, 0, 0, 0, 1, 0);
    fright.air(1, 0);
    fright.ticking = true;
    if (this.caught < LIVES) teacher.home(4);
    director.cut();
  }

  // ------------------------------------------------------------------- frame

  /** Behind the start card the lesson goes on; no time is lost. */
  whileCard(dt: number) {
    this.office.warm(() => this.stage.warmOnCard((this.onCard += dt)));
    if (this.phase !== 'wait') {
      this.camera(dt);
      return;
    }
    this.frame(dt);
  }

  update(dt: number) {
    if (this.outcome) return;
    if (this.phase === 'wait') {
      this.go('class');
      this.teacher.write(5);
      this.step = { do: 'write', seconds: 5 };
    }
    this.t += dt;
    if (this.phase === 'class') this.lesson(dt);
    else {
      tickWatch(this.watch, dt, 0, 0);
      this.seen = 0;
      if (this.phase === 'safe') this.safe(dt);
      else if (this.phase === 'bell' && this.t > 2.6) this.finish();
    }
    this.frame(dt);
  }

  private frame(dt: number) {
    const { stage, teacher, seat, fright, director } = this;
    if (this.phase === 'caught') {
      const pressed =
        this.caught < LIVES
          ? stage.space()
          : this.ctx.input.consume('interact');
      director.update(dt);
      const known = this.knows;
      // Space may still be held from the lesson; E is always a new press.
      const late = this.caught >= LIVES || this.t > 1;
      if (this.phase === 'caught' && known && pressed && late) this.skip();
      if (this.phase !== 'caught') scenes.add(this.scene);
    } else {
      teacher.update(dt, seat.x, seat.z);
      const writes = teacher.doing === 'write';
      stage.attention.set(
        writes ? teacher.board.pen.x : teacher.x,
        writes ? teacher.board.pen.y : 1.5,
        writes ? 0.15 : teacher.z,
      );
    }
    fright.update(dt, this.left < 12 ? 2.2 : 1);
    this.holdPhone(dt);
    this.camera(dt);
    stage.update(dt);
    this.noHead();
  }

  private lesson(dt: number) {
    const { stage, ctx, teacher, watch, seat, page } = this;
    this.left -= dt;
    if (this.left <= 0) {
      this.bell();
      return;
    }
    this.question();
    // ---- the player's thumb
    const { input } = ctx;
    const hold =
      input.isHeld('jump') || input.isHeld('primary') || stage.held('Enter');
    if (hold !== watch.wanted) {
      watch.wanted = hold;
      this.fright.play('cloth', { gain: hold ? 0.7 : 0.9 });
    }
    const event = page.update(dt, hold && watch.phone > 0.8 && this.ring < 0);
    if (event === 'key') this.fright.play('key');
    if (event === 'saved') {
      this.phone.saved();
      stage.sound('phone-tap', undefined, 0, 0, 0.5);
      stage.talk.cheer(`${COURSES[page.done - 1]!} saved`);
      this.facts.push(page.done - 1);
      if (page.complete) return this.allSaved();
    }
    // ---- the teacher
    this.outFor = watch.phone > 0.5 ? this.outFor + dt : 0;
    if (this.odd.busy) this.odd.update(dt);
    else {
      if (!this.step || teacher.done) this.decide(1 - this.left / this.length);
      this.strange();
    }
    if ((this.falseIn -= dt) <= 0) {
      this.falseIn = Infinity;
      this.stiff();
    }
    if (teacher.doing === 'write') {
      this.talkAt -= dt;
      if (this.talkAt <= 0) {
        this.talkAt = 9 + ctx.random() * 8;
        stage.talk.say(teacher.who.name, this.pick(teacher.who.talk));
      }
    }
    const far = Math.hypot(seat.x - teacher.x, seat.z - teacher.z);
    this.seen = sight(teacher.angleTo(seat.x, seat.z), far);
    if (tickWatch(watch, dt, this.seen, this.habits.eyes)) {
      this.wasCaught();
      return;
    }
    this.fear(dt);
    this.rings(dt);
  }

  private allSaved() {
    this.odd.cut();
    this.lit(0.3);
    this.go('safe');
  }

  /** Your question keeps the teacher at your desk, and away from your friends. */
  private question() {
    const { stage, teacher, ctx } = this;
    const played = this.length - this.left;
    if (!ctx.friends || !stage.pressed('KeyF') || this.odd.busy) return;
    if (played - this.askedAt < ASK_EVERY) return;
    this.askedAt = played;
    this.facts.push(200 + this.facts.length);
    stage.talk.say('You', 'Sir, I have a question!', 'top', 'say', 2);
    stage.talk.cheer(
      'The teacher talks to you: your friends can type',
      true,
      2.4,
    );
    this.falseIn = Infinity;
    this.step = { do: 'look', seconds: ASKED, quick: true };
    teacher.look(ASKED, this.habits.turn, true);
  }
  forFriends() {
    return this.facts;
  }
  fromFriend(fact: number, name: string) {
    const { stage, page, teacher, watch } = this;
    if (this.phase === 'safe' || this.phase === 'bell') return true;
    if (this.phase !== 'class') return fact >= 100;
    if (fact < 100) {
      // One registration for all: what you have typed counts for the next course.
      if (page.done > fact) return true;
      page.done = fact + 1;
      stage.sound('phone-tap', undefined, 0, 0, 0.5);
      stage.talk.cheer(`${name}: ${COURSES[fact]!} saved`);
      if (page.complete) this.allSaved();
    } else if (fact < 200) {
      stage.talk.cheer(
        `${name} was caught! Now everybody is watched`,
        false,
        2.4,
      );
      watch.suspicion = Math.min(0.8, watch.suspicion + 0.3);
      this.stiff();
    } else if (!this.odd.busy) {
      stage.talk.cheer(`${name} asks a question: now!`, true, 2);
      this.falseIn = Infinity;
      this.step = { do: 'write', seconds: ASKED };
      teacher.write(ASKED);
    }
    return true;
  }

  /** Breath and heart: how much has been noticed, never how near anybody is. */
  private fear(dt: number) {
    const { watch, fright } = this;
    const afraid = watch.suspicion;
    heartbeat(afraid > 0.18 ? 62 + 66 * afraid : 0, 0.3 + 0.6 * afraid);
    if (this.scare)
      lookTo({ edges: 0.25 + 0.35 * watch.phone + 0.2 * afraid }, 0.3);
    this.breathAt -= dt;
    if (afraid > 0.25 && this.breathAt <= 0) {
      this.breathAt = 2.3 - 0.8 * afraid;
      fright.play('breath', {
        gain: 0.5 + 0.6 * afraid,
        rate: 1 + 0.12 * afraid,
      });
    }
  }

  private decide(progress: number) {
    const { teacher, stage, ctx, habits } = this;
    const step = (this.step = this.mind.next(progress));
    this.falseIn = Infinity;
    if (step.do === 'write') {
      teacher.write(step.seconds);
      if (!this.calm && step.seconds > 2.4 && ctx.random() < 1 / 6)
        this.falseIn = step.seconds * (0.3 + 0.3 * ctx.random());
    } else if (step.do === 'tell') {
      this.tell(step.tell, step.seconds);
      // Only every second turn is seen in the backs of the others.
      this.warned = step.honest && (this.calm || ctx.random() < 0.5);
      if (this.warned) this.stiff();
    } else if (step.do === 'half') teacher.half(habits.turn);
    else if (step.do === 'walk') this.walk();
    else {
      if (this.warned) this.stiff();
      teacher.look(step.seconds, habits.turn, step.quick);
      if (ctx.random() < 0.4)
        stage.talk.say(teacher.who.name, this.pick(teacher.who.look));
    }
  }

  /** The marker stops, a shoe turns; the first teacher coughs. */
  private tell(tell: Tell, seconds: number) {
    const { teacher, stage } = this;
    const quiet = deaf();
    teacher.tell(tell, seconds);
    if (tell !== 'cough')
      stage.sound('step-tile', teacher.x, 0.05, teacher.z, 0.9);
    // The words of the actor itself are for the other games.
    stage.talk.hush();
    if (quiet) this.word(SOUND_OF[tell]);
  }
  private word(text: string) {
    this.stage.talk.say('', text, 'top', 'sound', 1.5);
  }

  private walk() {
    const { teacher, stride, seat, ctx } = this;
    const { random } = ctx;
    if (this.warned) this.stiff();
    stride.pace = within(this.calm ? CALM_PACE : PACE, random);
    const stops = random() < 0.5;
    stride.stopAt = stops ? within([1.5, 5], random) : Infinity;
    stride.stop = within([1, 3], random);
    teacher.walk(seat.x, seat.z, within([1.6, 3], random));
    if (deaf()) this.word('(steps)');
  }

  /** The people around stop writing and look straight ahead: perhaps a warning. */
  private stiff() {
    const { stage, seat } = this;
    for (const m of stage.mates) {
      m.act = undefined;
      m.turn = 2.6 + m.habit;
      m.turnTo.set(m.seat.x, 1.15, m.seat.z - 3);
    }
    this.fright.play('cloth', { gain: 0.8 }, seat.x + 0.7, 1, seat.z - 0.2);
  }

  /** Begins a strange moment when its time has come; never in the first half second of the phone. */
  private strange() {
    const { teacher, watch, seat, oddAt } = this;
    const { body } = teacher;
    if (
      oddAt.behind &&
      teacher.doing === 'walk' &&
      teacher.z > seat.z + 0.6 &&
      Math.hypot(body.vx, body.vz) < 0.05
    ) {
      // The steps have stopped, and somebody breathes behind the chair.
      oddAt.behind = false;
      this.fright.play('near', { vital: true }, teacher.x, 1.4, teacher.z);
    }
    if (!this.scare || teacher.doing !== 'write' || teacher.t < 0.8) return;
    if (this.ring >= 0 || (watch.phone > 0.02 && this.outFor < 0.5)) return;
    const played = this.length - this.left;
    if (played > oddAt.wall) {
      oddAt.wall = Infinity;
      this.odd.play(this.atTheWall());
    } else if (played > oddAt.dark) {
      oddAt.dark = Infinity;
      this.odd.play(this.noLight());
    }
  }

  /** The light flickers, and the teacher is no longer at the board. */
  private *atTheWall(): Scene {
    const { teacher, stage, seat, side, fright } = this;
    const { width } = stage.room;
    const x = -side * (width / 2 - 0.55),
      z = 1.9;
    // Marker, shoe and lamp are heard for 0.86 s before anybody looks.
    this.tell('pause', 9);
    fright.gloom.flicker(2);
    yield* wait(0.86);
    teacher.body.place(x, 0, z, Math.atan2(x - seat.x, z - seat.z));
    teacher.stay(x, z, seat.x, seat.z);
    teacher.body.stand(STILL);
    yield* wait(2.4);
    fright.gloom.flicker(1);
    yield* wait(0.1);
    teacher.home(3);
    this.step = { do: 'write', seconds: 3 };
  }

  /** The projector and the lamp go off; only the marker is heard. */
  private *noLight(): Scene {
    const { fright, teacher } = this;
    fright.play('die', { gain: 0.8 });
    fright.gloom.to(0.025, 0.02, 0);
    fright.gloom.lamp.power = 0;
    fright.air(0.4, 1);
    teacher.write(9);
    yield* wait(1.2);
    fright.play('flicker');
    fright.air(1, 0);
    this.lit(0.15);
    teacher.write(2.5);
    this.step = { do: 'write', seconds: 2.5 };
  }

  /** Somebody from home calls, at the worst moment. */
  private rings(dt: number) {
    const { stage, ctx, teacher } = this;
    const played = this.length - this.left;
    if (
      !this.called &&
      !this.odd.busy &&
      played > this.callAt &&
      teacher.doing === 'write'
    ) {
      this.called = true;
      this.ring = 0;
      this.caller = CALLERS[Math.floor(ctx.random() * CALLERS.length)]!;
    }
    const pressed = ctx.input.consume('interact');
    if (this.ring < 0) return;
    const before = this.ring;
    this.ring += dt;
    if (!before || Math.floor(before / 0.65) !== Math.floor(this.ring / 0.65))
      stage.sound('phone-buzz', undefined, 0, 0, 0.9);
    if (pressed) {
      this.ring = -1;
      this.fright.play('key', { gain: 1.5 });
    } else if (this.ring > RING) {
      this.ring = -1;
      stage.talk.say(teacher.who.name, 'Whose phone is that?', 'top', 'shout');
      this.mind.alarm();
      this.decide(0);
    }
  }

  private pick(lines: readonly string[]) {
    return lines[Math.floor(this.ctx.random() * lines.length)]!;
  }

  // --------------------------------------------------------------- the end

  /** Everything is saved. The marker stops, and a last look comes. */
  private safe(dt: number) {
    const { teacher, watch, stage } = this;
    watch.wanted = false;
    if (this.t - dt <= 0.7 && this.t > 0.7) {
      this.stiff();
      teacher.look(LAST_LOOK + 2, 1.1, false);
    }
    if (this.t > 1 && this.t < LAST_LOOK + 1) heartbeat(96, 0.9);
    if (this.t > LAST_LOOK + 1) {
      heartbeat(0);
      stage.talk.say(teacher.who.name, '… Class over.', 'top');
      this.bell();
    }
  }
  private bell() {
    const { stage, fright, teacher, watch } = this;
    this.odd.cut();
    watch.wanted = false;
    this.ring = -1;
    heartbeat(0);
    stage.sound('bell', 0, 2.8, stage.room.depth, 0.6);
    lookTo({ edges: 0 }, 0.8);
    fright.gloom.lamp.power = 0;
    fright.gloom.to(1, 1, 1.2);
    if (teacher.doing !== 'look') teacher.look(9, 1, false);
    this.go('bell');
  }
  private finish() {
    if (this.page.complete) {
      reward({
        mission: 'sneakphone',
        points: 10,
        bombs: 1,
        text: 'Mission done: +1 bomb',
      });
      this.outcome = this.sum('All five courses are saved, and nobody knows');
    } else this.outcome = this.sum('The bell was faster');
  }
  private sum(summary: string): MiniGameResult {
    const { done } = this.page;
    return {
      summary,
      score: {
        saved: done,
        caught: this.caught,
        won: Number(this.page.complete),
      },
      details: [
        `Courses saved: ${done} of ${COURSES.length}`,
        `Caught: ${['never', 'once', 'twice'][this.caught] ?? `${this.caught} times`}`,
      ],
    };
  }

  // ----------------------------------------------------------- hand and camera

  private holdPhone(dt: number) {
    const k = this.phoneThere === undefined ? this.watch.phone : 1,
      up = k * k * (3 - 2 * k);
    const { tracks } = this.hand;
    const { scale } = this.you.solver;
    const row = tracks.handR[0]!;
    // From the lap, under the edge of the desk, to just above it.
    row[1] = (0.13 - 0.1 * up) / scale;
    row[2] = (0.6 + 0.315 * up + Math.sin(this.t * 1.7) * 0.002) / scale;
    row[3] = (-0.17 - 0.23 * up) / scale;
    const d = tracks.dir![0]!,
      f = tracks.face![0]!;
    d[1] = 0;
    d[2] = 0.25 + 0.55 * up;
    d[3] = -0.95 + 0.35 * up;
    f[1] = 0;
    f[2] = 0.95 - 0.35 * up;
    f[3] = 0.25 + 0.55 * up;
    this.you.look.set(this.seat.x, 1, this.seat.z - 3);
    const out = this.phoneThere ?? k > 0.02;
    this.phone.root.visible = out;
    if (out)
      this.phone.draw(dt, this.page, {
        left: this.left,
        holding: this.watch.wanted && this.watch.phone > 0.8,
        calling: this.ring >= 0 ? this.caller : undefined,
      });
    // Its light on the hand, the sleeve and the desk.
    if (this.scare && this.phase !== 'caught')
      this.fright.gloom.shine(
        this.seat.x + 0.03,
        1.02,
        this.seat.z - 0.37,
        this.seat.x + 0.05,
        0.92,
        this.seat.z + 0.3,
        0.85 * up,
        -0.1,
      );
  }

  private camera(dt: number) {
    const { stage, seat, watch, fright } = this;
    const { view } = stage;
    const { shot } = fright;
    if (shot.on) {
      fright.film(dt);
      this.you.root.visible = this.bodyThere;
      return;
    }
    this.you.root.visible = this.bodyThere && Math.abs(view.yaw) < 1.45;
    const k = watch.phone;
    // Down to the phone, but never so far that the teacher is lost behind the
    // signs at the top: that is where the danger comes from.
    const want = -0.03 - 0.14 * k;
    this.pitch += (want - this.pitch) * ease(9, dt);
    // A look over the shoulder takes the head along.
    const back = clamp((Math.abs(view.yaw) - 1.2) / 1.2, 0, 1);
    stage.film(
      dt,
      seat.x + Math.sign(view.yaw) * 0.12 * back,
      1.16 - 0.03 * k + 0.05 * back + Math.sin(this.t * 1.3) * 0.003,
      seat.z - 0.13 - 0.03 * k,
      view.yaw,
      clamp(this.pitch + view.pitch, -1.1, 0.5),
      54 + 8 * k,
    );
  }

  /** The player looks out of this head, so it is not drawn. */
  private noHead() {
    if (this.hideHead) return;
    const head = this.you.root.getObjectByName('head');
    if (!head) return;
    head.scale.setScalar(1e-3);
    this.hideHead = true;
  }

  // --------------------------------------------------------------------- hud

  private goal(): string {
    const { phase } = this;
    if (phase === 'caught')
      return this.caught < LIVES ? 'Do not move' : 'To the DC office';
    if (phase === 'safe') return 'All saved. Keep still until the bell';
    if (phase === 'bell') return 'The bell. It is over';
    if (this.ring >= 0) return 'Press E, or the whole class hears it';
    // The same words whatever the teacher does: only the ears know more.
    return 'Save the courses: hold Space. Listen.';
  }

  /** What a hand can do. Never a word about what the teacher does. */
  private keys(): ClassroomHud['keys'] {
    const { phase } = this;
    const look = { key: 'Mouse', label: 'look around' };
    if (phase === 'safe') return [look];
    if (phase === 'caught')
      return this.knows
        ? [{ key: this.caught < LIVES ? 'Space' : 'E', label: 'skip' }]
        : [];
    if (phase !== 'class') return [];
    if (this.ring >= 0)
      return [{ key: 'E', label: `silence ${this.caller}'s call` }];
    return [
      { key: 'Hold Space', label: 'save a course' },
      { key: 'Let go of Space', label: 'hide the phone' },
      ...(this.ctx.friends
        ? [{ key: 'F', label: 'ask the teacher: helps your friends' }]
        : []),
      look,
    ];
  }

  hud() {
    const { watch, stage, teacher, phase } = this;
    const live = phase === 'class' || phase === 'safe';
    const classroom: ClassroomHud = {
      chips: live
        ? [
            {
              label: 'Saved',
              value: `${this.page.done} of ${COURSES.length}`,
            },
            {
              label: 'Seen',
              value: '●'.repeat(this.caught) + '○'.repeat(LIVES - this.caught),
              hot: this.caught === LIVES - 1,
            },
          ]
        : [],
      clock: live
        ? {
            left: Math.max(0, this.left),
            total: this.length,
            label: 'until the bell',
          }
        : undefined,
      meters: [],
      eye: live ? watch.suspicion : undefined,
      captions: stage.talk.shown,
      toast: stage.talk.toast,
      keys: this.keys(),
      compact: true,
      state: [
        phase,
        teacher.who.id,
        teacher.doing,
        watch.wanted ? 'out' : 'hidden',
        watch.suspicion.toFixed(2),
        this.seen.toFixed(2),
        this.caught,
        this.page.done,
        phase === 'caught' ? this.scene : '',
      ].join('|'),
    };
    return {
      score: `${this.page.done} of ${COURSES.length} saved`,
      status: live ? `${Math.ceil(this.left)} s until the bell` : '',
      goal: this.goal(),
      help: 'Hold Space: phone out · let go: hidden · E: silence a call',
      classroom,
    };
  }

  result() {
    return this.outcome;
  }

  dispose() {
    // Who leaves in the middle of the last scene gets the letter as well.
    if (this.caught >= LIVES) this.notice();
    this.stage.dispose();
  }
}

/** Scenes this player has seen to the end; from then on a key skips them. */
const scenes = new Set<Told>();
/** The scene of the last first time. */
let before: Told | undefined;

export const startSneak = (ctx: MiniGameContext, mode: string): Session =>
  onStage(() => new SneakGame(ctx, mode));
