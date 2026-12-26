import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Figure } from '../sports/players';
import { Players } from '../sports/players';
import { Athlete } from '../sports/athlete';
import { LATE } from './rush-body';
import { LateRunner, strideAt } from './rush-steps';

const figure = (): Figure =>
  new Players().figure({ id: 'you', body: 'male', shirt: '#ffffff' });

/** Runs along −z and looks at both legs in every picture. */
function run(you: Athlete, speed: number, fps = 60) {
  const dt = 1 / fps;
  you.place(0, 0, 0, 0);
  let z = 0,
    wide = 0,
    slide = 0,
    lands = 0,
    knee = 0,
    up = 0;
  const last = [new Vector3(), new Vector3()],
    now = new Vector3();
  const down = [false, false];
  for (let i = 0; i < 4 * fps; i += 1) {
    z -= speed * dt;
    you.follow(dt, 0, z);
    you.update(dt);
    const late = i > 1.5 * fps;
    const { steps, solver } = you;
    if (late && steps.landed) lands += 1;
    if (late) wide = Math.max(wide, Math.abs(steps.at[0].z - steps.at[1].z));
    const legs = [solver.shin(0), solver.shin(1)];
    if (late) knee = Math.max(knee, Math.abs(legs[0]!.at.z - legs[1]!.at.z));
    for (const s of [0, 1] as const) {
      const rise = you.root.position.y;
      now.copy(steps.at[s]);
      now.y += rise;
      now.z += you.at.z;
      const stands = now.y < 1e-6;
      if (late && stands && down[s])
        slide = Math.max(
          slide,
          Math.hypot(now.x - last[s]!.x, now.z - last[s]!.z),
        );
      if (late) up = Math.min(up, now.y);
      down[s] = stands;
      last[s]!.copy(now);
    }
  }
  return { wide, slide, knee, up, perMinute: (lands / 2.5) * 60 };
}

test('the legs of a student, not of a sprinter', () => {
  for (const speed of [1.2, 2, 2.8, 3.6, 4.5, 5.4]) {
    const you = run(new LateRunner(figure(), LATE), speed);
    const court = run(new Athlete(figure(), LATE), speed);
    if (process.env.SHOW)
      process.stderr.write(
        JSON.stringify({
          speed,
          you,
          court,
          s: strideAt(speed, Number(speed > 3)),
        }) + '\n',
      );
    // Never wider than legs open that carry somebody, and less than on a court.
    expect(you.wide).toBeLessThan(0.98);
    if (speed > 2.5) expect(you.wide).toBeLessThan(court.wide);
    // A foot on the floor stays where it is, and none goes through it.
    expect(you.slide).toBeLessThan(1e-9);
    expect(you.up).toBeGreaterThan(-1e-6);
    // Quick steps, as somebody takes who is late; nobody can do more.
    expect(you.perMinute).toBeGreaterThan(110);
    expect(you.perMinute).toBeLessThan(225);
  }
});

test('the same steps at few pictures a second', () => {
  for (const fps of [20, 30, 144]) {
    const you = run(new LateRunner(figure(), LATE), 5.4, fps);
    expect(you.wide).toBeLessThan(1);
    expect(you.slide).toBeLessThan(1e-9);
  }
});

test('who stops stands on both feet', () => {
  const you = new LateRunner(figure(), LATE);
  run(you, 5.4);
  for (let i = 0; i < 90; i += 1) {
    you.follow(1 / 60, you.at.x, you.at.z);
    you.update(1 / 60);
  }
  for (const s of [0, 1] as const) {
    expect(you.steps.at[s].y).toBe(0);
    expect(Math.abs(you.steps.at[s].z)).toBeLessThan(0.1);
  }
  expect(you.root.position.y).toBe(0);
});
