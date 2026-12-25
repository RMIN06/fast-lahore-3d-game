import { Vector3 } from 'three';
import type { Athlete } from '../sports/athlete';
import type { MiniGameContext, MiniGameResult, Session } from '../types';
import type { Card, ClassroomHud } from './hud';
import { starsFor } from './mind';
import { CLAP, GIGGLE, RAISE, SIT_BORED, SIT_LISTEN } from './poses';
import {
  HANG,
  PHRASES,
  TALK_GOALS,
  ZONES,
  beatFor,
  hang,
  mood,
  newHall,
  speak,
  tickHall,
  timing,
} from './presentation-rules';
import type { Beat } from './presentation-rules';
import { shuffled } from './quiz-rules';
import { fillSeats } from './room';
import type { Seat } from './room';
import { Slides } from './slides';
import { ClassStage, clamp, ease, onStage } from './stage';
import { TOPICS } from './talks';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';

// Presentation day: at the real lectern in front of the class. Speak on the
// beat, look at everybody, breathe; the projector hangs, and somebody at the
// back has a question.

type Phase = 'intro' | 'talk' | 'turn' | 'hang' | 'said' | 'question' | 'end';
const HANG_AT = 2;
const DECIDE = 11;

interface Listener {
  body: Athlete;
  seat: Seat;
  name: string;
}

export class Presentation implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private readonly stage: ClassStage;
  private readonly slides: Slides;
  private readonly teacher: TeacherActor;
  private readonly close: Listener[] = [];
  private readonly zones: number[] = [];
  private readonly eye = new Vector3();
  private base = 0;
  private spread: [number, number] = [-0.2, 0.2];
  private topic = 0;
  private hall = newHall();
  private phase: Phase = 'intro';
  private t = 0;
  slide = 0;
  phrase = 0;
  beat: Beat = { at: 0.7, half: 0.1, period: 1.8 };
  /** Where the marker is, 0..1; it waits below 0. */
  mark = -0.3;
  private zone: number | undefined;
  private breath = false;
  private hung = false;
  private options: { text: string; value: number }[] = [];
  private note = '';
  private after: Phase = 'talk';
  private pitch = -0.1;
  private outcome: MiniGameResult | undefined;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new ClassStage(ctx));
    const { room } = stage;
    this.topic = Math.floor(ctx.random() * TOPICS.length);
    this.slides = new Slides(stage, TOPICS);
    const { lectern } = room;
    this.eye.set(lectern.x, 1.62, lectern.z - 0.52);

    const seats = fillSeats(room, undefined, 18, `talk:${room.spaceId}`);
    const byRow = [...seats].sort((a, b) => a.z - b.z || a.x - b.x);
    // Two in front who react, and one at the back who asks.
    const front = byRow.filter((s) => s.row <= 1);
    const people: [Seat | undefined, string, 'male' | 'female', string][] = [
      [front[0], 'Hira', 'female', '#5b7f4d'],
      [front[front.length - 1], 'Saad', 'male', '#3a6ea5'],
      [byRow[byRow.length - 1], 'Fahad', 'male', '#5a2b30'],
    ];
    for (const [seat, name, body, shirt] of people) {
      if (!seat || this.close.some((c) => c.seat === seat)) continue;
      const a = stage.athlete(
        `listener:${name}`,
        body,
        shirt,
        name === 'Saad' ? SIT_BORED : SIT_LISTEN,
      );
      a.place(seat.x, 0, seat.z, 0);
      this.close.push({ body: a, seat, name });
    }
    stage.fill(seats.filter((s) => !this.close.some((c) => c.seat === s)));

    // Three parts of the class, by the angle at which the speaker sees them.
    const angles = stage.mates.map((m) => this.angle(m.seat));
    const all = [...angles, ...this.close.map((c) => this.angle(c.seat))];
    const from = Math.min(...all, -0.1),
      to = Math.max(...all, 0.1);
    this.base = (from + to) / 2;
    const third = (to - from) / 6;
    this.spread = [-third, third];
    // The rest of a full class; the three parts stay where they are.
    const taken = this.close.map((c) => c.seat);
    const more = fillSeats(room, undefined, 32, `talk:${room.spaceId}`, taken)
      .filter((s) => !stage.mates.some((m) => m.seat === s))
      .slice(0, 12);
    stage.fill(more);
    for (const m of stage.mates)
      this.zones.push(this.zoneOf(this.angle(m.seat) - this.base));
    stage.bring([...stage.mates.map((m) => m.seat), ...taken]);

    this.teacher = new TeacherActor(stage, TEACHERS[0]!, ctx.random);
    this.teacher.board.fill(2);
    // The teacher listens from the back of the room.
    const aisle = room.aisles.reduce(
      (a, b) => (Math.abs(b) < Math.abs(a) ? b : a),
      room.aisles[0] ?? 0,
    );
    const back = Math.min(
      room.depth - 0.6,
      room.rows[room.rows.length - 1]! + 0.9,
    );
    this.teacher.body.place(aisle, 0, back, 0);
    this.teacher.stay(aisle, back, this.eye.x, this.eye.z);
    // Nobody has to look at a wall.
    stage.limit.yaw = (to - from) / 2 + 0.08;
    this.reset();
  }

  /** To the right of straight ahead, for somebody who looks at the class. */
  private angle(s: { x: number; z: number }) {
    return Math.atan2(-(s.x - this.eye.x), s.z - this.eye.z);
  }
  private zoneOf(a: number) {
    return a < this.spread[0] ? 0 : a > this.spread[1] ? 2 : 1;
  }

  private reset() {
    this.hall = newHall();
    this.slide = this.phrase = 0;
    this.hung = false;
    this.stage.view.yaw = this.stage.view.pitch = 0;
    this.next();
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = 0;
    this.stage.forget();
  }

  private get talkNow() {
    return TOPICS[this.topic]!;
  }

  /** The next phrase comes along the bar. */
  private next() {
    const { slide, phrase, ctx } = this;
    const luck = ctx.luck?.(`beat ${slide}.${phrase}`) ?? ctx.random;
    this.beat = beatFor(slide, this.hall.nerves, luck);
    this.mark = -0.28;
  }

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    const { stage, ctx, hall } = this;
    this.t += dt;
    const live =
      this.phase === 'talk' ||
      this.phase === 'turn' ||
      this.phase === 'hang' ||
      this.phase === 'question';
    const { right } = stage.axes();
    if (live)
      stage.view.yaw = clamp(
        stage.view.yaw + right * dt * 1.5,
        -stage.limit.yaw,
        stage.limit.yaw,
      );
    this.zone =
      stage.view.pitch > -0.45 ? this.zoneOf(stage.view.yaw) : undefined;
    // The one who asks is looked at, and in the end the whole class is.
    if (this.phase === 'end' || (this.phase === 'question' && this.t < 1)) {
      const who = this.close[this.close.length - 1];
      const to =
        this.phase === 'end' || !who ? 0 : this.angle(who.seat) - this.base;
      stage.view.yaw += (to - stage.view.yaw) * ease(3, dt);
      stage.view.pitch += -stage.view.pitch * ease(3, dt);
    }
    this.breath =
      this.phase === 'talk' &&
      stage.held('KeyS', 'ArrowDown') &&
      this.mark < 0.05;
    if (live) {
      // While others decide, the class waits more patiently.
      const slow = this.phase === 'talk' || this.phase === 'turn' ? 1 : 0.4;
      if (tickHall(hall, dt * slow, this.zone, this.breath)) {
        stage.talk.cheer('Your voice breaks…', false, 1.6);
        stage.sound('desk-slap', undefined, 0, 0, 0.5);
        this.laugh();
      }
    }
    if (this.phase === 'talk') this.speaking(dt);
    else if (this.phase === 'turn') {
      if (ctx.input.consume('interact') || stage.pressed('Enter')) {
        stage.sound('ui-click');
        this.slide += 1;
        this.phrase = 0;
        this.next();
        this.go('talk');
      } else if (this.t > 2.6) {
        this.hall.nerves = Math.min(1, hall.nerves + dt * 0.12);
      }
    } else if (this.phase === 'hang' || this.phase === 'question') {
      for (let i = 0; i < this.options.length; i += 1)
        if (ctx.input.consume(`choice${(i + 1) as 1 | 2 | 3 | 4}`)) {
          this.choose(i);
          break;
        }
      if (this.options.length && this.t > DECIDE) this.choose(undefined);
    } else if (this.phase === 'said' && this.t > 3) {
      this.note = '';
      if (this.after === 'end') this.finish();
      else this.go(this.after);
    } else if (
      (this.phase === 'intro' || this.phase === 'end') &&
      this.t > 0.5
    ) {
      if (
        stage.space() ||
        ctx.input.consume('primary') ||
        ctx.input.consume('choice1') ||
        stage.pressed('Enter')
      )
        this.act(this.phase === 'intro' ? 'go' : 'again');
      else if (this.phase === 'end' && ctx.input.consume('choice2'))
        this.act('leave');
    }
    this.slides.show(
      this.topic,
      this.slide,
      this.phase === 'intro' ? 0 : this.phrase,
      this.hung,
      Math.floor(this.t * 5),
    );
    this.audience();
    this.teacher.update(dt, this.eye.x, this.eye.z);
    this.pitch +=
      ((this.phase === 'intro' ? -0.14 : -0.09) - this.pitch) * ease(3, dt);
    stage.film(
      dt,
      this.eye.x,
      this.eye.y + Math.sin(this.t * 1.6) * 0.004,
      this.eye.z,
      Math.PI + this.base + stage.view.yaw,
      this.pitch + stage.view.pitch,
      60,
    );
    stage.update(dt);
  }

  private speaking(dt: number) {
    const { stage, ctx, beat, hall } = this;
    // Whoever takes a breath holds the next phrase back.
    if (!this.breath) this.mark += dt / beat.period;
    const said = stage.strike();
    // Where the mark was at the moment of the press.
    const at = this.mark - (said && !this.breath ? said.ago / beat.period : 0);
    if ((said && at > 0) || this.mark > 1) {
      const t = said && at > 0 && at <= 1 ? timing(beat, at) : 'off';
      const won = speak(hall, t);
      const line = this.talkNow.slides[this.slide]!.say[this.phrase]!;
      if (t === 'off') {
        stage.talk.say(
          'You',
          `Umm… ${line.charAt(0).toLowerCase()}${line.slice(1)}`,
          'top',
          'whisper',
          2.4,
        );
        stage.talk.cheer('Umm…', false, 0.8);
        stage.sound('cough-high', undefined, 0, 0, 0.25);
      } else {
        stage.talk.say('You', line, 'top', 'say', 2.6);
        stage.talk.cheer(
          `${t === 'great' ? 'Perfect' : 'Good'} +${won}`,
          true,
          0.8,
        );
        stage.sound(
          t === 'great' ? 'your-turn' : 'ui-confirm',
          undefined,
          0,
          0,
          0.6,
        );
      }
      this.phrase += 1;
      this.next();
      if (this.slide === HANG_AT && this.phrase === 2) this.hangUp();
      else if (this.phrase >= PHRASES) {
        if (this.slide + 1 < this.talkNow.slides.length) this.go('turn');
        else this.ask();
      }
    }
    ctx.input.consume('interact');
  }

  private hangUp() {
    this.hung = true;
    this.options = HANG.map((h, i) => ({ text: h.label, value: i }));
    this.stage.sound('ui-error', undefined, 0, 0, 0.8);
    this.stage.talk.say(
      'Saad',
      'Yaar, the projector is gone…',
      'right',
      'whisper',
    );
    this.go('hang');
  }

  private ask() {
    const { question } = this.talkNow;
    const right = question.options[0];
    this.options = [
      ...shuffled(question.options, this.ctx.random).map((text) => ({
        text,
        value: text === right ? 1 : 0,
      })),
      { text: 'Good question. I will find out and tell you.', value: 2 },
    ];
    const who = this.close[this.close.length - 1];
    who?.body.play(RAISE);
    this.stage.talk.clear();
    this.go('question');
  }

  private choose(i: number | undefined) {
    const { hall, stage } = this;
    const picked = i === undefined ? undefined : this.options[i];
    if (this.phase === 'hang') {
      const n = picked?.value ?? 2;
      if (!picked) hall.nerves = Math.min(1, hall.nerves + 0.2);
      const ok = hang(hall, n);
      this.note = ok ? HANG[n]!.good : HANG[n]!.bad;
      if (ok && n === 1) this.laugh();
      stage.talk.cheer(ok ? 'Saved!' : 'Oh no…', ok, 1.4);
      this.hung = false;
      this.after = 'talk';
    } else {
      const { reply } = this.talkNow.question;
      if (picked?.value === 1) {
        hall.points += 40;
        this.note = reply;
        stage.talk.cheer('+40', true, 1.4);
      } else if (picked?.value === 2) {
        hall.points += 15;
        this.note = `Honest. The teacher nods. (${reply.replace(/^Right\. /, '')})`;
        stage.talk.cheer('Honest +15', true, 1.4);
      } else {
        hall.nerves = Math.min(0.95, hall.nerves + 0.25);
        this.note = `Hmm, not quite. ${reply.replace(/^Right\. /, '')}`;
        stage.talk.cheer('Not quite', false, 1.4);
      }
      this.after = 'end';
    }
    this.options = [];
    this.go('said');
  }

  private laugh() {
    for (const c of this.close) c.body.play(GIGGLE);
  }

  private finish() {
    const stars = starsFor(this.hall.points, TALK_GOALS);
    for (const c of this.close) c.body.play(CLAP);
    this.stage.react('crowd.sitApplaud', 8 + stars * 8, 5, this.ctx.random);
    this.stage.sound('applause', 0, 1, 5, 0.3 + stars * 0.23);
    this.go('end');
  }

  /** Whoever is bored looks at the desk or at a phone. */
  private audience() {
    const { stage, hall, eye } = this;
    stage.attention.copy(eye);
    for (let i = 0; i < stage.mates.length; i += 1) {
      const m = stage.mates[i]!;
      m.bored =
        hall.interest[this.zones[i] as 0 | 1 | 2] < 0.25 + m.habit * 0.35;
    }
    for (const c of this.close) {
      const z = this.zoneOf(this.angle(c.seat) - this.base) as 0 | 1 | 2;
      if (hall.interest[z] < 0.35 && !c.body.busy)
        c.body.look.set(c.seat.x + 0.1, 0.8, c.seat.z - 0.5);
      else c.body.look.copy(eye);
      // The applause goes on while the card is open.
      if (this.phase === 'end' && this.t < 5 && !c.body.busy) c.body.play(CLAP);
    }
  }

  // --------------------------------------------------------------------- hud

  act(id: string) {
    if (id === 'go' && this.phase === 'intro') this.go('talk');
    else if (id === 'again' && this.phase === 'end') {
      this.topic = (this.topic + 1) % TOPICS.length;
      this.reset();
      this.go('intro');
    } else if (id === 'leave' && this.phase === 'end') {
      const { points, great, missed } = this.hall;
      this.outcome = {
        summary: `${points} points, ${great} perfect phrases`,
        score: { points, great, missed, stars: starsFor(points, TALK_GOALS) },
      };
    }
  }

  private card(): Card | undefined {
    if (this.phase === 'intro')
      return {
        kicker: 'Presentation day',
        title: this.talkNow.title,
        lines: [
          'Say each phrase when the marker is in the blue window. Look at all three parts of the class, or they take out their phones.',
        ],
        keys: [
          { key: 'Space', label: 'speak' },
          { key: 'A D', label: 'look left and right (or the mouse)' },
          { key: 'E', label: 'next slide' },
          { key: 'S', label: 'hold: take a breath, calm down' },
        ],
        actions: [{ id: 'go', label: 'Begin', key: 'Space' }],
      };
    if (this.phase !== 'end') return undefined;
    const { hall } = this;
    const stars = starsFor(hall.points, TALK_GOALS);
    return {
      kicker: this.talkNow.title,
      title: [
        'It is over. That is something',
        'Polite applause',
        'They really listened',
        'Best talk of the semester',
      ][stars]!,
      lines: [],
      stars,
      stats: [
        { label: 'Points', value: String(hall.points) },
        { label: 'Perfect', value: String(hall.great) },
        { label: '"Umm"', value: String(hall.missed) },
      ],
      actions: [
        { id: 'again', label: 'Another topic', key: 'Space' },
        { id: 'leave', label: 'Sit down', key: '2' },
      ],
    };
  }

  hud() {
    const { phase, hall, stage, beat } = this;
    const live = phase !== 'intro' && phase !== 'end';
    const asking =
      (phase === 'hang' || phase === 'question') && this.options.length > 0;
    const classroom: ClassroomHud = {
      chips: live
        ? [
            { label: 'Points', value: String(hall.points) },
            {
              label: 'Slide',
              value: `${this.slide + 1} of ${this.talkNow.slides.length}`,
            },
            ...ZONES.map((z, i) => ({
              label: this.zone === i ? `▸ ${z}` : z,
              value: ['asleep', 'bored', 'listening', 'with you'][
                Math.min(3, Math.floor(hall.interest[i as 0 | 1 | 2] * 4))
              ]!,
              hot: hall.interest[i as 0 | 1 | 2] < 0.3,
            })),
          ]
        : [],
      meters: live
        ? [
            {
              id: 'nerves',
              label: 'Nerves',
              value: hall.nerves,
              tone: 'danger',
            },
            { id: 'mood', label: 'The class', value: mood(hall), tone: 'good' },
          ]
        : [],
      captions: stage.talk.shown,
      toast: stage.talk.toast,
      card: this.card(),
      beat:
        phase === 'talk'
          ? {
              at: this.mark,
              rate: this.breath ? 0 : 1 / beat.period,
              from: beat.at - beat.half,
              to: Math.min(1, beat.at + beat.half),
              word: this.breath
                ? 'Breathe…'
                : this.talkNow.slides[this.slide]!.say[this.phrase]!,
            }
          : undefined,
      question: asking
        ? {
            text:
              phase === 'hang'
                ? 'The projector hangs. What do you do?'
                : this.talkNow.question.text,
            options: this.options.map((o) => o.text),
            left: 1 - this.t / DECIDE,
          }
        : phase === 'said' && this.note
          ? { text: this.note, options: [], left: 0 }
          : undefined,
      keys:
        phase === 'talk'
          ? [
              { key: 'Space', label: 'speak' },
              { key: 'A D', label: 'look around' },
              { key: 'S', label: 'breathe' },
            ]
          : phase === 'turn'
            ? [{ key: 'E', label: 'next slide' }]
            : [],
      state: [
        phase,
        this.slide,
        this.phrase,
        this.mark.toFixed(2),
        beat.at.toFixed(2),
        hall.nerves.toFixed(2),
      ].join('|'),
    };
    return {
      score: `${hall.points} points`,
      status: live ? `Slide ${this.slide + 1}` : '',
      help: 'Space speak · A D look · E next slide · S breathe · Esc exit',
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

export const startPresentation = (ctx: MiniGameContext): Session =>
  onStage(() => new Presentation(ctx));
