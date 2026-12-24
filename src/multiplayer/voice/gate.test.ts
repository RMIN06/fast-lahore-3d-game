import { expect, test } from 'vitest';
import { Gate, HOLD_FRAMES, OPEN_AT } from './gate';

const sound = (level: number) =>
  Float32Array.from({ length: 960 }, (_, i) => (i % 2 ? level : -level));

test('silence and a quiet room send nothing', () => {
  const gate = new Gate();
  for (let i = 0; i < 100; i += 1) {
    expect(gate.open(sound(0))).toBe(false);
    expect(gate.open(sound(OPEN_AT / 2))).toBe(false);
  }
});

test('a voice opens it at once; it stays open through the gaps of speech', () => {
  const gate = new Gate();
  expect(gate.open(sound(0.1))).toBe(true);
  for (let i = 0; i < HOLD_FRAMES; i += 1)
    expect(gate.open(sound(0))).toBe(true);
  expect(gate.open(sound(0))).toBe(false);
  expect(gate.open(sound(0.1))).toBe(true);
});
