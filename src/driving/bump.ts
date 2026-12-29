// A vehicle runs into a friend: he is thrown up a little and stands up again,
// nobody is hurt. Here is only how hard and which way; the body does the rest
// (src/systems/bodies/knock.ts), and the room tells the others
// (src/multiplayer/scene/toss.ts). Plain numbers, unit tested.

/** A friend on his feet. */
export interface OnFoot {
  id: string;
  x: number;
  y: number;
  z: number;
}
/** The push that somebody gets along the ground (m/s, world). */
export interface Push {
  vx: number;
  vz: number;
}
/** What this needs of a vehicle. */
interface Runs {
  spec: { kind: string; half: readonly [number, number]; mid: number };
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}

/** Half of the shoulders (m). */
const BODY = 0.3;
/** Slower than this it only pushes him aside (m/s). */
export const SLOW = 2;
/** So much of the speed he gets along the way of the vehicle, and to the side. */
const ALONG = 0.6,
  ASIDE = 0.38;
/** And never more (m/s): so far aside that a fast car goes past him, not through him. */
const MOST_ALONG = 4,
  MOST_ASIDE = 3;
/** A step aside: never more, so that it stays one (m/s). */
const STEP = 1.45;
/** What is left of the speed of a car, and of a motorbike. */
const CAR_KEEPS = 0.78,
  BIKE_KEEPS = 0.7;

/** Undefined when it does not touch him, or moves away from him. */
export function bump(v: Runs, p: OnFoot): Push | undefined {
  if (Math.abs(p.y - v.y) > 1.3) return undefined;
  const speed = Math.hypot(v.vx, v.vz);
  if (speed < 0.3) return undefined;
  const cos = Math.cos(v.yaw),
    sin = Math.sin(v.yaw);
  const dx = p.x - v.x,
    dz = p.z - v.z;
  // Along the nose from the middle of the body, and across it.
  const a = dx * cos - dz * sin - v.spec.mid,
    b = dx * sin + dz * cos;
  const [long, wide] = v.spec.half;
  const na = Math.min(long, Math.max(-long, a)),
    nb = Math.min(wide, Math.max(-wide, b));
  if (Math.hypot(a - na, b - nb) > BODY) return undefined;
  // Speed of the vehicle in the same frame.
  const va = v.vx * cos - v.vz * sin,
    vb = v.vx * sin + v.vz * cos;
  // Behind it, or beside a car that slides away from him.
  const inside = a === na && b === nb;
  if (!inside && va * (a - na) + vb * (b - nb) < 0) return undefined;
  if (va * a < 0 && Math.abs(a) > long * 0.8) return undefined;
  const side = b < 0 ? -1 : 1;
  let pa: number, pb: number;
  if (speed < SLOW) {
    // Out of its way, by the shorter side.
    const push = Math.min(STEP, 0.7 + 0.5 * speed);
    const before = Math.abs(a) > long - 0.1 && Math.abs(b) < wide * 0.5;
    pa = push * (before ? 0.7 : 0.25) * Math.sign(va || 1);
    pb = push * (before ? 0.7 : 0.95) * side;
  } else {
    // The nearer to its edge, the more to the side.
    const edge = 0.85 + 0.3 * Math.min(1, Math.abs(b) / wide);
    const most = (push: number, most: number) =>
      Math.min(most, Math.max(-most, push));
    pa = most(va * ALONG, MOST_ALONG);
    pb = most(vb * ALONG + side * speed * ASIDE * edge, MOST_ASIDE);
  }
  return { vx: pa * cos + pb * sin, vz: -pa * sin + pb * cos };
}

/** What the vehicle keeps of its speed. */
export const kept = (v: Runs): number =>
  Math.hypot(v.vx, v.vz) < SLOW
    ? 1
    : v.spec.kind === 'bike'
      ? BIKE_KEEPS
      : CAR_KEEPS;

/** Who may be hit now, and what happens then: set by the room (src/multiplayer). */
export const onFoot: {
  list?: (() => Iterable<OnFoot>) | undefined;
  hit?: ((id: string, push: Push) => void) | undefined;
} = {};
