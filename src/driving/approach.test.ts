import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../systems/player-controller';
import { RUN_FROM, WALK_FROM } from '../systems/character';
import {
  besideDoor,
  DoorWalk,
  facingDoor,
  into,
  outOf,
  Walk,
  wayFrom,
  wayRound,
} from './approach';
import type { Room } from './approach';
import { exitPlace, nearestOf } from './exit';
import { seatSpec, seatsOf } from './rider';
import type { VehicleSpec } from './specs';
import { SPECS } from './specs';

const v = { x: 12, z: -7, yaw: 0.8 };
const flat = () => 0.05;

/** Walks from `start` (in the frame of the vehicle) to `goal` and notes every step. */
function walk(
  start: readonly [number, number],
  goal: readonly [number, number],
  kind: keyof typeof SPECS = 'sedan',
  open?: (
    a: readonly [number, number],
    b: readonly [number, number],
  ) => boolean,
) {
  const spec = SPECS[kind];
  const [x, z] = outOf(v, start);
  const at: Vec3 = [x, 0.05, z];
  const w = new Walk(at, 2);
  const end = v.yaw + facingDoor(spec);
  w.go(wayRound(spec, v, [x, z], outOf(v, goal), open), end);
  const steps: { p: [number, number]; pace: number; y: number }[] = [];
  let [bx, , bz] = at;
  for (let i = 0; i < 1200; i += 1) {
    const done = w.step(1 / 60, flat);
    steps.push({
      p: into(v, at[0], at[2]),
      pace: Math.hypot(at[0] - bx, at[2] - bz) * 60,
      y: at[1],
    });
    [bx, , bz] = at;
    if (done) return { steps, yaw: w.yaw, end, at };
  }
  throw new Error('never at the door');
}

describe('the way to the door', () => {
  const starts: [number, number][] = [];
  for (const spec of [SPECS.sedan, SPECS.van])
    for (let a = 0; a < 24; a += 1) {
      const c = Math.cos((a * Math.PI) / 12),
        s = Math.sin((a * Math.PI) / 12);
      const k = Math.min(
        (spec.half[0] + 0.3) / Math.max(1e-6, Math.abs(c)),
        (spec.half[1] + 0.3) / Math.max(1e-6, Math.abs(s)),
      );
      starts.push([c * k, s * k]);
    }

  it('never goes through the car, from wherever one stands', () => {
    const { half } = SPECS.sedan;
    for (const start of starts)
      for (const side of [1, -1]) {
        const [dx, dz] = besideDoor(SPECS.sedan);
        if (Math.abs(start[0]) < half[0] && Math.abs(start[1]) < half[1])
          continue;
        const { steps, at } = walk(start, [dx, dz * side]);
        for (const { p } of steps)
          expect(
            Math.abs(p[0]) < half[0] - 0.01 && Math.abs(p[1]) < half[1] - 0.01,
            `${start.join()} at ${p.join()}`,
          ).toBe(false);
        const [x, z] = into(v, at[0], at[2]);
        expect(Math.hypot(x - dx, z - dz * side)).toBeLessThan(0.01);
      }
  });

  it('stays on the ground, moves like legs do, and looks at the door at the end', () => {
    const { steps, yaw, end } = walk([-2.8, -1.4], besideDoor(SPECS.sedan));
    for (const s of steps) {
      expect(s.y).toBeCloseTo(0.05, 5);
      expect(s.pace).toBeLessThan(3.6);
    }
    expect(Math.max(...steps.map((s) => s.pace))).toBeGreaterThan(RUN_FROM);
    expect(Math.sin(yaw - end)).toBeCloseTo(0, 1);
    // No jerk: the pace grows and falls over some pictures.
    expect(steps[0]!.pace).toBeLessThan(0.3);
  });

  it('walks a few steps instead of running', () => {
    const { steps } = walk([0.4, 2.4], besideDoor(SPECS.sedan));
    const most = Math.max(...steps.map((s) => s.pace));
    expect(most).toBeGreaterThan(WALK_FROM);
    expect(most).toBeLessThan(RUN_FROM);
  });

  it('takes the longer way when something stands in the short one', () => {
    // From the left a little to the front: round the nose is shorter.
    const start: [number, number] = [0.6, -1.5];
    const nose = ({ steps }: ReturnType<typeof walk>) =>
      Math.max(...steps.map((s) => s.p[0]));
    expect(nose(walk(start, besideDoor(SPECS.sedan)))).toBeGreaterThan(2);
    const shut = walk(
      start,
      besideDoor(SPECS.sedan),
      'sedan',
      (a, b) => Math.max(into(v, ...a)[0], into(v, ...b)[0]) < 2.5,
    );
    expect(nose(shut)).toBeLessThan(2);
  });
});

const nothing: Room = { free: () => true, open: () => true };
/** A long wall beside the vehicle at z = `at` in its frame, or two of them. */
const wall = (...at: number[]): Room => ({
  free: (x, _, z) => at.every((w) => Math.abs(into(v, x, z)[1] - w) > 0.3),
  open: (a, b) =>
    at.every(
      (w) => (into(v, a.x, a.z)[1] - w) * (into(v, b.x, b.z)[1] - w) > 0,
    ),
});
const within = ({ half, mid }: VehicleSpec, [x, z]: readonly number[]) =>
  Math.abs(x! - mid) < half[0] - 0.01 && Math.abs(z!) < half[1] - 0.01;
/** Everybody who gets in: the driver and those on the other seats. */
const everybody = Object.values(SPECS).flatMap((spec) => [
  { spec, own: spec, who: `${spec.kind}, driver` },
  ...Array.from({ length: seatsOf(spec) }, (_, i) => ({
    spec,
    own: seatSpec(spec, i + 1),
    who: `${spec.kind}, seat ${i + 1}`,
  })),
]);
const around = ({ half }: VehicleSpec, gap: number): [number, number][] =>
  Array.from({ length: 24 }, (_, a) => {
    const c = Math.cos((a * Math.PI) / 12),
      s = Math.sin((a * Math.PI) / 12);
    const k = Math.min(
      (half[0] + gap) / Math.max(1e-6, Math.abs(c)),
      (half[1] + gap) / Math.max(1e-6, Math.abs(s)),
    );
    return [c * k, s * k];
  });

/** To the door while the vehicle rolls `far` metres at `speed`. */
function board(
  own: VehicleSpec,
  start: readonly [number, number],
  room: Room,
  far = 0,
  speed = 0,
) {
  const car = { ...v };
  const [x, z] = outOf(car, start);
  const at: Vec3 = [x, 0.05, z];
  const way = new DoorWalk(new Walk(at, 0), own, car, room);
  const steps: [number, number][] = [];
  let rolled = 0;
  for (let i = 0; i < 1200; i += 1) {
    if (Math.abs(rolled) < far) {
      rolled += speed / 60;
      car.x = v.x + Math.cos(v.yaw) * rolled;
      car.z = v.z - Math.sin(v.yaw) * rolled;
    }
    const there = way.step(1 / 60, car, flat);
    steps.push(into(car, at[0], at[2]));
    if (there) return { steps, end: steps.at(-1)!, door: way.door };
  }
  throw new Error('never at the door');
}

describe('everybody to every seat', () => {
  it('never through the body, also when it stands, or rolls half a metre', () => {
    for (const { spec, own, who } of everybody)
      for (const start of around(spec, 0.05))
        for (const speed of [0, 0.4, -0.4, 2.4, -2.4]) {
          const { steps, end } = board(own, start, nothing, 0.5, speed);
          for (const p of steps)
            expect(
              within(spec, p),
              `${who} from ${start.join()} at ${p.join()}, ${speed} m/s`,
            ).toBe(false);
          const [x, z] = besideDoor(own);
          expect(Math.hypot(end[0] - x, end[1] - z)).toBeLessThan(0.21);
        }
  });

  it('gets in by the other door when a wall stands before the own one', () => {
    for (const { spec, own, who } of everybody) {
      const side = Math.sign(own.door[1]);
      // Before the door, and so near that nobody fits between.
      for (const w of [0.35, 0.55]) {
        const z = side * (spec.half[1] + w);
        const room = wall(z);
        for (const start of around(spec, 0.3)) {
          if (start[1] * side > spec.half[1]) continue;
          const { steps, end, door } = board(own, start, room);
          expect(Math.sign(door.door[1]), who).toBe(-side);
          expect(end[1] * side, who).toBeLessThan(0);
          for (const p of steps) {
            expect(within(spec, p), who).toBe(false);
            expect(p[1] * side, who).toBeLessThan(z * side);
          }
        }
      }
    }
  });

  it('comes out when the vehicle stood over the feet', () => {
    const { end } = board(SPECS.sedan, [0.4, 0.2], nothing);
    const [x, z] = besideDoor(SPECS.sedan);
    expect(Math.hypot(end[0] - x, end[1] - z)).toBeLessThan(0.02);
  });
});

describe('the way out', () => {
  /** Every place of the feet from the door to the end. */
  function leave(own: VehicleSpec, room: Room) {
    const spot = exitPlace(
      own,
      { ...v, y: 0.05 },
      { ...room, floor: () => 0.05 },
    );
    if (!spot) return undefined;
    const out = wayFrom(own, v, [spot.x, spot.y, spot.z], room);
    const at: Vec3 = [...out.at];
    const walk = new Walk(at, out.yaw);
    walk.go(out.way);
    const steps = [into(v, at[0], at[2])];
    for (let i = 0; i < 600 && !walk.step(1 / 60, flat); i += 1)
      steps.push(into(v, at[0], at[2]));
    expect(Math.hypot(at[0] - out.to[0], at[2] - out.to[2])).toBeLessThan(0.01);
    return { steps, end: into(v, at[0], at[2]) };
  }

  it('is never in the body and never on the far side of a wall', () => {
    for (const { spec, own, who } of everybody)
      for (const side of [1, -1])
        for (const w of [0.25, 0.45, 0.7, 0.95, 1.4]) {
          const z = side * (spec.half[1] + w);
          for (const room of [wall(z), wall(z, -z)]) {
            const out = leave(own, room);
            expect(out, `${who}, wall at ${z}`).toBeDefined();
            for (const p of out!.steps) {
              expect(within(spec, p), `${who} at ${p.join()}`).toBe(false);
              expect(p[1] * side, `${who}, wall at ${z}`).toBeLessThan(
                z * side,
              );
            }
            expect(room.free(...(outOf3(out!.end) as Vec3))).toBe(true);
          }
        }
  });
  const outOf3 = (p: readonly [number, number]) => {
    const [x, z] = outOf(v, p);
    return [x, 0.05, z];
  };

  it('ends beside the own door when there is room', () => {
    for (const { own } of everybody) {
      const { end } = leave(own, nothing)!;
      const [x, z] = besideDoor(own);
      expect(Math.hypot(end[0] - x, end[1] - z)).toBeLessThan(0.01);
    }
  });
});

it('takes the nearest motorbike of a row, not the first', () => {
  const row = [0, 0.75, 1.5].map((x) => ({ x, y: 0, z: 0 }));
  const of = (x: number, y = 0) =>
    nearestOf(row, (p) => p, { x, y, z: 0.1 }, 1.5);
  expect(of(1.45)).toBe(row[2]);
  expect(of(0.7)).toBe(row[1]);
  expect(of(4)).toBeUndefined();
  expect(of(0, -3)).toBeUndefined();
});
