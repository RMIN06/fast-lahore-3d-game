import { inwardOf, pointInPolygon } from '../../systems/campus-geometry';
import { centroid } from '../../systems/geometry-utils';
import type { Campus, Vec2 } from '../../types/campus';

// The places on the large map, by kind: what the legend counts, which one is the
// nearest, and where one stands when one gets there. All of it from data/campus.json.

export type Kind =
  | 'block'
  | 'food'
  | 'sport'
  | 'garden'
  | 'prayer'
  | 'gate'
  | 'parking'
  | 'friend'
  | 'task';
export interface Place {
  id: string;
  kind: Kind;
  name: string;
  /** Where it lies on the map. */
  at: Vec2;
  /** Spots to be led to, the best one first. */
  doors: readonly Vec2[];
}

export const KINDS: readonly { id: Kind; title: string; icon: string }[] = [
  {
    id: 'task',
    title: 'Your task',
    icon: 'M12 3 l2.700 5.800 6.300 .8 -4.600 4.300 1.200 6.200 -5.600 -3.100 -5.600 3.100 1.200 -6.200 -4.600 -4.300 6.300 -.8 Z',
  },
  {
    id: 'friend',
    title: 'Friends',
    icon: 'M9 11 a3.200 3.200 0 1 0 -.01 0 Z M3.500 19 c0 -4 2.400 -6 5.500 -6 s5.500 2 5.500 6 Z M16.500 11.500 a2.600 2.600 0 1 0 -.01 0 Z M16.500 13.500 c2.600 0 4.200 1.700 4.200 5 h-4',
  },
  {
    id: 'block',
    title: 'Buildings',
    icon: 'M4 20 V9 l8 -5 8 5 v11 Z M10 20 v-5 h4 v5',
  },
  {
    id: 'food',
    title: 'Food and chai',
    icon: 'M5 9 h11 v5 a5 5 0 0 1 -5 5 h-1 a5 5 0 0 1 -5 -5 Z M16 10.500 h1.500 a2.200 2.200 0 0 1 0 4.500 H16 M8 6 V4 M11.500 6 V4',
  },
  {
    id: 'sport',
    title: 'Sport',
    icon: 'M12 4 a8 8 0 1 0 .01 0 Z M12 8.500 l3.300 2.400 -1.300 3.900 h-4 l-1.300 -3.900 Z',
  },
  {
    id: 'garden',
    title: 'Gardens',
    icon: 'M12 20 V11 M12 14 C7 14 5 11 5 6 c5 0 7 3 7 8 Z M12 12 c0 -4 2 -6 7 -6 0 4 -2 6.500 -7 6.500',
  },
  {
    id: 'prayer',
    title: 'Prayer',
    icon: 'M12 3.500 v2 M12 5.500 C8 8 6 10 6 13 v6.500 h12 V13 C18 10 16 8 12 5.500 Z M10 19.500 V16 a2 2 0 0 1 4 0 v3.500',
  },
  {
    id: 'gate',
    title: 'Gates',
    icon: 'M4 20 V6 M20 20 V6 M4 8 h16 M8 20 V8 M12 20 V8 M16 20 V8',
  },
  {
    id: 'parking',
    title: 'Parking',
    icon: 'M8 20 V5 h5.500 a4.200 4.200 0 0 1 0 8.500 H8',
  },
];

const AREA_KIND: Record<string, Kind | undefined> = {
  cafe: 'food',
  shop: 'food',
  court: 'sport',
  ground: 'sport',
  lawn: 'garden',
  masjid: 'prayer',
  prayer: 'prayer',
  parking: 'parking',
};
/** Metres in front of a door and inside a gate. */
const STEP = 1.6,
  GATE = 3;

/** Every place that has a name and lies on the map; `nameOf` says how people call it. */
export function mapPlaces(
  campus: Campus,
  nameOf: (label: string) => string = (l) => l,
): Place[] {
  const blocks = campus.buildings.flatMap((b): Place[] => {
    const plan = b.footprint;
    if (!plan) return [];
    const doors = (b.entries ?? []).flatMap((e) =>
      e.position ? [outside(e.position, plan)] : [],
    );
    const at = centroid(plan);
    return [
      {
        id: `building:${b.id}`,
        kind: 'block',
        name: b.label,
        at,
        doors: doors.length ? doors : [at],
      },
    ];
  });
  const areas = campus.areas.flatMap((a): Place[] => {
    const kind = AREA_KIND[a.kind];
    if (!kind || !a.polygon) return [];
    const at = centroid(a.polygon);
    const inside = pointInPolygon(at, a.polygon) ? [at] : [];
    // Where the middle is full (a fountain, a counter), the rim is still the place.
    const rim = a.polygon.map((p): Vec2 => [
      p[0] + (at[0] - p[0]) * 0.12,
      p[1] + (at[1] - p[1]) * 0.12,
    ]);
    return [
      {
        id: `area:${a.id}`,
        kind,
        name: nameOf(a.label),
        at,
        doors: [...inside, ...rim],
      },
    ];
  });
  const gates = campus.gates.flatMap((g): Place[] => {
    if (!g.position) return [];
    const [ix, iz] = g.heading === undefined ? [0, 0] : inwardOf(g.heading);
    return [
      {
        id: `gate:${g.id}`,
        kind: 'gate',
        name: g.label,
        at: g.position,
        doors: [
          [g.position[0] + ix * GATE, g.position[1] + iz * GATE],
          g.position,
        ],
      },
    ];
  });
  return [...blocks, ...areas, ...gates];
}

/** A step out of a door: away from the block. */
function outside(door: Vec2, plan: Vec2[]): Vec2 {
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4,
      p: Vec2 = [door[0] + Math.cos(a) * STEP, door[1] + Math.sin(a) * STEP],
      back: Vec2 = [door[0] - Math.cos(a) * STEP, door[1] - Math.sin(a) * STEP];
    if (!pointInPolygon(p, plan) && pointInPolygon(back, plan)) return p;
  }
  return door;
}

export const metresTo = (p: Pick<Place, 'at'>, from: Readonly<Vec2>): number =>
  Math.hypot(p.at[0] - from[0], p.at[1] - from[1]);

/** The places of a kind, the nearest one first. */
export const nearestFirst = (
  places: readonly Place[],
  kind: string,
  from: Readonly<Vec2>,
): Place[] =>
  places
    .filter((p) => p.kind === kind)
    .sort((a, b) => metresTo(a, from) - metresTo(b, from));

/** The place somebody points at: the nearest within `reach` metres. */
export function placeAt(
  places: readonly Place[],
  at: Readonly<Vec2>,
  reach: number,
): Place | undefined {
  let best: Place | undefined,
    least = reach;
  for (const p of places) {
    const d = metresTo(p, at);
    if (d < least) {
      least = d;
      best = p;
    }
  }
  return best;
}

export interface View {
  /** The point of the campus in the middle of the picture, and how large it is drawn. */
  x: number;
  z: number;
  scale: number;
}
export const ZOOM = { least: 1, most: 5 } as const;

/**
 * Keeps a view on the campus: `frame` is the drawn part (left, top, width, height),
 * `room` how much of it fits into the picture at scale 1 (metres).
 */
export function keptView(
  view: View,
  frame: readonly [number, number, number, number],
  room: readonly [number, number],
): View {
  const scale = Math.min(ZOOM.most, Math.max(ZOOM.least, view.scale));
  const [left, top, width, height] = frame;
  const along = (at: number, from: number, long: number, fits: number) => {
    const half = Math.min(long, fits / scale) / 2;
    return Math.min(from + long - half, Math.max(from + half, at));
  };
  return {
    x: along(view.x, left, width, room[0]),
    z: along(view.z, top, height, room[1]),
    scale,
  };
}
