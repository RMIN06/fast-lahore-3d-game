import { CylinderGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { heartbeat, fx, lookTo, mayScare, shake } from '../../fx/screen';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import { noteResult } from '../../systems/best-results';
import type { Noted } from '../../systems/best-results';
import type { FxLoop } from '../../fx/sound';
import { reward } from '../../state/conduct-store';
import type { Athlete } from '../sports/athlete';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameResult,
  Session,
} from '../types';
import type { Card, ClassroomHud } from './hud';
import { crumple, paperMaterial } from './paper';
import { CLAP, COUGH, NOD, SHAKE, SIT_BORED, SIT_LISTEN } from './poses';
import {
  AIM,
  BREATH,
  PATIENCE,
  breathe,
  choicesOf,
  fogOf,
  lost,
  newNerves,
  pulse,
  sayRight,
  sayWrong,
  starsOf,
  stretch,
  walkFear,
} from './presentation-rules';
import type { Choice } from './presentation-rules';
import { shuffled } from './quiz-rules';
import { fillSeats } from './room';
import type { Seat } from './room';
import { Slides } from './slides';
import { CUT, ClassStage, clamp, ease, onStage } from './stage';
import {
  CHALK_THROW,
  JERK,
  ONE_CLAP,
  SIT_SLEEP,
  THANKS,
  speakerStance,
} from './stage-fright';
import { TOPICS } from './talks';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';

// Presentation day: stage fright from the inside. The way to the front gets
// longer with every step, the heart beats over the words, all faces stare. The
// sentence that fits the slide brings the room back, step by step.

type Phase =
  | 'called'
  | 'walk'
  | 'front'
  | 'slide'
  | 'choose'
  | 'said'
  | 'oops'
  | 'sleeper'
  | 'woke'
  | 'ask'
  | 'question'
  | 'answered'
  | 'ovation'
  | 'flop'
  | 'end';

/** After this slide somebody falls asleep. */
const SLEEPY = 1;
/** Seconds of the scenes that run by themselves. */
const LONG: Partial<Record<Phase, number>> = {
  called: 2.6,
  slide: 2.7,
  said: 3.9,
  oops: 3.4,
  woke: 3.4,
  ask: 3.1,
  answered: 4,
  ovation: 10,
  flop: 6.6,
};
/** The paper ball: when it is thrown and how long it flies. */
const THROWN = 1.7,
  FLIGHT = 0.95;
const SEATED = 1.17,
  STANDING = 1.62;
const PRAISE = [
  'Good start.',
  'They listen.',
  'They write!',
  'Wah!',
  'Shabash!',
];
const TUT = [
  'Beta… look at your slide.',
  'Hmm. Is that on the slide?',
  'Slowly. Read the title first.',
];

interface Flying {
  mesh: Mesh;
  from: Vector3;
  to: Vector3;
  /** 0..1, and how long it takes (s). */
  k: number;
  time: number;
  high: number;
  land: (() => void) | undefined;
}

export class Presentation implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly stage: ClassStage;
  private readonly slides: Slides;
  private readonly teacher: TeacherActor;
  private readonly you: Athlete;
  private readonly hands = speakerStance();
  private readonly sleeper: { body: Athlete; seat: Seat };
  private readonly friend: { body: Athlete; seat: Seat };
  private readonly thrower: Seat;
  private readonly home: Seat;
  /** The way to the lectern: corners, and how far each one is from the seat. */
  private readonly way: { x: number; z: number; d: number }[] = [];
  private readonly eye = new Vector3();
  private readonly chalk: Flying;
  private readonly ball: Flying;
  private readonly tense: FxLoop;
  private clapping: FxLoop | undefined;

  private topic: number;
  nerves = newNerves();
  phase: Phase = 'called';
  private t = 0;
  private clock = 0;
  slide = 0;
  private inhaled = false;
  choices: Choice[] = [];
  private struck: number[] = [];
  /** For friends: 10 × slide + the wrong sentence, or 100 + a slide that is told. */
  private readonly said: number[] = [];
  /** Sentences that did not work for a friend. */
  private readonly bad = new Set<string>();
  private walked = 0;
  private stepped = 0;
  private breath = 0;
  /** The lens follows the fear like a spring. */
  private lens = 0.2;
  private lensRate = 0;
  private yaw = 0;
  private pitch = 0;
  private cut = true;
  private snore = 0;
  private called = 0;
  private asleep = false;
  private ticks = 0;
  private done = 0;
  private lit = -1;
  private noHead: { scale: Vector3 } | undefined;
  private outcome: MiniGameResult | undefined;
  private wonOnce = false;

  constructor(private readonly ctx: MiniGameContext) {
    fxWant('class', 'heart');
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    this.topic = Math.floor(
      (ctx.luck?.('topic') ?? ctx.random)() * TOPICS.length,
    );
    this.slides = new Slides(stage, TOPICS);
    const { lectern } = room;
    this.eye.set(lectern.x, STANDING, lectern.z - 0.5);

    // Everybody has a place first: the player next to the aisle.
    const aisle = room.aisles.reduce(
      (a, b) => (Math.abs(b) < Math.abs(a) ? b : a),
      room.aisles[0] ?? 0,
    );
    const best = (cost: (s: Seat) => number, not: readonly Seat[] = []) =>
      room.seats
        .filter((s) => !not.includes(s))
        .reduce((a, b) => (cost(b) < cost(a) ? b : a));
    const row = Math.min(2, room.rows.length - 1);
    this.home = best((s) => Math.abs(s.row - row) * 3 + Math.abs(s.x - aisle));
    const side = Math.sign(lectern.x - aisle) || 1;
    const sleepy = best(
      (s) => Math.abs(s.row - 1) * 2 + Math.abs(s.x - (aisle + side * 1.4)),
      [this.home],
    );
    const near = best(
      (s) => s.row * 2 + Math.abs(s.x - lectern.x + side * 0.7),
      [this.home, sleepy],
    );
    const last = room.rows.length - 1;
    this.thrower = best(
      (s) => (last - s.row) * 2 + Math.abs(s.x - (aisle - side * 1.2)),
      [this.home, sleepy, near],
    );
    const taken = [this.home, sleepy, near];
    const seats = fillSeats(room, undefined, 33, `talk:${room.spaceId}`, taken);
    if (!seats.includes(this.thrower)) seats.push(this.thrower);
    stage.fill(seats);
    stage.bring([...seats, ...taken]);
    this.sleeper = {
      seat: sleepy,
      body: stage.athlete('listener:Fahad', 'male', '#5a2b30', SIT_BORED),
    };
    this.friend = {
      seat: near,
      body: stage.athlete('listener:Saad', 'male', '#3a6ea5', SIT_LISTEN),
    };
    for (const p of [this.sleeper, this.friend])
      p.body.place(p.seat.x, 0, p.seat.z, 0);

    this.you = stage.athlete('you', 'male', '#2f5d8a', this.hands, {
      you: true,
    });
    this.you.place(this.eye.x, 0, this.eye.z, Math.PI);

    this.teacher = new TeacherActor(stage, TEACHERS[0]!, ctx.random);
    this.teacher.board.fill(2);
    // The teacher listens from the back of the room.
    const back = Math.min(room.depth - 0.6, room.rows[last]! + 0.9);
    this.teacher.body.place(aisle, 0, back, 0);
    this.teacher.stay(aisle, back, this.eye.x, this.eye.z);

    const front = Math.min(room.rows[0]! - 0.95, lectern.z + 0.95);
    const beside = lectern.x - side * 0.86;
    let d = 0;
    for (const [x, z] of [
      [this.home.x, this.home.z - 0.12],
      [aisle, this.home.z - 0.3],
      [aisle, front + 0.35],
      [aisle + side * 0.5, front],
      [beside - side * 0.2, front - 0.1],
      [beside, this.eye.z + 0.1],
      [this.eye.x, this.eye.z],
    ] as const) {
      const p = this.way[this.way.length - 1];
      if (p) d += Math.hypot(x - p.x, z - p.z);
      this.way.push({ x, z, d });
    }

    const piece = new Mesh(
      stage.own(new CylinderGeometry(0.009, 0.011, 0.075, 8)),
      stage.own(new MeshStandardMaterial({ color: '#fbfaf5', roughness: 0.9 })),
    );
    const paper = new Mesh(stage.own(crumple(5, 0.07)), paperMaterial(stage));
    paper.castShadow = piece.castShadow = true;
    this.chalk = this.thing(piece);
    this.ball = this.thing(paper);
    this.tense = fxLoop('fx-class-tense', { gain: 0 });
    this.reset();
  }

  private thing(mesh: Mesh): Flying {
    mesh.visible = false;
    this.stage.frame.add(mesh);
    return {
      mesh,
      from: new Vector3(),
      to: new Vector3(),
      k: 1,
      time: 1,
      high: 0,
      land: undefined,
    };
  }

  private reset() {
    this.nerves = newNerves();
    this.slide = 0;
    this.walked = this.stepped = this.breath = 0;
    this.lens = this.nerves.fear;
    this.lensRate = 0;
    this.asleep = false;
    this.sleeper.body.stand(SIT_BORED);
    this.ball.mesh.visible = this.chalk.mesh.visible = false;
    for (const m of this.stage.mates) m.up = false;
    this.seatFriends(false);
    this.clapping?.stop(0.6);
    this.clapping = undefined;
    this.slides.show(this.topic, 0, 0);
    this.stage.view.yaw = this.stage.view.pitch = 0;
    this.go('called');
    this.cut = true;
  }

  /** The best in this browser, noted when the report card comes. */
  private noted: Noted | undefined;
  private go(phase: Phase) {
    if (phase === 'end')
      this.noted = noteResult('presentation', 'talk', {
        stars: starsOf(this.nerves),
        mistakes: this.nerves.mistakes,
      });
    this.phase = phase;
    this.t = 0;
    this.done = 0;
    this.stage.forget();
  }

  private get talkNow() {
    return TOPICS[this.topic]!;
  }
  /** A moment of a scene, once. */
  private at(seconds: number, n: number): boolean {
    if (this.done >= n || this.t < seconds) return false;
    this.done = n;
    return true;
  }
  /** To the right of straight ahead, for the speaker who looks at the class. */
  private angle(x: number, z: number) {
    return Math.atan2(-(x - this.eye.x), z - this.eye.z);
  }
  private get low() {
    return this.stage.avatar.body === 'male';
  }
  private voice(name: string, gain = 1) {
    fxPlay(`fx-class-${name}-${this.low ? 'low' : 'high'}`, { gain });
  }
  private hear(name: string, x: number, z: number, gain = 1, y = 1.2) {
    fxPlay(`fx-class-${name}`, { at: this.stage.world(x, y, z), gain });
  }

  // ------------------------------------------------------------------- frame

  /** Behind the start card: the player's own chair, a quiet class. */
  whileCard(dt: number) {
    this.clock += dt;
    this.stage.warmOnCard(this.clock);
    this.stage.attention.set(this.eye.x * 0.4, 1.5, 0.6);
    this.picture(dt);
    // Mouse and keys of the card are not for the game.
    this.stage.view.yaw = this.stage.view.pitch = 0;
  }

  update(dt: number) {
    this.t += dt;
    this.clock += dt;
    this.play(dt);
    this.fear(dt);
    this.picture(dt);
  }

  private play(dt: number) {
    const { ctx, stage } = this;
    const over = this.t > (LONG[this.phase] ?? Infinity);
    switch (this.phase) {
      case 'called':
        this.call();
        if (over || (this.t > 1 && this.forward())) this.go('walk');
        break;
      case 'walk':
        this.walk(dt);
        break;
      case 'front':
        this.face(dt);
        break;
      case 'slide':
        if (this.at(0.55, 1)) {
          fxPlay('fx-class-remote');
          this.slides.show(this.topic, this.slide, 0);
        }
        if (over) {
          this.choices = choicesOf(
            this.talkNow.slides[this.slide]!,
            ctx.random,
          );
          this.struck = [];
          this.cross();
          this.cut = true;
          this.go('choose');
        }
        break;
      case 'choose':
      case 'question':
        this.choosing(dt);
        break;
      case 'said':
        for (let i = 1; i <= 3; i += 1)
          if (this.at(0.35 + i * 0.75, i)) {
            this.slides.show(this.topic, this.slide, i);
            fxPlay('fx-class-remote', { gain: 0.5, rate: 1.3 });
          }
        if (over) this.further();
        break;
      case 'oops':
        this.oops();
        if (over) {
          if (lost(this.nerves)) this.go('flop');
          else this.go('choose');
        }
        break;
      case 'sleeper':
        this.wake(dt);
        break;
      case 'woke':
        if (over) this.nextSlide();
        break;
      case 'ask':
        if (this.at(0.7, 1)) {
          stage.talk.say(this.teacher.who.name, 'One question, beta.', 'top');
          this.hear('mumble-low', this.teacher.x, this.teacher.z, 1.6, 1.6);
          this.teacher.explain();
        }
        if (over) {
          const { options } = this.talkNow.question;
          this.choices = shuffled(
            options.map((text, i) => ({ text, right: i === 0 })),
            ctx.random,
          );
          this.struck = [];
          this.cross();
          this.go('question');
        }
        break;
      case 'answered':
        if (over) this.go(lost(this.nerves) ? 'flop' : 'ovation');
        break;
      case 'ovation':
        this.ovation();
        if (over) this.finish();
        break;
      case 'flop':
        this.flop();
        if (over) this.finish();
        break;
      default:
        if (this.t < 0.6) break;
        if (
          stage.space() ||
          ctx.input.consume('primary') ||
          ctx.input.consume('choice1') ||
          stage.pressed('Enter')
        )
          this.act('again');
        else if (ctx.input.consume('choice2')) this.act('leave');
    }
    this.fly(this.chalk, dt);
    this.fly(this.ball, dt);
  }

  private forward() {
    return this.stage.axes().up > 0;
  }
  private get holding() {
    return this.stage.held('Space') || this.ctx.input.isHeld('jump');
  }

  /** The name is called, and thirty heads turn. */
  private call() {
    const { stage, teacher } = this;
    if (this.at(0.35, 1)) {
      stage.talk.say(
        teacher.who.name,
        'Next presentation… you, please.',
        'top',
      );
      this.hear('name-low', teacher.x, teacher.z, 1.6, 1.6);
      stage.glance(1, this.home.x, 1.2, this.home.z, 3.4);
    }
    if (this.at(1.3, 2)) {
      fxPlay('fx-class-creak');
      stage.talk.say('Saad', 'Best of luck, yaar!', 'left', 'whisper', 2.4);
      this.hear('mumble-low', this.friend.seat.x, this.friend.seat.z, 0.5);
    }
  }

  /** W: every step echoes, and the front does not come nearer. */
  private walk(dt: number) {
    const { stage, way, nerves } = this;
    const all = way[way.length - 1]!.d;
    const on = this.forward();
    const pace = 1.72 - 0.6 * nerves.fear;
    if (on) {
      this.walked = Math.min(all, this.walked + pace * dt);
      this.stepped += pace * dt;
      if (this.stepped > 0.66) {
        this.stepped = 0;
        stage.sound('step-tile', undefined, 0, 0, 0.75);
        // The room answers.
        stage.sound('step-tile', undefined, 0, 0, 0.28 * nerves.fear, 0.17);
      }
    }
    const k = this.walked / all;
    nerves.fear = Math.max(nerves.fear, walkFear(k));
    if (k > 0.3 && this.at(0, 1)) this.hear('giggle', -1.4, 7, 0.7);
    if (k > 0.62 && this.at(0, 2)) {
      stage.sound('cough-low', 1.4, 1.2, 7, 0.6);
      this.hear('creak', 1, 5, 1);
    }
    if (k >= 1) this.go('front');
  }

  /** Behind the lectern. Everybody waits. One breath. */
  private face(dt: number) {
    const { stage } = this;
    if (this.at(0.9, 1)) this.hear('creak', -1.6, 4.6);
    if (this.at(1.9, 2)) {
      stage.sound('cough-high', -2.2, 1.2, 6, 0.8);
      stage.talk.say('Somebody', '*khh*', 'right', 'sound', 1);
    }
    if (this.t < 1.5) return;
    if (this.holding) {
      if (!this.breath) fxPlay('fx-class-breath-in');
      this.breath += dt;
      breathe(this.nerves, dt * 1.4, 0.55);
    } else if (this.breath > 0) this.breath = Math.max(0, this.breath - dt);
    if (this.breath < BREATH) return;
    fxPlay('fx-class-breath-out');
    this.breath = 0;
    this.shot();
  }
  /** Over the heads of the last rows: the slide, and somebody very small. */
  private shot() {
    this.go('slide');
    this.cut = true;
  }

  private choosing(dt: number) {
    const { ctx, stage, nerves } = this;
    if (this.holding) {
      if (!this.inhaled) fxPlay('fx-class-breath-in', { gain: 0.8 });
      this.inhaled = true;
      this.breath = Math.min(1, this.breath + dt * 1.6);
      breathe(nerves, dt);
    } else {
      if (this.inhaled) fxPlay('fx-class-breath-out', { gain: 0.8 });
      this.inhaled = false;
      this.breath = Math.max(0, this.breath - dt * 1.4);
    }
    for (let i = 0; i < this.choices.length; i += 1)
      if (
        ctx.input.consume(`choice${(i + 1) as 1 | 2 | 3}`) &&
        !this.struck.includes(i)
      )
        return this.say(i);
    if (this.t > PATIENCE) this.say(undefined);
    // Nobody waits for ever, and everybody can hear that.
    else if (this.t > PATIENCE * 0.6 && this.at(0, 3)) {
      stage.sound('cough-low', 2.2, 1.2, 6.5, 0.7);
      this.hear('creak', -1, 4.4);
    }
  }

  /** One talk for all: what went wrong for a friend you need not say again. */
  forFriends() {
    return this.said;
  }
  fromFriend(fact: number, name: string) {
    const { stage, nerves } = this;
    if (fact >= 100) {
      nerves.fear = Math.max(0.12, nerves.fear - 0.06);
      stage.talk.cheer(
        `${name} has told slide ${fact - 99}. You can do it, too!`,
      );
      return true;
    }
    const text = this.talkNow.slides[Math.floor(fact / 10)]?.wrong[fact % 10];
    if (text) this.bad.add(text);
    this.cross();
    return true;
  }
  private cross() {
    this.choices.forEach((c, i) => {
      if (this.bad.has(c.text) && !this.struck.includes(i)) this.struck.push(i);
    });
  }

  private say(i: number | undefined) {
    const { stage, nerves, teacher } = this;
    const picked = i === undefined ? undefined : this.choices[i];
    const asked = this.phase === 'question';
    this.breath = 0;
    stage.talk.clear();
    stage.talk.say(
      'You',
      picked?.text ?? 'Umm… I… umm…',
      'top',
      picked ? 'say' : 'whisper',
      picked ? 3.4 : 2,
    );
    if (picked) this.voice('mumble');
    else stage.sound('cough-high', undefined, 0, 0, 0.3);
    if (asked) {
      const { reply } = this.talkNow.question;
      if (picked?.right) sayRight(nerves);
      else sayWrong(nerves);
      teacher.body.play(picked?.right ? NOD : SHAKE);
      stage.talk.say(
        teacher.who.name,
        picked?.right
          ? reply.replace(/^Right\. /, 'Right! ')
          : reply.replace(/^Right\. /, 'Not quite. '),
        'top',
        'say',
        4,
      );
      fxPlay('fx-class-mumble-low', {
        at: stage.world(teacher.x, 1.6, teacher.z),
        gain: 1.4,
        delay: 1.2,
      });
      return this.go('answered');
    }
    if (picked?.right) {
      sayRight(nerves);
      this.said.push(100 + this.slide);
      stage.talk.cheer(PRAISE[this.slide]!, true, 1.6);
      stage.sound('ui-confirm', undefined, 0, 0, 0.5);
      stage.react('study.write', 5 + this.slide * 3, 3.2, this.ctx.random);
      if (this.slide >= 2) this.friend.body.play(NOD);
      return this.go('said');
    }
    if (i !== undefined) {
      this.struck.push(i);
      const k = this.talkNow.slides[this.slide]!.wrong.indexOf(picked!.text);
      if (k >= 0) this.said.push(this.slide * 10 + k);
    }
    this.go('oops');
  }

  /** It was the wrong one. First nothing, then the back row. */
  private oops() {
    const { stage, nerves, teacher } = this;
    if (this.at(0.85, 1)) {
      sayWrong(nerves);
      this.lensRate += 1.2;
      shake(0.02, 0.5);
      fxPlay('fx-class-gasp', { gain: 0.8 });
    }
    if (this.at(1.35, 2)) {
      this.hear('giggle', -1.5, 6.5, 1.3);
      stage.react('social.sitLaugh', 5, 1.8, this.ctx.random);
    }
    if (this.at(1.9, 3) && !lost(nerves)) {
      stage.talk.say(
        teacher.who.name,
        TUT[(nerves.mistakes + 2) % TUT.length]!,
        'top',
        'say',
        3,
      );
      this.hear('mumble-low', teacher.x, teacher.z, 1.3, 1.6);
    }
  }

  private further() {
    if (this.slide === SLEEPY && !this.asleep) {
      this.asleep = true;
      this.snore = 0.6;
      this.called = 0;
      this.sleeper.body.stand(SIT_SLEEP);
      this.go('sleeper');
    } else this.nextSlide();
  }
  private nextSlide() {
    if (this.slide + 1 < this.talkNow.slides.length) {
      this.slide += 1;
      this.shot();
    } else this.go('ask');
  }

  // ------------------------------------------------------- the one who sleeps

  private wake(dt: number) {
    const { stage, ctx, sleeper } = this;
    const { x, z } = sleeper.seat;
    if ((this.snore -= dt) <= 0) {
      this.snore = 2.5;
      this.hear('snore', x, z, 1.5, 0.9);
      stage.talk.say('Fahad', 'khrrr…', 'right', 'sound', 1.4);
      if (ctx.random() < 0.6) stage.glance(0.3, x, 0.9, z, 1.4);
    }
    if (this.t < 0.7) return;
    if (ctx.input.consume('primary') && this.chalk.k >= 1) this.throwChalk();
    else if (stage.pressed('KeyC') || ctx.input.consume('choice2')) {
      this.you.play(ONE_CLAP);
      fxPlay('fx-class-clap', { delay: 0.15 });
      shake(0.012, 0.25);
      stage.react('crowd.sitOhNo', 4, 1.2, ctx.random);
      this.awake('What? Is it lunch?', 0.25);
    } else if (ctx.input.consume('interact') || ctx.input.consume('choice3')) {
      this.called += 1;
      stage.talk.say('You', this.called > 1 ? 'FAHAD!' : 'Fahad?', 'top');
      this.voice('name', this.called > 1 ? 1.7 : 0.9);
      if (this.called > 1)
        this.awake('I was listening! With closed eyes.', 0.4);
      else {
        this.snore = 3;
        stage.talk.say('Fahad', 'Five more minutes, Ammi…', 'right', 'whisper');
        fxPlay('fx-class-mumble-low', {
          at: stage.world(x, 0.9, z),
          gain: 0.7,
          delay: 0.6,
        });
        fxPlay('fx-class-giggle', { delay: 1.3, gain: 0.8 });
      }
    }
  }

  private throwChalk() {
    const { stage, chalk, eye, sleeper } = this;
    const head = { x: sleeper.seat.x, y: 1.02, z: sleeper.seat.z - 0.3 };
    const far = Math.hypot(head.x - eye.x, head.z - eye.z);
    const da = this.angle(head.x, head.z) - (this.yaw - Math.PI),
      dp = Math.atan2(head.y - STANDING, far) - this.pitch;
    const hit = Math.hypot(da, dp) < AIM;
    this.you.play(CHALK_THROW);
    this.hear('chalk-throw', eye.x, eye.z);
    const a = this.yaw - Math.PI;
    chalk.from.set(eye.x - 0.22, 1.56, eye.z + 0.42);
    // Past him it flies on to a desk.
    const beyond = Math.min(far + 0.9, stage.room.depth - eye.z - 0.8);
    if (hit) chalk.to.set(head.x, head.y, head.z);
    else
      chalk.to.set(
        eye.x - Math.sin(a) * beyond,
        clamp(STANDING + Math.tan(this.pitch) * beyond, 0.8, 1.6),
        eye.z + Math.cos(a) * beyond,
      );
    chalk.time = 0.2 + far * 0.07;
    chalk.high = 0.22;
    chalk.k = 0;
    chalk.mesh.visible = true;
    chalk.land = () => {
      this.hear('chalk', chalk.to.x, chalk.to.z, 1.2);
      if (hit) return this.awake('PRESENT, SIR!', 0);
      stage.talk.say('Somebody', 'Ow! Yaar, not me!', 'right', 'shout', 2);
      this.hear('oye-low', chalk.to.x, chalk.to.z, 0.8);
      stage.react('social.giggle', 4, 1.6, this.ctx.random);
    };
  }

  private awake(says: string, delay: number) {
    const { stage, sleeper, nerves } = this;
    const { x, z } = sleeper.seat;
    sleeper.body.stand(SIT_LISTEN);
    sleeper.body.play(JERK, 0, 1);
    stage.talk.say('Fahad', says, 'right', 'shout', 2.8);
    fxPlay('fx-class-present-low', { at: stage.world(x, 1.2, z), delay });
    fxPlay('fx-class-laughter', { delay: delay + 0.8, gain: 0.9 });
    stage.glance(1, x, 1.2, z, 2.2);
    stage.react('social.sitLaugh', 12, 2.6, this.ctx.random);
    // To laugh together is as good as a right sentence.
    nerves.fear = Math.max(0.1, nerves.fear - 0.12);
    this.go('woke');
  }

  private fly(f: Flying, dt: number) {
    if (f.k >= 1) return;
    f.k = Math.min(1, f.k + dt / f.time);
    f.mesh.position.lerpVectors(f.from, f.to, f.k);
    f.mesh.position.y += Math.sin(Math.PI * f.k) * f.high;
    f.mesh.rotation.x += dt * 17;
    f.mesh.rotation.z += dt * 9;
    if (f.k >= 1) {
      f.mesh.visible = false;
      f.land?.();
    }
  }

  // ----------------------------------------------------------------- endings

  /** Silence. One pair of hands. Then all of them, standing. */
  private ovation() {
    const { stage, friend, teacher } = this;
    if (this.at(1.5, 1)) {
      friend.body.play(CLAP);
      for (let i = 0; i < 4; i += 1)
        fxPlay('fx-class-clap', {
          at: stage.world(friend.seat.x, 1.2, friend.seat.z),
          gain: 0.6,
          delay: 0.1 + i * 0.32,
        });
    }
    if (this.at(2.5, 2)) {
      stage.react('crowd.sitApplaud', 6, 1.5, this.ctx.random);
      stage.sound('applause', 0, 1.2, 5, 0.4);
    }
    if (this.at(3.3, 3)) {
      this.hear('stand', 0, 5, 1.6);
      this.clapping = fxLoop('fx-class-ovation', { gain: 0 });
      this.seatFriends(true);
      for (const m of stage.mates) {
        m.act = undefined;
        // From the front to the back, like a wave.
        const wait = (m.seat.row * 0.16 + m.habit * 0.3) * 1.2;
        m.up = true;
        stage.play(m, 'crowd.applaud', 60, wait);
      }
    }
    if (this.at(4.4, 4))
      stage.talk.say(teacher.who.name, 'Shabash! That was a talk.', 'top');
    if (this.at(5.2, 5)) {
      stage.talk.say('Saad', 'Zabardast, yaar!', 'left', 'shout', 2.6);
      this.cut = true;
      this.you.play(THANKS);
    }
    if (this.t > 3.3)
      this.clapping?.set({ gain: Math.min(1, (this.t - 3.3) / 1.4) });
  }
  private seatFriends(up: boolean) {
    for (const p of [this.friend, this.sleeper]) {
      const { x, z } = p.seat;
      p.body.place(x, 0, up ? z - 0.3 : z, 0);
      p.body.stand(up ? STAND_CLAP : SIT_LISTEN);
    }
  }

  /** No word comes. Something else does. */
  private flop() {
    const { stage, ball, thrower, eye, teacher } = this;
    if (this.at(0.4, 1)) stage.talk.say('You', '…', 'top', 'whisper', 1.4);
    if (this.at(THROWN - 0.35, 2))
      this.hear('chalk-throw', thrower.x, thrower.z);
    if (this.at(THROWN, 3)) {
      ball.from.set(thrower.x + 0.2, 1.45, thrower.z - 0.3);
      // Right between the eyes, wherever fear has pushed the lens.
      const { forward } = stretch(clamp(this.lens, 0, 1.15));
      ball.to.set(eye.x, STANDING - 0.03, eye.z + 0.24 + forward);
      ball.time = FLIGHT;
      ball.high = 0.75;
      ball.k = 0;
      ball.mesh.visible = true;
      ball.land = () => {
        stage.sound('paper-hit', undefined, 0, 0, 1);
        shake(0.05, 0.45);
        this.lensRate -= 2;
        // Down onto the laptop, and there it stays.
        ball.mesh.visible = true;
        ball.from.copy(ball.to);
        ball.to.set(eye.x - 0.05, 1.22, eye.z + 0.36);
        ball.time = 0.4;
        ball.high = 0.05;
        ball.k = 0;
        ball.land = () => {
          ball.mesh.visible = true;
          stage.sound('paper-crumple', undefined, 0, 0, 0.4);
        };
      };
    }
    if (this.at(THROWN + 2, 4)) {
      stage.sound('cough-low', -1, 1.2, 6, 0.8);
      stage.talk.say('Somebody', '*khh*', 'left', 'sound', 1.1);
      teacher.body.play(COUGH);
    }
    if (this.at(THROWN + 2.9, 5)) {
      stage.talk.say(
        teacher.who.name,
        'Bas, beta. Drink some water. Then once more.',
        'top',
        'say',
        3,
      );
      this.hear('mumble-low', teacher.x, teacher.z, 1.4, 1.6);
    }
  }

  private finish() {
    const good = !lost(this.nerves);
    if (good && !this.wonOnce) {
      this.wonOnce = true;
      reward({
        mission: 'presentation',
        points: 10,
        bombs: 1,
        text: 'Mission done: +1 bomb',
      });
    }
    this.go('end');
  }

  // -------------------------------------------------------- what fear does

  private fear(dt: number) {
    const { nerves, phase } = this;
    const quiet = phase === 'flop' && this.t > THROWN + FLIGHT;
    const calm = phase === 'ovation' || phase === 'end' || quiet;
    const fear =
      phase === 'flop' && !quiet
        ? 1
        : calm
          ? lost(nerves)
            ? 0.34
            : 0
          : nerves.fear;
    // A spring: the room jumps away and swings back.
    this.lensRate += ((fear - this.lens) * 34 - this.lensRate * 6.4) * dt;
    this.lens += this.lensRate * dt;
    heartbeat(pulse(fear), 0.35 + fear * 0.65);
    this.tense.set({ gain: fear * 1.1 });
    if (Math.abs(fear - this.lit) > 0.015) {
      this.lit = fear;
      const k = clamp((fear - 0.2) / 0.8, 0, 1),
        full = mayScare() ? 1 : 0.4;
      lookTo(
        {
          edges: k * 0.95 * full,
          grey: k * 0.75 * full,
          black: k * k * 0.2 * full,
        },
        0.5,
      );
    }
    // The clock on the wall is loud when nobody says a word.
    const silent =
      phase === 'front' ||
      phase === 'flop' ||
      (phase === 'ovation' && this.t < 1.5) ||
      ((phase === 'choose' || phase === 'question') && fear > 0.3);
    if ((this.ticks -= dt) <= 0) {
      this.ticks = 1;
      if (silent) this.hear('tick', 1, this.stage.room.depth - 1, 1.6, 2.4);
    }
  }

  // ----------------------------------------------------------------- picture

  private picture(dt: number) {
    const { stage, eye, phase } = this;
    const { fear } = this.nerves;
    const front = phase !== 'called' && phase !== 'walk';
    stage.allEyes = front ? fear > 0.3 : phase === 'walk';
    if (front) stage.attention.copy(eye);
    // Hands that hold on to the wood, and tremble.
    const shiver = front ? Math.max(0, this.lens - 0.25) * 0.011 : 0;
    const [l, r] = [this.hands.tracks.handL[0]!, this.hands.tracks.handR[0]!];
    l[2] = 1.2 + Math.sin(this.clock * 61) * shiver;
    r[2] = 1.2 + Math.sin(this.clock * 57 + 1) * shiver;
    l[1] = -0.23 + Math.sin(this.clock * 47) * shiver;
    this.you.root.visible = front;
    for (const p of [this.friend, this.sleeper])
      if (this.asleep && phase === 'sleeper' && p === this.sleeper)
        p.body.look.set(p.seat.x - 0.3, 0.7, p.seat.z - 0.6);
      else p.body.look.copy(stage.attention);
    if (
      (phase === 'ovation' && this.t > 3.6) ||
      (phase === 'end' && !lost(this.nerves))
    )
      for (const b of [this.friend.body, this.sleeper.body, this.teacher.body])
        if (!b.busy) b.play(CLAP);
    this.camera(dt);
    this.teacher.update(dt, eye.x, eye.z);
    stage.update(dt);
  }

  private camera(dt: number) {
    const { stage, eye, phase, clock } = this;
    const { view } = stage;
    const lens = stretch(clamp(this.lens, 0, 1.15));
    const sway = clamp(this.lens - 0.25, 0, 1);
    const cut = this.cut;
    this.cut = false;
    const rate = cut ? CUT : 14;
    if (phase === 'called' || phase === 'walk') {
      this.head(true);
      this.walking(dt, rate, sway);
    } else if (phase === 'slide') {
      this.head(true);
      const { screen, rows, depth } = stage.room;
      const x = (screen.x + eye.x) / 2,
        z = Math.min(depth - 0.5, rows[rows.length - 1]! + 0.35);
      const push = 0.25 * this.t;
      stage.film(
        dt,
        x * 0.55,
        1.86,
        z - push,
        Math.atan2(x * 0.45, z),
        -0.03,
        31 + 13 * sway,
        rate,
      );
    } else if (
      (phase === 'ovation' && this.t > 5.2) ||
      (phase === 'end' && !lost(this.nerves))
    ) {
      // From behind and above: the speaker, and a class on its feet.
      this.head(true);
      // It comes to rest: whoever leaves the card open stays inside the room.
      const t = phase === 'end' ? Math.min(8, 5 + this.t * 0.2) : this.t - 5.2;
      const side = Math.sign(eye.x) || 1;
      stage.film(
        dt,
        eye.x - side * (0.55 - 0.05 * t),
        1.98 + 0.03 * t,
        0.16,
        Math.PI + this.angle(-side * 0.4, 6) * 0.72,
        -0.17,
        64,
        rate,
      );
    } else {
      this.head(false);
      let a = this.angle(stage.room.aisles[0] ?? 0, 5.4) * 0.86,
        p = -0.13,
        fov = lens.fov,
        quick = 3.2;
      const { sleeper, teacher } = this;
      if (phase === 'sleeper' || phase === 'woke') {
        const far = Math.hypot(sleeper.seat.x - eye.x, sleeper.seat.z - eye.z);
        a = this.angle(sleeper.seat.x, sleeper.seat.z) - 0.1;
        p = Math.atan2(0.98 - eye.y, far) + 0.05;
        fov = Math.min(fov, 44);
      } else if (
        phase === 'ask' ||
        phase === 'question' ||
        phase === 'answered'
      ) {
        a = this.angle(teacher.x, teacher.z);
        p = phase === 'question' ? -0.09 : -0.03;
        fov = 34 + 16 * sway;
      } else if (phase === 'front' && this.t < 1.4) quick = 2.6;
      else if (phase === 'flop') {
        // Who was that? Then down to what lies there, and up to thirty faces.
        const t = this.t - THROWN;
        if (t > -0.5 && t < FLIGHT) {
          a = this.angle(this.thrower.x, this.thrower.z);
          p = -0.06;
          fov = Math.min(fov, 60);
        } else if (t > FLIGHT + 0.3 && t < FLIGHT + 1.7) {
          a = 0;
          p = -0.8;
          fov = 52;
          quick = 5;
        }
      }
      if (cut) {
        this.yaw = Math.PI + a;
        this.pitch = p;
      }
      // Without the mouse the eyes go where they are needed.
      const goal = Math.PI + a + view.yaw;
      let by = goal - this.yaw;
      by = Math.atan2(Math.sin(by), Math.cos(by));
      this.yaw += by * ease(view.yaw || view.pitch ? 12 : quick, dt);
      this.pitch +=
        (p + view.pitch - this.pitch) *
        ease(view.yaw || view.pitch ? 12 : quick, dt);
      const breath =
        Math.sin(clock * 1.6) * 0.005 + (this.breath > 0 ? 0.02 : 0);
      stage.film(
        dt,
        eye.x + Math.sin(clock * 0.9) * 0.02 * sway,
        eye.y + breath,
        eye.z + 0.08 + lens.forward,
        this.yaw,
        this.pitch,
        fov,
        rate,
      );
    }
    // The floor is not quite level any more.
    stage.ctx.camera.rotation.z =
      phase === 'slide' ? 0 : Math.sin(clock * 0.73) * 0.05 * sway;
  }

  private walking(dt: number, rate: number, sway: number) {
    const { stage, way, clock } = this;
    const { view } = stage;
    const all = way[way.length - 1]!.d;
    const at = this.place(this.walked, HERE),
      ahead = this.place(Math.min(all, this.walked + 1.1), THERE);
    const k = this.walked / all;
    const up = clamp(this.walked / 0.7, 0, 1);
    let want = Math.atan2(ahead.x - at.x, -(ahead.z - at.z));
    // On the chair, and along the aisle, the eyes are at the front.
    if (this.walked < 0.4 || ahead.x === at.x)
      want = this.walked < 0.4 ? 0.14 : 0;
    // On the last metres there is no way round it: the eyes meet the class.
    const meet = clamp((k - 0.6) / 0.25, 0, 1);
    if (meet > 0) {
      const { aisles, depth } = stage.room;
      const them =
        Math.PI + Math.atan2(-((aisles[0] ?? 0) - at.x), depth * 0.55 - at.z);
      want += (them - want) * meet;
    }
    if (rate === CUT) this.yaw = want;
    const by = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.yaw += by * ease(3.4, dt);
    this.pitch = -0.05 - 0.05 * up;
    stage.attention.set(at.x, SEATED + 0.4 * up, at.z);
    if (this.phase === 'called') stage.attention.set(at.x * 0.6, 1.4, at.z);
    // The lens opens as fast as the front comes near: it stays where it is.
    const long = clamp(k / 0.55, 0, 1);
    const fov =
      k < 0.55
        ? 46 + 48 * long * long * (3 - 2 * long)
        : 94 - 14 * clamp((k - 0.55) / 0.4, 0, 1);
    const step = (this.stepped / 0.66) * Math.PI;
    stage.film(
      dt,
      at.x + Math.cos(this.walked * 4.7) * 0.018 * up,
      SEATED +
        (STANDING - SEATED) * up -
        Math.sin(step) * 0.03 * up +
        Math.sin(clock * 1.5) * 0.005,
      at.z - 0.13 * (1 - up),
      this.yaw + view.yaw,
      this.pitch + view.pitch + sway * 0.02 * Math.sin(clock * 1.1),
      fov,
      rate,
    );
  }

  /** A point of the way, `d` metres from the chair. */
  private place(d: number, out: Vector3): Vector3 {
    const { way } = this;
    let i = 1;
    while (i < way.length - 1 && way[i]!.d < d) i += 1;
    const a = way[i - 1]!,
      b = way[i]!;
    const k = clamp((d - a.d) / Math.max(1e-6, b.d - a.d), 0, 1);
    return out.set(a.x + (b.x - a.x) * k, 0, a.z + (b.z - a.z) * k);
  }

  /** The player looks out of this head, so it is only drawn in other shots. */
  private head(shown: boolean) {
    this.noHead ??= this.you.root.getObjectByName('head');
    this.noHead?.scale.setScalar(shown ? 1 : 1e-3);
  }

  // --------------------------------------------------------------------- hud

  act(id: string) {
    if (this.phase !== 'end') return;
    if (id === 'again') {
      if (!lost(this.nerves)) this.topic = (this.topic + 1) % TOPICS.length;
      this.reset();
    } else if (id === 'leave') {
      const { mistakes, told } = this.nerves;
      const stars = starsOf(this.nerves);
      this.outcome = {
        summary: stars
          ? 'The whole class stood up and clapped'
          : 'A paper ball, and silence. Next time!',
        score: { stars, mistakes, told },
      };
    }
  }

  private card(): Card | undefined {
    if (this.phase !== 'end') return undefined;
    const { mistakes, told } = this.nerves;
    const stars = starsOf(this.nerves);
    return {
      kicker: this.talkNow.title,
      title: stars
        ? ['', 'You did it', 'They really listened', 'Best talk of the year'][
            stars
          ]!
        : 'Your voice went away',
      lines: [
        stars
          ? 'Your knees may stop now.'
          : 'It happens to everybody. Read the title of the slide, breathe, and say what fits.',
      ],
      stars,
      best: this.noted && {
        isNew: this.noted.isNew,
        text: this.noted.best.text,
      },
      stats: [
        { label: 'Right sentences', value: String(told) },
        { label: 'Slips', value: String(mistakes) },
      ],
      actions: [
        {
          id: 'again',
          label: stars ? 'Another topic' : 'Once more',
          key: 'Space',
        },
        { id: 'leave', label: 'Sit down', key: '2' },
      ],
    };
  }

  private goal(): string | undefined {
    switch (this.phase) {
      case 'called':
        return 'It is your turn';
      case 'walk':
        return 'Hold W: go to the front';
      case 'front':
        return this.t > 1.5 ? 'Hold Space: take a deep breath' : undefined;
      case 'slide':
        return `Look at slide ${this.slide + 1}`;
      case 'choose':
        return 'Say the sentence that fits the slide';
      case 'sleeper':
        return 'Fahad is asleep. Wake him up';
      case 'question':
        return 'Answer the question of the teacher';
      default:
        return undefined;
    }
  }

  /** The keys that do something now. */
  private get keys(): ClassroomHud['keys'] {
    const { phase, nerves, t } = this;
    switch (phase) {
      case 'called':
      case 'walk':
        return phase === 'walk' || t > 1
          ? [{ key: 'W', label: 'hold: walk to the front' }]
          : [];
      case 'front':
        return t > 1.5 ? [{ key: 'Space', label: 'hold: breathe in' }] : [];
      case 'choose':
      case 'question':
        return [
          { key: '1 2 3', label: 'say a sentence' },
          ...(nerves.fear > 0.36
            ? [{ key: 'Space', label: 'hold: breathe, and read' }]
            : []),
        ];
      case 'sleeper':
        return [
          { key: 'Mouse', label: 'look at him' },
          { key: 'Click', label: 'throw chalk' },
          { key: 'C', label: 'clap once' },
          { key: 'E', label: this.called ? 'call him louder' : 'call him' },
        ];
      default:
        return [];
    }
  }

  hud() {
    const { phase, nerves, stage, breath } = this;
    const asking = phase === 'choose' || phase === 'question';
    const live = phase !== 'end' && phase !== 'ovation' && phase !== 'called';
    const { title } = this.talkNow.slides[this.slide]!;
    const classroom: ClassroomHud = {
      chips: [],
      meters: live
        ? [
            // One bar at a time: the breath while it is being taken.
            phase === 'front' && breath > 0
              ? {
                  id: 'breath',
                  label: 'Breath',
                  value: breath / BREATH,
                  tone: 'calm' as const,
                }
              : {
                  id: 'fear',
                  label: 'Fear',
                  value: nerves.fear,
                  tone: 'danger' as const,
                },
          ]
        : [],
      captions: stage.talk.shown,
      toast: stage.talk.toast,
      aim: phase === 'sleeper',
      card: this.card(),
      question: asking
        ? {
            text:
              phase === 'question'
                ? `${this.teacher.who.name}: "${this.talkNow.question.text}"`
                : `Slide ${this.slide + 1}: ${title}`,
            options: this.choices.map((o) => o.text),
            left: 1 - this.t / PATIENCE,
            slim: true,
            struck: this.struck,
            fog: fogOf(nerves.fear, fx.heart.pulse, Math.min(1, breath)),
          }
        : undefined,
      keys: this.keys,
      state: [
        phase,
        this.slide,
        this.choices.findIndex((c) => c.right) + 1,
        nerves.fear.toFixed(2),
        nerves.mistakes,
      ].join('|'),
    };
    return {
      score: live ? `Slide ${this.slide + 1} of 5` : '',
      status: this.goal() ?? '',
      help: 'W walk · Space breathe · 1 2 3 say · Esc menu',
      goal: this.goal(),
      classroom,
    };
  }

  result() {
    return this.outcome;
  }

  dispose() {
    this.tense.stop();
    this.clapping?.stop(0.5);
    this.stage.dispose();
  }
}

const HERE = new Vector3(),
  THERE = new Vector3();

/** On the feet, hands ready to clap. */
const STAND_CLAP = {
  width: 0.13,
  stagger: 0.03,
  hold: false,
  tracks: {
    handL: [[0, -0.13, 1.14, -0.3]],
    handR: [[0, 0.13, 1.14, -0.3]],
    curl: [[0, 0.2, 0.2]],
    reach: [[0, 1, 1]],
  },
};

export const startPresentation = (ctx: MiniGameContext): Session =>
  onStage(() => new Presentation(ctx));

export const game: Pick<MiniGameDef, 'start'> = { start: startPresentation };
