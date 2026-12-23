import { campusFixtures, campusFurniture } from './fixtures';
import type { FurnitureItem } from './fixtures';
import type { CafeRoom, NpcWorldInfo, Seat, Vec3 } from './npc';

// The F-Block cafe as the people of the campus use it: its chairs and counter,
// and the ways between the tables. The navmesh knows walls and columns but no
// furniture, so without this people would walk straight through the tables.

/** The room with the counter people queue at. */
export const CAFE = 'F-G-CAFE';
/** How far a chair stands from its table (m). */
const CHAIR_REACH = 1.1;
/** The gaps between the tables are this far from the middle of a table (m). */
const GAP = 1.28;
/** The way through the middle of the room, left and right of the line at the counter (m). */
const LANE = 2;
/** Tables begin this far from the middle; nearer than that nothing is in the way (m). */
const OPEN = 2.4;
/** Before the first row of tables, inside the glass front (m from that row). */
const FRONT = 1.9;
/** This close to a chair one sits on it; this close to a gap one stands in it (m). */
const AT_CHAIR = 0.5,
  IN_GAP = 0.6;

/** Ahead of the counter, and across. */
type Local = readonly [ahead: number, across: number];

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

export class CafeFloor implements CafeRoom {
  /** Rows of gaps between the tables, as distances ahead of the counter. */
  private readonly gaps: number[] = [];
  private readonly front: number;
  private readonly back: number;
  private readonly half: number;
  private readonly entries: { chair: Vec3; gap: Local }[] = [];

  constructor(
    readonly counter: Seat,
    readonly tables: Seat[][],
    middles: readonly Vec3[],
  ) {
    const at = middles.map((m) => this.local(m));
    this.front = Math.max(...at.map(([a]) => a)) + FRONT;
    this.back = Math.min(...at.map(([a]) => a)) - FRONT;
    this.half = Math.max(...at.map(([, b]) => Math.abs(b))) + FRONT;
    for (const gap of at.flatMap(([a]) => [a - GAP, a + GAP]))
      if (!this.gaps.some((g) => Math.abs(g - gap) < IN_GAP))
        this.gaps.push(gap);
    tables.forEach((chairs, i) => {
      const [a0, b0] = at[i]!;
      for (const { position } of chairs) {
        const [a, b] = this.local(position);
        const [da, db] = [a - a0, b - b0];
        // In front of or behind the table: from the gap straight to the chair.
        // At its side: round the corner, from the gap nearer the counter.
        const gap: Local =
          Math.abs(da) > Math.abs(db)
            ? [a0 + Math.sign(da) * GAP, b0]
            : [a0 - Math.sign(a0) * GAP, b0 + Math.sign(db) * GAP];
        this.entries.push({ chair: position, gap });
      }
    });
  }

  private local([x, , z]: Vec3): Local {
    const { position, yaw } = this.counter;
    const dx = x - position[0],
      dz = z - position[2],
      s = Math.sin(yaw),
      c = Math.cos(yaw);
    return [-dx * s - dz * c, dx * c - dz * s];
  }

  private world([a, b]: Local): Vec3 {
    const { position, yaw } = this.counter;
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    return [
      position[0] - a * s + b * c,
      position[1],
      position[2] - a * c - b * s,
    ];
  }

  private inside(p: Vec3, [a, b]: Local) {
    return (
      Math.abs(p[1] - this.counter.position[1]) < 1 &&
      a > this.back &&
      a < this.front - 0.5 &&
      Math.abs(b) < this.half
    );
  }

  /** From the lane in the middle to someone's place: two stops, or none in the open. */
  private stopsAt(p: Vec3, [a, b]: Local): Local[] {
    const side = Math.sign(b) * LANE;
    const own = this.entries.find((e) => flat(e.chair, p) < AT_CHAIR);
    if (own) return [[own.gap[0], side], own.gap];
    if (Math.abs(b) < OPEN) return [];
    // Between the tables already: along the nearest gap.
    const gap = [...this.gaps].sort(
      (x, y) => Math.abs(x - a) - Math.abs(y - a),
    )[0]!;
    return [[gap, side]];
  }

  /**
   * Points to pass on the way from one place to another so that the tables are
   * walked round. Empty for ways that have nothing to do with the cafe.
   *
   * @example
   * floor.stops(chair, gate); // out of the row, up the middle, out at the front
   */
  stops(from: Vec3, to: Vec3): Vec3[] {
    const a = this.local(from),
      b = this.local(to);
    const starts = this.inside(from, a),
      ends = this.inside(to, b);
    if (!starts && !ends) return [];
    const out = starts ? this.stopsAt(from, a).reverse() : [],
      into = ends ? this.stopsAt(to, b) : [];
    // Someone who is in the right gap already does not go back to the lane.
    if (out.length === 1 && into.length === 2) {
      const [[lane], [, along]] = [into[0]!, into[1]!];
      const same = Math.sign(a[1]) === Math.sign(b[1]);
      if (same && Math.abs(a[0] - lane) < IN_GAP)
        return Math.abs(a[1] - along) < IN_GAP ? [] : [this.world(into[1]!)];
    }
    const door: Local[] =
      starts === ends
        ? []
        : [[this.front, LANE * (Math.sign(starts ? a[1] : b[1]) || 1)]];
    return [...out, ...door, ...into].map((p) => this.world(p));
  }
}

/** The cafe from the furniture plan; only chairs that `usable` says yes to. */
export function cafeFloor(
  { campus, layouts }: Pick<NpcWorldInfo, 'campus' | 'layouts'>,
  usable: (chair: Vec3) => boolean,
): CafeFloor | undefined {
  const counter = campusFixtures(campus, layouts).find(
    (f) => f.kind === 'counter' && f.spaceId === CAFE,
  );
  const of = (model: FurnitureItem['model']) =>
    campusFurniture(campus, layouts).filter(
      (i) => i.model === model && i.spaceId === CAFE,
    );
  const middles = of('table_cafe').map((t) => t.position);
  if (!counter || !middles.length) return undefined;
  const chairs = of('chair_cafe');
  const tables = middles.map((middle) =>
    chairs
      .filter((c) => flat(c.position, middle) < CHAIR_REACH)
      .filter((c) => usable(c.position))
      .map(({ position, yaw }): Seat => ({ position, yaw })),
  );
  return new CafeFloor(counter, tables, middles);
}
