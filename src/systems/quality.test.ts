import { expect, test } from 'vitest';
import {
  advice,
  FIXED,
  guessStep,
  QualityGovernor,
  remember,
  shadowFrames,
  startingPoint,
  STEP_NAMES,
  STEPS,
} from './quality';

/** A pretend computer: frame time for each step, never faster than the screen. */
const play = (
  g: QualityGovernor,
  cost: (step: number) => number,
  seconds: number,
) => {
  const seen = [g.step];
  for (let t = 0; t < seconds * 1000;) {
    const ms = Math.max(1000 / 60, cost(g.step));
    t += ms;
    const next = g.sample(ms);
    if (next !== undefined) seen.push(next);
  }
  return seen;
};

test('every step costs more than the one below it', () => {
  STEPS.slice(1).forEach((s, i) => {
    const below = STEPS[i]!;
    for (const key of [
      'scale',
      'shadowMapSize',
      'npcCap',
      'viewDistance',
      'plants',
      'grass',
      'mirror',
      'msaa',
    ] as const)
      expect(s[key]).toBeGreaterThanOrEqual(below[key]);
    expect(s.shadowEvery).toBeLessThanOrEqual(below.shadowEvery);
  });
  expect(FIXED.low).toBeLessThan(FIXED.medium);
  expect(FIXED.medium).toBeLessThan(FIXED.high);
});

test('faint shadows are redrawn half as often, but never lag far behind', () => {
  expect(shadowFrames(3, 5.6, false)).toBe(3);
  expect(shadowFrames(3, 0.55, false)).toBe(6);
  expect(shadowFrames(1, 0.3, false)).toBe(2);
  expect(shadowFrames(6, 0.55, false)).toBe(8);
  expect(shadowFrames(8, 0.55, false)).toBe(8);
  expect(shadowFrames(3, 0.55, true)).toBe(9);
});

test('a weak laptop settles on a smooth step and stays there', () => {
  const g = new QualityGovernor({ step: 4 });
  const cost = (s: number) => 9 + s * 6; // 60 FPS only at step 0 or 1
  play(g, cost, 60);
  expect(cost(g.step)).toBeLessThan(24);
  const later = play(g, cost, 50);
  expect(later.length).toBeLessThanOrEqual(3); // at most one more try
});

test('a strong PC climbs to the full picture', () => {
  const g = new QualityGovernor({ step: 2 });
  play(g, () => 6, 60);
  expect(g.step).toBe(STEPS.length - 1);
});

test('during a film the picture gets no better, only quicker', () => {
  const g = new QualityGovernor({ step: 3 });
  g.held = true;
  play(g, () => 6, 60);
  expect(g.step).toBe(3);
  play(g, () => 45, 5);
  expect(g.step).toBeLessThan(3);
  g.held = false;
  play(g, () => 6, 60);
  expect(g.step).toBeGreaterThan(3);
});

test('a step that failed is not tried again at once', () => {
  const g = new QualityGovernor({ step: 2 });
  const seen = play(g, (s) => (s >= 4 ? 30 : 12), 100);
  expect(g.step).toBe(3);
  expect(seen.filter((s) => s === 4).length).toBeLessThanOrEqual(2);
});

test('single long frames and pauses do not lower the picture', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  for (let i = 0; i < 2000; i += 1)
    expect(g.sample(i % 90 === 0 ? 400 : 16.7)).toBeUndefined();
  g.pause(5000);
  for (let i = 0; i < 60; i += 1) expect(g.sample(80)).toBeUndefined();
  expect(g.step).toBe(3);
});

test('graphics chip names give a sensible first guess', () => {
  expect(guessStep('ANGLE (Google, Vulkan 1.3 (SwiftShader Device))')).toBe(0);
  expect(guessStep('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)')).toBe(
    1,
  );
  expect(
    guessStep('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)'),
  ).toBe(2);
  expect(guessStep('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)')).toBe(
    5,
  );
  expect(guessStep('')).toBe(2);
});

test('the last good step is remembered for the same chip only', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 5 });
  const note = remember('Iris Xe', g);
  expect(startingPoint('Iris Xe', note)).toEqual({ step: 3, ceiling: 5 });
  expect(startingPoint('RTX 4060', note)).toEqual({ step: 5 });
  expect(startingPoint('Iris Xe', '{broken')).toEqual({ step: 2 });
});

test('one slow moment caused by another program does not lower the picture', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  play(g, () => 16.7, 6);
  play(g, () => 30, 1.4);
  play(g, () => 16.7, 6);
  expect(g.step).toBe(3);
  play(g, () => 30, 6);
  expect(g.step).toBeLessThan(3);
});

test('a 30 FPS target keeps a better picture than a 60 FPS target', () => {
  const cost = (s: number) => 10 + s * 4;
  const settle = (target: 30 | 60) => {
    const g = new QualityGovernor({ step: 2, target });
    play(g, cost, 50);
    return g.step;
  };
  expect(settle(30)).toBeGreaterThan(settle(60));
  // Changing the target while playing gives failed steps a new chance.
  const g = new QualityGovernor({ step: 1, ceiling: 2 });
  g.aim(30);
  play(g, cost, 50);
  expect(g.step).toBeGreaterThan(2);
});

test('every step has a name and every speed has advice', () => {
  expect(STEP_NAMES).toHaveLength(STEPS.length);
  expect(advice(15, false)).toContain('lower picture');
  expect(advice(60, false)).toContain('better picture');
});
