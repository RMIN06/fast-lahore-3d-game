// Hands that touch somebody else. A clip is made for two equal bodies at one
// distance; here the arm is led the last centimetres, so that the hands of a tall
// and a short person really meet. Pure arithmetic in the space of the rig
// (metres, y up, facing -z), nothing is allocated.

/** Where a hand goes while an act is performed with somebody (`ActWish.with`). */
export interface MeetSpec {
  hand: 'l' | 'r';
  /**
   * Halfway between the two, on the shoulder of the other one that this hand is
   * nearer to, or on one's own belly: then only as far out as the belly is bigger
   * than that of the body the clips are made on.
   */
  to: 'middle' | 'shoulder' | 'belly';
  /** Seconds of the clip between which it has to be there. */
  from: number;
  until: number;
  /** `middle`: height above the ground for a body like the one the clips are made on (m). */
  height?: number;
  /** From there to the palm: to the right, up, back (m). */
  at?: readonly [x: number, y: number, z: number];
  /** Shaking (up and down) or patting (only up), between these seconds. */
  beat?: { hz: number; by: number; from: number; until: number; pat?: boolean };
}

/** Seconds in which a hand is led to its place, and let go again. */
export const LEAD = 0.24;
/** How far the clothes over the belly are in front of the hips on the slimmer bodies (m). */
export const BELLY = 0.175;
const MOST_BELLY = 0.22;

/** How much further the belly of this body is out (m); it faces -z. */
export function bellyOut(
  at: { count: number } & Record<
    'getX' | 'getY' | 'getZ',
    (i: number) => number
  >,
  high: number,
): number {
  let out = 0;
  for (let i = 0; i < at.count; i += 1) {
    const y = at.getY(i) / high;
    if (y > 1 && y < 1.12 && Math.abs(at.getX(i)) < 0.09)
      out = Math.max(out, -at.getZ(i));
  }
  return Math.min(Math.max(out - BELLY, 0), MOST_BELLY);
}

/** Nobody bends further than this for a hand (rad). */
export const MOST_BOW = 0.3;
/** A taller person bends this much more for every metre of difference (rad). */
const BOW_TO_SHORTER = 0.9;

const smooth = (t: number) => {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
};

/** How much the hand is led at this second of the clip: 0..1. */
export const leading = (m: MeetSpec, seconds: number): number =>
  Math.min(
    smooth((seconds - m.from) / LEAD + 1),
    smooth((m.until - seconds) / LEAD + 1),
  );

/** Metres up from the place at this second: both people get the same. */
export function beatAt({ beat }: MeetSpec, seconds: number): number {
  if (!beat || seconds <= beat.from || seconds >= beat.until) return 0;
  const wave = Math.sin(2 * Math.PI * beat.hz * (seconds - beat.from));
  const edge = Math.min(
    smooth((seconds - beat.from) / 0.12),
    smooth((beat.until - seconds) / 0.18),
  );
  return beat.by * edge * (beat.pat ? Math.abs(wave) : wave);
}

/**
 * How far to bend from the lower back so that the arm reaches, and a little for
 * somebody shorter (rad).
 * @param short metres that are missing between the stretched arm and its goal
 * @param lever height of the shoulder above the lower back (m)
 * @param taller how much taller than the other one (m)
 */
export const bowFor = (short: number, lever: number, taller: number): number =>
  Math.min(
    MOST_BOW,
    Math.max(short, 0) / Math.max(lever, 0.1) +
      Math.max(taller - 0.03, 0) * BOW_TO_SHORTER,
  );

/** Turn `q` (at `o` in `turns`) so that direction a becomes direction b; result to `out`. */
function swing(
  turns: Float32Array,
  o: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  out: Float32Array,
  to: number,
): void {
  const l = Math.sqrt(
    (ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz),
  );
  let x = ay * bz - az * by;
  let y = az * bx - ax * bz;
  let z = ax * by - ay * bx;
  let w = l + ax * bx + ay * by + az * bz;
  const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w || 1);
  x *= n;
  y *= n;
  z *= n;
  w *= n;
  const qx = turns[o]!;
  const qy = turns[o + 1]!;
  const qz = turns[o + 2]!;
  const qw = turns[o + 3]!;
  out[to] = w * qx + x * qw + y * qz - z * qy;
  out[to + 1] = w * qy - x * qz + y * qw + z * qx;
  out[to + 2] = w * qz + x * qy - y * qx + z * qw;
  out[to + 3] = w * qw - x * qx - y * qy - z * qz;
}

/** The longest an arm is stretched, as a share of its length. */
const STRETCH = 0.985;
/** This last share of a leg is stretched slowly. */
const SNAP = 0.04;

/**
 * Two-bone IK: new world turns of upper arm and forearm so that the wrist comes
 * to (tx, ty, tz); the elbow stays on the side where the clip has it.
 * `arm`: bones shoulder, elbow, wrist. Writes both turns to `out` at `to`.
 * `front` (m) is for legs: a knee stays in front of the leg as in the clip, and when
 * the leg is so straight that this says nothing, it points to the front (-z).
 */
export function reachArm(
  points: Float32Array,
  turns: Float32Array,
  arm: readonly [number, number, number],
  tx: number,
  ty: number,
  tz: number,
  out: Float32Array,
  to: number,
  stretch = STRETCH,
  front = 0,
): void {
  const [s, e, h] = [arm[0] * 3, arm[1] * 3, arm[2] * 3];
  const sx = points[s]!;
  const sy = points[s + 1]!;
  const sz = points[s + 2]!;
  const ex = points[e]! - sx;
  const ey = points[e + 1]! - sy;
  const ez = points[e + 2]! - sz;
  const fx = points[h]! - points[e]!;
  const fy = points[h + 1]! - points[e + 1]!;
  const fz = points[h + 2]! - points[e + 2]!;
  const la = Math.sqrt(ex * ex + ey * ey + ez * ez);
  const lb = Math.sqrt(fx * fx + fy * fy + fz * fz);
  let nx = tx - sx;
  let ny = ty - sy;
  let nz = tz - sz;
  const far = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= far;
  ny /= far;
  nz /= far;
  const most = (la + lb) * stretch;
  let d = Math.min(Math.max(far, Math.abs(la - lb) + 0.02), most);
  // The last bit of a leg gives way slowly: straight all at once, the knee would snap.
  const eased = most * (1 - SNAP);
  if (front > 0 && far > eased)
    d = eased + most * SNAP * (1 - Math.exp((eased - far) / (most * SNAP)));
  // The elbow: as far along the line as the lengths want, out to its own side.
  const along = (la * la - lb * lb + d * d) / (2 * d);
  const out2 = Math.sqrt(Math.max(la * la - along * along, 0));
  let kx = ex,
    ky = ey,
    kz = ez;
  if (front > 0) {
    // How far the knee is out of the line that the leg has in the clip.
    const lx = ex + fx,
      ly = ey + fy,
      lz = ez + fz;
    const on =
      (ex * lx + ey * ly + ez * lz) / (lx * lx + ly * ly + lz * lz || 1);
    kx -= lx * on;
    ky -= ly * on;
    // Never behind it: a clip with a leg a little over-stretched would fold it backwards.
    kz = Math.min(kz - lz * on, 0) - front;
  }
  const dot = kx * nx + ky * ny + kz * nz;
  let px = kx - nx * dot;
  let py = ky - ny * dot;
  let pz = kz - nz * dot;
  let l = Math.sqrt(px * px + py * py + pz * pz);
  if (l < 1e-4) {
    // A straight arm: the elbow falls.
    px = -nx * -ny;
    py = ny * ny - 1;
    pz = nz * ny;
    l = Math.sqrt(px * px + py * py + pz * pz) || 1;
  }
  const gx = nx * along + (px / l) * out2;
  const gy = ny * along + (py / l) * out2;
  const gz = nz * along + (pz / l) * out2;
  swing(turns, arm[0] * 4, ex, ey, ez, gx, gy, gz, out, to);
  swing(
    turns,
    arm[1] * 4,
    fx,
    fy,
    fz,
    nx * d - gx,
    ny * d - gy,
    nz * d - gz,
    out,
    to + 4,
  );
}

/** Length that is missing if this arm is to bring its wrist there (m); 0 when it reaches. */
export function missing(
  points: Float32Array,
  arm: readonly [number, number, number],
  tx: number,
  ty: number,
  tz: number,
): number {
  const [s, e, h] = [arm[0] * 3, arm[1] * 3, arm[2] * 3];
  const span = (a: number, b: number) =>
    Math.hypot(
      points[a]! - points[b]!,
      points[a + 1]! - points[b + 1]!,
      points[a + 2]! - points[b + 2]!,
    );
  const far = Math.hypot(
    tx - points[s]!,
    ty - points[s + 1]!,
    tz - points[s + 2]!,
  );
  return Math.max(0, far - (span(s, e) + span(e, h)) * STRETCH);
}
