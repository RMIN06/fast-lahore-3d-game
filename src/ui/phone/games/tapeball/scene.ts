import type { Delivery, Shot, Side } from './rules';
import { ballAt } from './rules';

// The street of Tape-ball, drawn from behind the batter: old brick houses, a
// row of bulbs, a crate for stumps. Own drawing, no image files.

export type Phase = 'walk' | 'run' | 'flight' | 'after';
/** Where the ball goes after the bat, for the picture only. */
export interface Hit {
  side: Side;
  air: boolean;
  /** Metres to where it comes down or stops. */
  far: number;
  /** Highest point. */
  high: number;
  /** End point left/right. */
  x: number;
  caught: boolean;
}
export interface Scene {
  phase: Phase;
  /** Seconds in this phase. */
  t: number;
  runUp: number;
  ball: Delivery;
  shot: Shot | undefined;
  /** Seconds since the bat started; undefined while it waits. */
  swing: number | undefined;
  hit: Hit | undefined;
  /** The crate has been hit. */
  bowled: boolean;
  /** Help for beginners: a ring that closes when it is time. */
  ring: boolean;
  /** Which part of the board the mouse is over. */
  aim: Shot | undefined;
  aunty: Side | undefined;
  double: Side | undefined;
  shake: number;
}

const CAMERA = { y: 1.95, z: -3.4, look: 0.112 } as const;
/** Fielders: x, z. */
const FIELD: readonly (readonly [number, number])[] = [
  [-3, 9.5],
  [3.1, 8.5],
  [-2.2, 19],
  [2.4, 20.5],
];
const SHIRTS = ['#d9b44a', '#5d9c8a', '#b6574a', '#7c86c9'] as const;

export interface View {
  pen: CanvasRenderingContext2D;
  w: number;
  h: number;
}
/** Screen point and pixels per metre. */
function at(v: View, x: number, y: number, z: number) {
  const s = Math.max(v.w * 0.98, v.h * 0.82) / (z - CAMERA.z);
  return {
    x: v.w / 2 + x * s,
    y: v.h * (0.5 - CAMERA.look) + (CAMERA.y - y) * s,
    s,
  };
}
const poly = (
  v: View,
  color: string,
  ...points: [number, number, number][]
) => {
  v.pen.fillStyle = color;
  v.pen.beginPath();
  for (const [x, y, z] of points) {
    const p = at(v, x, y, z);
    v.pen.lineTo(p.x, p.y);
  }
  v.pen.fill();
};

const FAR = 27,
  NEAR = -1.6,
  HALF = 4.2;

/** Everything that stands still; drawn once per size. */
export function street(v: View): void {
  const { pen, w, h } = v;
  const horizon = at(v, 0, CAMERA.y, FAR).y;
  const sky = pen.createLinearGradient(0, 0, 0, horizon + 40);
  sky.addColorStop(0, '#2c2f6b');
  sky.addColorStop(0.45, '#a0527a');
  sky.addColorStop(0.8, '#f0935a');
  sky.addColorStop(1, '#ffd08a');
  pen.fillStyle = sky;
  pen.fillRect(0, 0, w, h);
  // Roofs far away, with a water tank and a kite.
  pen.fillStyle = '#6b3a5c';
  pen.beginPath();
  pen.moveTo(0, horizon);
  let x = 0;
  for (const [step, up] of [
    [0.16, 44],
    [0.12, 60],
    [0.14, 38],
    [0.16, 66],
    [0.13, 48],
    [0.15, 58],
    [0.14, 40],
  ] as const) {
    pen.lineTo(x * w, horizon - up);
    x += step;
    pen.lineTo(x * w, horizon - up);
  }
  pen.lineTo(w, horizon);
  pen.fill();
  pen.fillRect(w * 0.47, horizon - 84, 18, 18);
  pen.fillStyle = '#ffe08a';
  pen.save();
  pen.translate(w * 0.72, horizon - 178);
  pen.rotate(0.5);
  pen.fillRect(-6, -6, 12, 12);
  pen.restore();
  pen.strokeStyle = '#ffe9c0a0';
  pen.lineWidth = 0.7;
  pen.beginPath();
  pen.moveTo(w * 0.72, horizon - 172);
  pen.quadraticCurveTo(w * 0.7, horizon - 110, w * 0.56, horizon - 60);
  pen.stroke();

  // Ground: warm concrete, a lighter strip where everybody bowls.
  poly(v, '#8d6b62', [-9, 0, FAR], [9, 0, FAR], [9, 0, NEAR], [-9, 0, NEAR]);
  poly(
    v,
    '#a3806f',
    [-1.1, 0, FAR],
    [1.1, 0, FAR],
    [1.1, 0, NEAR],
    [-1.1, 0, NEAR],
  );
  poly(
    v,
    '#6e5250',
    [-HALF, 0, FAR],
    [-HALF + 0.25, 0, FAR],
    [-HALF + 0.25, 0, NEAR],
    [-HALF, 0, NEAR],
  );
  poly(
    v,
    '#6e5250',
    [HALF, 0, FAR],
    [HALF - 0.25, 0, FAR],
    [HALF - 0.25, 0, NEAR],
    [HALF, 0, NEAR],
  );
  // Chalk creases.
  for (const z of [1.1, 14.2])
    poly(
      v,
      '#f4e9dcb0',
      [-1.3, 0, z],
      [1.3, 0, z],
      [1.3, 0, z + 0.09],
      [-1.3, 0, z + 0.09],
    );

  // The wall at the end: painted wickets for the little ones, and a gate.
  const wall = 4.4;
  poly(
    v,
    '#a4553f',
    [-HALF, 0, FAR],
    [HALF, 0, FAR],
    [HALF, wall, FAR],
    [-HALF, wall, FAR],
  );
  poly(
    v,
    '#c97c55',
    [-HALF, wall - 0.35, FAR],
    [HALF, wall - 0.35, FAR],
    [HALF, wall, FAR],
    [-HALF, wall, FAR],
  );
  poly(
    v,
    '#2d6f78',
    [1.3, 0, FAR],
    [3.4, 0, FAR],
    [3.4, 3, FAR],
    [1.3, 3, FAR],
  );
  for (const sx of [-1.6, -1.3, -1])
    poly(
      v,
      '#f3e6d6',
      [sx, 0.05, FAR],
      [sx + 0.09, 0.05, FAR],
      [sx + 0.09, 1.2, FAR],
      [sx, 1.2, FAR],
    );

  // Houses left and right, from far to near.
  const houses = [
    { from: 20, to: FAR, high: 7.4, left: '#8a4a43', right: '#9b6247' },
    { from: 13.4, to: 20, high: 6.4, left: '#b0694a', right: '#7f4448' },
    { from: 6.6, to: 13.4, high: 7.8, left: '#92504a', right: '#b57a55' },
    { from: NEAR, to: 6.6, high: 6.8, left: '#a8604a', right: '#8a4a43' },
  ];
  for (const b of houses)
    for (const side of [-1, 1] as const) {
      const X = side * HALF;
      const color = side < 0 ? b.left : b.right;
      const slab = (
        fill: string,
        z0: number,
        z1: number,
        y0: number,
        y1: number,
        out = 0,
      ) =>
        poly(
          v,
          fill,
          [X - side * out, y0, z0],
          [X - side * out, y0, z1],
          [X - side * out, y1, z1],
          [X - side * out, y1, z0],
        );
      slab(color, b.from, b.to, 0, b.high);
      slab('#00000026', b.from, b.to, 0, 0.7);
      slab('#ffcf9a66', b.from, b.to, b.high - 0.3, b.high);
      const deep = b.to - b.from;
      const lit = (b.from + side) % 2 > 0;
      // Door, windows with a lattice, a small balcony.
      slab(
        side < 0 ? '#2f6a72' : '#4b3a6e',
        b.from + deep * 0.12,
        b.from + deep * 0.34,
        0,
        2.3,
        0.04,
      );
      for (const [p, y] of [
        [0.5, 1.1],
        [0.2, 4],
        [0.62, 4],
      ] as const) {
        const z0 = b.from + deep * p,
          z1 = z0 + deep * 0.22;
        slab('#efd9bd', z0 - 0.1, z1 + 0.1, y - 0.12, y + 1.52, 0.05);
        slab(lit === y > 2 ? '#ffd27d' : '#3a2b45', z0, z1, y, y + 1.4, 0.06);
        for (let k = 1; k < 4; k += 1)
          slab(
            '#7a4a35',
            z0 + ((z1 - z0) * k) / 4 - 0.03,
            z0 + ((z1 - z0) * k) / 4 + 0.03,
            y,
            y + 1.4,
            0.07,
          );
      }
      slab(
        '#5b3436',
        b.from + deep * 0.12,
        b.from + deep * 0.9,
        3.5,
        3.68,
        0.5,
      );
    }
  // Bulbs across the street.
  for (const z of [8, 15, 22]) {
    pen.strokeStyle = '#2b1c30';
    pen.lineWidth = Math.max(0.6, 9 / z);
    pen.beginPath();
    for (let i = 0; i <= 12; i += 1) {
      const u = i / 12;
      const p = at(v, -HALF + u * 2 * HALF, 5.4 - 1.1 * 4 * u * (1 - u), z);
      pen.lineTo(p.x, p.y);
    }
    pen.stroke();
    for (let i = 1; i < 12; i += 1) {
      const u = i / 12;
      const p = at(v, -HALF + u * 2 * HALF, 5.28 - 1.1 * 4 * u * (1 - u), z);
      const glow = pen.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s * 0.34);
      glow.addColorStop(0, '#fff3c8');
      glow.addColorStop(0.25, '#ffd77ac0');
      glow.addColorStop(1, '#ffd77a00');
      pen.fillStyle = glow;
      pen.fillRect(p.x - p.s * 0.4, p.y - p.s * 0.4, p.s * 0.8, p.s * 0.8);
    }
  }
  // Evening falls over the edges.
  const dusk = pen.createRadialGradient(
    w / 2,
    h * 0.45,
    h * 0.25,
    w / 2,
    h * 0.5,
    h * 0.8,
  );
  dusk.addColorStop(0, '#1b0f3000');
  dusk.addColorStop(1, '#1b0f3099');
  pen.fillStyle = dusk;
  pen.fillRect(0, 0, w, h);
}

const line = (
  v: View,
  color: string,
  wide: number,
  ...points: [number, number][]
) => {
  const { pen } = v;
  pen.strokeStyle = color;
  pen.lineWidth = wide;
  pen.beginPath();
  for (const [x, y] of points) pen.lineTo(x, y);
  pen.stroke();
};
function shadow(v: View, x: number, z: number, wide: number, dark = 0.3) {
  const p = at(v, x, 0, z);
  v.pen.fillStyle = `rgb(35 15 40 / ${dark})`;
  v.pen.beginPath();
  v.pen.ellipse(p.x, p.y, wide * p.s, wide * p.s * 0.28, 0, 0, Math.PI * 2);
  v.pen.fill();
}

/** Someone in the street, from the front. Arms in radians from hanging down. */
function person(
  v: View,
  x: number,
  z: number,
  shirt: string,
  pose: { step?: number; left?: number; right?: number; crouch?: number } = {},
) {
  const { pen } = v;
  shadow(v, x, z, 0.42);
  const p = at(v, x, 0, z),
    m = p.s;
  const low = (pose.crouch ?? 0) * 0.25;
  const step = pose.step ?? 0;
  pen.lineCap = pen.lineJoin = 'round';
  const hip = p.y - (0.86 - low) * m,
    neck = p.y - (1.42 - low) * m;
  for (const side of [-1, 1]) {
    const lift = Math.max(0, side * step) * 0.24 * m;
    line(
      v,
      '#ece4d6',
      0.17 * m,
      [p.x + side * 0.09 * m, hip],
      [p.x + side * (0.14 + low * 0.5) * m, p.y - 0.42 * m - lift * 0.6],
      [p.x + side * 0.13 * m, p.y - 0.07 * m - lift],
    );
    line(
      v,
      '#4a2f2c',
      0.1 * m,
      [p.x + side * 0.12 * m, p.y - 0.04 * m - lift],
      [p.x + side * 0.17 * m, p.y - 0.03 * m - lift],
    );
  }
  // Kameez: long, a little wider at the bottom.
  pen.fillStyle = shirt;
  pen.beginPath();
  pen.moveTo(p.x - 0.2 * m, neck + 0.04 * m);
  pen.quadraticCurveTo(p.x, neck - 0.05 * m, p.x + 0.2 * m, neck + 0.04 * m);
  pen.lineTo(p.x + 0.25 * m, hip + 0.22 * m);
  pen.lineTo(p.x - 0.25 * m, hip + 0.22 * m);
  pen.fill();
  let hand: [number, number] = [0, 0];
  for (const side of [-1, 1] as const) {
    const a = (side < 0 ? pose.left : pose.right) ?? 0.25;
    const sx = p.x + side * 0.2 * m,
      sy = neck + 0.08 * m;
    const ex = sx + side * Math.sin(a) * 0.3 * m,
      ey = sy + Math.cos(a) * 0.3 * m;
    const hx = ex + side * Math.sin(a * 1.08) * 0.27 * m,
      hy = ey + Math.cos(a * 1.08) * 0.27 * m;
    line(v, shirt, 0.12 * m, [sx, sy], [ex, ey]);
    line(v, '#a8703f', 0.09 * m, [ex, ey], [hx, hy]);
    if (side > 0) hand = [hx, hy];
  }
  pen.fillStyle = '#a8703f';
  pen.beginPath();
  pen.arc(p.x, neck - 0.13 * m, 0.125 * m, 0, Math.PI * 2);
  pen.fill();
  pen.fillStyle = '#20151a';
  pen.beginPath();
  pen.arc(p.x, neck - 0.16 * m, 0.13 * m, Math.PI * 1.02, Math.PI * 1.98);
  pen.fill();
  return { x: hand[0], y: hand[1], s: m };
}

/** White tape with one red strip that shows where the ball will move. */
function ballDot(
  v: View,
  x: number,
  y: number,
  r: number,
  swing: number,
  spin: number,
) {
  const { pen } = v;
  r = Math.max(3, r * 1.35);
  pen.save();
  pen.translate(x, y);
  pen.fillStyle = '#fbf7ee';
  pen.beginPath();
  pen.arc(0, 0, r, 0, Math.PI * 2);
  pen.fill();
  pen.clip();
  pen.rotate(swing ? Math.sign(swing) * 0.9 : Math.sin(spin) * 0.12);
  pen.fillStyle = '#d63a32';
  pen.fillRect(-r * 0.3, -r * 1.1, r * 0.6, r * 2.2);
  pen.restore();
  pen.strokeStyle = '#5a3a3a90';
  pen.lineWidth = Math.max(0.5, r * 0.1);
  pen.beginPath();
  pen.arc(x, y, r, 0, Math.PI * 2);
  pen.stroke();
}

const ease = (t: number) => 1 - (1 - t) ** 3;
const RADIUS = 0.05;
/** The bat meets the ball this long after the key (s). */
export const SWING = 0.05;

/** Bat angle through the shot, by its kind. */
function batPose(shot: Shot | undefined, swing: number | undefined) {
  if (swing === undefined || !shot)
    return { angle: 0.35, reach: 0, lift: 0, lean: 0 };
  const hitAt = Math.min(1, swing / SWING),
    after = Math.min(1, Math.max(0, swing - SWING) / 0.2);
  if (shot === 'block')
    return { angle: 0.35 - 0.3 * hitAt, reach: 0.2 * hitAt, lift: 0, lean: 0 };
  const side = shot.endsWith('left') ? -1 : shot.endsWith('right') ? 1 : 0;
  const loft = shot.startsWith('loft') ? 1 : 0;
  const through = ease(after);
  return {
    angle:
      0.35 + 0.5 * (1 - hitAt) - (side || 0.25) * (0.6 * hitAt + 1.7 * through),
    reach: 0.34 * hitAt,
    lift: (0.25 + 0.65 * loft) * through,
    lean: side * 0.1 * hitAt,
  };
}

function batter(v: View, scene: Scene) {
  const { pen } = v;
  const x = -0.62,
    z = 0.35;
  shadow(v, x, z, 0.5, 0.38);
  const p = at(v, x, 0, z),
    m = p.s;
  const pose = batPose(scene.shot, scene.swing);
  const tap =
    scene.phase === 'run' && !scene.swing
      ? Math.max(0, Math.sin(scene.t * 9)) * 0.05
      : 0;
  pen.lineCap = pen.lineJoin = 'round';
  // Legs apart, seen from behind.
  for (const side of [-1, 1])
    line(
      v,
      side < 0 ? '#d9d2c6' : '#efe9dd',
      0.19 * m,
      [p.x + side * 0.08 * m, p.y - 0.84 * m],
      [p.x + side * 0.19 * m, p.y - 0.44 * m],
      [p.x + side * 0.2 * m, p.y - 0.06 * m],
    );
  const hx = p.x + (0.12 + pose.lean) * m,
    neck = p.y - 1.4 * m;
  // Hands and bat.
  const hand: [number, number] = [
    p.x + (0.42 + pose.reach + pose.lean) * m,
    p.y - (0.8 + pose.lift + tap) * m,
  ];
  const a = pose.angle;
  const tip: [number, number] = [
    hand[0] - Math.sin(a) * 0.72 * m,
    hand[1] + Math.cos(a) * 0.72 * m,
  ];
  // Kameez, green like a hundred street teams.
  pen.fillStyle = '#2c8a6a';
  pen.beginPath();
  pen.moveTo(hx - 0.24 * m, neck + 0.06 * m);
  pen.quadraticCurveTo(hx, neck - 0.06 * m, hx + 0.22 * m, neck + 0.05 * m);
  pen.lineTo(p.x + 0.26 * m, p.y - 0.64 * m);
  pen.lineTo(p.x - 0.27 * m, p.y - 0.64 * m);
  pen.fill();
  pen.fillStyle = '#ffffffd0';
  pen.font = `700 ${0.24 * m}px sans-serif`;
  pen.textAlign = 'center';
  pen.fillText('7', hx - 0.02 * m, neck + 0.42 * m);
  line(
    v,
    '#2c8a6a',
    0.13 * m,
    [hx + 0.18 * m, neck + 0.12 * m],
    [(hx + hand[0]) / 2 + 0.1 * m, (neck + hand[1]) / 2 + 0.06 * m],
  );
  line(
    v,
    '#a8703f',
    0.1 * m,
    [(hx + hand[0]) / 2 + 0.1 * m, (neck + hand[1]) / 2 + 0.06 * m],
    hand,
  );
  line(
    v,
    '#3a2620',
    0.05 * m,
    [hand[0] + Math.sin(a) * 0.12 * m, hand[1] - Math.cos(a) * 0.12 * m],
    hand,
  );
  const shoulder: [number, number] = [
    hand[0] + (tip[0] - hand[0]) * 0.2,
    hand[1] + (tip[1] - hand[1]) * 0.2,
  ];
  line(v, '#8a5a2c', 0.135 * m, shoulder, tip);
  line(v, '#e2b878', 0.105 * m, shoulder, tip);
  if (
    scene.swing !== undefined &&
    scene.swing < 0.2 &&
    scene.shot !== 'block'
  ) {
    pen.strokeStyle = `rgb(255 244 214 / ${0.5 * (1 - scene.swing / 0.2)})`;
    pen.lineWidth = 0.12 * m;
    pen.beginPath();
    pen.arc(hand[0], hand[1], 0.66 * m, Math.PI * 0.12, Math.PI * 0.75);
    pen.stroke();
  }
  // Head with a cap turned back.
  pen.fillStyle = '#20151a';
  pen.beginPath();
  pen.arc(hx + 0.02 * m, neck - 0.13 * m, 0.135 * m, 0, Math.PI * 2);
  pen.fill();
  pen.fillStyle = '#c2453a';
  pen.beginPath();
  pen.arc(
    hx + 0.02 * m,
    neck - 0.15 * m,
    0.145 * m,
    Math.PI * 0.95,
    Math.PI * 2.05,
  );
  pen.fill();
}

/** The crate that serves as stumps. */
function crate(v: View, bowled: boolean, t: number) {
  const { pen } = v;
  const p = at(v, 0, 0, -0.35),
    m = p.s;
  const k = bowled ? ease(Math.min(1, t / 0.5)) : 0;
  pen.save();
  pen.translate(p.x + k * 0.2 * m, p.y);
  pen.rotate(k * 0.9);
  pen.globalAlpha = 0.94;
  for (const y of [0, 0.37]) {
    pen.fillStyle = y ? '#e0503c' : '#2f76c0';
    pen.fillRect(-0.17 * m, -(y + 0.36) * m, 0.34 * m, 0.35 * m);
    pen.fillStyle = '#00000038';
    for (let i = 0; i < 3; i += 1)
      pen.fillRect(-0.13 * m, -(y + 0.3 - i * 0.1) * m, 0.26 * m, 0.045 * m);
  }
  pen.restore();
}

function zone(v: View, shot: Shot) {
  const { pen, w, h } = v;
  const [x, y, zw, zh] =
    shot === 'block'
      ? [w / 3, h * 0.5, w / 3, h * 0.5]
      : shot === 'ground-left'
        ? [0, h * 0.5, w / 3, h * 0.5]
        : shot === 'ground-right'
          ? [(w * 2) / 3, h * 0.5, w / 3, h * 0.5]
          : [
              shot === 'loft-left'
                ? 0
                : shot === 'loft-right'
                  ? (w * 2) / 3
                  : w / 3,
              0,
              w / 3,
              h * 0.5,
            ];
  pen.fillStyle = '#ffffff12';
  pen.strokeStyle = '#ffffff50';
  pen.lineWidth = 1;
  pen.beginPath();
  pen.roundRect(x + 4, y + 4, zw - 8, zh - 8, 10);
  pen.fill();
  pen.stroke();
}
/** Which shot a click at this place means. */
export function shotAt(x: number, y: number): Shot {
  const side: Side = x < 1 / 3 ? 'left' : x > 2 / 3 ? 'right' : 'straight';
  if (y < 0.5) return `loft-${side}`;
  return side === 'straight' ? 'block' : `ground-${side}`;
}

function sign(v: View, text: string, side: Side, color: string) {
  const { pen } = v;
  const p =
    side === 'straight'
      ? at(v, 0, 5.1, FAR)
      : at(v, side === 'left' ? -HALF : HALF, 3.1, 10);
  pen.font = '700 11px sans-serif';
  const wide = pen.measureText(text).width + 14;
  const x = Math.max(wide / 2 + 6, Math.min(v.w - wide / 2 - 6, p.x));
  pen.fillStyle = color;
  pen.beginPath();
  pen.roundRect(x - wide / 2, p.y - 10, wide, 20, 6);
  pen.fill();
  pen.fillStyle = '#fff';
  pen.textAlign = 'center';
  pen.fillText(text, x, p.y + 4);
}

export function draw(v: View, back: CanvasImageSource, scene: Scene): void {
  const { pen } = v;
  pen.save();
  if (scene.shake)
    pen.translate(
      Math.sin(scene.t * 90) * scene.shake * 4,
      Math.cos(scene.t * 70) * scene.shake * 3,
    );
  pen.drawImage(back, 0, 0, v.w, v.h);
  if (scene.aunty) sign(v, 'Aunty is home', scene.aunty, '#8d3fa8');
  if (scene.double) sign(v, 'Counts double', scene.double, '#1a8c98');
  if (scene.aim) zone(v, scene.aim);
  const { hit, ball } = scene;
  const flown =
    scene.phase === 'after' && hit
      ? Math.min(1, scene.t / (hit.air ? 1.25 : 1.05))
      : 0;

  // Fielders; the nearest one goes for the ball.
  let runner = -1;
  if (hit && scene.phase === 'after') {
    let least = Infinity;
    FIELD.forEach(([x, z], i) => {
      const d = Math.hypot(x - hit.x, z - hit.far);
      if (d < least) [least, runner] = [d, i];
    });
  }
  const order = [...FIELD.keys()].sort((a, b) => FIELD[b]![1] - FIELD[a]![1]);
  const field = (i: number) => {
    const [x, z] = FIELD[i]!;
    const goes = i === runner && hit && hit.far < FAR && hit.far > 1;
    const k = goes ? ease(flown) * (hit.caught ? 1 : 0.8) : 0;
    const up = goes && hit.caught && flown > 0.6;
    person(
      v,
      x + ((hit?.x ?? x) - x) * k,
      z + ((hit?.far ?? z) - z) * k + (goes ? 0.3 : 0),
      SHIRTS[i]!,
      {
        crouch: scene.phase === 'flight' ? 0.7 : 0.25,
        step: goes && flown < 1 ? Math.sin(scene.t * 16) : 0,
        left: up ? 2.7 : 0.3,
        right: up ? 2.7 : 0.3,
      },
    );
  };
  for (const i of order) if (FIELD[i]![1] > 15) field(i);

  // The bowler: a run-up of six metres, then the arm comes over.
  let hand: { x: number; y: number; s: number } | undefined;
  if (scene.phase === 'walk' || scene.phase === 'run') {
    const u = scene.phase === 'run' ? Math.min(1, scene.t / scene.runUp) : 0;
    const arm = u > 0.72 ? 0.3 + ((u - 0.72) / 0.28) * 2.75 : 0.3;
    hand = person(v, -0.05, 20.8 - u * 6, '#3f51a8', {
      step: scene.phase === 'run' ? Math.sin(u * 26) : 0,
      right: arm,
      left: u > 0.72 ? 2.4 - (u - 0.72) * 6 : 0.4,
    });
  } else
    person(v, -0.05, 14.4 - Math.min(1, scene.t * 1.2) * 0.8, '#3f51a8', {
      right: 0.5,
      left: 0.5,
      crouch: 0.4,
    });
  for (const i of order) if (FIELD[i]![1] <= 15) field(i);

  if (hand) ballDot(v, hand.x, hand.y, RADIUS * hand.s * 1.5, ball.swing, 0);

  const drawBall = () => {
    if (scene.phase === 'flight' || (scene.phase === 'after' && !hit)) {
      const t =
        scene.phase === 'flight'
          ? scene.t / ball.time
          : 1 + Math.min(scene.t / ball.time, 0.16);
      if (scene.phase === 'after' && (scene.bowled || t >= 1.16)) return;
      const [x, y, z] = ballAt(ball, t);
      shadow(v, x, Math.max(z, -1.4), 0.09, 0.4);
      const p = at(v, x, y, z);
      ballDot(v, p.x, p.y, RADIUS * p.s * 1.25, ball.swing, scene.t * 30);
      return;
    }
    if (scene.phase !== 'after' || !hit) return;
    if (hit.caught && flown >= 1) return;
    const k = hit.air ? flown : ease(flown);
    const x = ball.x + (hit.x - ball.x) * k,
      z = 0.3 + (hit.far - 0.3) * k;
    const y = hit.air
      ? 0.7 * (1 - k) + 4 * hit.high * k * (1 - k) + (hit.caught ? 1.9 * k : 0)
      : 0.05 + 0.3 * Math.abs(Math.sin(k * 15)) * (1 - k);
    // Behind a roof or the end wall it is gone.
    if (Math.abs(x) > HALF ? y < 7 : z > FAR && y < 4.4) return;
    if (Math.abs(x) < HALF && z < FAR) shadow(v, x, z, 0.09, 0.4);
    const p = at(v, x, y, z);
    if (p.x > -20 && p.x < v.w + 20)
      ballDot(v, p.x, p.y, RADIUS * p.s * 1.25, 0, scene.t * 30);
  };
  if (scene.phase === 'flight' && scene.ring && ball) {
    // Closes on the spot where the ball will be, at the moment to play.
    const [x, y] = ballAt(ball, 1);
    const p = at(v, x, y, 0);
    const left = Math.max(0, 1 - scene.t / (ball.time - SWING));
    pen.strokeStyle = left < 0.06 ? '#ffe27a' : '#ffffff80';
    pen.lineWidth = left < 0.06 ? 3 : 1.6;
    pen.beginPath();
    pen.arc(p.x, p.y, 10 + left * 60, 0, Math.PI * 2);
    pen.stroke();
  }
  const near = scene.phase === 'flight' && scene.t > ball.time;
  if (!near) drawBall();
  crate(v, scene.bowled, scene.t);
  batter(v, scene);
  if (near) drawBall();
  pen.restore();
}
