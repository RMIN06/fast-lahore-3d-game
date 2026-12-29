import type { Ground, Play } from './play';
import { Tv, jump } from '../sports/tv';
import type { Bar, Tone } from '../sports/tv';
import type { Grade } from './batting';
import { HURRY_UP } from './time-limit';
import './cricket.css';

export type { Bar, Key, Tone } from '../sports/tv';

// The match on the screen, the way television shows cricket: a strip along the
// lower edge, with the score standing up at its left end and what is needed at
// its right. The bar for the right moment runs along the edge between them, so
// that nothing lies over the batter. Every ball's result comes in from the right
// edge, as large as it matters. Look: cricket.css. Written
// straight to the page, because a bar that has to be hit cannot wait for the
// slower HUD. In unit tests there is no page and nothing happens.

/** What stands on the board. */
export interface Score {
  team: string;
  target?: number | undefined;
  runs: number;
  wickets: number;
  /** "1.3 of 5" */
  over: string;
  /** "Need 7", "from 5 balls". */
  need: readonly [big: string, small: string];
  marks: readonly string[];
  /** The two who bat, the striker first. */
  pair: readonly (readonly [name: string, runs: string, balls: string])[];
  /** Who bowls this over. */
  bowler: string;
  /** Runs of this over. */
  given: number;
  /** The other side bats: their colour. */
  theirs: boolean;
}
/** Whose time runs, and how much of it is left (s). */
export interface Clock {
  who: string;
  left: number;
  limit: number;
}
/** What the bat has done: how far from the right moment, how fast the ball went. */
export interface Shot {
  /** Seconds after the right moment; negative is early. */
  error: number;
  /** Off the bat (m/s). */
  speed: number;
  grade: Grade;
}
const SIZE = 380;
/** From here on the time is short (s). */
const SHORT = HURRY_UP;
/** How the words of the moment are coloured. */
const toneOf = (word: string) =>
  /^(Perfect|Good ball)/.test(word)
    ? 'is-good'
    : /^A little/.test(word)
      ? 'is-fair'
      : /^(Too |Far too|Over the line|Dropped)/.test(word)
        ? 'is-bad'
        : '';

export class Screen extends Tv {
  private readonly pen: CanvasRenderingContext2D | undefined;
  private readonly scale: number;
  private readonly mid: readonly [number, number];

  constructor(private readonly ground: Ground) {
    super('cricket');
    const xs = ground.edge.map((p) => p[0]),
      zs = ground.edge.map((p) => p[1]);
    const lx = Math.min(...xs),
      hx = Math.max(...xs),
      lz = Math.min(...zs),
      hz = Math.max(...zs);
    this.mid = [(lx + hx) / 2, (lz + hz) / 2];
    this.scale = (SIZE - 24) / Math.max(hx - lx, hz - lz);
    if (!this.root) return;
    const add = this.add.bind(this);
    const board = this.parts.get('board')!;
    const tally = add('tally', 'div', 'ck-tally', board);
    add('score', 'strong', '', tally);
    const title = add('title', 'div', 'ck-title', tally);
    add('overs', 'b', '', title);
    add('team', 'span', '', title);
    add('pair', 'div', 'ck-pair', board);
    const bowls = add('bowls', 'div', 'ck-bowls', board);
    add('bowler', 'b', '', bowls);
    add('given', 'span', '', bowls);
    add('over', 'div', 'ck-over', board);
    const need = add('need', 'div', 'ck-need', board);
    add('need-big', 'b', '', need);
    add('need-small', 'span', '', need);
    const low = this.parts.get('low')!;
    const shot = add('shot', 'div', 'ck-shot', low);
    add('shot-moment', 'span', '', shot);
    add('shot-speed', 'span', '', shot);
    // Under the word, over the keys and the bar.
    this.parts.get('word')!.after(shot);
    const clock = add('clock', 'div', 'ck-clock', this.root);
    add('clock-left', 'b', '', clock);
    add('clock-who', 'span', '', clock);
    this.show('shot', false);
    this.show('clock', false);
    const plan = add('plan', 'canvas', 'tv-plan', this.root);
    const c = plan as HTMLCanvasElement;
    c.width = c.height = SIZE;
    this.pen = c.getContext('2d') ?? undefined;
    this.show('plan', false);
  }

  board(s: Score | undefined) {
    if (!this.root) return;
    this.show('board', s !== undefined);
    if (!s) return;
    const { marks } = s;
    this.write(
      'team',
      s.target === undefined ? s.team : `${s.team}, target ${s.target}`,
    );
    this.write('overs', `Over ${s.over}`);
    this.write('given', `${s.given} off this over`);
    this.write('need-big', s.need[0]);
    this.write('need-small', s.need[1]);
    this.write('bowler', s.bowler);
    this.kind('board', 'tv-board', s.theirs ? 'is-theirs' : '');
    const score = `${s.runs}/${s.wickets}`;
    if (this.is('score', score)) {
      const e = this.parts.get('score')!;
      e.textContent = score;
      jump(e, 'translateY(-0.5em)');
    }
    if (this.is('pair', s.pair.join('|')))
      this.parts.get('pair')!.replaceChildren(
        ...s.pair.map(([name, runs, balls], i) => {
          const e = document.createElement('span');
          const who = document.createElement('i');
          who.textContent = name;
          const b = document.createElement('b');
          b.textContent = runs;
          const small = document.createElement('small');
          small.textContent = `(${balls})`;
          e.append(who, ' ', b, ' ', small);
          if (!i) e.className = 'is-on';
          return e;
        }),
      );
    if (!this.is('marks', marks.join(' '))) return;
    // Empty places for the balls that are still to come.
    const legal = marks.filter((m) => !/^(nb|wd)/.test(m)).length;
    const rest = Array.from({ length: Math.max(0, 6 - legal) }, () => '');
    this.parts.get('over')!.replaceChildren(
      ...[...marks, ...rest].map((m) => {
        const e = document.createElement('i');
        e.textContent = m;
        e.className = m.endsWith('W')
          ? 'is-out'
          : m.endsWith('6')
            ? 'is-six'
            : m.endsWith('4')
              ? 'is-four'
              : m
                ? ''
                : 'is-open';
        return e;
      }),
    );
  }
  big(word: string, sub = '', tone: Tone = 'plain') {
    // Four, six and wicket have the colours of their balls in the strip.
    const sort = /^FOUR/.test(word)
      ? 'is-four'
      : /^SIX/.test(word)
        ? 'is-six'
        : /^(BOWLED|CAUGHT|LBW|RUN OUT|OUT)/.test(word)
          ? 'is-out'
          : word === 'Replay'
            ? 'is-replay'
            : '';
    super.big(word, sub, tone, sort);
  }
  override word(text: string) {
    super.word(text);
    if (this.root) this.kind('word', 'tv-word', toneOf(text));
  }
  /** Who sets the field or bowls, and the seconds he still has. */
  clock(c: Clock | undefined) {
    if (!this.root) return;
    this.show('clock', c !== undefined);
    if (!c) return;
    this.write('clock-left', String(Math.ceil(c.left)));
    this.write('clock-who', c.who);
    this.kind('clock', 'ck-clock', c.left <= SHORT ? 'is-short' : '');
    const part = (100 * Math.min(1, c.left / Math.max(1, c.limit))).toFixed(1);
    if (this.is('clock-part', part))
      this.parts.get('clock')!.style.setProperty('--part', `${part}%`);
  }
  /** In numbers what the word says: the moment and the power of the stroke. */
  shot(s: Shot | undefined) {
    if (!this.root) return;
    this.show('shot', s !== undefined);
    if (!s) return;
    const ms = Math.round(s.error * 1000);
    this.write(
      'shot-moment',
      ms === 0 ? 'on time' : `${Math.abs(ms)} ms ${ms < 0 ? 'early' : 'late'}`,
    );
    this.show('shot-speed', s.grade !== 'miss');
    this.write('shot-speed', `${Math.round(s.speed * 3.6)} km/h off the bat`);
  }
  /** `small`: only at the edge of the eye, the ball itself shows the moment. */
  bar(b: Bar | undefined, small = false) {
    super.bar(b);
    this.root?.classList.toggle('is-small-bar', small);
  }
  /** Exact state for tests: seconds until the ball is at the bat. */
  due(seconds: number | undefined, way = '', fit = '') {
    const value = seconds === undefined ? '' : seconds.toFixed(3);
    if (this.root && this.is('due', value)) this.root.dataset.due = value;
    // For tests: the right side for this ball, and how the arrow suits it.
    const dataset = this.root?.dataset;
    if (!dataset) return;
    if (dataset.way !== way) dataset.way = way;
    if (dataset.fit !== fit) dataset.fit = fit;
  }
  /**
   * The field from above, the way the player looks: `side` 1 has the bowler at
   * the top (batting), −1 the batter (bowling).
   */
  plan(play: Play | undefined, side: 1 | -1, aim?: number, color = '#ffcf3a') {
    const g = this.pen;
    if (!this.root) return;
    this.show('plan', play !== undefined);
    if (!g || !play) return;
    const k = this.scale;
    const X = (z: number) => SIZE / 2 - (z - this.mid[1]) * k * side,
      Y = (x: number) => SIZE / 2 + (x - this.mid[0]) * k * side;
    const dot = (x: number, z: number, r: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(X(z), Y(x), r, 0, 7);
      g.fill();
    };
    g.clearRect(0, 0, SIZE, SIZE);
    g.beginPath();
    for (const [x, z] of this.ground.edge) g.lineTo(X(z), Y(x));
    g.closePath();
    g.lineJoin = 'round';
    g.fillStyle = '#1f5a34e6';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#ffffff';
    g.stroke();
    const { half, crease } = this.ground;
    g.lineWidth = 9;
    g.strokeStyle = '#e0c48f';
    g.beginPath();
    g.moveTo(X(0), Y(-half));
    g.lineTo(X(0), Y(half));
    g.stroke();
    if (aim !== undefined) {
      g.lineWidth = 5;
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(X(0), Y(crease));
      g.lineTo(X(-Math.sin(aim) * 30), Y(crease - Math.cos(aim) * 30));
      g.stroke();
    }
    // Dark round every man: white on a pale pitch is lost otherwise.
    const man = (x: number, z: number, r: number, color: string) => {
      dot(x, z, r + 3, '#0b1233');
      dot(x, z, r, color);
    };
    for (const m of play.men) man(m.x, m.z, 9, '#ffffff');
    for (const r of play.runners) man(r.x, 1, 8, '#ffd23f');
    dot(play.ball.x, play.ball.z, 10, '#ffffff');
    dot(play.ball.x, play.ball.z, 7, '#d3283a');
  }
}
