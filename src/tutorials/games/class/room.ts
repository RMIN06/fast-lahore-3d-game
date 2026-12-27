import {
  at,
  between,
  box,
  camera,
  chance,
  change,
  circle,
  clear,
  ink,
  line,
  looks,
  oval,
  person,
  poses,
  shade,
  shadow,
  shape,
  sit,
  stand,
  text,
} from '../../kit';
import type { C, Camera, Joints, Look, Mood, Point, Spot } from '../../kit';

// The classroom of the classroom games, seen from the player's chair: board and
// teacher at the front, the others with their backs to us. Metres as in the
// games: the front wall is z = 0, the class sits at z > 0. The panels of
// ClassHud.tsx are drawn here, too, so that one knows them again.

export const EYE: Spot = [0, 1.42, 6.3];
const HIGH = 3.1,
  WIDE = 5,
  WALL = '#b8b0a2',
  LOW = '#75615a',
  WOOD = '#a5673f';

/** The eyes on the chair, turned by degrees: right and up are positive. */
export const seat = (yaw = 0, pitch = -5, wide = 64): Camera => {
  const a = (yaw * Math.PI) / 180,
    b = (pitch * Math.PI) / 180;
  return camera(
    EYE,
    [
      EYE[0] + Math.sin(a) * 5,
      EYE[1] + Math.tan(b) * 5,
      EYE[2] - Math.cos(a) * 5,
    ],
    wide,
  );
};
/** Something flat on the front wall: 100 px are a metre there. */
function onWall(c: C, cam: Camera, x: number, y: number, draw: () => void) {
  const [ox, oy] = cam.at(x, y, 0),
    [ax, ay] = cam.at(x + 1, y, 0),
    [bx, by] = cam.at(x, y - 1, 0);
  c.save();
  c.transform(
    (ax - ox) / 100,
    (ay - oy) / 100,
    (bx - ox) / 100,
    (by - oy) / 100,
    ox,
    oy,
  );
  draw();
  c.restore();
}
const wall = (
  c: C,
  cam: Camera,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  color: string,
) =>
  cam.fill(
    c,
    [
      [x0, y0, 0],
      [x1, y0, 0],
      [x1, y1, 0],
      [x0, y1, 0],
    ],
    color,
  );

const LINES = [
  'Lecture 7: Loops',
  'for (i = 0; i < n; i++)',
  '   sum = sum + i;',
] as const;

/** Walls, floor, windows, board. `lit` 0 dark lesson .. 1 day. */
export function classroom(c: C, cam: Camera, wrote = 1) {
  c.fillStyle = shade(WALL, 0.1);
  c.fillRect(0, 0, 960, 540);
  // Ceiling with its panels and lamps.
  cam.fill(
    c,
    [
      [-WIDE, HIGH, 0],
      [WIDE, HIGH, 0],
      [WIDE, HIGH, 8],
      [-WIDE, HIGH, 8],
    ],
    '#e6e1d5',
  );
  for (let z = 1; z < 6; z += 1)
    cam.stripe(c, [-WIDE, HIGH, z], [WIDE, HIGH, z], '#cbc4b5', 0.03);
  for (let x = -4; x < 5; x += 1)
    cam.stripe(c, [x, HIGH, 0], [x, HIGH, 5.6], '#cbc4b5', 0.03);
  for (const x of [-2.5, 2.5])
    cam.stripe(c, [x - 0.6, HIGH, 1.5], [x + 0.6, HIGH, 1.5], '#fffdf0', 0.5);
  // Floor: light tiles between dark lines.
  cam.fill(
    c,
    [
      [-WIDE, 0, 0],
      [WIDE, 0, 0],
      [WIDE, 0, 6.2],
      [-WIDE, 0, 6.2],
    ],
    '#a8a195',
  );
  for (let z = 0.6; z < 6; z += 1.2)
    cam.stripe(c, [-WIDE, 0, z], [WIDE, 0, z], '#7d766c', 0.045);
  for (let x = -4.8; x < 5; x += 1.2)
    cam.stripe(c, [x, 0, 0], [x, 0, 5.8], '#7d766c', 0.045);
  // Side walls, then the front.
  for (const s of [-1, 1])
    for (const [y0, y1, color] of [
      [0, 1.15, shade(LOW, -0.16)],
      [1.15, HIGH, shade(WALL, -0.14)],
    ] as const)
      cam.fill(
        c,
        [
          [s * WIDE, y0, 0],
          [s * WIDE, y0, 6.2],
          [s * WIDE, y1, 6.2],
          [s * WIDE, y1, 0],
        ],
        color,
      );
  wall(c, cam, -WIDE, WIDE, 1.15, HIGH, WALL);
  wall(c, cam, -WIDE, WIDE, 0, 1.15, LOW);
  wall(c, cam, -WIDE, WIDE, 0, 0.1, shade(LOW, -0.35));
  // Arched windows with a blind.
  for (const x of [-3.7, 3.7])
    onWall(c, cam, x, 1.1, () => {
      c.beginPath();
      c.moveTo(-62, 0);
      c.lineTo(-62, -100);
      c.arc(0, -100, 62, Math.PI, 0);
      c.lineTo(62, 0);
      c.closePath();
      c.fillStyle = '#cfe6e4';
      c.fill();
      c.lineWidth = 7;
      c.strokeStyle = '#3b2f2b';
      c.stroke();
      c.lineWidth = 3.5;
      c.beginPath();
      for (const a of [-150, -120, -90, -60, -30]) {
        const r = (a * Math.PI) / 180;
        c.moveTo(Math.cos(r) * 20, -100 + Math.sin(r) * 20);
        c.lineTo(Math.cos(r) * 60, -100 + Math.sin(r) * 60);
      }
      c.moveTo(20, -100);
      c.arc(0, -100, 20, 0, Math.PI, true);
      c.moveTo(0, -40);
      c.lineTo(0, 0);
      c.stroke();
      box(c, -60, -102, 120, 62, 0, '#e9dfc4', shade('#e9dfc4', -0.2), 2);
    });
  // The white board.
  wall(c, cam, -2.24, 2.24, 0.93, 2.27, '#6e737c');
  wall(c, cam, -2.2, 2.2, 0.97, 2.23, '#f6f8f7');
  wall(c, cam, -0.7, 0.9, 0.88, 0.94, '#8c929c');
  LINES.forEach((words, i) => {
    onWall(c, cam, -2.05, 1.99 - i * 0.34, () => {
      const k = i < 2 ? 1 : wrote;
      if (k < 1) {
        c.beginPath();
        c.rect(-5, -30, 260 * k, 60);
        c.clip();
      }
      text(c, words, 0, 0, {
        size: i ? 24 : 27,
        color: i ? '#2a2f3d' : '#2b4fae',
        align: 'left',
        weight: 600,
      });
    });
  });
}

/** Teacher at the board: `round` 0 writes with the back to us .. 1 looks at us. */
export function teacher(
  c: C,
  cam: Camera,
  how: {
    x: number;
    t: number;
    round?: number;
    /** 1 the marker moves .. 0 the arm hangs. */
    writes?: number;
    mood?: Mood;
    z?: number;
    look?: Look;
  },
): Joints {
  const { x, t, round = 0, writes = 1, mood = 'plain', z = 0.55 } = how;
  const [px, py] = cam.at(x, 0, z);
  const busy = Math.sin(t * 9) * 4 * writes,
    k = Math.min(writes, 1 - Math.min(1, round * 1.8));
  return person(c, {
    x: px,
    y: py,
    h: 1.78 * cam.px(x, 0.9, z),
    look: how.look ?? SIR,
    turn: 270 - 180 * round,
    mood,
    t,
    pose: poses(k, [
      [0, change(stand, { armR: [6, 10, 30], armL: [4, 10, 24] })],
      [
        1,
        change(stand, {
          head: -8,
          armR: [112 + busy, 34, 34 + busy * 1.5],
          armL: [4, 10, 20],
        }),
      ],
    ]),
  });
}
export const SIR: Look = {
  wear: 'shirt',
  top: '#8fa9ba',
  bottom: '#5d7382',
  skin: looks.teacher.skin,
  beard: true,
  glasses: true,
};

export const writing = change(sit, {
  lean: 30,
  head: 34,
  armR: [66, 10, 40],
  armL: [58, 10, 48],
});
export const stiff = change(sit, { lean: -2, head: -10 });
/** A desk of the class with its back edge towards us. */
export function desk(c: C, cam: Camera, x: number, z: number, wide = 0.5) {
  const y = 0.74,
    back = z - 0.42;
  for (const s of [-1, 1]) {
    const [ax, ay] = cam.at(x + s * (wide - 0.05), y, z),
      [bx, by] = cam.at(x + s * (wide - 0.05), 0, z);
    line(c, ax, ay, bx, by, '#6d727d', 0.035 * cam.px(x, y, z));
  }
  cam.fill(
    c,
    [
      [x - wide, y, back],
      [x + wide, y, back],
      [x + wide, y, z],
      [x - wide, y, z],
    ],
    shade(WOOD, 0.18),
  );
  cam.fill(
    c,
    [
      [x - wide, y, z],
      [x + wide, y, z],
      [x + wide, y - 0.07, z],
      [x - wide, y - 0.07, z],
    ],
    shade(WOOD, -0.18),
  );
}
/** Somebody on a chair, seen from behind, with the desk in front. */
export function pupil(
  c: C,
  cam: Camera,
  x: number,
  z: number,
  look: Look,
  t: number,
  how: { pose?: typeof sit; turn?: number; mood?: Mood; desk?: boolean } = {},
): Joints {
  const px = cam.px(x, 0.5, z),
    [hx, hy] = cam.at(x, 0.5, z);
  if (how.desk !== false) desk(c, cam, x, z - 0.42);
  const j = person(c, {
    x: hx,
    y: hy,
    hip: [hx, hy],
    h: 1.7 * px,
    look,
    turn: how.turn ?? 270,
    pose: how.pose ?? writing,
    mood: how.mood ?? 'plain',
    t: t + x * 3,
    noShadow: true,
  });
  // The blue chair.
  const b = z + 0.2;
  for (const s of [-1, 1]) {
    const [ax, ay] = cam.at(x + s * 0.19, 0.86, b),
      [bx, by] = cam.at(x + s * 0.22, 0, b);
    line(c, ax, ay, bx, by, '#4b515e', 0.04 * px);
    line(c, ax, ay, bx, by, '#a3a9b5', 0.024 * px);
  }
  const [lx, ly] = cam.at(x - 0.23, 0.88, b),
    w = 0.46 * cam.px(x, 0.7, b);
  box(c, lx, ly, w, w * 0.62, w * 0.12, '#2f56b8', '#1c2c66', 2.4);
  box(c, lx + w * 0.08, ly + w * 0.07, w * 0.84, w * 0.09, w * 0.04, '#5f83d8');
  return j;
}
/** The usual class: the girls at the left, the boys at the right. */
export const FAR_ROW: readonly (readonly [number, Look])[] = [
  [-2.45, looks.girl],
  [-1.3, looks.girlTwo],
  [1.35, looks.boy],
  [2.5, looks.boyTwo],
];
export const NEAR_ROW: readonly (readonly [number, Look])[] = [
  [-1.06, looks.girlThree],
  [1.06, looks.boyThree],
];

/** A waste paper bin with some old papers round it. */
export function bin(c: C, cam: Camera, x: number, z: number, full = 0) {
  const px = cam.px(x, 0.2, z),
    [bx, by] = cam.at(x, 0, z),
    [, ty] = cam.at(x, 0.42, z),
    r = 0.22 * px;
  shadow(c, bx, by, r * 1.35, r * 0.4);
  for (const [a, b] of [
    [-0.42, 0.16],
    [0.36, 0.3],
    [0.5, -0.1],
  ] as const) {
    const [qx, qy] = cam.at(x + a, 0.04, z + b);
    circle(c, qx, qy, 0.05 * px, '#f7f2e4', ink.dark, 1.4);
  }
  c.beginPath();
  c.moveTo(bx - r, ty);
  c.lineTo(bx - r * 0.76, by);
  c.quadraticCurveTo(bx, by + r * 0.34, bx + r * 0.76, by);
  c.lineTo(bx + r, ty);
  c.closePath();
  c.fillStyle = '#56748c';
  c.fill();
  c.lineWidth = 2.6;
  c.strokeStyle = ink.dark;
  c.stroke();
  oval(c, bx, ty, r, r * 0.3, '#2c4053', ink.dark, 2.6);
  if (full > 0)
    circle(
      c,
      bx + r * 0.1,
      ty - r * 0.05,
      r * 0.36 * full,
      '#f7f2e4',
      ink.dark,
      2,
    );
}

// ---- the screen of these games

const PANEL = '#111738';
/** The small panel with the clock and the numbers, upper left. */
export function slip(
  c: C,
  clock: { left: number; of: number; words: string } | undefined,
  rows: readonly (readonly [name: string, value: string, hot?: boolean])[],
  hop = 0,
) {
  const h = (clock ? 52 : 10) + rows.length * 28 + 8,
    late = clock !== undefined && clock.left < 10;
  at(c, 16, 16, {}, () => {
    box(c, 0, 3, 188, h, 11, 'rgba(8,10,30,.35)');
    box(c, 0, 0, 188, h, 11, PANEL, '#5a68b8', 2);
    if (clock) {
      at(c, 14, 25, { size: 1 + 0.25 * hop }, () =>
        text(c, String(Math.max(0, Math.ceil(clock.left))), 0, 0, {
          size: 32,
          align: 'left',
          color: late ? '#ffc978' : ink.white,
        }),
      );
      text(c, clock.words, 58, 27, {
        size: 18,
        align: 'left',
        color: '#b9bfdd',
        weight: 600,
      });
      box(c, 12, 44, 164, 5, 2.5, '#2b3569');
      const k = Math.max(0, Math.min(1, clock.left / clock.of));
      if (k > 0) box(c, 12, 44, 164 * k, 5, 2.5, late ? '#ffc978' : '#4fc4cf');
    }
    rows.forEach(([name, value, hot], i) => {
      const y = (clock ? 70 : 26) + i * 28;
      text(c, name, 14, y, {
        size: 18,
        align: 'left',
        color: '#b9bfdd',
        weight: 600,
      });
      // Circles are drawn: the font has no sign for them.
      if (/^[●○]+$/.test(value)) {
        const color = hot ? '#ff9d86' : ink.white;
        [...value]
          .reverse()
          .forEach((sign, n) =>
            circle(
              c,
              169 - n * 18,
              y,
              6,
              sign === '●' ? color : PANEL,
              color,
              2,
            ),
          );
        return;
      }
      text(c, value, 176, y, {
        size: 21,
        align: 'right',
        color: hot ? '#ff9d86' : ink.white,
      });
    });
  });
}
/** The bars in the middle above: "Noticed", "Power". */
export function bars(
  c: C,
  all: readonly (readonly [words: string, value: number, color?: string])[],
) {
  all.forEach(([words, value, color], i) => {
    const y = 14 + i * 40,
      k = Math.max(0, Math.min(1, value));
    box(c, 326, y + 3, 308, 32, 9, 'rgba(8,10,30,.35)');
    box(c, 326, y, 308, 32, 9, PANEL, '#5a68b8', 2);
    if (k > 0.01)
      box(
        c,
        329,
        y + 3,
        302 * k,
        26,
        7,
        color ?? (k > 0.6 ? '#ee5a45' : '#f0b34a'),
      );
    text(c, words, 480, y + 17, {
      size: 19,
      color: ink.white,
      edge: '#0a0e2a',
    });
  });
}
/** The red edge: somebody is looking at you. */
export function watched(c: C, k: number) {
  if (k <= 0) return;
  const g = c.createRadialGradient(480, 250, 300, 480, 250, 640);
  g.addColorStop(0, 'rgba(179,38,30,0)');
  g.addColorStop(1, clear('#b3261e', 0.85 * k));
  c.fillStyle = g;
  c.fillRect(-40, -40, 1040, 620);
}
/** The picture closes for a moment between two tries. */
export function blinkOut(c: C, t: number, when: number) {
  const k = Math.min(
    between(t, when - 0.25, when),
    1 - between(t, when + 0.05, when + 0.35),
  );
  if (k <= 0) return;
  c.fillStyle = `rgba(13,16,38,${k})`;
  c.fillRect(-40, -40, 1040, 620);
}
/** Red eyes' way: from the head of the teacher to you. */
export function gaze(c: C, from: Point, k: number) {
  if (k <= 0) return;
  c.save();
  c.globalAlpha *= k;
  const g = c.createLinearGradient(0, from[1], 0, 540);
  g.addColorStop(0, 'rgba(255,214,120,.55)');
  g.addColorStop(1, 'rgba(255,214,120,.05)');
  c.beginPath();
  c.moveTo(from[0] - 6, from[1]);
  c.lineTo(from[0] + 6, from[1]);
  c.lineTo(760, 560);
  c.lineTo(200, 560);
  c.closePath();
  c.fillStyle = g;
  c.fill();
  c.restore();
}
/** Sheets of paper that fly about after a bump. */
export function sheets(c: C, x: number, y: number, s: number, r = 150) {
  if (s <= 0 || s > 1.6) return;
  for (let i = 0; i < 9; i += 1) {
    const a = chance(i + 2) * Math.PI * 2,
      far = r * Math.min(1, s * 2) * (0.5 + 0.6 * chance(i + 30));
    at(
      c,
      x + Math.cos(a) * far,
      y - 70 + Math.sin(a) * far * 0.6 + 190 * s * s,
      { turn: s * 200 * (chance(i + 9) - 0.5) + i * 50, alpha: 1.6 - s },
      () => {
        shape(
          c,
          [
            [-13, -17],
            [13, -17],
            [13, 17],
            [-13, 17],
          ],
          '#fffdf4',
          ink.dark,
          1.8,
        );
        for (const q of [-8, -1, 6]) line(c, -8, q, 8, q, '#b4bdd6', 2);
      },
    );
  }
}
