import { describe, expect, test } from 'vitest';
import { SOUNDS } from '../systems/audio-events';
import { loudness, peakOf } from './audio-dsp';
import {
  BALLS,
  FLOORS,
  GROUPS,
  isLoop,
  namesOf,
  recipeOf,
  render,
  renderSpace,
  SOUND_NAMES,
  SPACES,
  SURFACES,
} from './audio-library';

// Nobody can listen in a unit test, so the sounds are measured: right loudness,
// no clicks at the ends, no seam in the loops, every take different.

const RATE = 24000; // half the usual rate: twice as quick, same rules
const steps = (x: Float32Array) => {
  const d: number[] = [];
  for (let i = 1; i < x.length; i += 7) d.push(Math.abs(x[i]! - x[i - 1]!));
  return d.sort((a, b) => a - b);
};

test('everything the game can ask for exists, in exactly one group', () => {
  for (const id of Object.keys(SOUNDS))
    if (id !== 'ball-bounce') expect(recipeOf(id), id).toBeDefined();
  for (const b of BALLS)
    for (const f of FLOORS)
      expect(recipeOf(`bounce-${b}-${f}`), `${b} on ${f}`).toBeDefined();
  for (const s of SURFACES)
    for (const how of ['step', 'run'])
      expect(recipeOf(`${how}-${s}`), `${how} ${s}`).toBeDefined();
  const grouped = GROUPS.flatMap((g) => namesOf(g));
  expect([...grouped].sort()).toEqual([...SOUND_NAMES].sort());
});

describe('single sounds', () => {
  test.each(SOUND_NAMES.filter((n) => !isLoop(n)))('%s', (name) => {
    const { channels, rate } = render(name, 0, RATE);
    const recipe = recipeOf(name)!;
    const peak = peakOf(channels);
    expect(channels.every((c) => c.every(Number.isFinite))).toBe(true);
    expect(peak).toBeLessThanOrEqual(1);
    for (const c of channels) {
      // Starts and ends at silence: no click.
      expect(Math.abs(c[0]!)).toBeLessThan(peak * 0.02 + 1e-4);
      expect(Math.abs(c.at(-1)!)).toBeLessThan(peak * 0.01 + 1e-4);
    }
    // Very short, sharp hits may stay a little under their level.
    const off = loudness(channels, rate) - recipe.lufs;
    expect(off).toBeGreaterThan(-3);
    expect(off).toBeLessThan(1);
  });
});

describe('loops', () => {
  test.each(SOUND_NAMES.filter(isLoop))('%s has no seam', (name) => {
    const { channels, rate } = render(name, 0, RATE);
    expect(channels[0]!.length / rate).toBeGreaterThan(5); // no short, obvious loop
    for (const c of channels) {
      expect(c.every(Number.isFinite)).toBe(true);
      const usual = steps(c);
      const high = usual[Math.floor(usual.length * 0.995)]!;
      expect(Math.abs(c[0]! - c.at(-1)!)).toBeLessThan(high * 2 + 1e-5);
    }
    expect(
      Math.abs(loudness(channels, rate, true) - recipeOf(name)!.lufs),
    ).toBeLessThan(1);
  });
});

test('takes differ, and rendering twice gives the same sound', () => {
  const [a, b, again] = [0, 1, 0].map(
    (take) => render('step-grass', take, RATE).channels[0]!,
  );
  expect(a).toEqual(again);
  expect(a).not.toEqual(b);
});

test('echoes die away and stay under the direct sound', () => {
  for (const space of SPACES) {
    const { channels } = renderSpace(space, RATE);
    expect(channels).toHaveLength(2);
    for (const c of channels) {
      const energy = (from: number, to: number) =>
        c
          .subarray(Math.floor(c.length * from), Math.floor(c.length * to))
          .reduce((s, v) => s + v * v, 0);
      expect(energy(0, 1)).toBeLessThan(1);
      expect(energy(0.8, 1)).toBeLessThan(energy(0, 0.2) * 0.02);
    }
  }
});
