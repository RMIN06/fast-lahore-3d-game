import type * as THREE from 'three';
import { addCarving, arc, curve, Mesh } from '../board/mesh';
import type { P } from '../board/mesh';
import {
  BISHOP,
  KING,
  KNIGHT as KNIGHT_TYPE,
  PAWN,
  QUEEN,
  ROOK,
} from './rules';
import { KNIGHT, MITRE } from './sculpt-data';

// Staunton-style pieces turned on a lathe (own work), sizes in millimetres. A
// tournament set of this size (king 92 mm) belongs on 50 mm squares.

/** Height and base radius (mm), for picking and for laying a king down. */
export const SIZE: Record<number, { height: number; radius: number }> = {
  [PAWN]: { height: 45, radius: 13.5 },
  [KNIGHT_TYPE]: { height: 57, radius: 16 },
  [BISHOP]: { height: 67, radius: 15.5 },
  [ROOK]: { height: 51, radius: 16 },
  [QUEEN]: { height: 79, radius: 17.5 },
  [KING]: { height: 92, radius: 18.5 },
};

/** Felt, plinth and the step above it. */
const foot = (m: Mesh, r: number, segments: number) => {
  m.turn(
    [
      [
        [0, 0],
        [r - 1.1, 0],
      ],
      [
        [r - 1.1, 0],
        [r - 1.0, 1.1],
      ],
    ],
    segments,
    1,
  );
  m.turn(
    [
      arc(r - 2.3, 3.4, 2.3, -80, 80, 4),
      [
        [r - 1.9, 5.7],
        [r - 2.2, 6.6],
      ],
    ],
    segments,
  );
};
/** A ring moulding: rounded disc of radius r between two heights. */
const ring = (
  inner: number,
  r: number,
  y: number,
  thick: number,
  n = 3,
): P[] => [
  [inner, y],
  ...arc(r - thick / 2, y + thick / 2, thick / 2, -80, 80, n),
  [inner, y + thick],
];

function pawn() {
  const m = new Mesh(),
    S = 22;
  foot(m, 13.5, S);
  m.turn(
    [
      curve(
        [
          [11.3, 6.6],
          [10.4, 9.0],
          [8.6, 11.6],
          [6.6, 15.2],
          [5.4, 20],
          [4.8, 25],
          [5.1, 29.4],
        ],
        1,
      ),
      ring(5.1, 8.9, 29.4, 2.4, 2),
      arc(0, 38.3, 7, -52, 90, 8),
    ],
    S,
  );
  return m;
}

function rook() {
  const m = new Mesh(),
    S = 28;
  foot(m, 16, S);
  m.turn(
    [
      curve(
        [
          [13.8, 6.6],
          [12.6, 9.6],
          [10.3, 14.6],
          [9.1, 21],
          [8.7, 27.5],
          [9.0, 33],
        ],
        1,
      ),
      ring(9, 11.7, 33, 2.3, 2),
      curve(
        [
          [9.6, 35.3],
          [10.3, 38.4],
          [12.2, 41.2],
        ],
        2,
      ),
      [
        [12.2, 41.2],
        [12.9, 42.0],
        [12.9, 46.2],
      ],
      [
        [9.7, 46.2],
        [9.7, 45.4],
      ],
      [
        [9.7, 45.4],
        [0, 44.6],
      ],
    ],
    S,
  );
  // The wall between the inner floor and the battlements, then six merlons.
  m.turn(
    [
      [
        [12.9, 46.2],
        [9.7, 46.2],
      ],
    ],
    S,
  );
  for (let i = 0; i < 6; i += 1) {
    const a0 = ((i * 60 - 20.5) * Math.PI) / 180,
      a1 = ((i * 60 + 20.5) * Math.PI) / 180;
    const at = (r: number, y: number, a: number) =>
      [Math.sin(a) * r, y, Math.cos(a) * r] as const;
    const n = 3;
    const angles = Array.from(
      { length: n + 1 },
      (_, k) => a0 + ((a1 - a0) * k) / n,
    );
    for (let k = 0; k < n; k += 1) {
      const p = angles[k]!,
        q = angles[k + 1]!;
      const first = m.count;
      m.face([
        at(12.9, 46.2, p),
        at(12.9, 46.2, q),
        at(12.9, 50.6, q),
        at(12.9, 50.6, p),
      ]);
      // Round on the outside: point the normals away from the axis.
      [p, q, q, p].forEach((a, j) =>
        m.normal.splice((first + j) * 3, 3, Math.sin(a), 0, Math.cos(a)),
      );
      m.face([
        at(12.9, 50.6, p),
        at(12.9, 50.6, q),
        at(12.5, 51, q),
        at(12.5, 51, p),
      ]);
      m.face([
        at(12.5, 51, p),
        at(12.5, 51, q),
        at(9.7, 51, q),
        at(9.7, 51, p),
      ]);
      m.face(
        [at(9.7, 45.6, q), at(9.7, 45.6, p), at(9.7, 51, p), at(9.7, 51, q)],
        [0.45, 0.45, 0.95, 0.95],
      );
    }
    m.face(
      [
        at(9.7, 46.2, a0),
        at(12.9, 46.2, a0),
        at(12.9, 50.6, a0),
        at(12.5, 51, a0),
        at(9.7, 51, a0),
      ],
      [0.6, 0.6, 1, 1, 1],
    );
    m.face(
      [
        at(12.9, 46.2, a1),
        at(9.7, 46.2, a1),
        at(9.7, 51, a1),
        at(12.5, 51, a1),
        at(12.9, 50.6, a1),
      ],
      [0.6, 0.6, 1, 1, 1],
    );
  }
  return m;
}

function knight() {
  const m = new Mesh(),
    S = 28;
  foot(m, 16, S);
  m.turn(
    [
      curve(
        [
          [13.8, 6.6],
          [13.5, 8.4],
          [14.2, 10.2],
        ],
        2,
      ),
      ring(14.2, 15.6, 10.2, 2.6, 2),
      [
        [14.4, 12.8],
        [0, 13.6],
      ],
    ],
    S,
  );
  addCarving(m, KNIGHT);
  return m;
}

function bishop() {
  const m = new Mesh(),
    S = 28;
  foot(m, 15.5, S);
  m.turn(
    [
      curve(
        [
          [13.3, 6.6],
          [12.0, 9.8],
          [8.6, 15],
          [6.5, 22],
          [5.6, 31],
          [5.8, 38.6],
        ],
        2,
      ),
      ring(5.8, 9.7, 38.6, 2.4, 2),
      ring(6.2, 7.6, 41, 1.6, 2),
      curve(
        [
          [5.5, 42.6],
          [5.7, 44.2],
          [6.4, 45.6],
        ],
        1,
      ),
    ],
    S,
  );
  addCarving(m, MITRE);
  return m;
}

function queen() {
  const m = new Mesh(),
    S = 30;
  foot(m, 17.5, S);
  m.turn(
    [
      curve(
        [
          [15.3, 6.6],
          [13.9, 10],
          [10.2, 15.6],
          [7.6, 23],
          [6.4, 33],
          [6.2, 40],
          [6.6, 46],
        ],
        2,
      ),
      ring(6.6, 11, 46, 2.5, 3),
      ring(7.4, 8.8, 48.5, 1.7, 2),
      curve(
        [
          [6.3, 50.2],
          [6.7, 55],
          [8.3, 61.6],
          [10.8, 67.4],
        ],
        2,
      ),
    ],
    S,
  );
  // The coronet: a flaring rim with nine scallops.
  const first = m.count;
  const dip = (a: number) => 2.5 * Math.abs(Math.sin(a * 4.5)) ** 1.6;
  m.turn(
    [
      [
        [10.8, 67.4],
        [11.6, 69.6],
        [11.9, 72.2],
        [10.6, 72.2],
        [9.6, 69.4],
        [8.6, 68.4],
      ],
    ],
    45,
    0,
    ([r, y], a) =>
      y > 71 ? [r - (r > 11 ? 0.25 : -0.2) * dip(a), y - dip(a)] : [r, y],
  );
  m.smooth(first);
  m.turn(
    [
      curve(
        [
          [8.8, 68.4],
          [7.6, 70.6],
          [4.9, 72.7],
          [2.2, 73.7],
        ],
        2,
      ),
      arc(0, 76.2, 2.7, -62, 90, 5),
    ],
    20,
  );
  return m;
}

function king() {
  const m = new Mesh(),
    S = 30;
  foot(m, 18.5, S);
  m.turn(
    [
      curve(
        [
          [16.3, 6.6],
          [14.8, 10.2],
          [10.9, 16.2],
          [8.2, 24],
          [6.9, 35],
          [6.6, 44],
          [7.0, 51],
        ],
        2,
      ),
      ring(7, 11.6, 51, 2.6, 3),
      ring(7.8, 9.3, 53.6, 1.8, 2),
      curve(
        [
          [6.7, 55.4],
          [7.1, 60.5],
          [8.7, 67.6],
          [11.2, 74],
        ],
        2,
      ),
      [[11.2, 74], ...arc(11.1, 75.2, 1.0, -60, 80, 3), [10.4, 76.3]],
      curve(
        [
          [10.4, 76.3],
          [7.8, 79],
          [4.3, 80.7],
          [2.4, 81.2],
        ],
        2,
      ),
      [
        [2.4, 81.2],
        [2.7, 82.2],
        [1.7, 83.1],
      ],
    ],
    S,
  );
  // Cross pattee, 9 mm across, with chamfered edges.
  const half = 1.45,
    cy = 87.4;
  const arm: [number, number][] = [
    [0.95, 0.95],
    [1.75, 4.5],
    [-1.75, 4.5],
    [-0.95, 0.95],
  ];
  const outline: [number, number][] = [];
  for (let k = 0; k < 4; k += 1) {
    const t = (k * Math.PI) / 2,
      c = Math.cos(t),
      s = Math.sin(t);
    // Clockwise round the arms, turned into counter-clockwise below.
    for (const [x, y] of arm.slice(0, 4))
      outline.push([x * c - y * s, x * s + y * c]);
  }
  const O = outline.map(([x, y]) => [x, y] as const);
  const inset = 0.32;
  const near = O.map(([x, y]) => {
    const l = Math.hypot(x, y);
    return [x * (1 - inset / l), y * (1 - inset / l)] as const;
  });
  for (const side of [1, -1]) {
    const order = side > 0 ? [...near.keys()] : [...near.keys()].reverse();
    // The face is star-shaped about the middle.
    order.forEach((i, k) => {
      const j = order[(k + 1) % order.length]!;
      m.face([
        [0, cy, side * half],
        [near[i]![0], cy + near[i]![1], side * half],
        [near[j]![0], cy + near[j]![1], side * half],
      ]);
      m.face([
        [near[i]![0], cy + near[i]![1], side * half],
        [O[i]![0], cy + O[i]![1], side * (half - inset)],
        [O[j]![0], cy + O[j]![1], side * (half - inset)],
        [near[j]![0], cy + near[j]![1], side * half],
      ]);
    });
  }
  O.forEach((p, i) => {
    const q = O[(i + 1) % O.length]!,
      d = half - inset;
    m.face([
      [p[0], cy + p[1], d],
      [p[0], cy + p[1], -d],
      [q[0], cy + q[1], -d],
      [q[0], cy + q[1], d],
    ]);
  });
  return m;
}

const MAKE: Record<number, () => Mesh> = {
  [PAWN]: pawn,
  [KNIGHT_TYPE]: knight,
  [BISHOP]: bishop,
  [ROOK]: rook,
  [QUEEN]: queen,
  [KING]: king,
};

/** One geometry per kind of piece: base on y = 0, looking towards +z, in metres. */
export const pieceGeometry = (type: number): THREE.BufferGeometry =>
  MAKE[type]!().build();
