import { describe, expect, test } from 'vitest';
import { buf, run, biquad, seeded } from '../world/audio-dsp';
import type { Buf } from '../world/audio-dsp';
import { render } from '../world/audio-library';
import { company, laugh, laugher, plan } from './laugh-voice';
import type { LaughKind } from './laugh-voice';

// Nobody can listen in a test. What makes a laugh sound like a person can be
// counted: 4 to 5 "ha" a second, never in time, falling, with breath between.

const KINDS: readonly LaughKind[] = ['giggle', 'snort', 'chuckle', 'open'];
const RATE = 24000;
const mean = (x: readonly number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const spread = (x: readonly number[]) => {
  const m = mean(x);
  return Math.sqrt(mean(x.map((v) => (v - m) ** 2))) / m;
};
const many = (kind: LaughKind, long = 2.6) =>
  Array.from({ length: 60 }, (_, i) => {
    const r = seeded(`${kind}/${i}`),
      who = laugher(r, i % 2 === 0);
    return { who, pushes: plan(r, who, kind, long) };
  });
const energy = (x: Buf) => x.reduce((s, v) => s + v * v, 0);

describe.each(KINDS)('%s', (kind) => {
  const all = many(kind);
  const ha = all.map(({ pushes }) => pushes.filter((p) => p.way === 0));

  test('comes at the pace of people and never in time', () => {
    const gaps = ha.map((h) => h.map((p) => p.long));
    const pace = 1 / mean(gaps.flat());
    expect(pace).toBeGreaterThan(3.7);
    expect(pace).toBeLessThan(5.6);
    expect(mean(gaps.map(spread))).toBeGreaterThan(0.12);
  });

  test('falls in pitch and in strength, within the range of a person', () => {
    for (const [i, h] of ha.entries()) {
      const { woman } = all[i]!.who;
      const f = h.map((p) => p.f).filter(Boolean);
      expect(f.length).toBeGreaterThan(1);
      expect(f.at(-1)!).toBeLessThan(f[0]!);
      expect(Math.max(...f)).toBeLessThan(woman ? 395 : 270);
      expect(Math.min(...f)).toBeGreaterThan(woman ? 215 : 118);
      expect(h.at(-1)!.gain).toBeLessThan(h[0]!.gain * 1.15);
    }
  });

  test('ends in air, inside its time', () => {
    for (const { pushes } of all) {
      const last = pushes.at(-1)!;
      expect(last.t + last.long).toBeLessThanOrEqual(2.6);
    }
    expect(
      all.filter(({ pushes }) => pushes.at(-1)!.way === -2).length,
    ).toBeGreaterThan(45);
  });

  test('is a sound without a hard top', () => {
    const x = buf(RATE * 2.6);
    laugh(x, RATE, seeded(kind), { long: 2.6, kind });
    expect(x.every(Number.isFinite)).toBe(true);
    const top = run(x.slice(), biquad('high', RATE, 7000));
    expect(energy(top)).toBeLessThan(energy(x) * 0.002);
  });
});

test('a long laugh has a breath between its groups', () => {
  const inside = many('open', 3).filter(({ pushes }) =>
    pushes.some((p, i) => i > 1 && p.way === 1),
  );
  expect(inside.length).toBeGreaterThan(50);
});

test('friends do not begin at the same moment', () => {
  const [left, right] = company(RATE, seeded('four'), {
    many: 4,
    long: 3.6,
    late: 0.8,
    stereo: true,
  });
  expect(left).not.toEqual(right);
  expect(energy(left!)).toBeGreaterThan(0);
});

test.each([
  'fx-laugh-one',
  'fx-laugh-giggle',
  'fx-laughs-man',
  'fx-laughs-woman',
  'fx-laughs-crowd',
  'fx-class-laughter',
  'fx-night-laugh-man',
  'fx-radio-crowd',
])('%s is not shrill: its middle lies below 2000 Hz', (name) => {
  const { channels, rate } = render(name, 0, RATE);
  // Middle of the spectrum from the mean slope: sqrt(E[x'^2] / E[x^2]).
  const x = channels[0]!;
  let up = 0;
  for (let i = 1; i < x.length; i += 1) up += (x[i]! - x[i - 1]!) ** 2;
  const middle = (Math.sqrt(up / energy(x)) * rate) / (2 * Math.PI);
  expect(middle).toBeLessThan(2000);
});
