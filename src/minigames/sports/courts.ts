import campusJson from '../../../data/campus.json';
import cafe from '../../../data/details/cafe.json';
import south from '../../../data/details/south.json';
import sports from '../../../data/details/sports.json';
import type { Venue } from '../venue';
import type { CutBox } from './worldcut';

// Exact playing frames of the drawn courts. The venue a game gets is only the
// bounding rectangle of a traced area; the painted lines, hoops, goals and
// stumps come from data/details/south.json and cafe.json. These functions
// repeat the few steps of art/south.py and art/cafe.py, so the moving
// equipment stands exactly where the picture shows it.

type P = readonly [number, number];
type Mutable = [number, number];

const sub = (a: P, b: P): Mutable => [a[0] - b[0], a[1] - b[1]];
const plus = (a: P, b: P, k = 1): Mutable => [a[0] + b[0] * k, a[1] + b[1] * k];
const mid = (a: P, b: P): Mutable => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const unit = (a: P): Mutable => {
  const l = Math.hypot(a[0], a[1]);
  return [a[0] / l, a[1] / l];
};

/** A playing area: `u` runs along it, `v` across, `y` is the playing surface. */
export interface Court extends Venue {
  /** Fence or field edge the ball stays inside: corner points in order. */
  edge: P[];
}

/** Traced quad with its north-west corner first (area_frame in art/south.py). */
function areaFrame(id: string) {
  const polygon = campusJson.areas.find((a) => a.id === id)?.polygon as
    P[] | undefined;
  if (!polygon || polygon.length < 4)
    throw new Error(
      `data/campus.json: area "${id}" needs a four-point polygon`,
    );
  const q = [...polygon].sort((a, b) => a[1] - b[1]);
  const [nw, ne] = q.slice(0, 2).sort((a, b) => a[0] - b[0]) as [P, P];
  const [sw, se] = q.slice(2, 4).sort((a, b) => a[0] - b[0]) as [P, P];
  return {
    nw,
    along: mid(sub(ne, nw), sub(se, sw)),
    down: mid(sub(sw, nw), sub(se, ne)),
    quad: [nw, ne, se, sw] as P[],
  };
}

/** Offset a simple polygon outwards by d, inwards when negative. */
export function grown(points: readonly P[], d: number): P[] {
  const n = points.length;
  let area = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % n]!;
    area += a[0] * b[1] - b[0] * a[1];
  });
  const s = area > 0 ? 1 : -1;
  return points.map((b, i) => {
    const a = points[(i + n - 1) % n]!,
      c = points[(i + 1) % n]!;
    const e = unit(sub(b, a)),
      f = unit(sub(c, b));
    const n1: P = [e[1] * s, -e[0] * s],
      n2: P = [f[1] * s, -f[0] * s];
    const m = unit(plus(n1, n2));
    return plus(b, m, d / Math.max(0.35, m[0] * n1[0] + m[1] * n1[1]));
  });
}

/** Car park frame (u, v) of south.json to campus (x, z). */
function southPoint(p: readonly number[]): Mutable {
  const [ox, oz] = south.frame.origin as Mutable,
    [ux, uz] = south.frame.u as Mutable;
  return [ox + ux * p[0]! - uz * p[1]!, oz + uz * p[0]! + ux * p[1]!];
}

const court = (
  venue: Venue,
  center: P,
  u: P,
  length: number,
  width: number,
  y: number,
  edge: P[],
): Court => ({
  ...venue,
  y,
  center: [center[0], center[1]],
  u: [u[0], u[1]],
  // Same turning sense as venueOf: v is u turned towards +z.
  v: [-u[1], u[0]],
  length,
  width,
  edge,
});

/** Direction of the pitch in campus (x, z), from the futsal end to the north-east end. */
function pitchLine(): Mutable {
  const [ux, uz] = south.frame.u as Mutable;
  const a = (south.cricket.pitch.yaw * Math.PI) / 180;
  const c = Math.cos(a),
    s = Math.sin(a);
  return unit([ux * c + uz * s, uz * c - ux * s]);
}

/**
 * Cricket: `length` is from stumps to stumps; +u is the batter's end. The
 * concrete slab is shorter than that and lies towards the futsal end
 * (`pitch.shift`), so `center` is the middle between the wickets.
 */
export function cricketCourt(venue: Venue): Court {
  const { pitch, boundary } = south.cricket;
  const s = sports.cricket.batAt;
  const line = pitchLine();
  return court(
    venue,
    plus(southPoint(pitch.uv), line, pitch.shift),
    [line[0] * s, line[1] * s],
    pitch.stumps,
    pitch.width,
    sports.cricket.surface,
    boundary.uv.map(southPoint),
  );
}

/**
 * The volleyball net on the ground, with its posts: a cricket match leaves it
 * out of the picture (`stage.cut` with these materials of the part "south").
 */
export const VOLLEYBALL_NET: {
  materials: readonly string[];
  box: CutBox;
} = (() => {
  const { uv, w, h } = south.cricket.volleyball;
  const [x, z] = southPoint(uv);
  return {
    materials: ['rust', 'goal_net', 'white', 'plain'],
    box: {
      center: [x, h / 2, z],
      u: unit(south.frame.u as Mutable),
      half: [w / 2 + 0.2, h / 2 + 0.5, 0.3],
    },
  };
})();

/** Futsal: `length` is from goal line to goal line. */
export function futsalCourt(venue: Venue): Court {
  const { nw, along, down, quad } = areaFrame(south.futsal.area);
  const m = sports.futsal.drawn.margin;
  const a = unit(along),
    d = unit(down);
  const length = Math.hypot(...along) - 2 * m,
    width = Math.hypot(...down) - 2 * m;
  const o = plus(plus(nw, a, m), d, m);
  const ap = south.futsal.apron;
  const edge: P[] = [
    plus(plus(nw, a, -ap.w), d, -ap.n),
    plus(plus(quad[1]!, a, ap.e), d, -ap.n),
    plus(plus(quad[2]!, a, ap.e), d, ap.s),
    plus(plus(quad[3]!, a, -ap.w), d, ap.s),
  ];
  return court(
    venue,
    plus(plus(o, a, length / 2), d, width / 2),
    a,
    length,
    width,
    sports.futsal.surface,
    edge,
  );
}

/**
 * The goals of a match are a little bigger than the ones on the campus: from
 * the side line it is a game of goals. While it runs, futsal/pitch.ts draws
 * them in their place.
 */
const WIDER = 1.133,
  HIGHER = 1.122;
const cm = (n: number) => Math.round(n * 100) / 100;

export const FUTSAL_GOAL = {
  width: cm(south.futsal.goal.w * WIDER),
  height: cm(south.futsal.goal.h * HIGHER),
  depth: south.futsal.goal.d,
  roof: sports.futsal.drawn.roof,
  post: sports.futsal.drawn.post,
};

/** Basketball: `length` is base line to base line; +u is the hoop you use. */
export function basketballCourt(venue: Venue): Court {
  const b = south.basketball;
  const quad = grown(areaFrame(b.area).quad, -b.inset);
  const [nw, ne, se, sw] = quad as [P, P, P, P];
  const top = mid(nw, ne),
    bottom = mid(sw, se);
  const lng = unit(sub(bottom, top));
  const s = sports.basketball.shootAt;
  return court(
    venue,
    mid(top, bottom),
    [lng[0] * s, lng[1] * s],
    b.court[1]!,
    b.court[0]!,
    sports.basketball.surface,
    quad,
  );
}

const hoop = sports.basketball.drawn;
/** Distances from the court centre along u, and heights above the surface. */
export const hoopSpots = (c: Court) => {
  const post = c.length / 2 + hoop.post;
  return {
    post,
    rim: post - hoop.reach,
    /** Face of the board. */
    board: post - hoop.board,
    rimHeight: hoop.rim,
    freeThrow: c.length / 2 - hoop.freeThrow,
  };
};

/** Badminton: net at the centre, `length` 13.4 m; you stand at −u. */
export function badmintonCourt(venue: Venue): Court {
  const { origin, axis } = cafe.frame as unknown as {
    origin: Mutable;
    axis: Mutable;
  };
  const a = unit(axis);
  const v: P = [-a[1], a[0]];
  const at = cafe.courts.list[sports.badminton.court]!;
  const [width, length] = cafe.courts.size as Mutable;
  const s = -sports.badminton.youAt;
  const center = plus(plus(origin, a, at.a), v, at.b);
  const u: P = [v[0] * s, v[1] * s];
  const edge = (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([p, q]) =>
    plus(plus(center, v, p * (length / 2 + 2)), a, q * (width / 2 + 1.4)),
  );
  return court(venue, center, u, length, width, sports.badminton.surface, edge);
}

export const BADMINTON_NET = {
  /** Half distance between the posts. */
  half: cafe.courts.size[0]! / 2 + sports.badminton.drawn.postOut,
  /** Top of the net in the middle, above the playing surface. */
  top:
    sports.badminton.drawn.ground +
    sports.badminton.drawn.netTop -
    sports.badminton.surface,
};

/** Table tennis: the room's centre line; `y` is the floor. */
export function tableCourt(venue: Venue): Court {
  const s = -sports.tabletennis.youAt;
  const [ux, uz] = venue.u;
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  const v: P = [-uz, ux];
  return court(
    venue,
    venue.center,
    [ux * s, uz * s],
    venue.length,
    venue.width,
    venue.y,
    corners.map(([p, q]) =>
      plus(
        plus(venue.center, venue.u, (p * venue.length) / 2),
        v,
        (q * venue.width) / 2,
      ),
    ),
  );
}
export const TABLE = {
  length: 2.74,
  width: 1.525,
  top: sports.tabletennis.top,
};

/** Is a place in the world inside the fence or field edge? */
export function within(c: Court, x: number, z: number): boolean {
  let left = false,
    right = false;
  for (let i = 0; i < c.edge.length; i += 1) {
    const p = c.edge[i]!,
      q = c.edge[(i + 1) % c.edge.length]!;
    if ((q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]) > 0)
      left = true;
    else right = true;
  }
  return left !== right;
}

/** Metres from a point (court coordinates) to the edge along a direction. */
export function toEdge(
  c: Court,
  a: number,
  b: number,
  da: number,
  db: number,
): number {
  const x = c.center[0] + c.u[0] * a + c.v[0] * b,
    z = c.center[1] + c.u[1] * a + c.v[1] * b;
  const dx = c.u[0] * da + c.v[0] * db,
    dz = c.u[1] * da + c.v[1] * db;
  let best = Infinity;
  for (let i = 0; i < c.edge.length; i += 1) {
    const p = c.edge[i]!,
      q = c.edge[(i + 1) % c.edge.length]!;
    const ex = q[0] - p[0],
      ez = q[1] - p[1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((p[0] - x) * ez - (p[1] - z) * ex) / den,
      s = ((p[0] - x) * dz - (p[1] - z) * dx) / den;
    if (t > 0 && s >= 0 && s <= 1) best = Math.min(best, t);
  }
  return best;
}

export const CRICKET = sports.cricket;
