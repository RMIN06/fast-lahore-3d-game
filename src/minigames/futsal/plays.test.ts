import { describe, expect, test } from 'vitest';
import * as F from '../sports/motion-futsal';
import { OURS, THEIRS, gifted, sideOf } from './cast';
import { feedback } from './events';
import type { FutsalEvent, Who } from './events';
import { KICKS, POWER, falls, passFor, shotFor, verdictOf } from './plays';
import { SKILLS } from './think';

const you: Who = { name: 'You', team: 0, you: true, keeper: false };
const hamza: Who = { name: 'Hamza', team: 1, you: false, keeper: false };

describe('which kick', () => {
  test('the height of the ball chooses head, volley or foot', () => {
    expect(shotFor(1.6, 0.5, 8, 0)).toBe('header');
    expect(shotFor(0.7, 0.5, 8, 0)).toBe('volley');
    expect(shotFor(0.1, 0.1, 6, 0)).toBe('poke');
    expect(shotFor(0.1, 0.5, 6, 0.2)).toBe('placed');
    expect(shotFor(0.1, 0.7, 12, 0.2)).toBe('laces');
  });
  test('a pass goes with the heel, over somebody, or along the ground', () => {
    expect(passFor(0.1, Math.PI, 5, false, 0.9)).toBe('heel');
    expect(passFor(0.1, 0, 7, true, 0.9)).toBe('chip');
    expect(passFor(0.1, 0, 7, false, 0.9)).toBe('inside');
    expect(passFor(0.1, 1, 7, false, 0.1)).toBe('outside');
    expect(passFor(1.5, 0, 7, false, 0.1)).toBe('header');
  });
  test('every kick has a movement for both feet, and they differ', () => {
    for (const [how, [right, left]] of Object.entries(KICKS)) {
      expect(right.contact, how).toBeGreaterThan(0);
      if (how !== 'header') expect(right, how).not.toBe(left);
    }
  });
});

describe('power', () => {
  test('green is perfect, red goes over, and hard is stricter than easy', () => {
    for (const level of ['easy', 'normal', 'hard'] as const) {
      const { green, over } = POWER[level];
      expect(verdictOf((green[0] + green[1]) / 2, level)).toBe('perfect');
      expect(verdictOf(over + 0.01, level)).toBe('over');
      expect(verdictOf((green[1] + over) / 2, level)).toBe('hard');
      expect(verdictOf(0.05, level)).toBe('soft');
    }
    const wide = (l: 'easy' | 'hard') => POWER[l].green[1] - POWER[l].green[0];
    expect(wide('easy')).toBeGreaterThan(wide('hard'));
  });
});

describe('feint', () => {
  test('works close in front of somebody, less often again and on hard', () => {
    expect(falls(1.5, 1, 'normal', 0, 0.5)).toBe(true);
    expect(falls(5, 1, 'easy', 0, 0)).toBe(false);
    expect(falls(1.5, -1, 'easy', 0, 0)).toBe(false);
    const share = (level: 'easy' | 'hard', again: number) => {
      let n = 0;
      for (let i = 0; i < 100; i += 1)
        if (falls(1.5, 1, level, again, i / 100)) n += 1;
      return n;
    };
    expect(share('easy', 0)).toBeGreaterThan(share('hard', 0));
    expect(share('easy', 0)).toBeGreaterThan(share('easy', 3));
  });
});

describe('the players', () => {
  test('names are different and each opponent has a note', () => {
    const all = [...OURS, ...THEIRS].map((p) => p.name);
    expect(new Set(all).size).toBe(all.length);
    for (const p of THEIRS) expect(p.note).not.toBe('');
    expect(sideOf(0, 3)).toHaveLength(2);
    expect(sideOf(1, 5)).toHaveLength(5);
  });
  test('a gift changes a copy, never the level itself', () => {
    const before = { ...SKILLS.normal };
    const fast = gifted(SKILLS.normal, THEIRS[1]);
    expect(fast.run).toBeGreaterThan(SKILLS.normal.run);
    expect(SKILLS.normal).toEqual(before);
  });
});

describe('words', () => {
  test('about you: two to five words; about others only what matters', () => {
    const events: FutsalEvent[] = [
      { type: 'shot', by: you, how: 'laces', metres: 9, verdict: 'perfect' },
      { type: 'shot', by: you, how: 'laces', metres: 9, verdict: 'over' },
      { type: 'tackle', by: you, from: hamza, slide: true },
      { type: 'tackle', by: hamza, from: you, slide: false },
      { type: 'missed-tackle', by: you, verdict: 'early' },
      { type: 'feint', by: you, past: hamza },
      { type: 'foul', by: you, on: hamza },
      { type: 'miss', by: you, way: 'over' },
    ];
    for (const e of events) {
      const said = feedback(e);
      expect(said, e.type).toBeDefined();
      expect(said!.word.split(' ').length).toBeLessThanOrEqual(6);
    }
    expect(
      feedback({
        type: 'shot',
        by: hamza,
        how: 'laces',
        metres: 9,
        verdict: 'none',
      }),
    ).toBeUndefined();
  });
  test('the same movement never comes twice in a row', () => {
    const v = new F.Variants(() => 0.1);
    const list = [F.LEAP, F.KNEE_SLIDE, F.POINT_PASSER];
    let last: unknown;
    for (let i = 0; i < 20; i += 1) {
      const next = v.pick('joy', list);
      expect(next).not.toBe(last);
      last = next;
    }
  });
});
