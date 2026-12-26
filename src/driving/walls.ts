import type { Campus, Vec2 } from '../types/campus';
import type { InteriorLayout } from '../systems/interior';
import { rectPolygon } from '../systems/interior';
import type { Contact } from './motion';

// Lines no vehicle crosses, whatever the doors and gates do for people: the
// outside of every building (nobody drives through a door), the edge of the
// campus (also when a gate is open), places of prayer, and in the basements the
// outline of the car park (no way up the stairs).

export interface Line {
  a: Vec2;
  b: Vec2;
  /** Counts for a vehicle that stands between these heights. */
  y0: number;
  y1: number;
}

const round = (polygon: readonly Vec2[], y0: number, y1: number): Line[] =>
  polygon.map((a, i) => ({
    a,
    b: polygon[(i + 1) % polygon.length]!,
    y0,
    y1,
  }));

export function vehicleLines(
  campus: Campus,
  layouts: readonly InteriorLayout[],
): Line[] {
  const lines: Line[] = [];
  const edge = campus.boundary.polygon;
  if (edge) lines.push(...round(edge, -99, 99));
  for (const b of campus.buildings)
    if (b.footprint) lines.push(...round(b.footprint, -1, 99));
  for (const a of campus.areas)
    if (a.polygon && (a.kind === 'masjid' || a.kind === 'prayer'))
      lines.push(...round(a.polygon, -1, 99));
  for (const l of layouts)
    for (const f of l.floors)
      for (const r of f.rooms)
        if (r.kind === 'parking')
          lines.push(
            ...round(rectPolygon(l.frame, r.rect), f.base - 0.8, f.base + 1.5),
          );
  return lines;
}

/** A vehicle from above. */
export interface Box2 {
  x: number;
  z: number;
  yaw: number;
  hx: number;
  hz: number;
}

/**
 * How deep the box lies over the line from a to b, and the way out; false when
 * it does not touch. `out.nx, nz` points from the line to the middle of the box.
 */
export function boxOnLine(
  box: Box2,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  out: Contact,
): boolean {
  const cos = Math.cos(box.yaw),
    sin = Math.sin(box.yaw);
  // The line in the frame of the box: along the nose, and to the right.
  const px = (ax - box.x) * cos - (az - box.z) * sin,
    pz = (ax - box.x) * sin + (az - box.z) * cos,
    qx = (bx - box.x) * cos - (bz - box.z) * sin,
    qz = (bx - box.x) * sin + (bz - box.z) * cos;
  const { hx, hz } = box;
  const overX =
      hx - (Math.min(px, qx) > 0 ? Math.min(px, qx) : -Math.max(px, qx)),
    overZ = hz - (Math.min(pz, qz) > 0 ? Math.min(pz, qz) : -Math.max(pz, qz));
  const crossX = Math.min(px, qx) < hx && Math.max(px, qx) > -hx,
    crossZ = Math.min(pz, qz) < hz && Math.max(pz, qz) > -hz;
  if (!crossX || !crossZ) return false;
  // Across the line itself.
  const lx = qx - px,
    lz = qz - pz,
    length = Math.hypot(lx, lz) || 1;
  let nx = -lz / length,
    nz = lx / length;
  let away = -(px * nx + pz * nz);
  if (away < 0) {
    away = -away;
    nx = -nx;
    nz = -nz;
  }
  const reach = Math.abs(nx) * hx + Math.abs(nz) * hz;
  let depth = reach - away;
  if (depth <= 0) return false;
  // Only one end inside: sideways may be the shorter way out.
  const endX = Math.min(px, qx) > 0 || Math.max(px, qx) < 0,
    endZ = Math.min(pz, qz) > 0 || Math.max(pz, qz) < 0;
  if (endX && overX < depth) {
    depth = overX;
    nx = Math.min(px, qx) > 0 ? -1 : 1;
    nz = 0;
  }
  if (endZ && overZ < depth) {
    depth = overZ;
    nx = 0;
    nz = Math.min(pz, qz) > 0 ? -1 : 1;
  }
  // Where: the part of the line inside the box, its middle.
  let t0 = 0,
    t1 = 1;
  for (const [p, d, h] of [
    [px, lx, hx],
    [pz, lz, hz],
  ] as const) {
    if (Math.abs(d) < 1e-6) continue;
    const u = (-h - p) / d,
      v = (h - p) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  if (t0 > t1) return false;
  const t = (t0 + t1) / 2,
    cx = px + lx * t,
    cz = pz + lz * t;
  out.nx = nx * cos + nz * sin;
  out.nz = -nx * sin + nz * cos;
  out.depth = depth;
  out.px = box.x + cx * cos + cz * sin;
  out.pz = box.z - cx * sin + cz * cos;
  out.what = '';
  return true;
}

/** The same for somebody who stands there: a round place of radius r. */
export function boxOnCircle(
  box: Box2,
  x: number,
  z: number,
  r: number,
  out: Contact,
): boolean {
  const cos = Math.cos(box.yaw),
    sin = Math.sin(box.yaw);
  const px = (x - box.x) * cos - (z - box.z) * sin,
    pz = (x - box.x) * sin + (z - box.z) * cos;
  const qx = Math.min(Math.max(px, -box.hx), box.hx),
    qz = Math.min(Math.max(pz, -box.hz), box.hz);
  let nx = qx - px,
    nz = qz - pz;
  const d = Math.hypot(nx, nz);
  if (d >= r) return false;
  let depth = r - d;
  if (d < 1e-4) {
    // Right inside: out by the shorter side.
    const ex = box.hx - Math.abs(px),
      ez = box.hz - Math.abs(pz);
    nx = ex < ez ? (px > 0 ? -1 : 1) : 0;
    nz = ex < ez ? 0 : pz > 0 ? -1 : 1;
    depth = Math.min(ex, ez) + r;
  } else {
    nx /= d;
    nz /= d;
  }
  out.nx = nx * cos + nz * sin;
  out.nz = -nx * sin + nz * cos;
  out.depth = depth;
  out.px = box.x + qx * cos + qz * sin;
  out.pz = box.z - qx * sin + qz * cos;
  return true;
}
