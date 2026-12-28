import type { Camera } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { driver } from '../../driving/hook';
import { SPECS } from '../../driving/specs';
import {
  gameInput,
  physicsRef,
  useMiniGameStore,
} from '../../state/minigame-store';
import type { Vec3 } from '../../systems/player-controller';
import { useRoomStore } from '../store';
import { Passengers } from './passengers';
import type { Rides } from './ride';

// The player beside a friend in his car, without pictures and physics: whatever
// happens to the car, nothing may hold the player at the end.

const room = vi.hoisted(() => ({
  free: () => true,
  open: () => true,
  floor: () => 0.05 as number | undefined,
}));
vi.mock('../../driving/api', () => ({
  surroundings: () => room,
  current: () => undefined,
  cabin: () => undefined,
}));
vi.mock('../../driving/camera', () => ({
  RideCamera: class {
    begin() {}
    update() {}
    fov() {}
  },
}));
vi.mock('../../driving/rider', async (real) => ({
  ...(await real<object>()),
  Rider: class {
    sit() {}
    show() {}
    along() {}
    dispose() {}
  },
}));

const motion = { x: 0, y: 0.05, z: 0, yaw: 0, ahead: 0 };
let feet: Vec3;
let there: boolean, leaving: boolean;
let friends: Passengers;
let ride: () => void;
const list: Parameters<Passengers['update']>[1] = [];

beforeEach(() => {
  Object.assign(motion, { x: 0, z: 0, ahead: 0 });
  Object.assign(room, { free: () => true, open: () => true });
  feet = [-1, 0.05, 2];
  there = true;
  leaving = false;
  useRoomStore.setState({ you: 'p2' });
  driver.rig = { setBody: () => {}, body: () => 0 } as never;
  physicsRef.current = {
    player: {
      feet: () => [...feet],
      yaw: () => 0,
      teleport: (to: Vec3) => {
        driver.friends?.drop();
        feet = [...to];
      },
    },
  } as never;
  const cabin = {
    spec: SPECS.sedan,
    motion,
    // A vehicle that is taken away is out of the scene as well (model.ts).
    model: {
      group: {
        get parent() {
          return there ? {} : null;
        },
      },
      body: {},
    },
  };
  friends = new Passengers(
    {
      cabin: () => (there ? cabin : undefined),
      leaving: () => leaving,
    } as unknown as Rides,
    {} as Camera,
  );
  const enter = friends as unknown as { enter(peer: object): void };
  ride = () => enter.enter({ id: 'p1', name: 'Ali', look: {} });
});
afterEach(() => {
  friends.dispose();
  expect(driver.seat).toBeUndefined();
  useMiniGameStore.setState({ active: undefined });
  physicsRef.current = undefined as never;
  driver.rig = undefined;
});

const run = (seconds: number, until = () => false) => {
  for (let t = 0; t < seconds && !until(); t += 1 / 60)
    friends.update(1 / 60, list);
};
const press = () => {
  gameInput.down('KeyE');
  gameInput.up('KeyE');
};
const sits = () => driver.seat?.walks === false;
/** Not in the body of the car. */
const outside = () =>
  Math.abs(feet[0] - motion.x) > SPECS.sedan.half[0] ||
  Math.abs(feet[2] - motion.z) > SPECS.sedan.half[1];

it('walks to the door, sits, and stands beside the car again', () => {
  ride();
  run(0.3);
  expect(driver.seat?.walks).toBe(true);
  run(8, sits);
  expect(sits()).toBe(true);
  run(3);
  press();
  run(6, () => !driver.seat);
  expect(driver.seat).toBeUndefined();
  expect(outside()).toBe(true);
});

it('a car that drives on while one gets out, with walls all round, lets go of him', () => {
  ride();
  run(8, sits);
  run(3);
  press();
  run(0.3);
  expect(driver.seat?.out).toBeDefined();
  motion.x = 1;
  Object.assign(room, { free: () => false, open: () => false });
  run(3, () => !driver.seat);
  run(0.1);
  expect(driver.seat).toBeUndefined();
});

it('a car that drives on while one gets out: he stands beside it where it is now', () => {
  ride();
  run(8, sits);
  run(3);
  press();
  run(0.3);
  motion.x = 6;
  run(5, () => !driver.seat);
  expect(outside()).toBe(true);
  expect(Math.abs(feet[0] - 6)).toBeLessThan(3);
});

it('the driver leaves the room: on foot at once, never held', () => {
  for (const after of [0.3, 8]) {
    there = true;
    ride();
    run(after);
    there = false;
    run(0.1);
    expect(driver.seat).toBeUndefined();
    if (after > 1) expect(outside()).toBe(true);
  }
});

it('the driver gets out: the friend does the same', () => {
  ride();
  run(8, sits);
  run(3);
  leaving = true;
  run(6, () => !driver.seat);
  expect(driver.seat).toBeUndefined();
  expect(outside()).toBe(true);
});

it('the car drives off while one walks to it: he stays where he is', () => {
  ride();
  run(0.3);
  motion.ahead = 6;
  run(0.1);
  expect(driver.seat).toBeUndefined();
});

it('a game that begins lets go of the player', () => {
  for (const after of [0.3, 8]) {
    ride();
    run(after);
    useMiniGameStore.setState({ active: { id: 'cricket' } as never });
    run(0.1);
    expect(driver.seat).toBeUndefined();
    useMiniGameStore.setState({ active: undefined });
  }
});
