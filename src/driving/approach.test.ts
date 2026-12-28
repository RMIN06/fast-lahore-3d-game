import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../systems/player-controller';
import { RUN_FROM, WALK_FROM } from '../systems/character';
import {
  besideDoor,
  facingDoor,
  into,
  outOf,
  Walk,
  wayRound,
} from './approach';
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
