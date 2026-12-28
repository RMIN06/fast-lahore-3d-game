import { expect, test } from 'vitest';
import {
  foundByFriend,
  missedByFriend,
  newHunt,
  search,
  shareHunt,
} from './rounds';
import { Counter, DAYS } from './chairush/rules';
import { newRound, photoOfFriend, shoot } from './world/photo/rules';

test('friends look for the books of one list', () => {
  const shelves = ['A', 'B', 'C', 'D', 'E', 'F'];
  const hunts = [0, 1].map((i) => {
    const h = newHunt(shelves, 4, 60, () => 0.4);
    shareHunt(h, i, 2);
    return h;
  });
  const [a, b] = hunts as [(typeof hunts)[0], (typeof hunts)[0]];
  expect(a.targets[0]).not.toEqual(b.targets[0]);
  while (!a.over && !b.over)
    for (const [me, friend] of [
      [a, b],
      [b, a],
    ] as const) {
      const t = me.targets[me.found];
      if (!t || me.over) continue;
      expect(search(me, t.shelf)).toBe('found');
      foundByFriend(friend, t.call);
    }
  expect([a.found, b.found, a.over, b.over]).toEqual([4, 4, true, true]);
  // Twice the same news changes nothing.
  expect(foundByFriend(a, a.targets[0]!.call)).toBe(false);
});

test('a wrong shelf costs all of them time', () => {
  const h = newHunt(['A', 'B'], 2, 8, () => 0.4);
  missedByFriend(h);
  expect([h.clock, h.over, h.misses]).toEqual([3, false, 0]);
  missedByFriend(h);
  expect(h.over).toBe(true);
});

test('a good photograph of a friend counts for all', () => {
  const r = newRound();
  const spots = ['gate', 'cafe', 'library'];
  shoot(r, 20);
  // Another picture: you stay at yours.
  expect(photoOfFriend(r, spots, 2, 80)).toBe(false);
  expect(spots).toEqual(['library', 'gate', 'cafe']);
  expect([r.scores, r.tries]).toEqual([[80], 1]);
  // Yours: on to the next one.
  expect(photoOfFriend(r, spots, 1, 95)).toBe(true);
  expect([r.scores, r.tries, spots[r.scores.length]]).toEqual([
    [80, 95],
    0,
    'cafe',
  ]);
  // One that is done gets better, never worse.
  photoOfFriend(r, spots, 0, 90);
  photoOfFriend(r, spots, 1, 71);
  expect(r.scores).toEqual([90, 95]);
});

test('people at the counter hear of a guest who left hungry', () => {
  const guests = [{ id: 'a', likes: [], quirk: undefined }] as never;
  const c = new Counter(DAYS[0]!, guests, () => 0.4);
  for (let t = 0; t < 12; t += 0.1) c.update(0.1);
  const [one] = c.customers;
  expect(one).toBeDefined();
  const before = one!.patience;
  c.mood(-3);
  expect(one!.patience).toBeCloseTo(before - 3);
  c.mood(-999);
  expect(one!.patience).toBe(1);
});
