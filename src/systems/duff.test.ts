import { expect, test, vi } from 'vitest';
import { rhythmOf, useDuffStore } from '../state/duff-store';
import { beatsOf, lengthOf, RHYTHMS, STROKES } from './duff';
import {
  DUCKED,
  duckDuff,
  heldBy,
  holdDuff,
  duffLevel,
  onDuffLevel,
  onStopDuff,
  stopDuff,
} from './duff-control';

test('every rhythm is whole: inside its length, in time order, always the same', () => {
  expect(RHYTHMS.length).toBeGreaterThanOrEqual(3);
  expect(new Set(RHYTHMS.map((r) => r.id)).size).toBe(RHYTHMS.length);
  for (const r of RHYTHMS) {
    const bars = Object.values(r.bars);
    expect(new Set(bars.map((b) => b.length)).size).toBe(1);
    for (const bar of bars) expect(bar).toMatch(/^[DdTts.]+$/);
    // Every bar that is written down is played.
    expect(new Set(r.order)).toEqual(new Set(Object.keys(r.bars)));
    const beats = beatsOf(r);
    expect(beats).toEqual(beatsOf(r));
    const long = lengthOf(r);
    expect(long).toBeGreaterThan(20);
    expect(long).toBeLessThan(60);
    beats.forEach((b, i) => {
      expect(b.at).toBeGreaterThan(beats[i - 1]?.at ?? 0);
      expect(b.at).toBeLessThan(long);
      expect(STROKES).toContain(b.stroke);
      expect(b.force).toBeGreaterThan(0);
      expect(b.force).toBeLessThanOrEqual(1);
    });
  }
});

test('an unknown rhythm of another time is simply the first', () => {
  expect(rhythmOf('bulbs-on-the-street')).toBe(RHYTHMS[0]);
  useDuffStore.getState().play('chai-at-four');
  expect(useDuffStore.getState().rhythm).toBe(RHYTHMS[0]!.id);
  useDuffStore.getState().stop();
  expect(useDuffStore.getState().on).toBe(false);
});

test('softer for a talk, silent when held, and back again', () => {
  let changes = 0;
  const off = onDuffLevel(() => (changes += 1));
  const talk = duckDuff('dialogue');
  expect(duffLevel()).toBe(DUCKED);
  const quran = holdDuff('quran'),
    again = holdDuff('quran');
  expect(duffLevel()).toBe(0);
  expect(heldBy()).toBe('quran');
  quran();
  quran(); // releasing twice counts once
  expect(duffLevel()).toBe(0);
  again();
  expect(duffLevel()).toBe(DUCKED);
  talk();
  expect(duffLevel()).toBe(1);
  expect(changes).toBe(6);
  off();
});

test('stop reaches the player', () => {
  let stopped = 0;
  const off = onStopDuff(() => (stopped += 1));
  stopDuff();
  off();
  stopDuff();
  expect(stopped).toBe(1);
});

test('a rhythm that does not arrive says so and is off', async () => {
  // There is no sound machine in a unit test.
  useDuffStore.getState().play();
  await vi.waitFor(() => expect(useDuffStore.getState().busy).toBe(false));
  expect(useDuffStore.getState()).toMatchObject({ on: false, failed: true });
  // Asked again, or stopped, it is forgotten.
  useDuffStore.getState().stop();
  expect(useDuffStore.getState().failed).toBe(false);
});
