import { dcNotice, reward } from '../../state/conduct-store';
import { clearFx, heartbeat, lookTo, mayScare } from '../../fx/screen';
import type { Athlete } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import { COURSES, Registration } from './courses';
import { Fright } from './fright';
import type { ClassroomHud } from './hud';
import { LIVES, Mind, newWatch, sight, tickWatch } from './mind';
import type { Step } from './mind';
import { ownDesk } from './own-desk';
import { PhoneProp } from './phone';
import { playerStance } from './poses';
import { fillSeats } from './room';
import type { Classroom, Seat } from './room';
import { first, plain, second, third } from './scare';
import type { Victim } from './scare';
import { Director } from './script';
import { ClassStage, clamp, ease, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import type { Habits, Teacher } from './teachers';

// "Don't get caught": a silent class, one lamp over the board, and a page on
// the phone that closes with the bell. Hold to work, let go to hide. What
// happens to somebody who is seen is told in scare.ts.

export const CLASS_SECONDS = 108;
/** The strictest teacher leaves less time to work, so the class is longer. */
const LONG_CLASS = 128;
const CALLERS = ['Ammi', 'Abbu', 'Chachu'];
/** A phone that rings this long is heard at the board (s). */
const RING = 3;
/** The lesson after the last course is safe: one long look, then the bell. */
const LAST_LOOK = 3.4;

type Phase = 'wait' | 'class' | 'caught' | 'safe' | 'bell';

/** The same people as in the other games, but nobody laughs in this class. */
const STRICT: Record<
  string,
  { name: string; walk: number; talk: string[]; look: string[] }
> = {
  khansi: {
    name: 'Sir Khamosh',
    walk: 0.3,
    talk: ['Write this down.', 'Nobody speaks.', 'The next line.'],
    look: ['Quiet.', 'I am listening.'],
  },
  achanak: {
    name: "Ma'am Saaya",
    walk: 0.36,
    talk: ['Copy this.', 'Not a sound.', 'One more line.'],
    look: ['Eyes on the board.', 'I hear something.'],
  },
  radar: {
    name: 'Sir Nazar',
    walk: 0.42,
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

export class SneakGame implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly stage: ClassStage;
  private readonly fright: Fright;
  private readonly director = new Director();
  private readonly you: Athlete;
  private readonly hand = playerStance();
  private readonly phone: PhoneProp;
  private readonly seat: Seat;
  private readonly teacher: TeacherActor;
  private readonly victim: Victim;
  readonly page = new Registration();
  private mind: Mind;
  private habits: Habits;
  private watch = newWatch();
  private step: Step | undefined;
  private phase: Phase = 'wait';
  /** In this phase (s). */
  private t = 0;
  private readonly length: number;
  private left: number;
  private caught = 0;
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
    const id =
      mode === 'day'
        ? stage.avatar.body === 'female'
          ? 'achanak'
          : 'khansi'
        : mode;
    const base = TEACHERS.find((t) => t.id === id) ?? TEACHERS[0]!;
    const own = STRICT[base.id]!;
    const who: Teacher = {
      ...base,
      name: own.name,
      talk: own.talk,
      look: own.look,
      habits: { ...base.habits, walk: own.walk },
    };
    this.length = this.left = id === 'radar' ? LONG_CLASS : CLASS_SECONDS;
    this.habits = who.habits;
    this.mind = new Mind(this.habits, ctx.random);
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
    this.callAt = 24 + ctx.random() * 22;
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
      notice: () => dcNotice('Used the phone in class three times'),
      lit: () => this.lit(0.4),
    };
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

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.stage.forget();
  }

  // ------------------------------------------------------------------ caught

  private wasCaught() {
    const { stage, victim, director } = this;
    this.caught += 1;
    this.lost = this.page.done ? COURSES[this.page.done - 1] : undefined;
    this.page.lose();
    this.watch.wanted = false;
    this.ring = -1;
    stage.talk.clear();
    this.go('caught');
    const last = this.caught >= LIVES;
    const scene = !this.scare
      ? plain(
          victim,
          ['Give me that. Once.', 'Again. No third time.', 'Enough. Out.'][
            Math.min(this.caught, 3) - 1
          ]!,
          last,
        )
      : this.caught === 1
        ? first(victim)
        : last
          ? third(victim)
          : second(victim);
    this.phoneThere = true;
    director.play(scene, () => this.after(last));
  }

  private after(last: boolean) {
    const { stage, fright } = this;
    this.phoneThere = undefined;
    this.bodyThere = true;
    fright.shot.on = false;
    if (last) {
      if (this.scare) lookTo({ black: 1 }, 0.3);
      this.outcome = this.sum('Sent out of the class');
      return;
    }
    this.lit(0.4);
    if (this.lost) stage.talk.cheer(`${this.lost} is gone`, false, 2.4);
    for (const m of stage.mates) m.turn = 0;
    this.habits = harder(this.teacher.who.habits, this.caught);
    this.mind = new Mind(this.habits, this.ctx.random);
    this.watch = newWatch();
    this.step = { do: 'write', seconds: 4 };
    this.talkAt = 6;
    this.go('class');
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
      director.update(dt);
      const known = this.caught < LIVES && scenes.has(this.caught);
      if (this.phase === 'caught' && known && this.t > 1 && stage.space())
        this.skip();
      if (this.phase !== 'caught') scenes.add(this.caught);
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
      if (page.complete) {
        this.go('safe');
        return;
      }
    }
    // ---- the teacher
    if (!this.step || teacher.done) this.decide(1 - this.left / this.length);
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
    this.fear(dt, far);
    this.rings(dt);
  }

  /** Breath and heart: how near the danger is. */
  private fear(dt: number, far: number) {
    const { watch, teacher, fright } = this;
    const close =
      teacher.doing === 'walk' ? clamp(1 - (far - 0.8) / 4, 0, 1) : 0;
    const afraid = Math.max(watch.suspicion, close * 0.8);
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
    if (step.do === 'write') teacher.write(step.seconds);
    else if (step.do === 'tell') {
      teacher.tell(step.tell, step.seconds);
      if (step.honest) this.stiff();
    } else if (step.do === 'half') teacher.half(habits.turn);
    else if (step.do === 'walk') {
      this.stiff();
      teacher.walk(this.seat.x, this.seat.z, 2.2 + ctx.random() * 2.2);
    } else {
      this.stiff();
      teacher.look(step.seconds, habits.turn, step.quick);
      if (ctx.random() < 0.4)
        stage.talk.say(teacher.who.name, this.pick(teacher.who.look));
    }
  }

  /** The people around stop writing and look straight ahead: a warning. */
  private stiff() {
    const { stage, seat } = this;
    for (const m of stage.mates) {
      m.act = undefined;
      m.turn = 2.6 + m.habit;
      m.turnTo.set(m.seat.x, 1.15, m.seat.z - 3);
    }
    this.fright.play('cloth', { gain: 0.8 }, seat.x + 0.7, 1, seat.z - 0.2);
  }

  /** Somebody from home calls, at the worst moment. */
  private rings(dt: number) {
    const { stage, ctx, teacher } = this;
    const played = this.length - this.left;
    if (!this.called && played > this.callAt && teacher.doing === 'write') {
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
    const { phase, teacher, page, watch } = this;
    if (phase === 'caught') return 'Do not move';
    if (phase === 'safe') return 'All saved. Keep still until the bell';
    if (phase === 'bell') return 'The bell. It is over';
    if (this.ring >= 0) return 'Press E, or the whole class hears it';
    if (teacher.doing === 'walk')
      return watch.wanted ? 'Steps! Let go' : 'Steps. Keep the phone hidden';
    if (teacher.facing || teacher.doing === 'look' || teacher.doing === 'half')
      return watch.wanted ? 'Let go! Now!' : 'Wait until the teacher writes';
    return `Hold Space to save your courses: ${page.done} of ${COURSES.length}`;
  }

  /** What a hand can do now; while the teacher looks, nothing tempts it. */
  private keys(): ClassroomHud['keys'] {
    const { phase, watch, teacher } = this;
    const look = { key: 'Mouse', label: 'look around' };
    if (phase === 'safe') return [look];
    if (phase === 'caught')
      return this.caught < LIVES && scenes.has(this.caught)
        ? [{ key: 'Space', label: 'skip' }]
        : [];
    if (phase !== 'class') return [];
    if (this.ring >= 0)
      return [{ key: 'E', label: `silence ${this.caller}'s call` }];
    if (watch.wanted)
      return [{ key: 'Let go of Space', label: 'hide the phone' }, look];
    return teacher.facing || ['look', 'half', 'walk'].includes(teacher.doing)
      ? [look]
      : [{ key: 'Hold Space', label: 'save a course' }, look];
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
              label: 'Warnings',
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
      meters: live
        ? [
            {
              id: 'suspicion',
              label: 'Noticed',
              value: watch.suspicion,
              tone: 'danger',
            },
          ]
        : [],
      captions: stage.talk.shown,
      toast: stage.talk.toast,
      keys: this.keys(),
      compact: true,
      watched: live && watch.phone > 0.15 ? Math.min(1, this.seen) : 0,
      state: [
        phase,
        teacher.who.id,
        teacher.doing,
        watch.wanted ? 'out' : 'hidden',
        watch.suspicion.toFixed(2),
        this.seen.toFixed(2),
        this.caught,
        this.page.done,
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
    this.stage.dispose();
  }
}

/** Scenes this player has seen to the end; from then on Space skips them. */
const scenes = new Set<number>();

export const startSneak = (ctx: MiniGameContext, mode: string): Session =>
  onStage(() => new SneakGame(ctx, mode));
