import { expect, test } from 'vitest';
import {
  advice,
  bestStep,
  FIXED,
  guessStep,
  pictureTime,
  QualityGovernor,
  SHARES,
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

test('a small chip never tries the film pass, whatever was remembered', () => {
  const iris = bestStep(
    'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)',
  );
  expect(STEPS[iris]!.post).toBe(false);
  expect(STEPS[iris + 1]!.post).toBe(true);
  const g = new QualityGovernor({ step: 5, most: iris });
  expect(g.step).toBe(iris);
  play(g, () => 6, 60);
  expect(g.step).toBe(iris);
  expect(bestStep('NVIDIA GeForce RTX 3060')).toBe(STEPS.length - 1);
  expect(bestStep('AMD Radeon 780M Graphics')).toBe(STEPS.length - 1);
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

/**
 * A pretend computer with a graphics chip (`gpu` ms at full resolution, of which
 * all but `fixed` are pixels), a processor and a screen that shows pictures only at its own beat.
 */
const screen = (
  g: QualityGovernor,
  time: (t: number) => { gpu: (step: number) => number; cpu: number },
  seconds: number,
  hertz = 60,
  fixed = 0.1,
) => {
  const beat = 1000 / hertz;
  const changes: { t: number; step: number; share: number }[] = [];
  const all: number[] = [];
  let done = 0; // when the picture is ready
  let shown = 0; // when the last one was seen
  while (shown < seconds * 1000) {
    const { gpu, cpu } = time(shown);
    const pixels = SHARES[g.share]! ** 2;
    done =
      Math.max(done, shown - beat) +
      Math.max(cpu, gpu(g.step) * (fixed + (1 - fixed) * pixels));
    const at = Math.max(shown + beat, Math.ceil(done / beat - 1e-6) * beat);
    const was = [g.step, g.share];
    g.sample(at - shown);
    all.push(at - shown);
    shown = at;
    if (g.step !== was[0] || g.share !== was[1])
      changes.push({ t: shown / 1000, step: g.step, share: g.share });
  }
  const end = all.slice(-hertz * 3);
  return { changes, fps: 1000 / (end.reduce((a, b) => a + b, 0) / end.length) };
};

test('the picture time sees the late pictures between the beats of the screen', () => {
  const beats = Array.from({ length: 90 }, (_, i) => (i % 5 ? 16.7 : 33.3));
  expect(pictureTime(beats.sort((a, b) => a - b))).toBeGreaterThan(18.5);
  // One long picture alone is not slowness.
  expect(pictureTime([...Array<number>(89).fill(16.7), 200])).toBeLessThan(17);
});

test('where pixels are the limit, fewer of them bring 60 on the same step', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  const { changes, fps } = screen(g, () => ({ gpu: () => 21.5, cpu: 8 }), 18);
  expect(g.step).toBe(3);
  expect(SHARES[g.share]).toBeLessThan(1);
  expect(fps).toBeGreaterThan(59);
  expect(changes.length).toBeLessThanOrEqual(2);
});

test('tries for more pixels become rarer and rarer', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  g.sample(1);
  const { changes } = screen(g, () => ({ gpu: () => 21.5, cpu: 8 }), 600);
  expect(g.step).toBe(3);
  // Two to settle, then a try and the way back after 20, 40, 80, 160, 320 s.
  expect(changes.length).toBeLessThanOrEqual(12);
  const gaps = changes.slice(1).map((c, i) => c.t - changes[i]!.t);
  expect(Math.min(...gaps)).toBeGreaterThan(3); // nothing flickers
});

test('back in the open the full resolution returns', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  screen(
    g,
    (t) => ({ gpu: (s) => (s > 3 ? 30 : t < 30_000 ? 26 : 12), cpu: 8 }),
    130,
  );
  expect(g).toMatchObject({ step: 3, share: 0 });
});

test('where the processor is the limit, the picture stays sharp', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  const { changes } = screen(g, () => ({ gpu: () => 10, cpu: 21 }), 100);
  expect(g).toMatchObject({ step: 3, share: 0 });
  expect(changes.length).toBe(2); // one try, taken back
});

test('too slow with the fewest pixels goes a step down, with all pixels again', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  const { changes, fps } = screen(
    g,
    () => ({ gpu: (s) => (s === 3 ? 39 : 15), cpu: 8 }),
    40,
    60,
    0.5,
  );
  expect(changes.some((c) => c.share === SHARES.length - 1)).toBe(true);
  expect(g).toMatchObject({ step: 2, share: 0 });
  expect(fps).toBeGreaterThan(59);
});

test('a better step that is late is given back, not drawn softer', () => {
  const g = new QualityGovernor({ step: 3 });
  screen(g, () => ({ gpu: (s) => (s > 3 ? 21 : 14), cpu: 8 }), 60);
  expect(g).toMatchObject({ step: 3, share: 0, ceiling: 4 });
});

test('a try for more pixels on a step that had proved itself never costs the step', () => {
  const g = new QualityGovernor({ step: 2, ceiling: 4 });
  // Up to 3 in the open, then under the trees, where only the lowest share is enough.
  const { changes } = screen(
    g,
    (t) => ({ gpu: (s) => (s > 3 ? 40 : t < 40_000 ? 12 : 27), cpu: 8 }),
    90,
  );
  expect(changes.filter((c) => c.t > 40).every((c) => c.step === 3)).toBe(true);
  expect(changes.filter((c) => c.t > 40).length).toBeGreaterThan(2);
});

test('a screen of 120 Hz does not cost pixels', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  const { changes } = screen(g, () => ({ gpu: () => 14, cpu: 6 }), 60, 120);
  expect(changes).toEqual([]);
});

test('a short disturbance changes nothing', () => {
  const g = new QualityGovernor({ step: 3, ceiling: 4 });
  const { changes } = screen(
    g,
    (t) => ({ gpu: () => 12, cpu: t > 20_000 && t < 21_400 ? 35 : 8 }),
    60,
  );
  expect(changes).toEqual([]);
});

test('lower targets are late later; a chosen sharpness is never touched', () => {
  const at = (target: 30 | 45 | 60, fine = true) => {
    const g = new QualityGovernor({ step: 3, ceiling: 4, target });
    g.fine = fine;
    screen(g, () => ({ gpu: () => 21.5, cpu: 8 }), 18);
    return g.share;
  };
  expect(at(60)).toBeGreaterThan(0);
  expect(at(45)).toBe(0);
  expect(at(30)).toBe(0);
  expect(at(60, false)).toBe(0);
});

test('every step has a name and every speed has advice', () => {
  expect(STEP_NAMES).toHaveLength(STEPS.length);
  expect(advice(15, false)).toContain('lower picture');
  expect(advice(60, false)).toContain('better picture');
});
