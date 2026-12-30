import * as THREE from 'three';
import { fxPlay, fxWant } from '../fx/sound';
import { BrokenGlass, MOST_PANES } from '../realism/broken-glass';
import type { Damage, Pane } from '../realism/broken-glass';
import { LEAF } from '../realism/glass-doors';
import { halls } from '../realism/rooms-doors';
import { ROOM_STYLES } from '../realism/rooms-style';
import { npcFeet } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { razed } from '../state/razed';
import { pointInPolygon } from '../systems/campus-geometry';
import { entranceDoors, EntranceSwing } from '../systems/entrance-doors';
import type { EntranceDoor } from '../systems/entrance-doors';
import { campusFixtures } from '../systems/fixtures';
import { inRect, toLocal } from '../systems/interior';
import type { InteriorLayout } from '../systems/interior';
import type { Campus, Vec2 } from '../types/campus';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { driveEvents } from './events';
import type { Blast, Crash } from './events';
import type { DriveView, MakePart } from './parts';

// Glass of the buildings: a hard hit cracks a pane, a harder one breaks it, a
// blast breaks several. The damage lies over the pane (realism/broken-glass.ts);
// the opening stays closed, and after a minute everything is whole again.

/** From this speed on a pane cracks, above the second one it is gone (m/s). */
export const CRACKS_AT = 5,
  BREAKS_AT = 9;
/** Whole again after so many seconds, when nobody within `NEAR` looks. */
export const WHOLE_AFTER = 60,
  NEAR = 12;
/** Of a blast: how far panes break (m), and how many. */
export const BLAST_REACH = 14,
  BLAST_PANES = 8;
/** Seconds the damage takes to go when it is seen from afar. */
const HEALS = 1.2;
/** Largest piece that breaks out of a pane without bars. */
const WIDE = 1.2,
  TALL = 1.6;
const SMALLEST = 0.25;
/**
 * Where one looks for glass (m above the ground): bonnet, bumper, and the pane just
 * above. The windows of A and E begin at 1.3 m and those of F at 1.6 m: there the
 * shock through the wall breaks them.
 */
const HEIGHTS = [1.2, 0.5, 2.1];
/** And how far to the sides, as a car is wide. */
const SIDES = [0, 0.45, -0.45];
/** How far the glass may lie behind the outer line of the house (m). */
const DEEP = 1.3;
/** Higher up nothing breaks. */
const TOP = 9;

// ---- the panes of a model ----

/** Glass in one plane, joined where its triangles touch. */
export interface Sheet {
  part: string;
  nx: number;
  nz: number;
  /** x·nx + z·nz on the glass. */
  d: number;
  /** Corners, two numbers each: to the right as seen from outside, and up. */
  flat: number[];
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  /** Tall glazing: number of the pane = a · place + b, across and up. */
  bars?: { au: number; bu: number; av: number; bv: number };
}

const GLASS = new Set(['glass', 'glass_lit', 'glass_green']);
const key = (...n: number[]) => n.map((k) => Math.round(k * 200)).join();
interface Face {
  nx: number;
  nz: number;
  area: number;
  /** x, y, z of the corners, and their numbers of panes (glass_green only). */
  at: number[];
  uv: number[] | undefined;
}

/** Reads the upright glass of one mesh up to `TOP`. */
export function sheetsOf(mesh: THREE.Mesh, part: string): Sheet[] {
  const g = mesh.geometry,
    from = g.getAttribute('position'),
    uv =
      (mesh.material as THREE.Material).name === 'glass_green'
        ? g.getAttribute('uv')
        : undefined,
    index = g.index,
    count = index?.count ?? from.count;
  const faces: Face[] = [],
    /** Triangles at a corner; those in one plane belong together. */
    corners = new Map<string, number[]>(),
    into: number[] = [];
  const root = (i: number): number => {
    while (into[i] !== i) i = into[i]!;
    return i;
  };
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    a = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (let t = 0; t + 2 < count; t += 3) {
    let low = Infinity;
    for (let k = 0; k < 3; k += 1) {
      const id = index?.getX(t + k) ?? t + k;
      p[k]!.fromBufferAttribute(from, id).applyMatrix4(mesh.matrixWorld);
      low = Math.min(low, p[k]!.y);
    }
    if (low > TOP) continue;
    n.subVectors(p[1]!, p[0]!).cross(a.subVectors(p[2]!, p[0]!));
    const area = n.length();
    if (area < 1e-4 || Math.abs(n.y) > 0.05 * area) continue;
    const l = Math.hypot(n.x, n.z);
    const face: Face = {
      nx: n.x / l,
      nz: n.z / l,
      area,
      at: p.flatMap((q) => [q.x, q.y, q.z]),
      uv:
        uv &&
        [0, 1, 2].flatMap((k) => {
          const id = index?.getX(t + k) ?? t + k;
          return [uv.getX(id), uv.getY(id)];
        }),
    };
    const mine = faces.push(face) - 1;
    into.push(mine);
    for (const q of p) {
      const k = key(q.x, q.y, q.z),
        there = corners.get(k);
      if (!there) {
        corners.set(k, [mine]);
        continue;
      }
      for (const i of there) {
        const o = faces[i]!;
        if (o.nx * face.nx + o.nz * face.nz > 0.995) into[root(mine)] = root(i);
      }
      there.push(mine);
    }
  }
  const groups = new Map<number, Face[]>();
  faces.forEach((f, i) => {
    const r = root(i),
      list = groups.get(r);
    if (list) list.push(f);
    else groups.set(r, [f]);
  });
  return [...groups.values()].map((list) => sheetFrom(list, part));
}

function sheetFrom(faces: readonly Face[], part: string): Sheet {
  // Thin triangles do not know well where they look: the largest one says it.
  const { nx, nz, at, uv } = faces.reduce((a, b) => (b.area > a.area ? b : a));
  const across = (list: readonly number[], k: number) =>
    list[k * 3]! * nz - list[k * 3 + 2]! * nx;
  const flat = faces.flatMap((f) =>
    [0, 1, 2].flatMap((k) => [across(f.at, k), f.at[k * 3 + 1]!]),
  );
  const us = flat.filter((_, i) => i % 2 === 0),
    vs = flat.filter((_, i) => i % 2 === 1);
  const sheet: Sheet = {
    part,
    nx,
    nz,
    d: at[0]! * nx + at[2]! * nz,
    flat,
    u0: Math.min(...us),
    u1: Math.max(...us),
    v0: Math.min(...vs),
    v1: Math.max(...vs),
  };
  if (!uv) return sheet;
  // The numbers run straight across and straight up.
  const u = [0, 1, 2].map((k) => across(at, k)),
    v = [0, 1, 2].map((k) => at[k * 3 + 1]!);
  const ends = (list: number[]) => [
    list.indexOf(Math.min(...list)),
    list.indexOf(Math.max(...list)),
  ];
  const [l, r] = ends(u) as [number, number],
    [b, t] = ends(v) as [number, number];
  const au = (uv[r * 2]! - uv[l * 2]!) / (u[r]! - u[l]!),
    av = (uv[t * 2 + 1]! - uv[b * 2 + 1]!) / (v[t]! - v[b]!);
  if (Math.abs(au) > 0.05 && Math.abs(av) > 0.05)
    sheet.bars = {
      au,
      bu: uv[l * 2]! - au * u[l]!,
      av,
      bv: uv[b * 2 + 1]! - av * v[b]!,
    };
  return sheet;
}

/** Is this place of the plane glass? */
export function onSheet({ flat: f }: Sheet, u: number, v: number): boolean {
  for (let i = 0; i < f.length; i += 6) {
    let plus = false,
      minus = false;
    for (let k = 0; k < 6; k += 2) {
      const l = (k + 2) % 6;
      const side =
        (f[i + l]! - f[i + k]!) * (v - f[i + k + 1]!) -
        (f[i + l + 1]! - f[i + k + 1]!) * (u - f[i + k]!);
      if (side > 1e-6) plus = true;
      if (side < -1e-6) minus = true;
    }
    if (!plus || !minus) return true;
  }
  return false;
}

/** The pane at this place of a sheet: between its bars, or a piece of the usual size. */
export function paneAt(
  s: Sheet,
  u: number,
  v: number,
  wide = WIDE,
  tall = TALL,
  /** So much more is still one pane. */
  slack = 1.25,
): Pane | undefined {
  if (!onSheet(s, u, v)) return undefined;
  let u0 = s.u0,
    u1 = s.u1,
    v0 = s.v0,
    v1 = s.v1;
  if (s.bars) {
    // A bar covers a little of both panes beside it.
    const { au, bu, av, bv } = s.bars,
      i = Math.floor(au * u + bu),
      k = Math.floor(av * v + bv);
    const a = [(i + 0.025 - bu) / au, (i + 0.975 - bu) / au],
      b = [(k + 0.02 - bv) / av, (k + 0.98 - bv) / av];
    u0 = Math.max(u0, Math.min(...a));
    u1 = Math.min(u1, Math.max(...a));
    v0 = Math.max(v0, Math.min(...b));
    v1 = Math.min(v1, Math.max(...b));
  }
  if (u1 - u0 > wide * slack) {
    const c = clamp(u, u0 + wide / 2, u1 - wide / 2);
    u0 = c - wide / 2;
    u1 = c + wide / 2;
  }
  if (v1 - v0 > tall * slack) {
    const c = clamp(v, v0 + tall / 2, v1 - tall / 2);
    v0 = c - tall / 2;
    v1 = c + tall / 2;
  }
  u = clamp(u, u0, u1);
  v = clamp(v, v0, v1);
  // Under an arch and beside a slope: smaller, until all of it is glass.
  for (let tries = 0; tries < 9; tries += 1) {
    if (u1 - u0 < SMALLEST || v1 - v0 < SMALLEST) return undefined;
    if (allGlass(s, u0 + 0.005, u1 - 0.005, v0 + 0.005, v1 - 0.005)) {
      const cu = (u0 + u1) / 2,
        cv = (v0 + v1) / 2;
      return {
        part: s.part,
        x: s.nx * s.d + s.nz * cu,
        y: cv,
        z: s.nz * s.d - s.nx * cu,
        nx: s.nx,
        nz: s.nz,
        w: u1 - u0,
        h: v1 - v0,
        u: u - cu,
        v: v - cv,
      };
    }
    u0 += (u - u0) * 0.18;
    u1 += (u - u1) * 0.18;
    v0 += (v - v0) * 0.18;
    v1 += (v - v1) * 0.18;
  }
  return undefined;
}
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
function allGlass(
  s: Sheet,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
): boolean {
  for (let i = 0; i <= 4; i += 1)
    for (let k = 0; k <= 4; k += 1)
      if (!onSheet(s, u0 + ((u1 - u0) * i) / 4, v0 + ((v1 - v0) * k) / 4))
        return false;
  return true;
}

/** The first glass on a level line from (x, y, z) towards (dx, dz), not farther than `far`. */
export function paneOnRay(
  sheets: readonly Sheet[],
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  far: number,
): Pane | undefined {
  let best: Pane | undefined,
    least = far;
  for (const s of sheets) {
    const into = dx * s.nx + dz * s.nz;
    if (into > -0.5 || y < s.v0 || y > s.v1) continue;
    const t = (s.d - x * s.nx - z * s.nz) / into;
    if (t < 0 || t > least) continue;
    const pane = paneAt(s, (x + dx * t) * s.nz - (z + dz * t) * s.nx, y);
    if (!pane) continue;
    least = t;
    best = pane;
  }
  return best;
}

/** Panes within `BLAST_REACH` that look at the blast, the nearest first. */
export function panesRound(
  sheets: readonly Sheet[],
  at: { x: number; y: number; z: number },
): { pane: Pane; far: number }[] {
  const found: { pane: Pane; far: number }[] = [];
  const y = at.y + 1;
  for (const s of sheets) {
    const away = at.x * s.nx + at.z * s.nz - s.d;
    if (away < 0.2 || away > BLAST_REACH) continue;
    const u = at.x * s.nz - at.z * s.nx;
    const w = s.bars ? 1 / Math.abs(s.bars.au) : WIDE,
      h = s.bars ? 1 / Math.abs(s.bars.av) : TALL;
    // The middle of each piece; with bars counted from the first one.
    const u0 = s.bars ? gridStart(s.u0, s.bars.au, s.bars.bu) : s.u0,
      v0 = s.bars ? gridStart(s.v0, s.bars.av, s.bars.bv) : s.v0;
    const nu = Math.max(1, Math.round((s.u1 - u0) / w)),
      nv = Math.max(1, Math.round((s.v1 - v0) / h));
    const du = s.bars ? w : (s.u1 - s.u0) / nu,
      dv = s.bars ? h : (s.v1 - s.v0) / nv;
    for (let i = 0; i < nu; i += 1)
      for (let k = 0; k < nv; k += 1) {
        const cu = u0 + (i + 0.5) * du,
          cv = v0 + (k + 0.5) * dv;
        const far = Math.hypot(away, cu - u, cv - y);
        if (far > BLAST_REACH) continue;
        const pane = paneAt(s, cu, cv, du, dv, 1.001);
        if (pane) found.push({ pane, far });
      }
  }
  return found.sort((a, b) => a.far - b.far);
}
/** Where the pane begins that holds the edge `x0`. */
const gridStart = (x0: number, a: number, b: number): number => {
  const i = a * x0 + b,
    whole = a > 0 ? Math.floor(i + 1e-3) : Math.ceil(i - 1e-3);
  return (whole - b) / a;
};

// ---- where nothing breaks ----

/** Places of prayer: no pane there or before such a room ever breaks. */
export function holyPlaces(
  campus: Campus,
  layouts: readonly InteriorLayout[],
): (x: number, y: number, z: number) => boolean {
  const areas = campus.areas.flatMap((a) =>
    a.polygon && (a.kind === 'masjid' || a.kind === 'prayer')
      ? [a.polygon]
      : [],
  );
  const mats = campusFixtures(campus, layouts as InteriorLayout[]).filter(
    (f) => f.kind === 'prayer',
  );
  const rooms = layouts.flatMap((l) =>
    l.floors.flatMap((f) =>
      f.rooms
        .filter((r) => r.kind === 'prayer_room')
        .map((r) => ({ frame: l.frame, rect: r.rect, base: f.base })),
    ),
  );
  return (x, y, z) =>
    areas.some(
      (p) => pointInPolygon([x, z], p as Vec2[]) || edgeNear(p, x, z, 3),
    ) ||
    mats.some(
      ({ position: [mx, my, mz] }) =>
        Math.abs(y - my - 1.2) < 3 && Math.hypot(mx - x, mz - z) < 4,
    ) ||
    rooms.some(
      (r) =>
        Math.abs(y - r.base - 1.2) < 3 &&
        inRect(r.rect, ...toLocal(r.frame, [x, z]), 1.5),
    );
}
const edgeNear = (
  p: readonly Vec2[],
  x: number,
  z: number,
  reach: number,
): boolean =>
  p.some((a, i) => {
    const b = p[(i + 1) % p.length]!,
      dx = b[0] - a[0],
      dz = b[1] - a[1];
    const t = clamp(
      ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1),
      0,
      1,
    );
    return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < reach;
  });

// ---- the main doors ----

/** The leaf of a main door that was hit there, as a pane before its glass. */
export function leafAt(
  door: EntranceDoor,
  x: number,
  y: number,
  z: number,
): Pane | undefined {
  const sin = Math.sin(door.yaw),
    cos = Math.cos(door.yaw),
    dx = x - door.position[0],
    dz = z - door.position[2];
  const across = dx * cos - dz * sin,
    inward = dx * sin + dz * cos,
    up = y - door.position[1];
  if (Math.abs(across) > LEAF.width + 0.1 || Math.abs(inward) > 1) return;
  if (up < 0 || up > LEAF.height + 0.2) return;
  const side = across < 0 ? -1 : 1,
    w = LEAF.width - 0.2,
    h = LEAF.height - 0.24,
    mid = (side * LEAF.width) / 2,
    // 2 cm before the pane, clear of frame and handle.
    deep = LEAF.depth - 0.02;
  // Seen from outside, right is where `across` falls.
  return {
    part: `block-${door.buildingId}`,
    x: door.position[0] + cos * mid + sin * deep,
    y: door.position[1] + LEAF.height / 2,
    z: door.position[2] - sin * mid + cos * deep,
    nx: -sin,
    nz: -cos,
    w,
    h,
    u: clamp(mid - across, -w / 2, w / 2),
    v: clamp(up - LEAF.height / 2, -h / 2, h / 2),
  };
}

// ---- what is broken ----

export interface Broken extends Damage {
  /** Seconds since the last hit. */
  age: number;
  /** A leaf of a main door: it swings and only cracks. */
  door: EntranceSwing | undefined;
}

/** The same place always gives the same number, 0..1. */
export const seedOf = (p: Pane): number => {
  const n = Math.sin(
    Math.round(p.x * 10) * 12.9898 +
      Math.round(p.y * 10) * 78.233 +
      Math.round(p.z * 10) * 37.719,
  );
  return Math.abs(n * 43758.5453) % 1;
};

/** Panes that lie over each other at least in part are one and the same. */
const same = (a: Pane, b: Pane): boolean =>
  a.part === b.part &&
  a.nx * b.nx + a.nz * b.nz > 0.98 &&
  Math.abs((a.x - b.x) * a.nx + (a.z - b.z) * a.nz) < 0.05 &&
  Math.abs((a.x - b.x) * a.nz - (a.z - b.z) * a.nx) < (a.w + b.w) / 2 - 0.02 &&
  Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 0.02;

export class BrokenPanes {
  readonly list: Broken[] = [];
  /** Something has to be drawn anew. */
  dirty = false;

  /** Breaks a pane or cracks it; says what is new: a hole, cracks, or nothing. */
  hit(
    pane: Pane,
    hole: boolean,
    door?: EntranceSwing,
  ): 'hole' | 'cracks' | undefined {
    if (door) hole = false;
    this.dirty = true;
    const known = this.list.find((b) => same(b.pane, pane));
    if (known) {
      known.age = 0;
      known.shown = 1;
      if (known.hole || !hole) return undefined;
      known.hole = true;
      return 'hole';
    }
    if (this.list.length >= MOST_PANES) {
      let oldest = 0;
      this.list.forEach((b, i) => {
        if (b.age > this.list[oldest]!.age) oldest = i;
      });
      this.list.splice(oldest, 1);
    }
    this.list.push({ pane, hole, seed: seedOf(pane), shown: 1, age: 0, door });
    return hole ? 'hole' : 'cracks';
  }

  /** `watched`: somebody near looks at it. `gone`: its house is not there. */
  update(
    dt: number,
    watched: (p: Pane) => boolean,
    gone: (part: string) => boolean,
  ): void {
    for (let i = this.list.length - 1; i >= 0; i -= 1) {
      const b = this.list[i]!;
      b.age += dt;
      if (b.age >= WHOLE_AFTER && (b.shown < 1 || !watched(b.pane))) {
        b.shown -= dt / HEALS;
        this.dirty = true;
      }
      if (b.shown > 0 && !gone(b.pane.part)) continue;
      this.list.splice(i, 1);
      this.dirty = true;
    }
  }

  clear(): void {
    this.dirty ||= this.list.length > 0;
    this.list.length = 0;
  }
}

// ---- the part of driving ----

const isGone = (part: string) =>
  razed.count > 0 && razed.has(part.replace('block-', ''));

interface Glazed {
  mesh: THREE.Mesh;
  part: string;
  box: THREE.Box3;
  sheets?: Sheet[];
}

class Panes {
  private readonly glass = new BrokenGlass();
  private readonly broken = new BrokenPanes();
  private readonly off: (() => void)[];
  /** What was read of each mesh, once. */
  private readonly read = new Map<THREE.Mesh, Glazed>();
  /** Seconds till the next mesh is read ahead. */
  private ahead = 1;
  private doors: EntranceDoor[] | undefined;
  private holy: ReturnType<typeof holyPlaces> | undefined;
  private ready = false;
  private readonly view = new THREE.Frustum();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1.1);
  /** Doors that hang still and are in view, one bit each: a change draws anew. */
  private hung = -1;

  constructor(private readonly d: DriveView) {
    d.effects.root.add(this.glass.root);
    this.off = [
      driveEvents.onCrash((c) => this.crash(c)),
      driveEvents.onBlast((b) => this.blast(b)),
      driveEvents.onSeen((c) => this.crash(c)),
    ];
  }

  /** Glass of all parts of the campus that stand within `reach` of the place. */
  private near(x: number, z: number, reach: number): Sheet[] {
    return this.meshes(x, z, reach).flatMap((g) => this.sheets(g));
  }
  private sheets(g: Glazed): Sheet[] {
    return (g.sheets ??= sheetsOf(g.mesh, g.part));
  }
  private meshes(x: number, z: number, reach: number): Glazed[] {
    let top: THREE.Object3D = this.d.effects.root;
    while (top.parent) top = top.parent;
    const out: Glazed[] = [];
    for (const part of top.getObjectByName('realistic-world')?.children ?? []) {
      if (!part.name.startsWith('part:')) continue;
      // The light model of a block is hidden while the full one stands there.
      part.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        if (!GLASS.has((o.material as THREE.Material).name)) return;
        let known = this.read.get(o as THREE.Mesh);
        if (!known) {
          known = {
            mesh: o as THREE.Mesh,
            part: part.name.slice(5),
            box: new THREE.Box3().setFromObject(o),
          };
          this.read.set(o as THREE.Mesh, known);
        }
        const { min, max } = known.box;
        if (x < min.x - reach || x > max.x + reach) return;
        if (z < min.z - reach || z > max.z + reach) return;
        out.push(known);
      });
    }
    return out;
  }

  /** While somebody drives: the houses near by, one mesh at a time, not at the crash. */
  private readAhead(dt: number): void {
    const { car } = this.d;
    if (!car || (this.ahead -= dt) > 0) return;
    this.ahead = 0.4;
    const next = this.meshes(car.motion.x, car.motion.z, 40).find(
      (g) => !g.sheets,
    );
    if (next) this.sheets(next);
  }

  private never(p: Pane): boolean {
    const { campus } = loadedCampus;
    this.holy ??= holyPlaces(campus, interiorLayouts(campus));
    return isGone(p.part) || this.holy(p.x - p.nx, p.y, p.z - p.nz);
  }

  private mainDoors(): readonly EntranceDoor[] {
    return (this.doors ??= entranceDoors(
      interiorLayouts(loadedCampus.campus),
      ROOM_STYLES.swingDoors.blocks,
    ));
  }

  private crash(c: Crash): void {
    if (c.what !== 'wall' || c.speed < CRACKS_AT) return;
    const hole = c.speed > BREAKS_AT,
      power = Math.min(1.4, c.speed / 10);
    for (const door of this.mainDoors()) {
      const leaf = leafAt(door, c.x, c.y + HEIGHTS[0]!, c.z);
      if (!leaf || this.never(leaf)) continue;
      this.sound(
        this.broken.hit(leaf, false, new EntranceSwing([door])) ? 1 : 0,
        0,
        leaf,
      );
      return;
    }
    const sheets = this.near(c.x, c.z, 3);
    for (const side of SIDES)
      for (const y of HEIGHTS) {
        const pane = paneOnRay(
          sheets,
          c.x + c.nx * 0.4 + c.nz * side,
          c.y + y,
          c.z + c.nz * 0.4 - c.nx * side,
          -c.nx,
          -c.nz,
          0.4 + DEEP,
        );
        if (!pane || this.never(pane)) continue;
        const now = this.broken.hit(pane, hole);
        if (now) this.glass.shatter(pane, now === 'hole' ? 34 : 3, c.y, power);
        this.sound(now === 'cracks' ? 1 : 0, now === 'hole' ? 1 : 0, pane);
        return;
      }
  }

  private blast(b: Blast): void {
    let left = BLAST_PANES,
      cracks = 0,
      holes = 0,
      first: Pane | undefined;
    for (const { pane, far } of panesRound(
      this.near(b.x, b.z, BLAST_REACH),
      b,
    )) {
      if (left === 0) break;
      if (this.never(pane)) continue;
      left -= 1;
      first ??= pane;
      const now = this.broken.hit(pane, far < BLAST_REACH * 0.7);
      if (now === 'hole') {
        holes += 1;
        this.glass.shatter(pane, 18, b.y, 1.2);
      } else if (now) cracks += 1;
    }
    if (first) this.sound(cracks, holes, first);
  }

  private sound(cracks: number, holes: number, { x, y, z }: Pane): void {
    const at = [x, y, z] as const;
    if (holes)
      fxPlay('fx-shatter-break', {
        at,
        gain: Math.min(1.6, 0.8 + 0.12 * holes),
      });
    if (cracks)
      fxPlay('fx-shatter-crack', {
        at,
        gain: Math.min(1.4, 0.8 + 0.12 * cracks),
        delay: holes ? 0.05 : 0,
      });
  }

  private readonly watched = (p: Pane): boolean => {
    const { camera } = this.d,
      e = camera.position;
    if (Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) > NEAR) return false;
    // From behind the wall nobody sees it.
    if ((e.x - p.x) * p.nx + (e.z - p.z) * p.nz < 0) return false;
    this.ball.center.set(p.x, p.y, p.z);
    this.view.setFromProjectionMatrix(
      eyes.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    return this.view.intersectsSphere(this.ball);
  };

  update(dt: number): void {
    if (this.d.car && !this.ready) {
      this.ready = true;
      fxWant('shatter');
      this.glass.warm();
    }
    this.readAhead(dt);
    this.glass.update(dt);
    const { broken } = this;
    if (broken.list.length) {
      broken.update(dt, this.watched, isGone);
      const { position } = usePlayerStore.getState();
      let hung = 0;
      broken.list.forEach((b, i) => {
        if (b.door) {
          b.door.update(dt, position, npcFeet);
          if (hangs(b)) hung += 2 ** i;
        }
      });
      if (hung !== this.hung) broken.dirty = true;
      this.hung = hung;
    }
    if (!broken.dirty) return;
    broken.dirty = false;
    this.glass.show(broken.list.filter(hangs));
  }

  home(): void {
    this.broken.clear();
    this.broken.dirty = false;
    this.glass.clear();
  }

  dispose(): void {
    for (const f of this.off) f();
    this.glass.dispose();
    this.read.clear();
  }
}
const eyes = new THREE.Matrix4();
/** A leaf that swings, or whose hall is not drawn, shows no cracks. */
const hangs = (b: Broken): boolean =>
  !b.door ||
  (b.door.openness[0] === 0 && halls.seen.has(b.door.doors[0]!.buildingId));

export const panes: MakePart = (d) => {
  const all = new Panes(d);
  return {
    update: (dt) => all.update(dt),
    // Only glass of houses: nothing of it belongs to one vehicle.
    home: (id) => {
      if (id === undefined) all.home();
    },
    dispose: () => all.dispose(),
  };
};
