import type { Classroom, Seat, Spot } from './room';
import { EYES, clearLine } from './throw';
import type { Bin } from './throw';

// What wants to be hit in "Paper throw". Every room has its own places for
// them; what a room does not have (a lab without fans) is simply not asked.

export type TargetId = 'bin' | 'sleeper' | 'bottle' | 'fan' | 'hand';
export interface Target {
  id: TargetId;
  /** For the line that says what to do. */
  goal: string;
  /** Middle and size of what has to be touched (m). */
  x: number;
  y: number;
  z: number;
  r: number;
  hit: boolean;
}
type Place = { x: number; y: number; z: number };

/** Did the ball touch it on its way between two places? */
export function touches(t: Target, a: Place, b: Place, ball: number): boolean {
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
  // The fan is a flat disc, everything else a ball.
  const flat = t.id === 'fan' ? 3.2 : 1;
  return (
    Math.hypot(
      a.x + dx * k - t.x,
      (a.y + dy * k - t.y) * flat,
      a.z + dz * k - t.z,
    ) <
    t.r + ball
  );
}

/** Height of the top of what stands at a place. */
const topAt = (room: Classroom, s: Spot | Seat) =>
  room.boxes.reduce(
    (y, b) =>
      Math.abs(b.x - s.x) < b.hx && Math.abs(b.z - s.z) < b.hz
        ? Math.max(y, b.y1)
        : y,
    0,
  );

/** Somebody for a part: in front of the player, seen, and at a good distance. */
function pick(
  room: Classroom,
  from: Seat,
  side: number,
  want: number,
  height: number,
  not: readonly Seat[],
): Seat | undefined {
  const eye = { x: from.x, y: EYES, z: from.z };
  let best: Seat | undefined,
    least = Infinity;
  for (const s of room.seats) {
    const dx = s.x - from.x,
      dz = from.z - s.z,
      d = Math.hypot(dx, dz);
    if (dz < 0.9 || d < 1.7 || d > 6.5 || not.includes(s)) continue;
    if (Math.abs(Math.atan2(dx, dz)) > 0.95) continue;
    if (!clearLine(room, eye, { x: s.x, y: height, z: s.z })) continue;
    const cost =
      Math.abs(d - want) + (dx * side > 0 ? 0 : 1.2) + Math.abs(dx) * 0.05;
    if (cost < least) {
      least = cost;
      best = s;
    }
  }
  return best;
}

export interface Set {
  targets: Target[];
  sleeper: Seat | undefined;
  hand: Seat | undefined;
  /** Where the bottle stands. */
  bottle: Place | undefined;
}

export function setTargets(room: Classroom, from: Seat, bin: Bin): Set {
  const targets: Target[] = [
    {
      id: 'bin',
      goal: 'Throw the paper into the bin',
      x: bin.x,
      y: bin.h,
      z: bin.z,
      r: bin.r,
      hit: false,
    },
  ];
  const sleeper = pick(room, from, -1, 2.6, 1, []);
  if (sleeper)
    targets.push({
      id: 'sleeper',
      goal: 'Wake the boy who sleeps',
      x: sleeper.x,
      y: 1,
      z: sleeper.z - 0.2,
      r: 0.27,
      hit: false,
    });
  // The teacher's own bottle, on the desk or the lectern.
  let bottle: Place | undefined;
  for (const s of [room.desk, room.lectern]) {
    if (!s || bottle) continue;
    const y = topAt(room, s);
    const at = { x: s.x, y, z: s.z };
    if (
      y > 0.6 &&
      y < 1.35 &&
      Math.hypot(s.x - from.x, s.z - from.z) < 6.2 &&
      clearLine(room, { x: from.x, y: EYES, z: from.z }, { ...at, y: y + 0.16 })
    )
      bottle = at;
  }
  if (bottle)
    targets.push({
      id: 'bottle',
      goal: 'Knock over the bottle on the front desk',
      x: bottle.x,
      y: bottle.y + 0.13,
      z: bottle.z,
      r: 0.12,
      hit: false,
    });
  const ahead = room.fans
    .map((f) => ({ ...f, d: Math.hypot(f.x - from.x, f.z - from.z) }))
    .filter((f) => from.z - f.z > 0.7 && Math.abs(f.x - from.x) < 4)
    .sort((a, b) => Math.abs(a.d - 2.8) - Math.abs(b.d - 2.8))[0];
  if (ahead)
    targets.push({
      id: 'fan',
      goal: 'Hit the fan',
      x: ahead.x,
      y: ahead.y,
      z: ahead.z,
      r: 0.62,
      hit: false,
    });
  const hand = pick(room, from, 1, 3.8, 1.2, sleeper ? [sleeper] : []);
  if (hand)
    targets.push({
      id: 'hand',
      goal: 'Throw it to Tipu, who holds up a hand',
      x: hand.x + 0.26,
      y: 1.62,
      z: hand.z - 0.1,
      r: 0.17,
      hit: false,
    });
  return { targets, sleeper, hand, bottle };
}

/** What the ball does after it has hit something that is not a wall. */
export function bounce(
  id: TargetId,
  v: { vx: number; vy: number; vz: number },
  random: () => number,
) {
  if (id === 'fan') {
    // Round and away, back over the class.
    const a = (random() - 0.5) * 2.2;
    v.vx = Math.sin(a) * 6.5;
    v.vz = Math.cos(a) * 4.2 * (random() < 0.7 ? 1 : -1);
    v.vy = -1.2;
  } else {
    v.vx *= -0.2;
    v.vz *= -0.2;
    v.vy = 0.8;
  }
}
