import { parseTime } from '../../systems/time';
import { yawTo } from '../../minigames/kit';
import type { Vec3 } from '../../minigames/types';
import type { StoryStart } from '../defs';
import { freeRow } from '../kit/hall';
import { beside, Props, SIGN } from '../kit/props';
import { StorySession } from '../kit/stage';
import type { Script, Stage, Step } from '../kit/stage';
import { radioData } from './data';
import type { RadioData } from './data';
import { PIECES } from './pieces';
import { radio } from './player';

// "On air": a show at a small table with a microphone. The player chooses the
// music for letters, reads cards aloud and saves what goes wrong; the people
// around say what they think of it.

/** How long a piece is heard alone (s). */
const LISTEN = 9;
const LOVE = 3,
  LIKE = 2;
type Mood = 'love' | 'like' | 'odd';

/** 3 requests, 2 cards, hello, trouble and goodbye. */
export const MOST = 3 * LOVE + 2 * 2 + 2 + 2 + 2;

class Show {
  private points = 0;
  private listeners = 3;
  private desk!: { at: Vec3; yaw: number };
  private lamp?: { redraw: () => void };
  private onAir = false;

  constructor(
    private readonly s: Stage,
    private readonly data: RadioData,
  ) {
    s.onEnd(() => radio.stop());
  }

  private build() {
    const { s, data } = this;
    const [patch] = freeRow(data.studio.space!, 1, 3.4, 4.6) ?? [];
    if (!patch) throw new Error('No room for the studio table');
    this.desk = patch;
    const { at, yaw } = patch;
    const props = new Props(s);
    props.solid([1.6, 0.8, 0.7], [at[0], at[1] + 0.4, at[2]], yaw);
    if (s.drawn) {
      const { group } = props;
      group.position.set(...at);
      group.rotation.y = yaw;
      const dark = props.paint('#1b1f29', 0.5, 0.2);
      props.box([1.5, 0.04, 0.66], [0, 0.74, 0], '#8a5d3b');
      for (const x of [-0.7, 0.7])
        for (const z of [-0.28, 0.28])
          props.box([0.05, 0.72, 0.05], [x, 0.36, z], dark);
      // The microphone on its arm, a small desk with sliders, a cup, a laptop.
      props.box([0.02, 0.34, 0.02], [0.05, 0.93, 0.12], dark);
      props.box([0.02, 0.02, 0.2], [0.05, 1.1, 0.2], dark);
      props.box(
        [0.07, 0.13, 0.07],
        [0.05, 1.08, 0.31],
        props.paint('#9aa3b5', 0.35, 0.7),
      );
      props.box([0.44, 0.05, 0.28], [-0.42, 0.785, 0.08], dark);
      for (let i = 0; i < 6; i += 1)
        props.box(
          [0.022, 0.02, 0.035],
          [-0.58 + i * 0.064, 0.82, 0.02 + ((i * 7) % 5) * 0.028],
          i % 2 ? '#e8b04b' : '#e3e7ef',
        );
      props.box([0.32, 0.02, 0.22], [0.48, 0.77, 0.08], dark);
      props.box([0.32, 0.2, 0.012], [0.48, 0.87, -0.03], dark);
      props.box([0.07, 0.09, 0.07], [0.27, 0.805, -0.2], '#c98b52');
      const lamp = props.picture(
        0.5,
        0.15,
        400,
        (g, w, h) => {
          g.fillStyle = this.onAir ? '#d8362a' : '#3b2323';
          g.fillRect(0, 0, w, h);
          g.fillStyle = this.onAir ? '#fff4e6' : '#8a6a64';
          g.font = `700 ${h * 0.62}px ${SIGN}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('ON AIR', w / 2, h * 0.54);
        },
        { lit: true },
      );
      props.box([0.54, 0.19, 0.05], [-0.42, 1.04, -0.12], dark);
      lamp.mesh.position.set(-0.42, 1.04, -0.09);
      // Seen by the speaker and by the listeners.
      const back = lamp.mesh.clone();
      back.position.z = -0.15;
      back.rotation.y = Math.PI;
      group.add(back);
      this.lamp = lamp;
    }
    const { producer, listeners } = data.people;
    const p = beside(at, yaw, -1.25, -0.5);
    s.cast.add(producer).put(p, yawTo(p, at));
    listeners.forEach((l, i) => {
      const to = beside(at, yaw, (i - 1.5) * 0.95, 1.9 + (i % 2) * 0.7);
      s.cast.add(l).put(to, yawTo(to, at)).face = at;
    });
  }

  private lampOn(on: boolean) {
    this.onAir = on;
    this.lamp?.redraw();
  }

  private meters() {
    this.s.notes = {
      title: this.onAir ? 'On air' : 'Studio',
      lines: [{ text: `${this.listeners} listeners` }],
    };
  }
  private give(points: number) {
    this.points += points;
    this.listeners += Math.round(points * (4 + this.s.random() * 5)) + 1;
    this.meters();
  }

  /** Some of the people around say something, one after the other. */
  private react(lines: readonly string[], how: number) {
    const { s, data } = this;
    const people = s.shuffle(data.people.listeners).slice(0, how);
    const said = s.shuffle(lines);
    let clock = 0;
    const waiting = people.map((p, i) => ({
      who: s.cast.get(p.id)!,
      at: 0.6 + i * 1.9,
      text: said[i % said.length]!,
    }));
    const stop = s.each((dt) => {
      clock += dt;
      while (waiting[0] && clock > waiting[0].at) {
        const w = waiting.shift()!;
        w.who.remark(w.text, 5);
        w.who.activity = 'talk';
        s.sound('talk-next', 0.2, w.who.position);
      }
      if (!waiting.length && clock > 8) {
        for (const p of people) s.cast.get(p.id)!.activity = 'none';
        stop();
      }
    });
  }

  *play(): Script {
    const { s, data } = this;
    const zara = data.people.producer.name;
    yield* s.chapter(
      'Campus radio',
      'A table, one microphone, one red lamp. Eleven people listen on a good day.',
      () => {
        s.at(data.scene.day, parseTime(data.scene.time));
        this.build();
        s.put(beside(this.desk.at, this.desk.yaw, 0.1, -2), this.desk.at);
        this.meters();
      },
    );
    s.kicker = 'Student centre';
    const seat = beside(this.desk.at, this.desk.yaw, 0.1, -0.8);
    yield* s.go({ position: seat, label: '' }, 'Stand at the microphone', {
      near: 1.1,
    });
    s.goal = '';
    for (const line of data.intro) yield* s.say(zara, line);
    s.still = true;
    this.lampOn(true);
    this.meters();
    s.sound('board-chime', 0.6);
    yield* this.answers(data.hello.text, data.hello.options);

    const letters = s.shuffle(data.requests).slice(0, 3),
      cards = s.shuffle(data.cards).slice(0, 2);
    yield* this.letter(letters[0]!);
    yield* this.card(cards[0]!);
    yield* this.letter(letters[1]!);
    const t = s.pick(data.trouble);
    yield* this.answers(t.text, t.options);
    yield* this.card(cards[1]!);
    yield* this.letter(letters[2]!);
    yield* this.answers(data.bye.text, data.bye.options);

    this.lampOn(false);
    this.meters();
    radio.stop();
    s.sound('applause', 0.4 + 0.5 * (this.points / MOST));
    yield* s.wait(1.5);
    s.still = false;
    const e = data.endings.find((x) => this.points >= x.from)!;
    yield* s.chapter(e.title, e.text);
    return {
      summary: `Campus radio: ${e.summary.replace('{n}', String(this.listeners))}`,
      score: { points: this.points, listeners: this.listeners },
    };
  }

  private *answers(text: string, options: RadioData['hello']['options']): Step {
    const { s, data } = this;
    const mixed = s.shuffle(options);
    const i = yield* s.ask(
      'On air',
      text,
      mixed.map((o) => o.text),
    );
    this.give(mixed[i]!.score);
    yield* s.say(data.people.producer.name, mixed[i]!.reply);
  }

  private *card(card: RadioData['cards'][number]): Step {
    const { s, data } = this;
    const i = yield* s.ask(
      'A card to read out',
      card.text,
      card.options.map((o) => o.text),
    );
    const o = card.options[i]!;
    this.give(o.score);
    const who = s.pick(data.people.listeners);
    s.cast.get(who.id)!.remark(o.reaction, 5);
    s.sound('talk-open', 0.4);
    yield* s.wait(3.6);
  }

  private *letter(letter: RadioData['requests'][number]): Step {
    const { s, data } = this;
    s.sound('phone-message', 0.6);
    const i = yield* s.ask(
      letter.from,
      letter.text,
      PIECES.map(
        (p) =>
          `${p.title}: ${data.pieces.find((x) => x.id === p.id)!.about.toLowerCase()}`,
      ),
    );
    const { id, title } = PIECES[i]!;
    const mood: Mood = letter.love.includes(id as never)
      ? 'love'
      : letter.like.includes(id as never)
        ? 'like'
        : 'odd';
    radio.duck(1);
    radio.play(id);
    s.goal = `Playing: ${title}`;
    this.react(data.reactions[mood], mood === 'love' ? 4 : 2);
    this.give(mood === 'love' ? LOVE : mood === 'like' ? LIKE : 0);
    let left = LISTEN;
    s.key(1);
    while (left > 0) {
      left -= yield;
      s.prompt('1', 'Go on');
      if (left < LISTEN - 2 && s.key(1) === 0) break;
    }
    s.goal = '';
    radio.duck(0.35);
    yield* s.say(data.people.producer.name, data.after[mood]);
  }
}

export const start: StoryStart = (ctx) =>
  new StorySession(ctx, (s) => new Show(s, radioData()).play());
