import {
  at,
  between,
  board,
  box,
  burst,
  carAbove,
  chance,
  change,
  cheer,
  circle,
  confetti,
  during,
  dust,
  ease,
  fingers,
  hand,
  handsOnHips,
  ink,
  keycap,
  label,
  lerp,
  line,
  looks,
  mouse,
  path,
  personAbove,
  pop,
  ring,
  shade,
  shape,
  sparkle,
  speech,
  stamp,
  stand,
  text,
  through,
  wash,
} from '../kit';
import type { C, Look, Point, Pose } from '../kit';
import type { Tutorial } from '../types';

// Free your motorbike, seen from above. The yard is the first one of the game
// (data/details/parking-levels.json): FCC.B.F...B.AA..B....DD.......EE....
// Its shortest way has three moves: D three squares left, B down, A out.

const S = 72,
  LEFT = 96,
  TOP = 66,
  END = LEFT + 6 * S;
interface Vehicle {
  flat: boolean;
  lane: number;
  long: 2 | 3;
  color: string;
  back?: boolean;
}
/** In the order in which Q and E go through them. */
const ALL = [
  { flat: true, lane: 2, long: 2, color: '#d8281f' },
  { flat: false, lane: 4, long: 3, color: '#3f7a46' },
  { flat: true, lane: 0, long: 2, color: '#31568c', back: true },
  { flat: true, lane: 3, long: 2, color: '#7d858c' },
  { flat: true, lane: 5, long: 2, color: '#3a3f4a', back: true },
  { flat: false, lane: 0, long: 2, color: '#24406e' },
] as const satisfies readonly Vehicle[];
const [MINE, CART, , GREY] = [0, 1, 2, 3] as const;

/** Middle of a vehicle on the picture. */
function middle(k: number, square: number): Point {
  const v = ALL[k]!,
    along = (square + v.long / 2) * S,
    across = (v.lane + 0.5) * S;
  return v.flat ? [LEFT + along, TOP + across] : [LEFT + across, TOP + along];
}

/** A fruit cart from above. */
function cart(c: C, [x, y]: Point, turn: number) {
  const w = S * 3 - 18,
    h = 54;
  at(c, x + 5, y + 8, { turn }, () =>
    box(c, -w / 2, -h / 2, w, h, 8, 'rgba(12,16,44,.28)'),
  );
  at(c, x, y, { turn }, () => {
    for (const a of [-0.33, 0.33])
      for (const s of [-1, 1])
        box(
          c,
          a * w - 20,
          s * (h / 2 + 1) - 5,
          40,
          10,
          5,
          '#2a2f45',
          ink.dark,
          2,
        );
    line(c, w / 2 - 6, -15, w / 2 + 6, -15, '#8a5f38', 6);
    line(c, w / 2 - 6, 15, w / 2 + 6, 15, '#8a5f38', 6);
    box(c, -w / 2, -h / 2, w - 6, h, 7, '#3f7a46', ink.dark, 3);
    box(c, -w / 2 + 6, -h / 2 + 6, w - 18, h - 12, 4, '#b48a55');
    for (let i = 1; i < 8; i += 1)
      line(
        c,
        -w / 2 + 6 + (i * (w - 18)) / 8,
        -h / 2 + 8,
        -w / 2 + 6 + (i * (w - 18)) / 8,
        h / 2 - 8,
        shade('#b48a55', -0.2),
        1.6,
      );
    // Oranges in the middle, bananas and guavas beside them.
    const heap = (
      from: number,
      n: number,
      color: string,
      r: number,
      seed: number,
    ) => {
      for (let i = 0; i < n; i += 1) {
        const px = from + (i % 5) * 11 + (Math.floor(i / 5) % 2) * 5,
          py = -13 + Math.floor(i / 5) * 9 + chance(i + seed) * 2;
        circle(c, px, py, r, color, shade(color, -0.4), 1.6);
        circle(c, px - 2, py - 2, r * 0.32, shade(color, 0.5));
      }
    };
    heap(-84, 20, '#8fae4a', 6.5, 3);
    heap(-22, 20, '#ee8a24', 7, 9);
    heap(38, 15, '#e5c23a', 6.5, 17);
  });
}

interface Yard {
  /** First square of every vehicle. */
  at: readonly number[];
  /** The one that lies on yellow. */
  chosen?: number | undefined;
  /** Shows where the chosen one can roll. */
  arrows?: readonly number[];
  /** A hint: green and bigger. */
  hint?: boolean;
  /** How far your bike has left the yard (px). */
  out?: number;
  /** The sign "Your bike". */
  sign?: number;
  shiver?: number;
}
function yard(c: C, t: number, y: Yard) {
  // Paving, a strip of grass, the shade of a tree.
  wash(c, 0, 0, 960, 540, '#cdbda0', '#bba98b');
  c.strokeStyle = 'rgba(120,96,66,.28)';
  c.lineWidth = 1.6;
  c.beginPath();
  for (let r = 0; r < 16; r += 1) {
    c.moveTo(0, r * 36);
    c.lineTo(960, r * 36);
    for (let i = 0; i < 15; i += 1) {
      const x = i * 72 + (r % 2) * 36;
      c.moveTo(x, r * 36);
      c.lineTo(x, r * 36 + 36);
    }
  }
  c.stroke();
  for (let i = 0; i < 26; i += 1) {
    c.fillStyle = i % 2 ? 'rgba(120,90,60,.08)' : 'rgba(255,246,220,.14)';
    c.fillRect(
      Math.floor(chance(i) * 13) * 72 +
        (Math.floor(chance(i + 50) * 15) % 2) * 36,
      Math.floor(chance(i + 50) * 15) * 36,
      72,
      36,
    );
  }
  // The square of the yard, its chalk and kerb stones.
  c.fillStyle = 'rgba(70,66,64,.2)';
  c.fillRect(LEFT, TOP, 6 * S, 6 * S);
  for (let i = 1; i < 6; i += 1) {
    line(
      c,
      LEFT + i * S,
      TOP,
      LEFT + i * S,
      TOP + 6 * S,
      'rgba(255,250,236,.42)',
      2,
    );
    line(c, LEFT, TOP + i * S, END, TOP + i * S, 'rgba(255,250,236,.42)', 2);
  }
  const stone = (x: number, py: number, w: number, h: number, i: number) => {
    box(c, x + 2, py + 5, w, h, 4, 'rgba(12,16,44,.2)');
    box(c, x, py, w, h, 4, i % 2 ? '#e4dfd2' : '#e3ab22', ink.dark, 2.2);
  };
  for (let i = 0; i < 6; i += 1) {
    stone(LEFT + i * S + 2, TOP - 17, S - 4, 14, i);
    stone(LEFT + i * S + 2, TOP + 6 * S + 3, S - 4, 14, i);
    stone(LEFT - 17, TOP + i * S + 2, 14, S - 4, i);
    if (i !== 2) stone(END + 3, TOP + i * S + 2, 14, S - 4, i);
  }
  // The way out.
  const row = TOP + 2.5 * S;
  for (const s of [-1, 1])
    line(c, END + 24, row + s * 34, 940, row + s * 34, '#fffaf0', 5);
  for (let i = 0; i < 5; i += 1) {
    const x = END + 44 + i * 78 + ((t * 26) % 78) * 0.25;
    shape(
      c,
      [
        [x, row - 19],
        [x + 24, row],
        [x, row + 19],
        [x + 9, row],
      ],
      'rgba(255,250,240,.85)',
    );
  }
  // What is chosen, and where it can roll.
  const { chosen, hint } = y;
  if (chosen !== undefined) {
    const v = ALL[chosen]!,
      [mx, my] = middle(chosen, y.at[chosen]!),
      w = v.long * S - 4;
    at(c, mx, my, { turn: v.flat ? 0 : 90 }, () => {
      box(
        c,
        -w / 2,
        -S / 2 + 2,
        w,
        S - 4,
        10,
        hint ? 'rgba(125,255,155,.45)' : 'rgba(255,201,74,.62)',
        hint ? '#4fd673' : '#ffc94a',
        3,
      );
    });
  }
  ALL.forEach((v: Vehicle, k) => {
    const [mx, my] = middle(k, y.at[k]!);
    const x = mx + (k === MINE ? (y.out ?? 0) : 0),
      turn = (v.flat ? 0 : 90) + (v.back ? 180 : 0);
    if (v.long === 3) cart(c, [x, my], turn);
    else
      carAbove(
        c,
        x,
        my + (k === MINE && y.shiver ? y.shiver * Math.sin(t * 60) : 0),
        S * 2 - 14,
        { kind: 'bike', color: v.color, turn },
      );
  });
  if (chosen !== undefined)
    for (const s of y.arrows ?? []) {
      const v = ALL[chosen]!,
        [mx, my] = middle(chosen, y.at[chosen]!),
        far = (v.long * S) / 2 + 20 + 4 * Math.sin(t * 6);
      at(
        c,
        mx + (v.flat ? s * far : 0),
        my + (v.flat ? 0 : s * far),
        {
          turn: (v.flat ? 0 : 90) + (s < 0 ? 180 : 0),
          size: hint ? 1.5 : 1,
        },
        () =>
          shape(
            c,
            [
              [-11, -17],
              [15, 0],
              [-11, 17],
            ],
            hint ? '#7dff9b' : ink.white,
            ink.dark,
            2.6,
          ),
      );
    }
  const show = y.sign ?? 1;
  if (show > 0) {
    const [mx, my] = middle(MINE, y.at[MINE]!);
    at(
      c,
      mx + (y.out ?? 0),
      my - 34 + 2.5 * Math.sin(t * 2.4),
      { size: show },
      () => {
        shape(
          c,
          [
            [-10, -8],
            [10, -8],
            [0, 7],
          ],
          '#fff3d6',
        );
        box(c, -60, -36, 120, 30, 9, '#b8191c', '#fff3d6', 2.6);
        text(c, 'YOUR BIKE', 0, -20, { size: 20, color: '#ffffff' });
      },
    );
  }
}

/** The friend who waits for the bike, and two who watch. */
function people(
  c: C,
  t: number,
  how: { pose?: Pose; looksAt?: Point; glad?: boolean } = {},
) {
  const [ax, ay] = how.looksAt ?? [LEFT + 200, TOP + 180];
  const one = (x: number, y: number, look: Look, pose: Pose, i: number) =>
    personAbove(c, {
      x,
      y,
      size: 62,
      look,
      pose: how.glad
        ? change(cheer, { lift: 0.05 * Math.abs(Math.sin(t * 5 + i)) })
        : pose,
      turn:
        (Math.atan2(ay - y, ax - x) * 180) / Math.PI +
        3 * Math.sin(t * 1.3 + i),
    });
  one(610, 352, looks.you, how.pose ?? handsOnHips, 0);
  one(664, 470, looks.girl, stand, 1.4);
  one(744, 486, looks.girlThree, stand, 2.2);
}
/** The hand of the mouse that has taken hold. */
function grab(c: C, x: number, y: number, shut: number, show = 1) {
  at(c, x, y, { size: show }, () =>
    hand(c, {
      x: 12,
      y: 66,
      size: 88,
      turn: 262,
      arm: 0.7,
      shape: shut > 0.5 ? fingers.grip : fingers.open,
    }),
  );
}
const score = (c: C, moves: number, bump = 0) => {
  board(c, `${moves} ${moves === 1 ? 'move' : 'moves'}`, 742, 60, {
    size: 32,
    bump,
  });
  text(c, 'shortest way: 3', 742, 106, {
    size: 22,
    color: ink.white,
    edge: ink.dark,
  });
};

// ---- 1

function aim(c: C, t: number) {
  const HIT = 4;
  const mine = 2 * between(t, 3, HIT, ease.in),
    bump = during(t, HIT, HIT + 0.3, 0.1);
  yard(c, t, {
    at: [mine + 0.06 * bump, 0, 1, 3, 0, 0],
    chosen: MINE,
    sign: pop(t, 0.3),
  });
  people(c, t, {
    looksAt: middle(MINE, mine),
    pose: t > HIT ? stand : handsOnHips,
  });
  if (t < 3.1)
    path(
      c,
      [
        [LEFT + 2 * S + 8, TOP + 2.5 * S],
        [LEFT + 4 * S, TOP + 2.5 * S],
        [890, TOP + 2.5 * S],
      ],
      {
        t,
        show: between(t, 0.8, 2.2),
        color: ink.red,
        width: 9,
        head: true,
      },
    );
  label(c, 'way out', 800, TOP + 1.62 * S, {
    show: pop(t, 1.9),
    back: '#b8191c',
    size: 26,
  });
  if (t > 3 && t < HIT)
    dust(c, LEFT + mine * S + 6, TOP + 2.5 * S + 14, ((t - 3) * 2) % 1, 24);
  burst(c, LEFT + 4 * S, TOP + 2.5 * S, between(t, HIT, HIT + 0.4), 54);
  stamp(c, 'cross', LEFT + 4.5 * S, TOP + 2.5 * S, pop(t, HIT + 0.2), 34);
  if (t > HIT + 0.7)
    speech(c, 'The cart must go first!', 610, 330, {
      show: pop(t, HIT + 0.7),
      size: 24,
      aside: 70,
      up: 22,
    });
}

// ---- 2

function drag(c: C, t: number) {
  const A = 1,
    B = 3,
    PULL = 4.4,
    LET = 6;
  const grey = through(t, [
    [A + 0.1, 3],
    [B - 0.1, 0],
  ]);
  const tug = during(t, PULL + 0.1, LET, 0.4),
    jerk = tug * (0.045 + 0.02 * Math.sin(t * 34));
  c.save();
  yard(c, t, {
    at: [0, 0, 1, grey, 0, 0],
    chosen: t < 3.7 ? GREY : CART,
    arrows: t < A ? [-1, 1] : t > 3.7 && t < PULL ? [1] : [],
    sign: 1,
  });
  c.restore();
  if (t > A && t < B)
    dust(
      c,
      middle(GREY, grey)[0] + 64,
      middle(GREY, grey)[1] + 14,
      ((t - A) * 1.8) % 1,
      26,
    );
  people(c, t, { looksAt: t < 3.6 ? middle(GREY, grey) : middle(CART, 0) });
  // The line on which each one rolls.
  const lane = (k: number, show: number, color: string) => {
    if (show <= 0) return;
    const v = ALL[k]!,
      [mx, my] = middle(k, 0);
    c.save();
    c.globalAlpha *= show;
    if (v.flat)
      box(
        c,
        LEFT + 2,
        my - S / 2 + 3,
        6 * S - 4,
        S - 6,
        12,
        undefined,
        color,
        5,
      );
    else
      box(
        c,
        mx - S / 2 + 3,
        TOP + 2,
        S - 6,
        6 * S - 4,
        12,
        undefined,
        color,
        5,
      );
    c.restore();
  };
  lane(GREY, during(t, 0.3, 3.5, 0.3), ink.yellow);
  lane(CART, during(t, 3.6, 7.6, 0.3), ink.yellow);
  const [gx, gy] = middle(GREY, grey),
    [cx, cy] = middle(CART, 0);
  if (t < 3.5)
    grab(
      c,
      lerp(gx + 130, gx, between(t, 0.2, 0.8)),
      lerp(gy + 90, gy, between(t, 0.2, 0.8)),
      during(t, A - 0.05, B + 0.1, 0.05),
      1 - between(t, 3.3, 3.5),
    );
  else
    grab(
      c,
      cx + 92 * jerk * 10 * 0.5 + tug * 26,
      cy + 6,
      during(t, PULL - 0.05, LET + 0.1, 0.05),
      pop(t, 3.6) * (1 - between(t, 6.9, 7.1)),
    );
  if (t > PULL && t < LET + 0.2)
    path(
      c,
      [
        [cx + 44, cy - 58],
        [cx + 90, cy - 58],
        [cx + 150, cy - 58],
      ],
      {
        color: ink.red,
        width: 8,
        dash: 0,
        head: true,
        show: between(t, PULL, PULL + 0.5),
      },
    );
  stamp(
    c,
    'tick',
    LEFT + 3.2 * S,
    gy,
    pop(t, B + 0.05) * (1 - between(t, 3.9, 4.1)),
    34,
  );
  stamp(
    c,
    'cross',
    cx + 122,
    cy - 2,
    pop(t, PULL + 0.7) * (1 - between(t, 7.2, 7.4)),
    34,
  );
  mouse(c, 790, 372, {
    left: Math.max(
      during(t, A - 0.05, B + 0.05, 0.08),
      during(t, PULL - 0.05, LET, 0.08),
    ),
    moved: [t < 3.5 ? 26 - 52 * between(t, A, B) : 34 * tug, 0],
    arrows: 'x',
  });
  label(c, 'forwards and backwards', 742, 78, {
    show: pop(t, 1.4) * (1 - between(t, 4, 4.2)),
    back: ink.green,
    size: 25,
  });
  label(c, 'never to the side', 742, 78, {
    show: pop(t, PULL + 0.8),
    back: ink.red,
    size: 25,
  });
}

// ---- 3

const DOWN = [2.5, 3.2, 3.9] as const;
function push(c: C, t: number) {
  const PICK = 1.1;
  let row = 0;
  for (const s of DOWN) row += between(t, s, s + 0.25);
  const chosen = t < PICK ? MINE : CART;
  yard(c, t, {
    at: [0, row, 1, 0, 0, 0],
    chosen,
    arrows: t < PICK ? [1] : row === 0 ? [1] : row < 3 ? [-1, 1] : [-1],
  });
  const [mx, my] = middle(CART, row);
  DOWN.forEach((s) => dust(c, mx, my - 1.4 * S, between(t, s, s + 0.5), 26));
  people(c, t, { looksAt: [mx, my] });
  if (t > PICK && t < 2.3)
    ring(c, mx, my, 120, t, { flat: 1, show: during(t, PICK, 2.3, 0.2) });
  const plate = (
    key: string,
    words: string,
    y: number,
    down: number,
    show: number,
  ) => {
    if (show <= 0) return;
    at(c, 610, y, { size: show }, () => {
      box(c, -34, -38, 340, 82, 18, 'rgba(12,16,44,.3)');
      box(c, -34, -42, 340, 82, 18, '#22306f', ink.white, 2.6);
      keycap(c, key, 8, 0, { down, size: 1.15 });
      text(c, words, 52, 0, { size: 25, color: ink.white, align: 'left' });
    });
  };
  plate(
    'E',
    'choose the next one',
    78,
    during(t, PICK, PICK + 0.3, 0.06),
    pop(t, 0.4),
  );
  plate(
    '↓',
    'push it one square',
    170 - 4,
    Math.max(...DOWN.map((s) => during(t, s, s + 0.3, 0.06))),
    pop(t, 1.9),
  );
  stamp(c, 'tick', LEFT + 4.5 * S, TOP + 2.5 * S, pop(t, 4.5), 34);
  if (t > 4.9)
    path(
      c,
      [
        [LEFT + 2 * S + 8, TOP + 2.5 * S],
        [LEFT + 3 * S, TOP + 2.5 * S],
        [LEFT + 4 * S - 6, TOP + 2.5 * S],
      ],
      { t, color: ink.red, width: 9, show: between(t, 4.9, 5.5) },
    );
}

// ---- 4

const RIGHT = [1.4, 1.95, 2.5, 3.05] as const;
function leave(c: C, t: number) {
  const PICK = 0.6,
    RUNS = 3.4;
  let col = 0;
  for (const s of RIGHT) col += between(t, s, s + 0.22);
  const s = Math.max(0, t - RUNS - 0.9),
    out = Math.min(700, (0.9 * s * s + 0.5 * s) * S * 1.6);
  yard(c, t, {
    at: [col, 3, 1, 0, 0, 0],
    chosen: t < PICK ? CART : t < RUNS ? MINE : undefined,
    arrows: t < PICK ? [-1] : col === 0 ? [1] : col < 4 ? [-1, 1] : [],
    out,
    shiver: during(t, RUNS, RUNS + 1, 0.1) * 1.6,
  });
  const [mx, my] = middle(MINE, col),
    tail = mx + out - 66;
  // The engine catches: smoke behind it.
  if (t > RUNS)
    for (let i = 0; i < 12; i += 1) {
      const born = RUNS + i * 0.14,
        k = between(t, born, born + 1.1, ease.out);
      if (k <= 0 || k >= 1) continue;
      const bs = Math.max(0, born - RUNS - 0.9),
        bx = mx - 66 + Math.min(700, (0.9 * bs * bs + 0.5 * bs) * S * 1.6);
      circle(
        c,
        bx - 44 * k,
        my + 10 + (chance(i) - 0.5) * 30 * k,
        6 + 20 * k,
        `rgba(108,112,124,${(0.6 * (1 - k)).toFixed(2)})`,
      );
    }
  if (t > PICK && t < RUNS)
    RIGHT.forEach((a) => dust(c, tail, my + 12, between(t, a, a + 0.45), 24));
  const glad = t > RUNS + 0.7;
  people(c, t, { looksAt: [mx + out, my], glad });
  score(c, t > RIGHT[0] ? 3 : 2, during(t, RIGHT[0], RIGHT[0] + 0.4, 0.15));
  if (t > 1 && t < RUNS)
    keycap(c, '→', mx, my + 62, {
      down: Math.max(...RIGHT.map((a) => during(t, a, a + 0.25, 0.05))),
      size: pop(t, 1) * 1.1,
    });
  if (glad)
    speech(c, 'It runs!', 610, 330, {
      show: pop(t, RUNS + 0.8) * (1 - between(t, 6.6, 6.8)),
      size: 26,
      aside: 60,
      up: 22,
    });
  stamp(c, 'tick', 864, 74, pop(t, RUNS + 1.2), 30);
  if (t > 5.4)
    label(c, 'Nobody can do it in fewer moves!', 312, 32, {
      show: pop(t, 5.4),
      back: ink.green,
      size: 26,
    });
  confetti(c, t, RUNS + 1.2);
}

// ---- 5

function help(c: C, t: number) {
  const BACK = 1.6,
    HINT = 3.5;
  const grey =
    t < BACK
      ? 4
      : through(t, [
          [BACK, 4],
          [BACK + 0.4, 3],
          [5.4, 3],
          [6.4, 0],
        ]);
  const hint = t > HINT && t < 5.6;
  yard(c, t, {
    at: [0, 0, 1, grey, 0, 0],
    chosen: GREY,
    arrows: hint ? [-1] : t < BACK ? [-1] : t < HINT ? [-1, 1] : [],
    hint,
  });
  const [gx, gy] = middle(GREY, grey);
  people(c, t, { looksAt: [gx, gy], pose: t < BACK ? stand : handsOnHips });
  if (t > 5.4 && t < 6.4) dust(c, gx + 66, gy + 14, ((t - 5.4) * 2) % 1, 24);
  const button = (
    key: string,
    words: string,
    y: number,
    down: number,
    on: boolean,
  ) => {
    box(c, 582, y - 34, 352, 72, 16, 'rgba(12,16,44,.3)');
    box(
      c,
      582,
      y - 38,
      352,
      72,
      16,
      on ? '#2f7d4c' : '#22306f',
      ink.white,
      2.6,
    );
    keycap(c, key, 624, y - 2, { down });
    text(c, words, 668, y - 1, { size: 26, color: ink.white, align: 'left' });
  };
  button(
    'U',
    'take a move back',
    66,
    during(t, BACK, BACK + 0.35, 0.06),
    t > BACK && t < BACK + 1.2,
  );
  button(
    'H',
    'show me a good one',
    150,
    during(t, HINT, HINT + 0.35, 0.06),
    hint,
  );
  stamp(
    c,
    'cross',
    gx + 4,
    gy - 4,
    pop(t, 0.5) * (1 - between(t, BACK - 0.1, BACK + 0.1)),
    32,
  );
  if (hint) {
    path(
      c,
      [
        [LEFT + 3 * S - 44, gy],
        [LEFT + 1.8 * S, gy],
        [LEFT + 0.5 * S, gy],
      ],
      { t, color: '#7dff9b', width: 8, show: between(t, HINT + 0.3, HINT + 1) },
    );
    label(c, 'Roll this bike 3 squares left.', LEFT + 3 * S, gy + 56, {
      show: pop(t, HINT + 0.4),
      back: '#1f6b3e',
      size: 24,
    });
  }
  stamp(c, 'tick', gx + 4, gy - 4, pop(t, 6.5), 32);
  if (t > 6.5) sparkle(c, gx, gy, 70, t);
}

const tutorial: Tutorial = {
  id: 'parkingpuzzle',
  theme: { back: '#3d4a3a', main: '#b8191c', accent: '#ffc94a' },
  steps: [
    {
      title: 'Get the red bike out',
      text: 'The red bike is yours. It has to leave through the gap on the right, but others were parked in front of it.',
      seconds: 7.2,
      draw: aim,
    },
    {
      title: 'Drag the others away',
      text: 'Hold the mouse on a bike or cart and pull. It rolls only along its own line, never to the side, and never over another one.',
      seconds: 7.8,
      keys: [
        {
          key: 'Drag',
          down: [
            [1, 3],
            [4.4, 6],
          ],
        },
      ],
      draw: drag,
    },
    {
      title: 'Or use only the keys',
      text: 'E or Q chooses another one: it lies on yellow. The arrows push it, one square each time.',
      seconds: 6.6,
      keys: [
        { key: 'E', down: [[1.1, 1.4]] },
        { key: '↓', down: DOWN.map((s) => [s, s + 0.3] as const) },
      ],
      draw: push,
    },
    {
      title: 'Ride out and win',
      text: 'The way is free: push the red bike out on the right. Rolling one bike is one move, however far. Fewer moves are better.',
      seconds: 7.6,
      keys: [
        { key: 'Q', down: [[0.6, 0.9]] },
        { key: '→', down: RIGHT.map((s) => [s, s + 0.28] as const) },
      ],
      draw: leave,
    },
    {
      title: 'Stuck? Ask for help',
      text: 'U takes a move back. H shows the next good move with a green arrow. R puts the whole yard back as it was.',
      seconds: 7.6,
      keys: [
        { key: 'U', down: [[1.6, 1.95]] },
        { key: 'H', down: [[3.5, 3.85]] },
      ],
      draw: help,
    },
  ],
};
export default tutorial;
