import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three';
import { planOf } from '../sports/equipment';
import type { Stance } from '../sports/athlete';
import type { Stage } from '../sports/stage';
import type { Ground } from './play';

// The bench beside the ground for the batters who wait for their turn. It
// stands before the tent of the players (data/details/sports.json), outside
// the rope.

/** From one to the next, and how high they sit (m). */
const APART = 0.62,
  TOP = 0.43,
  DEEP = 0.36;
/** So far behind the rope (m). */
const BEHIND = 1.1;

/** Sitting with the hands on the knees; made for a seat of `TOP`. */
export const SITS: Stance = {
  width: 0.13,
  stagger: 0,
  hold: false,
  tracks: {
    hip: [[0, 0, -0.43, 0.06]],
    spine: [[0, 0.16, 0, 0]],
    footL: [[0, -0.13, 0, -0.38]],
    footR: [[0, 0.13, 0, -0.38]],
    step: [[0, 1, 1]],
    handL: [[0, -0.15, 0.6, -0.34]],
    handR: [[0, 0.15, 0.6, -0.34]],
    elbowL: [[0, -0.7, -0.4, 0.5]],
    elbowR: [[0, 0.7, -0.4, 0.5]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.3, 0.3]],
  },
};

export interface Seat {
  /** Along and across the pitch. */
  a: number;
  b: number;
}

/** Places for `n`, before the tent and behind the rope; they look at the pitch. */
export function seatsOf(ground: Ground, n: number): Seat[] {
  const across = planOf('cricket').tent?.at[1] ?? 0;
  const { edge } = ground;
  // Where the rope passes the tent, at the bowler's end.
  let a = 0;
  edge.forEach((p, i) => {
    const q = edge[(i + 1) % edge.length]!;
    if (p[1] > across === q[1] > across) return;
    const k = (across - p[1]) / (q[1] - p[1]);
    a = Math.min(a, p[0] + (q[0] - p[0]) * k);
  });
  return Array.from({ length: n }, (_, i) => ({
    a: a - BEHIND,
    b: across + (i - (n - 1) / 2) * APART,
  }));
}

/** The bench itself: a board on two feet, one mesh for each. */
export function bench(stage: Stage, seats: readonly Seat[]): Mesh[] {
  const { shop, court } = stage;
  const wood = shop.material(
    'bench',
    () => new MeshStandardMaterial({ color: 0x8a6440, roughness: 0.8 }),
  );
  const [first] = seats;
  if (!first) return [];
  const long = seats.length * APART + 0.3;
  const middle = (first.b + seats.at(-1)!.b) / 2;
  return [
    [long, 0.045, DEEP, 0, TOP - 0.03],
    [0.07, TOP - 0.05, DEEP - 0.06, long / 2 - 0.25, (TOP - 0.05) / 2],
    [0.07, TOP - 0.05, DEEP - 0.06, 0.25 - long / 2, (TOP - 0.05) / 2],
  ].map(([w, h, d, side, up]) => {
    const mesh = new Mesh(shop.own(new BoxGeometry(w, h, d)), wood);
    stage.p(first.a, middle + side!, up!, mesh.position);
    mesh.position.y = court.y + up!;
    mesh.rotation.y = stage.yaw;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}
