import type { Manifest, P2, PlantKind, PlantSpot } from '../realism/manifest';
import { seeded } from '../realism/plants-lod';
import { pointInPolygon } from '../systems/campus-geometry';
import { type GroundMap, groundTypeAt, HARD } from './ground-map';
import { groundHeightAt, type OutdoorData } from './outdoor';

// Finds places for the close-standing trees and clipped bushes of data/details/green.json.
// Used by scripts/build-green.ts, which writes public/world/green.json.

export interface GreenGroup {
  id: string;
  /** Kinds with their share. */
  kinds: Partial<Record<PlantKind, number>>;
  s: [number, number];
  /** Metres between two places on a line, and how far each may stand off it. */
  step: number;
  wobble: number;
  lines: [P2, P2][];
  /** Bushes: may stand under trees, but not in each other. */
  small?: boolean;
}
export interface GreenPlan {
  seed: number;
  /** Least distance between two trunks, and from a trunk to a wall (m). */
  apart: number;
  wall: number;
  groups: GreenGroup[];
}

/** Everything that already stands there. */
export interface Around {
  outdoor: OutdoorData;
  ground: GroundMap;
  footprints: readonly P2[][];
  manifests: readonly Manifest[];
}

/** Metres from a point to the nearest side of an outline. */
export function toOutline([x, z]: P2, outline: readonly P2[]): number {
  let best = Infinity;
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length]!,
      dx = bx - ax,
      dz = bz - az,
      t = Math.min(
        1,
        Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)),
      );
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  });
  return best;
}

/** Metres from a point to a solid [x, z, y, w, d, h, turn] (0 inside it). */
export function toSolid([x, z]: P2, s: readonly number[]): number {
  const dx = x - s[0]!,
    dz = z - s[1]!,
    cos = Math.cos(s[6]!),
    sin = Math.sin(s[6]!);
  return Math.hypot(
    Math.max(0, Math.abs(dx * cos - dz * sin) - s[3]! / 2),
    Math.max(0, Math.abs(dx * sin + dz * cos) - s[4]! / 2),
  );
}

/** Loose ground on all sides of a point, `r` metres out: no path, kerb or step. */
export const onLoose = (ground: GroundMap, [x, z]: P2, r: number): boolean =>
  [0, 1, 2, 3, 4, 5, 6, 7].every(
    (k) =>
      groundTypeAt(
        ground,
        x + Math.cos((k * Math.PI) / 4) * r,
        z + Math.sin((k * Math.PI) / 4) * r,
      ) !== HARD,
  ) && groundTypeAt(ground, x, z) !== HARD;

/** Kinds a small bush would grow into. */
const STEMS =
  /^(shade|avenue|mango|pine|palm|eucalyptus|topiary|lollipop|ball|column|hedge|cycad|fanpalm|banana|blossom|ashoka)$/;
const TREES =
  /^(shade|avenue|mango|pine|palm|eucalyptus|blossom|ashoka|fanpalm)$/;

const round = (v: number) => Math.round(v * 100) / 100;

export function growGreen(plan: GreenPlan, around: Around): PlantSpot[] {
  const rnd = seeded(plan.seed),
    out: PlantSpot[] = [],
    known = around.manifests.flatMap((m) => m.plants);
  for (const g of plan.groups) {
    const kinds = Object.entries(g.kinds) as [PlantKind, number][],
      sum = kinds.reduce((a, [, n]) => a + n, 0);
    for (const [a, b] of g.lines) {
      const n = Math.max(
        1,
        Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / g.step),
      );
      for (let i = 0; i <= n; i++) {
        let share = rnd() * sum;
        const kind = kinds.find(([, k]) => (share -= k) <= 0)?.[0];
        const s = round(g.s[0] + (g.s[1] - g.s[0]) * rnd()),
          r = round(rnd() * Math.PI * 2);
        // A few tries round the place on the line, wider each time.
        for (let t = 0; t < 14; t++) {
          const far = g.wobble * (1 + t * 0.16),
            p: P2 = [
              round(a[0] + ((b[0] - a[0]) * i) / n + (rnd() * 2 - 1) * far),
              round(a[1] + ((b[1] - a[1]) * i) / n + (rnd() * 2 - 1) * far),
            ];
          const all = [...known, ...out],
            gap = (names: RegExp, d: number) =>
              all.every(
                (q) =>
                  !names.test(q.kind) || Math.hypot(q.x - p[0], q.z - p[1]) > d,
              );
          if (
            !kind ||
            !onLoose(around.ground, p, g.small ? 0.55 : 0.6) ||
            !(g.small
              ? gap(STEMS, 1.15)
              : gap(TREES, plan.apart) && gap(STEMS, 0.7)) ||
            around.outdoor.solids.some((o) => toSolid(p, o) < 0.7) ||
            around.footprints.some(
              (f) =>
                pointInPolygon(p, f) ||
                toOutline(p, f) < (g.small ? 0.9 : plan.wall),
            )
          )
            continue;
          out.push({
            kind,
            x: p[0],
            z: p[1],
            y: round(groundHeightAt(around.outdoor, ...p)),
            s,
            r,
          });
          break;
        }
      }
    }
  }
  return out;
}
