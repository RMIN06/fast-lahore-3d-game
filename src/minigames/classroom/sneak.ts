import { prefersStill } from '../../ui/motion';
import type { Athlete } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import type { Card, ClassroomHud } from './hud';
import {
  LIVES,
  KEPT,
  Mind,
  NERVE_STEP,
  NERVE_TOP,
  nerve,
  newWatch,
  sight,
  starsFor,
  tickWatch,
} from './mind';
import type { Step } from './mind';
import { Parathas, worth } from './parathas';
import { PhoneProp } from './phone';
import {
  GIGGLE,
  RAISE,
  SIT_BORED,
  SIT_LISTEN,
  playerStance,
  whisper,
} from './poses';
import { ownDesk } from './own-desk';
import { fillSeats, neighbours, pickSeat } from './room';
import type { Seat } from './room';
import { ClassStage, clamp, ease, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import type { Teacher } from './teachers';

// "Don't get caught": a class seen from the player's own chair, a phone in the
// lap with a small game that is hard to put down, and a teacher who turns.

export const CLASS_SECONDS = 70;
/** Points for one, two and three stars, by class. */
export const GOALS: Record<string, readonly [number, number, number]> = {
  khansi: [40, 90, 150],
  achanak: [35, 80, 135],
  radar: [30, 70, 120],
};
const CALLERS = ['Ammi', 'Ammi', 'Abbu', 'Chachu'];
/** A phone that rings this long is heard at the board (s). */
const RING = 2.6;

type Phase = 'intro' | 'class' | 'caught' | 'bell' | 'report' | 'end';

interface Friend {
  body: Athlete;
  name: string;
  seat: Seat;
}
interface Tally {
  teacher: Teacher;
  points: number;
  stars: number;
  caught: number;
  best: number;
  taken: boolean;
}

// "@" becomes Sir or Ma'am.
const HONEST = [
  'Chhupa lo! @!',
  'Phone! Phone!',
  'Hide it, now!',
  '@ dekh lenge!',
];
const FALSE_ALARM = ['@! @! Hide it!', 'Chhupa! Chhupa!', 'Look out, @!'];
const CLEAR = ['Clear hai.', 'Okay, go on.', 'Safe.'];
const TELL_TALE = [
  '@! Somebody is playing!',
  '@, I can hear parathas!',
  '@, look behind me!',
];

export class SneakGame implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly stage: ClassStage;
  private readonly you: Athlete;
  private readonly hand = playerStance();
  private readonly phone: PhoneProp;
  private readonly seat: Seat;
  private readonly warner: Friend | undefined;
  private readonly joker: Friend | undefined;
  private readonly teller: Friend | undefined;
  private readonly plan: Teacher[];
  private readonly tallies: Tally[] = [];
  private teacher!: TeacherActor;
  private readonly actors = new Map<string, TeacherActor>();
  private mind!: Mind;
  private game!: Parathas;
  private watch = newWatch();
  private step: Step | undefined;
  private phase: Phase = 'intro';
  private at = 0;
  /** In this phase (s). */
  private t = 0;
  private left = CLASS_SECONDS;
  private points = 0;
  private caught = 0;
  private best = 0;
  private out = 0;
  private seen = 0;
  private outcome: MiniGameResult | undefined;
  private ring = -1;
  private caller = '';
  private callAt = 0;
  private callHeard = false;
  private jokeAt = 0;
  private jokeOn = 0;
  private tellAt = 0;
  private telling = 0;
  private talkAt = 0;
  private shake = 0;
  private hideHead = false;
  private pitch = -0.1;
  private hidden = 0;
  private readonly still = typeof window !== 'undefined' && prefersStill();

  constructor(
    private readonly ctx: MiniGameContext,
    mode: string,
  ) {
    this.stage = new ClassStage(ctx);
    const { stage } = this;
    const { room } = stage;
    this.plan =
      mode === 'day'
        ? [...TEACHERS]
        : TEACHERS.filter((t) => t.id === mode).slice(0, 1);
    this.seat = pickSeat(room, stage.ownSeat?.id);
    const { seat } = this;
    this.you = stage.athlete(
      'you',
      'male',
      stage.avatar.outfitColor,
      this.hand,
      {
        you: true,
      },
    );
    this.you.place(seat.x, 0, seat.z, 0);
    this.phone = new PhoneProp(stage);
    this.you.holdThing(this.phone.root);

    const near = neighbours(room, seat);
    const close = (s: Seat | undefined) =>
      s && Math.abs(s.x - seat.x) < 1.6 ? s : undefined;
    this.warner = this.friend(
      close(near.right) ?? near.back,
      'Bilal',
      'male',
      '#4d6b57',
      true,
    );
    this.joker = this.friend(
      close(near.left),
      'Tipu',
      'male',
      '#c77b3b',
      false,
    );
    const front = room.seats
      .filter(
        (s) =>
          s.row < seat.row &&
          Math.abs(s.x - seat.x) > 1.3 &&
          Math.abs(s.x - seat.x) < 3.4 &&
          s.x < seat.x,
      )
      .sort(
        (a, b) =>
          b.row - a.row || Math.abs(a.x - seat.x) - Math.abs(b.x - seat.x),
      )[0];
    this.teller = this.friend(front, 'Maham', 'female', '#a34d62', true);
    const taken = [this.warner, this.joker, this.teller].flatMap((f) =>
      f ? [f.seat] : [],
    );
    stage.work = 'write';
    const others = fillSeats(room, seat, 22, room.spaceId, taken);
    stage.fill(others);
    stage.bring([...others, ...taken]);
    ownDesk(stage, seat);
    this.enter(0);
  }

  private friend(
    seat: Seat | undefined,
    name: string,
    body: 'male' | 'female',
    shirt: string,
    listens: boolean,
  ): Friend | undefined {
    if (!seat) return undefined;
    const a = this.stage.athlete(
      `friend:${name}`,
      body,
      shirt,
      listens ? SIT_LISTEN : SIT_BORED,
    );
    a.place(seat.x, 0, seat.z, 0);
    return { body: a, name, seat };
  }

  // -------------------------------------------------------------- the classes

  /** The next teacher comes in; the class waits behind the card. */
  private enter(index: number) {
    const { stage, ctx } = this;
    this.at = index;
    const who = this.plan[index]!;
    for (const a of this.actors.values()) {
      a.body.root.visible = false;
      a.board.mesh.visible = false;
    }
    let actor = this.actors.get(who.id);
    if (!actor) {
      actor = new TeacherActor(stage, who, ctx.random);
      actor.board.fill(1);
      this.actors.set(who.id, actor);
    }
    actor.body.root.visible = actor.board.mesh.visible = true;
    this.teacher = actor;
    actor.write(Infinity);
    this.mind = new Mind(who.habits, ctx.luck?.('teacher') ?? ctx.random);
    this.game = new Parathas(ctx.luck?.('parathas') ?? ctx.random);
    this.watch = newWatch();
    this.step = undefined;
    this.left = CLASS_SECONDS;
    this.points = this.caught = this.best = 0;
    this.out = this.seen = 0;
    this.ring = -1;
    this.callAt = 18 + ctx.random() * 34;
    this.callHeard = false;
    this.jokeAt = 12 + ctx.random() * 10;
    this.tellAt = 26 + ctx.random() * 14;
    this.telling = 0;
    this.talkAt = 2.5;
    stage.talk.clear();
    this.go('intro');
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.stage.forget();
  }

  private begin() {
    this.go('class');
    this.stage.sound('ui-confirm');
    this.take(true);
  }

  private take(out: boolean) {
    if (this.watch.wanted === out) return;
    this.watch.wanted = out;
    this.stage.sound(out ? 'phone-open' : 'phone-close', undefined, 0, 0, 0.35);
    if (!out) {
      this.hidden = 0;
      // The joker enjoys a player who believed.
      if (this.jokeOn > 0) {
        this.jokeOn = 0;
        this.joker?.body.play(GIGGLE);
        this.stage.talk.say('Tipu', 'Hahaha, got you!', 'left', 'whisper');
      }
    }
  }

  private side(f: { x: number; z: number }) {
    return this.stage.sideOf(f.x, f.z, this.seat.x, this.seat.z);
  }

  private wasCaught() {
    const { stage, teacher, seat } = this;
    this.caught += 1;
    const scolds = teacher.who.scold[Math.min(this.caught, LIVES) - 1]!;
    this.points = Math.round(this.points * KEPT);
    this.take(false);
    this.ring = -1;
    this.telling = this.jokeOn = 0;
    this.shake = 1;
    teacher.scold(seat.x, seat.z, 3.8, this.caught > 1);
    stage.sound('desk-slap');
    stage.talk.clear();
    stage.talk.say(teacher.who.name, this.pick(scolds), 'top', 'shout', 3.7);
    stage.talk.cheer('Caught!', false, 1.6);
    this.joker?.body.play(GIGGLE);
    stage.attention.set(seat.x, 1.1, seat.z);
    stage.glance(0.9, seat.x, 1.1, seat.z, 3.4);
    this.go('caught');
  }

  private afterScold() {
    if (this.caught >= LIVES) return this.finish(true);
    this.watch.suspicion = 0.25;
    this.teacher.write(3.5);
    this.step = { do: 'write', seconds: 3.5 };
    this.go('class');
  }

  private finish(taken: boolean) {
    const { teacher, points, caught, best } = this;
    this.tallies[this.at] = {
      teacher: teacher.who,
      points,
      caught,
      best,
      taken,
      // Nobody gets a good mark for a class they were sent out of.
      stars: Math.min(taken ? 1 : 3, starsFor(points, GOALS[teacher.who.id]!)),
    };
    this.take(false);
    this.ring = -1;
    if (!taken) {
      this.stage.sound('bell', 0, 2.8, this.stage.room.depth, 0.5);
      this.stage.talk.clear();
      this.stage.talk.say(
        teacher.who.name,
        'That is all for today. Go!',
        'top',
      );
      teacher.look(9, 1, false);
    }
    this.go('bell');
  }

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    const { stage, teacher, seat } = this;
    this.t += dt;
    if (this.phase === 'class') this.lesson(dt);
    else {
      tickWatch(this.watch, dt, 0, 0);
      if (this.phase === 'caught' && teacher.done) this.afterScold();
      else if (
        this.phase === 'bell' &&
        this.t > (this.tallies[this.at]!.taken ? 0.6 : 2.2)
      )
        this.go(this.at + 1 < this.plan.length ? 'report' : 'end');
      else if (this.cardOpen && this.t > 0.5) this.cardKeys();
    }
    this.teacher.update(dt, seat.x, seat.z);
    if (this.phase !== 'caught') {
      const writes = this.teacher.doing === 'write';
      stage.attention.set(
        writes ? this.teacher.board.pen.x : this.teacher.x,
        writes ? this.teacher.board.pen.y : 1.5,
        writes ? 0.15 : this.teacher.z,
      );
    }
    this.friends();
    this.holdPhone(dt);
    this.camera(dt);
    stage.update(dt);
    this.noHead();
  }

  private lesson(dt: number) {
    const { stage, ctx, teacher, watch, seat } = this;
    const { habits } = teacher.who;
    this.left -= dt;
    if (this.left <= 0) return this.finish(false);

    // ---- the player's hands
    if (
      ctx.input.consume('secondary') ||
      stage.pressed('KeyS', 'ArrowDown', 'ShiftLeft', 'ShiftRight')
    )
      this.take(!watch.wanted);
    if (stage.pressed('KeyW', 'ArrowUp')) this.take(true);
    const drop = stage.strike();
    const { game } = this;
    if (watch.phone > 0.6) {
      // It falls from where it was at the moment of the press.
      const before = drop ? Math.max(0, dt - drop.ago) : 0;
      if (before) game.update(before);
      if (drop && this.ring < 0) this.dropOne();
      game.update(dt - before);
      this.out += dt;
    } else {
      this.out = 0;
      this.hidden += dt;
      if (drop) stage.sound('ui-error', undefined, 0, 0, 0.3);
    }

    // ---- the teacher
    if (!this.step || teacher.done) this.decide(1 - this.left / CLASS_SECONDS);
    if (teacher.doing === 'write') {
      this.talkAt -= dt;
      if (this.talkAt <= 0) {
        this.talkAt = 6 + ctx.random() * 6;
        const { talk } = teacher.who;
        stage.talk.say(teacher.who.name, this.pick(talk));
      }
    }
    const dx = seat.x - teacher.x,
      dz = seat.z - teacher.z;
    this.seen = sight(teacher.angleTo(seat.x, seat.z), Math.hypot(dx, dz));
    const before = watch.suspicion;
    if (tickWatch(watch, dt, this.seen, habits.eyes)) return this.wasCaught();
    if (before < 0.5 && watch.suspicion >= 0.5)
      stage.sound('your-turn', undefined, 0, 0, 0.5);

    this.trouble(dt);
  }

  private dropOne() {
    const { game, stage } = this;
    const d = game.drop();
    if (!d) return;
    const points = worth(d, game.streak) * nerve(this.out);
    this.points += points;
    this.best = Math.max(this.best, game.best);
    this.phone.landed(game, d, points);
    stage.sound(
      d === 'miss'
        ? 'phone-miss'
        : d === 'perfect'
          ? 'phone-sizzle'
          : 'phone-tap',
      undefined,
      0,
      0,
      0.4,
    );
  }

  private decide(progress: number) {
    const { teacher, stage, ctx } = this;
    const { habits, look } = teacher.who;
    const step = (this.step = this.mind.next(progress));
    if (step.do === 'write') teacher.write(step.seconds);
    else if (step.do === 'tell') {
      teacher.tell(step.tell, step.seconds);
      // The warner sees a turn coming, but does not always speak up.
      if (step.honest && ctx.random() < 0.45) this.whisper(this.warner, HONEST);
    } else if (step.do === 'half') teacher.half(habits.turn);
    else if (step.do === 'walk') {
      teacher.walk(this.seat.x, this.seat.z);
      stage.talk.say(teacher.who.name, 'Let me see your notebooks…');
      this.whisper(this.warner, HONEST);
    } else {
      teacher.look(step.seconds, habits.turn, step.quick);
      if (ctx.random() < 0.6) stage.talk.say(teacher.who.name, this.pick(look));
    }
    if (
      step.do === 'write' &&
      this.hidden > 1 &&
      !this.watch.wanted &&
      ctx.random() < 0.6
    )
      this.whisper(this.warner, CLEAR);
  }

  /** One of some lines, with the right word for this teacher. */
  private pick(lines: readonly string[]) {
    const line = lines[Math.floor(this.ctx.random() * lines.length)]!;
    return line.replaceAll(
      '@',
      this.teacher.who.body === 'male' ? 'Sir' : "Ma'am",
    );
  }
  private whisper(f: Friend | undefined, lines: readonly string[]) {
    if (!f) return;
    const left = f.seat.x > this.seat.x;
    f.body.play(whisper(left ? -1 : 1));
    this.stage.talk.say(f.name, this.pick(lines), this.side(f.seat), 'whisper');
    this.stage.sound('whisper', f.seat.x, 1.1, f.seat.z, 0.8);
  }

  /** Calls from home, a joker and somebody who tells on you. */
  private trouble(dt: number) {
    const { stage, ctx, teacher, watch } = this;
    const played = CLASS_SECONDS - this.left;
    const busy = teacher.doing !== 'write';
    // ---- the phone rings
    if (this.ring < 0 && !this.callHeard && played > this.callAt && !busy) {
      this.callHeard = true;
      this.ring = 0;
      this.caller = CALLERS[Math.floor(ctx.random() * CALLERS.length)]!;
    }
    if (this.ring >= 0) {
      const before = this.ring;
      this.ring += dt;
      if (Math.floor(before / 0.65) !== Math.floor(this.ring / 0.65) || !before)
        stage.sound('phone-buzz', undefined, 0, 0, 0.6);
      if (ctx.input.consume('interact')) {
        this.ring = -1;
        stage.sound('ui-back', undefined, 0, 0, 0.5);
        stage.talk.cheer(`${this.caller} later!`);
      } else if (this.ring > RING) {
        this.ring = -1;
        stage.talk.say(
          teacher.who.name,
          'WHOSE phone is that?!',
          'top',
          'shout',
        );
        this.alarm();
      }
    } else ctx.input.consume('interact');
    // ---- the joker
    this.jokeOn = Math.max(0, this.jokeOn - dt);
    if (this.joker && played > this.jokeAt && !busy && watch.phone > 0.9) {
      this.jokeAt = played + 19 + ctx.random() * 12;
      this.jokeOn = 1.3;
      this.whisper(this.joker, FALSE_ALARM);
    }
    // ---- the one who tells
    if (this.telling > 0) {
      this.telling -= dt;
      if (this.telling <= 0) this.alarm();
    } else if (
      this.teller &&
      played > this.tellAt &&
      !busy &&
      this.out > 4 &&
      this.mind.looks > 1
    ) {
      this.tellAt = played + 24 + ctx.random() * 12;
      this.telling = 1.7;
      const { body, name, seat } = this.teller;
      body.play(RAISE);
      stage.talk.say(name, this.pick(TELL_TALE), this.side(seat));
    }
  }

  private alarm() {
    this.mind.alarm();
    this.decide(0);
  }

  /** Friends look at the board, at the phone, or at whoever is in trouble. */
  private friends() {
    const { stage, seat, teacher } = this;
    for (const f of [this.warner, this.joker, this.teller]) {
      if (!f) continue;
      const curious =
        f !== this.teller && this.watch.phone > 0.5 && !teacher.facing;
      if (this.phase === 'caught' || (f.body.busy && f !== this.teller))
        f.body.look.set(seat.x, 1.12, seat.z - 0.1);
      else if (curious && Math.sin(this.t * 0.9 + f.seat.x) > 0.2)
        f.body.look.set(seat.x, 0.95, seat.z - 0.4);
      else f.body.look.copy(stage.attention);
    }
  }

  // ----------------------------------------------------------- hand and camera

  private holdPhone(dt: number) {
    const k = this.watch.phone,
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
    this.phone.root.visible = k > 0.02;
    if (k > 0.05)
      this.phone.draw(dt, this.game, {
        points: this.points,
        nerve: nerve(this.out),
        toNext:
          nerve(this.out) >= NERVE_TOP
            ? 1
            : (this.out % NERVE_STEP) / NERVE_STEP,
        calling: this.ring >= 0 ? this.caller : undefined,
      });
  }

  private camera(dt: number) {
    const { stage, seat, watch } = this;
    const { view } = stage;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const k = watch.phone;
    // Without the mouse the eyes go where they are needed.
    const want = -0.03 - 0.25 * k;
    this.pitch += (want - this.pitch) * ease(9, dt);
    const s = this.shake * this.shake * 0.02;
    const still = this.still;
    stage.film(
      dt,
      seat.x,
      1.15 - 0.03 * k + (still ? 0 : Math.sin(this.t * 47) * s),
      seat.z - 0.13 - 0.03 * k,
      view.yaw + (still ? 0 : Math.sin(this.t * 39) * s),
      clamp(this.pitch + view.pitch, -1.1, 0.5),
      // Closer to the teacher while there is nothing to do but watch.
      52 + 7 * k,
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

  private get cardOpen() {
    return (
      this.phase === 'intro' || this.phase === 'report' || this.phase === 'end'
    );
  }
  private cardKeys() {
    const { input } = this.ctx;
    const card = this.card()!;
    const first =
      this.stage.space() ||
      input.consume('primary') ||
      input.consume('choice1') ||
      this.stage.pressed('Enter');
    if (first) this.act(card.actions[0]!.id);
    else if (input.consume('choice2') && card.actions[1])
      this.act(card.actions[1].id);
  }

  act(id: string) {
    if (!this.cardOpen) return;
    if (id === 'go') this.begin();
    else if (id === 'next') this.enter(this.at + 1);
    else if (id === 'again') {
      this.tallies.length = 0;
      this.enter(0);
    } else if (id === 'leave') this.outcome = this.sum();
  }

  private sum(): MiniGameResult {
    const points = this.tallies.reduce((n, t) => n + t.points, 0),
      stars = this.tallies.reduce((n, t) => n + t.stars, 0),
      caught = this.tallies.reduce((n, t) => n + t.caught, 0);
    return {
      summary: `${points} points, ${stars} of ${this.plan.length * 3} stars, caught ${caught === 1 ? 'once' : `${caught} times`}`,
      score: { points, stars, caught },
    };
  }

  private card(): Card | undefined {
    const { who } = this.teacher;
    if (this.phase === 'intro')
      return {
        kicker:
          this.plan.length > 1
            ? `Class ${this.at + 1} of ${this.plan.length} · ${who.subject}`
            : who.subject,
        title: who.name,
        lines: [
          who.tip,
          this.at === 0
            ? 'Stack parathas on your phone. The longer it stays out, the more each one is worth. Hide it before the teacher sees you!'
            : 'Same phone, sharper eyes. Good luck.',
        ],
        keys: [
          { key: 'Space', label: 'drop a paratha' },
          { key: 'S', label: 'hide / take out the phone' },
          { key: 'E', label: 'reject a call' },
        ],
        actions: [{ id: 'go', label: 'Sit down and play', key: 'Space' }],
      };
    const t = this.tallies[this.at];
    if (this.phase === 'report' && t)
      return {
        kicker: `Class ${this.at + 1} of ${this.plan.length} is over`,
        title: verdict(t),
        lines: [`${t.points} points in ${t.teacher.name}'s class.`],
        stars: t.stars,
        stats: [
          { label: 'Points', value: String(t.points) },
          { label: 'Highest pile', value: String(t.best) },
          { label: 'Caught', value: String(t.caught) },
        ],
        actions: [
          {
            id: 'next',
            label: `Next: ${this.plan[this.at + 1]!.name}`,
            key: 'Space',
          },
        ],
      };
    if (this.phase === 'end' && t) {
      const { score } = this.sum();
      const all = this.plan.length > 1;
      return {
        kicker: all ? 'The day is over' : `${t.teacher.name}'s class is over`,
        title: all ? dayTitle(score.stars!, score.caught!) : verdict(t),
        lines: all
          ? this.tallies.map(
              (x) =>
                `${x.teacher.name}: ${x.points} points, ${'★'.repeat(x.stars)}${'☆'.repeat(3 - x.stars)}`,
            )
          : [`Three stars need ${GOALS[t.teacher.id]![2]} points.`],
        stars: all ? Math.floor(score.stars! / 3) : t.stars,
        stats: [
          { label: 'Points', value: String(score.points) },
          {
            label: 'Highest pile',
            value: String(Math.max(...this.tallies.map((x) => x.best))),
          },
          { label: 'Caught', value: String(score.caught) },
        ],
        actions: [
          { id: 'again', label: 'Play again', key: 'Space' },
          { id: 'leave', label: 'Leave the class', key: '2' },
        ],
      };
    }
    return undefined;
  }

  hud() {
    const { watch, stage, teacher, phase } = this;
    const live = phase === 'class' || phase === 'caught';
    const goals = GOALS[teacher.who.id]!;
    const next = goals.find((g) => this.points < g);
    const classroom: ClassroomHud = {
      chips: live
        ? [
            { label: 'Points', value: String(this.points) },
            {
              label: next ? 'Next star' : 'Stars',
              value: next ? String(next) : '★★★',
            },
            {
              label: 'Chances',
              value: '●'.repeat(LIVES - this.caught) + '○'.repeat(this.caught),
              hot: this.caught === LIVES - 1,
            },
          ]
        : [],
      clock: live
        ? {
            left: Math.max(0, this.left),
            total: CLASS_SECONDS,
            label: 'until the bell',
          }
        : undefined,
      meters: live
        ? [
            {
              id: 'suspicion',
              label: 'Suspicion',
              value: watch.suspicion,
              tone: 'danger',
            },
          ]
        : [],
      captions: stage.talk.shown,
      card: this.card(),
      toast: stage.talk.toast,
      keys:
        phase === 'class'
          ? this.ring >= 0
            ? [{ key: 'E', label: `reject ${this.caller}'s call!` }]
            : watch.wanted
              ? [
                  { key: 'Space', label: 'drop' },
                  { key: 'S', label: 'hide the phone' },
                ]
              : [{ key: 'S', label: 'take out the phone' }]
          : [],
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
      ].join('|'),
    };
    return {
      score: `${this.points} points`,
      status: live ? `${Math.ceil(this.left)} s until the bell` : '',
      help: 'Space drop · S hide or take out · E reject a call · Esc exit',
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

const verdict = (t: Tally) =>
  t.taken
    ? 'The phone has been taken away'
    : t.points === 0
      ? 'You… listened to a whole lecture?'
      : t.caught === 0 && t.stars === 3
        ? 'Invisible. A true legend.'
        : t.caught === 0
          ? 'Nobody saw anything'
          : t.stars >= 2
            ? 'Caught, but rich'
            : 'Survived. Just about.';

const dayTitle = (stars: number, caught: number) =>
  caught === 0
    ? 'Ghost of the back benches'
    : stars >= 7
      ? 'Paratha champion of the class'
      : stars >= 4
        ? 'A dangerous student'
        : 'Maybe listen to the lecture?';

export const startSneak = (ctx: MiniGameContext, mode: string): Session =>
  onStage(() => new SneakGame(ctx, mode));
