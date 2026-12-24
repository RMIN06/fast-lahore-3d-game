import { describe, expect, test } from 'vitest';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import type { ActContext } from './index';
import { momentOf, pickAct, PICKERS, placeFinder, yawTo } from './index';

const context = { id: 'a', clock: 10 } as ActContext;

describe('pickers', () => {
  test('a photo comes first, then greetings, then tea and study', () => {
    expect(PICKERS.map(([name]) => name)).toEqual([
      'photo',
      'social',
      'cafe',
      'study',
    ]);
  });

  test('the first one with an answer decides; without any nobody acts', () => {
    const asked: string[] = [];
    const picker = (name: string, answers: boolean) =>
      [
        name,
        () => {
          asked.push(name);
          return answers ? { act: `${name}.act` as const } : undefined;
        },
      ] as const;
    expect(
      pickAct(context, [
        picker('a', false),
        picker('b', true),
        picker('c', true),
      ]),
    ).toEqual({ act: 'b.act' });
    expect(asked).toEqual(['a', 'b']);
    expect(pickAct(context, [picker('a', false)])).toBeUndefined();
  });
});

test('two people get the same moment, one of them as the first', () => {
  let rounds = 0;
  let before = -1;
  for (let clock = 0; clock < 200; clock += 0.25) {
    const a = momentOf('student-1', 'student-2', clock, 20);
    const b = momentOf('student-2', 'student-1', clock, 20);
    expect({ ...b, first: true }).toEqual({ ...a, first: true });
    expect(a.first).not.toBe(b.first);
    expect(clock - a.start).toBeGreaterThanOrEqual(-1e-9);
    expect(clock - a.start).toBeLessThan(20 + 1e-9);
    expect(a.chance).toBeGreaterThanOrEqual(0);
    expect(a.chance).toBeLessThan(1);
    if (a.round !== before) rounds += 1;
    before = a.round;
  }
  expect(rounds).toBeGreaterThanOrEqual(10);
});

test('yaw 0 looks along -z, and turning is to the left', () => {
  expect(yawTo([0, 0, 0], [0, 0, -2])).toBeCloseTo(0);
  expect(yawTo([0, 0, 0], [-2, 0, 0])).toBeCloseTo(Math.PI / 2);
});

test('places come from the data: rooms, areas and the open ground', () => {
  const { campus } = loadedCampus;
  const place = placeFinder(campus, interiorLayouts(campus));
  expect(place([0, 0, 0], 'F-G-CAFE')).toMatchObject({
    id: 'F-G-CAFE',
    indoors: true,
  });
  const lawn = campus.areas.find((a) => a.kind === 'lawn' && a.polygon)!;
  const xs = lawn.polygon!.map((p) => p[0]);
  const zs = lawn.polygon!.map((p) => p[1]);
  const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
  let found = false;
  for (let k = -10; k <= 10; k += 1)
    found ||= place([mid(xs) + k, 0, mid(zs) + k]).id === lawn.id;
  expect(found).toBe(true);
  expect(place([9999, 0, 9999])).toEqual({ kind: 'outdoors', indoors: false });
});
