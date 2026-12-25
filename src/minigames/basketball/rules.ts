// Basketball (GAMEPLAY_SPEC §7): free throws (10 attempts) and a 60-second
// shootout. Pure logic: shot launch, through-the-hoop detection, scoring.

export type Vec3 = [number, number, number];

export const RIM_HEIGHT = 3.05;
export const RIM_RADIUS = 0.23;
export const BALL_RADIUS = 0.12;
export const FREE_THROWS = 10;
export const SHOOTOUT_SECONDS = 60;
/** Free-throw line from the point under the rim (m). */
export const FREE_THROW_DISTANCE = 4.2;

/** A shot leaves this far above where you look (rad): the arc of a set shot. */
export const SHOT_ARC = (33 * Math.PI) / 180;

/**
 * Launch velocity from a charge (0..1) and the look direction. Looking at the
 * ring, a free throw wants a bit under two thirds of the power; full charge
 * is 9.5 m/s.
 */
export function launchVelocity(
  charge: number,
  yaw: number,
  pitch: number,
): Vec3 {
  const speed = 4.2 + 5.3 * Math.max(0, Math.min(1, charge));
  const up = Math.min(1.35, pitch + SHOT_ARC);
  return [
    -Math.sin(yaw) * Math.cos(up) * speed,
    Math.sin(up) * speed,
    -Math.cos(yaw) * Math.cos(up) * speed,
  ];
}

/** The ball passed down through the hoop between two positions. */
export function throughHoop(
  prev: Vec3,
  cur: Vec3,
  rim: Vec3,
  radius = RIM_RADIUS,
): boolean {
  if (!(prev[1] >= rim[1] && cur[1] < rim[1])) return false;
  const t = (prev[1] - rim[1]) / (prev[1] - cur[1]);
  const x = prev[0] + (cur[0] - prev[0]) * t,
    z = prev[2] + (cur[2] - prev[2]) * t;
  // The whole ball fits through: centre within rim minus a little.
  return Math.hypot(x - rim[0], z - rim[2]) <= radius - BALL_RADIUS * 0.3;
}

/**
 * Five racks round the arc, just outside it: distance from the rim and angle
 * (rad) around it. You empty one, then run to the next.
 */
export const SHOOTOUT_SPOTS: readonly [number, number][] = [
  [6.75, -1.15],
  [6.75, -0.6],
  [6.75, 0],
  [6.75, 0.6],
  [6.75, 1.15],
];
/** Balls on one rack. */
export const RACK = 4;

/** Points for a made shot: three from beyond 6.75 m, otherwise two (free throw: one). */
export const pointsFor = (distance: number, freeThrow: boolean) =>
  freeThrow ? 1 : distance >= 6.75 ? 3 : 2;

export interface ShootingState {
  mode: 'freethrows' | 'shootout';
  attempts: number;
  made: number;
  points: number;
  /** Shootout seconds left. */
  clock: number;
  over: boolean;
  /** Free throws of this round. */
  shots: number;
}

export const newShooting = (
  mode: ShootingState['mode'],
  shots = FREE_THROWS,
): ShootingState => ({
  mode,
  attempts: 0,
  made: 0,
  points: 0,
  clock: SHOOTOUT_SECONDS,
  over: false,
  shots,
});

export function recordShot(s: ShootingState, made: boolean, distance: number) {
  // The last ball of the shootout may still be in the air when the time is up.
  if (s.over && s.mode === 'freethrows') return;
  s.attempts += 1;
  if (made) {
    s.made += 1;
    s.points += pointsFor(distance, s.mode === 'freethrows');
  }
  if (s.mode === 'freethrows' && s.attempts >= s.shots) s.over = true;
}

export function tickShooting(s: ShootingState, dt: number) {
  if (s.mode !== 'shootout' || s.over) return;
  s.clock = Math.max(0, s.clock - dt);
  if (s.clock === 0) s.over = true;
}
