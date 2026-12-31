import { expect, test } from 'vitest';
import { DEFAULT_AVATAR, DEFAULT_SETTINGS, SAVE_KEY } from '../systems/save';
import { apply, clear, collect, isEmpty, worth } from './progress';
import type { Storage } from './progress';

const K = (name: string) => `fast-lahore.keep.${name}.v1`;
function computer(entries: Record<string, unknown> = {}): Storage & {
  get: (key: string) => unknown;
} {
  const all = new Map(
    Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]),
  );
  return {
    keys: () => [...all.keys()],
    getItem: (k) => all.get(k) ?? null,
    setItem: (k, v) => void all.set(k, v),
    removeItem: (k) => void all.delete(k),
    get: (k) => JSON.parse(all.get(k) ?? 'null') as unknown,
  };
}
const save = (x = 1) => ({
  version: 2,
  profile: {
    rollNumber: '00L-0001',
    departmentId: 'cs',
    avatar: DEFAULT_AVATAR,
  },
  position: { x, y: 0, z: 0, yaw: 0 },
  time: { day: 1, minutes: 600 },
  settings: DEFAULT_SETTINGS,
  savedAt: new Date(x).toISOString(),
});
const played = () =>
  computer({
    [SAVE_KEY]: save(),
    [K('progress')]: { missions: ['a'], points: 7, bombs: 1 },
    [K('mystery')]: {
      items: ['x'],
      diary: [{ day: 1, place: 'gate', photo: 'data:abc' }],
    },
    [K('faith')]: { marks: ['2:255'] },
    'fast-lahore.own-picture.v1': 'face',
    'fast-lahore.settings.v1': { volume: 1 },
  });

test('progress goes to another computer whole, without photos, face and prayer', () => {
  const out = collect(played(), '00L-0000');
  const text = JSON.stringify(out);
  for (const no of ['data:abc', 'face', '2:255', 'faith', '00L-0001'])
    expect(text).not.toContain(no);
  const other = computer({ [K('faith')]: { marks: ['1:1'] } });
  apply(other, JSON.parse(text) as typeof out);
  expect(collect(other, '00L-0000')).toEqual(JSON.parse(text));
  expect(other.get(K('progress'))).toEqual({
    missions: ['a'],
    points: 7,
    bombs: 1,
  });
  expect(other.get(K('faith'))).toEqual({ marks: ['1:1'] });
});

test('the same computer keeps its photos', () => {
  const s = played();
  apply(s, JSON.parse(JSON.stringify(collect(s, '00L-0000'))));
  expect(s.get(K('mystery'))).toMatchObject({
    diary: [{ day: 1, place: 'gate', photo: 'data:abc' }],
  });
  expect(s.get('fast-lahore.own-picture.v1')).toBe('face');
});

test('another place or hour is not another progress, another point is', () => {
  const a = played(),
    b = played();
  b.setItem(SAVE_KEY, JSON.stringify(save(50)));
  const at = (s: Storage) => worth(collect(s, '00L-0000'));
  expect(at(b)).toBe(at(a));
  b.setItem(K('progress'), '{"missions":["a"],"points":8,"bombs":1}');
  expect(at(b)).not.toBe(at(a));
});

test('after logging out nothing of the player is left but what stays here', () => {
  const s = played();
  clear(s);
  expect(isEmpty(collect(s, '00L-0000'))).toBe(true);
  expect(s.keys().sort()).toEqual([
    K('faith'),
    'fast-lahore.own-picture.v1',
    'fast-lahore.settings.v1',
  ]);
});

type Card = { profile: { displayName?: string } };
test('a guest is called by his ID, and has no name when he becomes a student', () => {
  const s = played();
  const guest = collect(s, 'Guest-10001');
  expect((guest.save as Card).profile).toMatchObject({
    rollNumber: 'Guest-10001',
    displayName: 'Guest-10001',
  });
  apply(s, guest);
  expect(
    (collect(s, '00L-0000').save as Card).profile.displayName,
  ).toBeUndefined();
});
