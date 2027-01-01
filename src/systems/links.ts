import type { Building, Campus, Vec2 } from '../types/campus';
import { pointInPolygon } from './campus-geometry';
import { toLocal, toWorld } from './interior';
import type { InteriorLayout, LinkCut, LinkLeg, Rect } from './interior';

// Passages between blocks (`links` in data/campus.json). The data only names the two
// corridors; where they meet follows from the layouts of both blocks. The block that has
// the link builds the passage, the other one only opens its wall.

/** Highest step between the two floors that people and the player take (m). */
const STEP = 0.16;
/** Two walls count as parallel when the gap between them differs by less than this (m). */
const SKEW = 0.1;

/** The end of a corridor nearest to a point: its two corners, world [x, z]. */
function corridorEnd(l: InteriorLayout, floorId: string, near: Vec2) {
  const floor = l.floors.find((f) => f.floorId === floorId),
    corridor = floor?.corridors?.[0];
  if (!floor || !corridor || floor.corridors!.length > 1)
    throw new Error(`${l.buildingId}: floor ${floorId} has no plain corridor`);
  const [u] = toLocal(l.frame, near);
  const side = u < (l.interior.u0 + l.interior.u1) / 2 ? 'u0' : 'u1';
  return {
    floor,
    corridor,
    side,
    corners: [corridor.v0, corridor.v1].map((v) =>
      toWorld(l.frame, l.interior[side], v),
    ) as [Vec2, Vec2],
  } as const;
}

const middleOf = (l: InteriorLayout) =>
  toWorld(
    l.frame,
    (l.interior.u0 + l.interior.u1) / 2,
    (l.interior.v0 + l.interior.v1) / 2,
  );

/**
 * What every passage cuts out of the two blocks it joins, by building id. `layouts` are
 * the blocks as they are without passages.
 *
 * @example
 * linkCuts(campus, plain).get('C'); // [{ id: 'c-d-1', side: 'v0', from: 39.7, to: 42.1, … }]
 */
export function linkCuts(
  campus: Campus,
  layouts: readonly InteriorLayout[],
): Map<string, LinkCut[]> {
  const out = new Map<string, LinkCut[]>();
  const put = (id: string, cut: LinkCut) =>
    out.set(id, [...(out.get(id) ?? []), cut]);
  for (const building of campus.buildings)
    for (const link of building.links ?? []) {
      const own = layouts.find((l) => l.buildingId === building.id),
        other = layouts.find((l) => l.buildingId === link.to);
      const floor = own?.floors.find((f) => f.floorId === link.floor);
      if (!own || !other || !floor)
        throw new Error(`${building.id}: passage ${link.id} leads nowhere`);
      if (link.bend) {
        const { here, there } = bentCut(campus, own, other, link);
        put(building.id, here);
        put(link.to, there);
        continue;
      }
      const end = corridorEnd(other, link.toFloor, middleOf(own));
      const [p, q] = end.corners.map((c) => toLocal(own.frame, c)) as [
        [number, number],
        [number, number],
      ];
      // The outside wall of this block that the corridor of the other one runs into.
      const { interior } = own;
      const beyond = {
        u0: interior.u0 - Math.max(p[0], q[0]),
        u1: Math.min(p[0], q[0]) - interior.u1,
        v0: interior.v0 - Math.max(p[1], q[1]),
        v1: Math.min(p[1], q[1]) - interior.v1,
      };
      const side = (['u0', 'u1', 'v0', 'v1'] as const).reduce((a, b) =>
        beyond[b] > beyond[a] ? b : a,
      );
      const across = side.startsWith('u') ? 0 : 1,
        along = 1 - across;
      const from = Math.min(p[along]!, q[along]!),
        to = Math.max(p[along]!, q[along]!),
        rise = end.floor.base - floor.base;
      if (beyond[side] < 0 || Math.abs(p[across]! - q[across]!) > SKEW)
        throw new Error(
          `${building.id}: passage ${link.id} does not run straight into block ${link.to}`,
        );
      if (Math.abs(rise) > 2 * STEP)
        throw new Error(
          `${building.id}: passage ${link.id} would need stairs (${rise.toFixed(2)} m)`,
        );
      // One floor between the walls, half as high as the difference: a low step at each end.
      const at = (p[across]! + q[across]!) / 2,
        out = side.endsWith('0');
      const low = out ? at : interior[side],
        high = out ? interior[side] : at;
      const rect: Rect = across
        ? { u0: from, u1: to, v0: low, v1: high }
        : { u0: low, u1: high, v0: from, v1: to };
      const legs: LinkLeg[] = [{ rect, rise: rise / 2 }];
      put(building.id, {
        id: link.id,
        floorId: link.floor,
        leads: { buildingId: link.to, floorId: link.toFloor },
        words: link.signs[0],
        side,
        from,
        to,
        legs,
        mouth: { side, at, from, to },
        up: rise / 2,
      });
      put(link.to, {
        id: link.id,
        floorId: link.toFloor,
        leads: { buildingId: building.id, floorId: link.floor },
        words: link.signs[1],
        side: end.side,
        from: end.corridor.v0,
        to: end.corridor.v1,
      });
    }
  return out;
}

type Link = NonNullable<Building['links']>[number];

/** Is this spot inside the outline of any building? */
const builtUp = (campus: Campus, spot: Vec2) =>
  campus.buildings.some(
    ({ footprint }) => footprint && pointInPolygon(spot, footprint),
  );

/**
 * A passage with a corner: out of the end of the corridor, along the outside of the block
 * and into the wall of the other block that stands across the way, with a short piece
 * sideways where the two do not line up.
 */
function bentCut(
  campus: Campus,
  own: InteriorLayout,
  other: InteriorLayout,
  link: Link,
): { here: LinkCut; there: LinkCut } {
  const { width, gap, windows } = link.bend!;
  const { floor, corridor, side } = corridorEnd(
      own,
      link.floor,
      middleOf(other),
    ),
    into = other.floors.find((f) => f.floorId === link.toFloor);
  const refuse = (why: string): never => {
    throw new Error(`${own.buildingId}: passage ${link.id} ${why}`);
  };
  if (!into) return refuse('leads nowhere');
  const rise = into.base - floor.base;
  if (Math.abs(rise) > 2 * STEP)
    return refuse(`would need stairs (${rise.toFixed(2)} m)`);
  const { interior } = own,
    out = side === 'u1' ? 1 : -1,
    on = toLocal(own.frame, middleOf(other))[1] > corridor.v1 ? 1 : -1;
  // The walls of the other block as lines in this frame; the nearest one stands across the way.
  const o = other.interior;
  const across = (
    [
      ['u0', o.u0, o.v0, o.u0, o.v1],
      ['u1', o.u1, o.v0, o.u1, o.v1],
      ['v0', o.u0, o.v0, o.u1, o.v0],
      ['v1', o.u0, o.v1, o.u1, o.v1],
    ] as const
  )
    .map(([name, u0, v0, u1, v1]) => {
      const p = toLocal(own.frame, toWorld(other.frame, u0, v0)),
        q = toLocal(own.frame, toWorld(other.frame, u1, v1));
      return {
        name,
        ends: p[0] < q[0] ? ([p, q] as const) : ([q, p] as const),
      };
    })
    .reduce((a, b) =>
      on * (a.ends[0][1] + a.ends[1][1]) < on * (b.ends[0][1] + b.ends[1][1])
        ? a
        : b,
    );
  const [p, q] = across.ends,
    slope = (q[1] - p[1]) / (q[0] - p[0]);
  // The long piece beside the outside wall, and the opening in the other block.
  const near = interior[side] + out * gap,
    long = out > 0 ? near : near - width,
    from = Math.max(p[0] + 0.1, Math.min(q[0] - 0.1 - width, long)),
    to = from + width,
    at = p[1] + slope * ((from + to) / 2 - p[0]);
  if (Math.abs(slope * width) > SKEW || on * (at - corridor.v0) < width * 2)
    return refuse(`does not meet a straight wall of block ${link.to}`);
  const turned = Math.abs(from - long) > 0.02,
    // A door at the end of the corridor: the passage leaves through the side of the way behind it.
    porch =
      floor.level === 0
        ? own.doors.find(
            ({ vestibule: v }) =>
              Math.abs(v[side === 'u1' ? 'u0' : 'u1'] - interior[side]) < 0.01,
          )?.vestibule
        : undefined,
    edge = on < 0 ? (porch ?? corridor).v0 : (porch ?? corridor).v1,
    stop = turned ? at - on * width : at;
  const span = (a: number, b: number) =>
    [Math.min(a, b), Math.max(a, b)] as const;
  const rectOf = (u: readonly [number, number], v: readonly [number, number]) =>
    ({ u0: u[0], u1: u[1], v0: v[0], v1: v[1] }) satisfies Rect;
  const rects = [
    porch ??
      rectOf(span(interior[side], out > 0 ? long + width : long), [
        corridor.v0,
        corridor.v1,
      ]),
    rectOf([long, long + width], span(edge, stop)),
    ...(turned
      ? [
          rectOf(
            [Math.min(long, from), Math.max(long, from) + width],
            span(stop, at),
          ),
        ]
      : []),
  ];
  const back = out > 0 ? 'u0' : 'u1';
  const legs = rects.map((rect, i): LinkLeg => {
    if (porch && !i) return { rect, rise: 0, door: true };
    const leg: LinkLeg = { rect, rise: rise / 2 };
    if (!windows || !i) return leg;
    // Only the part that looks into the open, not at the wall of a block.
    const free = (v: number) =>
      !builtUp(campus, toWorld(own.frame, rect[back] - out * (gap + 0.5), v));
    let low = Infinity,
      high = -Infinity;
    for (let v = rect.v0; v <= rect.v1 + 0.01; v += 0.1)
      if (free(v)) {
        low = Math.min(low, v);
        high = Math.max(high, v);
      }
    if (high - low < 1.5) return leg;
    return {
      ...leg,
      windows: { side: back, style: windows, from: low, to: high },
    };
  });
  const corners = [from, to].map((u) =>
    toLocal(other.frame, toWorld(own.frame, u, at)),
  ) as [[number, number], [number, number]];
  const run = across.name.startsWith('u') ? 1 : 0;
  const [a, b] = span(corners[0][run], corners[1][run]);
  return {
    here: {
      id: link.id,
      floorId: link.floor,
      leads: { buildingId: link.to, floorId: link.toFloor },
      words: link.signs[0],
      side,
      from: corridor.v0,
      to: corridor.v1,
      legs,
      mouth: { side: on < 0 ? 'v0' : 'v1', at, from, to },
      up: rise / 2,
    },
    there: {
      id: link.id,
      floorId: link.toFloor,
      leads: { buildingId: own.buildingId, floorId: link.floor },
      words: link.signs[1],
      side: across.name,
      from: a,
      to: b,
    },
  };
}
