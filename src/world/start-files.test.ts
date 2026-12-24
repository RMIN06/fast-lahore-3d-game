import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BLOCK_BOX, LATER, partsAtStart, rankOf } from './start-files';

test('the rectangles of the blocks are those of their models', () => {
  for (const [part, box] of Object.entries(BLOCK_BOX)) {
    const file = readFileSync(`public/world/${part}.glb`);
    const { meshes, accessors } = JSON.parse(
      file.subarray(20, 20 + file.readUInt32LE(12)).toString(),
    ) as {
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      accessors: { min: number[]; max: number[] }[];
    };
    const all = meshes
      .flatMap((m) => m.primitives)
      .map((p) => accessors[p.attributes.POSITION]!);
    const real = [
      Math.min(...all.map((a) => a.min[0]!)),
      Math.min(...all.map((a) => a.min[2]!)),
      Math.max(...all.map((a) => a.max[0]!)),
      Math.max(...all.map((a) => a.max[2]!)),
    ];
    real.forEach((v, i) => expect(Math.abs(v - box[i]!)).toBeLessThan(1));
    expect(existsSync(`public/world/${part}-far.glb`)).toBe(true);
  }
});

test('the blocks around the start stand in full; those far off may follow', () => {
  const parts = partsAtStart([{ x: 3.8, z: 103.3 }]);
  expect([...parts]).toEqual(
    expect.arrayContaining(['courtyard', 'north', 'block-A', 'block-C']),
  );
  expect(parts.has('block-F')).toBe(false);
  expect(partsAtStart([{ x: 120, z: 180 }]).has('block-F')).toBe(true);
});

test('light things and the ground first, then the walls, the doors, the people, the fine detail', () => {
  const parts = partsAtStart([{ x: 3.8, z: 103.3 }]);
  const order = [
    'world/north.json',
    'world/tex/small/lawn-c.webp',
    'world/block-C.glb',
    'world/furniture.glb',
    'navmesh/campus.bin',
    'world/block-F.glb',
    'world/cat.glb',
    'world/people/teacher.glb',
    'world/tex/lawn-c.webp',
    'world/tex/lawn-n.webp',
  ];
  const ranks = order.map((file) => rankOf(file, parts));
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  expect(new Set(ranks).size).toBe(order.length);
  expect(ranks.filter((r) => r < LATER)).toHaveLength(4);
});

test('every colour picture has its small first version', () => {
  const small = readdirSync('public/world/tex/small').sort();
  const full = readdirSync('public/world/tex').filter((f) =>
    /-c\.webp$|^room-|^leaf-a/.test(f),
  );
  expect(small).toEqual(full.sort());
});
