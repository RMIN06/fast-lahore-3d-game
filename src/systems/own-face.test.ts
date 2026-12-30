import { describe, expect, test } from 'vitest';
import faces from '../realism/face-points.json';
import { PEOPLE } from '../realism/people';
import type { Pixels } from './look-from-picture';
import {
  bearded,
  closed,
  FACE_POINTS,
  goodPoints,
  keepFit,
  layFace,
  OVAL,
  ovalOf,
  readFit,
  SHEET,
} from './own-face';
import { STUDENTS } from './students';

const people = faces.people as Record<
  string,
  { eyes: number; points: number[] }
>;
const students = [
  ...new Set([
    ...Object.values(STUDENTS.male),
    ...Object.values(STUDENTS.female),
  ]),
];
const head = people['student_m1']!.points;
/** A picture in which the head of the figure itself is seen, a little smaller and to one side. */
const seen = head.map((v, i) => (i % 2 ? 0.5 - v * 1.8 : 0.45 + v * 2));
const [W, H] = [200, 220];
const at = (i: number) => [seen[i * 2]! * W, seen[i * 2 + 1]! * H] as const;
const paint = (colour: (x: number, y: number) => readonly number[]): Pixels => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1)
    for (let x = 0; x < W; x += 1)
      data.set([...colour(x, y), 255], (y * W + x) * 4);
  return { width: W, height: H, data };
};
const SKIN = [200, 150, 120] as const;
const SIZE = 128;
const lay = (p: Pixels, tone = '#c89678') =>
  layFace(p, seen, head, faces.triangles, tone, SIZE);
const pixel = (sheet: Uint8Array, x: number, y: number) => {
  const col = Math.round(((x / SHEET.side + 1) / 2) * SIZE - 0.5),
    row = Math.round(((y + SHEET.down) / (SHEET.up + SHEET.down)) * SIZE - 0.5);
  return [...sheet.slice((row * SIZE + col) * 4, (row * SIZE + col) * 4 + 4)];
};
const onHead = (i: number) => [head[i * 2]!, head[i * 2 + 1]!] as const;

test('every student has all points, eyes level and in the right order', () => {
  for (const id of students) {
    const { eyes, points } = people[id]!;
    expect(points).toHaveLength(FACE_POINTS * 2);
    expect(eyes).toBeGreaterThan(1.4);
    expect(eyes).toBeLessThan(PEOPLE[id].height);
    const p = (i: number) => [points[i * 2]!, points[i * 2 + 1]!] as const;
    // Left eye, right eye, lips, chin.
    expect((p(33)[1] + p(263)[1]) / 2).toBeCloseTo(0, 1);
    expect(p(33)[0]).toBeLessThan(-0.03);
    expect(p(263)[0]).toBeGreaterThan(0.03);
    expect(p(13)[1]).toBeLessThan(-0.05);
    expect(p(152)[1]).toBeLessThan(p(13)[1] - 0.02);
    for (const i of OVAL) {
      expect(Math.abs(p(i)[0])).toBeLessThan(SHEET.side);
      expect(p(i)[1]).toBeGreaterThan(-SHEET.down);
      expect(p(i)[1]).toBeLessThan(SHEET.up);
    }
  }
});

test('the triangles close the eyes and the mouth', () => {
  expect(Math.max(...faces.triangles)).toBeLessThan(FACE_POINTS);
  const sheet = lay(paint(() => SKIN));
  const middle = (a: number, b: number) => {
    const [p, q] = [onHead(a), onHead(b)];
    return pixel(sheet, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  };
  for (const [a, b] of [
    [33, 133],
    [362, 263],
    [13, 14],
  ] as const)
    expect(middle(a, b)[3]).toBe(255);
  expect(closed([1, 2, 3]).slice(0, 3)).toEqual([1, 2, 3]);
});

describe('the sheet', () => {
  test('has each part of the picture where the figure has it', () => {
    // One mark in the picture on an eye, one on the lips.
    for (const i of [468 - 1 - 0, 1, 61, 159, 386]) {
      const [mx, my] = at(i);
      const sheet = lay(
        paint((x, y) =>
          // Not blue: what the sky does to dark places is taken out.
          Math.hypot(x - mx, y - my) < 4 ? [230, 30, 30] : SKIN,
        ),
      );
      const [r, g] = pixel(sheet, ...onHead(i));
      expect(r! - g!).toBeGreaterThan(SKIN[0] - SKIN[1] + 60);
    }
  });
  test('ends softly inside the face', () => {
    const sheet = lay(paint(() => SKIN));
    expect(pixel(sheet, 0, -0.03)[3]).toBe(255);
    expect(pixel(sheet, 0.095, 0)[3]).toBe(0);
    expect(pixel(sheet, 0, -0.135)[3]).toBe(0);
    expect(pixel(sheet, ...onHead(152))[3]).toBeLessThan(60);
  });
  test('gives the skin the tone of the body, in dark and in light pictures', () => {
    for (const light of [0.5, 1, 1.2]) {
      const [r, g, b] = pixel(
        lay(
          paint(() => SKIN.map((v) => v * light)),
          '#8a5a3c',
        ),
        0.03,
        -0.03,
      );
      expect(Math.abs(r! - 0x8a)).toBeLessThan(4);
      expect(Math.abs(g! - 0x5a)).toBeLessThan(4);
      expect(Math.abs(b! - 0x3c)).toBeLessThan(4);
    }
  });
});

test('the look is read where the face is', () => {
  const f = ovalOf(seen, { width: W, height: H });
  expect(f.x).toBeCloseTo(0.45 * W, -1);
  expect(f.w).toBeGreaterThan(20);
  expect(f.y + 0.9 * f.h).toBeCloseTo(at(152)[1], 0);
});

test('the points are kept in whole numbers, and only good ones come back', () => {
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
  expect(readFit(store)).toEqual({ faceOn: true, found: undefined });
  const depth = Array.from({ length: FACE_POINTS }, (_, i) => (i % 9) / 100);
  const hair = {
    width: 4,
    height: 3,
    data: Uint8Array.from({ length: 12 }, (_, i) => i * 20),
  };
  keepFit(store, { faceOn: false, found: { points: seen, depth, hair } });
  const back = readFit(store);
  expect(back.faceOn).toBe(false);
  back.found!.points.forEach((v, i) => expect(v).toBeCloseTo(seen[i]!, 3));
  back.found!.depth.forEach((v, i) => expect(v).toBeCloseTo(depth[i]!, 3));
  expect(back.found!.hair).toEqual(hair);
  for (const bad of ['{', 'null', '{"points":[1,2]}', '{"points":"x"}']) {
    map.set([...map.keys()][0]!, bad);
    expect(readFit(store).found).toBeUndefined();
  }
  expect(goodPoints(seen.map(() => 0.5))).toBe(false);
});

test('a beard of the body stays only when the picture has one, too', () => {
  const [, mouth] = at(61),
    [, chin] = at(152);
  const jaw = (colour: readonly number[]) =>
    bearded(
      layFace(
        paint((_, y) => (y > mouth - 14 && y < chin + 20 ? colour : SKIN)),
        seen,
        head,
        faces.triangles,
        '#c89678',
        SIZE,
      ),
      head,
      '#c89678',
      SIZE,
    );
  expect(jaw(SKIN)).toBe(false);
  expect(jaw([35, 26, 22])).toBe(true);
});
