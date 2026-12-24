import type { StaticCollider } from '../systems/campus-geometry';
import { pointInPolygon } from '../systems/campus-geometry';
import type { Manifest, P2, PlantKind } from '../realism/manifest';

/**
 * Collision shapes of the realistic outdoor parts: walls and furniture people
 * walk around, terraces and steps they walk on, lawns and tree trunks. Written
 * to data/details/outdoor.json by `npm run build:outdoor`, so physics, navmesh
 * and Node tests all read the same numbers as the pictures.
 */
export interface OutdoorData {
  /** Walkable tops: polygon corners and height (m). */
  walk: { polygon: P2[]; y: number }[];
  /** x, z, bottom, width (local x), depth (local z), height, turn (rad). */
  solids: number[][];
  /** x, z, radius of tree trunks. */
  trunks: number[][];
}

export const LAWN_HEIGHT = 0.17;
const TRUNK_HEIGHT = 2.4;

/** Trunk radius of our own tree models at scale 1; smaller plants do not block. */
const TRUNK: Partial<Record<PlantKind, number>> = {
  shade: 0.28,
  avenue: 0.28,
  mango: 0.24,
  pine: 0.14,
  ashoka: 0.14,
  palm: 0.18,
  fanpalm: 0.18,
  foxtail: 0.13,
  eucalyptus: 0.22,
  blossom: 0.14,
  weeping: 0.12,
  lollipop: 0.1,
};

const round = (v: number) => Math.round(v * 1000) / 1000;
const area = (p: readonly P2[]) =>
  Math.abs(
    p.reduce((s, [x, z], i) => {
      const [a, b] = p[(i + 1) % p.length]!;
      return s + x * b - a * z;
    }, 0) / 2,
  );

/** Drops repeated corners, which break triangulation. */
const clean = (p: readonly P2[]): P2[] =>
  p
    .map(([x, z]): P2 => [round(x), round(z)])
    .filter((c, i, all) => {
      const n = all[(i + 1) % all.length]!;
      return Math.hypot(c[0] - n[0], c[1] - n[1]) > 0.02;
    });

export function outdoorData(
  manifests: readonly Manifest[],
  boundary: P2[],
): OutdoorData {
  const inside = (x: number, z: number) => pointInPolygon([x, z], boundary);
  const lawns = manifests.flatMap((m) =>
    m.lawns.map((polygon) => ({ polygon, y: LAWN_HEIGHT })),
  );
  return {
    walk: [...lawns, ...manifests.flatMap((m) => m.walk ?? [])]
      .map(({ polygon, y }) => ({ polygon: clean(polygon), y: round(y) }))
      .filter((w) => w.polygon.length > 2 && area(w.polygon) > 0.05),
    solids: manifests.flatMap((m) =>
      m.solids.map((s) => [s.x, s.z, s.y ?? 0, s.w, s.d, s.h, s.r].map(round)),
    ),
    trunks: manifests.flatMap((m) =>
      m.plants
        .filter((p) => TRUNK[p.kind] && inside(p.x, p.z))
        .map((p) =>
          [p.x, p.z, (p.trunk ?? TRUNK[p.kind]!) * (p.s ?? 1)].map(round),
        ),
    ),
  };
}

/** Height of the highest walkable top at a point outdoors (0 on plain ground). */
export const groundHeightAt = (data: OutdoorData, x: number, z: number) =>
  data.walk.reduce(
    (top, w) => (w.y > top && pointInPolygon([x, z], w.polygon) ? w.y : top),
    0,
  );

export function outdoorColliders(data: OutdoorData): StaticCollider[] {
  return [
    ...data.walk.map(({ polygon, y }, i): StaticCollider => ({
      kind: 'prism',
      id: `walk:${i}`,
      polygon,
      minY: 0,
      maxY: y,
      top: true,
    })),
    ...data.solids.map(([x, z, y, w, d, h, r], i): StaticCollider => ({
      kind: 'box',
      id: `solid:${i}`,
      center: [x!, y! + h! / 2, z!],
      halfExtents: [w! / 2, h! / 2, d! / 2],
      rotationY: r!,
    })),
    ...data.trunks.map(([x, z, r], i): StaticCollider => ({
      kind: 'box',
      id: `trunk:${i}`,
      center: [x!, TRUNK_HEIGHT / 2, z!],
      halfExtents: [r! * 0.9, TRUNK_HEIGHT / 2, r! * 0.9],
      rotationY: 0,
    })),
  ];
}
