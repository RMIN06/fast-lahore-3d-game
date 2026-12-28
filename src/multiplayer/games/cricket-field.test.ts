import { describe, expect, test } from 'vitest';
import {
  FIELDS,
  placeField,
  RULES,
  spotsOf,
} from '../../minigames/cricket/fields';
import {
  byRole,
  closeField,
  GROUND,
  nearestAllowed,
  placeAllowed,
  placeFault,
  placeText,
  rolesFor,
  rolesToAsk,
  rotate,
  underPointer,
  useCricketField,
  VIEW,
  walkOnMap,
} from './cricket-field';
import type { At, Role } from './cricket-field';

const { half, crease } = GROUND;
const far = (a: { x: number; z: number }, x: number, z: number) =>
  Math.hypot(a.x - x, a.z - z);

describe('where a friend may stand', () => {
  test('all places of the ready fields', () => {
    for (const { id } of FIELDS.filter((f) => f.id !== 'own'))
      for (const [x, z] of placeField(GROUND, spotsOf(id, GROUND)))
        expect(placeFault(x, z), `${id} ${x} ${z}`).toBeUndefined();
  });
  test.each([
    ['the pitch', 0, 0, 'Nobody may stand on the pitch'],
    ['the bat', crease, 3, 'Too close to the bat'],
    ['the way of the bowler', -half - 5, 0, 'In the way of the bowler'],
    ['outside', -80, 0, 'Too close to the boundary'],
    ['the bowler', 2.4 - half, -2.5, 'Too close to the bowler'],
  ])('not here: %s', (_, x, z, why) => {
    expect(placeFault(x, z)).toBe(why);
    expect(placeAllowed(x, z)).toBe(false);
  });
  test('not two on one spot', () => {
    expect(placeAllowed(-20, 10)).toBe(true);
    expect(placeAllowed(-20, 10, [[-20, 11]])).toBe(false);
    expect(placeAllowed(-20, 10, [[-20, 10 + RULES.apart]])).toBe(true);
  });
});

describe('the nearest allowed place', () => {
  test('an allowed place stays', () => {
    expect(nearestAllowed(-20, 10)).toEqual({ x: -20, z: 10 });
  });
  test('from the pitch to the side one has clicked on', () => {
    const right = nearestAllowed(-4, 0.5),
      left = nearestAllowed(-4, -0.5);
    expect(right.z).toBeGreaterThan(0);
    expect(left.z).toBeLessThan(0);
    expect(far(right, -4, 0.5)).toBeLessThan(RULES.lane);
  });
  test('everywhere, also far outside and between others, it is allowed and near', () => {
    const others: At[] = [
      [-20, 10],
      [-20, 13],
      [-17, 11],
    ];
    for (let x = -90; x <= 50; x += 7)
      for (let z = -80; z <= 80; z += 7) {
        const at = nearestAllowed(x, z, others);
        expect(placeFault(at.x, at.z, others), `${x} ${z}`).toBeUndefined();
        if (placeAllowed(x, z, others)) expect(far(at, x, z)).toBe(0);
      }
    expect(far(nearestAllowed(-20, 10, others), -20, 10)).toBeLessThan(4);
  });
});

test('the keys walk over the pitch, and not over the boundary', () => {
  let at: At = [-4, 6];
  for (let i = 0; i < 12; i += 1) at = walkOnMap(at, 0, 1, 1);
  expect(at).toEqual([-4, -6]);
  for (let i = 0; i < 100; i += 1) at = walkOnMap(at, 1, 0, 1);
  expect(placeAllowed(...at)).toBe(true);
  expect(at[0]).toBeLessThan(-40);
  // No faster at an angle, and nothing without a key.
  const [x, z] = walkOnMap([-20, 10], 1, 1, 1);
  expect(Math.hypot(x + 20, z - 10)).toBeCloseTo(1);
  // Up is where W goes on the ground: towards the bowler.
  expect(x).toBeLessThan(-20);
  expect(z).toBeLessThan(10);
  expect(walkOnMap([-20, 10], 0, 0, 1)).toEqual([-20, 10]);
});

test('a click finds the ground, also when the map has room at its sides', () => {
  const k = 4;
  const box = {
    left: 100,
    top: 50,
    width: VIEW.width * k + 60,
    height: VIEW.height * k,
  };
  const px = 100 + 30 + (12 - VIEW.left) * k,
    py = 50 + (20 - VIEW.top) * k;
  const [x, z] = underPointer(px, py, box);
  expect(x).toBeCloseTo(20);
  expect(z).toBeCloseTo(-12);
});

test('the whole ground is on the map', () => {
  for (const [x, z] of GROUND.edge) {
    expect(-z).toBeGreaterThan(VIEW.left);
    expect(-z).toBeLessThan(VIEW.left + VIEW.width);
    expect(x).toBeGreaterThan(VIEW.top);
    expect(x).toBeLessThan(VIEW.top + VIEW.height);
  }
});

test('a place in words', () => {
  expect(placeText(crease - 30, 0)).toBe('Straight, far out · 30 m');
});

describe('roles', () => {
  test.each<[number, Role[], Role[]]>([
    [0, [], []],
    [1, ['bat'], ['bowl']],
    [2, ['bat', 'run'], ['bowl', 'field']],
    [3, ['bat', 'run', 'wait'], ['bowl', 'field', 'field']],
    [4, ['bat', 'run', 'wait', 'wait'], ['bowl', 'field', 'field', 'field']],
  ])('for %i friends', (n, batting, bowling) => {
    expect(rolesFor(n, true)).toEqual(batting);
    expect(rolesFor(n, false)).toEqual(bowling);
  });
  test('going round', () => {
    expect(rotate([])).toEqual([]);
    expect(rotate(['bat'])).toEqual(['bat']);
    expect(rotate(['bat', 'run'])).toEqual(['run', 'bat']);
    expect(rotate(['bat', 'run', 'wait'])).toEqual(['wait', 'bat', 'run']);
    expect(rotate(['bowl', 'field', 'field'])).toEqual([
      'field',
      'bowl',
      'field',
    ]);
  });
  test('after a full round everybody had each role as often as the others', () => {
    const start = rolesFor(4, true);
    const had = start.map(() => [] as Role[]);
    let now = start;
    for (let i = 0; i < 4; i += 1) {
      now.forEach((r, k) => had[k]!.push(r));
      now = rotate(now);
    }
    expect(now).toEqual(start);
    for (const h of had) expect([...h].sort()).toEqual([...start].sort());
  });
  test('what can be asked for: each once, not what he does already', () => {
    expect(rolesToAsk(['field', 'bowl', 'field'], 'field')).toEqual(['bowl']);
    expect(rolesToAsk(['wait', 'bat'])).toEqual(['bat', 'wait']);
    expect(rolesToAsk([])).toEqual([]);
  });
  test('the list begins with the one who bats or bowls', () => {
    const list = [
      { id: 'a', role: 'field' },
      { id: 'b', role: 'bowl' },
      { id: 'c', role: 'field' },
    ] as const;
    expect(byRole(list).map((r) => r.id)).toEqual(['b', 'a', 'c']);
  });
});

test('nothing is open and nothing is wanted at first', () => {
  const s = useCricketField.getState();
  expect(s.open).toBeUndefined();
  expect(s.wantPlace ?? s.wantLayout ?? s.wantRole).toBeUndefined();
});

test('closed by the player it is closed for the match too, and his wish stays', () => {
  const wantRole = { id: 'p1', role: 'bowl' } as const;
  useCricketField.setState({ open: 'roles', wantRole });
  closeField();
  expect(useCricketField.getState()).toMatchObject({
    open: undefined,
    wantRole,
  });
  // One press is enough to open it again.
  useCricketField.setState({ open: 'map' });
  expect(useCricketField.getState().open).toBe('map');
  useCricketField.setState({ open: undefined, wantRole: undefined });
});
