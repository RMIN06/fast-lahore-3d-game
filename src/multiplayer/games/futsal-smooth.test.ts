import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { Line, SPRINT, Track, newMark, stride } from './futsal-smooth';

/** Messages of somebody who runs `at(t)`, over a line of 80 to 150 ms. */
function letters(
  seconds: number,
  at: (t: number) => { x: number; z: number },
  { perSecond = 12, seed = 5 } = {},
) {
  const late = rng(seed);
  const out: { sent: number; comes: number }[] = [];
  let last = 0;
  for (let t = 0; t < seconds; t += 1 / perSecond) {
    last = Math.max(last, t + 0.08 + 0.07 * late());
    out.push({ sent: t, comes: last });
  }
  const mark = (t: number) => {
    const p = at(t),
      q = at(t + 0.001);
    return newMark({
      // His clock is another one.
      at: t + 500,
      x: p.x,
      z: p.z,
      vx: (q.x - p.x) * 1000,
      vz: (q.z - p.z) * 1000,
    });
  };
  return { out, mark };
}

/** The pictures of a friend's screen, 60 a second. */
function watch(
  seconds: number,
  at: (t: number) => { x: number; z: number },
  options?: { perSecond?: number; seed?: number },
) {
  const { out, mark } = letters(seconds, at, options);
  const line = new Line(),
    track = new Track(),
    now = newMark(),
    step = { x: 0, z: 0 },
    dt = 1 / 60;
  let x = at(0).x,
    z = at(0).z,
    most = 0,
    off = 0;
  for (let time = 0; time < seconds; time += dt) {
    while (out.length && out[0]!.comes <= time) {
      const { sent } = out.shift()!;
      line.hear(sent + 500, time);
      track.add(line, mark(sent));
    }
    line.step(dt, time);
    if (!track.read(now)) continue;
    stride(now.x - x, now.z - z, dt, Math.hypot(now.vx, now.vz), step);
    x += step.x;
    z += step.z;
    most = Math.max(most, Math.hypot(step.x, step.z));
    const is = at(line.at - 500);
    if (time > 2) off = Math.max(off, Math.hypot(is.x - x, is.z - z));
  }
  return { most, off, behind: line.behind };
}

describe('friends without jumps', () => {
  const curve = (t: number) => ({ x: 4 * Math.sin(t), z: 4 * Math.cos(t) });
  /** Runs, stands still, and runs back at once. */
  const turns = (t: number) => {
    const k = t % 4;
    const x = k < 1.5 ? k * 4.4 : k < 2.5 ? 6.6 : 6.6 - (k - 2.5) * 4.4;
    return { x, z: 0 };
  };
  for (const [name, way] of [
    ['a curve', curve],
    ['sudden stops and turns', turns],
  ] as const)
    for (const seed of [1, 2, 3])
      test(`${name}, line ${seed}: no step longer than a sprint`, () => {
        const { most, off, behind } = watch(20, way, { seed });
        expect(most).toBeLessThanOrEqual(SPRINT / 60 + 1e-9);
        expect(off).toBeLessThan(0.35);
        expect(behind).toBeLessThan(0.2);
      });

  test('with five messages a second he is farther in the past, and still runs evenly', () => {
    const { most, off, behind } = watch(20, curve, { perSecond: 5 });
    expect(most).toBeLessThanOrEqual(SPRINT / 60 + 1e-9);
    expect(off).toBeLessThan(0.35);
    expect(behind).toBeGreaterThan(0.2);
  });

  test('nobody walks from the goal to his place for the kick-off', () => {
    const line = new Line(),
      track = new Track(),
      out = newMark();
    line.hear(0, 0);
    track.add(line, newMark({ at: 0, c: 1, x: 8 }));
    track.add(line, newMark({ at: 0.1, c: 2, x: 6 }));
    track.at(out, 0.09);
    expect(out.x).toBe(8);
    track.at(out, 0.1);
    expect(out.x).toBe(6);
  });

  test('a motion begins at its own moment, also between two messages', () => {
    const line = new Line(),
      track = new Track(),
      out = newMark();
    line.hear(0, 0);
    track.add(line, newMark({ at: 0 }));
    track.add(line, newMark({ at: 0.1, motion: 7, t: 0.06, on: true }));
    track.at(out, 0.03);
    expect(out.motion).toBe(0);
    track.at(out, 0.05);
    expect(out.motion).toBe(7);
    expect(out.t).toBeCloseTo(0.01);
    expect(out.on).toBe(true);
    track.at(out, 0.2);
    expect(out.t).toBeCloseTo(0.16);
  });

  test('his page is loaded again: his clock begins anew', () => {
    const line = new Line();
    expect(line.hear(100, 10)).toBe(true);
    expect(line.hear(0.5, 11)).toBe(false);
    line.step(0.01, 11);
    expect(line.at).toBeLessThan(0.51);
  });
});
