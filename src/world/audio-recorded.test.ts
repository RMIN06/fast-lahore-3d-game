import { statSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Buf } from './audio-dsp';
import { GROUPS, namesOf, recipeOf } from './audio-library';
import { closed, fromTheHit, ready } from './audio-cut';
import { PACKS } from './audio-recorded';
import { SHARPER } from './sound-calm.limits';

const RATE = 48000;
const packs = Object.entries(PACKS);
const sounds = packs.flatMap(([group, pack]) =>
  Object.entries(pack.sounds).map(([name, sound]) => ({ group, name, sound })),
);
const buf = (n: number, f: (i: number) => number) =>
  Float32Array.from({ length: n }, (_, i) => f(i)) as Buf;

describe('the sheet of the recordings', () => {
  test('every recording takes the place of a sound of its group', () => {
    expect(sounds.length).toBeGreaterThan(60);
    for (const { group, name, sound } of sounds) {
      expect(GROUPS, group).toContain(group);
      expect(namesOf(group as (typeof GROUPS)[number]), group).toContain(name);
      expect(Boolean(sound.loop), name).toBe(Boolean(recipeOf(name)!.loop));
      expect(sound.takes.length, name).toBeGreaterThan(0);
    }
  });

  test('every take lies inside its file', () => {
    for (const [group, pack] of packs) {
      const size = statSync(`public/${pack.file}`).size;
      for (const { takes } of Object.values(pack.sounds))
        for (const [from, bytes] of takes) {
          expect(bytes, group).toBeGreaterThan(200);
          expect(from + bytes, group).toBeLessThanOrEqual(size);
        }
    }
  });

  test('what is heard again and again has several takes', () => {
    for (const { name, sound } of sounds)
      if (!sound.loop) expect(sound.takes.length, name).toBeGreaterThan(1);
  });

  // The owner's rule of 27 December, as in sound-calm.test.ts.
  test('nothing recorded is sharper than a computed sound may be', () => {
    const over = sounds
      .map(({ name, sound }) => ({
        name,
        is: recipeOf(name)!.lufs + sound.sharp,
        most: SHARPER[name]?.[0] ?? (sound.loop ? -34 : -25),
      }))
      .filter(({ is, most }) => is > most);
    expect(over).toEqual([]);
  });
});

describe('a take is made ready', () => {
  test('the silence of the decoder goes, the hit stays', () => {
    const at = 900;
    const x = buf(4800, (i) => (i < at ? 0 : Math.exp(-(i - at) / 300)));
    const [y] = fromTheHit([x], RATE);
    const top = y!.indexOf(Math.max(...y!));
    expect(top / RATE).toBeLessThan(0.001);
    expect(y![top]).toBeCloseTo(1, 3);
  });

  test('both sides of a stereo sound are cut at the same place', () => {
    const one = buf(4800, (i) => (i < 500 ? 0 : 0.5)),
      two = buf(4800, (i) => (i < 700 ? 0 : 0.5));
    const [a, b] = fromTheHit([one, two], RATE);
    expect(a!.length).toBe(b!.length);
    expect(b!.findIndex((v) => v > 0.4) - a!.findIndex((v) => v > 0.4)).toBe(
      200,
    );
  });

  test('a loop has no seam', () => {
    const x = buf(RATE * 3, (i) => Math.sin((2 * Math.PI * 100 * i) / RATE));
    const [y] = closed([x], RATE, 1);
    expect(y!.length).toBe(RATE * 2);
    const step = Math.abs(y![0]! - y![y!.length - 1]!);
    expect(step).toBeLessThan(0.03);
    // As loud where the ends lie over each other as anywhere else.
    expect(Math.max(...y!)).toBeLessThan(1.01);
  });

  test('it comes to the level of the library and never above full', () => {
    const x = buf(RATE, (i) => 0.2 * Math.sin((2 * Math.PI * 500 * i) / RATE));
    const quiet = ready([x], RATE, { loop: 0.2 }, -17, -30)[0]!;
    expect(Math.max(...quiet)).toBeCloseTo(0.2 * 10 ** (-13 / 20), 2);
    const loud = ready([x], RATE, { loop: 0.2 }, -17, 10)[0]!;
    expect(Math.max(...loud)).toBeLessThanOrEqual(1);
  });
});
