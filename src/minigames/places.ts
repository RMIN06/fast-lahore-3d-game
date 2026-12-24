import campusJson from '../../data/campus.json';
import games from '../../data/details/games.json';
import type { Venue } from './venue';

// Places of games that have no court of their own (data/details/games.json):
// a box in the frame of a traced area.

export type PlaceId = keyof typeof games.places;
type P = readonly [number, number];

export interface Place extends Venue {
  /** World point: metres along and across from the middle, and up. */
  point(along: number, across: number, up?: number): [number, number, number];
  /** Corners of the fence round the area, in the frame of the place: north-west first, clockwise. */
  fence: [number, number][];
}

const made = new Map<PlaceId, Place>();

export function placeOf(id: PlaceId): Place {
  const old = made.get(id);
  if (old) return old;
  const { area, box, y, label, inset } = games.places[id];
  const polygon = campusJson.areas.find((a) => a.id === area)?.polygon as
    P[] | undefined;
  if (polygon?.length !== 4)
    throw new Error(
      `data/details/games.json: "${id}" needs a four-point area "${area}"`,
    );
  // North-west corner first, as in art/south.py.
  const q = [...polygon].sort((a, b) => a[1] - b[1]);
  const [nw, ne] = q.slice(0, 2).sort((a, b) => a[0] - b[0]) as [P, P];
  const [sw, se] = q.slice(2).sort((a, b) => a[0] - b[0]) as [P, P];
  const x = ne[0] - nw[0] + se[0] - sw[0],
    z = ne[1] - nw[1] + se[1] - sw[1],
    l = Math.hypot(x, z);
  const u: [number, number] = [x / l, z / l],
    v: [number, number] = [-u[1], u[0]];
  const [a0, b0, a1, b1] = box as [number, number, number, number];
  const a = (a0 + a1) / 2,
    b = (b0 + b1) / 2;
  const middle = (i: 0 | 1) => q.reduce((s, p) => s + p[i], 0) / 4;
  const center: [number, number] = [
    middle(0) + u[0] * a + v[0] * b,
    middle(1) + u[1] * a + v[1] * b,
  ];
  const local = ([px, pz]: P): [number, number] => {
    const dx = px - center[0],
      dz = pz - center[1];
    return [dx * u[0] + dz * u[1], dx * v[0] + dz * v[1]];
  };
  const fence = [nw, ne, se, sw].map((p, i) => {
    const [fa, fb] = local(p);
    return [
      fa + (i === 0 || i === 3 ? inset : -inset),
      fb + (i < 2 ? inset : -inset),
    ] as [number, number];
  });
  const place: Place = {
    fence,
    id,
    label,
    y,
    center,
    u,
    v,
    length: a1 - a0,
    width: b1 - b0,
    areaId: area,
    point: (along, across, up = 0) => [
      center[0] + u[0] * along + v[0] * across,
      y + up,
      center[1] + u[1] * along + v[1] * across,
    ],
  };
  made.set(id, place);
  return place;
}

/** Inside the place, or a few steps from it. */
export function nearPlace(id: PlaceId, x: number, z: number, slack = 3) {
  const p = placeOf(id),
    dx = x - p.center[0],
    dz = z - p.center[1];
  return (
    Math.abs(dx * p.u[0] + dz * p.u[1]) < p.length / 2 + slack &&
    Math.abs(dx * p.v[0] + dz * p.v[1]) < p.width / 2 + slack
  );
}
