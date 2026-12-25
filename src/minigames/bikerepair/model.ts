import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FONT } from '../free/tag';
import { lathe, loft, piece, rod, rot, tube, Workshop } from '../sports/props';
import type { Bike } from './rules';

// The small motorbike from close up. Own work, no brand. Its frame: x forward,
// y up, z to the right; the wheels stand at x = ±0.6. The workshop turns it
// round, so that one looks at its left side.

type P3 = readonly [number, number, number];
type G = THREE.BufferGeometry;

const STEEL = 0x8f9498,
  ALU = 0xb2b5b6,
  CHROME = 0xd3d6da,
  BLACK = 0x141416,
  RUBBER = 0x1a1a1b;
const R = 0.285,
  WB = 0.6;
/** The barrel leans far forward. */
const LEAN = (62 * Math.PI) / 180;
const FOOT: P3 = [0.1, 0.385, 0];
const up = (d: number, side = 0, lift = 0): P3 => [
  FOOT[0] + Math.sin(LEAN) * d - Math.cos(LEAN) * lift,
  FOOT[1] + Math.cos(LEAN) * d + Math.sin(LEAN) * lift,
  side,
];

/** Where things are, for the hands, the eyes and the signs. */
export const AT = {
  dial: [0.385, 0.965, 0],
  key: [0.345, 0.962, 0.075],
  tap: [0.1, 0.692, -0.078],
  lid: [0.17, 0.9, 0],
  carb: [0.05, 0.575, -0.03],
  plug: up(0.205, -0.085),
  test: up(0.15, -0.075, 0.095),
  panel: [-0.19, 0.6, -0.1],
  filter: [-0.19, 0.6, -0.07],
  chain: [-0.42, 0.3, -0.08],
  kick: [-0.04, 0.31, 0.12],
  throttle: [0.21, 1.0, 0.33],
  gear: [0.05, 0.25, -0.15],
  bottle: [-0.18, 0.13, -0.62],
  brush: [0.22, 0.03, -0.6],
  pipeEnd: [-0.9, 0.335, 0.145],
} satisfies Record<string, P3>;

const cyl = (
  r0: number,
  r1: number,
  h: number,
  at: P3,
  color: number,
  rough = 0.6,
  metal = 0,
  turn?: THREE.Matrix4,
  n = 20,
) =>
  piece(
    new THREE.CylinderGeometry(r0, r1, h, n),
    color,
    rough,
    metal,
    at,
    turn,
  );
const soft = (
  s: P3,
  r: number,
  at: P3,
  color: number,
  rough: number,
  metal = 0,
  turn?: THREE.Matrix4,
) => piece(new RoundedBoxGeometry(...s, 2, r), color, rough, metal, at, turn);
/** Cylinders along z (across the bike) and along x. */
const ACROSS = rot(Math.PI / 2),
  ALONG = rot(0, 0, Math.PI / 2);
const bar = (
  points: readonly P3[],
  r: number,
  color: number,
  rough = 0.4,
  metal = 0.8,
  around = 10,
) =>
  piece(tube(points, r, false, points.length * 6, around), color, rough, metal);

/** Rounded body through (x, middle height, half width, half height). */
function shell(
  rows: readonly (readonly [number, number, number, number])[],
  power = 0.8,
  n = 28,
): G {
  // A smooth line through the given rows, so no edges show from near.
  const curve = (k: 1 | 2 | 3) =>
    new THREE.CatmullRomCurve3(
      rows.map((r) => new THREE.Vector3(r[0], r[k], 0)),
      false,
      'centripetal',
    );
  const y = curve(1),
    w = curve(2),
    h = curve(3),
    steps = rows.length * 5;
  const rings = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      c = y.getPoint(t),
      hw = w.getPoint(t).y,
      hh = h.getPoint(t).y;
    return Array.from({ length: n }, (_, k) => {
      const a = (k / n) * Math.PI * 2;
      const s = (v: number) => Math.sign(v) * Math.abs(v) ** power;
      return new THREE.Vector3(
        c.x,
        c.y + hh * s(Math.sin(a)),
        hw * s(Math.cos(a)),
      );
    });
  });
  return loft(rings, 0.9);
}

/** Curved plate over a wheel, from one angle to another (degrees, 0 = front). */
function guard(x: number, from: number, to: number, r: number, wide: number) {
  const n = 40;
  const rings = Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    const line = [
      [-wide, -0.028],
      [-wide * 0.86, -0.008],
      [-wide * 0.45, 0.004],
      [0, 0.008],
      [wide * 0.45, 0.004],
      [wide * 0.86, -0.008],
      [wide, -0.028],
      [wide * 0.86, -0.012],
      [0, 0.003],
      [-wide * 0.86, -0.012],
    ];
    return line.map(
      ([z, d]) =>
        new THREE.Vector3(
          x + (r + d!) * Math.cos(a),
          R + (r + d!) * Math.sin(a),
          z,
        ),
    );
  });
  return loft(rings, 0.7);
}

/** One wheel around the origin; the axle lies along z. */
function wheel(rear: boolean): G[] {
  const out: G[] = [];
  out.push(
    piece(new THREE.TorusGeometry(R - 0.032, 0.0315, 14, 72), RUBBER, 0.93),
    piece(
      lathe(
        [
          [R - 0.062, -0.021],
          [R - 0.052, -0.022],
          [R - 0.046, -0.014],
          [R - 0.056, -0.008],
          [R - 0.056, 0.008],
          [R - 0.046, 0.014],
          [R - 0.052, 0.022],
          [R - 0.062, 0.021],
          [R - 0.064, 0],
          [R - 0.062, -0.021],
        ],
        72,
      ),
      CHROME,
      0.16,
      1,
      undefined,
      ACROSS,
    ),
  );
  // Tread: two rows of blocks and a rib.
  for (let i = 0; i < 64; i += 1) {
    const a = (i / 64) * Math.PI * 2,
      z = i % 2 ? 0.012 : -0.012;
    out.push(
      piece(
        new THREE.BoxGeometry(0.006, 0.017, 0.015),
        0x202021,
        0.95,
        0,
        [Math.cos(a) * (R - 0.003), Math.sin(a) * (R - 0.003), z],
        rot(0, 0, a),
      ),
    );
  }
  const hub = rear ? 0.06 : 0.055;
  out.push(
    piece(
      lathe(
        [
          [0.012, -0.052],
          [0.03, -0.05],
          [hub, -0.04],
          [hub + 0.004, -0.034],
          [hub - 0.004, -0.028],
          [hub - 0.006, 0.026],
          [hub + 0.004, 0.032],
          [hub + 0.002, 0.04],
          [0.02, 0.05],
          [0.012, 0.052],
        ],
        36,
      ),
      ALU,
      0.42,
      0.85,
      undefined,
      ACROSS,
    ),
    cyl(0.0085, 0.0085, 0.2, [0, 0, 0], STEEL, 0.4, 0.9, ACROSS, 12),
    cyl(0.014, 0.014, 0.012, [0, 0, 0.096], STEEL, 0.35, 0.9, ACROSS, 6),
    cyl(0.014, 0.014, 0.012, [0, 0, -0.096], STEEL, 0.35, 0.9, ACROSS, 6),
  );
  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2,
      side = i % 2 ? 1 : -1,
      lead = (i % 4 < 2 ? 1 : -1) * 0.62;
    out.push(
      piece(
        rod(
          [Math.cos(a + lead) * hub, Math.sin(a + lead) * hub, side * 0.031],
          [Math.cos(a) * (R - 0.06), Math.sin(a) * (R - 0.06), side * 0.004],
          0.0016,
          5,
        ),
        CHROME,
        0.2,
        1,
      ),
    );
  }
  return out;
}

/** Toothed wheel around the origin, across the bike. */
function sprocket(r: number, teeth: number): G {
  const s = new THREE.Shape();
  for (let i = 0; i < teeth; i += 1)
    for (const [f, d] of [
      [0, -0.004],
      [0.3, -0.003],
      [0.45, 0.005],
      [0.55, 0.005],
      [0.7, -0.003],
    ] as const) {
      const a = ((i + f) / teeth) * Math.PI * 2;
      const x = Math.cos(a) * (r + d),
        y = Math.sin(a) * (r + d);
      if (i || f) s.lineTo(x, y);
      else s.moveTo(x, y);
    }
  s.closePath();
  if (r > 0.05)
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2,
        h = new THREE.Path();
      h.absarc(
        Math.cos(a) * r * 0.64,
        Math.sin(a) * r * 0.64,
        r * 0.2,
        0,
        7,
        true,
      );
      s.holes.push(h);
    }
  return piece(
    new THREE.ExtrudeGeometry(s, {
      depth: 0.005,
      bevelEnabled: false,
      curveSegments: 10,
    }),
    0x6d6f70,
    0.45,
    0.9,
  );
}

const plate = (
  points: readonly (readonly [number, number])[],
  depth: number,
  bevel: number,
) => {
  const s = new THREE.Shape();
  // Corners are cut round.
  points.forEach((p, i) => {
    const a = points[(i + points.length - 1) % points.length]!,
      b = points[(i + 1) % points.length]!;
    const near = (q: readonly [number, number]) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]),
        k = Math.min(0.45, 0.028 / l);
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k] as const;
    };
    const from = near(a),
      to = near(b);
    if (i) s.lineTo(...from);
    else s.moveTo(...from);
    s.quadraticCurveTo(p[0], p[1], ...to);
  });
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
};

const PANEL = [
  [-0.02, 0.675],
  [-0.3, 0.695],
  [-0.365, 0.62],
  [-0.24, 0.5],
  [-0.06, 0.52],
] as const;

function frameParts(): G[] {
  const out: G[] = [];
  const f = (points: readonly P3[], r = 0.014) =>
    out.push(bar(points, r, BLACK, 0.35, 0.1));
  const head: P3 = [0.352, 0.8, 0],
    yoke: P3 = [0.325, 0.9, 0];
  f([head, [0.12, 0.665, 0], [-0.1, 0.62, 0], [-0.13, 0.44, 0]], 0.019);
  f(
    [
      [0.36, 0.77, 0],
      [0.31, 0.6, 0],
      [0.24, 0.52, 0],
    ],
    0.013,
  );
  out.push(
    cyl(
      0.024,
      0.024,
      0.15,
      [0.34, 0.845, 0],
      BLACK,
      0.35,
      0.1,
      rot(0, 0, 0.26),
    ),
  );
  for (const s of [-1, 1]) {
    f([
      [0.02, 0.655, s * 0.03],
      [-0.3, 0.69, s * 0.078],
      [-0.62, 0.735, s * 0.08],
      [-0.8, 0.755, s * 0.07],
    ]);
    f(
      [
        [-0.12, 0.45, s * 0.05],
        [-0.3, 0.56, s * 0.075],
        [-0.46, 0.7, s * 0.08],
      ],
      0.011,
    );
    // Swinging arm.
    out.push(
      bar(
        [
          [-0.08, 0.335, s * 0.062],
          [-0.35, 0.305, s * 0.072],
          [-WB - 0.03, R, s * 0.082],
        ],
        0.014,
        BLACK,
        0.35,
        0.1,
      ),
      soft([0.075, 0.03, 0.012], 0.004, [-WB, R, s * 0.09], STEEL, 0.4, 0.8),
    );
    // Shock absorber with its spring.
    const a = new THREE.Vector3(-WB + 0.005, R + 0.035, s * 0.112),
      b = new THREE.Vector3(-0.475, 0.7, s * 0.108);
    const n = new THREE.Vector3().subVectors(b, a).normalize(),
      side = new THREE.Vector3(0, 0, 1),
      third = new THREE.Vector3().crossVectors(n, side);
    const helix = Array.from({ length: 109 }, (_, i) => {
      const t = i / 108,
        w = t * Math.PI * 2 * 9;
      const p = a.clone().lerp(b, 0.24 + 0.62 * t);
      p.addScaledVector(side, 0.0235 * Math.cos(w)).addScaledVector(
        third,
        0.0235 * Math.sin(w),
      );
      return p;
    });
    out.push(
      piece(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(helix),
          216,
          0.0042,
          6,
        ),
        CHROME,
        0.15,
        1,
      ),
      piece(rod(a.toArray(), b.toArray(), 0.0125, 12), 0x3a3c3e, 0.35, 0.8),
      piece(
        rod(a.toArray(), a.clone().lerp(b, 0.3).toArray(), 0.02, 14),
        CHROME,
        0.18,
        1,
      ),
      piece(
        rod(a.clone().lerp(b, 0.84).toArray(), b.toArray(), 0.0275, 14),
        CHROME,
        0.16,
        1,
      ),
    );
    // Fork.
    out.push(
      piece(
        rod([WB, R, s * 0.075], [0.455, 0.62, s * 0.075], 0.0235, 16),
        ALU,
        0.38,
        0.85,
      ),
      piece(
        rod([0.455, 0.62, s * 0.075], [0.332, 0.905, s * 0.075], 0.0155, 14),
        CHROME,
        0.12,
        1,
      ),
      cyl(
        0.026,
        0.026,
        0.03,
        [0.45, 0.632, s * 0.075],
        BLACK,
        0.7,
        0,
        rot(0, 0, 0.406),
      ),
      // Indicators.
      bar(
        [
          [0.4, 0.8, s * 0.07],
          [0.41, 0.8, s * 0.13],
        ],
        0.005,
        BLACK,
        0.5,
        0,
      ),
      piece(new THREE.SphereGeometry(0.026, 16, 12), 0xd9760a, 0.12, 0, [
        0.412,
        0.8,
        s * 0.15,
      ]),
      bar(
        [
          [-0.8, 0.7, s * 0.05],
          [-0.82, 0.695, s * 0.12],
        ],
        0.005,
        BLACK,
        0.5,
        0,
      ),
      piece(new THREE.SphereGeometry(0.026, 16, 12), 0xd9760a, 0.12, 0, [
        -0.822,
        0.695,
        s * 0.14,
      ]),
      // Foot rests.
      bar(
        [
          [0, 0.215, s * 0.06],
          [0, 0.21, s * 0.19],
        ],
        0.009,
        BLACK,
        0.5,
        0.3,
      ),
      cyl(0.017, 0.017, 0.09, [0, 0.21, s * 0.2], RUBBER, 0.9, 0, ACROSS, 14),
      bar(
        [
          [-0.35, 0.33, s * 0.09],
          [-0.36, 0.33, s * 0.17],
        ],
        0.007,
        BLACK,
        0.5,
        0.3,
      ),
      cyl(
        0.014,
        0.014,
        0.075,
        [-0.36, 0.33, s * 0.18],
        RUBBER,
        0.9,
        0,
        ACROSS,
        14,
      ),
      // Mirrors.
      bar(
        [
          [0.262, 1.02, s * 0.22],
          [0.268, 1.1, s * 0.245],
          [0.285, 1.18, s * 0.28],
        ],
        0.0048,
        BLACK,
        0.4,
        0.4,
        8,
      ),
    );
  }
  out.push(
    soft(
      [0.05, 0.03, 0.19],
      0.008,
      [0.332, 0.91, 0],
      ALU,
      0.4,
      0.8,
      rot(0, 0, 0.25),
    ),
    soft(
      [0.055, 0.035, 0.19],
      0.008,
      [0.375, 0.79, 0],
      BLACK,
      0.4,
      0.2,
      rot(0, 0, 0.25),
    ),
    // Handlebar with grips and levers.
    bar(
      [
        [0.2, 1.0, -0.36],
        [0.262, 1.022, -0.225],
        [0.322, 0.945, -0.09],
        [0.33, 0.935, 0],
        [0.322, 0.945, 0.09],
        [0.262, 1.022, 0.225],
        [0.2, 1.0, 0.36],
      ],
      0.011,
      CHROME,
      0.14,
      1,
      14,
    ),
    piece(
      rod([0.232, 1.012, -0.29], [0.196, 0.9985, -0.37], 0.0185, 16),
      RUBBER,
      0.85,
    ),
    ...[-1, 1].flatMap((s) => [
      soft(
        [0.045, 0.036, 0.05],
        0.01,
        [0.252, 1.02, s * 0.25],
        BLACK,
        0.45,
        0.2,
      ),
      bar(
        [
          [0.275, 1.018, s * 0.245],
          [0.292, 1.008, s * 0.3],
          [0.262, 0.994, s * 0.385],
        ],
        0.0048,
        ALU,
        0.3,
        0.9,
        8,
      ),
      // Cables from the levers.
      bar(
        [
          [0.275, 1.02, s * 0.235],
          [0.36, 1.06, s * 0.16],
          [0.41, 0.95, s * 0.07],
          [0.37, 0.76, s * 0.05],
          [0.24, 0.62, s * 0.035],
        ],
        0.0035,
        BLACK,
        0.6,
        0,
        6,
      ),
    ]),
    // Centre stand, folded down.
    bar(
      [
        [-0.1, 0.24, -0.07],
        [-0.16, 0.12, -0.115],
        [-0.18, 0.012, -0.15],
      ],
      0.011,
      BLACK,
      0.45,
      0.2,
    ),
    bar(
      [
        [-0.1, 0.24, 0.07],
        [-0.16, 0.12, 0.115],
        [-0.18, 0.012, 0.15],
      ],
      0.011,
      BLACK,
      0.45,
      0.2,
    ),
    bar(
      [
        [-0.16, 0.12, -0.11],
        [-0.16, 0.12, 0.11],
      ],
      0.008,
      BLACK,
      0.45,
      0.2,
    ),
    // Rack and grab rail.
    bar(
      [
        [-0.5, 0.79, -0.118],
        [-0.7, 0.835, -0.122],
        [-0.88, 0.845, -0.085],
        [-0.905, 0.846, 0],
        [-0.88, 0.845, 0.085],
        [-0.7, 0.835, 0.122],
        [-0.5, 0.79, 0.118],
      ],
      0.008,
      CHROME,
      0.14,
      1,
    ),
    ...[-0.72, -0.78, -0.84].map((x) =>
      bar(
        [
          [x, 0.84, -0.112],
          [x, 0.842, 0.112],
        ],
        0.0055,
        CHROME,
        0.16,
        1,
        8,
      ),
    ),
    // What carries the seat, the tail lamp and the plate.
    soft([0.36, 0.034, 0.17], 0.01, [-0.22, 0.755, 0], BLACK, 0.7),
    soft(
      [0.3, 0.036, 0.17],
      0.01,
      [-0.52, 0.765, 0],
      BLACK,
      0.7,
      0,
      rot(0, 0, -0.06),
    ),
    ...[-1, 1].map((s) =>
      bar(
        [
          [-0.78, 0.752, s * 0.071],
          [-0.86, 0.745, s * 0.045],
          [-0.885, 0.7, s * 0.03],
          [-0.905, 0.62, s * 0.03],
        ],
        0.0075,
        BLACK,
        0.45,
        0.2,
        10,
      ),
    ),
    // Tail lamp and a blank plate.
    soft([0.05, 0.062, 0.1], 0.014, [-0.885, 0.7, 0], BLACK, 0.4),
    soft([0.03, 0.05, 0.088], 0.012, [-0.906, 0.702, 0], 0x9d0d10, 0.12),
    soft(
      [0.006, 0.11, 0.19],
      0.002,
      [-0.915, 0.575, 0],
      0xd6d3c4,
      0.5,
      0,
      rot(0, 0, -0.12),
    ),
    // Seat: vinyl with cross seams.
    piece(
      shell(
        [
          [0.045, 0.79, 0.05, 0.02],
          [0, 0.785, 0.085, 0.036],
          [-0.12, 0.787, 0.107, 0.045],
          [-0.32, 0.787, 0.117, 0.046],
          [-0.52, 0.806, 0.117, 0.047],
          [-0.64, 0.818, 0.108, 0.042],
          [-0.685, 0.818, 0.07, 0.025],
        ],
        0.62,
      ),
      0x1b1b1d,
      0.55,
    ),
    // Chrome guards.
    piece(guard(-WB, 24, 176, R + 0.045, 0.063), CHROME, 0.14, 1),
    // Exhaust on the right.
    bar(
      [
        [0.25, 0.43, 0.02],
        [0.3, 0.33, 0.05],
        [0.26, 0.225, 0.095],
        [0.1, 0.19, 0.125],
        [-0.12, 0.2, 0.135],
        [-0.3, 0.232, 0.14],
      ],
      0.0165,
      CHROME,
      0.14,
      1,
      16,
    ),
    piece(
      lathe(
        [
          [0, 0],
          [0.02, 0],
          [0.036, 0.05],
          [0.041, 0.1],
          [0.041, 0.5],
          [0.036, 0.555],
          [0.013, 0.57],
          [0.012, 0.6],
          [0.009, 0.6],
          [0.009, 0.57],
          [0, 0.57],
        ],
        28,
      ),
      CHROME,
      0.13,
      1,
      [-0.3, 0.232, 0.14],
      rot(0, 0, Math.PI / 2 - 0.172),
    ),
  );
  // Seams of the seat.
  for (const x of [-0.14, -0.22, -0.3, -0.38, -0.46])
    out.push(
      bar(
        [
          [x, 0.805, -0.109],
          [x, 0.829, -0.075],
          [x, 0.835, 0],
          [x, 0.829, 0.075],
          [x, 0.805, 0.109],
        ],
        0.0024,
        0x0c0c0d,
        0.7,
        0,
        5,
      ),
    );
  void yoke;
  return out;
}

function engineParts(): G[] {
  const out: G[] = [];
  const casing = piece(
    plate(
      [
        [-0.16, 0.25],
        [-0.06, 0.205],
        [0.08, 0.205],
        [0.15, 0.26],
        [0.155, 0.36],
        [0.07, 0.445],
        [-0.1, 0.44],
        [-0.175, 0.35],
      ],
      0.15,
      0.012,
    ),
    ALU,
    0.5,
    0.75,
    [0, 0, -0.075],
  );
  out.push(casing);
  // Left cover: flywheel and front sprocket.
  out.push(
    piece(
      lathe(
        [
          [0, 0.03],
          [0.05, 0.03],
          [0.072, 0.022],
          [0.082, 0],
          [0.082, -0.02],
        ],
        40,
      ),
      0xbfc2c3,
      0.32,
      0.85,
      [0.055, 0.325, -0.1],
      rot(-Math.PI / 2),
    ),
    piece(
      new THREE.TorusGeometry(0.05, 0.0025, 6, 40),
      0x8c8f91,
      0.4,
      0.8,
      [0.055, 0.325, -0.1305],
    ),
    piece(
      plate(
        [
          [-0.155, 0.27],
          [-0.04, 0.262],
          [-0.03, 0.395],
          [-0.15, 0.4],
        ],
        0.02,
        0.006,
      ),
      0xb7babb,
      0.36,
      0.85,
      [0, 0, -0.112],
    ),
    // Right cover: clutch.
    piece(
      lathe(
        [
          [0, 0.03],
          [0.06, 0.03],
          [0.085, 0.02],
          [0.095, 0],
          [0.095, -0.02],
        ],
        40,
      ),
      0xbfc2c3,
      0.32,
      0.85,
      [0.03, 0.32, 0.1],
      rot(Math.PI / 2),
    ),
  );
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    out.push(
      cyl(
        0.0055,
        0.0055,
        0.008,
        [0.055 + Math.cos(a) * 0.069, 0.325 + Math.sin(a) * 0.069, -0.124],
        STEEL,
        0.3,
        0.95,
        ACROSS,
        8,
      ),
    );
  }
  // Barrel: a stack of thin fins, then the head with taller ones.
  const turn = rot(0, 0, -LEAN);
  out.push(cyl(0.05, 0.05, 0.2, up(0.1), 0x4b4d4f, 0.6, 0.6, turn, 24));
  for (let i = 0; i < 9; i += 1)
    out.push(
      soft(
        [0.132, 0.0052, 0.142],
        0.002,
        up(0.035 + i * 0.0142),
        0x5b5e60,
        0.55,
        0.6,
        turn,
      ),
    );
  for (let i = 0; i < 5; i += 1)
    out.push(
      soft(
        [0.118 - i * 0.004, 0.0052, 0.132 - i * 0.005],
        0.002,
        up(0.176 + i * 0.0135),
        ALU,
        0.48,
        0.8,
        turn,
      ),
    );
  out.push(
    soft([0.098, 0.05, 0.112], 0.012, up(0.205), 0x9fa3a5, 0.5, 0.8, turn),
    soft([0.085, 0.034, 0.1], 0.013, up(0.25), ALU, 0.42, 0.85, turn),
    // Round covers of the valves.
    ...[-0.028, 0.028].map((l) =>
      cyl(
        0.021,
        0.021,
        0.016,
        up(0.232, 0, l * 1.9),
        CHROME,
        0.25,
        0.95,
        rot(0, 0, -LEAN + (l > 0 ? 1.57 : -1.57)),
        6,
      ),
    ),
    // Where the plug goes in.
    cyl(
      0.0125,
      0.0165,
      0.02,
      up(0.205, -0.063),
      0x838789,
      0.5,
      0.8,
      ACROSS,
      18,
    ),
    // Inlet and carburettor.
    bar(
      [up(0.2, 0, 0.05), [0.19, 0.575, 0], [0.105, 0.583, 0]],
      0.0145,
      ALU,
      0.5,
      0.7,
      14,
    ),
    cyl(0.026, 0.026, 0.075, [0.055, 0.583, 0], 0xa8abac, 0.45, 0.8, ALONG, 24),
    cyl(0.03, 0.03, 0.009, [0.094, 0.583, 0], 0x9a9d9f, 0.4, 0.8, ALONG, 24),
    soft([0.052, 0.046, 0.056], 0.008, [0.052, 0.545, 0], 0xa8abac, 0.5, 0.8),
    cyl(0.02, 0.02, 0.052, [0.052, 0.622, 0], 0xb9bcbd, 0.4, 0.8),
    cyl(0.022, 0.022, 0.014, [0.052, 0.65, 0], BLACK, 0.5),
    cyl(
      0.005,
      0.005,
      0.012,
      [0.052, 0.518, 0],
      0xb08d3c,
      0.35,
      0.9,
      undefined,
      6,
    ),
    cyl(
      0.0042,
      0.0042,
      0.024,
      [0.052, 0.556, -0.036],
      0xb08d3c,
      0.35,
      0.9,
      ACROSS,
      10,
    ),
    // Rubber to the air filter.
    bar(
      [
        [0.02, 0.583, 0],
        [-0.05, 0.59, -0.01],
        [-0.12, 0.6, -0.02],
      ],
      0.0245,
      RUBBER,
      0.85,
      0,
      14,
    ),
    // Gear pedal, left: toe and heel.
    cyl(0.011, 0.011, 0.05, [0.02, 0.252, -0.125], STEEL, 0.4, 0.8, ACROSS, 12),
    bar(
      [
        [-0.095, 0.235, -0.155],
        [-0.02, 0.255, -0.15],
        [0.02, 0.252, -0.148],
        [0.12, 0.225, -0.155],
      ],
      0.007,
      CHROME,
      0.2,
      1,
      10,
    ),
    cyl(0.011, 0.011, 0.045, [0.12, 0.225, -0.172], RUBBER, 0.9, 0, ACROSS, 12),
    cyl(
      0.011,
      0.011,
      0.045,
      [-0.095, 0.235, -0.172],
      RUBBER,
      0.9,
      0,
      ACROSS,
      12,
    ),
    // Drain plug and a little oil on the belly.
    cyl(0.012, 0.012, 0.012, [0.02, 0.19, 0], STEEL, 0.4, 0.9, undefined, 6),
  );
  return out;
}

/** The spark plug around the origin, its tip towards +y. */
function plugParts(): { body: G[]; tip: G[] } {
  const cap = 0xe9e7df;
  return {
    body: [
      piece(
        lathe(
          [
            [0, -0.034],
            [0.0022, -0.034],
            [0.0026, -0.027],
            [0.0016, -0.0255],
            [0.0038, -0.025],
            [0.0043, -0.02],
            [0.0039, -0.017],
            [0.0045, -0.014],
            [0.0041, -0.011],
            [0.005, -0.008],
            [0.0054, 0],
          ],
          20,
        ),
        cap,
        0.16,
      ),
      cyl(
        0.0021,
        0.0021,
        0.009,
        [0, -0.0315, 0],
        CHROME,
        0.25,
        0.9,
        undefined,
        10,
      ),
      cyl(
        0.0098,
        0.0098,
        0.0085,
        [0, 0.003, 0],
        STEEL,
        0.35,
        0.9,
        undefined,
        6,
      ),
      cyl(0.0074, 0.0085, 0.004, [0, 0.0088, 0], STEEL, 0.4, 0.9),
      piece(
        new THREE.TorusGeometry(0.0068, 0.0012, 6, 24),
        0xb5823a,
        0.35,
        0.8,
        [0, 0.0115, 0],
        ACROSS,
      ),
      ...Array.from({ length: 8 }, (_, i) =>
        piece(
          new THREE.TorusGeometry(0.0053, 0.0008, 5, 20),
          0xa0a4a6,
          0.4,
          0.9,
          [0, 0.0138 + i * 0.0014, 0],
          ACROSS,
        ),
      ),
      cyl(0.0052, 0.0052, 0.013, [0, 0.0185, 0], 0x7d8183, 0.45, 0.9),
    ],
    tip: [
      cyl(0.0053, 0.0053, 0.0016, [0, 0.0255, 0], 0xffffff, 0.8),
      cyl(0.0019, 0.003, 0.0042, [0, 0.0278, 0], 0xffffff, 0.8),
      cyl(0.0011, 0.0011, 0.0024, [0, 0.0305, 0], 0xffffff, 0.7),
      bar(
        [
          [0.0046, 0.0255, 0],
          [0.0045, 0.0315, 0],
          [0.0028, 0.0335, 0],
          [-0.0012, 0.0337, 0],
        ],
        0.0009,
        0xffffff,
        0.8,
        0,
        6,
      ),
    ],
  };
}

/** Where the chain runs: on both wheels, or fallen off the back one. */
function chainLine(on: boolean): THREE.CatmullRomCurve3 {
  const pts: [number, number][] = [];
  const round = (x: number, y: number, r: number, from: number, to: number) => {
    for (let i = 0; i <= 6; i += 1) {
      const a = ((from + ((to - from) * i) / 6) * Math.PI) / 180;
      pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
  };
  round(-0.09, 0.33, 0.03, -75, 85);
  if (on) {
    pts.push([-0.3, 0.366]);
    round(-WB, R, 0.078, 88, 272);
    pts.push([-0.46, 0.224], [-0.3, 0.232], [-0.18, 0.26]);
  } else
    pts.push(
      [-0.16, 0.335],
      [-0.26, 0.25],
      [-0.36, 0.15],
      [-0.47, 0.105],
      [-0.555, 0.12],
      [-0.575, 0.095],
      [-0.5, 0.062],
      [-0.36, 0.075],
      [-0.23, 0.16],
      [-0.14, 0.27],
    );
  return new THREE.CatmullRomCurve3(
    pts.map(([x, y]) => new THREE.Vector3(x, y, -0.078)),
    true,
    'centripetal',
  );
}
const LINKS = 108;

function dialTexture() {
  if (typeof document === 'undefined') return undefined;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#15171a';
  g.fillRect(0, 0, 256, 256);
  g.translate(128, 128);
  g.strokeStyle = g.fillStyle = '#e9eef2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i <= 50; i += 1) {
    const a = ((-220 + i * 5.2) * Math.PI) / 180,
      long = i % 5 === 0;
    g.lineWidth = long ? 5 : 2.5;
    g.beginPath();
    g.moveTo(Math.cos(a) * 116, Math.sin(a) * 116);
    g.lineTo(Math.cos(a) * (long ? 98 : 106), Math.sin(a) * (long ? 98 : 106));
    g.stroke();
    if (i % 10 === 0) {
      g.font = `700 25px ${FONT}`;
      g.fillText(String(i * 2), Math.cos(a) * 76, Math.sin(a) * 76);
    }
  }
  g.font = `600 17px ${FONT}`;
  g.fillText('km/h', 0, -34);
  g.fillStyle = '#fff';
  g.fillRect(-42, 40, 84, 24);
  g.fillStyle = '#111';
  g.font = `700 20px ${FONT}`;
  g.fillText('41732', 0, 53);
  g.rotate((-220 * Math.PI) / 180);
  g.fillStyle = '#ff5a2a';
  g.fillRect(-14, -3, 104, 6);
  g.beginPath();
  g.arc(0, 0, 10, 0, 7);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class CloseBike {
  readonly root = new THREE.Group();
  readonly shop = new Workshop();
  private readonly rear = new THREE.Group();
  private readonly lever = new THREE.Group();
  private readonly lidM: THREE.Mesh;
  private readonly tapM: THREE.Mesh;
  private readonly keyM: THREE.Mesh;
  private readonly grip: THREE.Mesh;
  private readonly petrol: THREE.Mesh;
  private readonly pool: THREE.Mesh;
  private readonly panel: THREE.Mesh;
  private readonly plug = new THREE.Group();
  private readonly cables: THREE.Mesh[];
  private readonly bottleFuel: THREE.Mesh;
  private readonly links: THREE.InstancedMesh;
  private readonly matrices: Record<'on' | 'off', THREE.Vector3[]>;
  private readonly paint: THREE.MeshPhysicalMaterial;
  private readonly tip: THREE.MeshStandardMaterial;
  private readonly foam: THREE.MeshStandardMaterial;
  private readonly lamp: THREE.MeshStandardMaterial;
  private readonly lens: THREE.MeshStandardMaterial;
  private readonly fluid: THREE.MeshStandardMaterial;
  private readonly inside: THREE.MeshStandardMaterial;
  private readonly glow: THREE.Mesh;
  private readonly flash: THREE.MeshBasicMaterial;
  private readonly more: { dispose(): void }[] = [];
  private kickT = 9;
  private sparkT = 9;
  private turn = 0;
  private shake = 0;
  /** Seconds since the engine runs. */
  private ran = 0;
  private chainKey = '';
  private readonly o = new THREE.Object3D();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  constructor() {
    const { shop, root } = this;
    const own = <T extends { dispose(): void }>(x: T): T => {
      this.more.push(x);
      return x;
    };
    this.paint = own(
      new THREE.MeshPhysicalMaterial({
        roughness: 0.32,
        metalness: 0.15,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      }),
    );
    const plain = (color: number, roughness: number, metalness = 0) =>
      own(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    this.tip = plain(0x9a6b42, 0.7);
    this.foam = plain(0x23262a, 1);
    this.lamp = plain(0x0b3a18, 0.3);
    this.lens = plain(0xdfe6ea, 0.08, 0.35);
    this.fluid = plain(0xd98a1e, 0.08);
    this.inside = plain(0x2a1a10, 0.8);
    const add = (parts: G[], to: THREE.Object3D = root) => {
      const m = shop.painted(parts);
      to.add(m);
      return m;
    };
    const part = (g: G, m: THREE.Material, to: THREE.Object3D = root) => {
      const x = new THREE.Mesh(shop.own(g), m);
      x.castShadow = x.receiveShadow = true;
      to.add(x);
      return x;
    };

    add([...frameParts(), ...engineParts()]);
    const front = add(wheel(false));
    front.position.set(WB, R, 0);
    this.rear.position.set(-WB, R, 0);
    root.add(this.rear);
    const teeth = sprocket(0.076, 38);
    teeth.translate(0, 0, -0.0805);
    add([...wheel(true), teeth], this.rear);
    add([
      // Slim guard over the chain.
      piece(
        plate(
          [
            [-0.12, 0.372],
            [-0.6, 0.372],
            [-0.665, 0.33],
            [-0.64, 0.342],
            [-0.59, 0.388],
            [-0.12, 0.392],
          ],
          0.03,
          0.001,
        ),
        CHROME,
        0.16,
        1,
        [0, 0.004, -0.095],
      ),
    ]);

    // Lacquered parts.
    part(
      shell(
        [
          [0.342, 0.8, 0.03, 0.025],
          [0.31, 0.803, 0.082, 0.062],
          [0.23, 0.8, 0.115, 0.085],
          [0.13, 0.79, 0.123, 0.088],
          [0.02, 0.768, 0.1, 0.074],
          [-0.055, 0.75, 0.06, 0.046],
          [-0.075, 0.745, 0.03, 0.02],
        ],
        0.78,
        36,
      ),
      this.paint,
    );
    part(guard(WB, 18, 164, R + 0.04, 0.052), this.paint);
    part(
      lathe(
        [
          [0, 0],
          [0.034, 0.002],
          [0.066, 0.03],
          [0.083, 0.07],
          [0.088, 0.115],
          [0.086, 0.118],
        ],
        40,
      )
        .applyMatrix4(rot(0, 0, -Math.PI / 2))
        .translate(0.375, 0.87, 0),
      this.paint,
    );
    const right = part(
      plate(PANEL, 0.012, 0.006).translate(0, 0, 0.088),
      this.paint,
    );
    right.name = 'right-panel';
    this.panel = part(
      plate(PANEL, 0.012, 0.006).translate(0.19, -0.6, -0.006),
      this.paint,
    );

    // Chrome and cream lines on the tank.
    add([
      ...[-1, 1].map((s) =>
        bar(
          [
            [0.31, 0.787, s * 0.083],
            [0.23, 0.776, s * 0.116],
            [0.13, 0.765, s * 0.124],
            [0.02, 0.752, s * 0.1],
            [-0.04, 0.742, s * 0.066],
          ],
          0.0032,
          0xf1ead8,
          0.35,
          0,
          6,
        ),
      ),
      piece(
        new THREE.TorusGeometry(0.0885, 0.0055, 10, 44),
        CHROME,
        0.12,
        1,
        [0.491, 0.87, 0],
        rot(0, Math.PI / 2),
      ),
      cyl(
        0.03,
        0.031,
        0.02,
        [AT.lid[0], 0.886, 0],
        CHROME,
        0.2,
        1,
        undefined,
        28,
      ),
      // Meter housing and its ring.
      cyl(
        0.046,
        0.04,
        0.05,
        [0.385, 0.942, 0],
        BLACK,
        0.45,
        0.1,
        rot(0, 0, 0.42),
        32,
      ),
      piece(
        new THREE.TorusGeometry(0.0455, 0.0035, 8, 40),
        CHROME,
        0.14,
        1,
        [0.3745, 0.9655, 0],
        rot(Math.PI / 2, 0, 0.42),
      ),
      cyl(
        0.017,
        0.019,
        0.035,
        [AT.key[0], AT.key[1] - 0.022, AT.key[2]],
        BLACK,
        0.45,
        0.1,
        rot(0, 0, 0.42),
        20,
      ),
      cyl(
        0.0115,
        0.0115,
        0.004,
        [AT.key[0], AT.key[1] - 0.003, AT.key[2]],
        CHROME,
        0.2,
        1,
        rot(0, 0, 0.42),
        20,
      ),
      // Air filter housing behind the left cover, and the tool box.
      cyl(
        0.069,
        0.069,
        0.024,
        [AT.filter[0], AT.filter[1], -0.045],
        BLACK,
        0.6,
        0,
        ACROSS,
        36,
      ),
      soft([0.1, 0.1, 0.05], 0.008, [-0.03 - 0.06, 0.57, -0.04], 0x2a2c2e, 0.7),
    ]);
    // The mirrors' glass is chrome that looks back.
    add(
      [-1, 1].flatMap((s) => [
        piece(
          new THREE.SphereGeometry(0.055, 24, 12).scale(0.3, 0.68, 1),
          BLACK,
          0.35,
          0,
          [0.29, 1.195, s * 0.3],
        ),
        piece(
          new THREE.SphereGeometry(0.05, 24, 12).scale(0.06, 0.66, 0.98),
          0xdfe5ea,
          0.03,
          1,
          [0.274, 1.195, s * 0.3],
        ),
      ]),
    );
    const face = new THREE.CircleGeometry(0.0435, 40)
      .rotateX(-Math.PI / 2)
      .rotateY(-Math.PI / 2);
    const texture = dialTexture();
    if (texture) own(texture);
    const dial = part(
      face,
      own(
        new THREE.MeshStandardMaterial({
          map: texture ?? null,
          roughness: 0.25,
        }),
      ),
    );
    dial.position.set(0.3742, 0.9668, 0);
    dial.rotation.z = 0.42;
    const lens = part(
      new THREE.SphereGeometry(0.084, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 0.32, 1)
        .rotateZ(-Math.PI / 2)
        .translate(0.488, 0.87, 0),
      this.lens,
    );
    lens.castShadow = false;
    const green = part(new THREE.SphereGeometry(0.0075, 14, 10), this.lamp);
    green.position.set(0.353, 0.981, -0.052);
    add([
      cyl(
        0.0105,
        0.012,
        0.012,
        [0.3555, 0.9745, -0.052],
        BLACK,
        0.4,
        0.1,
        rot(0, 0, 0.42),
        16,
      ),
    ]);

    // Moving things.
    this.keyM = add([
      soft([0.0025, 0.028, 0.009], 0.001, [0, 0.012, 0], CHROME, 0.25, 0.95),
      soft([0.006, 0.024, 0.026], 0.0028, [0, 0.036, 0], BLACK, 0.5),
    ]);
    this.keyM.position.set(...AT.key);
    this.keyM.rotation.order = 'ZYX';
    this.grip = add([
      cyl(0.0185, 0.0185, 0.1, [0, 0, 0], RUBBER, 0.85, 0, undefined, 18),
      ...Array.from({ length: 9 }, (_, i) =>
        piece(
          new THREE.TorusGeometry(0.0185, 0.0012, 5, 20),
          0x101011,
          0.9,
          0,
          [0, -0.04 + i * 0.01, 0],
          ACROSS,
        ),
      ),
      soft([0.006, 0.09, 0.006], 0.002, [0.0185, 0, 0], 0x2a2a2c, 0.8),
    ]);
    this.grip.position.set(0.214, 1.005, 0.33);
    this.grip.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(-0.41, -0.15, 0.9).normalize(),
    );
    this.lidM = add([
      piece(
        lathe(
          [
            [0, 0.017],
            [0.012, 0.017],
            [0.027, 0.013],
            [0.0345, 0.006],
            [0.0345, -0.004],
            [0.031, -0.005],
          ],
          32,
        ),
        CHROME,
        0.14,
        1,
      ),
      soft([0.05, 0.008, 0.011], 0.003, [0, 0.019, 0], CHROME, 0.2, 1),
    ]);
    this.pool = part(
      new THREE.CircleGeometry(0.0265, 28)
        .rotateX(-Math.PI / 2)
        .translate(AT.lid[0], 0.8967, 0),
      this.inside,
    );
    // Tap: a brass body under the tank, its lever turns on the left side.
    add([
      cyl(
        0.008,
        0.008,
        0.03,
        [AT.tap[0], 0.712, AT.tap[2] + 0.012],
        0xb08d3c,
        0.35,
        0.9,
        undefined,
        14,
      ),
      soft(
        [0.024, 0.024, 0.026],
        0.005,
        [AT.tap[0], AT.tap[1], AT.tap[2] + 0.01],
        0xb59a55,
        0.35,
        0.9,
      ),
      cyl(
        0.0042,
        0.0042,
        0.02,
        [AT.tap[0], 0.673, AT.tap[2] + 0.01],
        0xb08d3c,
        0.35,
        0.9,
        undefined,
        12,
      ),
    ]);
    this.tapM = add([
      cyl(0.0105, 0.0105, 0.009, [0, 0, 0], 0x202224, 0.4, 0.3, ACROSS, 18),
      soft([0.012, 0.042, 0.006], 0.0028, [0, -0.021, -0.003], 0xc9281c, 0.4),
    ]);
    this.tapM.position.set(AT.tap[0], AT.tap[1], AT.tap[2] - 0.008);
    // The pipe is clear: one sees whether petrol stands in it.
    const line: P3[] = [
      [AT.tap[0], 0.665, AT.tap[2] + 0.01],
      [0.108, 0.635, -0.085],
      [0.09, 0.6, -0.088],
      [0.06, 0.57, -0.072],
      [0.052, 0.556, -0.047],
    ];
    const clear = own(
      new THREE.MeshStandardMaterial({
        color: 0xe6eef0,
        roughness: 0.1,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    part(tube(line, 0.0052, false, 40, 12), clear).castShadow = false;
    this.petrol = part(tube(line, 0.0036, false, 40, 10), this.fluid);

    // Filter: foam that takes on the colour of the road.
    const foam = part(
      lathe(
        [
          [0.02, -0.018],
          [0.0595, -0.016],
          [0.0595, 0.014],
          [0.05, 0.024],
          [0.02, 0.026],
        ],
        40,
      ).applyMatrix4(rot(-Math.PI / 2)),
      this.foam,
    );
    foam.position.set(...AT.filter);
    add([
      cyl(
        0.02,
        0.02,
        0.01,
        [AT.filter[0], AT.filter[1], AT.filter[2] - 0.022],
        STEEL,
        0.35,
        0.9,
        ACROSS,
        6,
      ),
    ]);

    // Kick starter on the right.
    this.lever.position.set(...AT.kick);
    root.add(this.lever);
    add(
      [
        cyl(0.017, 0.017, 0.035, [0, 0, 0], STEEL, 0.35, 0.9, ACROSS, 18),
        bar(
          [
            [0, 0, 0.012],
            [-0.02, 0.07, 0.02],
            [-0.035, 0.17, 0.035],
            [-0.035, 0.195, 0.045],
          ],
          0.0085,
          CHROME,
          0.16,
          1,
          12,
        ),
        cyl(
          0.012,
          0.012,
          0.075,
          [-0.035, 0.2, 0.075],
          RUBBER,
          0.85,
          0,
          ACROSS,
          14,
        ),
      ],
      this.lever,
    );

    // Plug and cap with cable in three places: on, hanging, at the test.
    const { body, tip } = plugParts();
    add(body, this.plug);
    const g = shop.painted(tip);
    g.material = this.tip;
    this.plug.add(g);
    root.add(this.plug);
    const coil: P3 = [0.24, 0.665, -0.03];
    const cap = (end: P3, dir: P3) => {
      const d = new THREE.Vector3(...dir).normalize();
      const at = (k: number): P3 => [
        end[0] + d.x * k,
        end[1] + d.y * k,
        end[2] + d.z * k,
      ];
      return [
        piece(rod(end, at(0.034), 0.0098, 16), BLACK, 0.55),
        piece(rod(at(-0.003), at(0.006), 0.0112, 16), 0x202022, 0.6),
        piece(
          new THREE.SphereGeometry(0.0105, 14, 10),
          BLACK,
          0.55,
          0,
          at(0.035),
        ),
        at(0.036),
      ] as const;
    };
    const cable = (end: P3, dir: P3, via: readonly P3[]) => {
      const [a, b, c, tail] = cap(end, dir);
      return add([
        a,
        b,
        c,
        bar([tail, ...via, coil], 0.0036, BLACK, 0.5, 0, 8),
      ]);
    };
    const [px, py, pz] = AT.plug,
      [tx, ty, tz] = AT.test;
    this.cables = [
      cable(
        [px, py, pz - 0.012],
        [0, 0.25, -1],
        [
          [px + 0.012, py + 0.06, pz - 0.055],
          [0.3, 0.6, -0.085],
        ],
      ),
      cable(
        [0.335, 0.4, -0.135],
        [0.05, 1, 0.1],
        [
          [0.345, 0.47, -0.13],
          [0.325, 0.57, -0.1],
        ],
      ),
      cable(
        [tx - 0.012, ty + 0.006, tz - 0.022],
        [-0.3, 0.55, -0.7],
        [
          [tx + 0.01, ty + 0.06, tz - 0.045],
          [0.25, 0.63, -0.075],
        ],
      ),
    ];
    add([soft([0.05, 0.036, 0.036], 0.006, [0.245, 0.675, -0.02], BLACK, 0.5)]);

    // Cloth on the ground with what one needs.
    add([
      soft(
        [0.62, 0.006, 0.36],
        0.002,
        [0.02, 0.004, -0.62],
        0x7b2f2a,
        0.95,
        0,
        rot(0, 0.06),
      ),
      ...[-0.14, 0.14].map((z) =>
        soft(
          [0.6, 0.0065, 0.02],
          0.002,
          [0.02, 0.0046, -0.62 + z],
          0xd8c7a4,
          0.95,
          0,
          rot(0, 0.06),
        ),
      ),
      // Ring spanner.
      soft(
        [0.15, 0.005, 0.014],
        0.002,
        [0.02, 0.013, -0.68],
        CHROME,
        0.25,
        1,
        rot(0, 0.3),
      ),
      piece(
        new THREE.TorusGeometry(0.0125, 0.0045, 8, 20),
        CHROME,
        0.25,
        1,
        [0.09, 0.013, -0.701],
        ACROSS,
      ),
      piece(
        new THREE.TorusGeometry(0.0105, 0.004, 8, 20),
        CHROME,
        0.25,
        1,
        [-0.051, 0.013, -0.658],
        ACROSS,
      ),
      // Screwdriver.
      cyl(
        0.011,
        0.009,
        0.075,
        [-0.02, 0.018, -0.54],
        0xc78a12,
        0.35,
        0,
        rot(0, 0.2, Math.PI / 2),
        12,
      ),
      cyl(
        0.003,
        0.003,
        0.09,
        [0.06, 0.018, -0.556],
        CHROME,
        0.25,
        1,
        rot(0, 0.2, Math.PI / 2),
        10,
      ),
      // Wire brush.
      soft(
        [0.13, 0.013, 0.02],
        0.005,
        [AT.brush[0], 0.02, AT.brush[2]],
        0xa9743d,
        0.7,
        0,
        rot(0, -0.35),
      ),
      ...Array.from({ length: 22 }, (_, i) => {
        const x = -0.055 + (i % 11) * 0.0055,
          z = i < 11 ? -0.004 : 0.004,
          c = Math.cos(0.35),
          s = Math.sin(0.35);
        return piece(
          rod(
            [AT.brush[0] + x * c - z * s, 0.026, AT.brush[2] + x * s + z * c],
            [AT.brush[0] + x * c - z * s, 0.043, AT.brush[2] + x * s + z * c],
            0.0014,
            5,
          ),
          0xc7a24b,
          0.35,
          0.9,
        );
      }),
    ]);
    const bottle = own(
      new THREE.MeshStandardMaterial({
        color: 0xcfe6da,
        roughness: 0.08,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    );
    const b = part(
      lathe(
        [
          [0, 0],
          [0.034, 0],
          [0.038, 0.006],
          [0.038, 0.13],
          [0.032, 0.155],
          [0.013, 0.185],
          [0.0125, 0.21],
        ],
        28,
      ),
      bottle,
    );
    b.position.set(AT.bottle[0], 0.008, AT.bottle[2]);
    this.bottleFuel = part(
      lathe(
        [
          [0, 0.003],
          [0.0345, 0.004],
          [0.0355, 0.008],
          [0.0355, 0.115],
          [0, 0.115],
        ],
        28,
      ),
      this.fluid,
    );
    this.bottleFuel.position.copy(b.position);
    add([
      cyl(
        0.0155,
        0.0155,
        0.02,
        [AT.bottle[0], 0.226, AT.bottle[2]],
        0xb8231c,
        0.45,
      ),
    ]);

    // Chain.
    const link = shop.own(
      new RoundedBoxGeometry(0.0118, 0.0075, 0.0075, 1, 0.002),
    );
    this.links = new THREE.InstancedMesh(
      link,
      plain(0x4a453d, 0.42, 0.85),
      LINKS,
    );
    this.links.castShadow = true;
    this.links.frustumCulled = false;
    root.add(this.links);
    const points = (on: boolean) => chainLine(on).getSpacedPoints(LINKS * 4);
    this.matrices = { on: points(true), off: points(false) };

    // The spark.
    this.flash = own(
      new THREE.MeshBasicMaterial({
        color: 0x9fc6ff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.glow = new THREE.Mesh(
      shop.own(new THREE.SphereGeometry(0.012, 12, 8)),
      this.flash,
    );
    this.glow.visible = false;
    root.add(this.glow);
  }

  setPaint(color: number) {
    this.paint.color.setHex(color);
  }
  kick() {
    this.kickT = 0;
  }
  spark() {
    this.sparkT = 0;
  }

  /** Shows the bike as it is. `spin`: the engine drives the back wheel. */
  update(dt: number, bike: Bike, spin: boolean, still: boolean) {
    const k = still ? 1 : 1 - Math.exp(-dt * 14);
    this.kickT += dt;
    this.sparkT += dt;
    // Down fast, back by its spring.
    const t = this.kickT;
    const down = t < 0.16 ? t / 0.16 : Math.max(0, 1 - (t - 0.3) / 0.35);
    this.lever.rotation.z = 1.45 * Math.min(1, down);
    // It catches with a jerk and then runs on, never quite still.
    this.ran = bike.running ? this.ran + dt : 0;
    this.shake = bike.running
      ? 0.0018 + 0.006 * Math.exp(-this.ran * 2.2)
      : t < 0.35
        ? 0.004
        : 0;
    const w = performance.now() / 1000;
    this.root.position.y = still ? 0 : this.shake * Math.sin(w * 95);
    this.root.rotation.x = still ? 0 : this.shake * 1.1 * Math.sin(w * 61);

    this.keyM.rotation.set(0, bike.key ? 1.35 : 0, 0.42);
    this.tapM.rotation.z +=
      ((bike.tapOpen ? 0 : Math.PI / 2) - this.tapM.rotation.z) * k;
    this.petrol.visible = bike.flows;
    if (bike.lidOn) this.a.set(AT.lid[0], 0.901, 0);
    else this.a.set(-0.13, 0.838, -0.02);
    this.lidM.position.lerp(this.a, k);
    this.lidM.rotation.x = bike.lidOn ? 0 : 0.05;
    this.pool.visible = !bike.lidOn;
    this.inside.color.setHex(bike.tank > 0 ? 0xb8741a : 0x24170f);
    this.inside.roughness = bike.tank > 0 ? 0.05 : 0.95;
    this.bottleFuel.scale.y = bike.tank > 0 && bike.tank < 0.5 ? 0.12 : 1;
    if (bike.panelOn) this.a.set(-0.19, 0.6, -0.094);
    else this.a.set(-0.36, 0.02, -0.34);
    this.panel.position.lerp(this.a, k);
    this.panel.rotation.x +=
      ((bike.panelOn ? 0 : -Math.PI / 2 + 0.05) - this.panel.rotation.x) * k;
    this.foam.color.setHex(bike.dust > 0.5 ? 0x9a8261 : 0x24282d);
    this.lamp.emissive.setHex(bike.key ? 0x21ff5a : 0);
    this.lamp.emissiveIntensity = 1.6;
    this.lens.emissive.setHex(bike.running ? 0xfff0c8 : 0);
    this.lens.emissiveIntensity = 1.5;

    // Plug: in the head, at the test on the fins, or before your eyes.
    const test = !bike.plugIn && bike.capOn;
    this.cables.forEach(
      (c, i) => (c.visible = i === (!bike.capOn ? 1 : test ? 2 : 0)),
    );
    if (bike.plugIn) {
      this.a.set(...AT.plug);
      this.b.set(0, 0, 1);
    } else if (test) {
      this.a.set(...AT.test);
      this.b.set(0.35, -0.35, 0.6).normalize();
    } else {
      this.a.set(AT.plug[0] - 0.05, AT.plug[1] + 0.035, -0.235);
      this.b.set(0.55, 0.8, -0.15).normalize();
    }
    this.plug.position.lerp(this.a, k);
    this.o.quaternion.setFromUnitVectors(this.a.set(0, 1, 0), this.b);
    this.plug.quaternion.slerp(this.o.quaternion, k);
    const size = bike.plugIn ? 1 : test ? 1.25 : 1.9;
    this.plug.scale.setScalar(
      this.plug.scale.x + (size - this.plug.scale.x) * k,
    );
    this.tip.color.setHex(
      bike.plugWet ? 0x1d1712 : bike.soot > 0.5 ? 0x0b0b0b : 0xa8754a,
    );
    this.tip.roughness = bike.plugWet ? 0.05 : 0.85;
    const s = this.sparkT;
    this.glow.visible = s < 0.5 && Math.sin(s * 70) > -0.2;
    if (this.glow.visible) {
      this.glow.position.set(0, 0.032, 0).applyMatrix4(this.plug.matrix);
      this.glow.scale.setScalar(0.5 + 0.8 * Math.abs(Math.sin(s * 41)));
    }

    if (spin) this.turn += dt * 9;
    this.rear.rotation.z = -this.turn;
    this.chain(bike.chainOn);
  }

  private chain(on: boolean) {
    const key = `${on}|${on ? this.turn : 0}`;
    if (key === this.chainKey) return;
    this.chainKey = key;
    const line = this.matrices[on ? 'on' : 'off'],
      n = LINKS * 4;
    const shift = on ? (this.turn * 0.076) / (2.05 / LINKS) : 0;
    for (let i = 0; i < LINKS; i += 1) {
      const f = ((((i - shift) * 4) % n) + n) % n,
        j = Math.floor(f);
      const p = line[j]!,
        q = line[(j + 1) % n]!;
      this.o.position.lerpVectors(p, q, f - j);
      this.o.rotation.set(0, 0, Math.atan2(q.y - p.y, q.x - p.x));
      this.o.scale.set(1, i % 2 ? 1 : 1.18, i % 2 ? 0.7 : 1.15);
      this.o.updateMatrix();
      this.links.setMatrixAt(i, this.o.matrix);
    }
    this.links.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.links.dispose();
    this.more.forEach((m) => m.dispose());
    this.shop.dispose();
    this.root.removeFromParent();
  }
}
