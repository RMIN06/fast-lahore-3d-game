import { expect, test } from 'vitest';
import { prismSides } from './physics';

test('openings of two floors above each other leave wall below, between and above', () => {
  const at = (bottom: number) => ({
    edge: 0,
    center: [5, 0] as [number, number],
    width: 4,
    height: 3,
    bottom,
  });
  const { vertices, indices } = prismSides({
    kind: 'prism',
    id: 'house',
    polygon: [
      [0, 0],
      [10, 0],
      [10, 5],
      [0, 5],
    ],
    minY: 0,
    maxY: 15,
    openings: [at(8), at(4)],
  });
  const spans: [number, number][] = [];
  for (let i = 0; i < indices.length; i += 6) {
    const p = [0, 1, 2].map((k) => {
      const j = indices[i + k]! * 3;
      return [vertices[j]!, vertices[j + 1]!, vertices[j + 2]!] as const;
    });
    const xs = p.map((q) => q[0]);
    if (
      p.every((q) => q[2] === 0) &&
      Math.min(...xs) < 5 &&
      Math.max(...xs) > 5
    )
      spans.push([
        Math.min(...p.map((q) => q[1])),
        Math.max(...p.map((q) => q[1])),
      ]);
  }
  expect(spans.sort((a, b) => a[0] - b[0])).toEqual([
    [0, 4],
    [7, 8],
    [11, 15],
  ]);
});
