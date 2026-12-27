import {
  at,
  between,
  box,
  building,
  burst,
  camera,
  chance,
  change,
  cheer,
  circle,
  clamp,
  clear,
  confetti,
  curveAt,
  during,
  dust,
  ease,
  glow,
  hills,
  ink,
  label,
  land,
  lerp,
  line,
  looks,
  mix,
  oval,
  path,
  person,
  personAbove,
  pop,
  ready,
  run,
  shade,
  shadow,
  shape,
  shoutOut,
  sky,
  stamp,
  stand,
  steps,
  text,
  through,
  tree,
  walk,
} from '../kit';
import type { C, Camera, Look, Mood, Point, Pose } from '../kit';
import type { Tutorial } from '../types';

// Ghost race: run against a see-through runner, through every ring of light,
// and stay on the paths. Colours and numbers are those of
// src/minigames/world/race (walking 1.6 m/s, running 4.8, the jogger 3.9).

const RING = '#ffc978',
  FINISH = '#8fe08a',
  ARROW = '#7fe3e0',
  JOGGER = '#ffd9a0',
  OWN = '#9fe8ff',
  BRICK = '#b8694c';

const seen = (color: string): Look => ({
  top: color,
  bottom: shade(color, 0.35),
  skin: shade(color, 0.5),
  hair: shade(color, 0.15),
  shoes: shade(color, 0.2),
});
/** The runner one can see through. */
function ghost(
  c: C,
  x: number,
  y: number,
  h: number,
  how: {
    color?: string;
    pose?: Pose;
    turn?: number;
    show?: number;
    t?: number;
  } = {},
) {
  const { color = JOGGER, show = 1 } = how;
  if (show <= 0) return;
  glow(c, x, y - h * 0.52, h * 0.62, color, 0.55 * show);
  oval(c, x, y, h * 0.2, h * 0.045, clear(color, 0.4 * show));
  person(c, {
    x,
    y,
    h,
    look: seen(color),
    alpha: 0.62 * show,
    noShadow: true,
    ...(how.pose ? { pose: how.pose } : {}),
    ...(how.turn === undefined ? {} : { turn: how.turn }),
    ...(how.t === undefined ? {} : { t: how.t }),
  });
}

/** Score, clock and place, as on the real screen. */
function plate(
  c: C,
  clock: string,
  status: string,
  tone: 'good' | 'bad' | 'plain' = 'plain',
) {
  box(c, 20, 24, 268, 96, 11, 'rgba(12,16,44,.28)');
  box(
    c,
    20,
    20,
    268,
    96,
    11,
    'rgba(12,17,48,.93)',
    'rgba(243,238,228,.45)',
    1.5,
  );
  text(c, clock, 36, 50, { size: 34, color: '#f3eee4', align: 'left' });
  text(c, status, 36, 90, {
    size: 20,
    color: tone === 'good' ? FINISH : tone === 'bad' ? '#ff9d86' : '#7fe3e0',
    align: 'left',
    weight: 600,
  });
}
const clockOf = (s: number) =>
  `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

// ---- the path from the side; `cam` px of it have passed

const FOOT = 470;
function lamp(c: C, x: number, y: number, h: number) {
  shadow(c, x, y, h * 0.09);
  line(c, x, y, x, y - h, ink.dark, h * 0.045);
  line(c, x - h * 0.13, y - h * 0.9, x + h * 0.13, y - h * 0.9, ink.dark, 4);
  for (const s of [-1, 1]) {
    circle(c, x + s * h * 0.13, y - h * 0.82, h * 0.05, '#fff1c4', ink.dark, 2);
    shape(
      c,
      [
        [x + s * h * 0.13 - h * 0.06, y - h * 0.85],
        [x + s * h * 0.13 + h * 0.06, y - h * 0.85],
        [x + s * h * 0.13, y - h * 0.92],
      ],
      ink.dark,
    );
  }
}
/** A flower bed: leaves with red and yellow heads, behind bricks. */
function bed(c: C, x: number, y: number, w: number, seed = 0) {
  c.fillStyle = '#3f7a43';
  c.strokeStyle = shade('#3f7a43', -0.4);
  c.lineWidth = 4;
  c.beginPath();
  for (let i = 0; i < w / 24; i += 1) {
    const px = x + 14 + i * 24,
      r = 17 + 7 * chance(i + seed);
    c.moveTo(px + r, y - 14);
    c.arc(px, y - 14, r, 0, Math.PI * 2);
  }
  c.stroke();
  c.fill();
  for (let i = 0; i < w / 15; i += 1)
    circle(
      c,
      x + 8 + i * 15,
      y - 14 - 17 * chance(i + seed + 20),
      4.2,
      ['#e0483c', '#ffc94a', '#e58aa0'][i % 3],
    );
  box(c, x - 6, y - 8, w + 14, 14, 3, '#a8553c', ink.dark, 2);
}
function lane(c: C, t: number, cam = 0) {
  sky(c, 'day', t, 372);
  hills(c, 374, '#8dbf9a', 5, 44);
  land(c, 370, '#79b560');
  // Far things pass slowly.
  const far = -cam * 0.3;
  building(c, 40 + far, 384, 420, 196, {
    floors: 2,
    bays: 7,
    color: BRICK,
  });
  building(c, 720 + far, 384, 420, 158, { floors: 2, bays: 7, color: BRICK });
  tree(c, 560 + far, 386, 190, { t });
  tree(c, 650 + far, 390, 150, { t, kind: 'tall' });
  const near = (x: number) => {
    const w = 1320,
      p = (((x - cam * 0.85) % w) + w) % w;
    return p - 260;
  };
  bed(c, near(200), 422, 210, 3);
  bed(c, near(860), 422, 210, 9);
  lamp(c, near(560), 424, 170);
  lamp(c, near(1210), 424, 170);
  // The path.
  c.fillStyle = '#dcc7a4';
  c.fillRect(0, 424, 960, 84);
  c.fillStyle = 'rgba(120,96,70,.28)';
  c.fillRect(0, 424, 960, 4);
  c.fillRect(0, 464, 960, 2);
  const tile = 86;
  for (let i = -1; i < 13; i += 1) {
    const x = i * tile - (cam % tile);
    c.fillRect(x, 426, 2.4, 40);
    c.fillRect(x + tile / 2, 466, 2.4, 42);
  }
  box(c, -4, 504, 968, 9, 0, '#a8553c');
}
/** A ring of light with its column, seen from the side; the front half comes later. */
function beacon(
  c: C,
  x: number,
  y: number,
  r: number,
  high: number,
  t: number,
  color = RING,
  show = 1,
  flat = 0.26,
) {
  if (show <= 0) return;
  const g = c.createLinearGradient(0, y - high, 0, y);
  g.addColorStop(0, clear(color, 0));
  g.addColorStop(1, clear(color, 0.62 * show));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(x - r * 0.86, y - high);
  c.lineTo(x - r * 0.86, y);
  c.ellipse(x, y, r * 0.86, r * 0.86 * flat, 0, Math.PI, 0, true);
  c.lineTo(x + r * 0.86, y - high);
  c.closePath();
  c.fill();
  c.save();
  c.globalAlpha *= show;
  const w = Math.max(3, r * 0.09);
  oval(c, x, y, r, r * flat, clear(color, 0.25), color, w);
  const k = (t % 1.4) / 1.4;
  c.globalAlpha *= 1 - k;
  oval(
    c,
    x,
    y,
    r * (1 + 0.3 * k),
    r * flat * (1 + 0.3 * k),
    undefined,
    color,
    3,
  );
  c.restore();
}
/** Start and finish, and where both are between them. */
function way(c: C, you: number, him: number, color = JOGGER, x = 330, w = 500) {
  const y = 48;
  box(c, x - 34, y - 24, w + 68, 48, 24, 'rgba(12,17,48,.9)', '#f3eee4', 1.5);
  line(c, x, y, x + w, y, '#3a4676', 7);
  line(c, x, y, x + w * clamp(you), y, '#1aa6b4', 7);
  circle(c, x, y, 7, '#f3eee4');
  circle(c, x + w, y, 11, FINISH, ink.dark, 2);
  circle(c, x + w * clamp(him), y, 12, color, ink.dark, 2.5);
  circle(c, x + w * clamp(you), y, 14, '#1aa6b4', ink.white, 3);
}
const H = 196;
const runner = (
  c: C,
  x: number,
  how: { pose: Pose; mood?: Mood; t: number; turn?: number },
) => person(c, { x, y: FOOT + 22, h: H, look: looks.you, ...how });

// ---- 1: two runners

function start(c: C, t: number) {
  const GO = 2.7,
    s = Math.max(0, t - GO);
  const mine = 330 * s,
    his = 285 * s;
  const cam = Math.max(0, mine - 60);
  lane(c, t, cam);
  // The line on the ground.
  const lx = 372 - cam;
  shape(
    c,
    [
      [lx, 426],
      [lx + 12, 426],
      [lx - 10, 504],
      [lx - 24, 504],
    ],
    '#fffaf0',
  );
  const going = t > GO;
  ghost(c, 330 + his - cam, FOOT - 14, H * 0.96, {
    pose: going ? run(steps(his + 60, H, 'run')) : ready,
    t,
  });
  runner(c, 290 + mine - cam, {
    pose: going ? run(steps(mine, H, 'run')) : ready,
    t,
  });
  const n = ['3', '2', '1'][Math.floor((t - 0.4) / 0.77)];
  if (t > 0.4 && n)
    shoutOut(
      c,
      n,
      620,
      220,
      during((t - 0.4) % 0.77, 0, 0.75, 0.14),
      ink.white,
      110,
    );
  shoutOut(c, 'Go!', 620, 220, during(t, GO, GO + 0.9, 0.16), FINISH, 110);
  label(c, 'You', 236, 262, {
    back: '#12808c',
    show: pop(t, 0.3) * (1 - between(t, GO, GO + 0.2)),
  });
  label(c, 'The ghost', 398, 262, {
    back: '#a8742c',
    show: pop(t, 0.6) * (1 - between(t, GO, GO + 0.2)),
  });
  way(
    c,
    0.4 * between(t, GO, 7, ease.linear),
    0.28 * between(t, GO, 7, ease.linear),
  );
  for (let i = 0; i < 6; i += 1)
    if (going) {
      const y = 200 + 48 * i,
        x = 960 - ((t * 900 + i * 370) % 1500);
      line(c, x, y, x + 90, y, 'rgba(255,255,255,.4)', 3);
    }
}

// ---- 2: Shift

function shift(c: C, t: number) {
  const AGAIN = 3.8,
    bad = t < AGAIN;
  if (bad) {
    lane(c, t);
    const s = clamp(t - 0.5, 0, 2.9),
      mine = 106 * s,
      his = 262 * s;
    ghost(c, 330 + his, FOOT - 14, H * 0.96, {
      pose: s > 0 ? run(steps(his, H, 'run')) : ready,
    });
    runner(c, 210 + mine, {
      pose: s > 0 && s < 2.9 ? walk(steps(mine, H)) : stand,
      t,
      mood: t > 2 ? 'oh' : 'plain',
    });
    plate(
      c,
      clockOf(7 + s),
      `${Math.round(1 + 2.3 * s)} m behind the jogger`,
      s > 0.8 ? 'bad' : 'plain',
    );
    label(c, 'Without Shift you only walk', 520, 250, {
      show: pop(t, 1),
      back: '#c0392f',
      size: 25,
    });
    stamp(c, 'cross', 520, 178, pop(t, 2.3), 42);
    return;
  }
  const s = clamp(t - AGAIN - 0.3, 0, 9),
    mine = 330 * s,
    his = 262 * s,
    on = lerp(230, 520, between(s, 0, 2.6));
  const cam = mine - (on - 230);
  lane(c, t, cam);
  if (s > 0) dust(c, on - 60, FOOT + 18, (s * 2.6) % 1, 30);
  const ahead = (mine - his - 120) / 62;
  ghost(c, 350 + his - cam, FOOT - 14, H * 0.96, {
    pose: s > 0 ? run(steps(his, H, 'run')) : ready,
  });
  runner(c, on, {
    pose: s > 0 ? run(steps(mine, H, 'run')) : ready,
    t,
    mood: ahead > 0.5 ? 'happy' : 'plain',
  });
  plate(
    c,
    clockOf(7 + s),
    ahead > 0.5
      ? `${Math.round(ahead)} m ahead of the jogger`
      : ahead > -0.5
        ? 'Side by side'
        : `${Math.round(-ahead)} m behind the jogger`,
    ahead > 0.5 ? 'good' : 'plain',
  );
  label(c, 'Shift + W: you run', 520, 250, {
    show: pop(t, AGAIN + 0.35),
    back: '#2f8f55',
    size: 25,
  });
  stamp(c, 'tick', 520, 178, pop(t, 6.4), 42);
}

// ---- 3: rings and arrows, from behind

const STRAIGHT = 13,
  R = 11,
  BEND = 1.15;
/** The way in metres: ahead, a bend to the right, ahead. */
function wayAt(d: number): { x: number; z: number; a: number } {
  if (d < STRAIGHT) return { x: 0, z: -d, a: 0 };
  const a = Math.min(BEND, (d - STRAIGHT) / R),
    more = Math.max(0, d - STRAIGHT - BEND * R);
  return {
    x: R * (1 - Math.cos(a)) + Math.sin(a) * more,
    z: -STRAIGHT - R * Math.sin(a) - Math.cos(a) * more,
    a,
  };
}
/** Trees and lamps beside it: [metres along, metres aside, height, kind]. */
const BESIDE = [
  [9, -5, 6, 'round'],
  [12, 5, 3.6, 'lamp'],
  [17, -6, 7, 'tall'],
  [20, -4.5, 3.6, 'lamp'],
  [24, 6, 5.5, 'round'],
  [29, -6, 6, 'round'],
  [33, 5, 3.6, 'lamp'],
  [38, -5, 6.5, 'tall'],
  [44, 6, 6, 'round'],
  [50, -6, 6, 'round'],
] as const;
const GATES = [11, 26] as const,
  SPEED = 4.3,
  FIRST = 0.5;
function rings(c: C, t: number) {
  const d = SPEED * Math.max(0, t - FIRST) + 1;
  const me = wayAt(d),
    look = (wayAt(d - 1.5).a + wayAt(d + 2.5).a) / 2;
  const dx = Math.sin(look),
    dz = -Math.cos(look);
  const cam: Camera = camera(
    [me.x - dx * 5, 2.7, me.z - dz * 5],
    [me.x + dx * 5, 1.1, me.z + dz * 5],
    68,
  );
  const horizon = cam.at(me.x + dx * 4000, 0, me.z + dz * 4000)[1];
  sky(c, 'day', t, horizon + 3);
  // Blocks and hills far away turn past.
  const pan = -look * 560;
  hills(c, horizon + 2, '#8dbf9a', 5, 34);
  land(c, horizon, '#79b560');
  building(c, 210 + pan, horizon + 14, 430, 128, {
    color: BRICK,
    floors: 2,
    bays: 7,
  });
  building(c, 800 + pan, horizon + 12, 470, 112, {
    color: BRICK,
    floors: 2,
    bays: 9,
  });
  // The path, in short pieces.
  const from = Math.max(-6, d - 5),
    side = (p: ReturnType<typeof wayAt>, off: number) =>
      [p.x + Math.cos(p.a) * off, 0, p.z + Math.sin(p.a) * off] as const;
  const strip = (l: number, r: number, color: string, a: number, b: number) => {
    const p = wayAt(a),
      q = wayAt(b);
    cam.fill(c, [side(p, l), side(p, r), side(q, r), side(q, l)], color);
  };
  for (let i = Math.floor(from); i < d + 46; i += 1) {
    strip(-1.95, 1.95, '#a8553c', i, i + 1.06);
    strip(-1.7, 1.7, i % 2 ? '#dcc7a4' : '#d3bb95', i, i + 1.06);
  }
  // Arrows on the ground, the nearest first.
  const next = GATES.find((g) => g > d - 0.4),
    to = 42;
  for (let i = 0; i < 9; i += 1) {
    const at0 = Math.ceil((d + 1.4) / 3) * 3 + i * 3;
    if (at0 > to) break;
    const p = wayAt(at0),
      q = wayAt(at0 - 0.75),
      m = wayAt(at0 - 0.32);
    const tip = side(p, 0);
    for (const s of [-1, 1])
      cam.fill(
        c,
        [tip, side(q, s * 0.62), side(wayAt(at0 - 1.1), s * 0.62), side(m, 0)],
        clear(ARROW, 0.95 - i * 0.07),
      );
  }
  // Everything that stands, from far to near.
  const things: { far: number; draw: () => void }[] = BESIDE.map(
    ([a, off, h, kind]) => {
      const p = side(wayAt(a), off),
        px = cam.px(...p),
        [x, y] = cam.at(...p),
        ahead = (p[0] - me.x) * dx + (p[2] - me.z) * dz;
      return {
        far: ahead,
        draw: () => {
          if (ahead < -2.4 || x < -260 || x > 1220) return;
          if (kind === 'lamp') lamp(c, x, y, h * px);
          else tree(c, x, y, h * px, { t, kind });
        },
      };
    },
  );
  GATES.forEach((g, i) => {
    const p = side(wayAt(g), 0),
      px = cam.px(...p),
      [x, y] = cam.at(...p),
      ahead = (p[0] - me.x) * dx + (p[2] - me.z) * dz;
    // Only the next ring shines.
    const on = i === 0 ? d < g + 0.3 : d > GATES[0];
    if (!on || d > g + 0.3) return;
    things.push({
      far: ahead,
      draw: () =>
        beacon(
          c,
          x,
          y,
          2.4 * px,
          10 * px,
          t,
          RING,
          clamp((ahead + 1) / 5, 0.25, 1) *
            (i ? between(d, GATES[0], GATES[0] + 2) : 1),
          0.3,
        ),
    });
  });
  // First he is in front, then you have him.
  const lead = through(
      t,
      [
        [0.5, 2.6],
        [2.6, 2.3],
        [5.6, -1.6],
      ],
      ease.linear,
    ),
    g = side(wayAt(d + lead), 1.05),
    gp = cam.px(...g),
    [gx, gy] = cam.at(...g);
  const moving = t > FIRST;
  things.push({
    far: lead,
    draw: () =>
      ghost(c, gx, gy, 1.72 * gp, {
        turn: 270,
        pose: moving ? run(((d + lead) / 2.6) % 1) : ready,
        show: clamp((lead + 3) / 2, 0.3, 1),
      }),
  });
  const own = side(me, -0.35),
    [mx, my] = cam.at(...own);
  things.push({
    far: 0,
    draw: () =>
      person(c, {
        x: mx,
        y: my,
        h: 1.76 * cam.px(...own),
        look: looks.you,
        turn: 270 + (me.a - look) * 40,
        pose: moving ? run((d / 2.6) % 1) : ready,
        t,
      }),
  });
  things.sort((a, b) => b.far - a.far).forEach((x) => x.draw());
  // The sign above: how far to the next ring.
  if (next !== undefined) {
    const p = wayAt(next),
      turn = Math.atan2(p.x - me.x, -(p.z - me.z)) - look,
      m = Math.max(0, Math.round(next - d));
    box(c, 396, 20, 168, 46, 23, 'rgba(12,17,48,.9)');
    at(c, 424, 43, { turn: (turn * 180) / Math.PI }, () =>
      shape(
        c,
        [
          [0, -14],
          [11, 11],
          [0, 5],
          [-11, 11],
        ],
        RING,
      ),
    );
    text(c, `Ring ${m} m`, 496, 44, { size: 23, color: '#f3eee4' });
  }
  const passed = (n: number) => FIRST + (GATES[n]! - 1) / SPEED;
  shoutOut(
    c,
    '+0.5',
    480,
    160,
    during(t, passed(0), passed(0) + 1.1, 0.18),
    '#ff9d86',
    66,
  );
  shoutOut(
    c,
    '−0.4',
    480,
    160,
    during(t, passed(1), passed(1) + 1.2, 0.18),
    FINISH,
    66,
  );
  for (const n of [0, 1])
    burst(c, mx, my - 90, between(t, passed(n), passed(n) + 0.5), 120, RING);
}

// ---- 4: the lawn and the flowers, from above

const GOOD: readonly Point[] = [
  [110, 432],
  [420, 434],
  [690, 428],
  [742, 380],
  [746, 230],
  [746, 96],
];
const SHORT: readonly Point[] = [
  [110, 432],
  [280, 380],
  [520, 250],
  [746, 96],
];
function plants(c: C) {
  c.fillStyle = '#a8553c';
  c.beginPath();
  c.roundRect(404, 196, 172, 118, 20);
  c.fill();
  c.fillStyle = '#5a4532';
  c.beginPath();
  c.roundRect(411, 203, 158, 104, 15);
  c.fill();
  for (let i = 0; i < 40; i += 1) {
    const x = 424 + (i % 8) * 19 + 5 * chance(i),
      y = 217 + Math.floor(i / 8) * 19 + 5 * chance(i + 50);
    circle(c, x, y, 11, i % 2 ? '#3f7a43' : '#4c8f4e');
  }
  for (let i = 0; i < 34; i += 1)
    circle(
      c,
      422 + chance(i + 4) * 136,
      214 + chance(i + 70) * 82,
      5,
      ['#e0483c', '#ffc94a', '#fff6e2', '#e58aa0'][i % 4],
      'rgba(20,26,58,.35)',
      1.2,
    );
}
function above(c: C, t: number) {
  // Lawn with mown stripes.
  c.fillStyle = '#76b05c';
  c.fillRect(0, 0, 960, 540);
  c.fillStyle = '#7fb965';
  for (let i = 0; i < 12; i += 2) c.fillRect(i * 84, 0, 84, 540);
  // The path round the corner.
  const paving = (w: number, color: string) => {
    c.beginPath();
    c.moveTo(-40, 434);
    c.lineTo(690, 434);
    c.quadraticCurveTo(746, 434, 746, 380);
    c.lineTo(746, -40);
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke();
  };
  paving(112, '#a8553c');
  paving(100, '#dcc7a4');
  for (let i = 0; i < 17; i += 1)
    line(c, 22 + i * 42, 385, 22 + i * 42, 483, '#c5ad87', 2.5);
  for (let i = 0; i < 9; i += 1)
    line(c, 697, 12 + i * 42, 795, 12 + i * 42, '#c5ad87', 2.5);
  plants(c);
  // Tree tops.
  for (const [x, y, r] of [
    [250, 250, 48],
    [886, 330, 56],
    [872, 130, 44],
    [600, 512, 34],
  ] as const) {
    circle(c, x + 8, y + 10, r, 'rgba(16,20,48,.2)');
    circle(c, x, y, r, '#4f9450', shade('#4f9450', -0.4), 3);
    circle(c, x - r * 0.25, y - r * 0.25, r * 0.6, '#64a862');
  }
  const AGAIN = 4,
    bad = t < AGAIN;
  const k = bad
      ? between(t, 0.5, 2.9, ease.linear)
      : between(t, AGAIN + 0.4, AGAIN + 3.7, ease.linear),
    points = bad ? SHORT : GOOD;
  path(c, points, {
    t,
    color: bad ? '#ff7a5c' : ARROW,
    width: 5,
    head: true,
    show: Math.max(0.03, between(t, bad ? 0 : AGAIN, bad ? 0.5 : AGAIN + 0.4)),
  });
  beacon(c, 746, 74, 44, 0.1, t, RING, 1, 1);
  const [x, y] = curveAt(points, k),
    [ax, ay] = curveAt(points, Math.min(1, k + 0.02)),
    [bx, by] = curveAt(points, Math.max(0, k - 0.02));
  const turn = (Math.atan2(ay - by, ax - bx) * 180) / Math.PI;
  const inBed = bad && x > 396 && x < 584,
    onLawn = bad && k > 0.12 && k < 0.92;
  personAbove(c, {
    x,
    y,
    size: 62,
    look: looks.you,
    turn,
    pose: k > 0 && k < 1 ? run((t * 1.9) % 1) : stand,
  });
  if (inBed)
    for (let i = 0; i < 7; i += 1) {
      const q = (t * 3 + i / 7) % 1,
        a = i * 2.3;
      circle(
        c,
        x + Math.cos(a) * 60 * q,
        y + Math.sin(a) * 60 * q,
        5 * (1 - q),
        i % 2 ? '#e0483c' : '#ffc94a',
      );
    }
  // The clock: short way 17 m, long way 24 m at 4.8 m/s.
  const HIT = 1.72;
  const time = bad ? 5.2 * k + 2 * between(t, HIT, HIT + 0.25) : 5 * k;
  const hot = bad && onLawn;
  plate(
    c,
    clockOf(20 + time),
    hot
      ? 'Lawn: clock runs faster'
      : bad && k >= 1
        ? 'Short, but slow'
        : 'On the path',
    hot || (bad && k >= 1) ? 'bad' : 'good',
  );
  shoutOut(c, '+2 s', 496, 150, during(t, HIT, HIT + 1.5, 0.2), '#ff8a70', 70);
  label(c, '7.2 seconds', 746, 184, {
    show: bad ? pop(t, 3) : 0,
    back: '#c0392f',
    size: 26,
  });
  stamp(c, 'cross', 620, 74, bad ? pop(t, 3) : 0, 38);
  label(c, '5.0 seconds', 746, 184, {
    show: pop(t, AGAIN + 3.8),
    back: '#2f8f55',
    size: 26,
  });
  stamp(c, 'tick', 620, 74, pop(t, AGAIN + 3.8), 38);
}

// ---- 5: the finish, and the next ghost

function finish(c: C, t: number) {
  const IN = 1.9,
    NEXT = 4.3;
  if (t < NEXT) {
    lane(c, t, 300);
    const k = Math.min(1, t / IN),
      x = 90 + 330 * Math.min(t, IN),
      his = 10 + 262 * Math.min(t, IN + 0.8);
    beacon(c, 740, FOOT + 14, 120, 440, t, FINISH);
    ghost(c, his, FOOT - 14, H * 0.96, {
      pose: t < IN + 0.8 ? run(steps(his, H, 'run')) : stand,
      show: 1 - between(t, IN + 0.1, IN + 0.6),
    });
    const px = k < 1 ? x : 717 + 40 * between(t, IN, IN + 0.5, ease.out);
    runner(c, px, {
      pose:
        k < 1
          ? run(steps(x, H, 'run'))
          : change(cheer, { lift: 0.06 * Math.abs(Math.sin((t - IN) * 5)) }),
      mood: k < 1 ? 'plain' : 'happy',
      t,
      turn: k < 1 ? 0 : 60,
    });
    plate(
      c,
      clockOf(46.3 + Math.min(t, IN)),
      k < 1 ? '6 m ahead of the jogger' : 'Finished!',
      'good',
    );
    confetti(c, t, IN);
    if (t > IN)
      [0, 1, 2].forEach((i) =>
        star(c, 400 + i * 80, 178, 34 * pop(t, IN + 0.4 + i * 0.25)),
      );
    label(c, 'Green ring: finish', 480, 250, {
      show: pop(t, 0.3),
      back: '#2f8f55',
      size: 25,
    });
    return;
  }
  lane(c, t);
  const lx = 412;
  shape(
    c,
    [
      [lx, 426],
      [lx + 12, 426],
      [lx - 10, 504],
      [lx - 24, 504],
    ],
    '#fffaf0',
  );
  const s = t - NEXT;
  ghost(c, 374, FOOT - 14, H * 0.96, {
    color: OWN,
    pose: ready,
    show: between(s, 0.2, 0.9),
    t,
  });
  runner(c, 270, { pose: ready, t, mood: 'happy' });
  label(c, 'Your last run', 420, 252, {
    show: pop(s, 0.7),
    back: '#2e7fa3',
    size: 25,
  });
  box(c, 560, 168, 300, 118, 14, 'rgba(12,17,48,.93)', '#f3eee4', 1.5);
  text(c, 'Time to beat', 710, 200, { size: 22, color: '#7fe3e0' });
  text(c, '0:48.2', 710, 246, { size: 48, color: '#f3eee4' });
}
function star(c: C, x: number, y: number, r: number) {
  if (r <= 0) return;
  shape(
    c,
    Array.from({ length: 10 }, (_, i): Point => {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2,
        q = i % 2 ? r * 0.46 : r;
      return [x + Math.cos(a) * q, y + Math.sin(a) * q];
    }),
    mix(ink.yellow, '#fff6d8', 0.15),
    ink.dark,
    3.5,
  );
}

const tutorial: Tutorial = {
  id: 'ghostrace',
  theme: { back: '#0b1024', main: '#4fae7c', accent: '#b7f7c4' },
  steps: [
    {
      title: 'Race a ghost',
      text: 'A runner of light starts together with you. Be at the finish before the ghost. Your first ghost is a jogger.',
      seconds: 7,
      draw: start,
    },
    {
      title: 'Hold Shift all the way',
      text: 'Without Shift you only walk, and the ghost is gone. Hold Shift and W together: now you are faster.',
      seconds: 8,
      keys: [
        { key: 'Shift', down: [[4.1, 7.8]] },
        {
          key: 'W',
          down: [
            [0.5, 3.4],
            [4.1, 7.8],
          ],
        },
      ],
      draw: shift,
    },
    {
      title: 'Through every ring',
      text: 'Follow the arrows on the ground and steer with the mouse. Run through each ring of light: only then the next one shines.',
      seconds: 8,
      keys: [
        { key: 'Shift', down: [[0.5, 7.9]] },
        { key: 'W', down: [[0.5, 7.9]] },
        { key: 'Mouse', down: [[2.9, 6.2]] },
      ],
      draw: rings,
    },
    {
      title: 'Stay on the path',
      text: 'A short cut costs time: on the lawn the clock runs faster, and every flower bed costs 2 seconds at once.',
      seconds: 9,
      draw: above,
    },
    {
      title: 'Beat your best run',
      text: 'The last ring is green: the finish. Your best run is kept, and next time you race against yourself.',
      seconds: 7.5,
      draw: finish,
    },
  ],
};
export default tutorial;
