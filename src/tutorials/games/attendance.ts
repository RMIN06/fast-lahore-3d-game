import {
  at,
  between,
  box,
  camera,
  change,
  circle,
  clear,
  confetti,
  during,
  dust,
  ease,
  glow,
  ink,
  kneel,
  label,
  lerp,
  line,
  looks,
  loop,
  onPhone,
  oval,
  person,
  phone,
  poses,
  pop,
  reachUp,
  ring,
  run,
  shade,
  shake,
  shape,
  speech,
  stamp,
  stand,
  text,
  through,
  upper,
  walk,
} from '../kit';
import type { C, Look, Mood, Pose } from '../kit';
import type { Tutorial } from '../types';
import {
  FAR_ROW,
  NEAR_ROW,
  SIR,
  blinkOut,
  classroom,
  pupil,
  seat,
  sheets,
  slip,
  stiff,
  teacher,
  writing,
} from './class/room';

// Attendance rush (src/minigames/classroom/attendance.ts): the register is read
// in a room far away. Speeds, the wet floor and the door as there: 5.4 m/s with
// Shift, 2 without it, and from 3 on the shoes lose a wet floor.

const RUN = 5.4,
  SIDE = 1.9,
  HIGH = 3,
  WALL = '#cdc6b8',
  LOW = '#7a5f55',
  ARROW = '#ffc978',
  /** On a light floor the arrows need more colour than in the game. */
  PATH = '#ffab2e';
/** Behind the runner, who is at 0, 0, 0; the corridor goes to -z. */
const cam = camera([0.3, 2.2, 6.2], [0, 1.02, -3], 58);

const across = (z: number, x0: number, x1: number, y0: number, y1: number) =>
  [
    [x0, y0, z],
    [x1, y0, z],
    [x1, y1, z],
    [x0, y1, z],
  ] as const;
const along = (x: number, z0: number, z1: number, y0: number, y1: number) =>
  [
    [x, y0, z0],
    [x, y0, z1],
    [x, y1, z1],
    [x, y1, z0],
  ] as const;

/** The corridor after `s` metres. `end`: metres from the start to its last wall. */
function corridor(c: C, s: number, end = 400) {
  const back = -Math.min(44, end - s);
  c.fillStyle = WALL;
  c.fillRect(0, 0, 960, 540);
  cam.fill(
    c,
    [
      [-SIDE, HIGH, back],
      [SIDE, HIGH, back],
      [SIDE, HIGH, 6],
      [-SIDE, HIGH, 6],
    ],
    '#e9e4d8',
  );
  cam.fill(
    c,
    [
      [-SIDE, 0, back],
      [SIDE, 0, back],
      [SIDE, 0, 6],
      [-SIDE, 0, 6],
    ],
    '#bdb6a8',
  );
  for (const x of [-SIDE, SIDE]) {
    cam.fill(c, along(x, back, 6, 0, 1.2), shade(LOW, x < 0 ? -0.06 : 0.06));
    cam.fill(c, along(x, back, 6, 1.2, HIGH), shade(WALL, x < 0 ? -0.1 : 0.06));
    cam.fill(c, along(x, back, 6, 0, 0.1), shade(LOW, -0.4));
  }
  // The far end: light from a big window.
  cam.fill(c, across(back, -SIDE, SIDE, 0, HIGH), shade(WALL, -0.05));
  cam.fill(c, across(back, -SIDE, SIDE, 0, 1.2), LOW);
  if (end > 300) cam.fill(c, across(back, -0.9, 0.9, 0.9, 2.5), '#f3fbf4');
  // Everything that goes by, the farthest first.
  for (let k = Math.floor((s - back) / 3); k > (s - 6) / 3; k -= 1) {
    const z = s - k * 3;
    if (z < back || z > 5.6) continue;
    cam.stripe(c, [-SIDE, 0, z], [SIDE, 0, z], '#6f685e', 0.07);
    cam.stripe(c, [0, 0, z - 1.5], [SIDE * 0.55, 0, z], '#6f685e', 0.06);
    cam.stripe(c, [0, 0, z - 1.5], [-SIDE * 0.55, 0, z], '#6f685e', 0.06);
    cam.fill(
      c,
      [
        [-0.55, HIGH - 0.01, z - 0.4],
        [0.55, HIGH - 0.01, z - 0.4],
        [0.55, HIGH - 0.01, z + 0.4],
        [-0.55, HIGH - 0.01, z + 0.4],
      ],
      '#fffef4',
    );
    if (z - 1.2 < back) continue;
    const x = k % 2 ? SIDE - 0.01 : -SIDE + 0.01;
    if (k % 4 < 2) {
      cam.fill(c, along(x, z - 1.15, z + 0.05, 0, 2.2), '#4a2b20');
      cam.fill(c, along(x, z - 1.08, z - 0.03, 0.02, 2.12), '#a4603a');
      cam.fill(c, along(x, z - 0.72, z - 0.38, 1.15, 1.9), '#33404f');
      cam.fill(c, along(x, z - 1.02, z - 0.08, 0.06, 0.34), '#aeb6be');
    } else {
      cam.fill(c, along(x, z - 1.5, z, 1.3, 2.2), '#7a4a2e');
      cam.fill(c, along(x, z - 1.44, z - 0.06, 1.35, 2.15), '#2f6b52');
      for (const [a, b] of [
        [0.18, 1.5],
        [0.62, 1.7],
        [1.02, 1.48],
      ] as const)
        cam.fill(c, along(x, z - a - 0.28, z - a, b, b + 0.36), '#fdf6e2');
    }
  }
}
/** The yellow arrows on the floor; they end `last` metres from the start. */
function arrows(c: C, s: number, t: number, last = 999, show = 1) {
  if (show <= 0) return;
  c.save();
  c.globalAlpha *= show;
  for (let i = 12; i >= 0; i -= 1) {
    const far = 0.9 + i * 1.5 + loop(t * 0.6 - s, 1.5);
    if (s + far > last) continue;
    const v = (x: number, z: number) => [x, 0.03, -far - z] as const;
    const left: (readonly [number, number, number])[] = [
      v(-0.42, -0.16),
      v(0, 0.34),
      v(0.42, -0.16),
      v(0.42, -0.42),
      v(0, 0.08),
      v(-0.42, -0.42),
    ];
    cam.fill(c, left, i < 11 ? PATH : clear(PATH, 0.5));
  }
  c.restore();
}

const YOU: Look = looks.you;
const folder = (h: number) => (c: C) =>
  at(c, h * 0.03, 0, { turn: -90 }, () => {
    box(c, -h * 0.075, -h * 0.1, h * 0.15, h * 0.2, 3, '#f4f2ea', ink.dark, 2);
    box(c, -h * 0.065, -h * 0.1, h * 0.15, h * 0.2, 3, '#1f8a64', ink.dark, 2);
  });
/** You from behind (or from any side), `x` and `z` in metres. */
function you(
  c: C,
  t: number,
  pose: Pose,
  how: { x?: number; z?: number; turn?: number; mood?: Mood } = {},
) {
  const { x = 0, z = 0 } = how,
    [px, py] = cam.at(x, 0, z),
    h = 1.75 * cam.px(x, 0.9, z);
  return person(c, {
    x: px,
    y: py,
    h,
    look: YOU,
    turn: how.turn ?? 270,
    mood: how.mood ?? 'oh',
    pose,
    t,
    inLeft: folder(h),
  });
}
/** Quick short steps, as he runs in the game: a pair of them is 2.1 m. */
const legs = (s: number) => run(loop(s, 2.1));
/** Somebody who comes towards us; `aside` 0..1 has gone to the wall. */
function passer(
  c: C,
  t: number,
  look: Look,
  x: number,
  z: number,
  how: { pose?: Pose; mood?: Mood; turn?: number } = {},
) {
  if (z > 4 || z < -40) return undefined;
  const [px, py] = cam.at(x, 0, z);
  return person(c, {
    x: px,
    y: py,
    h: 1.72 * cam.px(x, 0.9, z),
    look,
    turn: how.turn ?? 90,
    mood: how.mood ?? 'happy',
    pose: how.pose ?? walk(loop(t, 1.1)),
    t,
  });
}

const NAMES = ['Hira', 'Omar', 'Noor', 'Saad', 'Rida', 'You', 'Zara', 'Umer'];
const MINE = 5;
/** Zain's film on your phone: board, teacher, and the register under it. */
function film(
  c: C,
  x: number,
  y: number,
  w: number,
  how: { now: number; t: number; note?: string; hot?: boolean; turn?: number },
) {
  const { now, t } = how,
    mine = now >= MINE;
  phone(c, x, y, w, {
    turn: how.turn ?? 0,
    screen: () =>
      at(c, 0, 0, { size: w / 300 }, () => {
        c.translate(-150, -300);
        c.fillStyle = '#10142e';
        c.fillRect(0, 0, 300, 600);
        c.save();
        c.beginPath();
        c.rect(0, 0, 300, 256);
        c.clip();
        at(c, 150, 140, { turn: Math.sin(t * 2.2) * 2 }, () => {
          c.translate(-150, -140);
          c.fillStyle = '#c9c3b5';
          c.fillRect(-30, -30, 360, 340);
          c.fillStyle = '#8d8272';
          c.fillRect(-30, 178, 360, 130);
          box(c, 20, 66, 158, 90, 3, '#f5f6f4', '#6e737c', 3);
          for (let i = 0; i < 4; i += 1)
            line(
              c,
              34,
              84 + i * 18,
              96 + ((i * 37) % 62),
              84 + i * 18,
              '#3a56a8',
              4,
            );
          person(c, {
            x: 226,
            y: 286,
            h: 236,
            look: SIR,
            turn: 100,
            pose: change(stand, {
              head: 26,
              armR: [46, 6, 70],
              armL: [44, 6, 74],
            }),
            t,
          });
          box(c, 196, 150, 60, 40, 4, '#7b2b2b', '#33121a', 3);
        });
        for (const [a, b, r, color] of [
          [34, 246, 38, '#211a17'],
          [128, 262, 42, '#2a211c'],
        ] as const)
          oval(c, a, b, r * 0.85, r, color);
        c.restore();
        c.fillStyle = 'rgba(8,10,24,.78)';
        c.fillRect(0, 0, 300, 50);
        circle(c, 26, 27, 8, t % 1 < 0.6 ? '#ff5b4d' : '#7a2a2a');
        text(c, 'Zain films', 46, 28, {
          size: 30,
          align: 'left',
          color: ink.white,
        });
        const first = Math.max(0, Math.min(now - 1, NAMES.length - 4));
        for (let i = 0; i < 4; i += 1) {
          const n = first + i,
            top = 268 + i * 60,
            me = n === MINE;
          if (n === now)
            box(c, 14, top, 272, 54, 10, me ? '#ff5b4d' : '#3247a0');
          text(c, NAMES[n]!, 34, top + 29, {
            size: 36,
            align: 'left',
            color: me && n !== now ? ARROW : ink.white,
          });
          if (n < now) {
            c.beginPath();
            c.moveTo(236, top + 28);
            c.lineTo(246, top + 40);
            c.lineTo(266, top + 14);
            c.lineWidth = 7;
            c.strokeStyle = '#7fe3a4';
            c.stroke();
          }
        }
        box(c, 14, 516, 272, 66, 14, how.hot || mine ? '#ff5b4d' : ARROW);
        text(
          c,
          how.note ?? (mine ? 'Your name!' : `${MINE - now} to you`),
          150,
          550,
          { size: 40, color: '#14162b' },
        );
      }),
  });
}
const panel = (c: C, left: number, metres: number, hop = 0) =>
  slip(
    c,
    { left, of: 40, words: 'to your name' },
    [['To go', `${Math.max(0, Math.round(metres))} m`]],
    hop,
  );

// ---- 1

function late(c: C, t: number) {
  const off = 4.9;
  corridor(c, 0);
  arrows(c, 0, t, 999, between(t, off - 0.3, off));
  const s = Math.max(0, t - off - 0.25) * RUN;
  const now = Math.min(
    MINE - 1,
    Math.floor(between(t, 0.4, 4.4, ease.linear) * 4),
  );
  const j = you(
    c,
    t,
    t < off
      ? poses(t, [
          [0, onPhone],
          [4.2, onPhone],
          [off, change(stand, { lean: 10 })],
        ])
      : t < off + 0.25
        ? change(stand, { lean: 12 })
        : legs(s),
    {
      x: lerp(-0.95, 0, between(t, off, off + 1)),
      z: 0.7 - s,
      turn:
        t < off - 0.3 ? 55 : lerp(55, -90, between(t, off - 0.3, off + 0.15)),
      mood: t > 3 ? 'oh' : 'plain',
    },
  );
  if (t > off && t < off + 1) dust(c, 330, 470, between(t, off, off + 0.8), 60);
  speech(c, 'Wrong room!', j.head[0], j.head[1] - 14, {
    show: during(t, 0.5, 2.6, 0.25),
    up: 22,
    size: 26,
  });
  film(c, 706, 286, 222, {
    now,
    t,
    ...(now === MINE - 1 ? { note: 'You are next', hot: true } : {}),
  });
}

// ---- 2

const DOOR = 32;
function follow(c: C, t: number) {
  const s = through(
    t,
    [
      [0.5, 0],
      [0.9, 1.2],
      [6.2, 1.2 + 5.3 * RUN],
    ],
    ease.linear,
  );
  corridor(c, s);
  // Your room, with the light on.
  const z = s - DOOR,
    [dx, dy] = cam.at(SIDE, 1.1, z - 0.6);
  cam.fill(c, along(SIDE - 0.02, z - 1.35, z + 0.15, 0, 2.35), '#4a2b20');
  cam.fill(c, along(SIDE - 0.03, z - 1.25, z + 0.05, 0.02, 2.25), '#fff2bf');
  glow(c, dx, dy, 1.5 * cam.px(SIDE, 1, z), '#ffe08a', 0.5);
  // Its light falls on the floor.
  cam.fill(
    c,
    [
      [SIDE, 0.02, z - 1.25],
      [SIDE, 0.02, z + 0.05],
      [0.1, 0.02, z + 0.75],
      [0.1, 0.02, z - 1.5],
    ],
    'rgba(255,232,150,.6)',
  );
  arrows(c, s, t, DOOR - 0.6);
  const moves = t > 0.5 && t < 6.2;
  you(c, t, moves ? legs(s) : change(stand, { lean: 6 }), {
    x: -0.55 * between(t, 0.5, 1.2),
    turn: lerp(270, 330, between(t, 6.1, 6.5)),
    mood: 'happy',
  });
  panel(c, 24 - t, DOOR - s);
  const near = between(s, 14, 22);
  ring(c, dx, dy, 0.95 * cam.px(SIDE, 1, z), t, { flat: 1.25, show: near });
  const [, top] = cam.at(SIDE, 2.5, z);
  label(c, 'Your room', Math.min(840, dx), Math.max(130, top - 26), {
    show: pop(s, 16),
    back: '#9a5a1e',
    size: 24,
  });
  stamp(c, 'tick', 480, 130, pop(t, 6.3), 44);
}

// ---- 3

function people(c: C, t: number) {
  const hit = 1.9;
  const [sx, sy] = shake(t, hit, 9);
  c.translate(sx, sy);
  const first = t < 3.7;
  const s = first
    ? through(
        t,
        [
          [0, 0],
          [hit, hit * RUN],
          [hit + 0.8, hit * RUN + 1.6],
          [3.7, hit * RUN + 6],
        ],
        ease.linear,
      )
    : 100 + (t - 3.7) * RUN;
  corridor(c, s);
  arrows(c, s, t);
  // Metres before us; everybody walks towards us.
  const ahead = (when: number) => (t - when) * (RUN + 1.2) - 0.45;
  if (first) {
    const gone = Math.max(0, t - hit);
    const z = gone > 0 ? -0.45 + gone * 1.6 : ahead(hit),
      x = 0.2 + 0.85 * between(gone, 0, 0.45, ease.out);
    const oye = () =>
      passer(c, t, looks.boy, x, z, {
        mood: gone > 0 ? 'angry' : 'plain',
        ...(gone > 0
          ? {
              turn: 130,
              pose: change(stand, {
                side: 16 * (1 - between(gone, 0.3, 0.9)),
                armR: [70, 40, 30],
                armL: [60, 40, 40],
              }),
            }
          : {}),
      });
    const he = z < 0 ? oye() : undefined;
    you(
      c,
      t,
      gone > 0 && gone < 0.8
        ? change(legs(s), {
            side: -14 * during(gone, 0, 0.8, 0.2),
            twist: 34,
            armR: [30, 30, 40],
          })
        : legs(s),
      { x: -0.14 * between(gone, 0, 0.2) },
    );
    const she = z < 0 ? he : oye();
    sheets(c, 505, 330, gone, 190);
    if (she && gone > 0.15)
      speech(c, 'Oye! My papers!', she.head[0], she.head[1] - 12, {
        show: pop(gone, 0.15),
        up: 14,
        aside: 80,
        size: 24,
      });
    stamp(c, 'cross', 330, 210, pop(t, hit + 0.35), 48);
  } else {
    const e = 4.5,
      way = between(t, e + 0.2, e + 0.9);
    // Two who step to the walls, then one who does not hear.
    const crowd = [
      {
        look: looks.girlTwo,
        when: 6.15,
        x: lerp(0.62, 1.42, way),
        turn: lerp(90, 150, way),
      },
      {
        look: looks.boyThree,
        when: 5.95,
        x: lerp(-0.45, -1.42, way),
        turn: lerp(90, 30, way),
      },
      { look: looks.boyTwo, when: 7.75, x: 0.05, turn: 90 },
    ] as const;
    const dodge = 0.95 * between(t, 6.75, 7.4) - 0.7 * between(t, 8.1, 8.6);
    const draw = (behind: boolean) => {
      for (const p of [...crowd].sort((a, b) => b.when - a.when)) {
        const z = ahead(p.when);
        if (z < 0 === behind)
          passer(c, t, p.look, p.x, z, {
            turn: p.turn,
            ...(p.look === looks.boyTwo
              ? { pose: upper(walk(loop(t, 1.1)), onPhone), mood: 'plain' }
              : {}),
          });
      }
    };
    draw(true);
    const j = you(
      c,
      t,
      change(legs(s), { side: 9 * during(t, 6.75, 7.5, 0.25) }),
      { x: dodge, mood: 'happy' },
    );
    draw(false);
    speech(c, 'Side please!', j.head[0], j.head[1] - 14, {
      show: during(t, e, 6.1, 0.2),
      up: 24,
      aside: -120,
      size: 26,
    });
    stamp(
      c,
      'tick',
      330,
      210,
      pop(t, 6.2) * (1 - between(t, 6.7, 6.9)) + pop(t, 7.95),
      48,
    );
  }
  blinkOut(c, t, 3.7);
}

// ---- 4

/** The wet part of the floor from `z` on, with its yellow sign. */
function wet(c: C, z: number, t: number, long = 6) {
  const far = z - long;
  if (z < -40) return;
  const patch = [
    [-1.2, 0.02, z],
    [1.3, 0.02, z - 0.1],
    [1.42, 0.02, z - 0.5],
    [1.42, 0.02, far + 0.5],
    [1.2, 0.02, far],
    [-1.1, 0.02, far - 0.1],
    [-1.34, 0.02, far + 0.4],
    [-1.36, 0.02, z - 0.5],
  ] as const;
  cam.fill(c, patch, 'rgba(120,186,214,.62)');
  for (let i = 0; i < 6; i += 1) {
    const q = z - 0.5 - i * ((long - 0.8) / 6),
      w = 0.14 + 0.08 * Math.sin(t * 2.4 + i);
    if (q > 4) continue;
    cam.stripe(
      c,
      [-0.9 + (i % 3) * 0.55, 0.03, q],
      [-0.35 + (i % 3) * 0.62, 0.03, q - 0.1],
      'rgba(255,255,255,.75)',
      w * 0.5,
    );
  }
  // The sign stands beside its beginning.
  const zs = z - 0.3;
  if (zs > 3.4) return;
  const [x, y] = cam.at(-1.55, 0, zs),
    p = cam.px(-1.55, 0.4, zs);
  shape(
    c,
    [
      [x - 0.17 * p, y],
      [x - 0.1 * p, y - 0.72 * p],
      [x + 0.1 * p, y - 0.72 * p],
      [x + 0.17 * p, y],
    ],
    '#ffd23c',
    ink.dark,
    2.6,
  );
  shape(
    c,
    [
      [x, y - 0.6 * p],
      [x + 0.09 * p, y - 0.4 * p],
      [x - 0.09 * p, y - 0.4 * p],
    ],
    '#ffd23c',
    '#d1382b',
    Math.max(2, 0.025 * p),
  );
  line(c, x, y - 0.53 * p, x, y - 0.46 * p, ink.dark, Math.max(1.6, 0.02 * p));
}
const SLIP = 1.7,
  STEADY = 2.55;
function careful(c: C, t: number) {
  const first = t < 4.3;
  const s = first
    ? through(
        t,
        [
          [0, 0],
          [SLIP, SLIP * RUN],
          [3.4, SLIP * RUN + 6],
          [4.3, SLIP * RUN + 9.5],
        ],
        ease.linear,
      )
    : through(
        t,
        [
          [4.3, 200],
          [5, 200 + 0.7 * RUN],
          [8.4, 200 + 0.7 * RUN + 3.4 * 2],
        ],
        ease.linear,
      );
  corridor(c, s);
  wet(c, s - (first ? SLIP * RUN : 200 + 0.7 * RUN + 0.9), t);
  arrows(c, s, t);
  const dry = !first && t > 5;
  // He tips to the left; D brings him back.
  const tip = first
    ? between(t, SLIP, STEADY, ease.in) - between(t, STEADY, 3.35)
    : 0;
  const slides = first && t > SLIP && t < 3.4;
  const a = Math.sin(t * 13);
  you(
    c,
    t,
    slides
      ? change(stand, {
          side: -34 * tip,
          lean: -8,
          armR: [70 + 60 * a, 74, 14],
          armL: [70 - 60 * a, 74, 14],
          legR: [16, 24, 10],
          legL: [-10, 6, 34],
        })
      : dry
        ? walk(loop(s, 1.36))
        : legs(s),
    { x: -0.3 * tip, mood: dry ? 'happy' : 'oh' },
  );
  panel(c, first ? 17 - t : 14 - t, first ? 48 - s : 248 - s);
  if (slides) {
    label(c, 'You tip to the left: D', 480, 76, {
      show: during(t, SLIP + 0.25, 3.4, 0.2),
      back: '#c9482f',
      size: 26,
    });
  }
  label(c, 'Saved!', 480, 76, {
    show: first ? pop(t, 3.45) : 0,
    back: '#d18b12',
    size: 26,
  });
  if (dry) {
    label(c, 'Better: walk', 480, 76, {
      show: pop(t, 5.2),
      back: '#0f8a5f',
      size: 26,
    });
    stamp(c, 'tick', 640, 230, pop(t, 7.2), 48);
  }
  blinkOut(c, t, 4.3);
}

// ---- 5

function helped(c: C, t: number) {
  const press = 2,
    s = t * RUN;
  corridor(c, s);
  arrows(c, s, t);
  you(c, t, legs(s), {
    x: -0.35,
    mood: 'oh',
  });
  // Seven seconds more.
  const plus = 7 * between(t, 3.3, 3.9);
  panel(c, 6 - t + plus, 62 - s, during(t, 3.3, 4.2, 0.2));
  film(c, 716, 292, 214, {
    now: MINE - 1,
    t,
    note: t > 3.4 ? '+ 7 seconds' : 'You are next',
    hot: t < 3.4,
    turn: 2,
  });
  speech(c, ['Sir, one minute,', 'please!'], 640, 210, {
    show: during(t, press + 0.15, 4.1, 0.25),
    up: 30,
    aside: -150,
    size: 26,
  });
  speech(c, 'Hmm. A few seconds.', 760, 146, {
    show: pop(t, 4.2),
    up: 34,
    aside: -150,
    size: 24,
  });
  label(c, '+7 s', 262, 40, {
    show: pop(t, 3.4),
    back: '#0f8a5f',
    size: 28,
  });
}

// ---- 6

const CUT = 3.3,
  SAY = 5.6;
function present(c: C, t: number) {
  if (t < CUT) {
    doorway(c, t);
    blinkOut(c, t, CUT);
    return;
  }
  const view = seat(-3, -5.5, 62);
  classroom(c, view);
  const said = t > SAY,
    joy = between(t, SAY + 0.7, SAY + 1.1);
  const sir = teacher(c, view, {
    x: 1.35,
    t,
    round: 1,
    writes: 0,
    mood: said ? 'happy' : 'plain',
    z: 0.7,
  });
  // You, in front of thirty faces.
  const [px, py] = view.at(-0.95, 0, 0.95),
    h = 1.75 * view.px(-0.95, 0.9, 0.95);
  const j = person(c, {
    x: px,
    y: py,
    h,
    look: YOU,
    turn: lerp(20, 66, between(t, CUT + 0.6, CUT + 1.2)),
    mood: said ? 'happy' : 'oh',
    t,
    pose: poses(t, [
      [
        CUT,
        change(kneel, { lean: -8, armR: [60, 50, 20], armL: [60, 50, 20] }),
      ],
      [CUT + 0.5, change(kneel, { lean: 0 })],
      [CUT + 1.1, change(stand, { lean: 10 })],
      [SAY, change(stand, { lean: 10 })],
      [SAY + 0.3, reachUp],
      [SAY + 1.6, reachUp],
      [SAY + 2, stand],
    ]),
  });
  const pose = poses(joy, [
    [0, stiff],
    [1, change(stiff, { armR: [160, 24, 20], armL: [156, 24, 24] })],
  ]);
  for (const [x, look] of FAR_ROW)
    pupil(c, view, x, 2.6, look, t, { pose: t < CUT + 0.4 ? writing : pose });
  for (const [x, look] of NEAR_ROW)
    pupil(c, view, x * 1.1, 4.2, look, t, { pose });
  speech(c, 'Is he here?', sir.head[0], sir.head[1] - 16, {
    show: during(t, CUT + 1, SAY + 0.1, 0.25),
    up: 14,
    size: 26,
    aside: 30,
  });
  speech(c, 'Present, sir!', j.head[0], j.head[1] - 40, {
    show: pop(t, SAY + 0.15),
    up: 30,
    size: 30,
    aside: -20,
  });
  stamp(c, 'tick', 510, 330, pop(t, SAY + 0.9), 56);
  confetti(c, t, SAY + 0.9);
}
function doorway(c: C, t: number) {
  // It stands still when he slides: the room comes nearer.
  const END = 13.2,
    jump = 1.55;
  const s = t < jump ? t * RUN : jump * RUN,
    z = s - END;
  corridor(c, s, END);
  // The last wall with the door of your class.
  const open = 1 - 0.62 * between(t, 0.5, 2.7, ease.linear);
  cam.fill(c, across(z + 0.02, -0.72, 0.72, 0, 2.34), '#4a2b20');
  cam.fill(c, across(z + 0.03, -0.62, 0.62, 0, 2.24), '#fff2c4');
  cam.fill(c, across(z + 0.03, -0.62, 0.62, 0, 0.5), '#cbbf9f');
  cam.fill(c, across(z + 0.04, -0.5, 0.3, 1.2, 1.95), '#f8fbfa');
  for (let i = 0; i < 3; i += 1)
    cam.stripe(
      c,
      [-0.42, 1.8 - i * 0.2, z + 0.05],
      [0.1 - i * 0.08, 1.8 - i * 0.2, z + 0.05],
      '#3a56a8',
      0.04,
    );
  const [gx, gy] = cam.at(0, 1.1, z);
  glow(c, gx, gy, 2.2 * cam.px(0, 1, z), '#ffe9a6', 0.4 * open);
  arrows(c, s, t, END - 0.5);
  const slides = t > jump,
    way = between(t, jump, 3.15, ease.out) * (END - s + 0.6);
  // The door swings from the right.
  const leaf = () => {
    const x = 0.62 - 1.24 * (1 - open);
    cam.fill(c, across(z + 0.08, x, 0.64, 0.02, 2.22), '#7d4528');
    cam.fill(c, across(z + 0.09, x + 0.04, 0.62, 0.05, 2.18), '#a9643c');
    cam.fill(c, across(z + 0.1, x + 0.06, 0.6, 0.08, 0.36), '#aeb6be');
    const [kx, ky] = cam.at(x + 0.08, 1.05, z + 0.1);
    circle(c, kx, ky, 0.04 * cam.px(0, 1, z), '#e8d28a', ink.dark, 1.6);
  };
  leaf();
  you(
    c,
    t,
    slides
      ? change(kneel, {
          lean: -14,
          armR: [80, 62, 20],
          armL: [80, 62, 20],
          legR: [38, 12, 128],
          legL: [38, 12, 128],
        })
      : legs(s),
    { x: -0.22 * between(t, jump, 2.6), z: -way, mood: 'happy' },
  );
  if (slides) {
    const [fx, fy] = cam.at(-0.2, 0, -way + 0.3);
    dust(c, fx, fy, loop(t - jump, 0.5) * between(t, jump, jump + 0.1), 46);
  }
  label(c, 'The door is closing!', 480, 76, {
    show: pop(t, 0.55) - between(t, 2.9, 3.1),
    back: '#c9482f',
    size: 26,
  });
  panel(c, 6 - t, END - s - way);
}

const tutorial: Tutorial = {
  id: 'attendance',
  theme: { back: '#243a4a', main: '#6f4b2d', accent: '#ffc978' },
  steps: [
    {
      title: 'Be there before your name',
      text: 'You are in the wrong room, and your class reads the register. Get there before your name is read.',
      seconds: 7,
      draw: late,
    },
    {
      title: 'Run after the arrows',
      text: 'Hold W and Shift to run. The yellow arrows lead to your room, and the mouse turns you.',
      seconds: 7.6,
      keys: [{ key: 'W + Shift', down: [[0.5, 6.2]] }],
      draw: follow,
    },
    {
      title: 'Get past the people',
      text: 'A bump makes you slow. Press E to shout "Side please!" and they step aside. Dodge the others with A or D.',
      seconds: 9,
      keys: [
        {
          key: 'W + Shift',
          down: [
            [0, 3.4],
            [3.8, 9],
          ],
        },
        { key: 'E', down: [[4.4, 4.75]] },
        { key: 'D', down: [[6.75, 7.4]] },
      ],
      draw: people,
    },
    {
      title: 'Walk on a wet floor',
      text: 'Let go of Shift on a wet floor. If you slip, press the key of the other side: A or D.',
      seconds: 8.4,
      keys: [
        {
          key: 'W',
          down: [
            [0, 4],
            [4.4, 8.4],
          ],
        },
        {
          key: 'Shift',
          down: [
            [0, SLIP + 0.2],
            [4.4, 5],
          ],
        },
        { key: 'D', down: [[STEADY - 0.1, 3.3]] },
      ],
      draw: careful,
    },
    {
      title: 'F: Zain helps you once',
      text: 'Too little time? Press F. Your friend Zain asks the teacher to wait, and you win seven seconds.',
      seconds: 6.4,
      keys: [
        { key: 'W + Shift', down: [[0, 6.4]] },
        { key: 'F', down: [[1.9, 2.3]] },
      ],
      draw: helped,
    },
    {
      title: 'Slide in and say "Present!"',
      text: 'Press Space at the closing door to slide in, and Space again to answer. After three calls you are absent.',
      seconds: 8.6,
      keys: [
        { key: 'W + Shift', down: [[0, 1.6]] },
        {
          key: 'Space',
          down: [
            [1.45, 1.85],
            [SAY - 0.1, SAY + 0.3],
          ],
        },
      ],
      draw: present,
    },
  ],
};
export default tutorial;
