import type { Contact, Motion } from './motion';
import type { Box2 } from './walls';

// Vehicles that slide are not in the physics world: while somebody drives it stands
// still, and a box that is moved is found only after its next step. So they are
// turned rectangles here, and box against box is worked out in code.

/** Corners of what lies in both boxes, x and z in turn; used again every time. */
let now = new Float64Array(32),
  next = new Float64Array(32);

/** The level box of a vehicle where it is now. */
export function boxOf(m: Motion, out: Box2): void {
  const { half, mid } = m.spec;
  out.hx = half[0];
  out.hz = half[1];
  out.yaw = m.yaw;
  out.x = m.x + Math.cos(m.yaw) * mid;
  out.z = m.z - Math.sin(m.yaw) * mid;
}

/**
 * Do the two overlap, and what is the shortest way out for `box`? The normal
 * points from `other` to `box`, the point is the middle of what both cover. So a
 * flat push from behind does not turn anything.
 */
export function boxOnBox(box: Box2, other: Box2, out: Contact): boolean {
  const dx = box.x - other.x,
    dz = box.z - other.z;
  const reach = Math.hypot(box.hx, box.hz) + Math.hypot(other.hx, other.hz);
  if (dx * dx + dz * dz >= reach * reach) return false;
  const c1 = Math.cos(box.yaw),
    s1 = Math.sin(box.yaw),
    c2 = Math.cos(other.yaw),
    s2 = Math.sin(other.yaw);
  // How the axes of the one lie on those of the other.
  const c = Math.abs(c1 * c2 + s1 * s2),
    s = Math.abs(s1 * c2 - c1 * s2);
  let depth = Infinity,
    nx = 0,
    nz = 0;
  for (let i = 0; i < 4; i += 1) {
    const mine = i < 2,
      long = i % 2 === 0;
    const cos = mine ? c1 : c2,
      sin = mine ? s1 : s2;
    // Nose (cos, −sin), right side (sin, cos).
    const ax = long ? cos : sin,
      az = long ? -sin : cos;
    const own = mine ? box : other,
      far = mine ? other : box;
    const wide =
      (long ? own.hx : own.hz) +
      (long ? far.hx * c + far.hz * s : far.hx * s + far.hz * c);
    const off = dx * ax + dz * az;
    const over = wide - Math.abs(off);
    if (over <= 0) return false;
    // Nearly the same: keep to the first one, so that it does not jump.
    if (over >= depth - 1e-4) continue;
    depth = over;
    nx = off < 0 ? -ax : ax;
    nz = off < 0 ? -az : az;
  }
  out.nx = nx;
  out.nz = nz;
  out.depth = depth;
  middle(box, other, out);
  return true;
}

/** The middle of what both boxes cover, into `out.px, pz`. */
function middle(box: Box2, other: Box2, out: Contact): void {
  const c = Math.cos(box.yaw),
    s = Math.sin(box.yaw),
    c2 = Math.cos(other.yaw),
    s2 = Math.sin(other.yaw);
  // The other one in the frame of the box, cut at the four sides.
  for (let i = 0; i < 4; i += 1) {
    const ax = (i === 0 || i === 3 ? 1 : -1) * other.hx,
      az = (i < 2 ? 1 : -1) * other.hz;
    const x = other.x + c2 * ax + s2 * az - box.x,
      z = other.z - s2 * ax + c2 * az - box.z;
    now[i * 2] = x * c - z * s;
    now[i * 2 + 1] = x * s + z * c;
  }
  let n = 4;
  for (let side = 0; side < 4 && n; side += 1) {
    const axis = side >> 1,
      sign = side % 2 ? -1 : 1,
      limit = axis ? box.hz : box.hx;
    let k = 0;
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a = limit - sign * now[i * 2 + axis]!,
        b = limit - sign * now[j * 2 + axis]!;
      if (a >= 0) {
        next[k * 2] = now[i * 2]!;
        next[k * 2 + 1] = now[i * 2 + 1]!;
        k += 1;
      }
      if (a >= 0 === b >= 0) continue;
      const t = a / (a - b);
      next[k * 2] = now[i * 2]! + (now[j * 2]! - now[i * 2]!) * t;
      next[k * 2 + 1] =
        now[i * 2 + 1]! + (now[j * 2 + 1]! - now[i * 2 + 1]!) * t;
      k += 1;
    }
    [now, next] = [next, now];
    n = k;
  }
  let x = 0,
    z = 0;
  for (let i = 0; i < n; i += 1) {
    x += now[i * 2]! / n;
    z += now[i * 2 + 1]! / n;
  }
  out.px = box.x + x * c + z * s;
  out.pz = box.z - x * s + z * c;
}
