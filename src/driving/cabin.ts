import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BUILD } from './cut';
import type { VehicleSpec } from './specs';

// Inside a car: floor, dashboard, seats, mirror and the wheel one steers with.
// Plain shapes of our own, no make and no badge. What glows is in dash.ts.

const DARK = 0x1b1b1d,
  SOFT = 0x2a2a2d,
  CLOTH = 0x3a3733,
  CLOTH_2 = 0x4a453e,
  CARPET = 0x141415,
  METAL = 0x8d9093;

type Piece = readonly [
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  colour: number,
  round: number,
  tilt?: number,
];

const tinted = (g: THREE.BufferGeometry, colour: number) => {
  const c = new THREE.Color(colour);
  const n = g.getAttribute('position').count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) c.toArray(data, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
};

/** Where the middle of the steering wheel is, and how it leans (rad). */
export const wheelPlace = (spec: VehicleSpec) => ({
  x: spec.seat[0] + 0.45,
  y: spec.seat[1] + 0.33,
  z: spec.seat[2],
  tilt: spec.kind === 'van' ? 0.72 : 0.42,
  r: 0.178,
});

/** A chance to pause after every piece: src/systems/soon.ts. */
export function* makeCabin(
  spec: VehicleSpec,
): Generator<undefined, THREE.BufferGeometry> {
  const b = BUILD[spec.kind]!;
  const [sx, sy, sz] = spec.seat;
  const wide = (spec.half[1] - 0.13) * 2;
  const cowl = b.base[0] - b.base[1] * 0.6;
  const back = sx + 0.53;
  const top = b.belt - 0.015;
  const floor = spec.kind === 'suv' ? 0.31 : 0.225;
  const deep = cowl - back;
  const pieces: Piece[] = [
    // Floor and tunnel.
    [[2.5, 0.02, wide], [sx + 0.05, floor, 0], CARPET, 0.004],
    [[1.3, 0.14, 0.2], [sx + 0.3, floor + 0.07, 0], SOFT, 0.03],
    // Dashboard: a deep top, a lower half that steps back.
    [[deep, 0.13, wide], [back + deep / 2, top - 0.075, 0], DARK, 0.05],
    [
      [deep - 0.1, 0.26, wide - 0.04],
      [back + deep / 2 + 0.05, top - 0.24, 0],
      SOFT,
      0.04,
    ],
    // The hood over the dials, and the middle with its two knobs and vents.
    [[0.17, 0.085, 0.34], [back + 0.05, top + 0.018, sz], DARK, 0.035],
    [[0.06, 0.24, 0.26], [back - 0.005, top - 0.19, 0], DARK, 0.02],
    [[0.02, 0.05, 0.2], [back - 0.035, top - 0.1, 0], 0x0a0a0b, 0.006],
    [[0.02, 0.09, 0.17], [back - 0.035, top - 0.2, 0], 0x101114, 0.006],
    [[0.03, 0.03, 0.03], [back - 0.05, top - 0.218, -0.061], METAL, 0.012],
    [[0.03, 0.03, 0.03], [back - 0.05, top - 0.218, 0.061], METAL, 0.012],
    [[0.02, 0.05, 0.15], [back - 0.008, top - 0.1, sz + 0.13], 0x0a0a0b, 0.006],
    [[0.02, 0.05, 0.15], [back - 0.008, top - 0.1, -sz - 0.1], 0x0a0a0b, 0.006],
    // Glove box, gear lever, handbrake.
    [[0.02, 0.13, 0.36], [back + 0.035, top - 0.27, -sz], DARK, 0.01],
    [[0.022, 0.2, 0.022], [sx + 0.36, floor + 0.23, 0.02], METAL, 0.008, 0.2],
    [[0.05, 0.05, 0.05], [sx + 0.34, floor + 0.34, 0.02], DARK, 0.022],
    [[0.24, 0.035, 0.035], [sx + 0.06, floor + 0.19, 0.03], DARK, 0.014, 0.25],
    // Steering column.
    [[0.24, 0.07, 0.07], [sx + 0.54, sy + 0.29, sz], DARK, 0.025, -0.35],
    // Mirror.
    [
      [0.025, 0.06, 0.2],
      [b.top[0] - b.top[1] + 0.1, b.roof - 0.09, 0],
      DARK,
      0.02,
    ],
    [
      [0.006, 0.048, 0.18],
      [b.top[0] - b.top[1] + 0.086, b.roof - 0.09, 0],
      0x9fb0ba,
      0.002,
    ],
  ];
  for (const side of [sz, -sz])
    pieces.push(
      [[0.5, 0.15, 0.47], [sx + 0.13, sy - 0.13, side], CLOTH, 0.05, 0.06],
      [[0.14, 0.56, 0.42], [sx - 0.2, sy + 0.21, side], CLOTH, 0.06, 0.2],
      [[0.08, 0.13, 0.22], [sx - 0.32, sy + 0.57, side], CLOTH_2, 0.04, 0.12],
    );
  // The bench behind.
  const bench = Math.max(sx - 0.86, b.top[2] + 0.36);
  pieces.push(
    [[0.46, 0.16, wide - 0.12], [bench + 0.08, sy - 0.1, 0], CLOTH, 0.05, 0.06],
    [[0.14, 0.56, wide - 0.12], [bench - 0.2, sy + 0.2, 0], CLOTH, 0.05, 0.22],
  );
  const parts: THREE.BufferGeometry[] = [];
  for (const [size, at, colour, round, tilt] of pieces) {
    yield;
    const g = new RoundedBoxGeometry(
      ...size,
      2,
      Math.min(round, ...size.map((v) => v / 2.01)),
    );
    if (tilt) g.rotateZ(tilt);
    g.translate(...at);
    parts.push(tinted(g, colour));
  }
  yield;
  const all = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return all;
}

/** The wheel itself, lying in the plane x = 0, its face towards −x (the driver). */
export function makeSteering(r: number): THREE.BufferGeometry {
  const rim = new THREE.TorusGeometry(r, 0.0135, 8, 28).rotateY(Math.PI / 2);
  const parts = [tinted(rim, DARK)];
  const spoke = (turn: number) => {
    const g = new RoundedBoxGeometry(0.02, r * 0.95, 0.034, 1, 0.006);
    g.translate(0.012, (r * 0.95) / 2, 0);
    g.rotateX(turn);
    return tinted(g, SOFT);
  };
  parts.push(spoke(1.75), spoke(-1.75), spoke(Math.PI));
  const hub = new THREE.CylinderGeometry(0.058, 0.066, 0.045, 16).rotateZ(
    Math.PI / 2,
  );
  hub.translate(0.005, 0, 0);
  parts.push(tinted(hub, DARK));
  const all = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return all;
}
