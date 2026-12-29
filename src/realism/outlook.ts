import { Box3, Frustum, Vector3 } from 'three';
import { DOOR_LEAF_HEIGHT, toWorld } from '../systems/interior';
import type { InteriorLayout, Rect } from '../systems/interior';
import { glassDoors, leaves } from './rooms-doors';
import { planFloor, SIDES } from './rooms-plan';
import type { Cell, SideName } from './rooms-plan';

/**
 * What somebody inside a block can see of the other rooms and of the campus outside.
 * Window panes are painted (see PANE in rooms-materials.ts), so the real outside only shows
 * through an entrance. Sight goes from cell to cell through doorways, glass fronts and the
 * openings in the floors; each narrows it. Always on the safe side: doors count as open,
 * furniture hides nothing, and a gap that leads nowhere known counts as a view out.
 *
 * @example
 * const outlook = new Outlook(layout, [next]); // `next`: blocks that passages lead to
 * outlook.look(camera.position, frustum); // every frame, allocates nothing
 * if (!outlook.outside) campus.visible = false;
 * outlook.outThere(x0, z0, x1, z1); // may a house on this ground show?
 * outlook.sees(x, y, z); // may a person standing there show?
 */

/** Metres to spare round every opening. */
const SPARE = 0.12;
/** So close to an opening one looks through it in every direction. */
const AT = 0.45;
/** The leaf of a door ends here; over it is a pane (m above the floor). */
const LEAF_TOP = DOOR_LEAF_HEIGHT - 0.05;
/** Half a turn, all round. */
const ROUND = Math.PI;
/** So many views out are kept apart; with more, everything outside counts as seen. */
const VIEWS = 8;

interface Way {
  /** Cell behind it, or -1 for the outside. */
  to: number;
  /** Its four corners on the ground plan (a door has two of them twice), world x and z. */
  xs: number[];
  zs: number[];
  /** All of it in the world, for the test against the view. */
  box: Box3;
  /** -1 down through a floor, 1 up, 0 level. */
  climb: number;
  /** The door with a wooden leaf that hangs in it. */
  door?: string;
}
interface Space {
  id: string;
  /** Its block; passages lead into the spaces of the next one. */
  layout: InteriorLayout;
  floorId: string;
  kind: string;
  rect: Rect;
  y0: number;
  y1: number;
  ways: Way[];
}

const alongU = (side: SideName) => side === 'v0' || side === 'v1';
const wrap = (a: number) =>
  a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a;

function wayOf(
  layout: InteriorLayout,
  to: number,
  r: Rect,
  y0: number,
  y1: number,
  climb: number,
): Way {
  const at = [
    [r.u0, r.v0],
    [r.u1, r.v0],
    [r.u1, r.v1],
    [r.u0, r.v1],
  ].map(([u, v]) => toWorld(layout.frame, u!, v!));
  const box = new Box3().setFromPoints(
    at.flatMap(([x, z]) => [new Vector3(x, y0, z), new Vector3(x, y1, z)]),
  );
  return {
    to,
    xs: at.map((p) => p[0]),
    zs: at.map((p) => p[1]),
    box: box.expandByScalar(AT),
    climb,
  };
}

/** Is this place in the space, or not further than `spare` from it? */
function holds(s: Space, x: number, y: number, z: number, spare: number) {
  const { origin, u: a, v: b } = s.layout.frame;
  const dx = x - origin[0],
    dz = z - origin[1],
    u = dx * a[0] + dz * a[1],
    v = dx * b[0] + dz * b[1],
    r = s.rect;
  return (
    u > r.u0 - spare &&
    u < r.u1 + spare &&
    v > r.v0 - spare &&
    v < r.v1 + spare &&
    y > s.y0 - 0.35 &&
    y < s.y1 + 0.35
  );
}

/** The spaces of all these blocks, floor by floor as `planFloor` gives them; ways count through the whole list. */
function spacesOf(layouts: readonly InteriorLayout[]): Space[] {
  const plans = layouts.map((layout) => {
    const floors = layout.floors.map((f) => planFloor(layout, f));
    return {
      layout,
      cells: floors.flat(),
      spaces: floors.flatMap((cells, i) =>
        plainSpaces(layout, layout.floors[i]!.floorId, cells),
      ),
    };
  });
  const all = plans.flatMap((p) => p.spaces);
  let first = 0;
  for (const { layout, cells, spaces } of plans) {
    connect(layout, cells, spaces, first, all);
    first += spaces.length;
  }
  return all;
}

const plainSpaces = (
  layout: InteriorLayout,
  floorId: string,
  cells: readonly Cell[],
) =>
  cells.map(({ id, kind, rect, y0, y1 }): Space => ({
    id,
    layout,
    floorId,
    kind,
    rect,
    y0,
    y1,
    ways: [],
  }));

/** Finds the ways out of every space of a block; its first one is number `first` of `all`. */
function connect(
  layout: InteriorLayout,
  cells: readonly Cell[],
  spaces: readonly Space[],
  first: number,
  all: readonly Space[],
): void {
  const glass = glassDoors([layout]);
  cells.forEach((c, i) => {
    const add = (to: number, r: Rect, y0: number, y1: number, climb = 0) =>
      spaces[i]!.ways.push(wayOf(layout, to, r, y0, y1, climb));
    for (const name of SIDES) {
      const side = c.sides[name],
        along = alongU(name),
        out = name === 'u0' || name === 'v0' ? -1 : 1;
      const strip = (a: number, b: number): Rect =>
        along
          ? { u0: a, u1: b, v0: side.at, v1: side.at }
          : { u0: side.at, u1: side.at, v0: a, v1: b };
      const street = side.openings.find((o) => o.kind === 'entrance');
      if (street) {
        add(-1, strip(street.a, street.b), c.y0, c.y1);
        continue;
      }
      const gaps = side.open
        ? [{ a: side.from, b: side.to, y0: c.y0, y1: c.y1, door: undefined }]
        : side.openings
            .filter((o) => o.kind !== 'window')
            .map((o) => ({
              a: o.a,
              b: o.b,
              y0: c.y0 + o.y0,
              y1: c.y0 + o.y1,
              door:
                o.kind === 'door' &&
                o.room &&
                !glass.has(`door:${o.room.spaceId}`)
                  ? `door:${o.room.spaceId}`
                  : undefined,
            }));
      for (const g of gaps) {
        /** Parts of the gap that have a cell behind them. */
        const known: [number, number][] = [];
        cells.forEach((d, j) => {
          if (d === c) return;
          const [near, far, from, to] = along
            ? [d.rect.v0, d.rect.v1, d.rect.u0, d.rect.u1]
            : [d.rect.u0, d.rect.u1, d.rect.v0, d.rect.v1];
          const beyond = side.at + out * 0.3;
          const a = Math.max(from - 0.15, g.a),
            b = Math.min(to + 0.15, g.b);
          if (
            beyond < near - 0.15 ||
            beyond > far + 0.15 ||
            b - a < 0.05 ||
            Math.min(d.y1, g.y1) - Math.max(d.y0, g.y0) < 0.3
          )
            return;
          known.push([a, b]);
          add(first + j, strip(a, b), g.y0, g.y1);
          if (g.door) spaces[i]!.ways.at(-1)!.door = g.door;
        });
        // A passage goes on in the next block.
        const middle = (g.a + g.b) / 2,
          past = side.at + out * 0.35;
        const [x, z] = along
          ? toWorld(layout.frame, middle, past)
          : toWorld(layout.frame, past, middle);
        const next = known.length
          ? -1
          : all.findIndex(
              (s) => s.layout !== layout && holds(s, x, g.y0 + 1, z, 0.05),
            );
        if (next >= 0) {
          add(next, strip(g.a, g.b), g.y0, g.y1);
          continue;
        }
        // What is left over may lead anywhere.
        let done = g.a;
        for (const [a, b] of [...known, [g.b, g.b] as const].sort(
          (p, q) => p[0] - q[0],
        )) {
          if (a - done > 0.35) add(-1, strip(done, a), g.y0, g.y1);
          done = Math.max(done, b);
        }
      }
    }
    for (const hole of c.floorHoles)
      cells.forEach((d, j) => {
        if (
          Math.abs(d.y1 - c.y0) > 1.2 ||
          d.rect.u0 > hole.u1 ||
          d.rect.u1 < hole.u0 ||
          d.rect.v0 > hole.v1 ||
          d.rect.v1 < hole.v0
        )
          return;
        add(first + j, hole, d.y1, c.y0, -1);
        spaces[j]!.ways.push(wayOf(layout, first + i, hole, d.y1, c.y0, 1));
      });
  });
}

export class Outlook {
  /** The outside of the block can show, or the eye is not inside it. */
  outside = true;
  /** The eye is in one of the rooms, halls or passages. */
  inside = false;
  /** Rooms, halls and passages of this block. */
  readonly spaces: readonly Space[];
  /** The same and those of the blocks that passages lead to. */
  private readonly all: readonly Space[];
  private readonly seen: Uint8Array;
  private readonly onWay: Uint8Array;
  private readonly firsts = new Map<string, Map<string, number>>();
  /** Directions in which the outside shows: middle and half width, in turn. */
  private readonly out = new Float64Array(VIEWS * 2);
  private outs = 0;
  private readonly origin: readonly [number, number];
  /** No corner of a room is further from the origin than this (m). */
  private readonly reach: number;
  private x = 0;
  private z = 0;
  private view: Frustum | undefined;
  /** The eye is over the leaves of the doors and looks down through the panes above them. */
  private high = false;

  constructor(
    readonly layout: InteriorLayout,
    readonly beside: readonly InteriorLayout[] = [],
    /** Another one for the same blocks, whose spaces this one takes over. */
    like?: Outlook,
  ) {
    this.all = like?.all ?? spacesOf([layout, ...beside]);
    this.spaces = this.all.filter((s) => s.layout === layout);
    this.seen = new Uint8Array(this.all.length);
    this.onWay = new Uint8Array(this.all.length);
    this.reach =
      1 +
      Math.max(
        ...this.spaces.flatMap(({ rect: r }) => [
          Math.hypot(r.u0, r.v0),
          Math.hypot(r.u0, r.v1),
          Math.hypot(r.u1, r.v0),
          Math.hypot(r.u1, r.v1),
        ]),
      );
    this.origin = layout.frame.origin;
  }

  /** Number of the first space on this floor, or -1; the others follow in the order of `planFloor`. */
  firstOf(buildingId: string, floorId: string): number {
    let floors = this.firsts.get(buildingId);
    if (!floors) this.firsts.set(buildingId, (floors = new Map()));
    let first = floors.get(floorId);
    if (first === undefined) {
      first = this.all.findIndex(
        (s) => s.layout.buildingId === buildingId && s.floorId === floorId,
      );
      floors.set(floorId, first);
    }
    return first;
  }

  /** Does space number `i` show? */
  seenAt(i: number): boolean {
    return this.seen[i] !== 0;
  }

  /** What shows, room by room: 1, or 2 where a shut door leaves only the pane over it. True when `to` was different. */
  copy(to: Uint8Array): boolean {
    let other = false;
    for (let i = 0; i < to.length; i += 1) {
      const now = this.seen[i] ?? 0;
      other ||= to[i] !== now;
      to[i] = now;
    }
    return other;
  }

  get size(): number {
    return this.all.length;
  }

  /** How many spaces lie on the floor that begins with this one. */
  cellsOf(first: number): number {
    const { layout, floorId } = this.all[first]!;
    let n = 0;
    for (let i = first; i < this.all.length; i += 1) {
      const s = this.all[i]!;
      if (s.layout !== layout || s.floorId !== floorId) break;
      n += 1;
    }
    return n;
  }

  /** Can the eye be in this block at all? A quick question before `look`. */
  near(x: number, z: number): boolean {
    const [ox, oz] = this.origin;
    return Math.abs(x - ox) < this.reach && Math.abs(z - oz) < this.reach;
  }

  /** Works out what shows from `eye`; without `view` in every direction. */
  look(eye: { x: number; y: number; z: number }, view?: Frustum): void {
    this.seen.fill(0);
    this.outside = this.inside = false;
    this.outs = 0;
    this.x = eye.x;
    this.z = eye.z;
    this.view = view;
    for (let i = 0; i < this.spaces.length; i += 1)
      if (holds(this.spaces[i]!, eye.x, eye.y, eye.z, 0.16)) {
        this.inside = true;
        this.high = eye.y > this.spaces[i]!.y0 + LEAF_TOP;
        this.follow(i, 0, ROUND, 0, 1);
      }
    if (!this.inside) this.outside = true;
  }

  /** Can somebody or something at this place show? Of what is not in a room: only with a view out. */
  sees(x: number, y: number, z: number, spare = 0.6): boolean {
    if (!this.inside) return true;
    let known = false;
    for (let i = 0; i < this.all.length; i += 1)
      if (holds(this.all[i]!, x, y, z, spare)) {
        if (this.seen[i] === 1) return true;
        known = true;
      }
    // On the stairs or between the rooms: only the view out as a whole counts.
    if (!known)
      return this.outside && this.outThere(x - 1.5, z - 1.5, x + 1.5, z + 1.5);
    return false;
  }

  /** Can a room of this other block show through a passage? */
  showsBlock(buildingId: string): boolean {
    for (let i = this.spaces.length; i < this.all.length; i += 1)
      if (this.seen[i] && this.all[i]!.layout.buildingId === buildingId)
        return true;
    return false;
  }

  /**
   * Can something outside show that stands on this piece of ground? Only in the directions
   * the openings leave free. Its height does not matter, nor what stands before it.
   */
  outThere(x0: number, z0: number, x1: number, z1: number): boolean {
    if (!this.inside) return true;
    if (!this.outside) return false;
    const { x, z, out } = this;
    if (x > x0 - AT && x < x1 + AT && z > z0 - AT && z < z1 + AT) return true;
    const middle = Math.atan2((z0 + z1) / 2 - z, (x0 + x1) / 2 - x);
    let from = 0,
      to = 0;
    for (let i = 0; i < 4; i += 1) {
      const a = wrap(
        Math.atan2((i & 1 ? z1 : z0) - z, (i & 2 ? x1 : x0) - x) - middle,
      );
      from = Math.min(from, a);
      to = Math.max(to, a);
    }
    for (let i = 0; i < this.outs; i += 1) {
      const half = out[i * 2 + 1]!;
      if (half >= ROUND) return true;
      const turn = wrap(out[i * 2]! - middle);
      // Both ways round: a wide thing may reach the view from behind.
      for (let k = -1; k <= 1; k += 1) {
        const t = turn + k * 2 * Math.PI;
        if (t - half < to && t + half > from) return true;
      }
    }
    return false;
  }

  private addView(mid: number, half: number): void {
    this.outside = true;
    if (this.outs === VIEWS) {
      this.out[1] = ROUND;
      return;
    }
    this.out[this.outs * 2] = mid;
    this.out[this.outs * 2 + 1] = half;
    this.outs += 1;
  }

  /** Goes on through the openings of a space that lie within `half` of the direction `mid`. */
  private follow(
    index: number,
    mid: number,
    half: number,
    climb: number,
    how: number,
  ) {
    if (this.seen[index] !== 1) this.seen[index] = how;
    this.onWay[index] = 1;
    const { ways } = this.all[index]!;
    for (let k = 0; k < ways.length; k += 1) {
      const w = ways[k]!;
      if (w.to >= 0 && this.onWay[w.to]) continue;
      // Sight that goes down through a floor never comes up again.
      if (w.climb && w.climb === -climb) continue;
      if (this.view && !this.view.intersectsBox(w.box)) continue;
      let m = mid,
        h = half;
      if (!this.at(w)) {
        // The opening as a range of directions, seen from the eye.
        let from = 0,
          to = 0;
        const first = Math.atan2(w.zs[0]! - this.z, w.xs[0]! - this.x);
        for (let i = 1; i < 4; i += 1) {
          const a = wrap(
            Math.atan2(w.zs[i]! - this.z, w.xs[i]! - this.x) - first,
          );
          from = Math.min(from, a);
          to = Math.max(to, a);
        }
        const middle = Math.hypot(
          (w.xs[0]! + w.xs[2]!) / 2 - this.x,
          (w.zs[0]! + w.zs[2]!) / 2 - this.z,
        );
        const spare = 0.01 + SPARE / Math.max(middle, AT);
        const wide = (to - from) / 2 + spare,
          centre = wrap(first + (from + to) / 2);
        if (half >= ROUND) {
          m = centre;
          h = Math.min(wide, ROUND);
        } else {
          const turn = wrap(centre - mid);
          const lo = Math.max(-half, turn - wide),
            hi = Math.min(half, turn + wide);
          if (hi <= lo) continue;
          m = wrap(mid + (lo + hi) / 2);
          h = (hi - lo) / 2;
        }
      }
      if (w.to < 0) this.addView(m, h);
      else
        this.follow(
          w.to,
          m,
          h,
          climb || w.climb,
          w.door && !this.high && leaves.shut(w.door) ? 2 : how,
        );
    }
    this.onWay[index] = 0;
  }

  /** Is the eye in the opening, or as good as? */
  private at(w: Way): boolean {
    const { x, z } = this;
    let inside = true;
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      const ax = w.xs[i]!,
        az = w.zs[i]!,
        dx = w.xs[j]! - ax,
        dz = w.zs[j]! - az,
        long = dx * dx + dz * dz;
      if (long < 1e-6) {
        inside = false;
        continue;
      }
      const t = Math.min(
        1,
        Math.max(0, ((x - ax) * dx + (z - az) * dz) / long),
      );
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) < AT) return true;
      // Corners go round one way or the other, depending on the frame.
      const turn = dx * (z - az) - dz * (x - ax),
        k = (j + 1) % 4,
        own = dx * (w.zs[k]! - az) - dz * (w.xs[k]! - ax);
      if (turn * own < 0) inside = false;
    }
    return inside;
  }
}

/** One for every block; each knows the blocks that can be reached through passages. */
export function outlooksOf(layouts: readonly InteriorLayout[]): Outlook[] {
  return layouts.map((l) => {
    const joined = new Set([l]);
    for (const from of joined)
      for (const { leads } of from.links)
        joined.add(layouts.find((x) => x.buildingId === leads.buildingId)!);
    joined.delete(l);
    return new Outlook(l, [...joined]);
  });
}
