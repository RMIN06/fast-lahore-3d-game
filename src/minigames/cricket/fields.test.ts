import { afterEach, describe, expect, test, vi } from 'vitest';
import { rng } from '../../systems/npc';
import { cricketCourt } from '../sports/courts';
import type { Venue } from '../venue';
import { bell, chooseShot, markFor, nerveOf, wantsRun } from './ai';
import { batPlane, delivery, KINDS, letGo, release } from './bowling';
import {
  atOf,
  faults,
  FIELDS,
  inside,
  legal,
  loadOwn,
  nextField,
  placeField,
  placeName,
  RULES,
  saveOwn,
  spotOf,
  spotsOf,
} from './fields';
import type { FieldName, OwnField, Spot } from './fields';
import { groundOf } from './ground';
import { THEM } from './people';
import { FIELDING, Play } from './play';

const ground = groundOf(cricketCourt({ y: 0 } as Venue));
const normal = spotsOf('normal', ground);
/** The normal field with its first men somewhere else. */
const with_ = (...men: Spot[]): OwnField => [
  ...men,
  ...normal.slice(men.length),
];

/** A browser that keeps things, with something in it or broken. */
function browser(text?: string) {
  const store = new Map<string, string>();
  const key = 'fast-lahore.keep.cricket-field.v1';
  if (text !== undefined) store.set(key, text);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  });
}
afterEach(() => vi.unstubAllGlobals());

describe('what is allowed', () => {
  const ready = FIELDS.filter((f) => f.id !== 'own').map((f) => f.id);
  test.each(ready)('the ready field "%s"', (id) => {
    const spots = spotsOf(id, ground);
    expect(spots).toHaveLength(5);
    expect(legal(spots, ground)).toBeNull();
  });
  test('four different ready fields', () => {
    expect(ready).toHaveLength(4);
    expect(new Set(ready.map((id) => spotsOf(id, ground))).size).toBe(4);
  });
  test.each<[string, OwnField]>([
    ['Too close to the boundary', with_([0, 60.5])],
    ['Too close to the bat', with_([60, 3])],
    ['Nobody may stand on the pitch', with_([0, 12])],
    ['In the way of the bowler', with_([0, 24])],
    ['Too close to the keeper', with_([170, 7])],
    ['Too close to the keeper', with_([140, 4.1])],
    ['Too close to the bowler', with_([7, 16.5])],
    ['Two men too close together', with_([27, 22.5])],
    [
      'Only 2 men behind the bat on the leg side',
      with_([-95, 5], [-125, 4.6], [-155, 6]),
    ],
    [
      'Only 4 men may stand deep',
      [
        [31, 45],
        [15, 50],
        [-10, 50],
        [-25, 50],
        [-42, 35],
      ],
    ],
  ])('%s', (why, field) => {
    expect(faults(field, ground).map((f) => f.why)).toContain(why);
    expect(legal(field, ground)).not.toBeNull();
  });
  test('whoever is pushed inside stands far enough from the boundary', () => {
    const r = rng(2);
    for (let i = 0; i < 500; i += 1) {
      const at = inside(ground, [r() * 160 - 90, r() * 160 - 80]);
      // Not in the sharp corner behind the keeper, where two fences meet.
      expect(
        faults([spotOf(ground, at)], ground).map((f) => f.why),
      ).not.toContain('Too close to the boundary');
    }
  });
  test('a field that is allowed stands on the grass as it was drawn', () => {
    for (const id of ready) {
      const spots = spotsOf(id, ground);
      placeField(ground, spots).forEach(([x, z], i) => {
        const [ax, az] = atOf(ground, spots[i]!);
        expect(Math.hypot(x - ax, z - az)).toBeLessThan(0.01);
      });
    }
  });
  test('degrees and metres survive the way to the ground and back', () => {
    for (const s of normal)
      expect(spotOf(ground, atOf(ground, s))).toEqual([...s]);
  });
});

test('places have names: right-handed, plus is the off side', () => {
  expect(placeName([40, 24])).toEqual({
    plain: 'In front, off side',
    name: 'Cover',
  });
  expect(placeName([-85, 7]).name).toBe('Square leg');
  expect(placeName([-85, 7]).plain).toBe('Beside the bat, leg side');
  expect(placeName([4, 42]).plain).toBe('Straight, far out');
  expect(placeName([4, 42]).name).toBe('Long-off');
  expect(placeName([-140, 6]).plain).toBe('Behind the bat, leg side');
});

describe('the own field', () => {
  const own = with_([60, 6.5]);
  test('is saved and comes back', () => {
    browser();
    expect(loadOwn(ground)).toBeUndefined();
    expect(spotsOf('own', ground)).toEqual(normal);
    saveOwn(own);
    expect(loadOwn(ground)).toEqual(own);
    expect(spotsOf('own', ground)).toEqual(own);
  });
  test.each([
    'no json',
    '{}',
    '[[1,2]]',
    '[[1,2],[3,4],[5,6],[7,8],["a",9]]',
    JSON.stringify([...with_([0, 12])]),
    JSON.stringify([...with_([900, 12])]),
  ])('broken or forbidden: the normal field (%s)', (text) => {
    browser(text);
    expect(loadOwn(ground)).toBeUndefined();
    expect(spotsOf('own', ground)).toEqual(normal);
  });
  test('key 9 goes through all, the own one only once it is saved', () => {
    const round = (g?: typeof ground) => {
      const seen: FieldName[] = ['normal'];
      for (;;) {
        const next = nextField(seen.at(-1)!, g);
        if (next === 'normal') return seen;
        seen.push(next);
      }
    };
    browser();
    expect(round()).toEqual(['normal', 'defend', 'attack']);
    expect(round(ground)).toEqual(['normal', 'defend', 'leg', 'attack']);
    saveOwn(own);
    expect(round(ground)).toEqual(['normal', 'defend', 'leg', 'own', 'attack']);
  });
});

/** Runs in an over when you bowl 300 balls at the computer with this field. */
function runsPerOver(spots: OwnField) {
  const r = rng(11);
  let runs = 0;
  for (let i = 0; i < 300; i += 1) {
    const who = THEM[i % 5]!;
    const way = batPlane(ground) - release(ground)[0];
    const x = batPlane(ground) - way * (0.03 + 0.45 * r());
    const kind = KINDS[Math.floor(r() * KINDS.length)]!.id;
    const l = letGo(bell(r, 0.045));
    const z = markFor(ground, kind, x, -0.05) + l.wide;
    const d = delivery(ground, kind, x + l.fuller, z, l);
    const p = new Play({
      ground,
      field: placeField(ground, spots),
      skill: FIELDING.normal,
      delivery: d,
      legs: [who.legs, 6.2],
    });
    const s = chooseShot(
      who,
      'normal',
      ground,
      p.plan,
      d,
      p.men,
      { needed: 30, balls: 24, wicketsLeft: 4 },
      [],
      r,
    );
    if (s) p.swing(s.at, s.aim, s.how);
    const nerve = nerveOf(who.risk, r);
    while (p.phase !== 'dead' && p.t < 25) {
      if (p.steps % 24 === 0 && wantsRun(p, nerve)) p.call(p.t, 'run');
      p.step();
    }
    runs += p.done?.runs ?? 0;
  }
  return runs / 50;
}
test.each<[string, OwnField]>([
  [
    'all close',
    [
      [60, 6.5],
      [30, 9],
      [-30, 9],
      [-64, 8],
      [-95, 5],
    ],
  ],
  [
    'as deep as allowed',
    [
      [31, 50],
      [10, RULES.deep + 28],
      [-15, 55],
      [-40, 48],
      [-66, 9],
    ],
  ],
  ['leg side', spotsOf('leg', ground)],
])('no field breaks the match: %s', (_, spots) => {
  expect(legal(spots, ground)).toBeNull();
  const runs = runsPerOver(spots);
  expect(runs).toBeGreaterThan(3);
  expect(runs).toBeLessThan(16);
});
