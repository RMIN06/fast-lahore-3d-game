import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { BALLS, STEP } from '../sports/flight';
import { CRICKET } from '../sports/courts';
import type { Stage } from '../sports/stage';
import { jump } from '../sports/tv';
import type { Vec3 } from '../types';
import type { Ground, Play } from './play';
import { ASK, placeAt, traceOf, ZONE } from './review';
import type { Contact, ReviewReason, ReviewResult, Trace } from './review';
import './review.css';

// A review the way television shows it: the sound at the bat, the way of the
// ball, the last word. Everything drawn here comes out of the ball itself
// (`traceOf`): nothing is made up, moved or smoothed. In unit tests there is no
// page and no stage, and only the time runs.

export type Part = 'edge' | 'path' | 'verdict' | 'over';

/** Seconds of each part, with and without a look at the way of the ball. */
const LONG = { edge: 2.4, path: 4.6, verdict: 2.6 },
  SHORT = { edge: 3.6, path: 0, verdict: 2.8 };
/** The sound is shown from here to there around the bat (s of the ball). */
const BEFORE = 0.2,
  AFTER = 0.22;
/** In the last part the picture changes to the umpire after this (s). */
const SIGN = 1.2;

// ------------------------------------------------------------------ the sound

/** How a touch looks: height, half length (s), waves in a second. */
const WAVE: Record<Contact['what'], readonly [number, number, number]> = {
  bat: [1, 0.0045, 260],
  stumps: [0.75, 0.009, 170],
  pad: [0.5, 0.017, 75],
  glove: [0.36, 0.018, 60],
  ground: [0.3, 0.015, 65],
};
const NAME: Record<Contact['what'], string> = {
  bat: 'Bat',
  stumps: 'Stumps',
  pad: 'Pad',
  glove: 'Gloves',
  ground: 'Ground',
};
/** The sound line at one moment, −1..1: flat wherever nothing was touched. */
export function sound(contacts: readonly Contact[], t: number): number {
  let y = 0;
  for (const c of contacts) {
    const [high, long, waves] = WAVE[c.what];
    const d = t - c.t;
    if (Math.abs(d) > long * 3) continue;
    y +=
      high * Math.exp(-((d / long) ** 2)) * Math.cos(2 * Math.PI * waves * d);
  }
  return Math.max(-1, Math.min(1, y));
}

// ------------------------------------------------------------------- the words

type Look = 'in' | 'out' | 'call' | 'plain';
/** The three lines of the way of the ball, each with its word. */
export function wordsOf(
  r: ReviewResult,
  play: Play,
): readonly (readonly [name: string, word: string, look: Look])[] {
  const { lines } = r;
  if (!lines) return [];
  const call = "Umpire's call";
  const z = play.plan.land?.z ?? 0;
  return [
    lines.pitching === 'none'
      ? ['Pitching', 'Full toss', 'plain']
      : lines.pitching === 'out'
        ? ['Pitching', 'Outside leg', 'out']
        : z < -ZONE.half
          ? ['Pitching', 'Outside off', 'plain']
          : ['Pitching', 'In line', 'in'],
    lines.impact === 'call'
      ? ['Impact', call, 'call']
      : lines.impact === 'in'
        ? ['Impact', 'In line', 'in']
        : ['Impact', 'Outside', 'out'],
    lines.wickets === 'call'
      ? ['Wickets', call, 'call']
      : lines.wickets === 'in'
        ? ['Wickets', 'Hitting', 'in']
        : ['Wickets', 'Missing', 'out'],
  ];
}
const WHY: Record<ReviewReason, string> = {
  field: '',
  edge: 'The ball touched the bat',
  'no edge': 'The ball did not touch the bat',
  'bat first': 'Bat before pad',
  'pitched outside leg': 'Pitched outside leg',
  'impact outside': 'Hit him outside the line',
  missing: 'Missing the wickets',
  hitting: 'Hitting the wickets',
  "umpire's call": '',
};
const said = (out: boolean) => (out ? 'OUT' : 'NOT OUT');

/** The last word, what stands under it, and what became of the review. */
export function verdictOf(r: ReviewResult, left?: number) {
  const call = r.reason === "umpire's call" && !r.changed;
  return {
    word: call ? "UMPIRE'S CALL" : said(r.out),
    look: call ? 'is-call' : r.out ? 'is-out' : 'is-not',
    sub: call
      ? `${said(r.out)} stays`
      : WHY[r.reason] || (r.out ? '' : 'No edge'),
    review: `Review ${r.kept ? 'kept' : 'lost'}${left === undefined ? '' : `, ${left} left`}`,
  };
}

// ------------------------------------------------------------------- the page

class Page {
  readonly root: HTMLElement | undefined;
  private readonly parts = new Map<string, HTMLElement>();
  private readonly told = new Map<string, string>();
  constructor(name: string) {
    const page = globalThis.document;
    if (!page?.body) return;
    this.root = page.createElement('div');
    this.root.className = `tv ${name}`;
    this.root.dataset.testid = name;
    this.root.hidden = true;
    page.body.append(this.root);
  }
  add(name: string, tag: string, cls = '', to = this.root!) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.dataset.testid = `review-${name}`;
    to.append(e);
    this.parts.set(name, e);
    return e;
  }
  private is(key: string, value: string) {
    if (this.told.get(key) === value) return false;
    this.told.set(key, value);
    return true;
  }
  get(name: string) {
    return this.parts.get(name);
  }
  write(name: string, text: string) {
    if (this.root && this.is(name, text)) this.get(name)!.textContent = text;
  }
  look(name: string, cls: string) {
    if (this.root && this.is(`${name}!`, cls)) this.get(name)!.className = cls;
  }
  /** True when it has just come. */
  show(name: string, on: boolean) {
    if (!this.root || !this.is(`${name}?`, String(on))) return false;
    this.get(name)!.hidden = !on;
    return on;
  }
  open(on: boolean) {
    if (this.root) this.root.hidden = !on;
  }
  dispose() {
    this.root?.remove();
  }
}

/** "Review?" with a bar that runs down, after a decision that can be asked. */
export class ReviewAsk {
  private readonly page = new Page('cricket-ask');
  private left = 0;
  constructor() {
    const { page } = this;
    if (!page.root) return;
    page.add('said', 'strong');
    const body = page.add('ask', 'div', 'ask-body');
    const row = page.add('ask-row', 'div', 'ask-row', body);
    page.add('key', 'kbd', '', row).textContent = 'E';
    page.add('ask-word', 'b', '', row);
    page.add('ask-left', 'span', '', row);
    page.add('time', 'i', 'ask-time', body);
  }
  /** `left` reviews; without it only the decision, and `note` says who asks. */
  open(out: boolean, left: number | undefined, note = 'Review') {
    const { page } = this;
    this.left = ASK;
    page.write('said', said(out));
    page.look('said', out ? 'is-out' : 'is-not');
    page.show('key', left !== undefined);
    page.show('time', left !== undefined);
    page.write('ask-word', note);
    page.write(
      'ask-left',
      left === undefined ? '' : `${left} left. Click: go on`,
    );
    page.open(true);
    if (page.root) jump(page.get('said')!, 'translateX(-30vw)', 280);
    this.update(0);
  }
  /** Still time to ask? */
  update(dt: number): boolean {
    this.left = Math.max(0, this.left - dt);
    const bar = this.page.get('time');
    if (bar) bar.style.transform = `scaleX(${this.left / ASK})`;
    return this.left > 0;
  }
  close() {
    this.left = 0;
    this.page.open(false);
  }
  dispose() {
    this.page.dispose();
  }
}

// ------------------------------------------------------------ what stands there

/** Colours of the strip (sports/tv.css), as numbers. */
const REAL = 0xe2333f,
  AHEAD = 0xffd23f,
  MARK = 0xffffff,
  LINE = 0x2f66d8,
  HIT = 0xff3b46,
  TOUCH = 0xffd23f,
  MISS = 0x9fc0ff;
const SIDES = 8,
  THICK = 0.03;

/** Grows a mesh piece by piece, in places of the pitch. */
class Clay {
  readonly at: number[] = [];
  readonly color: number[] = [];
  readonly index: number[] = [];
  private readonly c = new Color();
  constructor(
    private readonly place: (x: number, y: number, z: number) => Vector3,
  ) {}
  point(x: number, y: number, z: number, color: number, light = 1, alpha = 1) {
    const p = this.place(x, y, z);
    this.at.push(p.x, p.y, p.z);
    const { r, g, b } = this.c.set(color).multiplyScalar(light);
    this.color.push(r, g, b, alpha);
    return this.at.length / 3 - 1;
  }
  /** A round piece from one place to the next. */
  tube(a: Readonly<Vec3>, b: Readonly<Vec3>, color: number) {
    const first = this.at.length / 3;
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1;
    for (const p of [a, b])
      for (let i = 0; i < SIDES; i += 1) {
        const w = (i / SIDES) * Math.PI * 2;
        const up = Math.sin(w) * THICK,
          side = Math.cos(w) * THICK;
        // Lighter on top: it looks round without a lamp.
        this.point(
          p[0] - (dy / l) * up,
          p[1] + (dx / l) * up,
          p[2] + side,
          color,
          0.78 + 0.22 * Math.sin(w),
        );
      }
    for (let i = 0; i < SIDES; i += 1) {
      const j = (i + 1) % SIDES;
      this.index.push(first + i, first + j, first + SIDES + i);
      this.index.push(first + j, first + SIDES + j, first + SIDES + i);
    }
  }
  /** A ring, flat on the ground or upright across the pitch. */
  ring(at: Readonly<Vec3>, from: number, to: number, flat: boolean) {
    const first = this.at.length / 3,
      n = 28;
    for (let i = 0; i < n; i += 1) {
      const c = Math.cos((i / n) * Math.PI * 2),
        s = Math.sin((i / n) * Math.PI * 2);
      for (const r of [from, to])
        this.point(
          at[0] + (flat ? c * r * 1.8 : 0),
          flat ? 0.016 : at[1] + c * r,
          at[2] + s * r,
          MARK,
        );
    }
    for (let i = 0; i < n; i += 1) {
      const a = first + i * 2,
        b = first + ((i + 1) % n) * 2;
      this.index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  box(from: Readonly<Vec3>, to: Readonly<Vec3>, color: number, alpha: number) {
    const first = this.at.length / 3;
    for (const x of [from[0], to[0]])
      for (const y of [from[1], to[1]])
        for (const z of [from[2], to[2]])
          this.point(x, y, z, color, y === to[1] ? 1 : 0.8, alpha);
    for (const f of [
      [0, 1, 3, 2],
      [4, 6, 7, 5],
      [0, 4, 5, 1],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 5, 7, 3],
    ] as const)
      this.index.push(
        first + f[0],
        first + f[1],
        first + f[2],
        first + f[0],
        first + f[2],
        first + f[3],
      );
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(this.at), 3),
    );
    g.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(this.color), 4),
    );
    g.setIndex(this.index);
    return g;
  }
}

const paint = () =>
  new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    side: DoubleSide,
    toneMapped: false,
    fog: false,
  });
const at = new Vector3(),
  look = new Vector3();
const spot: Vec3 = [0, 0, 0];

export interface ReviewStage {
  stage: Stage;
  ground: Ground;
  /** Stands at the bowler's end; the last picture is his. */
  umpire?: { at: Vector3 } | undefined;
  /** Not wanted beside the drawn ball: the real one. */
  hide?: readonly Object3D[];
  /** The moment for the umpire's arms. */
  onSign?: (r: ReviewResult) => void;
}

// ------------------------------------------------------------------- the show

/**
 * Runs from `start` until `update` says false. It has its own camera; the game
 * only plays the old ball again as far as `time` says, `slow` times as fast,
 * and calls `update` after it has drawn everything else.
 */
export class ReviewShow {
  part: Part = 'over';
  /** The moment of the ball that is to be seen (s after the hand let go). */
  time = 0;
  private r!: ReviewResult;
  private old!: Play;
  private trace: Trace = { real: [], contacts: [], ahead: [] };
  private long = LONG;
  /** Seconds in this part. */
  private s = 0;
  private from = 0;
  private to = 0;
  /** [second of the part, second of the ball] */
  private keys: readonly (readonly [number, number])[] = [];
  /** When each of the three lines gets its word. */
  private due: readonly number[] = [];
  private words: ReturnType<typeof wordsOf> = [];
  private signed = false;
  private view: Part | 'umpire' = 'over';
  private readonly page = new Page('cricket-review');
  private readonly pen: CanvasRenderingContext2D | undefined;
  private path: Mesh<BufferGeometry, MeshBasicMaterial> | undefined;
  private marks: Mesh<BufferGeometry, MeshBasicMaterial> | undefined;
  private ghost: Mesh<SphereGeometry, MeshStandardMaterial> | undefined;
  /** How much of `path` is drawn when: [second of the ball, indices]. */
  private grown: [number, number][] = [];
  /** First vertex of the stumps in `marks`. */
  private stumps = 0;
  private seen: Map<Object3D, boolean> | undefined;

  constructor(private readonly on?: ReviewStage) {
    const { page } = this;
    if (!page.root) return;
    const head = page.add('head', 'div', 'review-head');
    page.add('title', 'b', '', head).textContent = 'Review';
    page.add('field', 'span', '', head);
    const edge = page.add('edge', 'div', 'review-edge');
    const top = page.add('edge-top', 'div', 'review-edge-top', edge);
    page.add('edge-title', 'b', '', top).textContent = 'Edge sound';
    page.add('edge-word', 'span', '', top);
    const canvas = page.add('sound', 'canvas', '', edge) as HTMLCanvasElement;
    canvas.width = WIDE * 2;
    canvas.height = HIGH * 2;
    this.pen = canvas.getContext('2d') ?? undefined;
    const path = page.add('path', 'div', 'review-path');
    page.add('path-title', 'b', '', path).textContent = 'Ball path';
    for (let i = 0; i < 3; i += 1) {
      const row = page.add(`line-${i}`, 'div', '', path);
      page.add(`name-${i}`, 'span', '', row);
      page.add(`word-${i}`, 'strong', '', row);
    }
    const last = page.add('verdict', 'div', 'review-verdict');
    page.add('verdict-word', 'strong', '', last);
    page.add('verdict-sub', 'span', '', last);
    page.add('verdict-review', 'em', '', last);
  }

  /** Is it running? */
  get open() {
    return this.part !== 'over';
  }
  /** Seconds of the ball in one second of the show. */
  get slow(): number {
    if (this.part === 'edge') return (this.to - this.from) / this.long.edge;
    return 0;
  }
  /** What `traceOf` heard, for tests: the spikes stand here. */
  get contacts() {
    return this.trace.contacts;
  }

  /** `left`: reviews after this one, if it is to be told. */
  start(old: Play, r: ReviewResult, left?: number): void {
    this.clear();
    this.old = old;
    this.r = r;
    this.trace = traceOf(old);
    this.long = r.lines ? LONG : SHORT;
    this.from = old.plan.bat - BEFORE;
    this.to = old.plan.bat + AFTER;
    this.words = wordsOf(r, old);
    this.signed = false;
    this.plan();
    const { page } = this;
    if (page.root) {
      page.write('field', `Umpire: ${said(r.onField).toLowerCase()}`);
      const v = verdictOf(r, left);
      page.write('verdict-word', v.word);
      page.look('verdict', `review-verdict ${v.look}`);
      page.write('verdict-sub', v.sub);
      page.write('verdict-review', v.review);
      page.look('verdict-review', r.kept ? 'is-kept' : 'is-lost');
      this.words.forEach(([name], i) => page.write(`name-${i}`, name));
      page.open(true);
    }
    if (this.on && r.lines) this.build(this.on);
    this.go('edge');
    this.draw();
  }

  /** Moves on; false when it is over. Call it after everything is drawn. */
  update(dt: number): boolean {
    if (!this.open) return false;
    this.s += dt;
    const whole = this.long[this.part as 'edge'];
    if (this.s >= whole) {
      const rest = this.s - whole;
      if (this.part === 'verdict') {
        this.clear();
        return false;
      }
      this.go(this.part === 'edge' && this.r.lines ? 'path' : 'verdict');
      this.s = rest;
    }
    this.draw();
    this.film(dt);
    return true;
  }
  /** Straight to the last word; there, to the end. */
  skip(): void {
    if (!this.open) return;
    if (this.part === 'verdict') this.s = this.long.verdict;
    else this.go('verdict');
  }
  dispose(): void {
    this.clear();
    this.page.dispose();
  }

  private go(part: Part) {
    this.part = part;
    this.s = 0;
  }
  private clear() {
    this.part = 'over';
    this.view = 'over';
    this.page.open(false);
    this.people(true);
    for (const m of [this.path, this.marks, this.ghost]) {
      if (!m) continue;
      m.removeFromParent();
      m.geometry.dispose();
      m.material.dispose();
    }
    this.path = this.marks = this.ghost = undefined;
  }

  // --------------------------------------------------------------- the moments

  /** Where the ball is when, while its way is shown: it waits at each answer. */
  private plan() {
    const { plan } = this.old;
    const pad = this.hit;
    const land = this.r.lines?.pitching === 'none' ? undefined : plan.land?.t;
    this.keys = [
      [0.4, 0],
      ...(land === undefined
        ? []
        : ([
            [1.35, land],
            [1.8, land],
          ] as const)),
      [2.2, pad],
      // The longest wait is before the wickets.
      [3.1, pad],
      [3.75, plan.stumps],
    ];
    this.due = [1.4, 2.25, 3.8];
  }
  /** When it met the pad: from there on it is only worked out. */
  private get hit() {
    return (
      this.trace.contacts.find((c) => c.what === 'pad')?.t ?? this.old.plan.bat
    );
  }
  private moment(s: number): number {
    const { keys } = this;
    for (let i = 1; i < keys.length; i += 1) {
      const [b, to] = keys[i]!,
        [a, from] = keys[i - 1]!;
      if (s < b) return from + (to - from) * Math.max(0, (s - a) / (b - a));
    }
    return keys[keys.length - 1]![1];
  }

  // ------------------------------------------------------------------- drawing

  private draw() {
    const { page, part, s } = this;
    this.time =
      part === 'edge'
        ? this.from + (this.to - this.from) * Math.min(1, s / this.long.edge)
        : this.to;
    // Seconds of the ball on its drawn way.
    const t = this.moment(part === 'path' ? s : 99);
    const sign = part === 'verdict' && (!this.r.lines || s > SIGN);
    if (sign && !this.signed) {
      this.signed = true;
      this.on?.onSign?.(this.r);
    }
    const virtual =
      !!this.path && (part === 'path' || (part === 'verdict' && !sign));
    this.people(!virtual);
    for (const m of [this.path, this.marks, this.ghost])
      if (m) m.visible = virtual;
    if (virtual) this.grow(t);
    if (!page.root) return;
    page.root.dataset.part = part;
    page.show('edge', part === 'edge' || (part === 'verdict' && !this.r.lines));
    if (page.show('path', !!this.r.lines && part !== 'edge'))
      jump(page.get('path')!, 'translateX(40%)');
    if (page.show('verdict', part === 'verdict'))
      jump(page.get('verdict-word')!, 'translateX(-40vw) skewX(-24deg)', 320);
    this.words.forEach(([, word, sort], i) => {
      const known = part === 'verdict' || s >= this.due[i]!;
      page.write(`word-${i}`, known ? word : '');
      page.look(`word-${i}`, known ? `is-${sort}` : '');
    });
    if (part !== 'path') this.line(part === 'edge' ? this.time : this.to);
  }

  /** The sound as far as moment `t`. */
  private line(t: number) {
    const { pen: g, page, trace, old, from, to } = this;
    const heard = trace.contacts.filter((c) => c.t >= from && c.t <= t);
    const bat = heard.find((c) => c.what === 'bat'),
      pad = heard.find((c) => c.what === 'pad');
    // Only when it is past the bat can one say that there was nothing.
    const past = t > old.plan.stumps + 0.01;
    page.write(
      'edge-word',
      bat
        ? pad
          ? bat.t < pad.t
            ? 'Bat first, then pad'
            : 'Pad first, then bat'
          : 'Bat'
        : past
          ? 'Nothing at the bat'
          : '',
    );
    page.look('edge-word', bat ? 'is-bat' : '');
    if (!g) return;
    const X = (time: number) => ((time - from) / (to - from)) * WIDE,
      mid = HIGH * 0.5,
      tall = HIGH * 0.31;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, WIDE, HIGH);
    g.font = "600 15px Bahnschrift, 'DIN Alternate', sans-serif";
    g.textAlign = 'center';
    // From the bat to the stumps: only here can bat and ball meet.
    const x = X(old.plan.bat - 0.01),
      wide = X(old.plan.stumps) - x;
    g.fillStyle = '#f7f6f11f';
    g.fillRect(x, 0, wide, HIGH);
    g.fillStyle = '#f7f6f1b8';
    g.fillText('at the batter', x + wide / 2, HIGH - 6);
    g.strokeStyle = '#f7f6f138';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, mid);
    g.lineTo(WIDE, mid);
    g.stroke();
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 2.5;
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i <= X(t) * 2; i += 1)
      g.lineTo(
        i / 2,
        mid - tall * sound(trace.contacts, from + (i / 2 / WIDE) * (to - from)),
      );
    g.stroke();
    let last = -99,
      low = false;
    for (const c of heard) {
      const cx = X(c.t);
      // Two names side by side would lie on each other.
      low = cx - last < 62 && !low;
      last = cx;
      g.fillStyle = c.what === 'bat' ? '#ffd23f' : '#f7f6f1';
      g.fillText(NAME[c.what], Math.min(WIDE - 28, cx), low ? 32 : 15);
    }
    if (t >= to) return;
    g.fillStyle = '#f7f6f1';
    g.fillRect(X(t) - 1, 0, 2, HIGH);
  }

  // ----------------------------------------------------------------- the way

  private build({ stage, ground }: ReviewStage) {
    const { trace, old } = this;
    const place = (x: number, y: number, z: number) => stage.p(x, z, y, at);
    const clay = new Clay(place);
    this.grown = [[0, 0]];
    const { lines } = this.r;
    const pad = this.hit;
    const land =
      lines?.pitching === 'none' ? Infinity : (old.plan.land?.t ?? Infinity);
    const { half } = ground;
    const a: Vec3 = [0, 0, 0],
      b: Vec3 = [0, 0, 0];
    // The real way as far as the pad, from there on the one worked out.
    const piece = (from: number, to: number, dash: boolean) => {
      const step = STEP * 3;
      for (let t = from, n = 0; t < to - 1e-6; t += step, n += 1) {
        const end = Math.min(to, t + step);
        const way = dash ? trace.ahead : trace.real;
        placeAt(way, t, a);
        placeAt(way, end, b);
        if (!dash || n % 2 === 0) clay.tube(a, b, dash ? AHEAD : REAL);
        this.grown.push([end, clay.index.length]);
      }
    };
    const mark = (t: number, flat: boolean) => {
      placeAt(trace.ahead, t, a);
      clay.ring(a, flat ? 0.07 : 0.055, flat ? 0.115 : 0.085, flat);
      this.grown.push([t, clay.index.length]);
    };
    piece(0, Math.min(land, pad), false);
    if (land < pad) {
      mark(land, true);
      piece(land, pad, false);
    }
    mark(pad, false);
    piece(pad, old.plan.stumps, true);
    this.path = new Mesh(clay.build(), paint());
    this.path.renderOrder = 5;

    // The line between the wickets, and the stumps.
    const flat = new Clay(place);
    const h = 0.012;
    const c = [
      flat.point(-half, h, -ZONE.half, LINE, 1, 0.42),
      flat.point(-half, h, ZONE.half, LINE, 1, 0.42),
      flat.point(half, h, ZONE.half, LINE, 1, 0.42),
      flat.point(half, h, -ZONE.half, LINE, 1, 0.42),
    ] as const;
    flat.index.push(c[0], c[1], c[2], c[0], c[2], c[3]);
    this.stumps = c.length;
    const w = ZONE.half - CRICKET.drawn.stumpGap;
    for (const k of [-1, 0, 1]) {
      const z = k * CRICKET.drawn.stumpGap;
      flat.box([half - w, 0, z - w], [half + w, ZONE.high, z + w], MARK, 0.55);
    }
    this.marks = new Mesh(flat.build(), paint());
    this.marks.material.depthWrite = false;
    this.marks.renderOrder = 4;
    this.ghost = new Mesh(
      new SphereGeometry(BALLS.cricket.radius * 1.35, 20, 14),
      new MeshStandardMaterial({
        color: 0xb3202c,
        emissive: 0x7a0f18,
        roughness: 0.45,
        fog: false,
      }),
    );
    this.ghost.renderOrder = 6;
    for (const m of [this.path, this.marks, this.ghost]) {
      m.frustumCulled = false;
      m.visible = false;
      stage.root.add(m);
    }
  }

  private grow(t: number) {
    const { path, marks, ghost, trace, on } = this;
    if (!path || !marks || !ghost || !on) return;
    let n = 0;
    for (const [when, count] of this.grown) if (when <= t + 1e-6) n = count;
    path.geometry.setDrawRange(0, n);
    placeAt(t <= this.hit ? trace.real : trace.ahead, t, spot);
    on.stage.p(spot[0], spot[2], spot[1], ghost.position);
    // The stumps take the colour of the answer.
    const known = this.part === 'verdict' || this.s >= this.due[2]!;
    const { wickets } = this.r.lines!;
    const color = marks.geometry.getAttribute('color') as BufferAttribute;
    tint.set(
      !known
        ? MARK
        : wickets === 'in'
          ? HIT
          : wickets === 'call'
            ? TOUCH
            : MISS,
    );
    const { r, g, b } = tint;
    if (
      color.getX(this.stumps) === Math.fround(r) &&
      color.getY(this.stumps) === Math.fround(g)
    )
      return;
    for (let i = this.stumps; i < color.count; i += 1) color.setXYZ(i, r, g, b);
    color.needsUpdate = true;
  }

  /** Nobody stands in the drawn way; afterwards everybody is as before. */
  private people(on: boolean) {
    const { on: where } = this;
    if (!where) return;
    if (on) {
      if (this.seen) for (const [o, was] of this.seen) o.visible = was;
      this.seen = undefined;
      return;
    }
    const all = [
      ...where.stage.athletes.map((a) => a.root as Object3D),
      ...(where.hide ?? []),
    ];
    this.seen ??= new Map(all.map((o) => [o, o.visible]));
    for (const o of all) o.visible = false;
  }

  // ---------------------------------------------------------------- the camera

  private film(dt: number) {
    const { on, part, r, s } = this;
    if (!on) return;
    const { stage, ground } = on;
    const { half, crease } = ground;
    const { plan } = this.old;
    const view =
      part === 'verdict'
        ? on.umpire && (!r.lines || s > SIGN)
          ? 'umpire'
          : r.lines
            ? 'path'
            : 'edge'
        : part;
    let fov = 30,
      rate = 3;
    if (view === 'edge') {
      // From the off side, a little before the bat: the gap is open to the eye.
      stage.p(crease - 4, -2.6, 1.05, at);
      // The ball in the upper half: the sound line has the lower one.
      stage.p(crease - 0.1, plan.line * 0.5, 0.36, look);
      fov = 27;
    } else if (view === 'path') {
      // Behind the bowler's arm, then after the ball to the wickets.
      const k = smooth((s - 2.2) / 1.5) * Number(part === 'path');
      const close = part === 'verdict' ? 1 : k;
      // A little beside it at the end, or the last piece hides behind itself.
      const from = -half - 2.2;
      stage.p(
        from + close * (half - 5 - from),
        0.05 - close * 1.25,
        2.7 - close * 0.95,
        at,
      );
      stage.p(
        half - 3.4 + close * 2.7,
        0.25 + close * 0.2,
        0.42 + close * 0.3,
        look,
      );
      fov = 25;
      rate = 9;
    } else if (on.umpire) {
      const u = on.umpire.at;
      const a = stage.a(u.x, u.z),
        b = stage.b(u.x, u.z);
      // At the left: the word in the middle must not cover his arm.
      stage.p(a + 4.6, b - 0.7, 1.7, at);
      stage.p(a, b - 1.75, 1.35, look);
      fov = 34;
    }
    const cut = this.view !== view;
    this.view = view;
    stage.film(cut ? 99 : dt, at, look, fov, rate, rate);
  }
}
const tint = new Color();
const smooth = (k: number) => {
  const x = Math.max(0, Math.min(1, k));
  return x * x * (3 - 2 * x);
};
/** Size of the sound line on the page. */
const WIDE = 640,
  HIGH = 118;
