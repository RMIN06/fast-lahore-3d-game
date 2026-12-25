import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { readManifests } from '../../scripts/read-manifests';
import type { Manifest } from '../realism/manifest';
import { prismSides } from '../systems/physics';
import { loadedCampus } from './campus';
import { groundHeightAt, outdoorColliders, outdoorData } from './outdoor';

const root = new URL('../../', import.meta.url);

const part: Manifest = {
  part: 'x',
  lawns: [
    [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
      [0, 0.001],
    ],
  ],
  plants: [
    { kind: 'shade', x: 1, z: 1, s: 2 },
    { kind: 'rose', x: 2, z: 2 },
    { kind: 'shade', x: 90, z: 90 },
  ],
  pools: [],
  lamps: [],
  solids: [{ x: 1, z: 2, w: 3, d: 4, h: 5, r: 0.5 }],
  walk: [
    {
      polygon: [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      y: 0.45,
    },
  ],
};
const boundary: [number, number][] = [
  [-9, -9],
  [9, -9],
  [9, 9],
  [-9, 9],
];

test('lawns, steps, solids and tree trunks become colliders', () => {
  const data = outdoorData([part], boundary);
  expect(data.walk.map((w) => w.y)).toEqual([0.17, 0.45]);
  expect(data.walk[0]!.polygon).toHaveLength(4); // the repeated corner is gone
  expect(data.trunks).toEqual([[1, 1, 0.56]]); // no roses, nothing off campus
  expect(groundHeightAt(data, 0.5, 0.5)).toBe(0.45);
  expect(groundHeightAt(data, 3, 3)).toBe(0.17);
  expect(groundHeightAt(data, 8, 8)).toBe(0);
  const colliders = outdoorColliders(data);
  expect(colliders).toHaveLength(4);
  expect(colliders.find((c) => c.id === 'solid:0')).toMatchObject({
    center: [1, 2.5, 2],
    halfExtents: [1.5, 2.5, 2],
    rotationY: 0.5,
  });
});

test('lower ground takes its lawns, steps and trees along', () => {
  const data = outdoorData(
    [
      {
        ...part,
        low: [
          {
            polygon: [
              [-1, -1],
              [5, -1],
              [5, 5],
              [-1, 5],
            ],
            y: -0.45,
          },
        ],
      },
    ],
    boundary,
  );
  expect(data.walk.map((w) => w.y)).toEqual([-0.28, 0.45]); // lawns follow, steps give their own height
  expect(groundHeightAt(data, 3, 3)).toBe(-0.28);
  expect(groundHeightAt(data, 4.5, 4.5)).toBe(-0.45);
  expect(groundHeightAt(data, 8, 8)).toBe(0);
  const colliders = outdoorColliders(data);
  expect(colliders.find((c) => c.id === 'low:0')).toMatchObject({
    maxY: -0.45,
    top: true,
  });
  expect(colliders.find((c) => c.id === 'bank:0')).toMatchObject({
    minY: -0.45,
    maxY: 0,
  });
  expect(colliders.find((c) => c.id === 'walk:0')).toMatchObject({
    minY: -0.45,
  });
  const trunk = colliders.find((c) => c.id === 'trunk:0');
  expect(trunk?.kind === 'box' && trunk.center[1]).toBeCloseTo(0.75);
});

test('walkable tops face up whichever way the outline runs', () => {
  for (const c of outdoorColliders(outdoorData([part], boundary))) {
    if (c.kind !== 'prism') continue;
    const { vertices: v, indices } = prismSides(c);
    const [a, b, d] = [...indices.slice(-3)].map((i) => i * 3);
    const up =
      (v[b! + 2]! - v[a! + 2]!) * (v[d!]! - v[a!]!) -
      (v[b!]! - v[a!]!) * (v[d! + 2]! - v[a! + 2]!);
    expect(up).toBeGreaterThan(0);
    expect(v[a! + 1]).toBeCloseTo(c.maxY);
  }
});

test('outdoor.json matches the parts (run npm run build:outdoor after art changes)', async () => {
  const fresh = outdoorData(
    await readManifests(new URL('public/world/', root)),
    loadedCampus.campus.boundary.polygon!,
  );
  const saved: unknown = JSON.parse(
    await readFile(new URL('data/details/outdoor.json', root), 'utf8'),
  );
  expect(saved).toEqual(JSON.parse(JSON.stringify(fresh)));
});
