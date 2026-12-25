import cafe from '../../data/details/cafe.json';
import north from '../../data/details/north.json';
import outdoor from '../../data/details/outdoor.json';
import { cellStyleOf } from '../realism/rooms-style';
import type { Manifest } from '../realism/manifest';
import { edgeOutward, pointInPolygon } from '../systems/campus-geometry';
import {
  floorAt,
  inRect,
  onStairs,
  toLocal,
  toWorld,
} from '../systems/interior';
import type { InteriorLayout, RoomLayout } from '../systems/interior';
import type { Campus, Vec2 } from '../types/campus';
import { LAWN_HEIGHT, riseOf, type OutdoorData } from './outdoor';

// Where the campus makes sound, worked out from the same data the pictures are
// built from (campus.json, data/details, public/world/*.json). No coordinates
// are written here. Pure: no Web Audio, no stores.

export interface Spot {
  x: number;
  y: number;
  z: number;
}
export interface Water extends Spot {
  /** One tall plume (fountain) or a row of small jets. */
  kind: 'fountain' | 'jets';
  level: number;
}
/** Somewhere people sit and talk. */
export interface Crowd extends Spot {
  id: string;
  /** Indoors: the room; outdoors: undefined. */
  spaceId?: string | undefined;
  buildingId?: string | undefined;
  /** 'cafe' has crockery and a kitchen; 'seats' and 'class' only talk. */
  kind: 'cafe' | 'seats' | 'class';
  /** Tables: where cups and chairs sound. */
  tables: Spot[];
  /** Counters: frying, trays. */
  counters: Spot[];
}
export interface Court extends Spot {
  id: string;
  sport: 'cricket' | 'futsal' | 'basketball' | 'badminton';
  /** Half the longer side (m). */
  half: number;
  u: Vec2;
}
/** Steady hum of a machine. */
export interface Hum extends Spot {
  level: number;
  spaceId?: string | undefined;
}
export interface Outline {
  id: string;
  polygon: Vec2[];
  /** Height of the roof (m). */
  top: number;
}
export interface Places {
  waters: Water[];
  /** The street outside the wall that has the main gate: a line. */
  road: { from: Vec2; to: Vec2; lanes: number };
  crowds: Crowd[];
  /** Tree trunks: position and how high its crown sits. */
  trees: Spot[];
  /** Grassy edges where a cricket would sit. */
  edges: Spot[];
  courts: Court[];
  hums: Hum[];
  buildings: Outline[];
  lawns: Vec2[][];
  raised: Vec2[][];
}

const mean = (list: readonly (readonly number[])[], i: number) =>
  list.reduce((s, p) => s + p[i]!, 0) / list.length;

/** Pools of the manifests as sources: one per pool. */
export const watersOf = (manifests: readonly Pick<Manifest, 'pools'>[]) =>
  manifests
    .flatMap((m) => m.pools)
    .flatMap((pool): Water[] => {
      const jets = pool.jets ?? [];
      if (!jets.length) return [];
      const plume = Math.max(...jets.map((j) => j[2]));
      const tall = plume > 0.7;
      const main = tall ? jets.filter((j) => j[2] === plume) : jets;
      return [
        {
          kind: tall ? 'fountain' : 'jets',
          x: mean(main, 0),
          y: pool.y + 0.2,
          z: mean(main, 1),
          // Water falling from higher is louder.
          level: tall
            ? 0.75 + 0.3 * Math.min(1.6, plume)
            : Math.min(1.2, 0.5 + 0.1 * jets.length),
        },
      ];
    });

/** The open cafe's own frame: metres along the block front, and across it. */
const cafePoint = ([a, b]: readonly number[]): Vec2 => {
  const [ox, oz] = cafe.frame.origin as Vec2;
  const [ax, az] = cafe.frame.axis as Vec2;
  const l = Math.hypot(ax, az);
  const u = [ax / l, az / l] as const;
  return [ox + u[0] * a! - u[1] * b!, oz + u[1] * a! + u[0] * b!];
};
const at = ([x, z]: Vec2, y: number): Spot => ({ x, y, z });

function openCafe(): Crowd {
  const y = cafe.levels.ground;
  const tables = cafe.tables.map((t) => at(cafePoint(t), y + 0.8));
  const counters = cafe.wings.flatMap((w) => {
    const turn = (w.turn * Math.PI) / 180;
    const [a0, b0] = w.origin as Vec2;
    return w.bays.flatMap((bay, i) => {
      if (bay.kind !== 'counter') return [];
      const along = (w.length * (i + 0.5)) / w.bays.length;
      return [
        at(
          cafePoint([
            a0 + Math.cos(turn) * along,
            // A quarter turn runs back along b.
            b0 - Math.sin(turn) * along,
          ]),
          y + 1.1,
        ),
      ];
    });
  });
  return {
    id: 'new-cafe',
    kind: 'cafe',
    x: tables.reduce((s, t) => s + t.x, 0) / tables.length,
    y: y + 1.2,
    z: tables.reduce((s, t) => s + t.z, 0) / tables.length,
    tables,
    counters,
  };
}

/** Points on a grid over a room, for tables nobody has measured. */
const spread = (l: InteriorLayout, r: RoomLayout, step: number, y: number) => {
  const out: Spot[] = [];
  const { u0, u1, v0, v1 } = r.rect;
  const nu = Math.max(1, Math.round((u1 - u0) / step)),
    nv = Math.max(1, Math.round((v1 - v0) / step));
  for (let i = 0; i < nu; i += 1)
    for (let j = 0; j < nv; j += 1)
      out.push(
        at(
          toWorld(
            l.frame,
            u0 + ((u1 - u0) * (i + 0.5)) / nu,
            v0 + ((v1 - v0) * (j + 0.5)) / nv,
          ),
          r.anchor[1] + y,
        ),
      );
  return out;
};

const SITTING = new Set(['cafe', 'open_seating', 'student_centre']);

function indoorCrowds(layouts: readonly InteriorLayout[]): Crowd[] {
  return layouts.flatMap((l) =>
    l.floors.flatMap((f) =>
      f.rooms
        .filter((r) => SITTING.has(r.kind))
        .map((r): Crowd => {
          const isCafe = r.kind === 'cafe';
          // The kitchen side is the short wall farthest from the door.
          const { u0, u1, v0, v1 } = r.rect;
          const end =
            Math.abs(r.door.u - u0) > Math.abs(r.door.u - u1) ? u0 : u1;
          const counter = toWorld(
            l.frame,
            end + Math.sign((u0 + u1) / 2 - end) * 1.2,
            (v0 + v1) / 2,
          );
          return {
            id: r.spaceId,
            spaceId: r.spaceId,
            buildingId: l.buildingId,
            kind: isCafe ? 'cafe' : 'seats',
            x: r.anchor[0],
            y: r.anchor[1] + 1.2,
            z: r.anchor[2],
            tables: spread(l, r, 5, 0.8),
            counters: isCafe ? [at(counter, r.anchor[1] + 1.1)] : [],
          };
        }),
    ),
  );
}

/** Ceiling units (rooms-style says how many), cafe fridges, wall units. */
function humsOf(layouts: readonly InteriorLayout[]): Hum[] {
  const rooms = layouts.flatMap((l) =>
    l.floors.flatMap((f) =>
      f.rooms.flatMap((r): Hum[] => {
        const style = cellStyleOf(l.buildingId, r.kind);
        const n = Math.min(2, style.ac);
        if (!n) return [];
        const { u0, u1, v0, v1 } = r.rect;
        const wide = u1 - u0 >= v1 - v0;
        return Array.from({ length: n }, (_, i) => {
          const k = (i + 0.5) / n;
          return {
            ...at(
              toWorld(
                l.frame,
                wide ? u0 + (u1 - u0) * k : (u0 + u1) / 2,
                wide ? (v0 + v1) / 2 : v0 + (v1 - v0) * k,
              ),
              r.anchor[1] + style.height - 0.1,
            ),
            level: 0.55,
            spaceId: r.spaceId,
          };
        });
      }),
    ),
  );
  const y = cafe.levels.ground;
  return [
    ...rooms,
    ...cafe.fridges.map((f) => ({
      ...at(cafePoint(f.at), y + 0.4),
      level: 0.5,
    })),
    ...cafe.acs.map((a) => ({ ...at(cafePoint(a), y + 2.4), level: 0.6 })),
  ];
}

/** Middle and long direction of a traced area. */
function courtOf(campus: Campus, id: string, sport: Court['sport']): Court[] {
  const polygon = campus.areas.find((a) => a.id === id)?.polygon;
  if (!polygon) return [];
  const x = mean(polygon, 0),
    z = mean(polygon, 1);
  let far = [1, 0] as Vec2,
    half = 0;
  for (const [px, pz] of polygon) {
    const d = Math.hypot(px - x, pz - z);
    if (d > half) {
      half = d;
      far = [(px - x) / d, (pz - z) / d];
    }
  }
  return [{ id, sport, x, y: 0.1, z, half, u: far }];
}

/** The street runs outside the wall that holds the main gate (map origin). */
function roadOf(campus: Campus): Places['road'] {
  const wall = campus.boundary.polygon!;
  const gate =
    campus.gates.find((g) => g.id === campus.meta.origin)?.position ??
    ([0, 0] as Vec2);
  let edge = 0,
    best = Infinity;
  wall.forEach((a, i) => {
    const b = wall[(i + 1) % wall.length]!;
    const d = lineDistance(gate, a, b).distance;
    if (d < best) {
      best = d;
      edge = i;
    }
  });
  const a = wall[edge]!,
    b = wall[(edge + 1) % wall.length]!;
  const [nx, nz] = edgeOutward(wall, edge);
  const [near, far] = north.outside.street as Vec2;
  const off = (near + far) / 2;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as const;
  const more = north.outside.reach;
  return {
    from: [a[0] + nx * off - u[0] * more, a[1] + nz * off - u[1] * more],
    to: [b[0] + nx * off + u[0] * more, b[1] + nz * off + u[1] * more],
    lanes: (far - near) / 4,
  };
}

/** Nearest point of a segment: distance and position along it (m). */
export function lineDistance(p: Vec2, a: Vec2, b: Vec2) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  const along = Math.max(
    0,
    Math.min(l, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l),
  );
  return {
    along,
    length: l,
    distance: Math.hypot(
      p[0] - a[0] - (dx * along) / l,
      p[1] - a[1] - (dz * along) / l,
    ),
  };
}

export function buildPlaces(
  campus: Campus,
  layouts: readonly InteriorLayout[],
  manifests: readonly Pick<Manifest, 'pools'>[] = [],
): Places {
  const walk = outdoor.walk as { polygon: Vec2[]; y: number }[];
  const rise = (w: (typeof walk)[number]) =>
    riseOf(outdoor as unknown as OutdoorData, w);
  const drawn = walk.filter((w) => rise(w) === LAWN_HEIGHT);
  const lawns = drawn.map((w) => w.polygon);
  const edges = drawn.flatMap(({ polygon, y }) => {
    // Every third corner is plenty; rounded corners have many.
    const step = Math.max(1, Math.floor(polygon.length / 6));
    return polygon.filter((_, i) => i % step === 0).map((p) => at(p, y + 0.1));
  });
  const buildings = layouts.flatMap((l): Outline[] => {
    const polygon = campus.buildings.find(
      (b) => b.id === l.buildingId,
    )?.footprint;
    return polygon
      ? [{ id: l.buildingId, polygon, top: l.floors.at(-1)!.top }]
      : [];
  });
  return {
    waters: watersOf(manifests),
    road: roadOf(campus),
    crowds: [openCafe(), ...indoorCrowds(layouts)],
    trees: (outdoor.trunks as number[][]).map((t) => ({
      x: t[0]!,
      z: t[1]!,
      y: Math.min(11, 3 + t[2]! * 18),
    })),
    edges,
    courts: [
      ...courtOf(campus, 'cricket-ground', 'cricket'),
      ...courtOf(campus, 'futsal', 'futsal'),
      ...courtOf(campus, 'basketball', 'basketball'),
      ...courtOf(campus, 'badminton', 'badminton'),
    ],
    hums: humsOf(layouts),
    buildings,
    lawns,
    raised: walk.filter((w) => rise(w) > LAWN_HEIGHT).map((w) => w.polygon),
  };
}

/** Which building a point is in, on which floor and in which room. */
export interface Where {
  layout?: InteriorLayout | undefined;
  floorId?: string | undefined;
  level: number;
  room?: RoomLayout | undefined;
  part?: 'corridor' | 'hall' | 'atrium' | 'stairs' | undefined;
}
export function whereIs(
  places: Pick<Places, 'buildings'>,
  layouts: readonly InteriorLayout[],
  x: number,
  y: number,
  z: number,
  into: Where = { level: 0 },
): Where {
  into.layout = into.room = into.floorId = into.part = undefined;
  into.level = 0;
  const point: Vec2 = [x, z];
  const building = places.buildings.find(
    (b) => y < b.top + 0.5 && pointInPolygon(point, b.polygon),
  );
  if (!building) return into;
  const layout = layouts.find((l) => l.buildingId === building.id)!;
  const floor = floorAt(layout, y);
  const [u, v] = toLocal(layout.frame, point);
  into.layout = layout;
  into.floorId = floor.floorId;
  into.level = floor.level;
  into.room = floor.rooms.find((r) => inRect(r.rect, u, v));
  if (into.room) return into;
  if (onStairs(layout, u, v, y)) into.part = 'stairs';
  // An opening in a floor is heard on both floors it joins.
  else if (
    layout.voids.some((o) => {
      const upper = layout.floors.findIndex((f) => f.floorId === o.floorId);
      const own = layout.floors.indexOf(floor);
      return (own === upper || own === upper - 1) && inRect(o.rect, u, v, 5);
    })
  )
    into.part = 'atrium';
  else into.part = inRect(layout.hall, u, v) ? 'hall' : 'corridor';
  return into;
}

/** What is underfoot outdoors where the drawn lawns and terraces say so. */
export function groundOf(
  places: Pick<Places, 'lawns' | 'raised'>,
  x: number,
  z: number,
): 'lawn' | 'terrace' | undefined {
  if (places.raised.some((p) => pointInPolygon([x, z], p))) return 'terrace';
  if (places.lawns.some((p) => pointInPolygon([x, z], p))) return 'lawn';
  return undefined;
}
