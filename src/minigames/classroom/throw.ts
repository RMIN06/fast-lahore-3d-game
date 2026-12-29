import type { Box, Classroom, Seat } from './room';

// Flight of a crumpled sheet of paper through a classroom. Paper is light: air
// slows it, the fans and the draught from the door carry it. Pure maths in the
// room's frame, unit tested. Metres, seconds.

export const RADIUS = 0.036;
const G = 9.81;
/** Falls at this speed at most (m/s). */
export const TERMINAL_SPEED = 8.4;
const BOUNCE = 0.34,
  RUB = 0.62;
const STEP = 1 / 240;
export const SPEED = { least: 3.4, most: 16 };
/**
 * Looking straight at the bin throws a nice arc over the desks. A hard throw is
 * flatter, or it would end at the ceiling.
 */
export const loft = (power: number) => 0.64 - 0.34 * power;

export interface Bin {
  x: number;
  z: number;
  /** Inner radius and height of the rim. */
  r: number;
  h: number;
}
export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Turns on its way, for the picture. */
  spin: number;
}
/** Somebody in the way: an upright cylinder. */
export interface Person {
  x: number;
  z: number;
  r: number;
  h: number;
  id: string;
}
export interface Air {
  /** Draught, across and along the room (m/s). */
  x: number;
  z: number;
  fans: readonly { x: number; z: number; y: number }[];
}
export type Hit =
  | { what: 'bin' }
  | { what: 'rim'; speed: number }
  | { what: 'thing'; speed: number }
  | { what: 'person'; speed: number; id: string }
  | { what: 'rest' };

/** Wind of the fans at a place: down below the blades, outward at the floor. */
export function windAt(
  air: Air,
  x: number,
  y: number,
  z: number,
  out: { x: number; y: number; z: number },
) {
  out.x = air.x;
  out.y = 0;
  out.z = air.z;
  for (let i = 0; i < air.fans.length; i += 1) {
    const f = air.fans[i]!;
    const dx = x - f.x,
      dz = z - f.z,
      d = Math.hypot(dx, dz);
    if (d > 1.5 || y > f.y) continue;
    const k = (1 - d / 1.5) * 1.5;
    out.y -= k;
    // Below the blades the air also turns.
    out.x += (-dz / (d + 0.2)) * k * 0.35;
    out.z += (dx / (d + 0.2)) * k * 0.35;
  }
  return out;
}

const wind = { x: 0, y: 0, z: 0 };

/** One small step without anything in the way. */
export function fly(b: Ball, air: Air, dt: number) {
  windAt(air, b.x, b.y, b.z, wind);
  const rx = wind.x - b.vx,
    ry = wind.y - b.vy,
    rz = wind.z - b.vz;
  const drag = (G / (TERMINAL_SPEED * TERMINAL_SPEED)) * Math.hypot(rx, ry, rz);
  b.vx += rx * drag * dt;
  b.vy += (ry * drag - G) * dt;
  b.vz += rz * drag * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  b.spin += Math.hypot(b.vx, b.vz) * dt * 3;
}

/** The ball as it leaves the hand; `yaw` to the right, `pitch` up. */
export function toss(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  power: number,
): Ball {
  const v = SPEED.least + (SPEED.most - SPEED.least) * power;
  const up = Math.min(1.35, pitch + loft(power));
  return {
    x,
    y,
    z,
    vx: Math.sin(yaw) * Math.cos(up) * v,
    vy: Math.sin(up) * v,
    vz: -Math.cos(yaw) * Math.cos(up) * v,
    spin: 0,
  };
}

/** Sends the ball back along a normal; returns the speed of the hit. */
function reflect(b: Ball, nx: number, ny: number, nz: number): number {
  const v = b.vx * nx + b.vy * ny + b.vz * nz;
  if (v >= 0) return 0;
  const k = (1 + BOUNCE) * v;
  b.vx -= k * nx;
  b.vy -= k * ny;
  b.vz -= k * nz;
  // Paper grips: what goes along the surface is slowed, too.
  const w = b.vx * nx + b.vy * ny + b.vz * nz;
  b.vx = w * nx + (b.vx - w * nx) * RUB;
  b.vy = w * ny + (b.vy - w * ny) * RUB;
  b.vz = w * nz + (b.vz - w * nz) * RUB;
  return -v;
}

export class Flight {
  /** Bounces so far. */
  touches = 0;
  over = false;
  time = 0;
  private slow = 0;
  private rest = 0;
  /** As it left the hand. */
  readonly first: Readonly<Ball>;

  constructor(
    readonly ball: Ball,
    private readonly room: Classroom,
    private readonly boxes: readonly Box[],
    private readonly people: readonly Person[],
    private readonly bin: Bin,
    private readonly air: Air,
  ) {
    this.first = { ...ball };
  }

  /** Moves on; `hit` hears about everything that is touched. */
  update(dt: number, hit?: (h: Hit) => void) {
    // Whole steps only: the same way at every frame rate.
    this.rest += dt;
    for (; this.rest > STEP - 1e-6 && !this.over; this.rest -= STEP)
      this.small(STEP, hit);
  }

  private small(dt: number, hit?: (h: Hit) => void) {
    const { ball: b, room, bin } = this;
    const above = b.y;
    fly(b, this.air, dt);
    this.time += dt;
    let speed = 0;
    const r = RADIUS;
    // ---- walls, floor, ceiling
    if (b.y < r) {
      b.y = r;
      speed = Math.max(speed, reflect(b, 0, 1, 0));
    } else if (b.y > room.ceiling - r) {
      b.y = room.ceiling - r;
      speed = Math.max(speed, reflect(b, 0, -1, 0));
    }
    const half = room.width / 2 - r;
    if (b.x < -half) {
      b.x = -half;
      speed = Math.max(speed, reflect(b, 1, 0, 0));
    } else if (b.x > half) {
      b.x = half;
      speed = Math.max(speed, reflect(b, -1, 0, 0));
    }
    // The board is a little in front of the wall.
    if (b.z < 0.12 + r) {
      b.z = 0.12 + r;
      speed = Math.max(speed, reflect(b, 0, 0, 1));
    } else if (b.z > room.depth - r) {
      b.z = room.depth - r;
      speed = Math.max(speed, reflect(b, 0, 0, -1));
    }
    // ---- furniture
    for (let i = 0; i < this.boxes.length; i += 1) {
      const o = this.boxes[i]!;
      const ox = o.hx + r - Math.abs(b.x - o.x);
      if (ox <= 0) continue;
      const oz = o.hz + r - Math.abs(b.z - o.z);
      if (oz <= 0) continue;
      const up = o.y1 + r - b.y,
        down = b.y - (o.y0 - r);
      if (up <= 0 || down <= 0) continue;
      const least = Math.min(ox, oz, up, down);
      let v: number;
      if (least === up) {
        b.y += up;
        v = reflect(b, 0, 1, 0);
      } else if (least === down) {
        b.y -= down;
        v = reflect(b, 0, -1, 0);
      } else if (least === ox) {
        const s = b.x > o.x ? 1 : -1;
        b.x += s * ox;
        v = reflect(b, s, 0, 0);
      } else {
        const s = b.z > o.z ? 1 : -1;
        b.z += s * oz;
        v = reflect(b, 0, 0, s);
      }
      speed = Math.max(speed, v);
    }
    // ---- people
    for (let i = 0; i < this.people.length; i += 1) {
      const p = this.people[i]!;
      if (b.y > p.h + r) continue;
      const dx = b.x - p.x,
        dz = b.z - p.z,
        d = Math.hypot(dx, dz);
      if (d > p.r + r || d < 1e-5) continue;
      b.x = p.x + (dx / d) * (p.r + r);
      b.z = p.z + (dz / d) * (p.r + r);
      const v = reflect(b, dx / d, 0, dz / d);
      if (v > 0.3) {
        this.touches += 1;
        hit?.({ what: 'person', speed: v, id: p.id });
      }
    }
    // ---- the bin
    const dx = b.x - bin.x,
      dz = b.z - bin.z,
      d = Math.hypot(dx, dz);
    if (d < bin.r + r && b.y < bin.h + r) {
      const inside = d < bin.r - r * 0.35;
      if (inside && above >= bin.h - 0.02 && b.y < bin.h) {
        this.over = true;
        hit?.({ what: 'bin' });
        return;
      }
      if (above > bin.h && !inside) {
        // On the rim: off to the side it came from, or in.
        const n = d > bin.r ? 1 : -1;
        const nx = (n * dx) / (d || 1),
          nz = (n * dz) / (d || 1);
        const v = reflect(b, nx * 0.5, 0.866, nz * 0.5);
        if (v > 0.2) {
          this.touches += 1;
          hit?.({ what: 'rim', speed: v });
        }
      } else if (!inside) {
        b.x = bin.x + (dx / (d || 1)) * (bin.r + r);
        b.z = bin.z + (dz / (d || 1)) * (bin.r + r);
        speed = Math.max(speed, reflect(b, dx / (d || 1), 0, dz / (d || 1)));
      }
    }
    if (speed > 0.45) {
      this.touches += 1;
      hit?.({ what: 'thing', speed });
    }
    // ---- lies still
    if (Math.hypot(b.vx, b.vy, b.vz) < 0.3 && speed > 0) this.slow += dt * 12;
    if (this.slow > 0.35 || this.time > 6) {
      this.over = true;
      hit?.({ what: 'rest' });
    }
  }
}

/** Is there nothing between the eyes and a place at the front? */
export function clearLine(
  room: Classroom,
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
): boolean {
  const n = 60;
  for (let i = 1; i < n; i += 1) {
    const k = i / n;
    const x = from.x + (to.x - from.x) * k,
      y = from.y + (to.y - from.y) * k,
      z = from.z + (to.z - from.z) * k;
    for (const b of room.boxes)
      if (
        Math.abs(x - b.x) < b.hx &&
        Math.abs(z - b.z) < b.hz &&
        y > b.y0 &&
        y < b.y1
      )
        return false;
  }
  return true;
}

/** Height of the eyes when the player rises a little to throw. */
export const EYES = 1.44;

/** The bin stands at the front beside the teacher, clear of the screen. */
export function binPlace(room: Classroom): Bin {
  const x = room.board.x0 - 1.15;
  return { x, z: 0.62, r: 0.205, h: 0.42 };
}

/** From further away no paper ball arrives (m). */
const REACH = 7.4;

/** The seats of the game, each further from the bin than the one before. */
export function throwSeats(room: Classroom, bin: Bin, count = 5): Seat[] {
  const far = (s: Seat) => Math.hypot(s.x - bin.x, s.z - bin.z);
  const seen = room.seats.filter(
    (s) =>
      far(s) < REACH &&
      Math.abs(s.x) < 5 &&
      clearLine(
        room,
        { x: s.x, y: EYES, z: s.z },
        { x: bin.x, y: bin.h + 0.02, z: bin.z },
      ),
  );
  const list =
    seen.length >= count
      ? seen
      : [...room.seats].sort((a, b) => far(a) - far(b)).slice(0, count * 2);
  list.sort((a, b) => far(a) - far(b));
  const near = far(list[0]!),
    end = far(list[list.length - 1]!);
  const out: Seat[] = [];
  for (let i = 0; i < count; i += 1) {
    const want = near + ((end - near) * i) / (count - 1);
    const left = list.filter((s) => !out.includes(s));
    // Not always the same side of the room.
    const side = i % 2 ? 1 : -1;
    left.sort(
      (a, b) =>
        Math.abs(far(a) - want) -
        side * a.x * 0.12 -
        (Math.abs(far(b) - want) - side * b.x * 0.12),
    );
    out.push(left[0]!);
  }
  return out.sort((a, b) => far(a) - far(b));
}

type Spot3 = { x: number; y: number; z: number };

/** The point of the way from `a` to `b` nearest to `t`, into `out`; returns how far it is. */
export function passing(a: Spot3, b: Spot3, t: Spot3, out: Spot3): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z;
  const long = dx * dx + dy * dy + dz * dz;
  const k = long
    ? Math.min(
        1,
        Math.max(
          0,
          ((t.x - a.x) * dx + (t.y - a.y) * dy + (t.z - a.z) * dz) / long,
        ),
      )
    : 0;
  out.x = a.x + dx * k;
  out.y = a.y + dy * k;
  out.z = a.z + dz * k;
  return Math.hypot(out.x - t.x, out.y - t.y, out.z - t.z);
}

/** Closer than this to the edge of the target was nearly a hit (m). */
export const CLOSE = 0.14;

/**
 * What a missed ball tells the thrower: where it passed the target, seen from
 * the chair. The biggest of the three errors is the one to mend.
 */
export function missWord(
  from: { x: number; z: number },
  t: Spot3 & { r: number },
  p: Spot3,
): string {
  if (Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) < t.r + CLOSE)
    return 'So close!';
  const far = Math.hypot(t.x - from.x, t.z - from.z) || 1;
  const fx = (t.x - from.x) / far,
    fz = (t.z - from.z) / far;
  const along = (p.x - t.x) * fx + (p.z - t.z) * fz;
  const side = (p.z - t.z) * fx - (p.x - t.x) * fz;
  const up = p.y - t.y;
  if (Math.abs(side) >= Math.max(Math.abs(along), Math.abs(up)))
    return side > 0 ? 'Right of it' : 'Left of it';
  // Over the top, or past it: less power. Under it or before it: more.
  if (Math.abs(up) > Math.abs(along)) return up > 0 ? 'Too high' : 'Too short';
  return along > 0 ? 'Too far' : 'Too short';
}
