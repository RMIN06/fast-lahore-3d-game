import { beforeEach, expect, it, vi } from 'vitest';
import { Drive } from './drive';
import { SPECS } from './specs';

// Two friends press E at the same car: each computer hears of the other one a
// moment later, and both must come to the same end.

const at = { x: 3, y: 0.05, z: 4 };
const car = { spec: SPECS.sedan, home: 'yard:1', motion: { ...at } };
let drive: {
  fleet: { real: (typeof car)[]; parked: never[] };
  left: Set<unknown>;
  vehicle: typeof car | undefined;
  phase: string;
  seat: { at: number[]; yaw: number };
  finish: ReturnType<typeof vi.fn>;
  leave: ReturnType<typeof vi.fn>;
  takeOut: ReturnType<typeof vi.fn>;
};
beforeEach(() => {
  drive = {
    fleet: { real: [car], parked: [] },
    left: new Set(),
    vehicle: car,
    phase: 'walk',
    seat: { at: [1, 0, 1], yaw: 0 },
    finish: vi.fn(),
    leave: vi.fn(),
    takeOut: vi.fn(),
  };
});
const friendSits = (first: boolean) =>
  Drive.prototype.takeAlong.call(
    drive as never,
    'sedan',
    [at.x, at.y, at.z],
    first,
  );

it('whoever still walks to it stays on foot where he is', () => {
  expect(friendSits(false)).toEqual({ home: 'yard:1' });
  expect(drive.finish).toHaveBeenCalledWith([1, 0, 1], 0);
  expect(drive.takeOut).toHaveBeenCalledWith(car);
});

it('both sit: the first of the room keeps it, the other one gets out', () => {
  drive.phase = 'in';
  expect(friendSits(false)).toBeUndefined();
  expect(drive.leave).not.toHaveBeenCalled();
  expect(drive.takeOut).not.toHaveBeenCalled();
  expect(friendSits(true)).toEqual({ home: 'yard:1' });
  expect(drive.leave).toHaveBeenCalledWith(true);
});

it('a car of a game is never taken', () => {
  drive.vehicle = undefined;
  drive.fleet.real = [{ ...car, home: undefined as never }];
  expect(friendSits(true)).toBeUndefined();
});
