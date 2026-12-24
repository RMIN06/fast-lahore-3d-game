import { describe, expect, test } from 'vitest';
import { OWN_POSES, POSES, SPOTS } from '../systems/photo-choices';
import type { OwnPose } from '../systems/photo-choices';
import { groupPhoto } from './data';
import {
  APART,
  asideSpots,
  CAMERA_AWAY,
  formation,
  inWorld,
  lookSpots,
  poseOf,
  selfieFormation,
  surprise,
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

/** The same numbers every time. */
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
/** Rules that no choice may break. */
function check(all: Slot[], name: string) {
  const byId = new Map(all.map((s) => [s.id, s]));
  all.forEach((a, i) => {
    expect(Math.hypot(a.x, a.z), name).toBeLessThan(ROOM + 0.6);
    for (const b of all.slice(i + 1))
      expect(apart(a, b), `${name}: ${a.id} and ${b.id}`).toBeGreaterThan(
        a.body === b.body ? 0.44 : APART - 0.001,
      );
    if (a.low) expect(a.body, name).toBe('male');
    if (a.act.startsWith('photo.arm'))
      expect(a.touches.length, name).toBeGreaterThan(0);
    for (const id of a.touches)
      expect([a.body, byId.get(id)!.body], name).toEqual(['male', 'male']);
    // Whoever points does it towards somebody of their own side.
    if (a.act.startsWith('photo.point'))
      expect(
        all.some(
          (b) =>
            b.body === a.body &&
            b !== a &&
            (a.act === 'photo.point' ? b.x >= a.x : b.x <= a.x),
        ),
        name,
      ).toBe(true);
  });
  const x = (body: string) =>
    all.filter((s) => s.body === body).map((s) => s.x);
  const [m, w] = [x('male'), x('female')];
  if (m.length && w.length)
    expect(
      Math.max(...m) < Math.min(...w) || Math.max(...w) < Math.min(...m),
      name,
    ).toBe(true);
}

test('whoever is left out and whatever is chosen: the rules hold', () => {
  const random = dice(7);
  for (let n = 0; n < 600; n += 1) {
    const body = random() < 0.5 ? 'male' : 'female';
    const inside = friends.filter(() => random() < 0.7);
    const members = random() < 0.6 ? [...inside, me(body)] : inside;
    if (!members.length) continue;
    const own: Record<string, OwnPose> = {};
    for (const m of members)
      own[m.id] = OWN_POSES[Math.floor(random() * OWN_POSES.length)]!;
    const spot = SPOTS[n % 3]!;
    for (const pose of [...POSES, 'own'] as const) {
      const name = `${n}, ${pose}, ${spot}, ${members.map((m) => m.id).join()}`;
      const all = formation(members, pose, { own, spot });
      expect(all.map((s) => s.id).sort(), name).toEqual(
        members.map((m) => m.id).sort(),
      );
      check(all, name);
      const selfie = selfieFormation(inside, body, pose, { own });
      expect(selfie.some((s) => s.low || s.act.startsWith('photo.jump'))).toBe(
        false,
      );
    }
  }
});

test.each(['male', 'female'] as const)(
  'the player (%s) stands where they wish, as seen in the picture',
  (body) => {
    const member = me(body);
    let skip = 0;
    // The camera looks at the group: its left is +x.
    const place = (spot: (typeof SPOTS)[number]) => {
      const row = formation([...friends, member].slice(skip), 'smile', { spot })
        .sort((a, b) => b.x - a.x)
        .map((s) => s.id);
      return row.indexOf('player') / (row.length - 1);
    };
    for (skip of [1, 2, 3, 0]) {
      expect(place('left')).toBe(0);
      expect(place('right')).toBe(1);
    }
    expect(place('middle')).toBeGreaterThan(0.2);
    expect(place('middle')).toBeLessThan(0.8);
  },
);

test('a surprise gives everybody a pose they can do, and mixes them', () => {
  for (let seed = 1; seed < 50; seed += 1) {
    const poses = surprise([...friends, me('female')], dice(seed));
    expect(new Set(Object.values(poses)).size).toBe(friends.length + 1);
    for (const f of friends)
      if (f.body === 'female') expect(poses[f.id]).not.toBe('squat');
  }
});

test('who watches stands behind the camera, men and women apart', () => {
  const spots = asideSpots(friends);
  spots.forEach((a, i) => {
    expect(a.z).toBeLessThan(-CAMERA_AWAY);
    for (const b of spots.slice(i + 1))
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.7);
  });
});
