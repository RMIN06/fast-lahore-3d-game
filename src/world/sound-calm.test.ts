import { describe, expect, test } from 'vitest';
import { BIRDS } from '../systems/audio-scene';
import { BirdTurns, NearCricket, REST, SHY, turnsOf } from './audio-birds';
import { high, loudness, low } from './audio-dsp';
import type { Buf } from './audio-dsp';
import {
  isLoop,
  recipeOf,
  render,
  SOUND_NAMES,
  SURFACES,
} from './audio-library';

// The owner's rule (27 December 2026): insects, steps and all other sounds are
// calm and pleasant. A test cannot hear, so it measures what hurts: loudness
// between 2 and 6 kHz, where the ear is most sensitive, and lonely high tones.
// Whether a sound is pleasant only a person can say.

const RATE = 24000; // half the usual rate: twice as quick, same rules
/** Loudest allowed between 2 and 6 kHz (LUFS). */
const LOOP_MOST = -34,
  ONCE_MOST = -25;

/** May be sharper, each up to its own limit and for a reason. */
const SHARPER: Record<string, readonly [most: number, why: string]> = {
  rain: [-32, 'water is broad noise, and it lasts only as long as the shower'],
  'fx-rain-gutter': [-32.5, 'water from a pipe, heard only beside it'],
  'fx-rain-tyres': [-31, 'tyres on wet asphalt, only while a car passes'],
  'fx-bike-horn': [-29.5, 'a horn has to warn'],
  'fx-drive-horn-car': [-27, 'a horn has to warn'],
  'fx-drive-horn-van': [-30, 'a horn has to warn'],
  'fx-drive-horn-bike': [-25, 'a horn has to warn'],
  'fx-drive-alarm': [-28, 'the alarm of a parked car, after a bump'],
  'fx-drive-grass': [-30.5, 'wheels off the road, only while it happens'],
  'fx-drive-squeal': [-32, 'tyres that slide, only while it happens'],
  'fx-bomb-boom': [-24, 'the one great bang of its scene'],
  'fx-bomb-stones': [-24.5, 'stones that fall after the bang'],
  'fx-bomb-rumble': [-32.5, 'the building shakes, a few seconds'],
  'fx-bomb-siren': [-31.5, 'a siren has to warn'],
  'fx-bomb-alarm': [-31.5, 'an alarm has to warn'],
  'fx-class-ovation': [-29, 'a whole hall claps, once at the end'],
  'fx-demo-pour': [-29.0, 'water poured close by, a few seconds'],
};

const sharpness = (channels: readonly Buf[], rate: number, loop: boolean) =>
  loudness(
    channels.map((c) => {
      const x = new Float32Array(c) as Buf;
      for (let k = 0; k < 2; k += 1) {
        high(x, rate, 2000);
        low(x, rate, 6000);
      }
      return x;
    }),
    rate,
    loop,
  );

/** Share of the energy that sits on one pitch, and that pitch (Hz). */
function tone(x: Buf, rate: number): { share: number; hz: number } {
  const n = 512;
  const power = new Float64Array(n / 2);
  const hop = Math.max(n, Math.floor(x.length / 160));
  for (let at = 0; at + n <= x.length; at += hop)
    for (let k = 1; k < n / 2; k += 1) {
      const c = 2 * Math.cos((2 * Math.PI * k) / n);
      let a = 0,
        b = 0;
      for (let i = 0; i < n; i += 1) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
        const y = x[at + i]! * w + c * a - b;
        b = a;
        a = y;
      }
      power[k] = power[k]! + a * a + b * b - c * a * b;
    }
  const sum = power.reduce((s, v) => s + v, 1e-20);
  const top = power.indexOf(Math.max(...power));
  const near = power.slice(Math.max(0, top - 2), top + 3);
  return {
    share: near.reduce((s, v) => s + v, 0) / sum,
    hz: (top * rate) / n,
  };
}

const all = SOUND_NAMES.filter((n) => !n.startsWith('bounce-'));

/** Above this a single tone is a whistle in the ear (Hz). */
const HIGH_TONE = 3800;
/** Is most of a loop one high tone? The slow part only for loops that are high. */
function whistles(x: Buf, rate: number): boolean {
  const energy = (v: Buf) => v.reduce((s, y) => s + y * y, 1e-20);
  const top = high(high(new Float32Array(x), rate, 3500), rate, 3500);
  if (energy(top) < 0.4 * energy(x)) return false;
  const { share, hz } = tone(x, rate);
  return share > 0.5 && hz > HIGH_TONE;
}

test('nothing is sharp without a reason, and no loop is one high tone', () => {
  const found: string[] = [];
  for (const name of all) {
    const loop = isLoop(name);
    const { channels, rate } = render(name, 0, RATE);
    const sharp = sharpness(channels, rate, loop);
    const most = SHARPER[name]?.[0] ?? (loop ? LOOP_MOST : ONCE_MOST);
    if (loop && whistles(channels[0]!, rate)) found.push(`${name} whistles`);
    if (sharp > most) found.push(`${name} ${sharp.toFixed(1)} > ${most}`);
  }
  expect(found).toEqual([]);
}, 400_000);

test('every exception belongs to a sound that is still there', () => {
  for (const name of Object.keys(SHARPER))
    expect(recipeOf(name), name).toBeDefined();
});

describe('nature does not repeat within half a minute', () => {
  test.each([
    'air',
    'leaves',
    'crickets',
    'cricket-near',
    'rain',
    'room-rain',
    'fountain',
    'jets',
  ])('%s is a long loop', (name) => {
    const { channels, rate } = render(name, 0, RATE);
    expect(channels[0]!.length / rate).toBeGreaterThanOrEqual(30);
  });

  test('a call of a bird comes back after half a minute at the earliest', () => {
    for (const bird of BIRDS) {
      // The take before the last one is the first that may come again.
      for (const name of turnsOf(bird))
        expect(recipeOf(name)!.takes, name).toBeGreaterThanOrEqual(2);
      const turns = new BirdTurns();
      const heard = new Map<string, number[]>();
      for (let t = 0; t < 600; t += 0.7) {
        const name = turns.next(bird, t);
        if (name) heard.set(name, [...(heard.get(name) ?? []), t]);
      }
      expect(heard.size).toBe(turnsOf(bird).length);
      for (const times of heard.values())
        for (let i = 2; i < times.length; i += 1)
          expect(times[i]! - times[i - 2]!).toBeGreaterThanOrEqual(30);
    }
    expect(2 * REST).toBeGreaterThanOrEqual(30);
  });
});

test('insects call low, rest often and stay far under a voice', () => {
  for (const name of ['crickets', 'cricket-near']) {
    expect(recipeOf(name)!.lufs).toBeLessThanOrEqual(-42);
    const { channels, rate } = render(name, 0, RATE);
    const { hz } = tone(channels[0]!, rate);
    expect(hz).toBeLessThan(3800);
  }
  const { channels, rate } = render('cricket-near', 0, RATE);
  const x = channels[0]!,
    w = Math.round(rate * 0.1);
  const loud: number[] = [];
  for (let i = 0; i + w <= x.length; i += w)
    loud.push(Math.hypot(...x.subarray(i, i + w)));
  const most = Math.max(...loud);
  // The longest rest (s).
  let rest = 0,
    now = 0;
  for (const v of loud) {
    now = v < most * 0.05 ? now + 0.1 : 0;
    rest = Math.max(rest, now);
  }
  expect(rest).toBeGreaterThan(1);
  expect(loud.filter((v) => v < most * 0.05).length).toBeGreaterThan(
    loud.length * 0.4,
  );
});

test('the near cricket is silent while somebody stands beside it', () => {
  const one = new NearCricket();
  const edges = [
    { x: 10, y: 0, z: 0 },
    { x: 18, y: 0, z: 0 },
  ];
  const at = (x: number) => ({ x, y: 0, z: 0 });
  expect(one.update(at(0), edges, 0)).toBe(1);
  expect(one.place).toBe(edges[0]);
  expect(one.update(at(10 - SHY + 0.1), edges, 5)).toBe(0);
  // It does not jump to the next hedge, and waits after one has gone.
  expect(one.place).toBe(edges[0]);
  expect(one.update(at(0), edges, 6)).toBe(0);
  expect(one.update(at(0), edges, 20)).toBe(1);
  expect(one.update(at(60), [], 21)).toBe(0);
});

test('every ground has steps for walking and running, under the voices', () => {
  for (const s of SURFACES)
    for (const how of ['step', 'run'])
      expect(recipeOf(`${how}-${s}`)!.lufs).toBeLessThanOrEqual(-36);
  expect(recipeOf('step-wet')!.lufs).toBeLessThanOrEqual(-44);
});
