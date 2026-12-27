import { paintLine } from '../../minigames/classroom/code-view';
import type { Paint } from '../../minigames/classroom/code-view';
import {
  at,
  between,
  box,
  chance,
  change,
  circle,
  clamp,
  clear,
  confetti,
  countDots,
  during,
  ease,
  fingers,
  glow,
  hand,
  ink,
  label,
  lerp,
  line,
  looks,
  person,
  pop,
  ring,
  room,
  shadow,
  shake,
  shape,
  sit,
  sparkle,
  speech,
  stamp,
  stand,
  text,
  walkThrough,
} from '../kit';
import type { C, Look, Point } from '../kit';
import type { Tutorial } from '../types';
import { SIR, slip } from './class/room';

// CS lab debugging: compare what came out with what was wanted, click the wrong
// line, choose a new one, run it. The screen is the editor of
// src/minigames/classroom/lab-screens.ts, with its places and colours; a click
// on a good line costs 10 s, a wrong repair burns the computer.

const MONO = "Consolas, 'Cascadia Mono', 'DejaVu Sans Mono', monospace";
const CODE_INK: Record<Paint, string> = {
  word: '#d7dcec',
  key: '#c792ea',
  number: '#f7a86c',
  string: '#b9e08c',
  note: '#7f8bb0',
  sign: '#89ddff',
};
const W = 1040,
  H = 596,
  TOP = 142,
  LEAD = 41,
  PANEL = 418,
  OFFER = PANEL + 40,
  OFFERS = 36;

const TASK = 'Add up the bill',
  CODE = [
    'prices = [120, 80, 50]',
    'total = 0',
    'for p in prices:',
    '    total = p',
    'print(total)',
  ],
  WRONG = 4,
  FIXES = ['total = total * p', 'total = total + p', 'p = total'] as const;

function mono(c: C, words: string, x: number, y: number, size: number) {
  c.font = `${size}px ${MONO}`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText(words, x, y);
}
/** A line of the program in its colours; returns where it ends. */
function coded(
  c: C,
  words: string,
  x: number,
  y: number,
  size: number,
  plain?: string,
) {
  let q = x;
  for (const p of paintLine(words)) {
    c.fillStyle = plain ?? CODE_INK[p.paint];
    mono(c, p.text, q, y, size);
    q += p.text.length * size * 0.55;
  }
  return q;
}

interface View {
  /** The line that is being written new, and how much of it stands there. */
  open?: boolean;
  code?: string;
  typed?: number;
  /** Clicked and good: line numbers. */
  fine?: number;
  offers?: boolean;
  picked?: number;
  canRun?: boolean;
  got?: string;
  good?: boolean;
  status: string;
}
/** The editor of the game, 1040 x 596, from 0, 0. */
function editor(c: C, v: View) {
  c.fillStyle = '#171b2e';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#10131f';
  c.fillRect(0, 0, W, 52);
  c.fillRect(0, 0, 56, H);
  c.fillStyle = '#171b2e';
  c.fillRect(56, 0, 226, 52);
  c.fillStyle = '#7ea0ff';
  c.fillRect(56, 0, 226, 4);
  c.fillStyle = '#e8ecfa';
  mono(c, 'task2.py', 78, 29, 26);
  for (let i = 0; i < 4; i += 1) {
    c.fillStyle = i ? '#4b557c' : '#cfd8ff';
    for (let k = 0; k < 3; k += 1)
      c.fillRect(17, 76 + i * 56 + k * 8, k === 2 && i % 2 ? 14 : 22, 3);
  }
  box(c, 872, 6, 158, 40, 6, v.canRun ? '#1f9d63' : '#2a3050');
  const run = v.canRun ? '#ffffff' : '#6b769f';
  shape(
    c,
    [
      [892, 16],
      [912, 26],
      [892, 36],
    ],
    run,
  );
  text(c, 'Run', 926, 28, { size: 25, color: run, align: 'left' });
  text(c, 'R', 996, 28, {
    size: 25,
    color: clear(run, 0.7),
    align: 'left',
  });
  text(c, TASK, 78, 88, { size: 33, color: '#ffd479', align: 'left' });
  CODE.forEach((full, i) => {
    const n = i + 1,
      y = TOP + i * LEAD,
      mine = n === WRONG && v.open,
      fine = v.fine === n;
    let words = n === WRONG ? (v.code ?? full) : full;
    if (mine && v.typed !== undefined) words = words.slice(0, v.typed);
    if (mine) {
      c.fillStyle = '#3a2f1c';
      c.fillRect(56, y - LEAD / 2, W - 56, LEAD);
      c.fillStyle = '#ffd479';
      c.fillRect(56, y - LEAD / 2, 5, LEAD);
    }
    c.fillStyle = fine ? '#5fe0a0' : mine ? '#ffd479' : '#7480ad';
    mono(c, String(n), 92, y, 32);
    const end = coded(c, words, 140, y, 32);
    if (mine && v.typed !== undefined) {
      c.fillStyle = '#ffd479';
      c.fillRect(end + 2, y - 16, 4, 32);
    }
    if (fine) text(c, 'fine', W - 60, y, { size: 26, color: '#5fe0a0' });
  });
  c.fillStyle = '#0c0f19';
  c.fillRect(56, PANEL, W - 56, H - PANEL);
  c.fillStyle = '#2a3154';
  c.fillRect(56, PANEL, W - 56, 2);
  if (v.offers) {
    text(c, `Write line ${WRONG} new:`, 78, PANEL + 22, {
      size: 25,
      color: '#ffd479',
      align: 'left',
    });
    FIXES.forEach((o, i) => {
      const y = OFFER + i * OFFERS,
        mine = v.picked === i;
      if (mine) {
        c.fillStyle = '#2b4fb8';
        c.fillRect(56, y, W - 56, OFFERS);
      }
      text(c, String(i + 1), 78, y + 19, {
        size: 27,
        color: mine ? '#ffffff' : '#8f9ac4',
        align: 'left',
      });
      coded(c, o, 122, y + 19, 29, mine ? '#ffffff' : undefined);
    });
  } else {
    c.fillStyle = '#2a3154';
    c.fillRect(738, PANEL + 12, 2, H - PANEL - 52);
    for (const [words, x] of [
      ['It printed', 78],
      ['It should print', 760],
    ] as const)
      text(c, words, x, PANEL + 26, {
        size: 25,
        color: '#8f9ac4',
        align: 'left',
      });
    c.fillStyle = '#a9ebc9';
    mono(c, '250', 760, PANEL + 74, 42);
    if (v.got) {
      c.fillStyle = v.good ? '#a9ebc9' : '#ffc2b8';
      mono(c, v.got, 78, PANEL + 74, 42);
    }
  }
  c.fillStyle = v.good ? '#1f9d63' : '#2b4fb8';
  c.fillRect(0, H - 28, W, 28);
  text(c, v.status, 20, H - 13, {
    size: 23,
    color: ink.white,
    align: 'left',
    weight: 600,
  });
}

/** Where the big screen stands in the close pictures. */
const NEAR = { x: 160, y: 50, k: 0.72 } as const;
const near = (x: number, y: number): Point => [
  NEAR.x + x * NEAR.k,
  NEAR.y + y * NEAR.k,
];
const lineAt = (n: number, x = 400): Point => near(x, TOP + (n - 1) * LEAD);

/** The monitor with something on it; x, y, k place its picture. */
function monitor(
  c: C,
  x: number,
  y: number,
  k: number,
  draw: () => void,
  foot = true,
) {
  if (foot) {
    shape(
      c,
      [
        [x + W * k * 0.44, y + H * k],
        [x + W * k * 0.56, y + H * k],
        [x + W * k * 0.58, y + H * k + 100 * k],
        [x + W * k * 0.42, y + H * k + 100 * k],
      ],
      '#1c2030',
      ink.dark,
      2.4,
    );
    box(
      c,
      x + W * k * 0.34,
      y + H * k + 92 * k,
      W * k * 0.32,
      26 * k,
      6,
      '#262b3e',
      ink.dark,
      2.4,
    );
  }
  const e = 20 * k;
  box(c, x - e, y - e, W * k + 2 * e, H * k + 2 * e, 9, '#23283a', ink.dark, 3);
  c.save();
  c.beginPath();
  c.rect(x, y, W * k, H * k);
  c.clip();
  c.translate(x, y);
  c.scale(k, k);
  draw();
  c.restore();
}
/** The desk of the lab behind the big screen, with the light of the screen. */
function desk(c: C, light = '#9db4ff') {
  room(c, { floor: 400, wall: '#dfe3e6', tiles: '#a9b0b8' });
  c.fillStyle = '#6f86a0';
  c.fillRect(0, 236, 960, 160);
  shape(
    c,
    [
      [0, 446],
      [960, 446],
      [960, 540],
      [0, 540],
    ],
    '#eef0ee',
    '#aab0ba',
    2,
  );
  glow(c, 560, 508, 330, light, 0.5);
  // A bottle of water, as on the desk in the game.
  shadow(c, 74, 512, 34, 8);
  box(c, 50, 400, 48, 112, 12, 'rgba(190,226,242,.95)', '#7fa9c0', 2.4);
  box(c, 50, 440, 48, 30, 0, '#3f8fd6');
  box(c, 61, 382, 26, 22, 5, '#2f77bd', ink.dark, 2);
}
/** The mouse pointer. */
function cursor(c: C, [x, y]: Point, down = 0) {
  if (down > 0)
    circle(c, x, y, 25 * down, clear(ink.yellow, 0.45), ink.yellow, 3);
  at(c, x, y, { size: 1.35 - 0.2 * down }, () =>
    shape(
      c,
      [
        [0, 0],
        [0, 25],
        [6, 19.5],
        [10.5, 29],
        [15, 27],
        [10.8, 17.8],
        [18.5, 17],
      ],
      '#ffffff',
      '#10131f',
      2.4,
    ),
  );
}
/** The hand on the mouse, lower right; it moves with the pointer. */
function mouseHand(c: C, [x, y]: Point, down = 0) {
  const mx = 834 + (x - 560) * 0.07,
    my = 500 + (y - 270) * 0.06;
  shadow(c, mx, my + 14, 44, 14);
  box(c, mx - 25, my - 40, 50, 76, 24, '#2c3245', ink.dark, 2.6);
  line(c, mx, my - 38, mx, my - 12, '#5b6586', 2);
  hand(c, {
    x: mx + 14,
    y: my + 60,
    size: 118,
    turn: 262,
    shape: down > 0.4 ? [0.5, 0.36, 0.3, 0.5, 0.6] : [0.5, 0.2, 0.26, 0.5, 0.6],
    arm: 1,
  });
}
const clock = (left: number) => ({
  left,
  of: 300,
  words: '\u2003seconds',
});

// ---- 1

const PROGRAMS = [
  ['Print 1 to 5', 'runs', 1.2],
  ['Add up the bill', 'smoke', 2],
  ['50 marks are a pass', 'runs', 2.8],
  ['Greet Ayesha', 'runs', 3.6],
  ['Count down from 3', 'open', 99],
] as const;
/** Somebody at a computer, from behind. */
function worker(c: C, x: number, look: Look, t: number, how: 'code' | 'off') {
  box(c, x - 9, 356, 18, 40, 2, '#1c2030', ink.dark, 2);
  box(c, x - 88, 254, 176, 108, 6, '#23283a', ink.dark, 2.6);
  box(c, x - 81, 261, 162, 94, 2, how === 'off' ? '#0a0c14' : '#171b2e');
  if (how === 'code')
    for (let i = 0; i < 6; i += 1) {
      const wide = 40 + 70 * chance(i + x);
      line(
        c,
        x - 70 + (i % 3 ? 12 : 0),
        274 + i * 13,
        x - 70 + wide,
        274 + i * 13,
        ['#c792ea', '#d7dcec', '#89ddff', '#b9e08c'][i % 4]!,
        3.4,
      );
    }
  return () => {
    person(c, {
      x,
      y: 500,
      h: 270,
      hip: [x, 446],
      look,
      turn: 270,
      t: t + x,
      noShadow: true,
      pose: change(sit, { armR: [62, 14, 40], armL: [58, 14, 44] }),
    });
    for (const s of [-1, 1])
      line(c, x + s * 26, 440, x + s * 34, 540, '#4b515e', 8);
    box(c, x - 46, 414, 92, 58, 10, '#c0392f', ink.dark, 2.6);
    box(c, x - 38, 420, 76, 9, 4, '#e2685c');
  };
}
function aim(c: C, t: number) {
  room(c, { floor: 420, wall: '#dfe3e6', tiles: '#a9b0b8' });
  c.fillStyle = '#6f86a0';
  c.fillRect(0, 250, 960, 157);
  // The list on the projector.
  box(c, 232, 14, 470, 222, 4, '#2b2f3d');
  c.fillStyle = '#f5f2e6';
  c.fillRect(238, 20, 458, 210);
  c.fillStyle = '#1d3f94';
  c.fillRect(238, 20, 458, 36);
  text(c, 'First lab of the week', 254, 39, {
    size: 22,
    color: ink.white,
    align: 'left',
  });
  let runs = 0;
  PROGRAMS.forEach(([name, end, when], i) => {
    const y = 75 + i * 32,
      known = t > when,
      k = pop(t, when);
    if (known && end === 'runs') runs += 1;
    text(c, `${i + 1}  ${name}`, 254, y, {
      size: 21,
      color: known && end === 'smoke' ? '#8b8896' : '#1b2148',
      align: 'left',
      weight: 600,
    });
    const word = known ? end : 'open',
      color =
        word === 'runs' ? '#1f8a5b' : word === 'smoke' ? '#c5372c' : '#a5a3ad';
    at(c, 652, y, { size: known ? k : 1 }, () =>
      text(c, word, 0, 0, { size: 22, color }),
    );
    line(c, 254, y + 16, 680, y + 16, '#d8d3c2', 1.6);
  });
  person(c, {
    x: 816,
    y: 420,
    h: 262,
    look: SIR,
    turn: 112,
    t,
    mood: runs > 2 ? 'happy' : 'plain',
    pose: change(stand, {
      armR: [96, 40, 8],
      armL: [10, 12, 60],
    }),
  });
  // The bench with the computers, and those who work at them.
  const front = (
    [
      [120, looks.girlTwo],
      [466, looks.you],
      [806, looks.boyThree],
    ] as const
  ).map(([x, look]) => worker(c, x, look, t, 'code'));
  box(c, -10, 390, 980, 20, 3, '#f2f3f0', '#9aa1ad', 2.4);
  c.fillStyle = '#c9ced4';
  c.fillRect(0, 410, 960, 64);
  for (const x of [292, 636]) line(c, x, 410, x, 474, '#9aa1ad', 3);
  for (const draw of front) draw();
  countDots(c, 466, 506, 3, runs, '#5fce86');
  stamp(c, 'tick', 570, 502, pop(t, 4.3), 30);
  label(c, 'Three run: passed', 466, 461, {
    show: pop(t, 4.4),
    back: '#2f9e5b',
    size: 23,
  });
}

// ---- 2

const MISS = 3.1,
  HIT = 5.4;
function find(c: C, t: number) {
  desk(c);
  const found = t > HIT + 0.1;
  monitor(c, NEAR.x, NEAR.y, NEAR.k, () => {
    editor(c, {
      got: '50',
      status: found ? 'Choose the new line' : 'Click the line that is wrong',
      ...(t > MISS + 0.1 ? { fine: 3 } : {}),
      ...(found ? { open: true, offers: true } : {}),
    });
    if (!found) {
      // The two numbers that do not fit.
      const show = during(t, 0.4, 2.3);
      for (const x of [104, 796])
        ring(c, x, PANEL + 74, 62, t, { flat: 0.62, show, color: '#ff8270' });
      const over = t < 2 ? 0 : t < 4 ? 3 : 4;
      if (over && over !== (t > MISS ? 3 : 0)) {
        c.fillStyle = 'rgba(143,176,255,.2)';
        c.fillRect(56, TOP + (over - 1.5) * LEAD, W - 56, LEAD);
      }
    }
  });
  const p = walkThrough(t, [
    [1.9, ...near(620, 520)],
    [2.7, ...lineAt(3, 560)],
    [4.4, ...lineAt(3, 560)],
    [5, ...lineAt(4, 480)],
  ]);
  const down =
    during(t, MISS, MISS + 0.3, 0.08) + during(t, HIT, HIT + 0.3, 0.08);
  mouseHand(c, p, down);
  cursor(c, p, down);
  slip(
    c,
    clock(t > MISS + 0.1 ? 252 - t : 262 - t),
    [['Run', '0 of 5']],
    during(t, MISS + 0.1, MISS + 0.7),
  );
  label(c, '\u2212 10 seconds', 102, 152, {
    show: during(t, MISS + 0.1, MISS + 1.6),
    back: ink.red,
    size: 23,
  });
  const [cx, cy] = lineAt(3, 780);
  stamp(
    c,
    'cross',
    cx,
    cy,
    pop(t, MISS + 0.1) * (1 - between(t, 4.3, 4.5)),
    27,
  );
  const [gx, gy] = lineAt(4, 780);
  stamp(c, 'tick', gx, gy, pop(t, HIT + 0.15), 29);
}

// ---- 3

const CHOOSE = 1.8;
function choose(c: C, t: number) {
  desk(c);
  const full = `    ${FIXES[1]}`,
    typing = t > CHOOSE + 0.1 && t < 3.4,
    letters = Math.min(
      full.length,
      4 + Math.floor(Math.max(0, t - CHOOSE - 0.2) * 16),
    );
  monitor(c, NEAR.x, NEAR.y, NEAR.k, () => {
    editor(c, {
      open: true,
      offers: true,
      ...(t > CHOOSE + 0.1 ? { code: full, picked: 1 } : {}),
      ...(typing ? { typed: letters } : {}),
      canRun: t > 3.4,
      status:
        t < CHOOSE + 0.1
          ? 'Choose the new line'
          : typing
            ? 'Writing \u2026'
            : 'Press Run to try it',
    });
    if (t < CHOOSE)
      box(
        c,
        62,
        OFFER - 2,
        W - 74,
        OFFERS * 3 + 4,
        8,
        undefined,
        clear('#ffd479', 0.45 + 0.45 * Math.sin(t * 6)),
        4,
      );
  });
  // Both hands write.
  const beat = typing ? Math.sin(t * 34) * 5 : 0;
  box(c, 330, 486, 366, 80, 9, '#2c3245', ink.dark, 2.6);
  for (let i = 0; i < 13; i += 1)
    for (let k = 0; k < 2; k += 1)
      box(c, 341 + i * 27, 493 + k * 24, 22, 19, 4, '#46507a');
  hand(c, {
    x: 372,
    y: 578 + beat,
    size: 112,
    turn: 284,
    shape: fingers.rest,
    left: true,
    arm: 0.6,
  });
  hand(c, {
    x: 652,
    y: 578 - beat,
    size: 112,
    turn: 256,
    shape: fingers.rest,
    arm: 0.6,
  });
  slip(c, clock(238 - t), [['Run', '0 of 5']]);
  const [x, y] = lineAt(4, 780);
  stamp(c, 'tick', x, y, pop(t, 3.6), 28);
  const [rx, ry] = near(951, 26);
  if (t > 3.8) ring(c, rx, ry, 64, t, { flat: 0.45 });
}

// ---- 4

const GO = 1.1;
function runIt(c: C, t: number) {
  const done = t > GO + 1;
  desk(c, done ? '#7fe0ae' : '#9db4ff');
  const full = `    ${FIXES[1]}`;
  monitor(c, NEAR.x, NEAR.y, NEAR.k, () =>
    editor(c, {
      open: true,
      code: full,
      ...(t < GO + 0.15
        ? { offers: true, picked: 1, canRun: true }
        : { ...(done ? { got: '250' } : {}) }),
      good: t > GO + 1.3,
      status:
        t < GO + 0.15
          ? 'Press Run to try it'
          : t < GO + 1.3
            ? 'Running \u2026'
            : 'It runs',
    }),
  );
  const [rx, ry] = near(951, 26);
  if (t < GO + 0.2) ring(c, rx, ry, 64, t, { flat: 0.45 });
  if (done) {
    for (const x of [122, 806]) {
      const [px, py] = near(x, PANEL + 74);
      ring(c, px, py, 58, t, {
        flat: 0.55,
        color: '#5fe0a0',
        show: during(t, GO + 1, 4.4),
      });
    }
    const [sx, sy] = near(520, PANEL + 72);
    stamp(c, 'tick', sx, sy, pop(t, GO + 1.4), 36);
    sparkle(c, sx, sy, 74, t);
  }
  slip(c, clock(233 - t), [
    ['Run', t > GO + 1.4 ? '1 of 5' : '0 of 5', t > GO + 1.4],
  ]);
  // A neighbour has seen it.
  const show = between(t, GO + 1.5, GO + 2);
  if (show > 0) {
    const x = lerp(-120, 84, show);
    const j = person(c, {
      x,
      y: 610,
      h: 330,
      look: looks.boy,
      turn: 40,
      t,
      mood: 'happy',
      pose: stand,
    });
    speech(c, 'Shabash yaar!', j.head[0], j.head[1] - 20, {
      show: pop(t, GO + 2),
      up: 26,
      aside: 60,
    });
  }
  confetti(c, t, GO + 1.5);
}

// ---- 5

const BAD = 1.6,
  BANG = 3.3;
function burn(c: C, t: number) {
  const out = between(t, 2.3, 3.1),
    bang = t > BANG;
  const [dx, dy] = shake(t, BANG, 12, 0.6);
  c.translate(dx, dy);
  desk(c, bang ? '#ff9a4a' : '#9db4ff');
  const k = lerp(NEAR.k, 0.47, out),
    x = lerp(NEAR.x, 236, out),
    y = lerp(NEAR.y, 146, out);
  // They all look round.
  if (out > 0) {
    const mates = (
      [
        [112, looks.boyTwo, 30],
        [852, looks.boyThree, 150],
      ] as const
    ).map(
      ([px, look, turn]) =>
        [px + (px < 480 ? -1 : 1) * 190 * (1 - out), look, turn] as const,
    );
    for (const [px, look, turn] of mates) {
      person(c, {
        x: px,
        y: 520,
        h: 330,
        look,
        turn,
        t: t + px,
        mood: bang ? 'oh' : 'plain',
        pose: bang
          ? change(stand, {
              lean: -8,
              armR: [118, 20, 60],
              armL: [112, 20, 66],
            })
          : stand,
      });
    }
    shape(
      c,
      [
        [0, 446],
        [960, 446],
        [960, 560],
        [0, 560],
      ],
      '#eef0ee',
      '#aab0ba',
      2,
    );
  }
  monitor(c, x, y, k, () => {
    if (bang) {
      if (t < 5) {
        c.fillStyle = '#0a0b12';
        c.fillRect(0, 0, W, H);
        return;
      }
      c.fillStyle = '#23389c';
      c.fillRect(0, 0, W, H);
      text(c, 'This computer', 64, 150, {
        size: 84,
        color: '#ffffff',
        align: 'left',
      });
      text(c, 'has had enough.', 64, 250, {
        size: 84,
        color: '#ffffff',
        align: 'left',
      });
      text(c, 'The line should have been', 64, 390, {
        size: 50,
        color: '#c9d3ff',
        align: 'left',
      });
      c.fillStyle = '#ffffff';
      mono(c, FIXES[1], 64, 470, 62);
      return;
    }
    const ran = t > BAD + 0.15;
    editor(c, {
      open: true,
      code: `    ${FIXES[0]}`,
      ...(ran ? { got: '0' } : { offers: true, picked: 0, canRun: true }),
      status: ran ? 'Running \u2026' : 'Press Run to try it',
    });
    // The picture tears.
    const wild = between(t, 2.2, BANG, ease.in);
    if (wild > 0)
      for (let i = 0; i < 4 + wild * 14; i += 1) {
        const n = i + Math.floor(t * 9) * 31,
          q = chance(n) * H,
          h = 6 + chance(n + 7) * 44;
        c.fillStyle = ['#ff2a5e', '#28f0c0', '#171b2e', '#e8ecfa'][i % 4]!;
        c.globalAlpha = 0.25 + 0.5 * wild;
        c.fillRect(
          chance(n + 3) * W * 0.8,
          q,
          80 + chance(n + 5) * 460,
          h * 0.6,
        );
        c.globalAlpha = 1;
      }
  });
  if (t < BAD + 0.2) {
    const [rx, ry] = near(951, 26);
    if (t > 0.9) ring(c, rx, ry, 64, t, { flat: 0.45, color: '#ff8270' });
    // Which answer was taken: times instead of plus.
    const [ox, oy] = near(400, OFFER + 18);
    ring(c, ox - 10, oy, 170, t, {
      flat: 0.14,
      color: '#ff8270',
      show: during(t, 0.3, BAD),
    });
  }
  if (bang) {
    const cx = x + (W * k) / 2,
      top = y - 4;
    glow(
      c,
      cx,
      y + 120,
      260,
      '#ff8a1f',
      0.75 * (1 - between(t, BANG, BANG + 1)),
    );
    // Smoke rises from behind.
    for (let i = 0; i < 16; i += 1) {
      const age = t - BANG - i * 0.13;
      if (age <= 0) continue;
      const q = (age * 0.42) % 1,
        px = cx + (chance(i) - 0.5) * 240 + Math.sin(age * 1.4 + i) * 26,
        py = top + 40 - q * 230;
      circle(
        c,
        px,
        py,
        26 + 52 * q,
        `rgba(74,78,94,${0.42 * Math.sin(Math.PI * Math.min(1, q + 0.12))})`,
      );
    }
    // Sparks fly and fall.
    for (const [start, many] of [
      [BANG, 26],
      [BANG + 0.5, 12],
      [BANG + 1.05, 10],
    ] as const) {
      const s = t - start;
      if (s <= 0 || s > 1.1) continue;
      for (let i = 0; i < many; i += 1) {
        const a = -Math.PI * (0.08 + 0.84 * chance(i + start * 9)),
          v = 190 + 380 * chance(i + 40),
          px = cx + Math.cos(a) * v * s,
          py = y + 150 + Math.sin(a) * v * s + 420 * s * s;
        c.globalAlpha = clamp(1.25 - s * 1.15);
        line(
          c,
          px,
          py,
          px - Math.cos(a) * 14,
          py - (Math.sin(a) * v + 840 * s) * 0.035,
          i % 3 ? '#ffb347' : '#fff3c4',
          3.4,
        );
        c.globalAlpha = 1;
      }
    }
  }
  // Hands off.
  if (out > 0) {
    const up = between(t, BANG, BANG + 0.2, ease.out);
    for (const s of [-1, 1])
      hand(c, {
        x: 480 + s * (120 + 60 * up),
        y: 590 - 34 * out - 34 * up,
        size: 122,
        turn: 270 + s * (up ? 14 : -10),
        shape: up > 0.3 ? fingers.open : fingers.rest,
        left: s < 0,
        arm: 0.7,
      });
  }
  speech(c, 'Your PC is smoking!', 846, 216, {
    show: during(t, BANG + 0.5, 6.4),
    up: 30,
    aside: -30,
  });
  slip(c, clock(190 - t), [
    ['Run', '1 of 5'],
    ...(bang ? ([['Smoke', '1', true]] as const) : []),
  ]);
  stamp(c, 'cross', 480, 96, pop(t, BANG + 0.5), 38);
}

const tutorial: Tutorial = {
  id: 'labdebug',
  theme: { back: '#1d2338', main: '#2b4fb8', accent: '#ffd479' },
  steps: [
    {
      title: 'Make three of five run',
      text: 'Five small programs, and each has one wrong line. Repair three of them in five minutes and you pass.',
      seconds: 6.2,
      draw: aim,
    },
    {
      title: 'Click the wrong line',
      text: 'Look below: it printed 50, but it should print 250. Click the line that is to blame. A good line costs 10 seconds.',
      seconds: 7,
      keys: [
        {
          key: 'Left click',
          down: [
            [MISS, MISS + 0.3],
            [HIT, HIT + 0.3],
          ],
        },
      ],
      draw: find,
    },
    {
      title: 'Choose the new line',
      text: 'You get three new lines. Press 1, 2 or 3 and it is written for you. You can still take another one.',
      seconds: 5.4,
      keys: [{ key: '2', down: [[CHOOSE, CHOOSE + 0.3]] }],
      draw: choose,
    },
    {
      title: 'Press R to run it',
      text: 'R starts the program. If it prints what it should, it is repaired, and the next one opens.',
      seconds: 5.6,
      keys: [{ key: 'R', down: [[GO, GO + 0.3]] }],
      draw: runIt,
    },
    {
      title: 'Think before you press R',
      text: 'With a wrong line the computer burns and this program is lost. Read the three lines once more, then run.',
      seconds: 7.4,
      keys: [{ key: 'R', down: [[BAD, BAD + 0.3]] }],
      draw: burn,
    },
  ],
};
export default tutorial;
