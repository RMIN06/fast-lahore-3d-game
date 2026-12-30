import { describe, expect, test } from 'vitest';
import faces from '../realism/face-points.json';
import type { Pixels } from './look-from-picture';
import { FACE_POINTS } from './own-face';
import {
  depthsOf,
  HAIR_GRID,
  HAIR_SHEET,
  hairOf,
  poseOf,
  shaped,
  shapeOf,
} from './own-head';
import type { Mask, Skull } from './own-head';

const head = (faces.people as Record<string, { points: number[] }>)[
  'student_m1'
]!.points;

/** An egg in the place of a head: 8.5 cm to the sides, 13 up and down, 10.5 deep. */
const egg = (): Skull => {
  const at: number[] = [],
    index: number[] = [];
  const [cols, rows] = [48, 32];
  for (let r = 0; r <= rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      const a = (c / cols) * Math.PI * 2,
        b = (r / rows) * Math.PI;
      at.push(
        0.085 * Math.sin(b) * Math.sin(a),
        0.13 * Math.cos(b),
        0.105 * Math.sin(b) * Math.cos(a) - 0.02,
      );
      if (r === rows) continue;
      const [p, q] = [r * cols + c, r * cols + ((c + 1) % cols)];
      index.push(p, p + cols, q, q, p + cols, q + cols);
    }
  return { at: Float32Array.from(at), index: Uint32Array.from(index) };
};
const skull = egg();
const deep = depthsOf(head, skull);
const SIZE = { width: 300, height: 380 };
/** The head as a camera sees it; `wide` makes the face broader than the one of the body. */
const see = (wide = 1) => {
  const points: number[] = [],
    depth: number[] = [];
  for (let i = 0; i < FACE_POINTS; i += 1) {
    points.push(
      0.5 + head[i * 2]! * wide * 3,
      0.55 - (head[i * 2 + 1]! * 3 * SIZE.width) / SIZE.height,
    );
    depth.push(deep[i]! * 3);
  }
  return { points, depth };
};

test('the turn between two heads is found again', () => {
  const [c, s] = [Math.cos(0.3), Math.sin(0.3)];
  const a = Array.from(
    { length: 12 },
    (_, i) =>
      [Math.sin(i * 2.1), Math.cos(i * 1.3), Math.sin(i * 0.7 + 1)] as [
        number,
        number,
        number,
      ],
  );
  const b = a.map(
    ([x, y, z]) =>
      [2 * (c * x + s * z) + 1, 2 * y - 3, 2 * (c * z - s * x)] as [
        number,
        number,
        number,
      ],
  );
  const pose = poseOf(b, a);
  expect(pose.size).toBeCloseTo(0.5, 3);
  for (const row of pose.turn) expect(Math.hypot(...row)).toBeCloseTo(1, 4);
});

describe('the shape of the head', () => {
  const most = (wide: number) => {
    const { grid } = shapeOf(see(wide), SIZE, head, deep);
    let far = 0;
    for (let i = 0; i < grid.length; i += 4)
      far = Math.max(far, Math.hypot(grid[i]!, grid[i + 1]!, grid[i + 2]!));
    return far;
  };
  test('stays as it is when the picture has the same one', () => {
    expect(most(1)).toBeLessThan(0.0015);
  });
  test('follows the picture, but never further than 2 cm', () => {
    expect(most(1.15)).toBeGreaterThan(0.003);
    expect(most(3)).toBeLessThanOrEqual(0.0201);
  });
  test('leaves the back of the head alone', () => {
    const after = shaped(skull.at, shapeOf(see(1.15), SIZE, head, deep));
    for (let i = 0; i < after.length; i += 3)
      if (skull.at[i + 2]! < -0.06)
        for (const k of [0, 1, 2])
          expect(after[i + k]).toBeCloseTo(skull.at[i + k]!, 5);
  });
});

describe('the hair', () => {
  const { pose } = shapeOf(see(), SIZE, head, deep);
  const picture: Pixels = {
    ...SIZE,
    data: new Uint8ClampedArray(SIZE.width * SIZE.height * 4).map((_, i) =>
      i % 4 === 3 ? 255 : 30,
    ),
  };
  /** Hair from `low` over the eyes up to `high` (m). */
  const mask = (low: number, high: number): Mask => {
    const m = {
      width: 124,
      height: 154,
      data: new Uint8Array(124 * 154),
    };
    for (let y = 0; y < m.height; y += 1)
      for (let x = 0; x < m.width; x += 1) {
        const up =
          ((0.55 - (y + 0.5) / m.height) * SIZE.height) / SIZE.width / 3;
        const aside = Math.abs((x + 0.5) / m.width - 0.5) / 3;
        if (up > low && up < high && aside < 0.1) m.data[y * m.width + x] = 255;
      }
    return m;
  };
  const top = (high: number) => {
    const hair = hairOf(picture, mask(0.07, high), pose, skull)!;
    let y = 0;
    for (let i = 1; i < hair.position.length; i += 3)
      y = Math.max(y, hair.position[i]!);
    return y;
  };
  test('is as high as in the picture', () => {
    expect(top(0.17)).toBeGreaterThan(top(0.14) + 0.01);
  });
  test('has all its points, and none is lost', () => {
    const hair = hairOf(picture, mask(0.07, 0.16), pose, skull)!;
    const n = (HAIR_GRID.round + 1) * (HAIR_GRID.down + 1) * 2;
    expect(hair.position).toHaveLength(n * 3);
    expect(hair.uv).toHaveLength(n * 2);
    expect(hair.sheet).toHaveLength(HAIR_SHEET.width * HAIR_SHEET.height * 4);
    expect(hair.position.every(Number.isFinite)).toBe(true);
    expect(Math.max(...hair.index)).toBeLessThan(n);
  });
  test('nobody who has none gets any', () => {
    const none = { width: 124, height: 154, data: new Uint8Array(124 * 154) };
    expect(hairOf(picture, none, pose, skull)).toBeUndefined();
  });
});
