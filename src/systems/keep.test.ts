import { beforeEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { QUIET_MS, resetInvites, useInviteStore } from '../state/invite-store';
import { gameClock } from '../state/clock-store';
import { keepAside, readKept, writeKept } from './keep';
import type { SaveStorage } from './save';

const memory = (): SaveStorage => {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
};
const schema = z.strictObject({ found: z.array(z.string()) });

test('kept things come back; damaged ones give the start value', () => {
  const s = memory();
  expect(readKept('a', schema, { found: [] }, s)).toEqual({ found: [] });
  expect(writeKept('a', { found: ['cassette'] }, s)).toBe(true);
  expect(readKept('a', schema, { found: [] }, s).found).toEqual(['cassette']);
  writeKept('a', { found: 3 }, s);
  expect(readKept('a', schema, { found: [] }, s)).toEqual({ found: [] });
  s.setItem('fast-lahore.keep.a.v1', '{');
  expect(readKept('a', schema, { found: [] }, s)).toEqual({ found: [] });
});

test('a game with friends sees nothing kept and changes nothing of it', () => {
  const page = memory();
  vi.stubGlobal('localStorage', page);
  try {
    const mine = { found: ['mine'] };
    const none = { found: [] };
    writeKept('examweek', mine);
    writeKept('fog-captions', mine);
    const back = keepAside();
    expect(readKept('examweek', schema, none)).toEqual(none);
    writeKept('examweek', { found: ['friends'] });
    writeKept('ghost-gate5-f', { found: ['friends'] });
    expect(readKept('examweek', schema, none).found).toEqual(['friends']);
    // A setting of the player is no result: it stays.
    expect(readKept('fog-captions', schema, none)).toEqual(mine);
    const next = keepAside();
    // The game before is thrown away only after the next one has begun.
    back();
    expect(readKept('examweek', schema, none)).toEqual(none);
    next();
    expect(readKept('examweek', schema, none)).toEqual(mine);
    expect(readKept('ghost-gate5-f', schema, none)).toEqual(none);
  } finally {
    vi.unstubAllGlobals();
  }
});

beforeEach(resetInvites);
test('one offer at a time, and an ignored one stays quiet for a while', () => {
  const accept = vi.fn();
  const rain = { id: 'rain', title: 'Rain', text: 'Dash?', accept };
  const { offer, dismiss } = useInviteStore.getState();
  expect(offer(rain, 0)).toBe(true);
  expect(offer({ ...rain, id: 'fog' }, 0)).toBe(false);
  dismiss();
  expect(offer(rain, QUIET_MS - 1)).toBe(false);
  expect(offer(rain, QUIET_MS)).toBe(true);
  useInviteStore.getState().accept();
  expect(accept).toHaveBeenCalledOnce();
  expect(useInviteStore.getState().invite).toBeUndefined();
});

test('nobody is called away at the time of Jummah, and the offer comes later', () => {
  const rain = { id: 'rain', title: 'Rain', text: 'Dash?', accept: vi.fn() };
  const { offer } = useInviteStore.getState();
  const { day, minutes } = gameClock;
  try {
    Object.assign(gameClock, { day: 4, minutes: 13 * 60 + 10 });
    expect(offer(rain, 0)).toBe(false);
    expect(useInviteStore.getState().invite).toBeUndefined();
    gameClock.minutes = 14 * 60;
    expect(offer(rain, 0)).toBe(true);
  } finally {
    Object.assign(gameClock, { day, minutes });
  }
});
