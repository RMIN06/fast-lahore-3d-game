import { describe, expect, test } from 'vitest';
import {
  Habit,
  best,
  comesBack,
  judge,
  qualityOf,
  stretchOf,
} from './racket-tactics';
import type { Choice, Rival, Row } from './racket-tactics';

const choice = (more: Partial<Choice> = {}): Choice => ({
  stroke: 'clear',
  name: 'Clear',
  need: 0.2,
  // As the lift of badminton.
  attack: 0.2,
  to: 5.3,
  time: 1.28,
  brings: 'high',
  ...more,
});
const rival: Rival = { a: 4, b: 0, run: 4.5, reach: 1.2, skill: 0.95 };

describe('timing', () => {
  test('quality falls from the right moment to the edge of the window', () => {
    expect(qualityOf(0, 0.2)).toBe(1);
    expect(qualityOf(0.1, 0.2)).toBeCloseTo(0.5);
    expect(qualityOf(-0.1, 0.2)).toBeCloseTo(0.5);
    expect(qualityOf(0.4, 0.2)).toBe(0);
  });
  test('a well timed stroke is good whatever the luck', () => {
    for (const luck of [0, 0.5, 0.99])
      expect(judge(choice(), 0.9, 0, 0.5, luck)).toBe('good');
  });
  test('a low shuttle cannot be smashed, however well it is met', () => {
    expect(judge(choice({ need: 2 }), 1, 0, 0, 0.5)).toBe('net');
  });
  test('a hard stroke needs better timing than a safe one', () => {
    const smash = choice({ need: 0.6 });
    expect(judge(smash, 0.3, 0.1, 0, 0.9)).toBe('net');
    expect(judge(choice(), 0.45, 0.1, 0, 0.9)).toBe('good');
  });
  test('close to the line and badly met goes out', () => {
    expect(judge(choice(), 0.38, -0.1, 1, 0.9)).toBe('out');
    expect(judge(choice(), 0.38, -0.1, 0.4, 0.9)).toBe('good');
  });
});

describe('getting there', () => {
  test('near is easy, far and fast is not', () => {
    expect(stretchOf(1, 0.6, 4.5, 1.2)).toBe(0);
    expect(stretchOf(4, 0.7, 4.5, 1.2)).toBeGreaterThan(0.7);
    expect(stretchOf(4, 1.6, 4.5, 1.2)).toBeLessThan(0.2);
  });
  test('it comes back less often from a hard stroke or a long way', () => {
    const base = {
      skill: 0.95,
      attack: 0.3,
      quality: 0.8,
      stretch: 0,
      known: 0,
    };
    const chance = comesBack(base);
    expect(comesBack({ ...base, attack: 0.9 })).toBeLessThan(chance);
    expect(comesBack({ ...base, stretch: 0.8 })).toBeLessThan(chance);
    expect(comesBack({ ...base, skill: 0.8 })).toBeLessThan(chance);
  });
  test('the same trick again and again stops working', () => {
    const habit = new Habit();
    habit.add('drop');
    expect(habit.known('drop')).toBe(0);
    habit.add('drop');
    habit.add('drop');
    const known = habit.known('drop');
    expect(known).toBeGreaterThan(0.5);
    expect(habit.known('clear')).toBe(0);
    const base = { skill: 0.9, attack: 0.5, quality: 0.8, stretch: 0.3 };
    expect(comesBack({ ...base, known })).toBeGreaterThan(
      comesBack({ ...base, known: 0 }),
    );
    for (let i = 0; i < 5; i += 1) habit.add('clear');
    expect(habit.known('drop')).toBe(0);
  });
});

describe('the clever stroke', () => {
  const row: Row = {
    left: choice(),
    right: choice({
      stroke: 'smash',
      need: 0.4,
      attack: 0.85,
      to: 3.6,
      time: 0.6,
      brings: 'body',
    }),
    soft: choice({
      stroke: 'drop',
      need: 0.24,
      attack: 0.4,
      to: 1.4,
      time: 0.95,
      brings: 'low',
    }),
  };
  test('a high one is smashed', () => {
    expect(best(row, rival, 0.8, 1.6, new Habit())).toBe('right');
  });
  test('never something that is sure to fail', () => {
    const low = { ...row, right: choice({ need: 2, attack: 1 }) };
    expect(best(low, rival, 0.9, 1.6, new Habit())).not.toBe('right');
  });
  test('somebody at the back is played short, somebody at the net long', () => {
    const soft = { ...row, right: choice({ need: 2 }) };
    expect(best(soft, { ...rival, a: 5.2 }, 0.8, 1.6, new Habit())).toBe(
      'soft',
    );
    expect(best(soft, { ...rival, a: 1 }, 0.8, 1.6, new Habit())).toBe('left');
  });
  test('a style moves the choice', () => {
    expect(best(row, rival, 0.8, 1.6, new Habit(), { soft: 1 })).toBe('soft');
  });
});
