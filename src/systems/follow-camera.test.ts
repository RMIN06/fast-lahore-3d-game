import { expect, test } from 'vitest';
import { CAMERA_FEEL, FollowCamera } from './follow-camera';

const WALK = 1.6,
  RUN = 4.8;

/** A run to the north whose feet come in steps of 60 a second, seen at `hz` pictures. */
function runNorth(hz: number, seconds = 2) {
  const eye = new FollowCamera();
  let step = 0,
    worst = 0,
    last = 0,
    lag = 0;
  for (let i = 0; i <= seconds * hz; i += 1) {
    const t = i / hz;
    // The uneven beat of physics against pictures: whole steps only.
    step = Math.floor(t * 60 + 1e-9);
    const z = -RUN * (step / 60);
    eye.follow([0, 0, z], 0, i ? 1 / hz : 0, WALK, RUN);
    if (t > 1) {
      const pace = (last - eye.at[2]) * hz;
      worst = Math.max(worst, Math.abs(pace - RUN));
    }
    last = eye.at[2];
    lag = eye.at[2] - z;
  }
  return { eye, worst, lag };
}

test('the eye follows a run evenly whatever the beat of the pictures, and close behind', () => {
  for (const hz of [30, 48, 60, 75]) {
    const { worst, lag, eye } = runNorth(hz);
    // The feet come in jerks of whole steps; the eye does not show them.
    expect(worst, `${hz} Hz`).toBeLessThan(RUN * 0.2);
    expect(lag).toBeGreaterThan(0);
    expect(lag).toBeLessThan(0.35);
    expect(eye.pace).toBeGreaterThan(0.9);
    expect(eye.widen).toBeGreaterThan(CAMERA_FEEL.widen * 0.9);
    // Straight ahead: nothing to look at beside.
    expect(Math.abs(eye.ahead)).toBeLessThan(0.02);
  }
});

test('it never swings past the player who stops', () => {
  const { eye } = runNorth(60, 1);
  const stop = eye.at[2] - 0.3;
  let furthest = eye.at[2];
  for (let i = 0; i < 120; i += 1) {
    eye.follow([0, 0, stop], 0, 1 / 60, WALK, RUN);
    furthest = Math.min(furthest, eye.at[2]);
  }
  expect(furthest).toBeGreaterThan(stop - 0.005);
  expect(eye.at[2]).toBeCloseTo(stop, 2);
  expect(eye.pace).toBeLessThan(0.05);
});

test('to the side it looks ahead, a little, and walking changes nothing', () => {
  const eye = new FollowCamera();
  for (let i = 0; i < 120; i += 1)
    eye.follow([(RUN * i) / 60, 0, 0], 0, i ? 1 / 60 : 0, WALK, RUN);
  expect(eye.ahead).toBeGreaterThan(0.25);
  expect(eye.ahead).toBeLessThanOrEqual(CAMERA_FEEL.aheadMost);
  const slow = new FollowCamera();
  for (let i = 0; i < 120; i += 1)
    slow.follow([0, 0, (-WALK * i) / 60], 0, i ? 1 / 60 : 0, WALK, RUN);
  expect(slow.widen).toBeLessThan(0.1);
  expect(slow.reach(99, 1 / 60)).toBeCloseTo(CAMERA_FEEL.arm, 1);
});

test("another place is taken at once; stairs are rounded, also for one's own eyes", () => {
  const eye = new FollowCamera();
  eye.follow([0, 0, 0], 0, 0, WALK, RUN);
  eye.follow([40, 3, 9], 0, 1 / 60, WALK, RUN);
  expect(eye.at).toEqual([40, 3, 9]);
  for (const first of [false, true]) {
    eye.forget();
    eye.follow([0, 0, 0], 0, 1 / 60, WALK, RUN, first);
    let most = 0,
      y = 0;
    for (let i = 1; i <= 90; i += 1) {
      // A step of 15 cm every 12 pictures.
      const up = Math.floor(i / 12) * 0.15;
      eye.follow([0, up, -i * 0.025], 0, 1 / 60, WALK, RUN, first);
      most = Math.max(most, eye.at[1] - y);
      y = eye.at[1];
      // One's own eyes are over the feet.
      if (first) expect(eye.at[2]).toBe(-i * 0.025);
    }
    expect(most).toBeLessThan(first ? 0.06 : 0.035);
    expect(eye.at[1]).toBeGreaterThan(0.9);
  }
});

test('the arm comes in at once before a wall and goes out slowly', () => {
  const eye = new FollowCamera();
  eye.follow([0, 0, 0], 0, 0, WALK, RUN);
  expect(eye.reach(99, 1 / 60)).toBeCloseTo(CAMERA_FEEL.arm, 6);
  // A wall one metre behind: never more than the margin of the ray into it.
  const first = eye.reach(1, 1 / 60);
  expect(first).toBeLessThanOrEqual(1 + CAMERA_FEEL.slack);
  for (let i = 0; i < 12; i += 1) eye.reach(1, 1 / 60);
  expect(eye.arm).toBeCloseTo(1, 1);
  const out = eye.reach(99, 1 / 60);
  expect(out).toBeLessThan(1.2);
  for (let i = 0; i < 120; i += 1) eye.reach(99, 1 / 60);
  expect(eye.arm).toBeCloseTo(CAMERA_FEEL.arm, 1);
  expect(eye.beside(0.05, 1 / 60)).toBeLessThanOrEqual(
    0.05 + CAMERA_FEEL.slack,
  );
});
