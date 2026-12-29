import { expect, test } from 'vitest';
import { places, runInto, throughTo } from './think';
import type { Body, Field } from './think';

const field: Field = { half: 20, side: 9, post: 1.7 };
const man = (a: number, b: number, more: Partial<Body> = {}): Body => ({
  a,
  b,
  va: 0,
  vb: 0,
  team: 0,
  keeper: false,
  you: false,
  ...more,
});
const out = { a: 0, b: 0, speed: 0 };

test('a pass into the run goes in front of him, round the rival, and stays in', () => {
  for (const dir of [1, -1] as const)
    for (const b of [-7.5, -3, 0, 3, 7.5]) {
      const men = [
        man(0, 0),
        man(4 * dir, b, { va: 3 * dir }),
        man(8.5 * dir, b, { team: 1 }),
      ];
      const { a, speed } = throughTo(
        field,
        men,
        1,
        0,
        0,
        dir,
        0.5,
        0.1,
        undefined,
        out,
      );
      expect(a * dir).toBeGreaterThan(4.5);
      expect(Math.abs(out.b)).toBeLessThan(field.side - 0.9);
      // Not to the one who waits there.
      expect(Math.hypot(a - 8.5 * dir, out.b - b)).toBeGreaterThan(1.2);
      expect(speed).toBeLessThan(12);
    }
});

test('the longer it is held the further it goes', () => {
  const men = [man(0, 0), man(3, 2)];
  const far = [0, 0.5, 1].map(
    (n) => throughTo(field, men, 1, 0, 0, 1, n, 0.1, undefined, out).a,
  );
  expect(far[1]).toBeGreaterThan(far[0]! + 1);
  expect(far[2]).toBeGreaterThan(far[1]! + 1);
});

test('nobody comes to stand beside the ball', () => {
  // All four of a side on one spot: they spread out, and one gives cover.
  const men = [0, 1, 2, 3].map((n) => man(-2 + n * 0.3, 1));
  men.push(man(5, 0, { team: 1 }), man(4, 4, { team: 1 }));
  const goals = new Float32Array(men.length * 2);
  places(field, men, 0, 0, true, -2, 1, 1, goals);
  for (let i = 1; i < 4; i += 1) {
    const a = goals[i * 2]!,
      b = goals[i * 2 + 1]!;
    expect(Math.hypot(a + 2, b - 1), `${i}`).toBeGreaterThan(3);
    for (let k = i + 1; k < 4; k += 1)
      expect(
        Math.hypot(a - goals[k * 2]!, b - goals[k * 2 + 1]!),
      ).toBeGreaterThan(3);
  }
  // And who runs into the open runs forward, away from the ball.
  runInto(field, men, 1, -2, 1, 1, goals);
  expect(goals[2]).toBeGreaterThan(0.5);
});
