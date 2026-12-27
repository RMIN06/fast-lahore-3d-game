import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useAppStore } from './app-store';
import { useConductStore } from './conduct-store';
import { driveEvents } from '../driving/events';
import { useDriveStore } from '../driving/store';
import { loadedCampus } from '../world/campus';
import { usePlayerStore } from './player-store';
import {
  accidentHandler,
  accidentIn,
  blastHurt,
  crashHurt,
  guard,
  hurtByDriving,
  Meter,
  onHurt,
  recover,
  SAFE_MS,
  sideOf,
  useHealthStore,
} from './health-store';

const hurt = (amount: number, by: 'crash' | 'blast' = 'crash') =>
  useHealthStore.getState().hurt({ amount, by });
const now = () => useHealthStore.getState();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] });
  now().wake();
});
afterEach(() => {
  vi.useRealTimers();
  useAppStore.setState({ overlay: null });
  useConductStore.setState({ wasted: false });
});

test('a hit counts, the next one only after a moment, a blast always', () => {
  expect(hurt(20)).toBe('taken');
  expect(hurt(20)).toBe('safe');
  expect(hurt(20, 'blast')).toBe('taken');
  vi.advanceTimersByTime(SAFE_MS + 1);
  expect(hurt(20)).toBe('taken');
  expect(now().health).toBe(40);
  now().heal(500);
  expect(now().health).toBe(100);
});

test('down is set once and nothing changes until one wakes', () => {
  const progress = useConductStore.getState().progress;
  expect(hurt(150, 'blast')).toBe('taken');
  expect(now()).toMatchObject({ health: 0, down: 'blast' });
  expect(hurt(5, 'blast')).toBe('safe');
  now().heal(30);
  expect(now().health).toBe(0);
  now().wake();
  expect(now()).toMatchObject({ health: 100, down: undefined });
  expect(useConductStore.getState().progress).toBe(progress);
});

test('guards stop a hit, listeners hear only those that count', () => {
  const heard = vi.fn();
  const offs = [guard(() => true), onHurt(heard)];
  expect(hurt(20)).toBe('dodged');
  expect(heard).not.toHaveBeenCalled();
  offs[0]!();
  expect(hurt(20)).toBe('taken');
  offs[1]!();
  hurt(20, 'blast');
  expect(heard).toHaveBeenCalledTimes(1);
});

test('nobody is hurt behind a menu or WASTED', () => {
  useAppStore.setState({ overlay: 'phone' });
  expect(hurt(20, 'blast')).toBe('safe');
  useAppStore.setState({ overlay: null });
  useConductStore.setState({ wasted: true });
  expect(hurt(20, 'blast')).toBe('safe');
});

test('a game may take the accident over; the meter of an opponent', () => {
  const mine = () => undefined;
  const off = accidentIn(mine);
  expect(accidentHandler()).toBe(mine);
  off();
  expect(accidentHandler()).toBeUndefined();
  const m = new Meter(50);
  expect(m.hurt(30)).toBe(false);
  m.heal(5);
  expect(m.hurt(30)).toBe(true);
  expect(m.hurt(30)).toBe(false);
  expect(m.value).toBe(0);
});

test('health comes back slowly after six seconds without a hit', () => {
  hurt(50);
  for (let i = 0; i < 30; i += 1) recover(0.2);
  expect(now().health).toBeLessThanOrEqual(51);
  for (let i = 0; i < 10; i += 1) recover(0.2);
  expect(now().health).toBeGreaterThan(58);
  hurt(1, 'blast');
  const { health } = now();
  recover(1);
  expect(now().health).toBe(health);
});

test('a fire hurts in every picture and protects from nothing', () => {
  for (let i = 0; i < 60; i += 1)
    expect(now().hurt({ amount: 0.1, by: 'fire' })).toBe('taken');
  expect(now().health).toBeCloseTo(94);
  expect(hurt(10)).toBe('taken');
});

test('nobody is hurt where people pray', () => {
  const masjid = loadedCampus.campus.areas.find(
    (a) => a.kind === 'prayer' || a.kind === 'masjid',
  )!.polygon!;
  const before = usePlayerStore.getState().position;
  const x = masjid.reduce((n, p) => n + p[0], 0) / masjid.length,
    z = masjid.reduce((n, p) => n + p[1], 0) / masjid.length;
  usePlayerStore.setState({ position: [x, 0, z] });
  expect(hurt(20, 'blast')).toBe('safe');
  usePlayerStore.setState({ position: before });
});

test('crashes and blasts: what they cost', () => {
  expect([5, 8, 12].map((v) => crashHurt(v, false))).toEqual([0, 0, 16]);
  expect([5, 12].map((v) => crashHurt(v, true))).toEqual([0, 42]);
  expect([0, 2, 9, 30].map(blastHurt)).toEqual([80, 80, 0, 0]);
  expect(blastHurt(5.5)).toBeCloseTo(40);

  const off = hurtByDriving();
  usePlayerStore.setState({ position: [100, 0, 100] });
  const crash = (what: 'wall' | 'bush', driven = true) =>
    driveEvents.crash({
      ...{ vehicle: 'a', driven, speed: 13, what },
      ...{ x: 101, y: 0, z: 100, nx: -1, nz: 0 },
    });
  crash('wall');
  expect(now().health).toBe(100);
  useDriveStore.setState({ on: true, kind: 'sedan' });
  crash('bush');
  crash('wall', false);
  expect(now().health).toBe(100);
  crash('wall');
  expect(now().health).toBe(80);
  const at = { y: 0, z: 100, radius: 9, vehicle: 'a' };
  // Another car beside the own one.
  driveEvents.blast({ ...at, x: 107 });
  expect(now().health).toBeCloseTo(80 - blastHurt(7));
  driveEvents.blast({ ...at, x: 100 });
  expect(now().down).toBe('blast');
  off();
  useDriveStore.setState({ on: false, kind: undefined });
  now().wake();
  driveEvents.blast({ ...at, x: 100 });
  expect(now().health).toBe(100);
});

test('the side a hit comes from', () => {
  const at = [0, 0, 0] as const;
  // Yaw 0 looks north (−z), east is on the right.
  expect(sideOf([0, -3], at, 0)).toBe('front');
  expect(sideOf([0, 3], at, 0)).toBe('back');
  expect(sideOf([3, 0], at, 0)).toBe('right');
  expect(sideOf([-3, 0], at, 0)).toBe('left');
  // Turned to the left: west is in front now.
  expect(sideOf([-3, 0], at, Math.PI / 2)).toBe('front');
  expect(sideOf([0, -3], at, Math.PI / 2)).toBe('right');
  expect(sideOf([0, 0], at, 1)).toBe('all');
});
