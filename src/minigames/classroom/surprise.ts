import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { MeshStandardMaterial, Object3D } from 'three';
import { heartbeat, lookTo } from '../../fx/screen';
import { fxPlay, fxWant } from '../../fx/sound';
import { useAppStore } from '../../state/app-store';
import { dcNotice, reward } from '../../state/conduct-store';
import type { Athlete, Motion, Stance } from '../sports/athlete';
import { nextSet } from '../sets';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import type { ClassroomHud } from './hud';
import { newWatch, sight, tickWatch } from './mind';
import { ownDesk } from './own-desk';
import { POINT, SIT_LISTEN, STROLL, TEACH, whisper } from './poses';
import { QuizPaper, boxAt, startOf, under } from './quiz-paper';
import { Papers, pass, waits } from './quiz-pass';
import type { Bundle } from './quiz-pass';
import {
  Answers,
  COUNT,
  PASS,
  SECONDS,
  paperOf,
  quizSets,
  remark,
  starsOf,
} from './quiz-rules';
import { fillSeats, neighbours, pickSeat } from './room';
import type { Seat } from './room';
import { ClassStage, clamp, ease, onStage } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import { WritingHand } from './writing-hand';
import type { Desk } from './writing-hand';

// The class quiz. Books are shut, papers go along the rows from hand to hand,
// three, two, one, and everybody writes on their own sheet. Nobody says an
// answer: a neighbour only tells which box is wrong, and the teacher walks. At
// the end the papers go back the same way and the red pen comes.

type Phase = 'books' | 'deal' | 'count' | 'write' | 'collect' | 'mark' | 'back';
type Side = 'left' | 'right';

interface Mate {
  name: string;
  side: Side;
  seat: Seat;
  body: Athlete;
}

/** Leaning over so long before the neighbour whispers (s). */
const LEAN = 0.9;
/** A tick: the pen goes there, then writes (s). */
const GO = 0.2,
  TICK = 0.3;
/** Half the way of the mouse over the sheet (rad). */
const PAGE = 0.42;
const POWER = 6.5;
const REFUSE = [
  'Shh! Not again.',
  'Yaar, no. She saw us.',
  'I do not know you.',
];
const AFTER = [
  'Number three was a trick, no?',
  'What did you tick in number five?',
  'Yaar, I turned two pages at once.',
];
const HINTS = [
  'Not @. That is all I say.',
  '@ is wrong. Now look away!',
  'Anything but @, yaar.',
  'I am not telling you. But not @.',
];

/** The left arm carries the bundle. */
const CARRY: Stance = {
  ...STROLL,
  tracks: {
    ...STROLL.tracks,
    handL: [[0, -0.1, 1.06, -0.27]],
    elbowL: [[0, -0.75, -0.6, 0.35]],
    twist: [[0, -1.2, 0]],
    reach: [[0, 1, 0.55]],
    curl: [[0, 0.35, 0.6]],
  },
};
/** Reaches over to the next desk with a bundle; −1 to the left, 1 to the right. */
const give = (side: number): Motion => ({
  seconds: 1.15,
  contact: 0.6,
  fade: [0.2, 0.35],
  tracks: {
    spine: [[0, 0.24, -side * 0.24, -side * 0.12]],
    [side > 0 ? 'handR' : 'handL']: [
      [0, side * 0.16, 0.86, -0.38],
      [0.55, side * 0.46, 0.9, -0.42],
      [0.8, side * 0.48, 0.83, -0.42],
      [1.15, side * 0.2, 0.84, -0.38],
    ],
    reach: [[0, 1, 1]],
    curl: [[0, 0.3, 0.3]],
  },
});

const hand = new Vector3(),
  reach = new Vector3(),
  from = new Vector3(),
  to = new Vector3();
/** Leaning over to a neighbour: metres and radians. */
const LEANS = { back: 0.1, down: 0.05, ahead: 0.2, turn: 1.3 };
const smooth = (k: number) => k * k * (3 - 2 * k);

export class SurpriseQuiz implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly answers: Answers;
  private readonly stage: ClassStage;
  private readonly seat: Seat;
  private readonly you: Athlete;
  private readonly teacher: TeacherActor;
  private readonly mates: Mate[] = [];
  private readonly papers: Papers;
  private readonly mine: Bundle;
  /** Place of the player's chair in the bundle, from 1. */
  private readonly place: number;
  private readonly desk: Desk;
  private readonly big: Desk;
  private readonly paper: QuizPaper;
  private readonly hand: WritingHand;
  private red: WritingHand | undefined;
  private readonly wall: Wall;
  private readonly book: Book | undefined;
  /** Seconds since the pen had something to do, and where it pointed. */
  private reads = 9;
  private pointed = { x: 0.5, y: 0.5 };
  /** The mouse led the pen last. */
  private moused = false;
  /** The pen on the desk, while it is not in the hand. */
  private readonly pencil: Object3D | undefined;
  private readonly watch = newWatch();
  private readonly set: number;
  private phase: Phase = 'books';
  private t = 0;
  private time = 0;
  private left = SECONDS;
  /** The page that is up, and where the sheet turns to. */
  private page: 0 | 1 = 0;
  /** The player has the paper: 0 not yet … 1 on the desk. */
  private got = 0;
  private taking = false;
  private ticking: { question: number; option: number; t: number } | undefined;
  private byMouse = false;
  private wantHand = false;
  /** Seconds until the pen goes on to the next question. */
  private goOn = Infinity;
  /** Numbers typed while the pen was still busy, in their order. */
  private readonly typed: number[] = [];
  /** When the last of them came. */
  private typedAt = 0;
  private leaning: Mate | undefined;
  private leanFor = 0;
  private lean = 0;
  /** The eyes follow the papers: to the side and down (rad). */
  private follow = 0;
  private dip = 0;
  /** A step back from the desk: sheet and bundle in one picture, 0..1. */
  private wide = 0;
  private up = 1;
  private headUp = true;
  private seen = 0;
  private caught = 0;
  private scolded = 0;
  private asked = new Set<string>();
  private counted = 4;
  private patrol = 0;
  private dark = 0;
  private events = 0;
  private lastTick = 99;
  private marking = -1;
  private hideHead = false;
  private onCard = 0;
  private nudged = false;
  private shutting = false;
  /** Since then the bundle waits at the player's desk (s, of the phase). */
  private here = -1;
  private readonly paged = { yaw: 0, pitch: 0 };
  private readonly looked = { yaw: 0, pitch: 0 };
  private outcome: MiniGameResult | undefined;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    fxWant('quiz');
    const seat = (this.seat = pickSeat(room, stage.ownSeat?.id));
    const top = (room.tablet ? 0.7135 : 0.7608) + 0.0012;
    this.desk = {
      x: seat.x + (room.tablet ? 0.06 : 0),
      z: seat.z - (room.tablet ? 0.36 : 0.47),
      top,
      yaw: 0,
    };
    this.you = stage.athlete(
      'you',
      'male',
      stage.avatar.outfitColor,
      SIT_LISTEN,
      { you: true },
    );
    this.you.place(seat.x, 0, seat.z, 0);
    const near = neighbours(room, seat);
    for (const [side, at, name, body, shirt] of [
      ['left', near.left, 'Zoya', 'female', '#2c7a80'],
      ['right', near.right, 'Danish', 'male', '#8a3b34'],
    ] as const) {
      if (!at) continue;
      const a = stage.athlete(`mate:${name}`, body, shirt, SIT_LISTEN);
      a.place(at.x, 0, at.z, 0);
      this.mates.push({ name, side, seat: at, body: a });
    }
    const beside = this.mates.map((m) => m.seat);
    const others = fillSeats(
      room,
      undefined,
      Math.min(24, room.seats.length - 4),
      `quiz:${room.spaceId}`,
      [seat, ...beside],
    );
    stage.fill(others);
    stage.bring([...others, ...beside]);
    ownDesk(stage, seat);
    this.book = Book.of(stage);
    this.pencil = stage.frame.getObjectByName('own-desk')?.children[1];

    this.set = ctx.luck
      ? Math.floor(ctx.luck('set')() * quizSets().length)
      : nextSet('quiz', quizSets().length, ctx.random);
    const set = quizSets()[this.set]!;
    this.answers = new Answers(paperOf(set, ctx.luck?.('paper') ?? ctx.random));
    const { profile } = useAppStore.getState();
    this.paper = new QuizPaper(stage, this.answers, {
      set: set.name,
      name: profile?.displayName || 'A student',
      roll: profile?.rollNumber ?? '',
    });
    this.paper.over = 1;
    this.paper.bend();
    this.paper.root.visible = false;
    stage.frame.add(this.paper.root);
    this.hand = new WritingHand(stage, this.you, this.desk, true);

    const aisle = this.aisle();
    this.papers = new Papers(stage, [...others, ...beside], seat, aisle, top);
    this.mine = this.papers.bundles.find((b) => b.seats.includes(seat))!;
    this.place = this.mine.seats.indexOf(seat) + 1;
    this.mine.hold = this.place;

    this.wall = new Wall(stage, set.name);
    this.teacher = new TeacherActor(stage, TEACHERS[1]!, ctx.random);
    this.teacher.body.place(0.5, 0, this.front, Math.PI);
    this.teacher.stay(0.35, this.front, seat.x, seat.z);
    this.teacher.body.stand(CARRY);
    const d = room.desk;
    this.big = d
      ? {
          // Beside the pile of paper that lies on this desk (art/furniture.py).
          x: d.x + Math.cos(d.yaw) * 0.08,
          z: d.z - 0.12,
          top: 0.7715,
          yaw: Math.PI,
        }
      : this.desk;
    stage.work = 'write';
    this.look(true);
  }

  private get front() {
    const { room } = this.stage;
    return Math.max(1.1, room.rows[0]! - 1.35);
  }
  /** The way of the teacher that passes nearest to the player. */
  private aisle() {
    const { aisles } = this.stage.room;
    const { x } = this.seat;
    return aisles.length
      ? aisles.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a))
      : 0;
  }
  private pick<T>(list: readonly T[]) {
    return list[Math.floor(this.ctx.random() * list.length)]!;
  }
  private say(text: string, tone: 'say' | 'shout' = 'say', seconds?: number) {
    this.stage.talk.say(this.teacher.who.name, text, 'top', tone, seconds);
  }
  private at(x: number, y: number, z: number) {
    return { at: this.stage.world(x, y, z) };
  }
  private atDesk() {
    return this.at(this.desk.x, this.desk.top, this.desk.z);
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.nudged = false;
    this.stage.forget();
  }

  // -------------------------------------------------------------- the player

  /** Head up: the mouse looks round. Head down: it moves the pen. */
  private look(up: boolean) {
    const { view, limit } = this.stage;
    if (up === this.headUp && this.time > 0) return;
    const keep = this.headUp ? this.looked : this.paged,
      next = up ? this.looked : this.paged;
    keep.yaw = view.yaw;
    keep.pitch = view.pitch;
    this.headUp = up;
    view.yaw = next.yaw;
    view.pitch = next.pitch;
    limit.yaw = up ? 1.1 : PAGE;
    limit.up = up ? 0.4 : PAGE;
    limit.down = up ? 0.5 : PAGE;
  }
  private get pen() {
    return this.headUp ? this.paged : this.stage.view;
  }
  private penTo(x: number, y: number) {
    this.pen.yaw = (x - 0.5) * 2 * PAGE;
    this.pen.pitch = (0.5 - y) * 2 * PAGE;
    this.pointed = this.penAt;
    this.moused = false;
  }
  private get penAt() {
    return {
      x: 0.5 + this.pen.yaw / (2 * PAGE),
      y: 0.5 - this.pen.pitch / (2 * PAGE),
    };
  }

  /** The pen goes to a question, on the other page if it is there. */
  private toQuestion(n: number) {
    this.answers.at = n;
    const p = startOf(n);
    this.turnTo(p.page);
    this.penTo(p.x, p.y);
  }
  private turnTo(page: 0 | 1) {
    if (page === this.page) return;
    this.page = page;
    fxPlay('fx-quiz-flip', this.atDesk());
  }
  /** Ticks a box of the question the pen is at, or of any other. */
  tick(question: number, option: number, byMouse = false) {
    if (this.phase !== 'write' || this.ticking) return;
    if (this.answers.tick[question] === option) return;
    this.answers.at = question;
    const p = boxAt(question, option);
    this.turnTo(p.page);
    this.penTo(p.x, p.y);
    this.byMouse = byMouse;
    this.ticking = { question, option, t: 0 };
    this.goOn = Infinity;
    this.wantHand = false;
  }
  /** One paper for all friends: every tick, also those scribbled out. */
  forFriends() {
    const { tick, struck } = this.answers;
    return tick.flatMap((t, q) =>
      [...struck[q]!, ...(t === undefined ? [] : [t])].map((o) => q * 4 + o),
    );
  }
  fromFriend(fact: number, name: string) {
    const { answers, paper, stage } = this;
    if (this.phase !== 'write')
      return !['books', 'deal', 'count'].includes(this.phase);
    if (this.ticking) return false;
    const question = Math.floor(fact / 4),
      option = fact % 4;
    const mine = answers.tick[question];
    if (question >= COUNT || mine === option) return true;
    if (answers.struck[question]!.includes(option)) return true;
    if (mine !== undefined) {
      stage.talk.cheer(
        `${name} says ${option + 1} at question ${question + 1}. Which one is right?`,
        false,
        3,
      );
      return true;
    }
    answers.write(question, option);
    paper.touch(question);
    fxPlay('fx-quiz-tick', this.atDesk());
    stage.talk.cheer(`${name} ticked question ${question + 1}`, true, 1.4);
    if (answers.at === question) {
      const next = answers.empty(question);
      if (next !== undefined) this.toQuestion(next);
    }
    return true;
  }
  private writeTick(dt: number) {
    const w = this.ticking!;
    const { answers, paper } = this;
    // The page has to lie first.
    if (Math.abs(paper.over - this.page) > 0.02) return;
    const before = w.t;
    w.t += dt;
    if (before < GO && w.t >= GO) {
      const old = answers.tick[w.question];
      answers.write(w.question, w.option);
      if (old !== undefined) fxPlay('fx-quiz-scribble', this.atDesk());
      fxPlay('fx-quiz-tick', {
        ...this.atDesk(),
        delay: old === undefined ? 0 : 0.4,
      });
    }
    const k = clamp((w.t - GO) / TICK, 0, 1);
    const p = boxAt(w.question, w.option);
    // Down and up again, like the ink.
    const down = Math.min(1, k * 2.6),
      rise = Math.max(0, (k - 0.38) / 0.62);
    this.penTo(
      p.x + (-0.02 + 0.018 * down + 0.034 * rise) * Number(k > 0),
      p.y + (0.014 * down - 0.038 * rise) * Number(k > 0),
    );
    paper.moving.question = w.question;
    paper.moving.tick = k;
    if (w.t >= GO) paper.touch(w.question);
    if (k < 1) return;
    this.ticking = undefined;
    // What is typed from now on is meant for the next question; the pen follows.
    const next = answers.empty(answers.at);
    if (next === undefined) {
      this.typed.length = 0;
      return;
    }
    answers.at = next;
    this.goOn = 0.45;
  }

  /** Neighbours never say an answer. They say what is wrong, once a question. */
  private tell(m: Mate) {
    const { answers, stage } = this;
    const n = answers.at;
    const key = `${n}:${m.name}`;
    if (this.asked.has(key)) return;
    this.asked.add(key);
    const line = (text: string) =>
      stage.talk.say(m.name, text, m.side, 'whisper', 3.6);
    m.body.play(whisper(m.side === 'left' ? 1 : -1));
    stage.sound('whisper', m.seat.x, 1.1, m.seat.z, 0.9);
    if (this.caught > 1) return line(this.pick(REFUSE));
    const out = answers.rule(n, this.ctx.random);
    if (out === undefined) return line('I told you all I know.');
    const hint = this.pick(HINTS).replace('@', `number ${out + 1}`);
    line(hint[0]!.toUpperCase() + hint.slice(1));
    this.paper.touch(n);
  }

  // ------------------------------------------------------------------- frame

  /** Under the start card: the lesson goes on, nothing has begun. */
  whileCard(dt: number) {
    this.stage.warmOnCard((this.onCard += dt));
    this.scene(dt);
  }

  update(dt: number) {
    this.t += dt;
    this.time += dt;
    this[this.phase](dt);
    this.scene(dt);
  }

  private get key() {
    const e = this.ctx.input.consume('interact');
    return this.stage.pressed('KeyE', 'Enter') || e;
  }

  // ---- books shut
  private books(dt: number) {
    const { stage, seat } = this;
    if (this.t - dt <= 0) {
      fxPlay('fx-quiz-bundle', this.at(this.teacher.x, 1.1, this.teacher.z));
      this.say('Books closed, please. Surprise quiz!', 'shout', 3.4);
      stage.react('crowd.sitOhNo', 7, 2.4, this.ctx.random);
      stage.glance(0.8, this.teacher.x, 1.5, this.teacher.z, 3);
    }
    if (!this.shutting) {
      const pressed = this.t > 0.4 && this.key;
      if (this.t > 5 && !this.nudged) {
        this.nudged = true;
        this.say('You too, in the middle. The book.', 'say', 3);
      }
      // Without a book of one's own there is nothing to wait for.
      if (!pressed && this.t < (this.book ? 8.5 : 2.2)) return;
      this.shutting = true;
      if (this.book) this.book.shut = 0.001;
      stage.notes = false;
      stage.work = undefined;
      fxPlay('fx-quiz-book', { ...this.atDesk(), delay: 0.28 });
      fxPlay('fx-quiz-books', {
        ...this.at(seat.x, 1, seat.z - 2),
        delay: 0.3,
      });
    }
    if (this.book && this.book.shut < 1) {
      this.hand.reach = this.book.grip(this.desk, reach);
      return;
    }
    this.hand.reach = undefined;
    this.teacher.walk(this.aisle(), seat.z);
    this.teacher.body.stand(CARRY);
    this.say('Take one, pass it on. Face down!', 'say', 3.6);
    this.go('deal');
  }

  // ---- papers go along the rows
  private papersMove(dt: number, way: 1 | -1) {
    const { papers, teacher } = this;
    for (const b of papers.bundles) {
      const z = b.seats[0]!.z;
      const here =
        Math.abs(teacher.z - z) < 0.55 ||
        // Behind the player the walk is over.
        (z > this.seat.z + 0.9 && teacher.z > this.seat.z + 0.9);
      if (way > 0 && b.at === 0 && !b.on && here) {
        b.on = true;
        fxPlay('fx-quiz-sheet', this.at(b.seats[0]!.x, 0.9, z));
      }
      if (
        way < 0 &&
        b.hold === 1 &&
        here &&
        (b !== this.mine || this.got === 0)
      )
        b.hold = undefined;
      const got = pass(b, dt, way);
      if (got === undefined) continue;
      const who = b.seats[got - 1];
      if (!who || who === this.seat) continue;
      if (way > 0) papers.give(who);
      else papers.take(who);
      if (Math.abs(b.row - this.seat.row) < 2)
        fxPlay('fx-quiz-sheet', this.at(who.x, 0.8, who.z - 0.4));
      const near = this.mates.find((m) => m.seat === who);
      const side = (Math.sign(b.seats[0]!.x - this.aisle()) || 1) * way;
      if (near) near.body.play(give(side), 0.1);
    }
  }

  private deal(dt: number) {
    const { mine, stage } = this;
    this.papersMove(dt, 1);
    // A press counts only when the bundle is here; an early one is forgotten.
    const pressed = this.key;
    if (!this.taking && waits(mine)) {
      if (this.here < 0) this.here = this.t;
      const waited = this.t - this.here;
      if (waited > 4 && !this.nudged) {
        this.nudged = true;
        const m = this.mates[0];
        if (m)
          stage.talk.say(m.name, 'Yaar, take one!', m.side, 'whisper', 2.4);
      }
      if (pressed || waited > 8) {
        this.taking = true;
        this.t = 0;
        fxPlay('fx-quiz-sheet', this.atDesk());
      }
    }
    if (this.taking && this.got < 1) this.take(dt);
    const all =
      this.got >= 1 && this.papers.bundles.every((b) => b.at >= b.seats.length);
    // The last row must not keep everybody waiting.
    if (all || (this.got >= 1 && this.t > 4.5)) {
      for (const b of this.papers.bundles)
        for (const s of b.seats) if (s !== this.seat) this.papers.give(s);
      this.go('count');
    }
  }
  /** One sheet from the bundle to the middle of the desk. */
  private take(dt: number) {
    const { mine, papers, paper, desk } = this;
    const before = this.got;
    this.got = Math.min(1, this.got + dt / 0.75);
    from.set(this.teacher.x, 1, this.teacher.z);
    papers.where(mine, from, to);
    const k = smooth(clamp(this.got * 1.3 - 0.3, 0, 1));
    paper.root.visible = this.got > 0.23;
    paper.root.position.set(
      to.x + (desk.x - to.x) * k,
      desk.top + (1 - k) * 0.035 + Math.sin(k * Math.PI) * 0.05,
      to.z + (desk.z - to.z) * k,
    );
    paper.root.rotation.y = (1 - k) * 0.3 + 0.02;
    this.hand.reach = reach
      .copy(paper.root.position)
      .add(to.set(0.05, 0.022, 0.07));
    if (this.got < 1 || before === 1) return;
    mine.hold = undefined;
    this.hand.reach = undefined;
  }

  // ---- three, two, one
  private count(dt: number) {
    const now = 3 - Math.floor((this.t - 0.7) / 0.85);
    if (this.t - dt <= 0) this.say('Ten questions, four minutes.', 'say', 2);
    if (this.t > 0.7 && now < this.counted && now >= 0) {
      this.counted = now;
      if (now) {
        this.wall.big(String(now));
        this.stage.sound('go-tick');
        this.stage.talk.cheer(String(now), true, 0.7);
      } else {
        this.wall.big('Start');
        this.stage.sound('go-start');
        this.say('Start!', 'shout', 1.6);
        this.stage.talk.cheer('Start!', true, 0.8);
        fxPlay('fx-quiz-flip', this.atDesk());
        fxPlay('fx-quiz-books', this.at(this.seat.x, 1, this.seat.z - 2));
        this.page = 0;
        this.papers.show(false);
        this.stage.work = 'write';
        // Friends begin at different questions of one paper.
        this.toQuestion(((this.ctx.friends?.index ?? 0) * 2) % COUNT);
        this.patrol = 5;
        this.go('write');
      }
    }
  }

  // ---- everybody writes
  private write(dt: number) {
    const { stage, ctx, answers, paper } = this;
    // The other side is printed too, once nobody sees it change.
    if (paper.covered && paper.over < 0.45) {
      paper.covered = false;
      paper.touch();
    }
    this.left = Math.max(0, this.left - dt);
    this.happen(dt);
    this.ask(dt);
    for (let i = 0; i < 4; i += 1) {
      if (!ctx.input.consume(`choice${(i + 1) as 1 | 2 | 3 | 4}`)) continue;
      // The page still turned: the same number once more is not for the next one.
      const again =
        this.ticking?.option === i &&
        !this.byMouse &&
        !this.typed.length &&
        this.t - this.typedAt > GO + TICK + 0.1;
      if (again) continue;
      this.typed.push(i);
      this.typedAt = this.t;
    }
    if (this.ticking) this.writeTick(dt);
    else if (this.t > 0.7) {
      const typed = this.typed.shift();
      if (typed !== undefined) this.tick(answers.at, typed);
      const clicked = ctx.input.consume('primary');
      if (clicked && !this.headUp) {
        const { x, y } = this.penAt;
        const hit = under(this.page, x, y);
        if (hit) this.tick(hit.question, hit.option, true);
      }
      if (stage.space() || stage.pressed('KeyR'))
        this.toQuestion(this.page ? 0 : 5);
      if (this.key) {
        if (answers.full || this.wantHand) return this.pensDown(false);
        this.wantHand = true;
        stage.talk.cheer(
          `${COUNT - answers.done} still empty. E again to hand in`,
          false,
          2.6,
        );
      }
    }
    this.goOn -= dt;
    if (this.goOn <= 0) {
      this.goOn = Infinity;
      // A pen that a mouse leads stays where it is, on the same page.
      if (!this.byMouse || Math.floor(answers.at / 5) !== this.page)
        this.toQuestion(answers.at);
    }
    if (this.left <= 60 && this.lastTick > 60) {
      this.lastTick = 60;
      this.say('One minute!', 'shout', 2.2);
    }
    if (this.left <= 10 && Math.ceil(this.left) < this.lastTick) {
      if (this.lastTick === 60) heartbeat(96, 0.5);
      this.lastTick = Math.ceil(this.left);
      stage.sound('go-tick', undefined, 0, 0, 0.55);
    }
    if (this.left <= 0) this.pensDown(true);
  }

  /** Leaning over, and who sees it. */
  private ask(dt: number) {
    const { stage, watch, seat, teacher } = this;
    this.scolded = Math.max(0, this.scolded - dt);
    const by = (side: Side) => this.mates.find((m) => m.side === side);
    const who =
      this.scolded > 0 || this.ticking
        ? undefined
        : stage.held('KeyA', 'ArrowLeft')
          ? by('left')
          : stage.held('KeyD', 'ArrowRight')
            ? by('right')
            : undefined;
    if (who !== this.leaning) {
      this.leaning = who;
      this.leanFor = 0;
    }
    if (who) {
      this.leanFor += dt;
      if (this.leanFor > LEAN) this.tell(who);
    }
    this.look(
      Boolean(who) || stage.held('KeyW', 'ArrowUp') || this.scolded > 0.6,
    );
    this.seen =
      this.dark > 0
        ? 0
        : sight(
            teacher.angleTo(seat.x, seat.z),
            Math.hypot(seat.x - teacher.x, seat.z - teacher.z),
          );
    watch.wanted = Boolean(who);
    if (!tickWatch(watch, dt, this.seen, teacher.who.habits.eyes)) return;
    this.caught += 1;
    this.scolded = 3;
    this.leaning = undefined;
    watch.suspicion = 0;
    stage.glance(0.9, seat.x, 1.1, seat.z, 2.6);
    teacher.scold(seat.x, seat.z, 2.9, this.caught > 1);
    this.patrol = 3.2;
    stage.sound('desk-slap');
    if (this.caught === 1)
      this.say(
        'Eyes on your own paper! Once more, and I write it down.',
        'shout',
        3.4,
      );
    else if (this.caught === 2) {
      this.say('Twice! The office will write you a letter.', 'shout', 3.4);
      dcNotice('Whispered in the quiz and was seen twice');
    } else
      this.say('Your neighbour does not know it either, beta.', 'shout', 3);
  }

  /** The teacher walks, stands, writes the time; and it is still Lahore. */
  private happen(dt: number) {
    const { stage, teacher, seat, ctx, answers } = this;
    const spent = SECONDS - this.left;
    if (this.dark > 0) {
      const before = this.dark;
      this.dark -= dt;
      if (before > 3.4 && this.dark <= 3.4)
        this.say('Nobody moves. I can hear your eyes.', 'say', 2.8);
      if (this.dark <= 0) {
        lookTo({ black: 0 }, 0.12);
        stage.sound('power-up');
        this.wall.power(true);
        stage.react('crowd.sitApplaud', 9, 1.8, ctx.random);
        stage.glance(0.7, 0, 2.9, seat.z - 2, 1.4);
      }
    }
    this.patrol -= dt;
    const free =
      teacher.done || teacher.doing === 'free' || teacher.doing === 'write';
    if (this.patrol <= 0 && free && this.dark <= 0) {
      const r = ctx.random();
      const { aisles } = stage.room;
      if (teacher.doing !== 'walk' && r < 0.5) {
        teacher.walk(this.pick(aisles.length ? aisles : [0]), seat.z);
        this.patrol = 1;
      } else if (r < 0.75) {
        const m = Math.floor(this.left / 60),
          s = Math.floor((this.left % 60) / 10) * 10;
        teacher.board.ask(
          ['Time left', `${m}:${String(s).padStart(2, '0')}`],
          2.6,
        );
        teacher.write(6);
        this.patrol = 6;
      } else {
        teacher.stay((ctx.random() - 0.5) * 3, this.front, seat.x, seat.z);
        this.patrol = 4 + ctx.random() * 3;
      }
    }
    const due = [
      [2, 24],
      [4, 58],
      [7, 112],
    ][this.events];
    if (!due || this.scolded > 0 || this.dark > 0) return;
    if (answers.done < due[0]! && spent < due[1]!) return;
    this.events += 1;
    if (this.events === 1) this.extraSheet();
    else if (this.events === 2) this.powerCut();
    else this.phoneRings();
  }

  /** There is one in every class. */
  private extraSheet() {
    const { stage } = this;
    const m = [...stage.mates].sort((a, b) => a.seat.z - b.seat.z)[0];
    if (m) stage.play(m, 'study.raise', 4.6);
    const x = m?.seat.x ?? 0,
      z = m?.seat.z ?? 2;
    stage.talk.say(
      'Topper in the first row',
      "Ma'am, extra sheet please!",
      'top',
      'say',
      3,
    );
    stage.glance(0.6, x, 1.2, z, 3.4);
    this.later(2.4, () => {
      this.say('It has boxes, beta. Only boxes.', 'say', 3);
      stage.react('study.whisperR', 4, 1.8, this.ctx.random);
    });
  }
  private powerCut() {
    const { stage } = this;
    this.dark = POWER;
    stage.sound('power-down');
    lookTo({ black: 0.8 }, 0.06);
    this.wall.power(false);
    stage.talk.say('Everybody', 'Bijli gayi!', 'top', 'shout', 2.2);
    stage.react('crowd.sitCheer', 8, 2.6, this.ctx.random);
  }
  private phoneRings() {
    const { stage, teacher } = this;
    const m = stage.mates[Math.floor(this.ctx.random() * stage.mates.length)];
    const x = m?.seat.x ?? 1,
      z = m?.seat.z ?? 3;
    for (let i = 0; i < 4; i += 1)
      stage.sound('phone-buzz', x, 0.5, z, 1, i * 0.75);
    stage.glance(1, x, 0.8, z, 3.6);
    if (m) this.later(1.1, () => stage.play(m, 'crowd.sitOhNo', 2.4));
    this.later(1.4, () => {
      if (teacher.doing !== 'scold') {
        teacher.scold(x, z, 3, false);
        teacher.body.play(POINT);
        this.patrol = 3;
      }
      this.say('Whose bag is ringing? Switch it off!', 'say', 3);
    });
  }
  private soon: { t: number; run: () => void }[] = [];
  private later(seconds: number, run: () => void) {
    this.soon.push({ t: seconds, run });
  }

  // ---- papers go back
  private pensDown(late: boolean) {
    const { stage, seat } = this;
    if (this.dark > 0) {
      this.dark = 0;
      lookTo({ black: 0 }, 0.12);
      this.wall.power(true);
    }
    heartbeat(0);
    this.ticking = undefined;
    this.leaning = undefined;
    this.watch.suspicion = 0;
    this.look(false);
    stage.sound('bell', 0, 2.8, stage.room.depth, late ? 0.6 : 0.35);
    this.say(
      late
        ? 'Pens down! Pass the papers.'
        : 'Finished? Good. Everybody: pens down!',
      'shout',
      3,
    );
    this.wall.big(late ? 'Time' : 'Stop');
    stage.work = undefined;
    this.papers.show(true);
    this.page = 0;
    // The own sheet is handed in with a key, like it was taken.
    this.taking = false;
    for (const b of this.papers.bundles) {
      b.at = b.seats.length;
      b.on = true;
      b.hold = b === this.mine ? this.place : 1;
    }
    this.teacher.walk(this.aisle(), seat.z);
    this.teacher.body.stand(CARRY);
    this.go('collect');
  }
  private collect(dt: number) {
    const { mine, papers, paper, desk } = this;
    this.papersMove(dt, -1);
    if (this.got > 0) {
      const ready = waits(mine);
      if (!this.taking) {
        // Read it every time: a press from before the bundle came is no answer.
        const pressed = this.key;
        if ((pressed && ready && this.t > 0.6) || this.t > 9) {
          this.taking = true;
          fxPlay('fx-quiz-sheet', this.atDesk());
        }
        return;
      }
      this.got = Math.max(0, this.got - dt / 0.6);
      from.set(this.teacher.x, 1, this.teacher.z);
      papers.where(mine, from, to);
      const k = smooth(this.got);
      paper.root.position.set(
        to.x + (desk.x - to.x) * k,
        desk.top + (1 - k) * 0.03 + Math.sin(k * Math.PI) * 0.05,
        to.z + (desk.z - to.z) * k,
      );
      this.hand.reach = reach
        .copy(paper.root.position)
        .add(to.set(0.05, 0.022, 0.07));
      if (this.got > 0) return;
      paper.root.visible = false;
      this.hand.reach = undefined;
      this.look(true);
      mine.hold = 1;
      this.t = 0;
      // She comes for this one herself, and the neighbour wants to know.
      this.teacher.stay(
        this.aisle(),
        this.seat.z - 0.3,
        this.seat.x,
        this.seat.z,
      );
      const m = this.mates[0];
      if (m)
        this.later(0.5, () => {
          m.body.play(whisper(m.side === 'left' ? 1 : -1));
          this.stage.talk.say(m.name, this.pick(AFTER), m.side, 'whisper', 2.6);
        });
      return;
    }
    // Whatever is in her way, nobody waits longer than this.
    if (this.t > 2.6) mine.hold = undefined;
    const teacherHas = mine.at <= 0;
    if ((teacherHas && this.t > 1.6) || this.t > 4) {
      if (this.marking < 0) {
        this.marking = 0;
        this.t = Math.max(this.t, 1.3);
        lookTo({ black: 1 }, 0.45);
        this.later(0.55, () => this.toTeacher());
      }
    }
  }

  // ---- the red pen
  /** One pen in one hand. */
  private marker(here: boolean) {
    const m = this.teacher.body.root.getObjectByName('marker');
    if (m) m.visible = here;
  }
  private toTeacher() {
    const { stage, paper, big, teacher } = this;
    this.go('mark');
    this.marking = 0;
    this.papers.bundles.forEach((b) => (b.at = 0));
    this.papers.show(false);
    paper.root.visible = true;
    paper.over = 0;
    paper.root.position.set(big.x, big.top, big.z);
    paper.root.rotation.y = big.yaw;
    if (big !== this.desk) {
      teacher.body.place(big.x - 0.03, 0, big.z - 0.42, Math.PI);
      teacher.stay(big.x - 0.03, big.z - 0.42, big.x, big.z + 2);
      this.red = new WritingHand(stage, teacher.body, big, false, '#b3202a');
      this.marker(false);
    } else this.red = this.hand;
    this.head(teacher.body, big !== this.desk);
    stage.talk.clear();
    stage.talk.say(
      'Ten minutes later',
      'At the big desk, with a red pen',
      'top',
      'sound',
      2.6,
    );
    this.later(0.35, () => lookTo({ black: 0 }, 0.5));
  }
  private mark(dt: number) {
    const { answers, paper, red } = this;
    if (!red) return;
    red.lift = 0.02;
    if (this.marking < COUNT && this.t > 0.8 && this.key) {
      this.marking = paper.marked = COUNT;
      this.moment = 0;
      paper.moving.question = -1;
      paper.touch();
    }
    if (this.t < 1.3) {
      red.goal.x = 0.95;
      red.goal.y = 0.3;
      return;
    }
    const n = this.marking;
    if (n < COUNT) {
      const right = answers.tick[n] === answers.questions[n]!.answer;
      const page = n < 5 ? 0 : 1;
      if (page !== this.page) this.turnTo(page as 0 | 1);
      const y = (196 + (n % 5) * 246 + 56) / 1448;
      red.goal.x = 0.91;
      red.goal.y = y;
      if (Math.abs(paper.over - page) > 0.02) {
        this.moment = 0;
        return;
      }
      const was = this.moment;
      this.moment += dt;
      // It gets quicker: she has thirty of them.
      const reachIt = 0.26 - n * 0.012,
        long = right ? 0.3 : 0.5;
      if (was < reachIt && this.moment >= reachIt) {
        paper.marked = n + 1;
        fxPlay(right ? 'fx-quiz-tick' : 'fx-quiz-cross', {
          ...this.at(this.big.x, this.big.top, this.big.z),
          gain: 1.4,
        });
      }
      const k = clamp((this.moment - reachIt) / long, 0, 1);
      if (this.moment >= reachIt) {
        red.lift = 0;
        paper.moving.question = n;
        paper.moving.tick = k;
        paper.touch(n);
        red.goal.x += right ? -0.03 + 0.07 * k : -0.03 + 0.06 * ((k * 2) % 1);
        red.goal.y += right
          ? 0.02 - 0.05 * Math.max(0, k - 0.3)
          : -0.02 + 0.04 * ((k * 2) % 1);
      }
      if (this.moment > reachIt + long + (right ? 0.1 : 0.42)) {
        this.marking += 1;
        this.moment = 0;
      }
      return;
    }
    // The number at the top of the first page.
    if (this.page) this.turnTo(0);
    red.goal.x = 0.87;
    red.goal.y = 0.065;
    if (paper.over > 0.02) return;
    const was = this.moment;
    this.moment += dt;
    if (was < 0.3 && this.moment >= 0.3) fxPlay('fx-quiz-cross');
    paper.total = clamp((this.moment - 0.3) / 0.7, 0, 1);
    if (paper.total > 0 && paper.total < 1) {
      red.lift = 0;
      const a = -2 + paper.total * 6.6;
      red.goal.x += Math.cos(a) * 0.085;
      red.goal.y += Math.sin(a) * 0.045;
    }
    if (paper.total > 0) paper.touch(0);
    if (was < 1.9 && this.moment >= 1.9) {
      lookTo({ black: 1 }, 0.35);
      this.later(0.45, () => this.toDesk());
    }
  }
  private moment = 0;

  /** The paper is back on the player's desk. */
  private toDesk() {
    const { stage, paper, desk, teacher, seat, answers } = this;
    const { right } = answers;
    this.go('back');
    this.marker(true);
    this.head(teacher.body, false);
    if (this.red && this.red !== this.hand) this.red.pen.visible = false;
    teacher.body.place(0.35, 0, this.front, Math.PI);
    teacher.stay(0.35, this.front, seat.x, seat.z);
    teacher.body.stand(TEACH);
    paper.root.position.set(desk.x, desk.top, desk.z);
    paper.root.rotation.y = 0.02;
    this.wall.big('Results');
    lookTo({ black: 0 }, 0.4);
    this.look(false);
    this.penTo(0.8, 0.12);
    const good = right >= PASS;
    this.say(remark(right), 'say', 5);
    // The number once more, big, with the stars it is worth.
    const stars = starsOf(right);
    stage.talk.cheer(
      `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}  ${right} of ${COUNT}`,
      good,
      3.2,
    );
    fxPlay('fx-quiz-sheet', this.atDesk());
    if (good) {
      stage.react('crowd.sitApplaud', 11, 2.8, this.ctx.random);
      stage.sound('applause', seat.x, 1, seat.z - 1.5, 0.5, 0.35);
      stage.glance(0.7, seat.x, 1.1, seat.z, 3);
      this.later(0.9, () => this.pay());
    } else stage.react('crowd.sitOhNo', 6, 2.4, this.ctx.random);
    const m = this.mates[this.mates.length - 1];
    if (m)
      this.later(1.8, () => {
        m.body.play(whisper(m.side === 'left' ? 1 : -1));
        stage.talk.say(
          m.name,
          right >= 9
            ? 'Topper! Party tonight, and you pay.'
            : good
              ? 'Passed! Samosa on you.'
              : 'It was the fan. Nobody could think.',
          m.side,
          'say',
          4,
        );
      });
  }
  private paid = false;
  private pay() {
    if (this.paid || this.answers.right < PASS) return;
    this.paid = true;
    reward({
      mission: 'quiz',
      points: 10,
      bombs: 1,
      text: 'Mission done: +1 bomb',
    });
  }
  private back() {
    const { stage, ctx, answers } = this;
    if (this.t < 0.8) return;
    if (stage.space() || stage.pressed('KeyR')) {
      this.turnTo(this.page ? 0 : 1);
      this.penTo(0.5, 0.3);
    }
    if (!this.key && !ctx.input.consume('choice1')) return;
    const { right } = answers;
    // Whoever is quick must not lose it.
    this.pay();
    this.outcome = {
      summary: `${right} of ${COUNT} right. ${remark(right)}`,
      score: {
        correct: right,
        total: COUNT,
        caught: this.caught,
        stars: starsOf(right),
      },
      details: [
        `Paper: ${quizSets()[this.set]!.name}`,
        right >= PASS
          ? 'The next quiz has other questions.'
          : `${PASS} right are enough. The next paper has other questions.`,
      ],
    };
  }

  // ------------------------------------------------------- people and camera

  private scene(dt: number) {
    const { stage, teacher, seat, hand: h, paper } = this;
    if (this.soon.length) {
      const due = this.soon.filter((s) => (s.t -= dt) <= 0);
      if (due.length) {
        this.soon = this.soon.filter((s) => s.t > 0);
        for (const d of due) d.run();
      }
    }
    teacher.update(dt, seat.x, seat.z);
    // ---- the sheet turns
    if (
      this.phase !== 'deal' &&
      this.phase !== 'books' &&
      this.phase !== 'count'
    ) {
      const way = this.page - paper.over;
      if (way)
        paper.over = clamp(
          paper.over + Math.sign(way) * Math.min(Math.abs(way), dt / 0.5),
          0,
          1,
        );
    }
    paper.bend();
    paper.redraw();
    this.book?.update(dt);
    // ---- hands
    const p = this.penAt;
    const works = this.phase === 'write';
    // The hand comes to write or to follow the mouse. While the player reads it
    // waits beside the sheet, so that nothing is covered.
    if (Math.hypot(p.x - this.pointed.x, p.y - this.pointed.y) > 0.004) {
      this.moused = true;
      this.reads = 0;
      this.pointed = p;
    } else this.reads = this.ticking ? 0 : this.reads + dt;
    const waits = this.reads > (this.moused ? 1.3 : 0.25);
    h.goal.x = works ? (waits ? 1.07 : clamp(p.x, 0.02, 1.06)) : 1.32;
    h.goal.y = works ? clamp(p.y + (waits ? 0.06 : 0), 0.02, 1.02) : 0.78;
    h.lift = this.ticking && this.ticking.t > GO * 0.8 ? 0 : 0.011;
    if (this.red !== h) h.update(dt, works);
    if (this.pencil) this.pencil.visible = !works;
    this.red?.update(dt, this.phase === 'mark');
    this.head(this.you, true);
    this.you.look.set(seat.x, 1, seat.z - 2);
    // ---- bundles
    teacher.body.palm(0, hand);
    from.copy(hand);
    hand.y += 0.035;
    this.papers.draw(
      from,
      this.phase === 'books' ||
        this.phase === 'deal' ||
        this.phase === 'collect'
        ? hand
        : undefined,
      teacher.body.yaw,
      this.phase === 'collect',
    );
    // ---- everybody else
    const writes = teacher.doing === 'write';
    stage.attention.set(
      writes ? teacher.board.pen.x : teacher.x,
      1.5,
      writes ? 0.15 : teacher.z,
    );
    for (const m of this.mates) {
      if (m === this.leaning)
        // Into the eyes that have come over (camera below).
        m.body.look.set(seat.x, 1.22, seat.z - 0.13 - LEANS.ahead);
      else if (m.body.busy && this.phase !== 'write')
        m.body.look.set(seat.x, 1.05, seat.z - 0.2);
      else if (this.scolded > 0 || this.phase === 'count')
        m.body.look.copy(stage.attention);
      else m.body.look.set(m.seat.x, 0.72, m.seat.z - 0.6);
    }
    if (this.phase === 'write') this.wall.time(this.left);
    this.camera(dt);
    stage.update(dt);
    if (this.red && this.red !== h) this.red.grip();
    h.grip();
    this.sheets();
  }

  /** Whoever the camera looks out of has no head. */
  private head(who: Athlete, off: boolean) {
    if (who === this.you && this.hideHead) return;
    const o = who.root.getObjectByName('head');
    if (!o) return;
    o.scale.setScalar(off ? 1e-3 : 1);
    if (who === this.you) this.hideHead = true;
  }

  /** During the quiz the class writes on quiz papers, not in notebooks. */
  private sheets() {
    const things = this.stage.frame.getObjectByName('classroom-things');
    if (!things || this.phase === 'books') return;
    for (const o of things.children) {
      if (o.name !== 'held:study.notebook' || !(o instanceof Mesh)) continue;
      if (this.phase === 'write') this.papers.dress(o);
      else o.visible = false;
    }
  }

  private camera(dt: number) {
    const { stage, seat, leaning, desk } = this;
    const { view } = stage;
    if (this.phase === 'mark') {
      const d = this.big,
        r = this.red!;
      onPaper(dt, stage, d, r.at.x * 0.4 + 0.3, r.at.y);
      return;
    }
    const side = leaning ? (leaning.side === 'left' ? -1 : 1) : 0;
    this.lean += (side - this.lean) * ease(6, dt);
    const low =
      this.phase === 'write' || this.phase === 'back'
        ? this.headUp
          ? 0
          : 1
        : this.phase === 'books'
          ? 0.34
          : this.phase === 'deal'
            ? this.taking
              ? 0.62
              : 0.3
            : this.phase === 'count'
              ? 0.12
              : // The whole sheet and the bundle beside it are in the picture.
                this.got > 0
                ? 1
                : 0;
    this.up += (1 - low - this.up) * ease(7, dt);
    const u = smooth(clamp(this.up, 0, 1)),
      d = 1 - u;
    const p = this.penAt;
    const l = this.lean,
      over = Math.abs(l);
    // Papers that go: the eyes follow the bundle to the teacher.
    let follow = 0,
      low2 = 0;
    if (this.phase === 'collect' && this.got === 0) {
      from.set(this.teacher.x, 1.2, this.teacher.z);
      this.papers.where(this.mine, from, to);
      follow = clamp(Math.atan2(to.x - seat.x, seat.z - 0.1 - to.z), -1.1, 1.1);
      low2 = -0.16;
    }
    this.wide +=
      (Number(this.phase === 'collect' && this.got > 0) - this.wide) *
      ease(5, dt);
    const w = this.wide;
    this.follow += (follow - this.follow) * ease(3.2, dt);
    this.dip += (low2 - this.dip) * ease(3.2, dt);
    // Leaning over: a little back from the neighbour and over the own desk, so
    // that one looks into a face and not into hair.
    this.you.root.visible = over < 0.25;
    stage.film(
      dt,
      (seat.x - l * LEANS.back) * u +
        (desk.x + (p.x - 0.5) * 0.09 * (1 - w) + 0.09 * w) * d,
      (1.3 - over * LEANS.down) * u + (desk.top + 0.42 + 0.24 * w) * d,
      (seat.z - 0.13 - over * LEANS.ahead) * u +
        (desk.z + (p.y - 0.5) * 0.2 * (1 - w) + 0.18 + 0.1 * w) * d,
      ((this.headUp ? view.yaw : 0) + this.follow) * u + l * LEANS.turn,
      (-0.12 + this.dip + (this.headUp ? view.pitch : 0)) * u - 1.16 * d,
      60 * u + 31 * d,
      10,
    );
  }

  // --------------------------------------------------------------------- hud

  private get goal(): string {
    const { answers, phase } = this;
    switch (phase) {
      case 'books':
        return this.book?.shut ? 'Look at the teacher' : 'Close your book: E';
      case 'deal':
        return this.got >= 1
          ? 'Leave it face down until “Start”'
          : this.taking || !waits(this.mine)
            ? 'Papers are coming along the row'
            : 'Take one paper and pass the rest on: E';
      case 'count':
        return 'Wait for “Start”';
      case 'write':
        if (this.leaning) return 'They only say which box is wrong';
        return answers.full
          ? 'All ticked. Look over it, then hand it in: E'
          : `Question ${answers.at + 1} of ${COUNT}: tick a box, 1 to 4`;
      case 'collect':
        return this.got > 0 && !this.taking && waits(this.mine)
          ? 'Put your paper on the bundle: E'
          : 'The teacher collects the papers';
      case 'mark':
        return 'The red pen is at work';
      default:
        return 'Your paper is back. Stand up: E';
    }
  }

  /** The keys that do something now. */
  private get keys(): ClassroomHud['keys'] {
    const { answers, phase, t } = this;
    const e = (label: string) => ({ key: 'E', label });
    const turn = { key: 'Space', label: 'turn the sheet' };
    switch (phase) {
      case 'books':
        return this.shutting ? [] : [e('close your book')];
      case 'deal':
        return this.got === 0 && !this.taking && waits(this.mine)
          ? [e('take one paper')]
          : [];
      case 'write': {
        const tick = { key: '1–4 or click', label: 'tick a box' };
        const rest = [
          turn,
          { key: 'A D', label: 'hold: ask a neighbour' },
          { key: 'W', label: 'hold: look up' },
        ];
        return answers.full
          ? [e('hand it in'), tick, ...rest]
          : [tick, ...rest, e(this.wantHand ? 'hand in anyway' : 'hand in')];
      }
      case 'collect':
        return this.got > 0 && !this.taking && waits(this.mine)
          ? [e('hand your paper in')]
          : [];
      case 'mark':
        return t > 0.8 && this.marking < COUNT ? [e('mark it faster')] : [];
      case 'back':
        return t > 0.8 ? [e('stand up'), turn] : [];
      default:
        return [];
    }
  }

  hud() {
    const { phase, stage, answers } = this;
    const live = phase === 'write';
    const classroom: ClassroomHud = {
      chips: live
        ? [
            { label: 'Ticked', value: `${answers.done} of ${COUNT}` },
            { label: 'To pass', value: `${PASS} right` },
          ]
        : [],
      clock: live
        ? { left: this.left, total: SECONDS, label: 'seconds left' }
        : undefined,
      meters:
        live && (this.leaning || this.watch.suspicion > 0.02)
          ? [
              {
                id: 'suspicion',
                label: 'Suspicion',
                value: this.watch.suspicion,
                tone: 'danger',
              },
            ]
          : [],
      captions: stage.talk.shown,
      toast: stage.talk.toast,
      keys: this.keys,
      compact: true,
      reads: true,
      watched: live && this.leaning ? Math.min(1, this.seen) : 0,
      state: [
        phase,
        this.teacher.doing,
        answers.at,
        answers.done,
        answers.questions[answers.at]!.answer,
        this.caught,
        waits(this.mine) ? 'here' : '',
      ].join('|'),
    };
    return {
      score: `${answers.done} of ${COUNT} ticked`,
      status: this.goal,
      help: '1–4 tick · Esc menu',
      goal: this.goal,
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

/** Straight over a sheet, a little behind the pen. */
function onPaper(dt: number, stage: ClassStage, d: Desk, x: number, y: number) {
  const c = Math.cos(d.yaw);
  const lx = (x - 0.5) * 0.09,
    // The whole page is in the picture, so the camera stays in front of the head.
    lz = (y - 0.5) * 0.04 + 0.13;
  stage.film(dt, d.x + c * lx, d.top + 0.41, d.z + c * lz, d.yaw, -1.26, 42, 9);
}

/** The notebook of the player (own-desk.ts): its left half folds over. */
class Book {
  /** 0 open … 1 shut and pushed away. */
  shut = 0;
  private readonly fold = new Group();

  private constructor(private readonly book: Group) {
    // Left leaf and left cover come first (own-desk.ts).
    this.fold.add(...book.children.slice(0, 2));
    // Shut, the cover shows its other side.
    for (const o of this.fold.children)
      if (o instanceof Mesh)
        (o.material as MeshStandardMaterial).side = DoubleSide;
    book.add(this.fold);
  }
  static of(stage: ClassStage): Book | undefined {
    const desk = stage.frame.getObjectByName('own-desk');
    const book = desk?.children[0];
    return book instanceof Group && book.children.length === 4
      ? new Book(book)
      : undefined;
  }
  update(dt: number) {
    if (this.shut <= 0 || this.shut >= 1) return;
    this.shut = Math.min(1, this.shut + dt / 1.15);
    const k = smooth(clamp(this.shut / 0.42, 0, 1)),
      away = smooth(clamp((this.shut - 0.5) / 0.5, 0, 1));
    this.fold.rotation.z = -Math.PI * k;
    this.fold.position.y = 0.012 * k;
    this.book.position.set(-0.03 - 0.3 * away, 0, -0.5 - 0.02 * away);
    this.book.rotation.y = 0.07 + 0.2 * away;
  }
  /** Where the hand has it, in the room. */
  grip(d: Desk, out: Vector3) {
    const k = smooth(clamp(this.shut / 0.42, 0, 1)),
      away = smooth(clamp((this.shut - 0.5) / 0.5, 0, 1));
    return out.set(
      d.x - 0.03 + Math.cos(Math.PI * (1 - k)) * 0.11 - 0.3 * away,
      d.top + 0.035 + Math.sin(Math.PI * k) * 0.13,
      d.z + 0.02,
    );
  }
}

const SIGN = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif";
/** On the projector: the count at the start, then the time that is left. */
class Wall {
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private readonly light: MeshBasicMaterial | undefined;
  private shown = '';

  constructor(
    stage: ClassStage,
    private readonly name: string,
  ) {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 320;
    this.g = c.getContext('2d', { alpha: false })!;
    this.texture = stage.own(new CanvasTexture(c));
    this.texture.colorSpace = SRGBColorSpace;
    const s = stage.room.screen;
    this.light = stage.own(
      new MeshBasicMaterial({ map: this.texture, color: 0xeeeeee }),
    );
    const m = new Mesh(
      stage.own(new PlaneGeometry(s.width, s.height)),
      this.light,
    );
    m.position.set(s.x, s.y, s.z + 0.012);
    m.name = 'quiz-slide';
    stage.frame.add(m);
    this.big('Quiz');
  }
  big(text: string) {
    const { g } = this;
    if (!g || text === this.shown) return;
    this.shown = text;
    g.fillStyle = '#f5f2e6';
    g.fillRect(0, 0, 512, 320);
    g.fillStyle = '#1d3f94';
    g.fillRect(0, 0, 512, 46);
    g.fillStyle = '#fff';
    g.font = `600 24px ${SIGN}`;
    g.fillText('Class quiz', 20, 32);
    g.textAlign = 'right';
    g.fillText(this.name, 492, 32);
    g.textAlign = 'center';
    g.fillStyle = '#1b2148';
    g.font = `700 ${text.length > 5 ? 96 : 170}px ${SIGN}`;
    g.fillText(text, 256, text.length > 5 ? 215 : 242);
    g.textAlign = 'left';
    this.texture!.needsUpdate = true;
  }
  time(left: number) {
    const s = Math.ceil(left);
    this.big(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  }
  power(on: boolean) {
    this.light?.color.setHex(on ? 0xeeeeee : 0x050505);
  }
}

export const startSurprise = (ctx: MiniGameContext): Session =>
  onStage(() => new SurpriseQuiz(ctx));
