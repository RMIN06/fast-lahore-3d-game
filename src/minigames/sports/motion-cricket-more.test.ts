import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { Athlete, sample } from './athlete';
import type { Motion, Stance, Tracks } from './athlete';
import { BAT_DRIVE, BAT_READY, CROUCH, EASY, FIELD_READY } from './motion';
import { RUN_WITH_BAT } from './motion-cricket';
import * as more from './motion-cricket-more';
import { Players } from './players';

// Every new cricket motion is played on a body made of average joints: no
// foot or bat under the ground, both hands on the bat, back in the stance.

const { STROKES, WIND_UP } = more;
const all = Object.entries(more).filter(
  (e): e is [string, Motion] =>
    typeof e[1] === 'object' && 'tracks' in e[1] && 'contact' in e[1],
);
const RUNNER = ['CREASE_TURN', 'BAT_SLIDE', 'FULL_DIVE', 'REVIEW_SIGN'];
const isBat = (name: string) => /^(BAT_|STEP_)/.test(name) && !isRunner(name);
const isRunner = (name: string) => RUNNER.includes(name);
const stanceOf = (name: string): Stance =>
  isBat(name)
    ? BAT_READY
    : isRunner(name)
      ? RUN_WITH_BAT
      : /KEEPER|GLOVE|ONE_HAND/.test(name)
        ? CROUCH
        : name === 'SIGNAL_TV'
          ? EASY
          : FIELD_READY;

// The breath of a body begins anywhere: here always at the same place.
beforeAll(() => void vi.spyOn(Math, 'random').mockReturnValue(0.5));
afterAll(() => vi.restoreAllMocks());

const DT = 1 / 120;
const p = new Vector3(),
  q = new Vector3();

interface Seen {
  who: Athlete;
  t: number;
}
function run(name: string, m: Motion, each: (s: Seen) => void) {
  const who = new Athlete(
    new Players().figure({ id: 'x', body: 'male', shirt: '#808080' }),
    stanceOf(name),
  );
  if (isBat(name) || isRunner(name)) {
    who.holdThing(new Object3D());
  }
  who.place(0, 0, 0, 0);
  for (let i = 0; i < 120; i += 1) who.update(DT);
  const before = joints(who);
  who.play(m);
  for (let t = DT; who.busy && t < 5; t += DT) {
    who.update(DT);
    each({ who, t });
  }
  for (let i = 0; i < 90; i += 1) who.update(DT);
  return { who, before };
}
const joints = (who: Athlete) =>
  [...who.solver.joints.values()].map((j) => j.at.clone());

test('all motions of the plan are there', () => {
  expect(all.map(([n]) => n).sort()).toEqual(
    [
      'STEP_FRONT',
      'STEP_BACK',
      'BAT_PUNCH',
      'BAT_FLICK',
      'BAT_SLOG_SWEEP',
      'BAT_HOOK',
      'BAT_UPPER_CUT',
      'BAT_STEP_OUT',
      'KEEPER_TAKE',
      'GLOVE_DIVE_RIGHT',
      'GLOVE_DIVE_LEFT',
      'ONE_HAND_RIGHT',
      'ONE_HAND_LEFT',
      'SLIDE_STOP_RIGHT',
      'SLIDE_STOP_LEFT',
      'THROW_SIDE',
      'THROW_ON_RUN',
      'CREASE_TURN',
      'BAT_SLIDE',
      'FULL_DIVE',
      'REVIEW_SIGN',
      'SIGNAL_TV',
    ].sort(),
  );
});

describe.each(all)('%s', (name, m) => {
  test('contact and rows are in order', () => {
    expect(m.contact).toBeGreaterThan(0);
    expect(m.contact).toBeLessThan(m.seconds);
    for (const [key, rows] of Object.entries(m.tracks) as [
      keyof Tracks,
      number[][],
    ][]) {
      const width = /step|toe|curl|wrist|twist|reach|both/.test(key) ? 3 : 4;
      rows.forEach((row, i) => {
        expect(row.length, `${key} ${i}`).toBe(width);
        expect(row.every(Number.isFinite), `${key} ${i}`).toBe(true);
        if (i) expect(row[0], `${key} ${i}`).toBeGreaterThan(rows[i - 1]![0]!);
        expect(row[0], `${key} ${i}`).toBeLessThanOrEqual(m.seconds + 1e-9);
      });
    }
  });

  test('nothing goes through the ground or leaves the hands', () => {
    const low: Record<string, number> = {};
    let apart = 0;
    const seen = (what: string, y: number, room: number) => {
      low[what] = Math.min(low[what] ?? Infinity, y - room);
    };
    run(name, m, ({ who, t }) => {
      const { solver, posture } = who;
      const at = (j: string) => solver.joints.get(j)!.at.y;
      for (const s of ['l', 'r']) {
        seen('foot', at(`foot_${s}`), 0.03);
        seen('knee', at(`calf_${s}`), 0.04);
        seen('hand', at(`hand_${s}`), 0.02);
        seen('elbow', at(`lowerarm_${s}`), 0.03);
        seen('shoulder', at(`upperarm_${s}`), 0.08);
      }
      seen('pelvis', at('pelvis'), 0.09);
      seen('head', at('head'), 0.08);
      if (!isBat(name) && !isRunner(name)) return;
      seen('bat', who.tip(0.72, p).y, 0);
      if (posture.both > 0.99 && t > 0.1) {
        // Where the left palm should be: ten centimetres down the handle.
        who.tip(-posture.gap * solver.scale, p);
        apart = Math.max(apart, who.palm(0, q).distanceTo(p));
      }
    });
    for (const [what, y] of Object.entries(low))
      expect(y, what).toBeGreaterThan(-0.02);
    expect(apart).toBeLessThan(0.035);
  });

  test('ends where it began', () => {
    const { who, before } = run(name, m, () => {});
    joints(who).forEach((at, i) =>
      expect(at.distanceTo(before[i]!)).toBeLessThan(0.12),
    );
  });

  test('no joint jumps', () => {
    let last: Vector3[] | undefined,
      most = 0;
    run(name, m, ({ who }) => {
      const now = joints(who);
      if (last)
        now.forEach((at, i) => {
          most = Math.max(most, at.distanceTo(last![i]!) / DT);
        });
      last = now;
    });
    // A hand at the end of a hard swing: about 12 m/s.
    expect(most).toBeLessThan(15);
  });
});

describe('strokes', () => {
  test.each(Object.entries(STROKES))(
    '%s goes on from the wound-up bat',
    (_, { motion, foot }) => {
      expect(motion.contact).toBe(BAT_DRIVE.contact);
      const from = WIND_UP[foot],
        // `windUp(…, 0.2)` waits here.
        t = from.contact - 0.2;
      for (const key of ['handR', 'dir', 'face', 'footL', 'footR'] as const) {
        const a = from.tracks[key],
          b = motion.tracks[key];
        if (!a || !b) continue;
        for (const c of [1, 2, 3])
          expect(Math.abs(sample(a, t, c) - sample(b, t, c)), key).toBeLessThan(
            0.16,
          );
      }
    },
  );

  test('the bat really meets the ball where the motion says', () => {
    for (const [name, { motion }] of Object.entries(STROKES)) {
      let best = Infinity;
      const goal = new Vector3();
      run('BAT_', motion, ({ who, t }) => {
        who.meetPoint(motion, goal);
        if (Math.abs(t - motion.contact) < DT)
          best = Math.min(best, who.tip(0.6, p).distanceTo(goal));
      });
      expect(best, name).toBeLessThan(0.09);
    }
  });

  test('each is hit at its own height', () => {
    const who = new Athlete(
      new Players().figure({ id: 'x', body: 'male', shirt: '#808080' }),
      BAT_READY,
    );
    const y = (m: Motion) => who.meetPoint(m, p).y / who.solver.scale;
    expect(y(more.BAT_FLICK)).toBeLessThan(0.45);
    expect(y(more.BAT_SLOG_SWEEP)).toBeLessThan(0.6);
    expect(y(more.BAT_PUNCH)).toBeGreaterThan(0.55);
    expect(y(more.BAT_HOOK)).toBeGreaterThan(1.3);
    expect(y(more.BAT_UPPER_CUT)).toBeGreaterThan(1.1);
  });
});
