import { beforeAll, describe, expect, test, vi, afterAll } from 'vitest';
import { Vector3 } from 'three';
import { bakeGait } from '../../dev/people/gait-bake';
import { Track, TRACKS } from '../../dev/people/tracks';
import { PLAIN_STYLE } from '../../realism/people-motion';
import {
  installStandIns,
  openBodies,
  realClips,
} from '../../realism/people-fixture';
import { Walker } from '../../realism/run-fixture';
import { Athlete } from './athlete';
import { GAITS } from './gait-table';
import { PASS_INSIDE, SHOT_LACES } from './motion-futsal';
import { Players } from './players';

// Athletes who go like the recorded people, meet the ball where it is, give way
// when they are pushed; and the three games that keep the bodies of before.

beforeAll(() => void vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterAll(() => vi.restoreAllMocks());

const DT = 1 / 60;
const STANCE = { tracks: {}, width: 0.14, stagger: 0.05 };
const man = (feel: 'full' | 'plain' = 'full') => {
  const who = new Athlete(
    new Players().figure({ id: 'x', body: 'male', shirt: '#808080' }),
    STANCE,
  );
  who.feel = feel;
  who.place(0, 0, 0, 0);
  for (let i = 0; i < 60; i += 1) who.update(DT);
  return who;
};
const joint = (who: Athlete, name: string) =>
  who.world(who.solver.joints.get(name)!.at, new Vector3());

test('the table fits the recorded clips', async () => {
  const clips = realClips();
  installStandIns(clips);
  const open = await openBodies(clips);
  const gait = GAITS[2]!;
  const now = bakeGait(
    new Walker('student_m1', open('student_m1'), clips, PLAIN_STYLE),
    gait.speed,
  );
  expect(now.stride).toBeCloseTo(gait.stride, 1);
  expect(now.duty).toBeCloseTo(gait.duty, 1);
  now.body.forEach((row, i) =>
    row.forEach((x, c) =>
      expect(Math.abs(x - gait.body[i]![c]!), `${i} ${c}`).toBeLessThan(0.05),
    ),
  );
}, 120_000);

/** Follow a way; `see` in every picture. */
function follow(
  who: Athlete,
  name: string,
  seconds: number,
  see: (t: number) => void,
): void {
  const track = new Track(TRACKS[name]!, 14);
  for (let f = 0; f < seconds / DT; f += 1) {
    const m = track.step(DT);
    who.vx = m.vx;
    who.vz = m.vz;
    who.at.set(m.x, 0, m.z);
    who.yaw = m.yaw;
    who.update(DT);
    see(track.t);
  }
}

describe('going', () => {
  test.each(['walk', 'jog', 'sprint', 'curve', 'dash', 'zigzag', 'turn'])(
    'a foot on the ground stays there: %s',
    (name) => {
      const who = man();
      const was = [new Vector3(), new Vector3()];
      const down = [false, false];
      follow(who, name, 4, (t) => {
        for (const s of [0, 1] as const) {
          const p = who.world(who.steps.at[s], new Vector3());
          const on = p.y < 0.0005;
          if (on && down[s] && t > 0.1)
            expect(Math.hypot(p.x - was[s]!.x, p.z - was[s]!.z)).toBeLessThan(
              0.004,
            );
          down[s] = on;
          was[s] = p;
        }
      });
    },
  );
  test('runs upright: the hips do not come down', () => {
    for (const [name, most] of [
      ['walk', 0.075],
      ['sprint', 0.14],
    ] as const) {
      const who = man();
      const stood = joint(who, 'pelvis').y;
      let low = 9;
      follow(who, name, 4, (t) => {
        if (t > 1) low = Math.min(low, joint(who, 'pelvis').y);
      });
      expect(stood - low, name).toBeLessThan(most);
    }
  });
  test('whoever brakes stands soon', () => {
    const who = man();
    let apart = 9;
    follow(who, 'dash', 4, () => {
      apart = joint(who, 'foot_l').distanceTo(joint(who, 'foot_r'));
    });
    expect(apart).toBeLessThan(0.4);
  });
  test('nothing jumps, also from one motion into the next', () => {
    const who = man();
    const was = new Map<string, Vector3>();
    let shot = false,
      pass = false;
    follow(who, 'walk', 3, (t) => {
      if (t > 1 && !shot) {
        shot = true;
        who.play(SHOT_LACES);
      }
      if (t > 1.3 && !pass) {
        pass = true;
        who.play(PASS_INSIDE);
      }
      for (const j of ['pelvis', 'head', 'hand_l', 'hand_r']) {
        const p = joint(who, j);
        const old = was.get(j);
        if (old && t > 0.1)
          expect(p.distanceTo(old) / DT, `${j} ${t}`).toBeLessThan(12);
        was.set(j, p);
      }
    });
  });
});

describe('strike', () => {
  test.each([0.2, 0.35, 0.6, 1.1])(
    'the foot is at the ball after %s s',
    (seconds) => {
      const who = man();
      const ball = who.world(
        who.meetPoint(SHOT_LACES, new Vector3()).add(new Vector3(0.2, 0, -0.2)),
        new Vector3(),
      );
      expect(who.strike(SHOT_LACES, seconds, ball)).toBe(0);
      expect(who.untilContact).toBeCloseTo(seconds, 5);
      let last = who.t;
      for (let i = 0; i < Math.round(seconds / DT); i += 1) {
        who.update(DT);
        expect(who.t).toBeGreaterThanOrEqual(last);
        last = who.t;
      }
      expect(who.t).toBeCloseTo(SHOT_LACES.contact, 1);
      // Ankle and ball: a foot is about 0.16 m long.
      expect(joint(who, 'foot_r').distanceTo(ball)).toBeLessThan(0.27);
      for (let i = 0; i < 120; i += 1) who.update(DT);
      // The body is back where the game has it.
      expect(who.root.position.distanceTo(who.at)).toBeLessThan(0.01);
      expect(who.busy).toBe(false);
    },
  );
  test('says how much is missing', () => {
    const who = man();
    expect(
      who.strike(SHOT_LACES, 0.4, new Vector3(0, 0.1, -3)),
    ).toBeGreaterThan(1);
  });
});

test('hands and feet go where they are led, and come back', () => {
  for (const [limb, name, place, near] of [
    ['handR', 'hand_r', new Vector3(0.3, 1.4, -0.45), 0.14],
    ['handL', 'hand_l', new Vector3(-0.2, 1.1, -0.5), 0.14],
    ['footR', 'foot_r', new Vector3(0.15, 0.3, -0.45), 0.25],
  ] as const) {
    const who = man();
    const rest = joint(who, name);
    for (let i = 0; i < 40; i += 1) {
      who.reachFor(limb, place);
      who.update(DT);
    }
    expect(joint(who, name).distanceTo(place), limb).toBeLessThan(near);
    for (let i = 0; i < 90; i += 1) who.update(DT);
    expect(joint(who, name).distanceTo(rest), limb).toBeLessThan(0.1);
  }
});

test('a push moves the body, not the place in the game', () => {
  const who = man();
  const at = who.at.clone();
  const head = joint(who, 'head');
  who.shove(2.5, 0);
  let most = 0;
  for (let i = 0; i < 90; i += 1) {
    who.update(DT);
    most = Math.max(most, joint(who, 'head').x - head.x);
  }
  expect(most).toBeGreaterThan(0.08);
  expect(most).toBeLessThan(0.6);
  expect(who.at.equals(at)).toBe(true);
  expect(joint(who, 'head').distanceTo(head)).toBeLessThan(0.05);
});
