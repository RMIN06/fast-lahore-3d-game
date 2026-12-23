import { statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { SURFACES } from './audio-library';
import sheet from './footstep-sheet.json';
import { cutTakes } from './footstep-takes';

test('every surface has several recorded takes in one small file', () => {
  const takes = new Map(sheet.takes as [string, number][]);
  expect([...takes.keys()].sort()).toEqual([...SURFACES].sort());
  for (const [surface, count] of takes)
    expect(count, surface).toBeGreaterThanOrEqual(4);
  const file = new URL(`../../public/${sheet.file}`, import.meta.url);
  expect(statSync(file).size).toBeLessThan(300_000);
});

test('takes are found by their start, wherever the decoder puts them', () => {
  const rate = 1000,
    cell = 0.5;
  const layout = { cell, takes: [['grass', 2] as const, ['tile', 1] as const] };
  for (const late of [0, 30, 60]) {
    const data = new Float32Array(1500 + late);
    for (let k = 0; k < 3; k += 1)
      for (let i = 0; i < 200; i += 1)
        data[k * 500 + 60 + late + i] = (k + 1) * 0.1 * (i % 2 ? 1 : -1);
    const cut = cutTakes(data, rate, layout);
    expect([...cut.keys()]).toEqual(['grass', 'tile']);
    const all = [...cut.values()].flat();
    expect(all).toHaveLength(3);
    all.forEach((take, k) => {
      expect(take.length).toBe(202); // two samples of lead
      expect(Math.max(...take)).toBeCloseTo((k + 1) * 0.1);
      expect(Math.abs(take[0]!)).toBeLessThan(0.01);
      expect(Math.abs(take.at(-1)!)).toBeLessThan(0.01);
    });
  }
});
