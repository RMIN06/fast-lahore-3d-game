import { describe, expect, test } from 'vitest';
import { capsOf, rowsOf } from '../../ui/keys-parse';
import { zoneFor } from './duel-rules';
import * as keys from './keys';
import type { Keys } from './keys';
import { callOf, verdictOf } from './timing';

describe('the moment you let go', () => {
  const zone = zoneFor('jumper', 5, 0, 1.75);
  test('says early, right and late', () => {
    expect(verdictOf(0.2, zone).word).toMatch(/early: hold longer/);
    expect(verdictOf(0.55, zone).word).toBe('A little too early');
    expect(verdictOf(0.7, zone)).toEqual({
      word: 'Perfect timing',
      mark: 'good',
    });
    expect(verdictOf(0.85, zone).word).toBe('A little too late');
    expect(verdictOf(1, zone).word).toMatch(/late: let go sooner/);
  });
  test('says when, while the button is down', () => {
    expect(callOf(0.3, zone).word).toBe('Let go in the green');
    expect(callOf(0.7, zone).mark).toBe('now');
    expect(callOf(0.95, zone).word).toBe('Too late');
  });
  test('nothing is green when you look away', () => {
    const away = { green: [1, 0], fair: [1, 0] } as const;
    expect(callOf(0.5, away).word).toBe('Aim at the ring');
    expect(verdictOf(0.5, away).word).toBe('Aim at the ring');
  });
});

describe('the keys on the sign', () => {
  const { ATTACK, SHOOTS, CLEAR, GUARD, LOOSE, SKIP, AIM, POWER } = keys;
  test.each(
    Object.entries({ ATTACK, SHOOTS, CLEAR, GUARD, LOOSE, SKIP, AIM, POWER }),
  )('%s: real keys, few words', (_, list: Keys) => {
    expect(list.length).toBeLessThanOrEqual(6);
    for (const [key, does] of list) {
      expect(capsOf(key).caps.every((c) => c.cap.codes.length > 0)).toBe(true);
      expect(does.split(' ').length).toBeLessThanOrEqual(4);
    }
  });
  test('the mouse line stays the same line while you shoot', () => {
    expect(rowsOf(SHOOTS).map((r) => r.id)).toEqual(
      rowsOf(ATTACK).map((r) => r.id),
    );
  });
});
