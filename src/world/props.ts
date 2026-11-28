import type { Campus, Confidence, Vec2 } from '../types/campus';
import { edgeOutward, pointInPolygon } from '../systems/campus-geometry';
import { hash, rng } from '../systems/npc';

// M13 props (own work), placed from campus data: entrance signs at each
// block's main entry (text = the block's id and label from campus.json),
// a notice board beside each entrance, and trees on the lawns. Positions of
// trees and boards are generated PLACEHOLDERS (OPEN_QUESTIONS #52).

export interface Sign {
  buildingId: string;
  text: string;
  position: [number, number, number];
  /** Facing out of the building (project convention: yaw 0 faces -Z). */
  yaw: number;
  confidence: Confidence;
}

const distToSegment = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1),
    ),
  );
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
};

/** The footprint edge nearest a point. */
function nearestEdge(polygon: Vec2[], p: Vec2): number {
  let best = 0,
    d = Infinity;
  polygon.forEach((a, i) => {
    const e = distToSegment(p, a, polygon[(i + 1) % polygon.length]!);
    if (e < d) [best, d] = [i, e];
  });
  return best;
}

/** A sign above each block's main entrance (text from data). */
export function entranceSigns(campus: Campus): Sign[] {
  return campus.buildings.flatMap((b) => {
    const entry = b.entries.find((e) => e.kind === 'main' && e.position);
    if (!b.footprint || !entry?.position) return [];
    const [ox, oz] = edgeOutward(
      b.footprint,
      nearestEdge(b.footprint, entry.position),
    );
    return [
      {
        buildingId: b.id,
        text: `${b.id} · ${b.label}`,
        position: [
          entry.position[0] + ox * 0.25,
          3.3,
          entry.position[1] + oz * 0.25,
        ] as [number, number, number],
        yaw: Math.atan2(-ox, -oz),
        confidence: entry.confidence ?? 'placeholder',
      },
    ];
  });
}

/** A freestanding notice board 3 m to the side of each entrance (placeholder). */
export function noticeBoards(
  campus: Campus,
): { position: [number, number, number]; yaw: number }[] {
  return entranceSigns(campus).map((s) => {
    const fx = -Math.sin(s.yaw),
      fz = -Math.cos(s.yaw); // outward
    // Step sideways along the facade, and 2 m out from it.
    const sx = -fz,
      sz = fx;
    return {
      position: [
        s.position[0] + sx * 3.2 + fx * 2,
        0,
        s.position[2] + sz * 3.2 + fz * 2,
      ],
      yaw: s.yaw,
    };
  });
}

/**
 * Trees on the lawns: a jittered grid inside each lawn (2.5 m from its edge),
 * clear of benches and paths. Seeded, so the same every load.
 */
export function lawnTrees(
  campus: Campus,
  avoid: Vec2[],
  spacing = 9,
  perLawn = 24,
): { position: Vec2; scale: number }[] {
  const paths = campus.areas.filter(
    (a) => ['path', 'road', 'court', 'plaza'].includes(a.kind) && a.polygon,
  );
  const buildings = campus.buildings.filter((b) => b.footprint);
  const out: { position: Vec2; scale: number }[] = [];
  for (const lawn of campus.areas.filter(
    (a) => a.kind === 'lawn' && a.polygon,
  )) {
    const poly = lawn.polygon!;
    const r = rng(hash(`trees:${lawn.id}`));
    const xs = poly.map((p) => p[0]),
      zs = poly.map((p) => p[1]);
    let count = 0;
    for (
      let x = Math.min(...xs) + spacing / 2;
      x < Math.max(...xs) && count < perLawn;
      x += spacing
    )
      for (
        let z = Math.min(...zs) + spacing / 2;
        z < Math.max(...zs) && count < perLawn;
        z += spacing
      ) {
        const p: Vec2 = [
          x + (r() - 0.5) * spacing * 0.5,
          z + (r() - 0.5) * spacing * 0.5,
        ];
        const inside = [
          [0, 0],
          [2.5, 0],
          [-2.5, 0],
          [0, 2.5],
          [0, -2.5],
        ].every(([dx, dz]) => pointInPolygon([p[0] + dx!, p[1] + dz!], poly));
        if (!inside) continue;
        if (avoid.some((a) => Math.hypot(a[0] - p[0], a[1] - p[1]) < 3.5))
          continue;
        if (paths.some((a) => pointInPolygon(p, a.polygon!))) continue;
        if (buildings.some((b) => pointInPolygon(p, b.footprint!))) continue;
        out.push({ position: p, scale: 0.8 + r() * 0.5 });
        count += 1;
      }
  }
  return out;
}
