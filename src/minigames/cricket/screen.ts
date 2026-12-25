import type { Ground, Play } from './play';
import './screen.css';

// The match on the screen, the way television shows cricket: one strip along the
// lower edge with score, batters, over and what is needed; the commentators, the
// bar and the field from above stand on it. Written
// straight to the page, because a bar that has to be hit cannot wait for the
// slower HUD. In unit tests there is no page and nothing happens.

export interface Bar {
  /** The big one of the batter, with its words. */
  bat?: boolean;
  /** Everything in shares of the width, 0..1. */
  fair: readonly [number, number];
  green: readonly [number, number];
  /** From here on it is over the line. */
  over?: number | undefined;
  needle?: number | undefined;
}
export type Tone = 'plain' | 'good' | 'bad';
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
export interface Key {
  /** `left` and `right` are drawn as the buttons of a mouse. */
  key: string;
  text: string;
  on?: boolean;
  /** The one that would be clever now. */
  tip?: boolean;
}
const MOUSE = (side: 'left' | 'right') =>
  `<svg viewBox="0 0 18 24" width="18" height="24" aria-hidden="true"><path d="${side === 'left' ? 'M9 1.5A7.5 7.5 0 0 0 1.5 9v1.5H9z' : 'M9 1.5A7.5 7.5 0 0 1 16.5 9v1.5H9z'}" class="is-pressed"/><rect x="1.5" y="1.5" width="15" height="21" rx="7.5"/><path d="M9 1.5v9M1.5 10.5h15"/></svg>`;

const SIZE = 380;

/** Comes in from somewhere else; not for people who want no movement. */
const jump = (e: HTMLElement, from: string, ms = 260) => {
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    return;
  e.animate?.([{ transform: from, opacity: 0 }, {}], {
    duration: ms,
    easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)',
  });
};

export class Screen {
  private readonly root: HTMLElement | undefined;
  private readonly parts = new Map<string, HTMLElement>();
  private readonly said = new Map<string, string>();
  private readonly pen: CanvasRenderingContext2D | undefined;
  private readonly scale: number;
  private readonly mid: readonly [number, number];

  constructor(private readonly ground: Ground) {
    const xs = ground.edge.map((p) => p[0]),
      zs = ground.edge.map((p) => p[1]);
    const lx = Math.min(...xs),
      hx = Math.max(...xs),
      lz = Math.min(...zs),
      hz = Math.max(...zs);
    this.mid = [(lx + hx) / 2, (lz + hz) / 2];
    this.scale = (SIZE - 24) / Math.max(hx - lx, hz - lz);
    const page = globalThis.document;
    if (!page?.body) return;
    const root = (this.root = page.createElement('div'));
    root.className = 'cricket-screen';
    root.dataset.testid = 'cricket-screen';
    const add = (name: string, tag: string, cls: string, to: HTMLElement) => {
      const e = page.createElement(tag);
      if (cls) e.className = cls;
      e.dataset.testid = `cricket-${name}`;
      to.append(e);
      this.parts.set(name, e);
      return e;
    };
    const talk = add('talk', 'p', 'cricket-talk', root);
    add('talk-who', 'b', '', talk);
    add('talk-text', 'span', '', talk);
    const board = add('board', 'div', 'cricket-board', root);
    add('score', 'strong', '', board);
    const title = add('title', 'div', 'cricket-title', board);
    add('team', 'b', '', title);
    add('overs', 'span', '', title);
    add('pair', 'div', 'cricket-pair', board);
    const over = add('bowls', 'div', 'cricket-over', board);
    add('bowler', 'span', '', over);
    add('over', 'div', '', over);
    const need = add('need', 'div', 'cricket-need', board);
    add('need-big', 'b', '', need);
    add('need-small', 'span', '', need);
    const big = add('big', 'div', 'cricket-big', root);
    add('big-word', 'strong', '', big);
    add('big-sub', 'span', '', big);
    add('call', 'div', 'cricket-call', root);
    const low = add('low', 'div', 'cricket-low', root);
    add('word', 'div', 'cricket-word', low);
    add('keys', 'div', 'cricket-keys', low);
    const bar = add('bar', 'div', 'cricket-bar', low);
    for (const n of ['fair', 'green', 'over', 'needle'])
      add(`bar-${n}`, 'i', `is-${n}`, bar);
    for (const n of ['Early', 'Late'])
      add(`bar-${n}`, 'b', `is-${n.toLowerCase()}`, bar).textContent = n;
    add('balls', 'div', 'cricket-balls', low);
    const plan = add('plan', 'canvas', 'cricket-plan', root);
    const c = plan as HTMLCanvasElement;
    c.width = c.height = SIZE;
    this.pen = c.getContext('2d') ?? undefined;
    page.body.append(root);
    for (const n of [
      'big',
      'call',
      'bar',
      'keys',
      'balls',
      'board',
      'plan',
      'talk',
    ])
      this.show(n, false);
  }

  /** Writes only what is new. */
  private is(key: string, value: string) {
    if (this.said.get(key) === value) return false;
    this.said.set(key, value);
    return true;
  }
  private write(name: string, text: string) {
    if (this.is(name, text)) this.parts.get(name)!.textContent = text;
  }
  private show(name: string, on: boolean) {
    if (this.is(`${name}?`, String(on))) this.parts.get(name)!.hidden = !on;
  }
  private kind(name: string, base: string, extra: string) {
    if (this.is(`${name}!`, extra))
      this.parts.get(name)!.className = extra ? `${base} ${extra}` : base;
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
    this.kind('board', 'cricket-board', s.theirs ? 'is-theirs' : '');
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
  /** What a commentator says. */
  talk(who: string, text: string) {
    if (!this.root) return;
    this.show('talk', text !== '');
    if (!text) return;
    this.write('talk-who', who);
    this.write('talk-text', text);
  }
  big(word: string, sub = '', tone: Tone = 'plain') {
    if (!this.root) return;
    this.show('big', word !== '');
    // Four, six and wicket have the colours of their balls in the strip.
    const sort = /^FOUR/.test(word)
      ? 'is-four'
      : /^SIX/.test(word)
        ? 'is-six'
        : /^(BOWLED|CAUGHT|LBW|RUN OUT|OUT)/.test(word)
          ? 'is-out'
          : '';
    this.write('big-sub', sub);
    this.kind(
      'big',
      'cricket-big',
      [tone === 'plain' ? '' : `is-${tone}`, sort].join(' ').trim(),
    );
    if (!this.is('big-word', word)) return;
    const e = this.parts.get('big-word')!;
    e.textContent = word;
    if (word && sort) jump(e, 'translateX(-40vw) skewX(-24deg)', 320);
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
  /** What the partner calls. */
  call(text: string, sort: '' | 'yes' | 'no' = '') {
    if (!this.root) return;
    this.show('call', text !== '');
    this.write('call', text);
    this.kind('call', 'cricket-call', sort && `is-${sort}`);
  }
  word(text: string) {
    if (this.root) this.write('word', text);
  }
  bar(b: Bar | undefined) {
    if (!this.root) return;
    this.show('bar', b !== undefined);
    if (!b) return;
    this.kind('bar', 'cricket-bar', b.bat ? 'is-bat' : '');
    const part = (name: string, from: number, to: number) => {
      const k = `${(from * 100).toFixed(1)}%`,
        w = `${((to - from) * 100).toFixed(1)}%`;
      if (!this.is(`bar-${name}`, k + w)) return;
      const { style } = this.parts.get(`bar-${name}`)!;
      style.left = k;
      style.width = w;
    };
    part('fair', ...b.fair);
    part('green', ...b.green);
    part('over', b.over ?? 1, 1);
    this.show('bar-needle', b.needle !== undefined);
    if (b.needle !== undefined)
      this.parts.get('bar-needle')!.style.left =
        `${Math.max(0, Math.min(1, b.needle)) * 100}%`;
  }
  /** What the mouse and the keys do now. */
  keys(list: readonly Key[]) {
    this.list('keys', list);
  }
  /** The balls to choose from. */
  balls(list: readonly Key[]) {
    this.list('balls', list);
  }
  private list(name: 'keys' | 'balls', list: readonly Key[]) {
    if (!this.root) return;
    this.show(name, list.length > 0);
    if (!list.length) return;
    if (
      !this.is(
        name,
        list.map((k) => `${k.key}${k.text}${k.on}${k.tip}`).join('|'),
      )
    )
      return;
    this.parts.get(name)!.replaceChildren(
      ...list.map((k) => {
        const e = document.createElement('span');
        const b = document.createElement('kbd');
        if (k.key === 'left' || k.key === 'right') {
          b.className = 'is-mouse';
          b.innerHTML = MOUSE(k.key);
        } else b.textContent = k.key;
        e.append(b, k.text);
        e.className = `${k.on ? 'is-on' : ''}${k.tip ? ' is-tip' : ''}`.trim();
        return e;
      }),
    );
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

  dispose() {
    this.root?.remove();
  }
}
