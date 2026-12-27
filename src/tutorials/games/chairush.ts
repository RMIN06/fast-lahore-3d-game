import { drawFood } from '../../minigames/chairush/bubble';
import { CUPS, DAYS, PRICE, TIME } from '../../minigames/chairush/rules';
import type { Food } from '../../minigames/chairush/rules';
import {
  drawLabel,
  drawSign,
  labelCanvas,
  signCanvas,
} from '../../minigames/chairush/signs';
import {
  at,
  between,
  board,
  box,
  chance,
  circle,
  clamp,
  confetti,
  during,
  ease,
  fly,
  glow,
  handsOnHips,
  ink,
  label,
  lerp,
  line,
  lookAt,
  looks,
  loop,
  mix,
  oneFistUp,
  oval,
  person,
  pop,
  poses,
  ring,
  room,
  sad,
  shade,
  shape,
  shoutOut,
  sparkle,
  stamp,
  stand,
  steps,
  text,
  through,
  timer,
  walk,
  wash,
} from '../kit';
import type { C, Look, Mood, Point, Pose } from '../kit';
import type { Tutorial } from '../types';

// Chai rush, seen as in the game: from the kitchen side over the counter. The
// food, the words on the pots, the signs with the keys, prices, times and the goal
// of Monday are the game's own (src/minigames/chairush).

/** Where things stand on the picture, in the order of the real counter. */
const OIL = 132,
  PLATE = 308,
  PANS = [484, 636] as const,
  ICE = 826,
  BIN = 196,
  JARS = { milk: 402, leaves: 514, sugar: 629 },
  CASH = [706, 772, 838, 904] as const,
  PLACES = [112, 330, 572, 790] as const;
const LEDGE = 300,
  SHELF = 338,
  STOVE = 404,
  FRONT = 498;
const shelfAt = (i: number): Point => [86 + i * 94, SHELF];

const TEA = '#bb7434',
  MILK = '#fdf9ee';

/** A food that stands at x, y. */
function food(c: C, what: Food, [x, y]: Point, size = 0.6) {
  at(c, x, y, { size }, () => drawFood(c, what, 0, -34));
}
/** A sign with a key, as in the game. */
function sign(
  c: C,
  key: string,
  word: string,
  x: number,
  y: number,
  lit = false,
) {
  const [w, h] = signCanvas({ word, size: 1 }),
    k = 31 / h;
  c.save();
  c.translate(x - (w * k) / 2, y);
  c.scale(k, k);
  drawSign(c, w, h, key, word, true, lit);
  c.restore();
}

// ---- guests

interface Guest {
  place: 0 | 1 | 2 | 3;
  look: Look;
  order: readonly Food[];
  /** How many of the order they have. */
  given?: number;
  /** 0..1 */
  patience: number;
  /** The card over the head, 0..1. */
  card?: number;
  pay?: { paid: number; back: number; due: number };
  x?: number;
  pose?: Pose;
  turn?: number;
  mood?: Mood;
  lit?: boolean;
}
const WORD: Record<Food, string> = {
  chai: 'chai',
  karak: 'KARAK',
  pheeki: 'no sugar',
  samosa: 'samosa',
  paratha: 'paratha',
  drink: 'cold',
};
/** The card of the game, with letters big enough for a small picture. */
function card(c: C, g: Guest) {
  const { patience: left, pay } = g,
    given = g.given ?? 0;
  at(c, PLACES[g.place], 136, { size: g.card ?? 1 }, () => {
    c.beginPath();
    c.roundRect(-97, -126, 194, 112, 16);
    c.moveTo(-12, -15);
    c.lineTo(0, 0);
    c.lineTo(12, -15);
    c.fillStyle = g.lit ? '#fff1cf' : '#fdfbf5';
    c.lineJoin = 'round';
    c.lineWidth = g.lit ? 9 : 6;
    c.strokeStyle = left < 0.3 ? '#c8321f' : g.lit ? '#e0962a' : '#2a3f9e';
    c.stroke();
    c.fill();
    circle(c, -76, -106, 15, '#0c1130');
    text(c, String(g.place + 1), -76, -105, { size: 22, color: '#ffc978' });
    box(c, -54, -113, 138, 13, 6.5, '#d9d5c9');
    if (left > 0.03)
      box(
        c,
        -54,
        -113,
        138 * left,
        13,
        6.5,
        left < 0.3 ? '#d3341f' : left < 0.6 ? '#e8a127' : '#3d9950',
      );
    if (pay) {
      text(c, `paid ${pay.paid}, change`, 0, -78, {
        size: 20,
        color: '#1c1a19',
      });
      text(c, `${pay.back} / ${pay.due}`, 0, -42, {
        size: 40,
        color: '#a03038',
        weight: 800,
      });
      return;
    }
    g.order.forEach((what, i) => {
      const x = (i - (g.order.length - 1) / 2) * 84;
      c.save();
      if (i < given) c.globalAlpha *= 0.35;
      at(c, x, -68, { size: 0.62 }, () => drawFood(c, what, 0, 0));
      text(c, WORD[what], x, -29, { size: 19, color: '#1c1a19' });
      c.restore();
      if (i < given) {
        c.beginPath();
        c.moveTo(x - 16, -68);
        c.lineTo(x - 4, -55);
        c.lineTo(x + 19, -82);
        c.lineWidth = 8;
        c.lineCap = 'round';
        c.strokeStyle = '#2f8f46';
        c.stroke();
      }
    });
  });
}
function guest(c: C, g: Guest, t: number) {
  person(c, {
    x: g.x ?? PLACES[g.place],
    y: 486,
    h: 336,
    look: g.look,
    turn: g.turn ?? 90,
    pose: g.pose ?? stand,
    mood: g.mood ?? (g.patience < 0.3 ? 'angry' : 'plain'),
    t: t + g.place * 0.7,
    noShadow: true,
  });
}
/** Comes in behind the counter from a side of the picture and turns to us. */
function comes(t: number, a: number, b: number, from: number, to: number) {
  const x = through(
    t,
    [
      [a, from],
      [b, to],
    ],
    ease.linear,
  );
  const way = to > from ? 0 : 180;
  return {
    x,
    turn: t < b ? way : lerp(way, 90, between(t, b, b + 0.3)),
    pose:
      t > a && t < b
        ? walk(steps(x - from, 336))
        : poses(t, [
            [b, walk(0.02)],
            [b + 0.3, stand],
          ]),
  };
}

// ---- the kitchen

interface Pan {
  milk?: number;
  leaves?: number;
  sugar?: number;
  /** Seconds over the flame; undefined: not lit. */
  heat?: number | undefined;
}
interface Kitchen {
  pans?: readonly [Pan?, Pan?];
  /** Seconds in the oil. */
  oil?: number | undefined;
  shelf?: readonly (Food | undefined)[];
  /** Food on the ledge before somebody. */
  ledge?: readonly (readonly [Food, number])[];
  guests?: readonly Guest[];
  /** The milk jug is in the hand and not on its place. */
  pours?: boolean;
  /** Signs that shine: 'D', 'R'. */
  lit?: string;
  /** The tea in the first pan boils: its sign says so. */
  pour?: boolean;
}

function steam(
  c: C,
  x: number,
  y: number,
  t: number,
  thick = 0.7,
  color = '#ffffff',
) {
  for (let i = 0; i < 5; i += 1) {
    const k = loop(t * 0.7 + i * 0.2, 1);
    c.save();
    c.globalAlpha *= thick * Math.sin(k * Math.PI) * 0.6;
    circle(
      c,
      x + (chance(i + 3) - 0.5) * 60 + Math.sin(t * 2 + i) * 5,
      y - k * 62,
      8 + 13 * k,
      color,
    );
    c.restore();
  }
}
function gauge(
  c: C,
  x: number,
  y: number,
  now: number,
  ready: number,
  burnt: number,
  word: string,
) {
  const [w, h] = labelCanvas(),
    k = 0.5;
  c.save();
  c.translate(x - (w * k) / 2, y - (h * k) / 2);
  c.scale(k, k);
  c.lineCap = 'butt';
  drawLabel(
    c,
    w,
    h,
    word,
    now >= burnt
      ? -1
      : now >= ready
        ? (now - ready) / (burnt - ready)
        : now / ready,
    now >= burnt ? 'spoilt' : now >= ready ? 'now' : 'plain',
  );
  c.restore();
}
function burner(c: C, x: number, t: number, lit: boolean) {
  oval(c, x, STOVE - 2, 58, 13, '#24272a', ink.dark, 2);
  if (!lit) return;
  glow(c, x, STOVE - 6, 74, '#4f8dff', 0.5);
  for (let i = 0; i < 9; i += 1) {
    const px = x - 40 + i * 10,
      h = 13 + 4 * Math.sin(t * 17 + i * 2.1);
    shape(
      c,
      [
        [px - 5, STOVE],
        [px, STOVE - h],
        [px + 5, STOVE],
      ],
      i % 3 ? '#3f7dff' : '#8ec1ff',
    );
  }
}
/** A pan of tea; what is in it can be seen. */
function pan(c: C, x: number, p: Pan, t: number) {
  const { milk = 0, leaves = 0, sugar = 0, heat } = p;
  const lit = heat !== undefined,
    done = lit && heat >= TIME.boil;
  burner(c, x, t, lit);
  const y = 366,
    base = STOVE - 8;
  line(c, x + 46, y + 9, x + 88, y + 21, ink.dark, 13);
  line(c, x + 48, y + 9, x + 88, y + 21, '#3a2f2a', 8);
  c.beginPath();
  c.moveTo(x - 54, y);
  c.quadraticCurveTo(x - 50, base, x - 34, base);
  c.lineTo(x + 34, base);
  c.quadraticCurveTo(x + 50, base, x + 54, y);
  c.closePath();
  c.fillStyle = '#aeb5bb';
  c.fill();
  c.strokeStyle = ink.dark;
  c.lineWidth = 3;
  c.stroke();
  c.save();
  c.clip();
  c.fillStyle = 'rgba(255,255,255,.4)';
  c.fillRect(x - 40, y, 13, 50);
  c.fillStyle = 'rgba(27,33,71,.14)';
  c.fillRect(x + 20, y, 40, 50);
  c.restore();
  oval(c, x, y, 54, 15, '#d5dadd', ink.dark, 3);
  oval(c, x, y + 2, 48, 11.5, '#1b2024');
  if (milk > 0) {
    const cooked = lit ? between(heat, 0.6, TIME.boil * 0.9) : 0;
    const color = mix(MILK, TEA, cooked);
    c.save();
    c.beginPath();
    c.ellipse(x, y + 2, 48, 11.5, 0, 0, Math.PI * 2);
    c.clip();
    oval(c, x, y + 4, 47 * milk, 10.5 * milk, color);
    const left = 1 - cooked;
    for (let i = 0; i < 26 * leaves && left > 0; i += 1)
      oval(
        c,
        x + (chance(i) - 0.5) * 66,
        y + 4 + (chance(i + 40) - 0.5) * 13,
        3.4 * left,
        1.7 * left,
        '#3a2413',
      );
    for (let i = 0; i < 16 * sugar && left > 0; i += 1)
      box(
        c,
        x + (chance(i + 80) - 0.5) * 50 - 2,
        y + 2 + (chance(i + 120) - 0.5) * 10,
        4 * left,
        3 * left,
        1,
        '#ffffff',
        '#c8bda6',
        0.8,
      );
    if (lit && heat > TIME.boil * 0.6)
      for (let i = 0; i < 9; i += 1) {
        const k = loop(t * 1.7 + chance(i), 1);
        circle(
          c,
          x + (chance(i + 7) - 0.5) * 72,
          y + 3 + (chance(i + 17) - 0.5) * 11,
          1.5 + 4.5 * k,
          clear(k),
          'rgba(255,240,214,.75)',
          1.4,
        );
      }
    c.restore();
  }
  if (lit && heat > 2) steam(c, x, y - 6, t, done ? 1 : 0.5);
}
const clear = (k: number) => `rgba(236,200,150,${(0.7 * (1 - k)).toFixed(2)})`;

const samosaTone = (s: number) =>
  s < TIME.samosa
    ? mix('#f0dcae', '#d28b38', s / TIME.samosa)
    : mix(
        '#d28b38',
        '#2c1a12',
        clamp((s - TIME.samosa * 1.4) / (TIME.samosaBurnt - TIME.samosa * 1.4)),
      );
function samosa(c: C, x: number, y: number, tone: string, size = 1) {
  at(c, x, y, { size }, () => {
    c.beginPath();
    c.moveTo(0, -17);
    c.quadraticCurveTo(15, -1, 21, 13);
    c.quadraticCurveTo(0, 19, -21, 13);
    c.quadraticCurveTo(-15, -1, 0, -17);
    c.fillStyle = tone;
    c.fill();
    c.strokeStyle = '#2a1c14';
    c.lineWidth = 2.4;
    c.stroke();
    c.beginPath();
    c.moveTo(0, -15);
    c.quadraticCurveTo(3, 3, -3, 15);
    c.stroke();
  });
}
function karahi(c: C, t: number, s: number | undefined) {
  const x = OIL,
    y = 366;
  burner(c, x, t, true);
  for (const k of [-1, 1])
    oval(c, x + k * 70, y + 2, 13, 7, undefined, ink.dark, 6);
  c.beginPath();
  c.moveTo(x - 66, y);
  c.quadraticCurveTo(x - 48, STOVE - 5, x, STOVE - 5);
  c.quadraticCurveTo(x + 48, STOVE - 5, x + 66, y);
  c.closePath();
  c.fillStyle = '#3c4147';
  c.fill();
  c.strokeStyle = ink.dark;
  c.lineWidth = 3;
  c.stroke();
  oval(c, x, y, 66, 18, '#565d65', ink.dark, 3);
  oval(c, x, y + 2, 57, 13.5, '#d9a036');
  oval(c, x - 14, y - 1, 26, 4, 'rgba(255,240,190,.4)');
  if (s === undefined) return;
  const tone = samosaTone(s);
  for (const k of [-1, 1])
    samosa(c, x + k * 23, y - 3 + Math.sin(t * 9 + k) * 1.2, tone);
  for (let i = 0; i < 12; i += 1) {
    const k = loop(t * 2.2 + chance(i), 1);
    circle(
      c,
      x + (chance(i + 5) - 0.5) * 96,
      y + 5 + (chance(i + 25) - 0.4) * 9,
      1 + 3.4 * k,
      `rgba(255,236,180,${(0.8 * (1 - k)).toFixed(2)})`,
    );
  }
  if (s > TIME.samosa * 1.6) steam(c, x, y - 12, t, 1.5, '#4b4642');
  else steam(c, x, y - 8, t, 0.5);
}
function ice(c: C) {
  const x = ICE,
    y = 352;
  (
    [
      [-46, '#b3201b'],
      [-16, '#d9741a'],
      [16, '#2f8a3a'],
      [46, '#b3201b'],
    ] as const
  ).forEach(([dx, tone]) => {
    box(c, x + dx - 10, y - 14, 20, 40, 6, tone, ink.dark, 2.4);
    box(c, x + dx - 5, y - 30, 10, 20, 3, tone, ink.dark, 2.4);
    box(c, x + dx - 6, y - 35, 12, 7, 2, '#d8d8d2', ink.dark, 2);
  });
  for (let i = 0; i < 9; i += 1)
    at(
      c,
      x - 60 + i * 15,
      y + 7 + chance(i) * 6,
      { turn: chance(i + 4) * 60 },
      () => box(c, -9, -9, 18, 18, 4, '#e8f6fb', '#8fc3d6', 1.6),
    );
  box(c, x - 74, y + 12, 148, 42, 8, '#b9c0c6', ink.dark, 3);
  box(c, x - 66, y + 18, 132, 7, 3.5, 'rgba(255,255,255,.55)');
}
function jar(c: C, x: number, inside: string, grains: string) {
  box(c, x - 23, FRONT - 46, 46, 46, 9, '#dcebec', ink.dark, 2.6);
  box(c, x - 19, FRONT - 34, 38, 31, 6, inside);
  for (let i = 0; i < 16; i += 1)
    circle(
      c,
      x + (chance(i) - 0.5) * 32,
      FRONT - 19 + (chance(i + 30) - 0.5) * 24,
      1.7,
      grains,
    );
  box(c, x - 17, FRONT - 42, 6, 36, 3, 'rgba(255,255,255,.55)');
  box(c, x - 25, FRONT - 54, 50, 10, 4, '#c3cacf', ink.dark, 2.4);
}
/** The jug on its place, or `[x, y, tilt]` over a pan. */
function milkJug(
  c: C,
  [x, y, tilt]: readonly [number, number, number] = [JARS.milk, FRONT, 0],
) {
  at(c, x, y, { turn: tilt }, () => {
    c.beginPath();
    c.arc(-23, -27, 11, Math.PI * 0.5, Math.PI * 1.5);
    c.strokeStyle = ink.dark;
    c.lineWidth = 8;
    c.stroke();
    c.strokeStyle = '#c3cacf';
    c.lineWidth = 4;
    c.stroke();
    shape(
      c,
      [
        [-21, 0],
        [21, 0],
        [18, -40],
        [25, -53],
        [-18, -53],
        [-18, -40],
      ],
      MILK,
      ink.dark,
      2.6,
    );
    box(c, -19, -28, 38, 9, 1, '#2b62b4');
    oval(c, 2, -52, 18, 4, MILK);
  });
}
const NOTE = ['#c8a25a', '#8f6aa8', '#5b8ac0', '#c05b50'] as const;
/** A coin or a note of this worth. */
function money(c: C, i: number, x: number, y: number, size = 1) {
  const worth = [10, 20, 50, 100][i]!;
  at(c, x, y, { size }, () => {
    if (i === 0) {
      circle(c, 0, 1, 16, NOTE[0], ink.dark, 2.4);
      circle(c, 0, 1, 12, undefined, shade(NOTE[0], 0.4), 1.6);
    } else box(c, -25, -14, 50, 29, 3, NOTE[i]!, ink.dark, 2.4);
    text(c, String(worth), 0, 2, {
      size: 19,
      color: i ? '#fffaf0' : ink.dark,
    });
  });
}

function kitchen(c: C, t: number, k: Kitchen) {
  const lit = k.lit ?? '';
  room(c, { wall: '#f1d9a6', floor: 440 });
  // Tiles of the cafe and its lamps.
  c.fillStyle = 'rgba(192,80,63,.16)';
  for (let i = 0; i < 16; i += 2) c.fillRect(i * 64, 176, 64, 40);
  for (let i = 1; i < 16; i += 2) c.fillRect(i * 64, 216, 64, 40);
  box(c, 0, 168, 960, 8, 0, '#a5553f');
  for (const g of k.guests ?? []) guest(c, g, t);
  // The counter: the ledge of the guests, the shelf, the steel top.
  box(c, -10, LEDGE - 8, 980, 20, 4, '#9c4a35', ink.dark, 3);
  box(c, -10, LEDGE - 6, 980, 5, 2, '#c97a5c');
  wash(c, 0, LEDGE + 12, 960, 240, '#c9ced1', '#9da5ab');
  c.fillStyle = 'rgba(255,255,255,.22)';
  for (let i = 0; i < 7; i += 1)
    c.fillRect(i * 150 - 30, LEDGE + 12, 34, SHELF - LEDGE - 4);
  c.fillStyle = 'rgba(27,33,71,.22)';
  c.fillRect(0, SHELF + 4, 960, 5);
  for (let i = 0; i < 8; i += 1)
    oval(c, shelfAt(i)[0], SHELF, 24, 5, 'rgba(27,33,71,.13)');
  for (const [what, x] of k.ledge ?? []) food(c, what, [x, LEDGE + 1]);
  k.shelf?.forEach((what, i) => what && food(c, what, shelfAt(i), 0.56));
  // At the flames.
  karahi(c, t, k.oil);
  burner(c, PLATE, t, false);
  oval(c, PLATE, STOVE - 14, 64, 17, '#1f2225', ink.dark, 3);
  oval(c, PLATE, STOVE - 17, 57, 13, '#33383d');
  PANS.forEach((x, i) => pan(c, x, k.pans?.[i] ?? {}, t));
  ice(c);
  sign(c, 'A', 'samosa', OIL, 410, lit === 'A');
  sign(c, 'S', 'paratha', PLATE, 410, lit === 'S');
  sign(c, 'R', k.pour ? 'pour' : 'light', PANS[0], 410, lit === 'R');
  sign(c, 'T', 'light', PANS[1], 410, lit === 'T');
  sign(c, 'D', 'cold', ICE, 410, lit === 'D');
  // Before you: bin, jars, money.
  shape(
    c,
    [
      [BIN - 28, FRONT - 44],
      [BIN + 28, FRONT - 44],
      [BIN + 21, FRONT],
      [BIN - 21, FRONT],
    ],
    '#3a4046',
    ink.dark,
    3,
  );
  oval(c, BIN, FRONT - 44, 28, 7, '#2c343a', ink.red, 5);
  if (!k.pours) milkJug(c);
  jar(c, JARS.leaves, '#4a2c18', '#2a170b');
  jar(c, JARS.sugar, '#ffffff', '#ded6c4');
  CASH.forEach((x, i) => {
    box(c, x - 30, FRONT - 38, 60, 40, 5, '#7a4a30', ink.dark, 2.4);
    money(c, i, x, FRONT - 18);
  });
  sign(c, 'X', 'bin', BIN, 502, lit === 'X');
  sign(c, 'Q', 'milk', JARS.milk, 502, lit === 'Q');
  sign(c, 'W', 'leaves', JARS.leaves, 502, lit === 'W');
  sign(c, 'E', 'sugar', JARS.sugar, 502, lit === 'E');
  CASH.forEach((x, i) => sign(c, 'UIOP'[i]!, '', x, 502, lit === 'UIOP'[i]));
  for (const g of k.guests ?? []) if ((g.card ?? 1) > 0) card(c, g);
}
/** Which sign shines now. */
const shines = (t: number, keys: readonly (readonly [string, number])[]) =>
  keys.find(([, s]) => t > s - 0.45 && t < s + 0.35)?.[0] ?? '';

// ---- 1

const GOAL = DAYS[0]!.goal;
function order(c: C, t: number) {
  const D = 2.7,
    GIVE = 4.3;
  const put = t > D + 0.55,
    away = t > GIVE,
    there = t > GIVE + 0.5;
  const g = comes(t, 0, 1.15, -60, PLACES[1]);
  kitchen(c, t, {
    lit: shines(t, [['D', D]]),
    shelf: [undefined, undefined, put && !away ? 'drink' : undefined],
    ledge: there ? [['drink', PLACES[1] + 44]] : [],
    guests: [
      {
        place: 2,
        look: looks.girlTwo,
        order: ['chai'],
        patience: 0.86 - t * 0.02,
        card: 1,
      },
      {
        place: 1,
        look: looks.boy,
        order: ['drink'],
        given: there ? 1 : 0,
        patience: 1 - 0.07 * Math.max(0, t - 1.4),
        card: pop(t, 1.3) * (1 - between(t, 5.7, 5.9)),
        lit: t > GIVE - 0.5 && t < GIVE + 0.5,
        ...g,
        ...(there
          ? {
              pose: poses(t, [
                [GIVE + 0.5, stand],
                [GIVE + 0.9, oneFistUp],
                [6.4, oneFistUp],
                [6.8, stand],
              ]),
              mood: 'happy' as const,
            }
          : {}),
      },
    ],
  });
  const flies = (a: number, from: Point, to: Point) => {
    const s = between(t, a, a + 0.5);
    if (s > 0 && s < 1) food(c, 'drink', fly(s, from, to, 60), 0.62);
  };
  flies(D + 0.05, [ICE - 46, 360], shelfAt(2));
  flies(GIVE, shelfAt(2), [PLACES[1] + 44, LEDGE + 1]);
  if (t > 1.7 && t < D)
    ring(c, PLACES[1], 68, 44, t, {
      flat: 1,
      show: during(t, 1.7, D, 0.2),
      color: '#e0962a',
    });
  if (t > 3.5 && t < GIVE + 0.4)
    ring(c, PLACES[1] - 76, 30, 24, t, { flat: 1, show: pop(t, 3.5) });
  board(c, `Rs ${there ? PRICE.drink : 0} of ${GOAL}`, 116, 36, {
    size: 26,
    bump: during(t, GIVE + 0.5, GIVE + 0.9, 0.2),
  });
  shoutOut(
    c,
    `+${PRICE.drink}`,
    PLACES[1] + 128,
    196,
    pop(t, GIVE + 0.6) * (1 - between(t, 6.6, 6.8)),
    ink.yellow,
    52,
  );
}

// ---- 2

const FILL = { q: 0.9, w: 2.2, e: 3.5 };
function recipe(c: C, x: number, what: Food, show: number, spoons: number) {
  const word = {
    chai: 'chai',
    karak: 'KARAK',
    pheeki: 'no sugar',
  }[what as 'chai' | 'karak' | 'pheeki'];
  at(c, x, 82, { size: show }, () => {
    box(c, -134, -58, 268, 124, 16, 'rgba(12,16,44,.28)');
    box(c, -134, -62, 268, 124, 16, '#fdfbf5', '#2a3f9e', 4);
    at(c, -88, -14, { size: 0.86 }, () => drawFood(c, what, 0, 0));
    text(c, word, -82, 42, { size: 20, color: '#1c1a19' });
    const row = ['Q', ...Array.from({ length: spoons }, () => 'W')];
    if (what !== 'pheeki') row.push('E');
    row.forEach((key, i) => {
      const px = -20 + i * 42;
      box(c, px - 18, -27, 36, 42, 8, ink.dark);
      box(c, px - 18, -31, 36, 40, 8, '#fffdf7', ink.dark, 3);
      text(c, key, px, -10, { size: 24 });
    });
    text(
      c,
      what === 'pheeki'
        ? 'leave out E'
        : spoons === 2
          ? 'two spoons'
          : 'one spoon',
      46,
      38,
      { size: 20, color: '#5b4a3c' },
    );
  });
}
function mixture(c: C, t: number) {
  const lit = shines(t, [
    ['Q', FILL.q],
    ['W', FILL.w],
    ['E', FILL.e],
  ]);
  const zoom = 1.42;
  const lift =
    between(t, FILL.q, FILL.q + 0.35) - between(t, FILL.q + 1, FILL.q + 1.3);
  lookAt(c, 520, 352, zoom, () => {
    kitchen(c, t, {
      lit,
      pours: lift > 0,
      pans: [
        {
          milk: between(t, FILL.q + 0.45, FILL.q + 0.95),
          leaves: t > FILL.w + 0.5 ? 1 : 0,
          sugar: t > FILL.e + 0.5 ? 1 : 0,
        },
      ],
    });
    const px = PANS[0],
      py = 366;
    // Milk out of the jug, leaves and sugar on a spoon.
    if (lift > 0) {
      const tilt =
        between(t, FILL.q + 0.25, FILL.q + 0.45) -
        between(t, FILL.q + 0.9, FILL.q + 1.05);
      const flow = during(t, FILL.q + 0.4, FILL.q + 0.98, 0.08);
      if (flow > 0) {
        line(c, px, 326, px, py + 5, ink.dark, 12 * flow);
        line(c, px, 326, px, py + 5, MILK, 8 * flow);
      }
      milkJug(c, [
        lerp(JARS.milk, px - 60, lift),
        lerp(FRONT, 314, lift),
        74 * tilt,
      ]);
    }
    for (const [from, x, tone] of [
      [FILL.w, JARS.leaves, '#3a2413'],
      [FILL.e, JARS.sugar, '#ffffff'],
    ] as const) {
      const s = between(t, from + 0.05, from + 0.5);
      if (s <= 0 || t > from + 0.85) continue;
      const [sx, sy] = fly(s, [x, FRONT - 50], [px + 14, py - 34], 40);
      const tilt = between(t, from + 0.45, from + 0.65);
      at(c, sx, sy, { turn: -58 * tilt }, () => {
        line(c, 12, 0, 56, -16, ink.dark, 9);
        line(c, 12, 0, 56, -16, '#c3cacf', 5);
        oval(c, 0, 2, 17, 8, '#c3cacf', ink.dark, 2.6);
        if (tilt < 0.6) oval(c, 0, -2, 13, 7, tone, ink.dark, 1.6);
      });
      for (let i = 0; i < 8; i += 1) {
        const f = between(t, from + 0.5 + i * 0.02, from + 0.75 + i * 0.02);
        if (f > 0 && f < 1)
          circle(
            c,
            px + (chance(i) - 0.5) * 26,
            lerp(py - 32, py + 2, f),
            2.6,
            tone,
          );
      }
    }
    if (t > 4.3 && t < 5.4) sparkle(c, px, py - 14, 64, t);
  });
  // What is asked for, and what goes in.
  recipe(c, 150, 'chai', pop(t, 0.15), 1);
  recipe(c, 440, 'karak', pop(t, 4.8), 2);
  recipe(c, 730, 'pheeki', pop(t, 5.7), 1);
}

// ---- 3

function brew(c: C, t: number) {
  const LIGHT = 0.8,
    POUR = 4.4,
    GIVE = 6.1;
  // The real 5.5 seconds, a little quicker.
  const heat =
    t < LIGHT
      ? undefined
      : t < POUR
        ? through(
            t,
            [
              [LIGHT, 0],
              [3.6, TIME.boil],
              [POUR, TIME.boil + 1.4],
            ],
            ease.linear,
          )
        : undefined;
  const cups = t > POUR + 0.6,
    gone = t > GIVE,
    there = t > GIVE + 0.45;
  const on = shelfAt(3),
    on2 = shelfAt(4);
  lookAt(c, 520, 248, 1.1, () => {
    kitchen(c, t, {
      lit: shines(t, [
        ['R', LIGHT],
        ['R', POUR],
      ]),
      pour: heat !== undefined && heat >= TIME.boil,
      pans: [
        t < POUR + 0.25
          ? {
              milk: 1,
              leaves: 1,
              sugar: 1,
              heat: heat ?? (t >= POUR ? TIME.boil + 1.4 : undefined),
            }
          : {},
      ],
      shelf: [
        undefined,
        undefined,
        undefined,
        cups && !gone ? 'chai' : undefined,
        cups ? 'chai' : undefined,
      ],
      ledge: there ? [['chai', PLACES[2] + 46]] : [],
      guests: [
        {
          place: 2,
          look: looks.girlTwo,
          order: ['chai'],
          given: there ? 1 : 0,
          patience: 0.8 - t * 0.035,
          card: 1 - between(t, 7.6, 7.8),
          lit: t > GIVE - 0.5 && t < GIVE + 0.4,
          mood: there ? 'happy' : 'plain',
          pose: there
            ? poses(t, [
                [GIVE + 0.45, stand],
                [GIVE + 0.85, oneFistUp],
              ])
            : stand,
        },
      ],
    });
    if (t > 3.6 && t < POUR + 0.2)
      ring(c, PANS[0], 366, 62, t, { flat: 0.4, color: ink.green });
    if (heat !== undefined)
      gauge(
        c,
        PANS[0],
        388,
        heat,
        TIME.boil,
        TIME.over,
        heat >= TIME.boil ? 'pour!' : 'wait',
      );
    [on, on2].forEach((to, i) => {
      const s = between(t, POUR + 0.05 + i * 0.08, POUR + 0.55 + i * 0.05);
      if (s > 0 && !cups) food(c, 'chai', fly(s, [PANS[0], 366], to, 46), 0.56);
    });
    const s = between(t, GIVE, GIVE + 0.45);
    if (s > 0 && s < 1)
      food(c, 'chai', fly(s, on, [PLACES[2] + 46, LEDGE + 1], 40), 0.6);
  });
  label(c, `${CUPS} cups in one pan`, 190, 60, {
    show: pop(t, POUR + 0.6) * (1 - between(t, 7.7, 7.9)),
    back: '#a03038',
    size: 26,
  });
}

// ---- 4

function fry(c: C, t: number) {
  const IN = 0.7,
    OUT = 3.2,
    AGAIN = 4.4,
    BIN_IT = 7.1;
  const first = t > IN + 0.1 && t < OUT + 0.1,
    second = t > AGAIN + 0.1 && t < BIN_IT + 0.1;
  const s = first
    ? through(
        t,
        [
          [IN, 0],
          [2.5, TIME.samosa],
          [OUT + 0.1, TIME.samosa + 1],
        ],
        ease.linear,
      )
    : second
      ? through(
          t,
          [
            [AGAIN, 0],
            [5.2, TIME.samosa],
            [6.4, TIME.samosaBurnt],
          ],
          ease.linear,
        )
      : undefined;
  const cooked = t > OUT + 0.6;
  lookAt(c, 370, 332, 1.3, () => {
    kitchen(c, t, {
      lit: shines(t, [
        ['A', IN],
        ['A', OUT],
        ['A', AGAIN],
        ['X', BIN_IT],
      ]),
      oil: s,
      shelf: [
        undefined,
        undefined,
        cooked ? 'samosa' : undefined,
        cooked ? 'samosa' : undefined,
      ],
      guests: [
        {
          place: 1,
          look: looks.boyTwo,
          order: ['samosa'],
          patience: 0.7,
          card: 0,
          mood: t > 6.3 ? 'oh' : 'plain',
        },
        {
          place: 2,
          look: looks.girl,
          order: ['samosa'],
          patience: 0.7,
          card: 0,
          mood: t > 6.3 ? 'oh' : 'plain',
        },
      ],
    });
    if (t > 2.5 && t < OUT + 0.1)
      ring(c, OIL, 366, 74, t, { flat: 0.4, color: ink.green });
    if (s !== undefined) {
      const word =
        s >= TIME.samosaBurnt ? 'burnt' : s >= TIME.samosa ? 'lift!' : 'wait';
      gauge(c, OIL, 390, s, TIME.samosa, TIME.samosaBurnt, word);
    }
    for (const i of [0, 1]) {
      const k = between(t, OUT + 0.05 + i * 0.06, OUT + 0.55);
      if (k > 0 && k < 1)
        food(
          c,
          'samosa',
          fly(k, [OIL - 20 + i * 40, 376], shelfAt(2 + i), 46),
          0.56,
        );
      const b = between(t, BIN_IT + 0.05 + i * 0.08, BIN_IT + 0.6);
      if (b > 0 && b < 1) {
        const [x, y] = fly(b, [OIL - 20 + i * 40, 364], [BIN, FRONT - 40], 40);
        samosa(c, x, y, '#2c1a12', 1 - 0.35 * b);
      }
      const d = between(t, IN - 0.25 + i * 0.05, IN + 0.12);
      const e = between(t, AGAIN - 0.25 + i * 0.05, AGAIN + 0.12);
      for (const f of [d, e])
        if (f > 0 && f < 1)
          samosa(
            c,
            OIL - 23 + i * 46,
            lerp(280, 362, ease.in(f)),
            samosaTone(0),
          );
    }
  });
  stamp(c, 'tick', 120, 150, pop(t, OUT + 0.6) * (1 - between(t, 4.5, 4.7)));
  label(c, 'golden', 226, 150, {
    show: pop(t, OUT + 0.7) * (1 - between(t, 4.5, 4.7)),
    back: ink.green,
    size: 26,
  });
  stamp(c, 'cross', 120, 150, pop(t, 6.4) * (1 - between(t, 7.9, 8.1)));
  label(c, 'burnt', 216, 150, {
    show: pop(t, 6.5) * (1 - between(t, 7.9, 8.1)),
    back: ink.red,
    size: 26,
  });
}

// ---- 5

function coins(c: C, t: number) {
  const MUCH = 1.6,
    ONE = 3.7,
    TWO = 5;
  const due = 100 - PRICE.paratha;
  const back = t > TWO + 0.4 ? 30 : t > ONE + 0.4 ? 20 : 0;
  const wrong = t > MUCH + 0.4 && t < 3,
    done = t > TWO + 0.4;
  const place = PLACES[2];
  lookAt(c, 480, 270, 1, () => {
    const push = wrong && t < MUCH + 0.9 ? 5 * Math.sin(t * 42) : 0;
    c.save();
    c.translate(push, 0);
    kitchen(c, t, {
      lit: shines(t, [
        ['O', MUCH],
        ['I', ONE],
        ['U', TWO],
      ]),
      ledge: [['paratha', place + 58]],
      guests: [
        {
          place: 2,
          look: looks.boyThree,
          order: ['paratha'],
          patience: (wrong || t > 3 ? 0.66 : 0.78) - t * 0.02,
          pay: { paid: 100, back, due },
          card: 1 - between(t, 7.2, 7.4),
          mood: done ? 'happy' : wrong ? 'oh' : 'plain',
          pose: done
            ? poses(t, [
                [TWO + 0.4, stand],
                [TWO + 0.8, oneFistUp],
              ])
            : stand,
        },
      ],
    });
    c.restore();
    for (const [i, from] of [
      [2, MUCH],
      [1, ONE],
      [0, TWO],
    ] as const) {
      const k = between(t, from, from + 0.45),
        home = i === 2 ? between(t, 2.4, 2.8) : 0;
      if (k <= 0 || home >= 1) continue;
      const to: Point = [place - 76 + (i === 0 ? 48 : 0), LEDGE - 8];
      const [x, y] = home
        ? fly(home, to, [CASH[i], FRONT - 18], 50)
        : fly(k, [CASH[i], FRONT - 18], to, 70);
      money(c, i, x, y, 1.05);
    }
  });
  stamp(c, 'cross', 268, 86, pop(t, MUCH + 0.5) * (1 - between(t, 3, 3.2)));
  label(c, '50 is too much', 268, 150, {
    show: pop(t, MUCH + 0.6) * (1 - between(t, 3, 3.2)),
    back: ink.red,
    size: 26,
  });
  stamp(c, 'tick', 268, 86, pop(t, TWO + 0.6));
  label(c, '20 + 10 = 30', 268, 150, {
    show: pop(t, TWO + 0.7),
    back: ink.green,
    size: 26,
  });
}

// ---- 6

function day(c: C, t: number) {
  const A = 1.1,
    B = 2.5,
    ANGRY = 3.4,
    D = 4.6;
  const calm = (done: number): Partial<Guest> =>
    t > done
      ? {
          mood: 'happy',
          card: 1 - between(t, done + 0.5, done + 0.7),
          pose: poses(t, [
            [done, stand],
            [done + 0.35, oneFistUp],
            [5.6, oneFistUp],
            [6, stand],
          ]),
        }
      : {};
  const leaves = t > ANGRY + 0.7,
    lx = lerp(PLACES[0], -80, between(t, ANGRY + 0.7, 5.6, ease.linear));
  const sums = 280 + (t > A ? 60 : 0) + (t > B ? 60 : 0) + (t > D ? 90 : 0);
  kitchen(c, t, {
    pans: [{ milk: 1, leaves: 1, sugar: 1, heat: 7 }, {}],
    ledge: [
      ...(t > A ? [['chai', PLACES[1] + 46] as const] : []),
      ...(t > B ? [['chai', PLACES[2] + 46] as const] : []),
      ...(t > D ? [['drink', PLACES[3] + 46] as const] : []),
    ],
    guests: [
      {
        place: 0,
        look: looks.boy,
        order: ['chai'],
        patience: clamp(0.34 - t * 0.1),
        card: 1 - between(t, ANGRY + 0.2, ANGRY + 0.4),
        x: lx,
        turn: leaves ? 180 : 90,
        mood: 'angry',
        pose: leaves
          ? walk(steps(lx - PLACES[0], 336))
          : t > ANGRY
            ? sad
            : handsOnHips,
      },
      {
        place: 1,
        look: looks.girl,
        order: ['chai'],
        given: t > A ? 1 : 0,
        patience: 0.9 - t * 0.03,
        ...calm(A),
      },
      {
        place: 2,
        look: looks.boyTwo,
        order: ['chai'],
        given: t > B ? 1 : 0,
        patience: 0.85 - t * 0.03,
        ...calm(B),
      },
      {
        place: 3,
        look: looks.girlThree,
        order: ['drink'],
        given: t > D ? 1 : 0,
        patience: 0.95 - t * 0.03,
        ...calm(D),
      },
    ],
  });
  for (const [when, i] of [
    [A, 1],
    [B, 2],
    [D, 3],
  ] as const)
    shoutOut(
      c,
      'tip +10',
      PLACES[i] + 88,
      196 - 36 * between(t, when, when + 1.1),
      pop(t, when) * (1 - between(t, when + 1, when + 1.3)),
      ink.yellow,
      36,
    );
  stamp(
    c,
    'cross',
    PLACES[0],
    76,
    pop(t, ANGRY + 0.4) * (1 - between(t, 5.1, 5.3)),
  );
  // The money and the clock, big: this is what counts.
  const show = pop(t, 0.2),
    won = t > 5.8;
  at(c, 480, 452, { size: show }, () => {
    box(c, -262, -50, 524, 104, 18, 'rgba(12,16,44,.35)');
    box(c, -262, -54, 524, 104, 18, '#7a2418', '#f3cf7a', 4);
    timer(c, -208, -2, 32, 1 - Math.min(t, 5.8) / 7.4, ink.green);
    const k = clamp(sums / GOAL);
    text(c, `Rs ${sums} of ${GOAL}`, 26, -26, { size: 34, color: '#ffe7b0' });
    box(c, -150, 2, 390, 28, 14, '#3f110b', '#f3cf7a', 2);
    box(c, -146, 6, 382 * k, 20, 10, k >= 1 ? ink.green : '#ffc94a');
  });
  stamp(c, 'tick', 742, 418, pop(t, 5.8), 40);
  label(c, 'Monday is done. On to Tuesday!', 480, 366, {
    show: pop(t, 6),
    back: ink.green,
    size: 28,
  });
  if (won) confetti(c, t, 5.8);
}

const tutorial: Tutorial = {
  id: 'chairush',
  theme: { back: '#5a2418', main: '#c0503f', accent: '#f3cf7a' },
  steps: [
    {
      title: 'Read the card over the guest',
      text: 'It shows the order and, in the bar, how long they wait. D takes a cold drink. The number on the card hands it over.',
      seconds: 7.4,
      keys: [
        { key: 'D', down: [[2.7, 3]] },
        { key: '2', down: [[4.3, 4.6]] },
      ],
      draw: order,
    },
    {
      title: 'Fill the pan for chai',
      text: 'Q milk, W leaves, E sugar. Two spoons of leaves make KARAK. You can also click the things on the counter.',
      seconds: 8,
      keys: [
        { key: 'Q', down: [[FILL.q, FILL.q + 0.3]] },
        { key: 'W', down: [[FILL.w, FILL.w + 0.3]] },
        { key: 'E', down: [[FILL.e, FILL.e + 0.3]] },
      ],
      draw: mixture,
    },
    {
      title: 'Light it, then pour',
      text: 'R lights the flame. When the pot says “pour!”, press R again and serve. The second pan has the key T.',
      seconds: 8.2,
      keys: [
        {
          key: 'R',
          down: [
            [0.8, 1.1],
            [4.4, 4.7],
          ],
        },
        { key: '3', down: [[6.1, 6.4]] },
      ],
      draw: brew,
    },
    {
      title: 'Golden, not burnt',
      text: 'A fries two samosas. A lifts them out while the label is green. Too late? X throws them away. S bakes a paratha: turn it once.',
      seconds: 8.6,
      keys: [
        {
          key: 'A',
          down: [
            [0.7, 1],
            [3.2, 3.5],
            [4.4, 4.7],
          ],
        },
        { key: 'X', down: [[7.1, 7.4]] },
      ],
      draw: fry,
    },
    {
      title: 'Give the exact change',
      text: 'The card says how much they get back. U, I, O, P give 10, 20, 50, 100. Too much, and you count again from zero.',
      seconds: 7.8,
      keys: [
        { key: 'U', down: [[5, 5.3]] },
        { key: 'I', down: [[3.7, 4]] },
        { key: 'O', down: [[1.6, 1.9]] },
      ],
      draw: coins,
    },
    {
      title: 'Earn the goal of the day',
      text: 'Quick service brings a tip. Who waits too long walks away. Reach the goal before the counter closes, and the next day begins.',
      seconds: 8.4,
      draw: day,
    },
  ],
};
export default tutorial;
