import { beforeAll, describe, expect, test } from 'vitest';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import { installStandIns, openBodies, realClips } from './people-fixture';
import { Walker } from './run-fixture';
import { FreeWalk } from '../systems/player-controller';
import type { PersonStyle } from './people-motion';

// Running like a healthy person: no crouch, no bouncing, no sliding feet
// (art/people_clips.py plans the feet first). Measured on real bodies in the
// game's own rig, at the speeds of the three running clips and between them.

const BODIES = [
  'student_m1',
  'student_m5',
  'student_f1',
  'student_f4',
] as const;
let clips: ClipSet;
const bodies = new Map<PersonId, PersonAsset>();
beforeAll(async () => {
  clips = realClips();
  installStandIns(clips);
  const open = await openBodies(clips);
  for (const id of BODIES) bodies.set(id, open(id));
}, 120_000);
const walker = (id: PersonId, style?: Partial<PersonStyle>) =>
  new Walker(id, bodies.get(id)!, clips, style);

/** The shortest and the longest steps anybody has (people-style.ts). */
const SHORT = { stride: 0.86, stance: 0.03, sway: 1.7 };
const LONG = { stride: 1.08, sway: 0.7 };

describe.each(BODIES)('%s', (id) => {
  test.each([2.8, 3.3, 4.8, 5.6, 6.5])('runs upright at %s m/s', (speed) => {
    const legs = walker(id).measure(speed);
    expect(legs.bounce).toBeLessThan(0.09);
    expect(legs.bounce).toBeGreaterThan(0.03);
    expect(legs.knee).toBeLessThan(45);
    expect(legs.back).toBeGreaterThan(22);
    // Between jogging and running two landings are mixed: a little more there.
    expect(legs.slide).toBeLessThan(speed < 3.6 ? 0.18 : 0.1);
    // The whole sole comes down, not only the toes; and never into the ground.
    expect(legs.heel).toBeLessThan(0.02);
    expect(legs.sunk).toBeGreaterThan(-0.025);
    if (speed === 4.8) {
      // Four seconds cut a stride somewhere: 0.234 to 0.250 for the same run, 0.24 over 8.
      const { duty } = walker(id).measure(speed, 8);
      expect(duty).toBeGreaterThan(0.235);
      expect(duty).toBeLessThan(0.34);
      expect(legs.steps).toBeLessThan(3.5);
    }
  });

  test.each([
    ['short', SHORT],
    ['long', LONG],
  ])('with the %s steps of a person of the game', (_, style) => {
    // Before the legs were planned this was 0.3 to 0.5 m/s, even without a style.
    for (const speed of [2.8, 4.8, 6.5]) {
      const legs = walker(id, style).measure(speed, 2);
      expect(legs.slide, `${speed} m/s`).toBeLessThan(0.2);
      expect(legs.bounce, `${speed} m/s`).toBeLessThan(0.1);
      expect(legs.knee, `${speed} m/s`).toBeLessThan(50);
    }
  });

  test('walks as before', () => {
    // The recorded walk itself is not touched; landing and lifting are counted.
    for (const speed of [1.3, 1.6]) {
      const legs = walker(id).measure(speed);
      expect(legs.slide, `${speed} m/s`).toBeLessThan(0.12);
      expect(legs.bounce).toBeLessThan(0.07);
      expect(legs.duty).toBeGreaterThan(0.5);
    }
  });

  test('a player who sets off and brakes hard: arms and legs change over, they do not jump', () => {
    const who = walker(id, { drive: 1 });
    const walk = new FreeWalk(1.6, 4.8);
    who.go(0, 1);
    const HZ = 60;
    const hand = () => who.joint('hand_r').sub(who.joint('spine_03'));
    let was = hand();
    let most = 0;
    for (const on of [1, 0, 1, 0])
      for (let f = 0; f < 1.3 * HZ; f += 1) {
        walk.step(1 / HZ, 0, -on, 4.8 * on);
        who.step(walk.speed, 1 / HZ);
        const now = hand();
        most = Math.max(most, now.distanceTo(was) * HZ);
        was = now;
      }
    // Without a time of its own for the change it was 7 m/s setting off and 15 m/s braking.
    expect(most).toBeLessThan(5.5);
  });

  test('from standing to a sprint and back nothing jumps', () => {
    const who = walker(id);
    who.go(0, 1);
    const HZ = 60;
    let hips = who.joint('pelvis').y;
    let speed = 0;
    for (const to of [1.6, 7, 0]) {
      for (let f = 0; f < 5 * HZ; f += 1) {
        speed += Math.min(Math.max(to - speed, -4 / HZ), 4 / HZ);
        who.step(speed, 1 / HZ);
        const now = who.joint('pelvis').y;
        // On top of the bounce of the run itself (about 1 m/s at its fastest).
        expect(Math.abs(now - hips), `${speed.toFixed(2)} m/s`).toBeLessThan(
          0.03,
        );
        hips = now;
      }
    }
  });
});
