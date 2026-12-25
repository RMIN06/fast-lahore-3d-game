import type { Ground, Play } from './play';
import './screen.css';

// The match on the screen: scoreboard, big words, bar and field plan. Written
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

const SIZE = 380;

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
    const board = add('board', 'div', 'cricket-board', root);
    add('title', 'b', '', board);
    add('over', 'div', 'cricket-over', board);
    add('line', 'small', '', board);
    const big = add('big', 'div', 'cricket-big', root);
    add('big-word', 'strong', '', big);
    add('big-sub', 'span', '', big);
    add('call', 'div', 'cricket-call', root);
    const low = add('low', 'div', 'cricket-low', root);
    add('word', 'div', 'cricket-word', low);
    const bar = add('bar', 'div', 'cricket-bar', low);
    for (const n of ['fair', 'green', 'over', 'needle'])
      add(`bar-${n}`, 'i', `is-${n}`, bar);
    for (const n of ['Early', 'Perfect', 'Late'])
      add(`bar-${n}`, 'b', `is-${n.toLowerCase()}`, bar).textContent = n;
    add('keys', 'div', 'cricket-keys', low);
    const plan = add('plan', 'canvas', 'cricket-plan', root);
    const c = plan as HTMLCanvasElement;
    c.width = c.height = SIZE;
    this.pen = c.getContext('2d') ?? undefined;
    page.body.append(root);
    for (const n of ['big', 'call', 'bar', 'keys', 'board', 'plan'])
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

  board(title: string, line: string, marks: readonly string[]) {
    if (!this.root) return;
    this.show('board', title !== '');
    this.write('title', title);
    this.write('line', line);
    if (!this.is('marks', marks.join(' '))) return;
    this.parts.get('over')!.replaceChildren(
      ...marks.map((m) => {
        const e = document.createElement('i');
        e.textContent = m;
        e.className = m.endsWith('W')
          ? 'is-out'
          : m.endsWith('6')
            ? 'is-six'
            : m.endsWith('4')
              ? 'is-four'
              : '';
        return e;
      }),
    );
  }
  big(word: string, sub = '', tone: Tone = 'plain') {
    if (!this.root) return;
    this.show('big', word !== '');
    this.write('big-word', word);
    this.write('big-sub', sub);
    this.kind('big', 'cricket-big', tone === 'plain' ? '' : `is-${tone}`);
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
    if (b.bat) {
      const mid = `${((b.green[0] + b.green[1]) * 50).toFixed(1)}%`;
      if (this.is('bar-mid', mid))
        this.parts.get('bar-Perfect')!.style.left = mid;
    }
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
  keys(list: readonly { key: string; text: string; on: boolean }[]) {
    if (!this.root) return;
    this.show('keys', list.length > 0);
    if (!this.is('keys', list.map((k) => k.text + String(k.on)).join('|')))
      return;
    this.parts.get('keys')!.replaceChildren(
      ...list.map((k) => {
        const e = document.createElement('span');
        const b = document.createElement('kbd');
        b.textContent = k.key;
        e.append(b, k.text);
        if (k.on) e.className = 'is-on';
        return e;
      }),
    );
  }

  /**
   * The field from above, the way the player looks: `side` 1 has the bowler at
   * the top (batting), −1 the batter (bowling).
   */
  plan(play: Play | undefined, side: 1 | -1, aim?: number, color = '#ffc978') {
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
    g.fillStyle = '#23432fd9';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#f3eee4b0';
    g.stroke();
    const { half, crease } = this.ground;
    g.lineWidth = 9;
    g.strokeStyle = '#b8a079';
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
    for (const m of play.men) dot(m.x, m.z, 8, '#f3eee4');
    for (const r of play.runners) dot(r.x, 1, 7, '#4fa3ff');
    dot(play.ball.x, play.ball.z, 5, '#ff5b4d');
  }

  dispose() {
    this.root?.remove();
  }
}
