import { pointInPolygon } from '../systems/campus-geometry';
import type { Manifest, P2, PlantKind } from '../realism/manifest';

// What people may walk on, as a grid over the campus: paving, lawn and soil, or
// plants. Made by `npm run build:outdoor` from the finished ground models, so
// the walking map follows the pictures and new paths need no second list.

export const HARD = 0;
/** Lawn, soil and sports turf: people cross it only when there is no path. */
export const SOFT = 1;
/** Hedges, shrubs and flower beds: nobody walks through them. */
export const PLANTED = 2;

export interface GroundMap {
  /** Corner of the first cell and the cell size (m). */
  origin: P2;
  cell: number;
  width: number;
  /** One row per z step: run lengths, alternating HARD, SOFT, PLANTED, HARD... */
  rows: number[][];
}

const PAVED =
  /^(path|zigzag|concrete|cement$|asphalt$|marble$|tile_path$|terrace$|carpark$|court|line$|stone_dark$|clay$)/;
const LOOSE = /^(soil|grass|bare|turf)/;

/** 1 paving, 0 loose ground, undefined for anything that is not ground. */
export const groundKind = (material: string): number | undefined =>
  PAVED.test(material) ? HARD : LOOSE.test(material) ? SOFT : undefined;

/** Half length (local x) and half depth of the plants people walk around, at scale 1. */
export const BUSH: Partial<Record<PlantKind, [number, number]>> = {
  hedge: [0.5, 0.4],
  redhedge: [0.5, 0.4],
  column: [0.25, 0.25],
  ball: [0.6, 0.6],
  topiary: [0.45, 0.45],
  cycad: [0.7, 0.7],
  ladypalm: [0.5, 0.5],
  banana: [0.6, 0.6],
  yucca: [0.5, 0.5],
  poinsettia: [0.35, 0.35],
  pot: [0.3, 0.3],
  rose: [0.4, 0.4],
  marigold: [0.35, 0.35],
  petunia: [0.4, 0.4],
  magenta: [0.4, 0.4],
  cockscomb: [0.35, 0.35],
  mossrose: [0.5, 0.5],
};
/** People keep this far from a plant, where the ground is loose anyway (m). */
const MARGIN = 0.2;

export interface Face {
  material: string;
  points: readonly [P2, P2, P2];
  y: number;
}

export function buildGroundMap(
  faces: readonly Face[],
  manifests: readonly Manifest[],
  boundary: P2[],
  footprints: readonly P2[][],
  cell = 0.3,
): GroundMap {
  const xs = boundary.map((p) => p[0]),
    zs = boundary.map((p) => p[1]);
  const origin: P2 = [Math.floor(Math.min(...xs)), Math.floor(Math.min(...zs))];
  const width = Math.ceil((Math.max(...xs) - origin[0]) / cell);
  const height = Math.ceil((Math.max(...zs) - origin[1]) / cell);
  const top = new Float32Array(width * height).fill(-9);
  const kind = new Uint8Array(width * height);
  /** Calls back for every cell centre inside the box around some points. */
  const cells = (
    points: readonly P2[],
    each: (i: number, x: number, z: number) => void,
  ) => {
    const px = points.map((p) => p[0]),
      pz = points.map((p) => p[1]);
    const from = (v: number, o: number) =>
      Math.max(0, Math.ceil((v - o) / cell - 0.5));
    const to = (v: number, o: number, n: number) =>
      Math.min(n - 1, Math.floor((v - o) / cell - 0.5));
    for (
      let r = from(Math.min(...pz), origin[1]);
      r <= to(Math.max(...pz), origin[1], height);
      r += 1
    )
      for (
        let c = from(Math.min(...px), origin[0]);
        c <= to(Math.max(...px), origin[0], width);
        c += 1
      )
        each(
          r * width + c,
          origin[0] + (c + 0.5) * cell,
          origin[1] + (r + 0.5) * cell,
        );
  };
  for (const face of faces) {
    const type = groundKind(face.material);
    if (type === undefined) continue;
    const [a, b, c] = face.points;
    const side = (p: P2, q: P2, x: number, z: number) =>
      (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
    cells(face.points, (i, x, z) => {
      const s = [side(a, b, x, z), side(b, c, x, z), side(c, a, x, z)];
      if (s.some((v) => v < -1e-6) && s.some((v) => v > 1e-6)) return;
      if (face.y <= top[i]!) return;
      top[i] = face.y;
      kind[i] = type;
    });
  }
  // Single odd cells (kerb corners, drains) would only break up the map.
  const smooth = Uint8Array.from(kind);
  for (let r = 1; r < height - 1; r += 1)
    for (let c = 1; c < width - 1; c += 1) {
      const i = r * width + c;
      let soft = 0;
      for (const dr of [-1, 0, 1])
        for (const dc of [-1, 0, 1]) soft += kind[i + dr * width + dc]!;
      if (soft >= 7) smooth[i] = SOFT;
      else if (soft <= 2) smooth[i] = HARD;
    }
  for (const plant of manifests.flatMap((m) => m.plants)) {
    const size = BUSH[plant.kind];
    if (!size) continue;
    const s = plant.s ?? 1,
      cos = Math.cos(plant.r ?? 0),
      sin = Math.sin(plant.r ?? 0);
    const reach = Math.hypot(...size) * s + MARGIN;
    cells(
      [
        [plant.x - reach, plant.z - reach],
        [plant.x + reach, plant.z + reach],
      ],
      (i, x, z) => {
        const dx = x - plant.x,
          dz = z - plant.z;
        const margin = smooth[i] === HARD ? 0 : MARGIN;
        if (
          Math.abs(dx * cos - dz * sin) <= size[0] * s + margin &&
          Math.abs(dx * sin + dz * cos) <= size[1] * s + margin
        )
          smooth[i] = PLANTED;
      },
    );
  }
  for (const footprint of footprints)
    cells(footprint, (i, x, z) => {
      if (pointInPolygon([x, z], footprint)) smooth[i] = HARD;
    });
  const rows = Array.from({ length: height }, (_, r) => {
    const runs: number[] = [];
    let expected = HARD,
      c = 0;
    while (c < width) {
      let n = 0;
      while (c + n < width && smooth[r * width + c + n] === expected) n += 1;
      runs.push(n);
      c += n;
      expected = (expected + 1) % 3;
    }
    return runs;
  });
  return { origin, cell, width, rows };
}

export function groundTypeAt(map: GroundMap, x: number, z: number): number {
  const row = map.rows[Math.floor((z - map.origin[1]) / map.cell)];
  const column = Math.floor((x - map.origin[0]) / map.cell);
  if (!row || column < 0 || column >= map.width) return HARD;
  let end = 0;
  for (let i = 0; i < row.length; i += 1) {
    end += row[i]!;
    if (column < end) return i % 3;
  }
  return HARD;
}

/** Boxes [x0, z0, x1, z1, type] of everything that is not paving. */
export function groundBoxes(
  map: GroundMap,
): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  map.rows.forEach((row, r) => {
    let c = 0;
    row.forEach((n, i) => {
      if (n && i % 3 !== HARD) {
        const x = map.origin[0] + c * map.cell,
          z = map.origin[1] + r * map.cell;
        out.push([x, z, x + n * map.cell, z + map.cell, i % 3]);
      }
      c += n;
    });
  });
  return out;
}
