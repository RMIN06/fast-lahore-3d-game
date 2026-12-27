import { describe, expect, test } from 'vitest';
import { campus, layouts } from '../classroom/testing';
import { Robot } from '../sports/robot';
import type { RobotOptions } from '../sports/robot';
import { venueOf } from '../venue';
import { Shooting } from './shooting';

const venue = venueOf(campus, layouts, { area: 'area:basketball' })!;

/** Free throws, holding the button for `hold` seconds. */
function play(options: RobotOptions, hold: number, turnAfter = 0) {
  const robot = new Robot({ seed: 3, reaction: 0.1, ...options });
  const game = new Shooting(robot.context(venue, { seed: 2 }), 'freethrows');
  game.act('go');
  const speeds: number[][] = [];
  const told: string[] = [];
  let end = Infinity;
  const { result } = robot.play(
    game,
    (r, g) => {
      const { ready, attempts, air, message, goal, rim } = g.seen;
      if (air)
        r.once('air', g.launched.lengthSq(), () => {
          speeds.push([g.launched.x, g.launched.y, g.launched.z]);
        });
      if (ready)
        r.once('shot', attempts, () => {
          r.look(Math.atan2(goal.x - rim[0], goal.z - rim[2]));
          end = r.charge(r.now + 0.15, hold);
        });
      // The hand moves on after the shot.
      if (r.now > end + 0.01) {
        end = Infinity;
        r.player.setYaw(r.player.yaw() + turnAfter);
      }
      told[attempts] = message;
    },
    200,
  );
  game.dispose();
  expect(result).toBeDefined();
  return { made: result!.score.made!, speeds, told };
}

describe('basketball', () => {
  test('the same shots at 20, 30, 60 and uneven pictures', () => {
    const human = { timing: 0.05, aim: 0.02 };
    const runs = ([20, 30, 60, [20, 144]] as const).map((fps) =>
      play({ ...human, fps }, 0.72),
    );
    for (const run of runs.slice(1)) {
      expect(run.told).toEqual(runs[0]!.told);
      expect(run.speeds).toHaveLength(10);
      run.speeds.forEach((v, i) =>
        v.forEach((x, k) => expect(x).toBeCloseTo(runs[0]!.speeds[i]![k]!, 5)),
      );
    }
  }, 60_000);
  test('the aim of the moment you let go counts, not where you look after', () => {
    expect(play({ fps: 20 }, 0.72, 0.5).made).toBe(10);
  }, 60_000);
  test('a good hand scores clearly more often than a bad one', () => {
    const made = (timing: number, aim: number) =>
      [1, 2, 3].reduce(
        (n, seed) => n + play({ seed, timing, aim }, 0.72).made,
        0,
      );
    const good = made(0.03, 0.015),
      bad = made(0.2, 0.08);
    expect(good, `${good} and ${bad} of 30`).toBeGreaterThan(20);
    expect(bad, `${good} and ${bad} of 30`).toBeLessThan(good * 0.6);
  }, 60_000);
  test.each([60, 144])(
    'nobody freezes in the shootout at %i pictures: the button may be down early',
    (fps) => {
      const robot = new Robot({ seed: 3, reaction: 0, timing: 0, aim: 0, fps });
      const game = new Shooting(robot.context(venue, { seed: 2 }), 'shootout');
      game.act('go');
      const { result } = robot.play(
        game,
        (r, g) => {
          const { ready, attempts, goal, rim } = g.seen;
          if (!ready) return;
          r.once('shot', attempts, () => {
            r.look(Math.atan2(goal.x - rim[0], goal.z - rim[2]));
            r.charge(r.now, 0.72);
          });
        },
        120,
      );
      game.dispose();
      expect(result).toBeDefined();
      expect(result!.score.attempts).toBeGreaterThan(12);
    },
    60_000,
  );
  test.each(['freethrows', 'shootout'] as const)(
    '%s: what is let go anywhere in the green goes in',
    (mode) => {
      for (const share of [0.03, 0.3, 0.97]) {
        const robot = new Robot({ seed: 3, reaction: 0, timing: 0, aim: 0 });
        const game = new Shooting(robot.context(venue, { seed: 2 }), mode);
        game.act('go');
        const { result } = robot.play(
          game,
          (r, g) => {
            const { ready, attempts, zone } = g.seen;
            const [from, to] = zone.green;
            if (!ready || to <= from) return;
            // A full bar takes 1.1 s.
            r.once('shot', attempts, () => {
              r.charge(r.now, (from + (to - from) * share) * 1.1);
            });
          },
          120,
        );
        game.dispose();
        const { made, attempts } = result!.score;
        expect(attempts).toBeGreaterThan(9);
        // The last one of the shootout may still be in the air.
        expect(made, `${share}`).toBeGreaterThanOrEqual(attempts! - 1);
      }
    },
    60_000,
  );
});
