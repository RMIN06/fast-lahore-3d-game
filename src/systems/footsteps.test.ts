import { describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { PersonRig } from '../realism/people';
import { realClips, standIn, installStandIns } from '../realism/people-fixture';
import {
  CONTACTS,
  nearestFew,
  nextTake,
  OTHERS_TO,
  OwnSteps,
  passed,
  PhaseSteps,
  stepLength,
  stepSound,
} from './footsteps';
import type { Gait, OwnMove } from './footsteps';

const HZ = 60;
/** Walks for some seconds; returns the times (s) at which a foot landed. */
function walk(
  steps: OwnSteps,
  seconds: number,
  speed: number,
  more: Partial<OwnMove> | ((t: number) => Partial<OwnMove>) = {},
) {
  const at: { t: number; gait: Gait }[] = [];
  for (let i = 0; i < seconds * HZ; i += 1) {
    const moved = speed / HZ;
    const gait = steps.update({
      moved,
      asked: moved,
      made: moved,
      dt: 1 / HZ,
      grounded: true,
      seated: false,
      phase: undefined,
      ...(typeof more === 'function' ? more(i / HZ) : more),
    });
    if (gait) at.push({ t: i / HZ, gait });
  }
  return at;
}

describe('the player in first person', () => {
  test.each([
    [1.6, 'walk', 1.8, 2.3],
    [4.8, 'run', 2.7, 3.3],
  ] as const)(
    '%s m/s: even steps at a human pace',
    (speed, gait, slow, fast) => {
      const heard = walk(new OwnSteps(), 12, speed);
      expect(new Set(heard.map((h) => h.gait))).toEqual(new Set([gait]));
      const gaps = heard.slice(1).map((h, i) => h.t - heard[i]!.t);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      expect(1 / mean).toBeGreaterThan(slow);
      expect(1 / mean).toBeLessThan(fast);
      // Never two at once, never a gap: at most two pictures off the beat.
      for (const g of gaps.slice(1))
        expect(Math.abs(g - mean)).toBeLessThan(2.1 / HZ);
      // The first one comes soon after setting off.
      expect(heard[0]!.t).toBeLessThan(0.45);
    },
  );

  test('no steps standing, seated, falling or without a key', () => {
    expect(walk(new OwnSteps(), 3, 0)).toEqual([]);
    expect(walk(new OwnSteps(), 3, 1.6, { seated: true })).toEqual([]);
    expect(walk(new OwnSteps(), 3, 1.6, { asked: 0, made: 0 })).toEqual([]);
    const inAir = walk(new OwnSteps(), 3, 4.8, (t) => ({ grounded: t < 1 }));
    expect(inAir.every((h) => h.t < 1.13)).toBe(true);
    expect(inAir.length).toBeGreaterThan(1);
  });

  test('no steps pushed against or along a wall, but brushing past it is walking', () => {
    const along = (degrees: number) => {
      const c = Math.cos((degrees * Math.PI) / 180);
      const asked = 1.6 / HZ;
      return walk(new OwnSteps(), 4, 1.6 * c, { asked, made: asked * c * c });
    };
    expect(along(90)).toEqual([]);
    expect(along(60)).toEqual([]);
    expect(along(45)).toEqual([]);
    expect(along(15).length).toBeGreaterThan(5);
  });

  test('a kerb or stair that lifts the feet for a moment does not skip steps', () => {
    const flat = walk(new OwnSteps(), 6, 1.6).length;
    const stairs = walk(new OwnSteps(), 6, 1.6, (t) => ({
      grounded: t % 0.4 > 0.05,
    }));
    expect(stairs.length).toBe(flat);
  });

  test('a teleport is not a step', () => {
    const steps = new OwnSteps();
    walk(steps, 1, 1.6);
    expect(walk(steps, 1 / HZ, 1.6, { moved: 40 })).toEqual([]);
  });
});

describe('a body that can be seen', () => {
  test('passing a point of the cycle, also over the end', () => {
    expect(passed(0.9, 0.1, 0.05)).toBe(true);
    expect(passed(0.1, 0.3, 0.05)).toBe(false);
    expect(passed(0.5, 0.6, 0.55)).toBe(true);
    expect(passed(0.55, 0.6, 0.55)).toBe(false); // heard already
  });

  test('two steps in every cycle, whatever the frame rate; none on starting', () => {
    for (const hz of [15, 60, 144]) {
      const steps = new PhaseSteps();
      let phase = 0.2,
        heard = 0;
      expect(steps.update(phase, 'walk')).toBe(false);
      for (let i = 0; i < hz * 10; i += 1) {
        phase = (phase + 1 / hz) % 1;
        if (steps.update(phase, 'walk')) heard += 1;
      }
      expect(heard).toBeGreaterThanOrEqual(19);
      expect(heard).toBeLessThanOrEqual(20);
    }
    // Stopping and walking again starts anew, wherever the cycle was.
    const steps = new PhaseSteps();
    steps.update(0.9, 'walk');
    steps.update(undefined, 'walk');
    expect(steps.update(0.2, 'walk')).toBe(false);
  });

  test('the sound comes when the drawn foot touches the ground', () => {
    const clips = realClips();
    installStandIns(clips);
    for (const [gait, speed] of [
      ['walk', 1.3],
      ['walk', 1.6],
      ['run', 4.8],
    ] as const) {
      const rig = new PersonRig('student_m1', 0.5);
      rig.attach(standIn(clips), clips);
      rig.level = 0;
      const dt = 1 / 240;
      const move = () => rig.move({ state: gait, distance: speed * dt, dt });
      for (let t = 0; t < 2; t += dt) move();
      const at = new Vector3();
      const steps = new PhaseSteps();
      const heard: number[] = [],
        landed: number[] = [];
      const high: Record<string, boolean> = {};
      for (let t = 0; t < 6; t += dt) {
        move();
        if (steps.update(rig.motion!.phase, gait)) heard.push(t);
        for (const side of ['l', 'r']) {
          rig.joint(`foot_${side}`, at);
          const heel = at.y;
          rig.joint(`ball_${side}`, at);
          const up = !touches(heel, at.y);
          if (high[side] && !up) landed.push(t);
          high[side] = up;
        }
      }
      expect(landed.length).toBeGreaterThan(8);
      for (const t of heard.slice(1, -1)) {
        const off = Math.min(...landed.map((l) => Math.abs(l - t)));
        expect(off, `${gait} ${speed} m/s`).toBeLessThan(0.045);
      }
      expect(Math.abs(heard.length - landed.length)).toBeLessThanOrEqual(1);
      rig.dispose();
    }
    // Left and right half a cycle apart, so nobody limps.
    for (const [l, r] of Object.values(CONTACTS))
      expect(Math.abs(l - r)).toBeCloseTo(0.5, 1);
  });
});
/** Heel or ball as low as they are in a standing foot (m, joints of the reference body). */
const touches = (heel: number, ball: number) => heel < 0.115 || ball < 0.03;

test('only the nearest three people are heard, nearest first', () => {
  const d = [9, 2, 30, 5, 1, 7];
  const into = [0, 0, 0];
  expect(nearestFew(d.length, (i) => d[i]!, into)).toBe(3);
  expect(into).toEqual([4, 1, 3]);
  expect(nearestFew(1, () => OTHERS_TO + 1, into)).toBe(0);
  expect(nearestFew(2, (i) => (i ? 3 : 4), into)).toBe(2);
  expect(into.slice(0, 2)).toEqual([1, 0]);
});

test('never the same take twice in a row, and every take is used', () => {
  for (const n of [2, 5, 6]) {
    let last = -1;
    const seen = new Set<number>();
    for (let i = 0; i < 500; i += 1) {
      const take = nextTake(n, last, Math.random());
      expect(take).not.toBe(last);
      expect(take).toBeGreaterThanOrEqual(0);
      expect(take).toBeLessThan(n);
      seen.add((last = take));
    }
    expect(seen.size).toBe(n);
  }
  expect(nextTake(1, 0, 0.9)).toBe(0);
});

test('walking is softer and duller than running; every step a little different', () => {
  const mean = (how: Gait | 'land') => {
    let gain = 0,
      cutoff = 0;
    for (let i = 0; i < 400; i += 1) {
      const s = stepSound(how, Math.random);
      expect(s.rate).toBeGreaterThan(0.85);
      expect(s.rate).toBeLessThan(1.15);
      gain += s.gain / 400;
      cutoff += s.cutoff / 400;
    }
    return { gain, cutoff };
  };
  const [walks, runs, lands] = [mean('walk'), mean('run'), mean('land')];
  expect(runs.gain).toBeGreaterThan(walks.gain * 1.2);
  expect(runs.gain).toBeLessThan(walks.gain * 1.7);
  expect(runs.cutoff).toBeGreaterThan(walks.cutoff);
  expect(lands.gain).toBeGreaterThan(walks.gain);
  expect(stepLength(1.6)).toBeCloseTo(0.76, 1);
});
