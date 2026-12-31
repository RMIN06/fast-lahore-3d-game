import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import type { Vec3 } from './place';

// The friends with a pretend player and page: what the photo does to the keys, the
// phone and the hour. Pictures and sounds are not made.

const heard = vi.hoisted(() => [] as string[]);
vi.mock('./sounds', () => ({
  tick: (n: number) => heard.push(`tick ${n}`),
  laugh: () => heard.push('laugh'),
}));
vi.hoisted(() => {
  const pen: unknown = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'measureText' ? () => ({ width: 10 }) : () => undefined,
      set: () => true,
    },
  );
  const nothing = () => undefined;
  Object.assign(globalThis, {
    document: {
      createElement: () => ({
        width: 1,
        height: 1,
        style: {},
        getContext: () => pen,
      }),
      createElementNS: () => ({
        style: {},
        addEventListener: nothing,
        removeEventListener: nothing,
      }),
      pointerLockElement: null,
      exitPointerLock: nothing,
      documentElement: { dataset: {} },
      addEventListener: nothing,
      removeEventListener: nothing,
    },
  });
});

import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { gameClock } from '../state/clock-store';
import { gameInput, physicsRef } from '../state/minigame-store';
import { useTaskStore } from '../state/task-store';
import { prayerTimes } from '../systems/prayer-times';
import { photoPlace } from './place';
import { company, deeds, useGroupPhotoStore } from './store';
import { DEFAULT_AVATAR } from '../systems/save';
import { photoTime } from './times';
import { extras } from '../state/extras-store';
import { GroupPhotoWorld } from './world';

const lens = new PerspectiveCamera();
let feet: Vec3;
let yaw = 0;
let friends: GroupPhotoWorld;
const phase = () => useGroupPhotoStore.getState().phase;
const run = (seconds: number, until?: () => boolean) => {
  for (let t = 0; t < seconds && !until?.(); t += 0.05)
    friends.update(0.05, lens);
};
const accept = () => extras.targets.find((t) => t.id === 'group-photo')!.use!();
/** One picture is taken, and they look at it. */
const toPrints = () => {
  accept();
  run(40, () => phase() === 'ready');
  useCameraStore.getState().shoot();
  run(9, () => phase() === 'after');
  deeds.finish!();
  run(0.3);
  expect(phase()).toBe('look');
};

beforeEach(() => {
  gameClock.setLive(false);
  gameClock.setDay(1);
  gameClock.setTime(13 * 60 + 40);
  for (let m = 9 * 60; m < 17 * 60; m += 5)
    if (photoTime(1, m)) {
      gameClock.setTime(m);
      break;
    }
  useAppStore.setState({ screen: 'game', overlay: null });
  gameInput.setContext('explore');
  const place = photoPlace()!;
  feet = [...place.camera];
  physicsRef.current = {
    player: {
      feet: () => feet,
      yaw: () => yaw,
      pitch: () => 0,
      setYaw: (y: number) => (yaw = y),
      teleport: (p: Vec3) => (feet = [...p]),
      action: () => undefined,
    },
  } as unknown as NonNullable<typeof physicsRef.current>;
  friends = new GroupPhotoWorld(place, false, false);
  run(0.2);
  heard.length = 0;
});
afterEach(() => {
  friends.dispose(lens);
  useCameraStore.getState().lower();
});

test('a game begun from the phone keeps its keys when the photo ends', () => {
  toPrints();
  expect(gameInput.context).toBe('menu');
  gameInput.setContext('minigame'); // PlayerRig does this
  run(0.3);
  friends.dispose(lens);
  expect(gameInput.context).toBe('minigame');
});

test('without a game one can walk again after the goodbye', () => {
  toPrints();
  deeds.choose!('bye');
  run(0.3);
  expect(gameInput.context).toBe('explore');
});

test('the friends do not take away the phone the player holds up for themselves', () => {
  toPrints();
  deeds.choose!('bye');
  run(0.3);
  useCameraStore.getState().raise();
  run(8);
  expect(phase()).toBe('waiting');
  expect(useCameraStore.getState().up).toBe(true);
  friends.dispose(lens);
  expect(useCameraStore.getState().up).toBe(true);
});

test('no group photo begins when it is time for the prayer', () => {
  gameClock.setTime(prayerTimes().dhuhr + 1);
  accept();
  run(1);
  expect(phase()).toBe('waiting');
  expect(useTaskStore.getState().notice?.text).toMatch(/prayer/);
});

test('and no second one when the prayer begins at the prints', () => {
  toPrints();
  gameClock.setTime(prayerTimes().dhuhr + 1);
  deeds.choose!('selfie');
  run(0.3);
  expect(phase()).toBe('bye');
});

test('a friend with the phone waits while the player has a menu open', () => {
  toPrints();
  deeds.choose!('swap');
  run(1);
  heard.length = 0;
  useAppStore.setState({ overlay: 'phone' });
  run(12);
  expect(heard).toEqual([]);
  expect(phase()).toBe('gather');
  useAppStore.setState({ overlay: null });
  run(30, () => heard.includes('laugh'));
  expect(heard).toContain('tick 1');
});

test('friends of the room who stand near are in the row, and go when it is over', () => {
  const hidden: string[][] = [];
  company.near = () => [
    { id: 'p2', name: 'Bilal', look: DEFAULT_AVATAR },
    { id: 'p3', name: 'Sara', look: { ...DEFAULT_AVATAR, body: 'female' } },
  ];
  company.hide = (ids) => hidden.push([...ids]);
  try {
    const names = () => friends.report().map((p) => p.name);
    const before = names().length;
    accept();
    run(40, () => phase() === 'ready');
    expect(phase()).toBe('ready');
    expect(names()).toEqual(expect.arrayContaining(['Bilal', 'Sara']));
    expect(hidden.at(-1)).toEqual(['p2', 'p3']);
    // They are not among the choices: those are kept for the next time.
    expect(useGroupPhotoStore.getState().friends).toHaveLength(before);
    useCameraStore.getState().shoot();
    run(9, () => phase() === 'after');
    deeds.finish!();
    run(0.3);
    expect(phase()).toBe('look');
    expect(names()).toHaveLength(before);
    expect(hidden.at(-1)).toEqual([]);
  } finally {
    company.near = company.hide = undefined;
  }
});
