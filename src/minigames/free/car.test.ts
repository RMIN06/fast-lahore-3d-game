import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const at = { id: 'car:1', position: [3, 0, 4] };
const drive = vi.hoisted(() => ({
  now: undefined as unknown,
  calls: [] as string[],
  people: 0,
}));
vi.mock('../../driving/api', () => ({
  current: () => drive.now,
  letDrive: (on: boolean, o: { key?: boolean } = {}) =>
    drive.calls.push(`let ${on} ${o.key ?? true}`),
  leave: () => {
    drive.calls.push('leave');
    drive.now = undefined;
  },
  home: (id: string) => drive.calls.push(`home ${id}`),
  alsoPeople: () => {
    drive.people += 1;
    return () => (drive.people -= 1);
  },
}));

import { accidentHandler } from '../../state/health-store';
import { useTaskStore } from '../../state/task-store';
import { carFor } from './car';

const look = (id: string, use = () => void (drive.now = at)) =>
  useTaskStore.setState({
    focus: {
      id,
      type: 'fixture',
      position: [0, 0, 0],
      height: 1,
      label: 'Car',
      verb: 'Drive',
      use,
    },
  });

beforeEach(() => {
  drive.now = undefined;
  drive.calls.length = 0;
  look('drive:yard:7');
});
afterEach(() => useTaskStore.setState({ focus: undefined }));

describe('a car in a small game', () => {
  test('E gets in only while driving is open and nothing else wants E', () => {
    const car = carFor();
    expect(car.take()).toBe(false);
    car.update(true, false);
    expect(car.offer()).toBeUndefined();
    expect(car.take()).toBe(false);
    car.update(true);
    expect(car.offer()).toBe('drive');
    expect(car.take()).toBe(true);
    expect(car.riding).toBe(true);
    expect(car.last).toEqual([3, 4]);
    // At the wheel E belongs to the vehicle.
    expect(car.take()).toBe(false);
  });
  test('something else before the eyes is no car', () => {
    const car = carFor();
    car.update(true);
    look('door:3');
    expect(car.offer()).toBeUndefined();
    expect(car.take()).toBe(false);
    expect(drive.now).toBeUndefined();
  });
  test('a step without driving puts the driver out', () => {
    const car = carFor();
    car.update(true);
    car.take();
    car.update(false);
    expect(drive.calls).toContain('leave');
    expect(car.riding).toBe(false);
    // Where it stands is still known, until the game forgets it.
    expect(car.last).toEqual([3, 4]);
    car.forget();
    expect(car.last).toBeUndefined();
  });
  test('a car used before the game goes back to its parking place too', () => {
    const car = carFor();
    car.update(true);
    // Its name is another one since somebody drove it in free play.
    look('drive:real:3', () => void (drive.now = { ...at, home: 'yard:9' }));
    expect(car.take()).toBe(true);
    car.dispose();
    expect(drive.calls).toContain('home yard:9');
  });
  test('leaving the game leaves nothing behind', () => {
    const accident = () => {};
    const car = carFor({ people: () => [], accident });
    expect(drive.people).toBe(1);
    expect(accidentHandler()).toBe(accident);
    car.update(true);
    car.take();
    car.dispose();
    expect(drive.calls.slice(-3)).toEqual([
      'leave',
      'home yard:7',
      'let false true',
    ]);
    expect(drive.people).toBe(0);
    expect(accidentHandler()).toBeUndefined();
  });
});
