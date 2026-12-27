import { expect, test } from 'vitest';
import { motionOf } from './gait';

test('legs follow the ground that is covered, not the word that was sent', () => {
  expect(motionOf('walk', 1.4)).toBe('walk');
  expect(motionOf('walk', 4)).toBe('run');
  // The line is gone in the middle of a step.
  expect(motionOf('run', 0)).toBe('idle');
  expect(motionOf('idle', 1.4)).toBe('walk');
});

test('jumping, sitting and strokes are as sent', () => {
  for (const s of ['jump', 'sit', 'kick', 'swing'] as const)
    expect(motionOf(s, 2)).toBe(s);
});

test('somebody who prays stands for the clips', () => {
  expect(motionOf('pray', 0)).toBe('idle');
});
