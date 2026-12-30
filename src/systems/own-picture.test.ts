import { expect, test } from 'vitest';
import { SAVE_KEY } from './save';
import {
  cutFor,
  isPicture,
  keepPicture,
  PICTURE,
  PICTURE_KEY,
  pictureProblem,
  readPicture,
  removePicture,
} from './own-picture';

const store = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};
const SMALL = 'data:image/jpeg;base64,AAAA';

test('only pictures are taken, and no huge ones', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp'])
    expect(pictureProblem({ type, size: 5e6 })).toBeUndefined();
  for (const type of ['image/svg+xml', 'image/gif', 'text/html', ''])
    expect(pictureProblem({ type, size: 10 })).toMatch(/JPG/);
  expect(pictureProblem({ type: 'image/png', size: 9e7 })).toMatch(/large/);
});

test('the cut fills the frame and stays inside the picture', () => {
  for (const [w, h] of [
    [4000, 3000],
    [3000, 4000],
    [100, 2000],
    [206, 256],
  ] as const) {
    const cut = cutFor(w, h);
    expect(cut.w / cut.h).toBeCloseTo(PICTURE.width / PICTURE.height, 5);
    expect(cut.x).toBeGreaterThanOrEqual(0);
    expect(cut.y).toBeGreaterThanOrEqual(0);
    expect(cut.x + cut.w).toBeLessThanOrEqual(w + 1e-6);
    expect(cut.y + cut.h).toBeLessThanOrEqual(h + 1e-6);
  }
});

test('it has a place of its own in the browser, apart from the save', () => {
  const s = store();
  expect(PICTURE_KEY).not.toBe(SAVE_KEY);
  expect(keepPicture(s, SMALL)).toBe(true);
  expect([...s.map.keys()]).toEqual([PICTURE_KEY]);
  expect(readPicture(s)).toBe(SMALL);
  removePicture(s);
  expect(readPicture(s)).toBeUndefined();
  expect(s.map.size).toBe(0);
});

test('anything else in that place is not shown', () => {
  for (const bad of [
    'https://example.com/a.jpg',
    'data:image/svg+xml;base64,AAAA',
    `${SMALL}" onerror="x`,
    `data:image/jpeg;base64,${'A'.repeat(700_000)}`,
  ]) {
    expect(isPicture(bad)).toBe(false);
    const s = store();
    s.setItem(PICTURE_KEY, bad);
    expect(readPicture(s)).toBeUndefined();
    expect(keepPicture(s, bad)).toBe(false);
  }
});
