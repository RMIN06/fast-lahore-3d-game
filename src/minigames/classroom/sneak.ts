import { useAppStore } from '../../state/app-store';
import { dcNotice, reward, useConductStore } from '../../state/conduct-store';
import { clearFx, heartbeat, lookTo, mayScare } from '../../fx/screen';
import type { Athlete } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import { Blame } from './blame';
import type { Report } from './blame';
import { COURSES, Registration } from './courses';
import type { Arrow } from './courses';
import { Cunning, Rhythm, within } from './cunning';
import type { Move, Nature, Why } from './cunning';
import { Office, office, plainOffice } from './dc-scene';
import { Exposure, Watcher } from './exposure';
import { Fright } from './fright';
import type { Card, ClassroomHud } from './hud';
import { LIVES, newWatch, sight, tickWatch } from './mind';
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
import { STRICT, harder } from './strict';
import type { Strict } from './strict';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import type { Teacher, Tell } from './teachers';

// "Don't get caught": a silent class, one lamp over the board, and a page on
// the phone that closes with the bell. Hold to work, let go to hide, and answer
// the arrows of the page. The teacher bluffs, looks twice and learns when the
// phone comes out (cunning.ts); its light, a wrong key and the class
// representative give it away too (exposure.ts). What was noticed hardly goes
// away. The screen never tells when the teacher turns: one hears it. Every look
// has a sound before it, and after a catch a card tells what went wrong
// (blame.ts). What happens to somebody who is seen is told in scare.ts.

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
type Phase = 'wait' | 'class' | 'caught' | 'told' | 'safe' | 'bell';

/** Seconds after the sign until the shoe of a real turn is heard. */
export const SHOE = 0.12;
/** What was noticed goes away so slowly (share per s). */
const FORGETS = 0.012;
/** Only eyes can catch somebody; everything else stops short of it. */
const NEARLY = 0.88;
/** What the light, a wrong arrow, the CR and a friend add to the suspicion. */
const ADDS = { light: 0.2, noise: 0.07, cr: 0.3, friend: 0.25 } as const;
/** The card after a catch goes by itself, sooner among friends (s). */
const CARD = 12,
  CARD_FRIENDS = 6;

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
const KEYS_OF: readonly (readonly [Arrow, string, string])[] = [
  ['up', 'ArrowUp', 'KeyW'],
  ['right', 'ArrowRight', 'KeyD'],
  ['down', 'ArrowDown', 'KeyS'],
  ['left', 'ArrowLeft', 'KeyA'],
];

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

/** Who turns round: one or two rows in front, beside the line to the board. */
export function crSeat(own: Seat, others: readonly Seat[]): Seat | undefined {
  const cost = (s: Seat) => {
    const ahead = own.z - s.z;
    return (
      Math.abs(ahead - 1.5) +
      Math.abs(Math.abs(s.x - own.x) - 1.3) +
      (ahead < 0.5 ? 9 : 0)
    );
  };
  return others.length
    ? others.reduce((a, b) => (cost(b) < cost(a) ? b : a))
    : undefined;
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
  private mind: Cunning;
  private readonly strict: Strict;
  /** The first teacher: the class warns more often, and never for nothing. */
  private readonly calm: boolean;
  private readonly blame = new Blame();
  /** How each catch came about. */
  private readonly reports: Report[] = [];
  private readonly rhythm = new Rhythm();
  /** The phone has not been out since the teacher turned back. */
  private fresh = false;
  private exposure: Exposure;
  private readonly cr: Watcher;
  private readonly crAt: Seat | undefined;
  private crSaid = false;
  /** The shoe of a real turn is heard in so many seconds. */
  private shoeIn = Infinity;
  /** Seconds hidden while the teacher wrote. */
  private idle = 0;
  /** The mood of the room follows the suspicion in steps. */
  private mood = 0;
  /** The class stiffens at this turn. */
  private warned = false;
  /** The class stiffens for nothing in so many seconds. */
  private falseIn = Infinity;
  /** This walk: speed (m/s), and when and how long it stops on the way (s). */
  private readonly stride = { pace: 1, stopAt: Infinity, stop: 0 };
  /** The notice of the office has been written. */
  private noticed = false;
  private habits: Nature;
  private watch = newWatch();
  private step: Move | undefined;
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
    // Nobody coughs with another one's throat, but the times are the same.
    const strict = (this.strict = calm ? STRICT.khansi! : own);
    const who: Teacher = {
      ...base,
      name: own.name,
      talk: own.talk,
      look: own.look,
      habits: strict.nature,
    };
    this.length = this.left = strict.length;
    this.habits = strict.nature;
    this.exposure = new Exposure(strict.light);
    this.cr = new Watcher(
      strict.cr.every,
      strict.cr.stay,
      ctx.luck?.('cr') ?? ctx.random,
    );
    this.page = new Registration(
      1 + 0.6 * ((ctx.friends?.count ?? 1) - 1),
      strict.answer,
      ctx.random,
    );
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
    this.crAt = crSeat(seat, others);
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
    const dim = 1 - 0.3 * this.mood;
    gloom.to(
      (0.2 - this.caught * 0.045) * dim,
      (0.24 - this.caught * 0.05) * dim,
      seconds,
    );
    gloom.lamp.x = (board.x0 + board.x1) / 2;
    gloom.lamp.y = 2.75;
    gloom.lamp.z = 1.15;
    gloom.lamp.power = 0.62;
  }

  private plan() {
    // Friends all have the same teacher.
    const random = this.ctx.luck?.('teacher') ?? this.ctx.random;
    return new Cunning(this.habits, random);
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
    const { stage, victim, director, teacher } = this;
    this.caught += 1;
    this.reports.push(this.blame.report(teacher.who.name));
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
    for (const m of stage.mates) m.turn = 0;
    this.habits = harder(this.strict.nature, this.caught);
    this.mind = this.plan();
    this.falseIn = this.shoeIn = Infinity;
    this.watch = newWatch();
    // The teacher has not forgotten who it was.
    this.watch.suspicion = 0.2;
    this.exposure = new Exposure(this.strict.light);
    this.rhythm.forget();
    this.talkAt = 6;
    this.go('told');
  }

  /** The card has been read: the lesson goes on. */
  act(id: string) {
    if (id !== 'go' || this.phase !== 'told') return;
    this.step = { do: 'write', seconds: 4 };
    this.teacher.write(4);
    this.fresh = false;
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
      else if (this.phase === 'told') {
        const long = this.ctx.friends ? CARD_FRIENDS : CARD;
        // Space may still be held from the lesson; only a new press counts.
        if ((this.stage.space() && this.t > 0.6) || this.t > long)
          this.act('go');
      } else if (this.phase === 'bell' && this.t > 2.6) this.finish();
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
    this.blame.now += dt;
    // ---- the player's thumb
    const { input } = ctx;
    const hold =
      input.isHeld('jump') || input.isHeld('primary') || stage.held('Enter');
    if (hold !== watch.wanted) {
      watch.wanted = hold;
      this.fright.play('cloth', { gain: hold ? 0.7 : 0.9 });
      this.blame.hand(hold);
      if (hold) this.cameOut();
    }
    const event = page.update(
      dt,
      hold && watch.phone > 0.8 && this.ring < 0,
      this.arrow(),
    );
    if (event === 'key') this.fright.play('key');
    if (event === 'ask') this.fright.play('ask');
    if (event === 'right') this.fright.play('key', { gain: 1.8 });
    if (event === 'wrong') this.wrong();
    if (event === 'saved') {
      this.phone.saved();
      stage.sound('phone-tap', undefined, 0, 0, 0.5);
      stage.talk.cheer(`${COURSES[page.done - 1]!} saved`);
      this.facts.push(page.done - 1);
      if (page.complete) return this.allSaved();
    }
    // ---- the teacher
    this.outFor = watch.phone > 0.5 ? this.outFor + dt : 0;
    if (watch.phone < 0.1 && teacher.doing === 'write') this.idle += dt;
    teacher.keen = 0.5 + 0.45 * watch.suspicion;
    if (this.odd.busy) this.odd.update(dt);
    else {
      if (!this.step || teacher.done) this.decide(1 - this.left / this.length);
      this.strange();
    }
    if ((this.falseIn -= dt) <= 0) {
      this.falseIn = Infinity;
      this.stiff();
    }
    if ((this.shoeIn -= dt) <= 0) this.shoe();
    this.givenAway(dt);
    if (teacher.doing === 'write') {
      this.talkAt -= dt;
      if (this.talkAt <= 0) {
        this.talkAt = 9 + ctx.random() * 8;
        stage.talk.say(teacher.who.name, this.pick(teacher.who.talk));
      }
    }
    const far = Math.hypot(seat.x - teacher.x, seat.z - teacher.z);
    this.seen = sight(teacher.angleTo(seat.x, seat.z), far);
    const before = watch.suspicion;
    const over = tickWatch(watch, dt, this.seen, this.habits.eyes, FORGETS);
    if (watch.suspicion > before)
      this.blame.add('eyes', watch.suspicion - before);
    else if (before > 0) this.blame.fade(watch.suspicion / before);
    if (over) {
      this.wasCaught();
      return;
    }
    this.fear(dt);
    this.rings(dt);
  }

  /** The arrow that was pressed in this moment; the others are used up. */
  private arrow(): Arrow | undefined {
    let hit: Arrow | undefined;
    for (const [arrow, a, b] of KEYS_OF)
      if (this.stage.pressed(a, b)) hit = arrow;
    return hit;
  }

  /** A wrong arrow buzzes; a second one soon after is heard at the board. */
  private wrong() {
    const { stage, exposure } = this;
    this.phone.wrong();
    stage.sound('phone-buzz', undefined, 0, 0, 0.6);
    this.suspect('noise');
    if (exposure.clatter()) this.alarm('noise', 'What was that noise?');
  }

  /** The first time the phone comes out after the teacher has turned back. */
  private cameOut() {
    const { teacher, rhythm } = this;
    if (!this.fresh || teacher.doing !== 'write') return;
    this.fresh = false;
    rhythm.learn(teacher.t);
  }

  /** Something else than eyes has given the player away a little. */
  private suspect(source: keyof typeof ADDS) {
    const { watch, blame } = this;
    const to = Math.max(
      watch.suspicion,
      Math.min(NEARLY, watch.suspicion + ADDS[source]),
    );
    blame.add(source, to - watch.suspicion);
    watch.suspicion = to;
  }

  /** The teacher has noticed something: a look, right after its sound. */
  private alarm(why: Why, words: string) {
    const { teacher, stage } = this;
    if (
      this.odd.busy ||
      (teacher.doing !== 'write' && teacher.doing !== 'tell')
    )
      return;
    stage.talk.say(teacher.who.name, words, 'top', 'shout');
    this.mind.alarm(why);
    this.decide(1 - this.left / this.length);
  }

  /** The light of the phone, and the class representative. */
  private givenAway(dt: number) {
    const { stage, watch, seat, exposure, cr, crAt, teacher, fright } = this;
    const light = exposure.update(dt, watch.phone > 0.5);
    if (light === 'whisper') {
      fright.play('psst', {}, seat.x + this.side * -0.8, 1.1, seat.z);
      stage.talk.say(
        'Next to you',
        'Psst. Your light!',
        'left',
        'whisper',
        1.4,
      );
    } else if (light === 'light') {
      this.suspect('light');
      this.alarm('light', 'What is that light?');
    }
    if (!crAt) return;
    const mate = stage.mates.find((m) => m.seat === crAt);
    const side = stage.sideOf(crAt.x, crAt.z, seat.x, seat.z);
    if (!this.crSaid && this.length - this.left > 1.6) {
      this.crSaid = true;
      stage.talk.say('CR', 'Everybody is here, sir.', side, 'say', 2.6);
    }
    const what = cr.update(
      dt,
      teacher.doing === 'write' && !this.odd.busy,
      watch.phone,
    );
    if (what === 'creak') {
      fright.play('seat', {}, crAt.x, 0.5, crAt.z);
      if (deaf()) stage.talk.say('CR', '(a chair creaks)', side, 'sound', 1);
    } else if (what === 'tells') {
      this.suspect('cr');
      stage.talk.say('CR', 'Sir! Somebody has a phone!', side, 'shout', 2);
      this.alarm('cr', 'Where?');
    }
    if (!mate) return;
    mate.round = cr.state === 'round';
    if (mate.round) {
      mate.act = undefined;
      mate.turn = 0.2;
      mate.turnTo.set(seat.x, 1.1, seat.z);
    } else if (what === 'back' || what === 'tells') mate.turn = 0;
  }

  /** A real turn: the shoe is heard. */
  private shoe() {
    this.shoeIn = Infinity;
    const { teacher } = this;
    this.fright.play('shoe', { vital: true }, teacher.x, 0.05, teacher.z);
    if (deaf()) this.word('(a shoe turns)');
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
    this.falseIn = this.shoeIn = Infinity;
    this.step = { do: 'look', seconds: ASKED, quick: true };
    this.blame.look('question');
    teacher.look(ASKED, this.habits.turn, true);
  }
  forFriends() {
    return this.facts;
  }
  fromFriend(fact: number, name: string) {
    const { stage, page, teacher } = this;
    if (this.phase === 'safe' || this.phase === 'bell') return true;
    if (this.phase !== 'class') return fact >= 100;
    if (fact < 100) {
      // One registration for all: what you have typed counts for the next course.
      if (page.done > fact) return true;
      page.skipTo(fact + 1);
      stage.sound('phone-tap', undefined, 0, 0, 0.5);
      stage.talk.cheer(`${name}: ${COURSES[fact]!} saved`);
      if (page.complete) this.allSaved();
    } else if (fact < 200) {
      stage.talk.cheer(
        `${name} was caught! Now everybody is watched`,
        false,
        2.4,
      );
      this.suspect('friend');
      this.stiff();
    } else if (!this.odd.busy) {
      stage.talk.cheer(`${name} asks a question: now!`, true, 2);
      this.falseIn = this.shoeIn = Infinity;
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
    // The more was noticed, the quieter and the darker the room gets.
    const mood = Math.round(afraid * 8) / 8;
    if (mood !== this.mood && !this.odd.busy) {
      this.mood = mood;
      fright.air(1 - 0.75 * mood, 0.6 * mood);
      this.lit(0.8);
    }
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
    const { teacher, stage, ctx, habits, watch, blame, rhythm } = this;
    const { step: last } = this;
    let step = this.mind.next(progress, watch.suspicion);
    this.falseIn = this.shoeIn = Infinity;
    if (step.do === 'write' && (last?.do === 'look' || last?.do === 'walk')) {
      this.fresh = true;
      const { habit } = rhythm;
      if (habit !== undefined) {
        // Always at the same moment: this time somebody waits for it.
        rhythm.forget();
        this.mind.trap(habit);
        step = this.mind.next(progress);
      }
    }
    this.step = step;
    if (step.do === 'write') {
      teacher.write(step.seconds);
      if (!this.calm && step.seconds > 2.4 && ctx.random() < 1 / 6)
        this.falseIn = step.seconds * (0.3 + 0.3 * ctx.random());
    } else if (step.do === 'tell') {
      this.tell(step.tell, step.seconds, step.honest);
      // Not every turn is seen in the backs of the others.
      this.warned = step.honest && ctx.random() < (this.calm ? 0.75 : 0.4);
      if (this.warned) this.stiff();
    } else if (step.do === 'half') {
      blame.look('half');
      teacher.half(habits.turn, 1);
    } else if (step.do === 'walk') {
      blame.look('walk');
      this.walk();
    } else {
      blame.look(step.why ?? 'turn');
      if (this.warned) this.stiff();
      teacher.look(step.seconds, habits.turn, step.quick);
      if (ctx.random() < 0.4)
        stage.talk.say(teacher.who.name, this.pick(teacher.who.look));
    }
  }

  /**
   * The marker stops; the first teacher coughs. Only when a look follows, a
   * shoe turns right after it: who listens for the shoe knows a bluff.
   */
  private tell(tell: Tell, seconds: number, honest = true) {
    const { teacher, stage, fright } = this;
    const quiet = deaf();
    teacher.tell(tell, seconds);
    this.blame.sign(tell);
    fright.play('stop', { vital: true }, teacher.x, 1.5, 0.2);
    this.shoeIn = honest ? SHOE : Infinity;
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
    stride.pace = within(this.strict.pace, random);
    const stops = random() < 0.5;
    stride.stopAt = stops ? within([1.5, 5], random) : Infinity;
    stride.stop = within([1, 3], random);
    teacher.walk(seat.x, seat.z, within(this.strict.linger, random));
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
    this.blame.sign('lamp');
    fright.gloom.flicker(2);
    yield* wait(0.86);
    this.blame.look('wall');
    teacher.body.place(x, 0, z, Math.atan2(x - seat.x, z - seat.z));
    teacher.stay(x, z, seat.x, seat.z);
    teacher.body.stand(STILL);
    yield* wait(2.4);
    fright.gloom.flicker(1);
    yield* wait(0.1);
    teacher.home(3);
    this.fresh = true;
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
      this.alarm('call', 'Whose phone is that?');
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
      this.outcome = this.sum(
        this.caught
          ? 'All five courses are saved, after one warning'
          : 'All five courses are saved, and nobody knows',
      );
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
        ...this.reports.map((r, i) => `${i + 1}. ${r.short}`),
        ...(this.page.complete || this.caught >= LIVES
          ? this.reports.slice(-1).map((r) => r.hint)
          : [
              `Hidden while the teacher only wrote: ${Math.round(this.idle)} s`,
            ]),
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
        light: this.exposure.light,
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
    if (phase === 'told') return 'Read how you were seen';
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
      { key: 'Arrows', label: 'answer the page' },
      ...(this.ctx.friends
        ? [{ key: 'F', label: 'ask the teacher: helps your friends' }]
        : []),
      look,
    ];
  }

  /** After the first catch: what was heard, what the hand did, what to do. */
  private card(): Card {
    const { short, lines, hint } = this.reports[this.reports.length - 1]!;
    return {
      kicker: 'How you were seen',
      title: short,
      lines: [
        ...lines,
        ...(this.lost ? [`${this.lost} is gone from your list.`] : []),
        hint,
      ],
      actions: [{ id: 'go', label: 'Back to class', key: 'Space' }],
    };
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
      card: phase === 'told' ? this.card() : undefined,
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
      help: 'Hold Space: phone out · let go: hidden · arrows: answer the page · E: silence a call',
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
