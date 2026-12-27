import type { Ground, Play } from './play';
import { Tv, jump } from '../sports/tv';
import type { Bar, Tone } from '../sports/tv';
import './cricket.css';

export type { Bar, Key, Tone } from '../sports/tv';

// The match on the screen, the way television shows cricket: one strip along the
// lower edge with score, batters, over and what is needed; the commentators, the
// bar and the field from above stand on it. Written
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
  /** The other side bats: their colour. */
  theirs: boolean;
}
const SIZE = 380;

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
    add('score', 'strong', '', board);
    const title = add('title', 'div', 'tv-title', board);
    add('team', 'b', '', title);
    add('overs', 'span', '', title);
    add('pair', 'div', 'tv-pair', board);
    const over = add('bowls', 'div', 'tv-over', board);
    add('bowler', 'span', '', over);
    add('over', 'div', '', over);
    const need = add('need', 'div', 'tv-need', board);
    add('need-big', 'b', '', need);
    add('need-small', 'span', '', need);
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
          const b = document.createElement('b');
          b.textContent = runs;
          const small = document.createElement('small');
          small.textContent = `(${balls})`;
          e.append(`${name} `, b, ' ', small);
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
          : '';
    super.big(word, sub, tone, sort);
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
    g.fillStyle = '#2c6b3fd9';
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
    for (const m of play.men) dot(m.x, m.z, 9, '#ffffff');
    for (const r of play.runners) dot(r.x, 1, 8, '#ffcf3a');
    dot(play.ball.x, play.ball.z, 7, '#c4202f');
  }
}
