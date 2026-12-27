import {
  at,
  between,
  box,
  camera,
  change,
  circle,
  clamp,
  clear,
  confetti,
  during,
  ease,
  fingers,
  hand,
  ink,
  keycap,
  label,
  lerp,
  line,
  oval,
  path,
  person,
  pop,
  pressed,
  room,
  shade,
  shape,
  shoutOut,
  sparkle,
  stamp,
  stand,
  text,
} from '../kit';
import type { C, Look, Mood, Point } from '../kit';
import {
  BISHOP,
  ChessGame,
  from,
  isEnPassant,
  KING,
  KNIGHT,
  nameOf,
  PAWN,
  promotion,
  QUEEN,
  ROOK,
  START,
  to,
  WHITE,
} from '../../minigames/chess/rules';
import type { Tutorial } from '../types';

// Chess: what checkmate is, how a piece is moved, how each of them walks, what
// check means, and the two keys for help. The dots, rings and the glowing king
// are worked out by the game's own rules, so the film cannot show a wrong move.

// ---- the board: one square is 1, white sits near us

const EYE = [0.6, 12.4, 9.4] as const,
  AT = [0.6, 0, -0.3] as const;
/** The table with the one across, and closer: only the board. */
const TABLE = camera(EYE, AT, 65.8, [480, 303]),
  CLOSE = camera(EYE, AT, 53.5, [480, 240]);
/** Every scene says first from where it is seen. */
let cam = TABLE;
/** How much shorter a standing piece looks from up here. */
const UP = 0.6,
  FLAT = 0.8;
const file = (square: string) => square.charCodeAt(0) - 97 - 3.5,
  row = (square: string) => 4.5 - Number(square[1]);
const spot = (square: string, high = 0): Point =>
  cam.at(file(square), high, row(square));

const PALE = '#e2bf86',
  DARK = '#8a5232',
  FRAME = '#5b3020';
/** Colours of the game's marks (src/minigames/chess/board.ts). */
const DOT = '#19c4b2',
  TAKE = '#f4512c',
  CHOSEN = '#ffb52e',
  LAST = '#f29a2e',
  CHECK = '#f0261c';

function slab(
  c: C,
  x: number,
  z: number,
  half: number,
  y: number,
  fill: string,
) {
  cam.fill(
    c,
    [
      [x - half, y, z - half],
      [x + half, y, z - half],
      [x + half, y, z + half],
      [x - half, y, z + half],
    ],
    fill,
  );
}
function table(c: C) {
  const FAR = cam === TABLE ? 5.75 : 9;
  cam.fill(
    c,
    [
      [-15, -0.35, -FAR],
      [15, -0.35, -FAR],
      [15, -0.35, 8],
      [-15, -0.35, 8],
    ],
    '#a06a42',
  );
  for (let i = 0; i < 14; i += 1)
    cam.stripe(
      c,
      [-14, -0.35, 0.4 - FAR + i * 1.1],
      [14, -0.35, 0.5 - FAR + i * 1.1],
      i % 2 ? '#94603b' : '#ab744a',
      0.09,
    );
  cam.stripe(c, [-15, -0.35, -FAR], [15, -0.35, -FAR], '#6d4327', 0.2);
  slab(c, 0, 0, 5.5, -0.34, '#264a3d');
  slab(c, 0, 0, 5.38, -0.33, '#305a4a');
  // The board is a thick piece of wood.
  slab(c, 0.1, 0.24, 4.75, -0.32, 'rgba(10,20,24,.35)');
  cam.fill(
    c,
    [
      [-4.64, 0, 4.64],
      [4.64, 0, 4.64],
      [4.64, -0.34, 4.64],
      [-4.64, -0.34, 4.64],
    ],
    '#3a1c12',
  );
  slab(c, 0, 0, 4.64, 0, FRAME);
  slab(c, 0, 0, 4.12, 0, '#d9b47a');
  slab(c, 0, 0, 4.07, 0, FRAME);
  for (let f = 0; f < 8; f += 1)
    for (let r = 0; r < 8; r += 1)
      slab(
        c,
        f - 3.5,
        3.5 - r,
        0.5,
        0,
        shade((f + r) % 2 ? PALE : DARK, ((f * 5 + r * 3) % 4) * 0.02),
      );
  for (let i = 0; i < 8; i += 1) {
    const [x, y] = cam.at(i - 3.5, 0, 4.37),
      [u, v] = cam.at(-4.37, 0, 3.5 - i);
    text(c, 'abcdefgh'[i]!, x, y, { size: 18, color: '#e9cd97' });
    text(c, String(i + 1), u, v, { size: 18, color: '#e9cd97' });
  }
}

// ---- marks on the squares

/** The rounded frame of a chosen square, or the pale one of the keys. */
function frame(c: C, square: string, chosen: boolean, show = 1) {
  if (show <= 0) return;
  const x = file(square),
    z = row(square),
    h = 0.44;
  c.save();
  c.globalAlpha *= show;
  if (chosen) slab(c, x, z, h, 0, clear(CHOSEN, 0.5));
  c.beginPath();
  for (const [a, b] of [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ] as const)
    c.lineTo(...cam.at(x + a, 0, z + b));
  c.closePath();
  c.lineJoin = 'round';
  c.lineWidth = 7;
  c.strokeStyle = 'rgba(20,16,30,.35)';
  c.stroke();
  c.lineWidth = 4.5;
  c.strokeStyle = chosen ? CHOSEN : '#f4f9ff';
  c.stroke();
  c.restore();
}
function mark(c: C, square: string, take: boolean, show = 1, t = 0) {
  if (show <= 0) return;
  const [x, y] = spot(square),
    s = cam.px(file(square), 0, row(square));
  if (take) {
    oval(
      c,
      x,
      y,
      s * 0.45,
      s * 0.45 * FLAT,
      undefined,
      clear(ink.dark, 0.4),
      9,
    );
    oval(c, x, y, s * 0.45, s * 0.45 * FLAT, undefined, TAKE, 5.5);
  } else {
    const r = s * 0.19 * show * (1 + 0.07 * Math.sin(t * 6));
    oval(c, x, y + 1.5, r + 2, (r + 2) * FLAT, clear(ink.dark, 0.4));
    oval(c, x, y, r, r * FLAT, DOT);
    oval(c, x - r * 0.2, y - r * 0.25, r * 0.5, r * 0.26, '#8df0e2');
  }
}

// ---- the men, turned on a lathe as in the game (millimetres, 50 to a square)

type Line = readonly (readonly [r: number, y: number])[];
const foot = (r: number): Line => [
  [r - 1, 0],
  [r - 0.2, 2],
  [r, 3.5],
  [r - 0.6, 5],
  [r - 2.2, 6.6],
];
const BODY: Record<number, Line> = {
  [PAWN]: [
    ...foot(14.5),
    [9.6, 10.5],
    [7, 15],
    [5.6, 21],
    [5.2, 28],
    [9.4, 29.2],
    [9.4, 31.6],
    [5, 32.4],
  ],
  [KNIGHT]: [
    ...foot(16.5),
    [13.4, 8.4],
    [15.6, 10.4],
    [15.6, 12.6],
    [13, 13.6],
  ],
  [BISHOP]: [
    ...foot(16),
    [12, 9.8],
    [8.6, 15],
    [6.5, 22],
    [5.8, 31],
    [5.9, 38.4],
    [10, 39],
    [10, 41],
    [7.6, 42.4],
    [5.8, 44],
    [8.6, 49],
    [8.9, 53],
    [7, 58.6],
    [3.4, 63],
    [1.4, 64.4],
  ],
  [ROOK]: [
    ...foot(16.5),
    [12.6, 9.6],
    [10.4, 14.6],
    [9.4, 21],
    [9.2, 32.6],
    [12.4, 33.4],
    [12.4, 35.2],
    [10.4, 37.6],
    [13.6, 41.4],
    [13.6, 51],
  ],
  [QUEEN]: [
    ...foot(18),
    [13.9, 10],
    [10.2, 15.6],
    [7.8, 23],
    [6.7, 33],
    [6.7, 45.6],
    [11.6, 46.4],
    [11.6, 48.6],
    [7, 51],
    [7.4, 56],
    [9.4, 62],
    [13, 70],
  ],
  [KING]: [
    ...foot(19),
    [14.8, 10.2],
    [11, 16.2],
    [8.4, 24],
    [7.2, 35],
    [7.2, 50.6],
    [12.2, 51.4],
    [12.2, 54],
    [7.4, 56.4],
    [8, 61],
    [9.8, 68],
    [12.4, 74.4],
    [12, 76.4],
    [7, 80],
    [2.4, 82],
  ],
};
/** The horse's head, seen from the side; it looks to the left. */
const HORSE: Line = [
  [12.6, 13],
  [12.8, 22],
  [11.6, 32],
  [8.2, 41],
  [3.6, 47],
  [1.4, 54.5],
  [-1.6, 49.4],
  [-5, 47.6],
  [-9.4, 42],
  [-14.8, 35],
  [-15.6, 31],
  [-13.2, 28],
  [-9.8, 28.6],
  [-7.4, 31.2],
  [-3.4, 31],
  [-7.6, 23.6],
  [-10.6, 17.6],
  [-10.8, 13],
];
const TALL: Record<number, number> = {
  [PAWN]: 0.9,
  [KNIGHT]: 1.12,
  [BISHOP]: 1.34,
  [ROOK]: 1.04,
  [QUEEN]: 1.58,
  [KING]: 1.84,
};
const WOOD = {
  white: ['#b5834a', '#fbe8bd', '#d3a567', '#50301a'],
  black: ['#2b130d', '#a05f45', '#43201a', '#160907'],
} as const;

/** A man standing at a point of the stage; `s` is the width of a square there. */
function man(
  c: C,
  type: number,
  white: boolean,
  x: number,
  y: number,
  s: number,
  how: { glow?: number; lean?: number; high?: number } = {},
) {
  const { glow = 0, lean = 0, high = 0 } = how,
    [dark, light, mid, edge] = WOOD[white ? 'white' : 'black'],
    k = s / 50,
    r = BODY[type]![1]![0] * k;
  // Its shadow stays on the wood while it flies.
  oval(
    c,
    x + s * (0.08 + high * 0.1),
    y + s * high * UP + 2,
    r * (1.16 + high * 0.1),
    r * FLAT * 1.05,
    `rgba(20,10,20,${0.34 / (1 + high)})`,
  );
  at(c, x, y, { turn: lean }, () => {
    const g = c.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, mid);
    g.addColorStop(0.32, light);
    g.addColorStop(0.62, mid);
    g.addColorStop(1, dark);
    const body = BODY[type]!;
    const outline = () => {
      c.beginPath();
      body.forEach(([a, h]) => c.lineTo(-a * k, -h * k * UP));
      [...body].reverse().forEach(([a, h]) => c.lineTo(a * k, -h * k * UP));
      c.ellipse(0, 0, body[0]![0] * k, body[0]![0] * k * FLAT, 0, 0, Math.PI);
      c.closePath();
    };
    const horse = () => {
      c.beginPath();
      HORSE.forEach(([a, h]) => c.lineTo(a * k * 1.06, -h * k * UP * 1.04));
      c.closePath();
    };
    /** Everything round on top of the body. */
    const head = () => {
      c.beginPath();
      if (type === PAWN) c.arc(0, -39 * k * UP, 7.8 * k, 0, Math.PI * 2);
      if (type === BISHOP) c.arc(0, -66 * k * UP, 2.6 * k, 0, Math.PI * 2);
      if (type === QUEEN) {
        // Five points with small balls and a bigger one in the middle.
        for (let i = -2; i <= 2; i += 1) {
          const a = i * 6 * k,
            b = -(75 - Math.abs(i) * 1.6) * k * UP;
          c.moveTo(a + 2.6 * k, b);
          c.arc(a, b, (i ? 2.6 : 3.6) * k, 0, Math.PI * 2);
        }
      }
      if (type === KING) {
        c.rect(-1.7 * k, -94 * k * UP, 3.4 * k, 14 * k * UP);
        c.rect(-5 * k, -91 * k * UP, 10 * k, 4.6 * k * UP);
      }
    };
    c.lineJoin = 'round';
    const drawn = (what: () => void) => {
      what();
      if (glow > 0) {
        c.strokeStyle = clear(CHOSEN, 0.9 * glow);
        c.lineWidth = 9;
        c.stroke();
      }
      c.strokeStyle = edge;
      c.lineWidth = 4.2;
      c.stroke();
    };
    drawn(outline);
    drawn(head);
    if (type === KNIGHT) drawn(horse);
    c.fillStyle = g;
    if (type === QUEEN || type === KING || type === BISHOP) {
      head();
      c.fill();
    }
    outline();
    c.fill();
    if (type === PAWN) {
      head();
      c.fill();
      circle(
        c,
        -2.4 * k,
        -42 * k * UP,
        2.2 * k,
        clear('#ffffff', white ? 0.8 : 0.4),
      );
    }
    if (type === KNIGHT) {
      horse();
      c.fill();
      // Mane, eye, nostril.
      c.beginPath();
      c.moveTo(1.4 * k, -50 * k * UP);
      c.quadraticCurveTo(9 * k, -40 * k * UP, 8.6 * k, -16 * k * UP);
      c.lineWidth = 2.4;
      c.strokeStyle = clear(edge, 0.7);
      c.stroke();
      circle(c, -5.4 * k, -41 * k * UP, 1.6 * k, edge);
      circle(c, -13 * k, -32.4 * k * UP, 0.9 * k, edge);
    }
    // Rings and edges that a lathe leaves.
    const groove = (h: number, a: number) => {
      c.beginPath();
      c.ellipse(
        0,
        -h * k * UP,
        a * k,
        a * k * FLAT * 0.36,
        0,
        0.1,
        Math.PI - 0.1,
      );
      c.lineWidth = 1.8;
      c.strokeStyle = clear(edge, 0.62);
      c.stroke();
    };
    groove(6.6, body[1]![0] - 2.6);
    if (type === PAWN) groove(31, 9);
    if (type === BISHOP) groove(40, 9.6);
    if (type === QUEEN) groove(47.4, 11.2);
    if (type === KING) {
      groove(52.6, 11.8);
      groove(75, 11.8);
    }
    if (type === BISHOP)
      line(c, 1 * k, -58 * k * UP, 5 * k, -52 * k * UP, edge, 2.4);
    if (type === ROOK) {
      groove(41.6, 13.4);
      // Three teeth of the wall.
      for (const a of [-5.6, 5.6])
        box(c, a * k - 1.7 * k, -52.4 * k * UP, 3.4 * k, 5.6 * k * UP, 0, edge);
    }
  });
}

// ---- a game as a film

/** When a piece is taken hold of, when it is sent on its way, and where: "e2e4". */
interface Act {
  pick: number;
  put: number;
  move?: string;
  /** Takes the last moves back instead. */
  undo?: number;
}
interface Stop {
  t: number;
  x: number;
  z: number;
  /** Seconds on the way there, and how high. */
  time: number;
  high: number;
  off?: boolean;
}
interface Man {
  type: number;
  white: boolean;
  square: string;
  stops: Stop[];
  becomes?: { t: number; type: number };
}
interface Beat extends Act {
  a: string;
  z: string;
  rival: boolean;
  dots: string[];
  takes: string[];
  lands: number;
}
interface Film {
  men: Man[];
  beats: Beat[];
  /** The king of this square glows from `t` until `end`. */
  checks: { square: string; t: number; end: number }[];
}
/** The other one's hand is slower than a click. */
const QUICK = 0.4,
  SLOW = 0.75;

/** Plays the moves with the real rules. `alone`: the other side always passes. */
function film(fen: string, acts: readonly Act[], alone = false): Film {
  let game = new ChessGame(fen);
  const men: Man[] = [],
    beats: Beat[] = [],
    checks: Film['checks'] = [];
  const history: [man: Man, stop: Stop, square: string][][] = [];
  const first = game.position.board;
  first.forEach((code, s) => {
    if (!code || s & 0x88) return;
    const square = nameOf(s);
    men.push({
      type: code & 7,
      white: (code & 8) === WHITE,
      square,
      stops: [{ t: -9, x: file(square), z: row(square), time: 0.1, high: 0 }],
    });
  });
  let gone = 0;
  for (const act of acts) {
    const check = checks.at(-1);
    if (check && check.end > act.put) check.end = act.put + 0.2;
    if (act.undo) {
      for (let i = 0; i < act.undo; i += 1) {
        game.takeBack();
        for (const [m, stop, square] of history.pop()!) {
          m.stops.push({ ...stop, t: act.put, time: 0.5, high: 0.8 });
          m.square = square;
        }
      }
      continue;
    }
    const move = act.move!,
      a = move.slice(0, 2),
      z = move.slice(2, 4);
    const own = game.legal.filter((m) => nameOf(from(m)) === a),
      m = own.find(
        (x) => nameOf(to(x)) === z && (promotion(x) || QUEEN) === QUEEN,
      );
    if (m === undefined) throw new Error(`${move} is not legal in ${fen}`);
    const rival = game.turn !== WHITE,
      time = rival ? SLOW : QUICK;
    const goals = [...new Set(own.map((x) => nameOf(to(x))))],
      taken = isEnPassant(m) ? z[0]! + a[1]! : z;
    const live = (square: string) => men.find((x) => x.square === square);
    const mover = live(a)!,
      victim = live(taken),
      undo: [Man, Stop, string][] = [[mover, mover.stops.at(-1)!, a]];
    if (victim) {
      undo.push([victim, victim.stops.at(-1)!, taken]);
      const side = victim.white ? -1 : 1;
      victim.stops.push({
        t: act.put,
        x: side * (5.3 + (gone % 2) * 0.9),
        z: 1 + Math.floor(gone / 2) * 1.1,
        time: 0.5,
        high: 1.6,
        off: true,
      });
      victim.square = '';
      gone += 1;
    }
    mover.square = z;
    mover.stops.push({
      t: act.put + (victim ? 0.12 : 0),
      x: file(z),
      z: row(z),
      time,
      high: mover.type === KNIGHT ? 1.5 : 0.7,
    });
    history.push(undo);
    const lands = act.put + time + (victim ? 0.12 : 0);
    if (promotion(m)) mover.becomes = { t: lands + 0.35, type: promotion(m) };
    beats.push({
      ...act,
      a,
      z,
      rival,
      dots: goals
        .filter((s) => !live(s) || s === z)
        .filter((s) => s !== z || !victim),
      takes: goals.filter((s) =>
        s === z ? Boolean(victim) : Boolean(live(s)),
      ),
      lands,
    });
    game.play(m);
    if (game.position.inCheck()) {
      const king = men.find(
        (x) => x.type === KING && x.white === (game.turn === WHITE) && x.square,
      )!;
      checks.push({ square: king.square, t: lands, end: 99 });
    }
    if (alone && !game.end) {
      const [place, , castling] = game.position.fen().split(' ');
      game = new ChessGame(`${place} w ${castling} - 0 1`);
      history.length = 0;
    }
  }
  return { men, beats, checks };
}

/** Where a man is now: the board's x and z, and how high he is carried. */
function whereIs(
  m: Man,
  t: number,
): [x: number, high: number, z: number, off: boolean] {
  let i = m.stops.length - 1;
  while (i > 0 && m.stops[i]!.t > t) i -= 1;
  const stop = m.stops[i]!,
    last = m.stops[Math.max(0, i - 1)]!,
    k = between(t, stop.t, stop.t + stop.time);
  return [
    lerp(last.x, stop.x, k),
    Math.sin(k * Math.PI) * stop.high,
    lerp(last.z, stop.z, k),
    Boolean(stop.off),
  ];
}

interface Shown {
  /** The square under the keys' frame. */
  cursor?: string | undefined;
  /** Drawn on the board, under the men. */
  under?: () => void;
  /** Lying down, 0..1, of the king on this square. */
  falls?: readonly [square: string, k: number] | undefined;
}
/** Board, marks and men at a moment. */
function play(c: C, f: Film, t: number, how: Shown = {}) {
  table(c);
  const now = f.beats.find((b) => t >= b.pick && t < b.put && !b.rival),
    past = f.beats.filter((b) => t >= b.put).at(-1);
  if (past && !how.cursor?.startsWith('!'))
    for (const s of [past.a, past.z])
      slab(c, file(s), row(s), 0.5, 0, clear(LAST, 0.42));
  for (const k of f.checks) {
    const show =
      between(t, k.t, k.t + 0.25) * (1 - between(t, k.end, k.end + 0.2));
    if (show <= 0) continue;
    const [x, y] = spot(k.square),
      s = cam.px(file(k.square), 0, row(k.square)),
      big = 0.62 + 0.06 * Math.sin(t * 7);
    c.save();
    c.globalAlpha *= show;
    oval(c, x, y, s * big, s * big * FLAT, clear(CHECK, 0.45));
    oval(c, x, y, s * big * 0.72, s * big * 0.72 * FLAT, clear(CHECK, 0.75));
    c.restore();
  }
  how.under?.();
  if (now) {
    const show = between(t, now.pick, now.pick + 0.18);
    frame(c, now.a, true, show);
    for (const s of now.dots) mark(c, s, false, show, t);
    for (const s of now.takes) mark(c, s, true, show, t);
  }
  if (how.cursor && !how.cursor.startsWith('!') && how.cursor !== now?.a)
    frame(c, how.cursor, false);
  const all = f.men
    .map((m) => ({ m, at: whereIs(m, t) }))
    .sort((p, q) => p.at[2] - q.at[2] || p.at[1] - q.at[1]);
  for (const {
    m,
    at: [x, high, z, off],
  } of all) {
    const [px, py] = cam.at(x, 0, z),
      s = cam.px(x, 0, z),
      falls = how.falls?.[0] === m.square ? how.falls[1] : 0,
      type = m.becomes && t >= m.becomes.t ? m.becomes.type : m.type;
    man(c, type, m.white, px, py - high * s * UP, s * (1 + high * 0.05), {
      glow: now && m.square !== '' && now.a === squareAt(m, t) ? 1 : 0,
      lean: falls * 82 + (off ? 0 : 0),
      high,
    });
  }
}
/** The square he stands on at `t`. */
function squareAt(m: Man, t: number): string {
  const [x, , z] = whereIs(m, t);
  return 'abcdefgh'[Math.round(x + 3.5)]! + String(Math.round(4.5 - z));
}

// ---- the people

/** Omer, who sits across on the level "Easy". */
const OMER: Look = {
  wear: 'shirt',
  top: '#4d7fa8',
  bottom: '#39435e',
  skin: '#c48a5e',
};
const TALL_MAN = 540;
function rival(c: C, t: number, mood: Mood = 'plain', look = 0) {
  room(c, { floor: 210, wall: '#e6d9bf', tiles: '#b9b3a4', window: true });
  // A sofa of the Student Centre behind him.
  box(c, 96, 62, 250, 120, 16, '#b98a55', shade('#b98a55', -0.4), 3);
  line(c, 221, 68, 221, 150, shade('#b98a55', -0.3), 3);
  box(c, 84, 112, 274, 70, 12, '#a87a48', shade('#a87a48', -0.4), 3);
  person(c, {
    x: 560,
    y: 560,
    hip: [462, 280],
    h: TALL_MAN,
    look: OMER,
    turn: 90,
    mood,
    t,
    noShadow: true,
    pose: change(stand, {
      head: 14,
      look,
      armR: [34, 16, 40],
      armL: [34, 16, 40],
      legR: [80, 8, 80],
      legL: [80, 8, 80],
    }),
  });
}
/** His arm over the board: it comes, carries the piece and goes home. */
function reach(c: C, f: Film, t: number) {
  for (const b of f.beats) {
    if (!b.rival) continue;
    const k = Math.min(
      between(t, b.pick, b.put - 0.06),
      1 - between(t, b.lands + 0.08, b.lands + 0.6),
    );
    if (k <= 0) continue;
    const mover = f.men.find((m) =>
      m.stops.some((s) => Math.abs(s.t - b.put) < 0.2 && !s.off),
    )!;
    const [x, high, z] = whereIs(mover, clamp(t, b.put, b.lands)),
      [px, py] = cam.at(x, 0, z),
      s = cam.px(x, 0, z);
    const top = TALL[mover.type]! * UP * s;
    const goal: Point = [px, py - high * s * UP - top + 6];
    const shoulder: Point = [418, 118],
      home: Point = [404, 178];
    const tip: Point = [lerp(home[0], goal[0], k), lerp(home[1], goal[1], k)];
    const size = 92,
      way = Math.atan2(tip[1] - shoulder[1], tip[0] - shoulder[0]);
    // The finger tips are at 0.8 of the hand's length when they pinch.
    const wrist: Point = [
      tip[0] - Math.cos(way) * size * 0.76,
      tip[1] - Math.sin(way) * size * 0.76,
    ];
    const elbow: Point = [
      (shoulder[0] + wrist[0]) / 2 - 16,
      (shoulder[1] + wrist[1]) / 2 + 4,
    ];
    c.save();
    c.globalAlpha *= between(k, 0, 0.12);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const [w, color] of [
      [47, shade(OMER.top!, -0.42)],
      [41, OMER.top!],
      [15, shade(OMER.top!, 0.12)],
    ] as const) {
      c.beginPath();
      const off = w === 15 ? -8 : 0;
      c.moveTo(shoulder[0] + off, shoulder[1]);
      c.quadraticCurveTo(
        elbow[0] + off,
        elbow[1],
        wrist[0] + off * 0.8,
        wrist[1],
      );
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    }
    hand(c, {
      x: wrist[0],
      y: wrist[1],
      size,
      turn: (way * 180) / Math.PI,
      shape: fingers.pinch,
      sleeve: OMER.top!,
      skin: OMER.skin!,
      arm: 0.12,
    });
    c.restore();
  }
}

/** The arrow of the mouse; `down` 0..1 is a click. */
function pointer(c: C, x: number, y: number, down = 0) {
  if (down > 0) {
    circle(c, x, y, 10 + 18 * down, undefined, clear('#ffffff', down), 4);
  }
  at(c, x, y, { size: 1.5 - 0.18 * down }, () =>
    shape(
      c,
      [
        [0, 0],
        [0, 25],
        [6, 19.5],
        [10.4, 29],
        [15, 27],
        [10.8, 17.8],
        [18.6, 17],
      ],
      ink.white,
      ink.dark,
      2.4,
    ),
  );
}
/** Where the arrow goes: to every square that is clicked. */
type Click = readonly [t: number, square: string];
const HELD = 0.16;
function clicks(
  c: C,
  t: number,
  list: readonly Click[],
  home: Point = [838, 430],
) {
  let from_: Point = home,
    since = 0;
  for (const [when, square] of list) {
    const [x, y] = spot(square, 0.28);
    if (t < when + HELD) {
      const k = between(t, Math.max(since, when - 0.62), when - 0.08);
      pointer(
        c,
        lerp(from_[0], x, k),
        lerp(from_[1], y, k),
        pressed(t, [[when, when + HELD]]),
      );
      return;
    }
    from_ = [x, y];
    since = when + HELD;
  }
  const k = between(t, since + 0.15, since + 0.8);
  pointer(c, lerp(from_[0], home[0], k), lerp(from_[1], home[1], k));
}
const downs = (list: readonly Click[]) =>
  list.map(([t]) => [t, t + HELD] as const);

// ---- 1 the aim

/** One rook holds the row before the king, the other one strikes. */
const MATE = film('3k4/R7/7p/4p1p1/5p2/7P/P5P1/1R4K1 w - - 0 1', [
  { pick: 1.5, put: 2.3, move: 'b1b8' },
]);
function aim(c: C, t: number) {
  cam = TABLE;
  const mate = 2.7;
  rival(c, t, t > mate + 0.2 ? 'sad' : 'plain', 0);
  play(c, MATE, t, {
    falls: ['d8', between(t, 5.1, 5.85, ease.bounce)],
    under: () => {
      if (t > mate)
        for (const [a, z] of [
          ['b8', 'h8'],
          ['a7', 'h7'],
        ] as const)
          path(c, [spot(a), spot(z)], {
            color: CHECK,
            dash: 0,
            width: 6,
            show: between(t, mate, mate + 0.45),
          });
    },
  });
  if (t < 2.3) {
    const [x, y] = spot('d8', 1.7);
    at(c, x, y, { size: pop(t, 0.35) * (1 - between(t, 2, 2.2)) }, () =>
      label(c, 'the king', 78, 6, { size: 24, back: ink.red }),
    );
  }
  // Nowhere to go: every square round him is hit.
  if (t < 5.1)
    ['c8', 'c7', 'd7', 'e7', 'e8'].forEach((s, i) =>
      stamp(c, 'cross', ...spot(s), pop(t, 3.2 + i * 0.22), 15),
    );
  shoutOut(c, 'Checkmate!', 470, 356, pop(t, 5.5), ink.yellow, 74);
  confetti(c, t, 5.5);
}

// ---- 2 how to move

const CLICKS_2: readonly Click[] = [
  [0.95, 'e2'],
  [2, 'e4'],
];
const OPEN = film(START, [
  { pick: 0.95, put: 2.05, move: 'e2e4' },
  { pick: 2.6, put: 3.1, move: 'e7e5' },
  { pick: 6.55, put: 7.5, move: 'g1f3' },
]);
/** The frame of the keys starts where the mouse was. */
const WALK: readonly Click[] = [
  [4.6, 'e4'],
  [4.9, 'e3'],
  [5.2, 'e2'],
  [5.5, 'e1'],
  [5.8, 'f1'],
  [6.1, 'g1'],
  [6.85, 'g2'],
  [7.05, 'g3'],
  [7.25, 'f3'],
];
const ENTER = [
  [6.5, 6.68],
  [7.44, 7.62],
] as const;
const STEPS = WALK.map(([t]) => [t - 0.04, t + 0.1] as const);
function move(c: C, t: number) {
  cam = TABLE;
  rival(c, t, 'plain', 0);
  play(c, OPEN, t, {
    cursor: t < 7.6 ? WALK.filter(([s]) => t >= s).at(-1)?.[1] : undefined,
  });
  reach(c, OPEN, t);
  if (t < 4.5) clicks(c, t, CLICKS_2);
  label(c, 'Click', 838, 330, {
    size: 26,
    back: '#2b3569',
    show: pop(t, 0.3) * (1 - between(t, 2.4, 2.6)),
  });
  // The same with the keys.
  const show = pop(t, 4.25);
  if (show > 0) {
    const arrows = pressed(t, STEPS);
    at(c, 852, 356, { size: show * 0.92 }, () => {
      const now = WALK.filter(([s]) => t >= s - 0.04 && t < s + 0.12).at(
        -1,
      )?.[0];
      const is = (list: readonly number[]) =>
        now && list.includes(now) ? arrows : 0;
      keycap(c, '↑', 0, -30, { down: is([6.85, 7.05]) });
      keycap(c, '←', -58, 28, { down: is([7.25]) });
      keycap(c, '↓', 0, 28, { down: is([4.6, 4.9, 5.2, 5.5]) });
      keycap(c, '→', 58, 28, { down: is([5.8, 6.1]) });
      keycap(c, 'Enter', 0, 92, { down: pressed(t, ENTER) });
    });
  }
}

// ---- 3 pawns

const PAWNS = film(
  '4k3/5p2/8/3p1p2/8/8/2P1P1P1/4K3 w - - 0 1',
  [
    { pick: 0.7, put: 1.6, move: 'e2e4' },
    { pick: 3, put: 4, move: 'e4d5' },
  ],
  true,
);
const CROWN = film('8/3P1k2/8/8/8/2P5/6P1/4K3 w - - 0 1', [
  { pick: 5.7, put: 6.4, move: 'd7d8' },
]);
const CLICKS_3: readonly Click[] = [
  [0.7, 'e2'],
  [1.55, 'e4'],
  [3, 'e4'],
  [3.95, 'd5'],
  [5.7, 'd7'],
  [6.35, 'd8'],
];
/** Words beside the board, one after the other. */
function says(
  c: C,
  t: number,
  words: string,
  a: number,
  b: number,
  color: string,
) {
  label(c, words, 480, 512, {
    size: 25,
    back: color,
    show: pop(t, a) * (1 - between(t, b - 0.2, b)),
  });
}
/** A soft change from one position to the next. */
function cut(c: C, t: number, when: number) {
  const k = during(t, when - 0.22, when + 0.22, 0.2);
  if (k <= 0) return;
  c.save();
  c.globalAlpha *= k;
  table(c);
  c.restore();
}
function pawns(c: C, t: number) {
  cam = CLOSE;
  const second = t >= 5;
  play(c, second ? CROWN : PAWNS, t);
  cut(c, t, 5);
  clicks(c, t, CLICKS_3);
  says(c, t, 'Straight on, the first time even two', 0.8, 2.8, '#1b7f78');
  says(c, t, 'Takes only slantwise', 3, 4.9, '#b93a22');
  says(c, t, 'At the far end: a queen!', 5.3, 8.6, '#7a5bb5');
  if (t > 7.1) {
    const [x, y] = spot('d8', 0.8);
    sparkle(c, x, y, 54, t);
  }
}

// ---- 4 rook, bishop, queen

const ROOKS = film('4k3/8/3p4/8/3R4/8/3P4/4K3 w - - 0 1', [
    { pick: 0.7, put: 1.9, move: 'd4h4' },
  ]),
  BISHOPS = film('4k3/8/1p6/8/3B4/8/5P2/4K3 w - - 0 1', [
    { pick: 3.4, put: 4.6, move: 'd4g7' },
  ]),
  QUEENS = film('4k3/3p4/8/8/3Q4/8/1P6/4K3 w - - 0 1', [
    { pick: 6.1, put: 7.3, move: 'd4a7' },
  ]);
const CLICKS_4: readonly Click[] = [
  [0.7, 'd4'],
  [1.85, 'h4'],
  [3.4, 'd4'],
  [4.55, 'g7'],
  [6.1, 'd4'],
  [7.25, 'a7'],
];
const STRAIGHT = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ],
  SLANT = [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
/** Arrows out of d4 as far as the dots and rings of the film go. */
function rays(c: C, f: Film, t: number, ways: readonly (readonly number[])[]) {
  const b = f.beats[0]!,
    goals = [...b.dots, ...b.takes],
    show = between(t, b.pick + 0.05, b.pick + 0.5);
  if (show <= 0 || t > b.put) return;
  for (const [dx, dz] of ways) {
    let n = 0;
    while (
      goals.includes(
        'abcdefgh'.charAt(3 + dx! * (n + 1)) + String(4 + dz! * (n + 1)),
      )
    )
      n += 1;
    if (!n) continue;
    const end = n + 0.12;
    path(
      c,
      [
        cam.at(-0.5 + dx! * 0.45, 0, 0.5 - dz! * 0.45),
        cam.at(-0.5 + dx! * end, 0, 0.5 - dz! * end),
      ],
      { color: clear(DOT, 0.85), dash: 0, width: 6, show, head: true },
    );
  }
}
function long(c: C, t: number) {
  cam = CLOSE;
  const [f, ways] =
    t < 2.85
      ? ([ROOKS, STRAIGHT] as const)
      : t < 5.55
        ? ([BISHOPS, SLANT] as const)
        : ([QUEENS, [...STRAIGHT, ...SLANT]] as const);
  play(c, f, t, { under: () => rays(c, f, t, ways) });
  cut(c, t, 2.85);
  cut(c, t, 5.55);
  clicks(c, t, CLICKS_4);
  says(c, t, 'Rook: straight', 0.5, 2.8, '#1b7f78');
  says(c, t, 'Bishop: slantwise', 3.1, 5.5, '#1b7f78');
  says(c, t, 'Queen: both, she is the strongest', 5.8, 8.6, '#7a5bb5');
}

// ---- 5 knight and king

const KNIGHTS = film('4k3/8/8/2p5/3P4/2PNP3/2BP4/4K3 w - - 0 1', [
    { pick: 0.8, put: 2.5, move: 'd3c5' },
  ]),
  KINGS = film('4k3/7p/8/3p4/3K4/8/6P1/8 w - - 0 1', [
    { pick: 5, put: 6.2, move: 'd4d5' },
  ]);
const CLICKS_5: readonly Click[] = [
  [0.8, 'd3'],
  [2.45, 'c5'],
  [5, 'd4'],
  [6.15, 'd5'],
];
function short(c: C, t: number) {
  cam = CLOSE;
  const second = t >= 4.2;
  play(c, second ? KINGS : KNIGHTS, t);
  // Two on, one to the side: drawn over the pawn that he jumps.
  if (!second && t > 1.1) {
    const show = between(t, 1.1, 2) * (t < 3.6 ? 1 : 0);
    const L: Point[] = [spot('d3', 0.2), spot('d5', 0.2), spot('c5', 0.2)];
    for (const [w, color] of [
      [10, clear(ink.dark, 0.35)],
      [6, ink.yellow],
    ] as const) {
      c.beginPath();
      c.moveTo(...L[0]!);
      const up = clamp(show * 1.5),
        side = clamp(show * 3 - 2);
      c.lineTo(lerp(L[0]![0], L[1]![0], up), lerp(L[0]![1], L[1]![1], up));
      if (side > 0)
        c.lineTo(
          lerp(L[1]![0], L[2]![0], side),
          lerp(L[1]![1], L[2]![1], side),
        );
      c.lineWidth = w;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.strokeStyle = color;
      if (show > 0) c.stroke();
    }
    if (t < 2.5) {
      const [x, y] = spot('d5', 0.2),
        [u, v] = spot('d4', 0.2);
      label(c, '2', u + 46, (v + y) / 2 + 6, { size: 22, show: pop(t, 1.45) });
      label(c, '1', (x + spot('c5')[0]) / 2, y - 26, {
        size: 22,
        show: pop(t, 1.9),
      });
    }
  }
  cut(c, t, 4.2);
  clicks(c, t, CLICKS_5);
  says(c, t, 'Knight: 2 and 1, he jumps over others', 0.5, 4.1, '#1b7f78');
  says(c, t, 'King: one step, any way', 4.5, 8, '#1b7f78');
}

// ---- 6 take, and check

const FIGHT = film('3r2k1/5ppp/8/4p3/2B5/5N2/5PPP/6K1 w - - 0 1', [
  { pick: 0.7, put: 1.5, move: 'f3e5' },
  { pick: 2.1, put: 2.7, move: 'd8d1' },
  { pick: 5.75, put: 6.7, move: 'c4f1' },
]);
const CLICKS_6: readonly Click[] = [
  [0.7, 'f3'],
  [1.45, 'e5'],
  [4.5, 'h2'],
  [5.75, 'c4'],
  [6.65, 'f1'],
];
function check(c: C, t: number) {
  cam = TABLE;
  const saved = 7.1;
  rival(c, t, t > saved ? 'oh' : t > 3.4 ? 'happy' : 'plain', 0);
  play(c, FIGHT, t, {
    under: () => {
      if (t > 3.45 && t < saved)
        path(c, [spot('d1'), spot('e1'), spot('f1')], {
          color: CHECK,
          t,
          width: 6,
          show: between(t, 3.45, 3.8),
          head: true,
        });
    },
  });
  reach(c, FIGHT, t);
  clicks(c, t, CLICKS_6);
  shoutOut(
    c,
    'Check!',
    476,
    300,
    pop(t, 3.55) * (1 - between(t, 4.2, 4.4)),
    '#ff8a6a',
    66,
  );
  // A click on somebody who cannot help.
  const no = pop(t, 4.6) * (1 - between(t, 5.45, 5.6));
  if (no > 0) {
    const [x, y] = spot('h2', 0.5);
    stamp(c, 'cross', x, y, no, 21);
    label(c, 'no legal move now', x - 60, y - 66, {
      size: 22,
      back: '#b93a22',
      show: no,
    });
  }
  says(c, t, 'Red ring: you can take it', 0.8, 2.2, '#b93a22');
  const [x, y] = spot('f1', 0.5);
  stamp(c, 'tick', x + 4, y - 58, pop(t, 7.3), 26);
}

// ---- 7 look first, and two keys that help

const LOOK = film(
  'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1',
  [
    { pick: 0.55, put: 1.2, move: 'd1g4' },
    { pick: 1.9, put: 2.5, move: 'f6g4' },
    { pick: 4.3, put: 4.4, undo: 2 },
    { pick: 7.1, put: 7.75, move: 'b1c3' },
  ],
);
const CLICKS_7: readonly Click[] = [
  [0.55, 'd1'],
  [1.15, 'g4'],
  [7.1, 'b1'],
  [7.7, 'c3'],
];
const BACK = [[4.3, 4.55]] as const,
  HINT = [[5.5, 5.75]] as const;
function help(c: C, t: number) {
  cam = TABLE;
  const undone = t > 4.4 && t < 7.1;
  rival(c, t, t > 2.6 && t < 4.6 ? 'happy' : 'plain', 0);
  play(c, LOOK, t, {
    // After taking back nothing is marked until the hint.
    ...(undone ? { cursor: '!' } : {}),
    under: () => {
      if (t > 1.6 && t < 2.5)
        path(c, [spot('f6'), spot('f4'), spot('g4')], {
          color: TAKE,
          dash: 0,
          show: between(t, 1.6, 1.9),
          head: true,
        });
      if (t > 5.85 && t < 7.1) {
        const show = between(t, 5.85, 6.05);
        frame(c, 'b1', true, show);
        mark(c, 'c3', false, show, t);
      }
    },
  });
  reach(c, LOOK, t);
  clicks(c, t, CLICKS_7);
  {
    const [x, y] = spot('g4', 0.6);
    stamp(
      c,
      'cross',
      x + 6,
      y - 66,
      pop(t, 3.1) * (1 - between(t, 4.2, 4.35)),
      28,
    );
  }
  says(c, t, 'Oh no, the queen is gone', 3.1, 4.4, '#b93a22');
  at(c, 866, 250, { size: 1.1 }, () => {
    keycap(c, 'U', 0, 0, { size: pop(t, 3.6), down: pressed(t, BACK) });
    if (t > 3.6) label(c, 'take back', 0, 46, { size: 19, show: pop(t, 3.7) });
    keycap(c, 'H', 0, 106, { size: pop(t, 5), down: pressed(t, HINT) });
    if (t > 5) label(c, 'a hint', 0, 152, { size: 19, show: pop(t, 5.1) });
  });
  says(c, t, 'Try b1 to c3.', 5.9, 7.3, '#1b7f78');
  {
    const [x, y] = spot('c3', 0.6);
    stamp(c, 'tick', x + 4, y - 60, pop(t, 8.2), 26);
  }
}

const tutorial: Tutorial = {
  id: 'chess',
  theme: { back: '#3a2416', main: '#a8743c', accent: '#ffd575' },
  steps: [
    {
      title: 'Trap the king',
      text: 'Attack the other king so that he cannot get away and nobody can save him. That is checkmate, and you win.',
      seconds: 8,
      draw: aim,
    },
    {
      title: 'Move a piece',
      text: 'Click your piece: dots show where it may go. Click a dot, or drag it there. Then the other side moves. Arrows and Enter do the same.',
      seconds: 9,
      keys: [
        { key: 'Left click', down: downs(CLICKS_2) },
        { key: 'Arrows', down: STEPS },
        { key: 'Enter', down: ENTER },
      ],
      draw: move,
    },
    {
      title: 'Pawns go forward',
      text: 'A pawn walks one step ahead, but it takes slantwise. If it gets to the last row, it becomes a queen.',
      seconds: 9,
      keys: [{ key: 'Left click', down: downs(CLICKS_3) }],
      draw: pawns,
    },
    {
      title: 'Rook, bishop, queen',
      text: 'They go as far as the way is free, but never through others. The dots always show you where.',
      seconds: 9,
      keys: [{ key: 'Left click', down: downs(CLICKS_4) }],
      draw: long,
    },
    {
      title: 'Knight and king',
      text: 'The knight goes two on and one aside, and is the only one that jumps. The king makes one step: keep him safe.',
      seconds: 8.4,
      keys: [{ key: 'Left click', down: downs(CLICKS_5) }],
      draw: short,
    },
    {
      title: 'Take, and save your king',
      text: 'Your king glows red? That is check. Save him now: step away, stand between, or take the attacker. No other move counts.',
      seconds: 8.6,
      keys: [{ key: 'Left click', down: downs(CLICKS_6) }],
      draw: check,
    },
    {
      title: 'Look before you move',
      text: 'Can they take your piece there? Look first. U takes a move back, H shows a good one.',
      seconds: 9,
      keys: [
        { key: 'Left click', down: downs(CLICKS_7) },
        { key: 'U', down: BACK },
        { key: 'H', down: HINT },
      ],
      draw: help,
    },
  ],
};
export default tutorial;
