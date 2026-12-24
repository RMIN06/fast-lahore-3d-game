import { describe, expect, test } from 'vitest';
import { groupPhoto } from './data';
import {
  APART,
  CAMERA_AWAY,
  formation,
  inWorld,
  lookSpots,
  POSES,
  poseOf,
  selfieFormation,
} from './formation';
import type { Member, Slot } from './formation';
import { photoPlace, ROOM } from './place';

const HEIGHT = { male: 1.76, female: 1.63 };
const friends: Member[] = groupPhoto().friends.map((f, i) => ({
  id: f.id,
  body: f.body,
  part: f.part,
  height: f.height ?? HEIGHT[f.body] + (i % 3) * 0.02,
}));
const me = (body: Member['body']): Member => ({
  id: 'player',
  body,
  height: HEIGHT[body],
  part: 'player',
});
const few = friends.slice(0, 5);

const groups: [
  name: string,
  slots: (pose: (typeof POSES)[number]) => Slot[],
][] = [
  ['seven friends', (p) => formation(friends, p)],
  ['five friends', (p) => formation(few, p)],
  ['with him', (p) => formation([...friends, me('male')], p)],
  ['with her', (p) => formation([...friends, me('female')], p)],
  ['five with him', (p) => formation([...few, me('male')], p)],
];
const selfies: typeof groups = (['male', 'female'] as const).map((body) => [
  `selfie, ${body}`,
  (p) => [
    ...selfieFormation(friends, body, p),
    {
      ...me(body),
      x: 0,
      z: 0,
      act: 'photo.smile',
      low: false,
      touches: [],
    } as Slot,
  ],
]);
const apart = (a: Slot, b: Slot) => Math.hypot(a.x - b.x, a.z - b.z);

test('the group is four to seven men and women, thin, heavy and tall', () => {
  expect(friends.length).toBeGreaterThanOrEqual(4);
  expect(friends.length).toBeLessThanOrEqual(7);
  for (const body of ['male', 'female'])
    expect(friends.filter((f) => f.body === body).length).toBeGreaterThan(1);
  expect(Math.max(...friends.map((f) => f.height))).toBeGreaterThan(1.85);
  expect(new Set(groupPhoto().friends.map((f) => f.id)).size).toBe(
    friends.length,
  );
});

describe.each([...groups, ...selfies])('%s', (_name, slots) => {
  test.each(POSES)('%s: everybody has a place of their own', (pose) => {
    const all = slots(pose);
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    all.forEach((a, i) =>
      all.slice(i + 1).forEach((b) => {
        expect(apart(a, b)).toBeGreaterThan(0.44);
      }),
    );
  });
  test.each(POSES)('%s: men and women do not touch', (pose) => {
    const all = slots(pose);
    const byId = new Map(all.map((s) => [s.id, s]));
    for (const a of all) {
      for (const b of all)
        if (a.body !== b.body)
          expect(apart(a, b)).toBeGreaterThanOrEqual(APART - 0.001);
      for (const id of a.touches) {
        const b = byId.get(id)!;
        expect([a.body, b.body]).toEqual(['male', 'male']);
        expect(b.touches).toContain(a.id);
        expect(apart(a, b)).toBeLessThan(0.55);
        // The arm goes to the side the other one stands on: +x is the right.
        if (a.act !== 'photo.armBoth')
          expect(a.act).toMatch(
            b.x > a.x ? /^photo\.armR(Up|Down)?$/ : /^photo\.armL(Up|Down)?$/,
          );
      }
      expect(a.touches.length > 0).toBe(a.act.startsWith('photo.arm'));
    }
  });
  test.each(POSES)('%s: women stand together on one side', (pose) => {
    const all = slots(pose);
    const x = (body: string) =>
      all.filter((s) => s.body === body).map((s) => s.x);
    expect(Math.max(...x('male'))).toBeLessThanOrEqual(
      Math.min(...x('female')),
    );
  });
});

describe.each(groups)('%s, seen from the camera', (_name, slots) => {
  test.each(POSES)('%s: nobody is hidden or cut off', (pose) => {
    const all = slots(pose);
    for (const s of all) {
      expect(Math.hypot(s.x, s.z)).toBeLessThan(ROOM);
      for (const f of all) {
        if (f.z >= s.z - 0.3 || f.low) continue;
        const across = (o: Slot) => o.x / (o.z + CAMERA_AWAY);
        const beside = Math.abs(across(s) - across(f)) * (s.z + CAMERA_AWAY);
        expect(beside > 0.2 || s.height > f.height + 0.12).toBe(true);
      }
    }
  });
});

test('two men sit low in front, never women, and only for that pose', () => {
  for (const pose of POSES) {
    const low = formation(friends, pose).filter((s) => s.low);
    expect(low.length).toBe(pose === 'front' ? 2 : 0);
    for (const s of low) expect(s.body).toBe('male');
  }
});

test('the pictures go through all poses and begin again', () => {
  expect(POSES.map((_, i) => poseOf(i))).toEqual([...POSES]);
  expect(poseOf(POSES.length)).toBe(POSES[0]);
});

test('the group looks at the camera of the place', () => {
  const { at, yaw, camera } = photoPlace()!;
  const [x, , z] = inWorld(at, yaw, 0, -CAMERA_AWAY);
  expect(x).toBeCloseTo(camera[0]);
  expect(z).toBeCloseTo(camera[2]);
});

test('when they look at the screen nobody is pushed, women on their own side', () => {
  const spots = lookSpots(friends);
  expect(spots).toHaveLength(friends.length);
  spots.forEach((a, i) => {
    // Room round the player, who may be a man or a woman.
    expect(Math.hypot(a.x, a.z)).toBeGreaterThan(APART);
    for (const b of spots.slice(i + 1))
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(
        a.body === b.body ? 0.55 : APART,
      );
    expect(Math.sign(a.x)).toBe(a.body === 'male' ? -1 : 1);
  });
});
