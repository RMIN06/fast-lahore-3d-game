import type RAPIER from '@dimforge/rapier3d-compat';
import type { Pieces, Plan } from './cut';
import { dice } from './solid';

// Lets the pieces fall, long before anybody presses the button: a few hundred
// bodies in a world of their own, in a worker. What comes out is a film, the
// place and turn of every piece thirty times a second. Playing it costs nothing,
// may run slowly or a second time, and is the same on every computer.

/** Seconds from the first blast: the four corners, then the big one. */
export const CORNERS = [0, 0.95, 1.9, 2.75] as const;
export const BIG = 4.5;
/** The last wall falls when everybody thinks it is over. */
export const LATE = 12.4;
export const LONG = 18;
export const FPS = 30;

export interface Hit {
  t: number;
  x: number;
  y: number;
  z: number;
  /** Momentum lost, tonnes · m/s about. */
  power: number;
}
export interface Film {
  frames: number;
  count: number;
  /** frames × count × 7: place in centimetres, then the turn in 1/32767. */
  track: Int16Array;
  /** When each piece begins to move (s); Infinity: never. */
  loose: Float32Array;
  /** The hardest hits, in their order. */
  hits: Hit[];
}

type Body = RAPIER.RigidBody;
const GROUPS_PIECE = 0x0002_0003;
const GROUPS_GROUND = 0x0001_ffff;

/** Yields after every step, so that it can also run in small slices. */
export function* fall(
  R: typeof RAPIER,
  pieces: Pieces,
  plan: Plan,
): Generator<number, Film> {
  const r = dice(4711);
  const { leaves, lumps } = pieces;
  const count = leaves.length,
    frames = Math.floor(LONG * FPS) + 1;
  const track = new Int16Array(frames * count * 7);
  const loose = new Float32Array(count).fill(Infinity);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const [x0, x1, z0, z1] = plan.room;
  const base = plan.levels[0]!,
    mx = (x0 + x1) / 2,
    mz = (z0 + z1) / 2;
  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
  const ground = (hx: number, y: number, hz: number, x: number, z: number) =>
    world.createCollider(
      R.ColliderDesc.cuboid(hx, 5, hz)
        .setTranslation(x, y - 5, z)
        .setFriction(0.95)
        .setRestitution(0.12)
        .setCollisionGroups(GROUPS_GROUND),
      fixed,
    );
  ground(200, 0, 200, mx, mz);
  ground((x1 - x0) / 2 + 0.5, base, (z1 - z0) / 2 + 0.5, mx, mz);

  interface Part {
    leaf: number;
    x: number;
    y: number;
    z: number;
  }
  interface Moving {
    lump: number;
    body: Body;
    parts: Part[];
    /** When it is let go. */
    at: number;
    free: boolean;
    whole: boolean;
    vx: number;
    vy: number;
    vz: number;
    mass: number;
    since: number;
  }
  const corners: [number, number][] = [
    [x1, z0],
    [x0, z0],
    [x0, z1],
    [x1, z1],
  ];
  const colliderOf = (leaf: number, dx: number, dy: number, dz: number) => {
    const { half, hull, kind } = leaves[leaf]!;
    let desc: RAPIER.ColliderDesc | null = null;
    if (hull) desc = R.ColliderDesc.convexHull(hull);
    desc ??= R.ColliderDesc.cuboid(
      Math.max(0.05, half[0] - 0.035),
      Math.max(0.05, half[1] - 0.035),
      Math.max(0.05, half[2] - 0.035),
    );
    return desc
      .setTranslation(dx, dy, dz)
      .setDensity(kind === 'skin' ? 1.1 : 2.2)
      .setFriction(0.8)
      .setRestitution(0.08)
      .setCollisionGroups(GROUPS_PIECE);
  };
  const moving: Moving[] = [];
  /** One corner stays for good: something to walk around in later. */
  const stubborn = (x: number, z: number, storey: number) => {
    const d = Math.hypot(x - x0, z - z1);
    return storey < 3 && d < 13 - storey * 4;
  };
  lumps.forEach((lump, number) => {
    const parts = lump.leaves.filter((l) => {
      const { half } = leaves[l]!;
      return half[0] + half[1] + half[2] > 0.05;
    });
    if (!parts.length) return;
    const c = [0, 1, 2].map(
      (a) =>
        parts.reduce((s, l) => s + leaves[l]!.center[a]!, 0) / parts.length,
    ) as [number, number, number];
    const body = world.createRigidBody(
      R.RigidBodyDesc.fixed().setTranslation(c[0], c[1], c[2]),
    );
    const own = parts.map((leaf): Part => {
      const p = leaves[leaf]!.center;
      return { leaf, x: p[0] - c[0], y: p[1] - c[1], z: p[2] - c[2] };
    });
    for (const p of own)
      world.createCollider(colliderOf(p.leaf, p.x, p.y, p.z), body);
    // The wave runs from the middle to both ends; every storey follows the one below.
    const dx = Math.abs(c[0] - mx),
      dz = Math.abs(c[2] - mz);
    const outer = lump.kind === 'skin';
    let at =
      BIG +
      dx / 42 +
      dz / 90 +
      lump.storey * 0.045 +
      (outer ? 0.16 : 0) +
      r() * 0.05;
    if (lump.storey === 0) at = BIG + dx / 60 + r() * 0.06;
    corners.forEach(([ax, az], k) => {
      const d = Math.hypot(c[0] - ax, c[2] - az);
      if (lump.storey === 0 && d < 8.5 && (outer || lump.kind === 'column'))
        at = Math.min(at, CORNERS[k]! + d * 0.008);
      if (lump.storey === 1 && outer && d < 6)
        at = Math.min(at, CORNERS[k]! + 0.22 + r() * 0.2);
    });
    if (at > BIG && stubborn(c[0], c[2], lump.storey)) at = Infinity;
    moving.push({
      lump: number,
      body,
      parts: own,
      at,
      free: false,
      whole: true,
      vx: 0,
      vy: 0,
      vz: 0,
      mass: 1,
      since: 0,
    });
  });
  const hits: Hit[] = [];
  const kick = (m: Moving) => {
    const { kind, storey } = lumps[m.lump]!;
    const p = m.body.translation();
    m.body.setBodyType(R.RigidBodyType.Dynamic, true);
    m.free = true;
    for (const q of m.parts) loose[q.leaf] = Math.min(loose[q.leaf]!, m.at);
    m.mass = m.body.mass();
    const early = m.at < BIG - 0.2;
    // Away from the charge: from the corner's inside, or from the middle line.
    const k = corners.reduce(
      (best, [ax, az], i) =>
        Math.hypot(p.x - ax, p.z - az) <
        Math.hypot(p.x - corners[best]![0], p.z - corners[best]![1])
          ? i
          : best,
      0,
    );
    let ox = 0,
      oz = 0;
    if (early) {
      ox = p.x - (corners[k]![0] + (mx > corners[k]![0] ? 4 : -4));
      oz = p.z - (corners[k]![1] + (mz > corners[k]![1] ? 4 : -4));
    } else {
      // Straight out of the nearest side.
      const side = [p.x - x0, x1 - p.x, p.z - z0, z1 - p.z];
      const n = side.indexOf(Math.min(...side));
      ox = n === 0 ? -1 : n === 1 ? 1 : (r() - 0.5) * 0.6;
      oz = n === 2 ? -1 : n === 3 ? 1 : (r() - 0.5) * 0.6;
    }
    const l = Math.hypot(ox, oz) || 1;
    ox /= l;
    oz /= l;
    let out = 0,
      up = 0,
      spin = 0.25;
    if (early) {
      out = storey ? 1.2 + r() * 1.6 : 5 + r() * 6;
      up = storey ? 0.5 : 2 + r() * 4;
      spin = storey ? 0.5 : 2.4;
    } else if (kind === 'skin') {
      if (storey === 0) {
        out = 4 + r() * 6;
        up = 1 + r() * 3;
        spin = 1.6;
      }
      // Pulled in by the floors that go down inside.
      else out = -1.1 - 0.35 * storey * r();
    } else if (storey === 0) {
      out = r() * 3;
      up = r() * 1.5;
      spin = 1.6;
    }
    m.body.setLinvel(
      {
        x: ox * out + (r() - 0.5) * 0.3,
        y: up,
        z: oz * out + (r() - 0.5) * 0.3,
      },
      true,
    );
    // Walls lean the way they go.
    m.body.setAngvel(
      {
        x: oz * out * 0.12 + (r() - 0.5) * spin,
        y: (r() - 0.5) * spin * 0.6,
        z: -ox * out * 0.12 + (r() - 0.5) * spin,
      },
      true,
    );
    m.body.setLinearDamping(0.08);
    m.body.setAngularDamping(0.25);
    if (early && storey === 0) split(m, 1.5);
  };
  /** One lump becomes its shards, each going on as it was. */
  const split = (m: Moving, burst: number) => {
    m.whole = false;
    if (m.parts.length < 2) return;
    const p = m.body.translation(),
      q = m.body.rotation(),
      v = m.body.linvel(),
      w = m.body.angvel();
    world.removeRigidBody(m.body);
    const parts = m.parts;
    parts.forEach((part, i) => {
      // q · offset
      const { x, y, z } = part;
      const tx = 2 * (q.y * z - q.z * y),
        ty = 2 * (q.z * x - q.x * z),
        tz = 2 * (q.x * y - q.y * x);
      const ox = x + q.w * tx + q.y * tz - q.z * ty,
        oy = y + q.w * ty + q.z * tx - q.x * tz,
        oz = z + q.w * tz + q.x * ty - q.y * tx;
      const body = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(p.x + ox, p.y + oy, p.z + oz)
          .setRotation(q)
          .setLinvel(
            v.x + w.y * oz - w.z * oy + (r() - 0.5) * burst,
            v.y + w.z * ox - w.x * oz + r() * burst * 0.5,
            v.z + w.x * oy - w.y * ox + (r() - 0.5) * burst,
          )
          .setAngvel({
            x: w.x + (r() - 0.5) * burst,
            y: w.y + (r() - 0.5) * burst,
            z: w.z + (r() - 0.5) * burst,
          })
          .setLinearDamping(0.1)
          .setAngularDamping(0.3),
      );
      world.createCollider(colliderOf(part.leaf, 0, 0, 0), body);
      const one: Moving = {
        ...m,
        body,
        parts: [{ leaf: part.leaf, x: 0, y: 0, z: 0 }],
        vx: v.x,
        vy: v.y,
        vz: v.z,
        mass: body.mass(),
        since: 0,
      };
      if (i === 0) Object.assign(m, one);
      else moving.push(one);
    });
  };
  const write = (f: number) => {
    for (const m of moving) {
      const p = m.body.translation(),
        q = m.body.rotation();
      for (const { leaf, x, y, z } of m.parts) {
        const tx = 2 * (q.y * z - q.z * y),
          ty = 2 * (q.z * x - q.x * z),
          tz = 2 * (q.x * y - q.y * x);
        const i = (f * count + leaf) * 7;
        track[i] = Math.round(100 * (p.x + x + q.w * tx + q.y * tz - q.z * ty));
        track[i + 1] = Math.round(
          100 * (p.y + y + q.w * ty + q.z * tx - q.x * tz),
        );
        track[i + 2] = Math.round(
          100 * (p.z + z + q.w * tz + q.x * ty - q.y * tx),
        );
        track[i + 3] = Math.round(32767 * q.x);
        track[i + 4] = Math.round(32767 * q.y);
        track[i + 5] = Math.round(32767 * q.z);
        track[i + 6] = Math.round(32767 * q.w);
      }
    }
  };
  // Pieces without a body stay where they are.
  for (let f = 0; f < frames; f += 1)
    for (let l = 0; l < count; l += 1) {
      const i = (f * count + l) * 7,
        c = leaves[l]!.center;
      track[i] = Math.round(c[0] * 100);
      track[i + 1] = Math.round(c[1] * 100);
      track[i + 2] = Math.round(c[2] * 100);
      track[i + 6] = 32767;
    }
  const steps = (frames - 1) * 2;
  let toppled = false;
  for (let n = 0; n <= steps; n += 1) {
    const t = n / 60;
    if (n % 2 === 0) write(n / 2);
    for (const m of moving) if (!m.free && m.at <= t) kick(m);
    if (t >= LATE && !toppled) {
      toppled = true;
      // Whatever still stands high at the front comes down to the people.
      for (const m of moving) {
        const p = m.body.translation();
        if (!m.free || p.y < 5 || p.z > z0 + 9) continue;
        const v = 0.35 * p.y;
        m.body.setLinvel({ x: 0, y: 0, z: -v }, true);
        m.body.setAngvel({ x: -0.35, y: 0, z: 0 }, true);
      }
    }
    world.step();
    const now = moving.length;
    for (let i = 0; i < now; i += 1) {
      const m = moving[i]!;
      if (!m.free) continue;
      const v = m.body.linvel();
      // Nothing is shot into the sky, however hard it was squeezed.
      const flat = Math.hypot(v.x, v.z);
      if (v.y > 3.2 || flat > 11) {
        const k = flat > 11 ? 11 / flat : 1;
        v.x *= k;
        v.z *= k;
        v.y = Math.min(v.y, 3.2);
        m.body.setLinvel(v, true);
      }
      const jolt = Math.hypot(v.x - m.vx, v.y - m.vy + 9.81 / 60, v.z - m.vz);
      m.since += 1;
      if (m.since > 3) {
        if (jolt > 2.5 && m.mass > 0.6) {
          const p = m.body.translation();
          hits.push({ t, x: p.x, y: p.y, z: p.z, power: jolt * m.mass });
        }
        if (m.whole && jolt > 1.8) {
          split(m, Math.min(2.4, jolt * 0.35));
          continue;
        }
      }
      m.vx = v.x;
      m.vy = v.y;
      m.vz = v.z;
    }
    yield n / steps;
  }
  world.free();
  hits.sort((a, b) => b.power - a.power);
  return {
    frames,
    count,
    track,
    loose,
    hits: hits.slice(0, 160).sort((a, b) => a.t - b.t),
  };
}
