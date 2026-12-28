import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { Robot } from '../sports/robot';
import type { RobotOptions } from '../sports/robot';
import { FUTSAL_GOAL } from '../sports/courts';
import type { Venue } from '../venue';
import { Penalties } from './penalties';
import { airTime, lookAt, saves, shotAt, theirShot } from './penalty';

const venue: Venue = {
  id: 'area:futsal',
  label: 'Futsal',
  y: 0,
  center: [0, 0],
  u: [1, 0],
  v: [0, 1],
  length: 30,
  width: 16,
};

describe('penalty rules', () => {
  test('height counts, and too much power lifts the ball over the bar', () => {
    const look = lookAt(0, 0.12, 6);
    expect(shotAt(look, 0.7, 0.1).h).toBe(look.h);
    expect(shotAt(look, 1, 0.1).h).toBeGreaterThan(2);
    expect(lookAt(0, -0.1, 6).h).toBeLessThan(look.h);
    expect(lookAt(-0.2, 0, 6).b).toBeGreaterThan(0.5);
  });
  test('a keeper needs time: soft shots are saved, hard corners go in', () => {
    const dive = { at: 0.22, side: 1 } as const;
    expect(saves({ b: 1.3, h: 0.3 }, airTime(0.3), dive)).toBe(true);
    expect(saves({ b: 1.3, h: 0.3 }, airTime(0.75), dive)).toBe(false);
    // The same distance to the side, but higher.
    expect(saves({ b: 0.9, h: 0.6 }, airTime(0.75), dive)).toBe(true);
    expect(saves({ b: 0.9, h: 1.85 }, airTime(0.75), dive)).toBe(false);
    expect(saves({ b: -1, h: 0.3 }, 0.6, dive)).toBe(false);
    expect(saves({ b: 0.3, h: 0.5 }, 0.4)).toBe(true);
    expect(saves({ b: 1, h: 0.5 }, 0.6)).toBe(false);
  });
  test('whoever dives long before the kick is sent the wrong way', () => {
    const r = rng(4);
    for (let i = 0; i < 40; i += 1)
      expect(theirShot(r, { at: -0.4, side: 1 }).b).toBeLessThan(0);
  });
});

/**
 * Aims at `b`, `h` with `power` and dives after `wait` seconds, or never.
 */
function play(
  options: RobotOptions,
  seed: number,
  [b, h, power]: readonly [number, number, number],
  wait: number,
) {
  const robot = new Robot({ seed, reaction: 0.05, ...options });
  const game = new Penalties(robot.context(venue, { seed }), 'normal');
  const marks: { b: number; h: number }[] = [];
  const log: string[] = [];
  const { result } = robot.play(
    game,
    (r, g) => {
      const { phase, kicks, mark, since, far, pending } = g.state;
      const n = kicks.length;
      if (phase === 'aim')
        r.once('kick', n, () => {
          const side = n % 4 ? -1 : 1;
          r.look(
            g.stage.yaw - Math.atan((side * b) / far) / 0.6,
            Math.atan((h - 0.95) / far) / 0.6,
          );
          r.charge(r.now + 0.5, power);
        });
      if (phase === 'flight') marks[n] = { ...mark };
      if (phase === 'their-flight')
        r.once('dive-now', n, () => {
          if (wait < 9)
            r.press(r.now - since + wait, mark.b > 0 ? 'KeyA' : 'KeyD', 0.2);
        });
      if (pending) log[n] = pending.label;
    },
    200,
  );
  game.dispose();
  expect(result).toBeDefined();
  const { kicks } = game.state;
  return {
    marks: marks.filter(Boolean),
    log,
    scored: kicks.filter((k) => k.team === 0 && k.scored).length,
    mine: kicks.filter((k) => k.team === 0).length,
    kept: kicks.filter((k) => k.team === 1 && !k.scored).length,
    theirs: kicks.filter((k) => k.team === 1).length,
  };
}
const sum = (runs: ReturnType<typeof play>[]) => ({
  goals:
    runs.reduce((n, r) => n + r.scored, 0) /
    runs.reduce((n, r) => n + r.mine, 0),
  saves:
    runs.reduce((n, r) => n + r.kept, 0) /
    runs.reduce((n, r) => n + r.theirs, 0),
});
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const CORNER = [1.25, 0.4, 0.74] as const;

describe('penalty shootout', () => {
  test(
    'the same shootout at 20, 30, 60 and uneven pictures',
    { timeout: 60_000 },
    () => {
      for (const seed of [1, 2, 3]) {
        const human = { timing: 0.03, aim: 0.02, reaction: 0.3 };
        const runs = ([20, 30, 60, [20, 144]] as const).map((fps) =>
          play({ ...human, fps }, seed, CORNER, 0.3),
        );
        for (const run of runs.slice(1)) {
          expect(run.log).toEqual(runs[0]!.log);
          run.marks.forEach((m, i) => {
            expect(m.b).toBeCloseTo(runs[0]!.marks[i]!.b, 6);
            expect(m.h).toBeCloseTo(runs[0]!.marks[i]!.h, 6);
          });
        }
      }
    },
  );

  test('the ball crosses the line at the ring', () => {
    const robot = new Robot({ fps: 30 });
    const game = new Penalties(robot.context(venue), 'normal');
    let near = Infinity;
    robot.play(
      game,
      (r, g) => {
        r.once('go', 0, () => {
          r.look(g.stage.yaw - 0.3, 0.15);
          r.charge(0.5, 0.9);
        });
      },
      3,
      (g) => {
        if (g.phase !== 'flight') return;
        const { mark } = g.state;
        const a = g.stage.a(g.ball.x, g.ball.z) - g.half;
        if (Math.abs(a) < 0.35)
          near = Math.min(
            near,
            Math.hypot(
              g.stage.b(g.ball.x, g.ball.z) - mark.b,
              g.ball.y - mark.h,
            ),
          );
      },
    );
    game.dispose();
    expect(near).toBeLessThan(0.12);
  });

  test('good shots and quick dives beat bad ones', { timeout: 60_000 }, () => {
    const human = { timing: 0.03, aim: 0.015 };
    const good = sum(SEEDS.map((s) => play(human, s, CORNER, 0.3)));
    const soft = sum(SEEDS.map((s) => play(human, s, [0.8, 0.6, 0.3], 9)));
    const wild = sum(SEEDS.map((s) => play(human, s, [1.2, 1.4, 1], 0.5)));
    if (process.env.SHOW) console.log(JSON.stringify({ good, soft, wild }));
    expect(good.goals).toBeGreaterThan(0.6);
    expect(good.saves).toBeGreaterThan(0.55);
    expect(good.saves).toBeLessThan(0.98);
    expect(soft.goals).toBeLessThan(0.3);
    expect(soft.saves).toBeLessThan(0.35);
    expect(wild.goals).toBeLessThan(0.2);
    expect(wild.saves).toBeLessThan(good.saves);
  });
});

describe('with the keys alone', () => {
  /** A shootout: the ring to a corner, K for `hold` seconds, A or D when it goes. */
  const keys = (seed: number, level: 'easy' | 'normal', hold: number) => {
    const robot = new Robot({ seed, reaction: 0.25, fps: [30, 60] });
    const game = new Penalties(robot.context(venue, { seed }), level);
    robot.play(
      game,
      (r, g) => {
        const { phase, kicks, mark, since } = g.state;
        const n = kicks.length;
        if (phase === 'aim') {
          r.once('kick', n, () => r.charge(r.now + 0.7, hold, 'KeyK'));
          r.walk(-1, n % 4 ? -1 : 1);
        } else r.walk();
        if (phase === 'flight') {
          expect(Math.abs(mark.b)).toBeLessThan(FUTSAL_GOAL.width / 2 - 0.2);
          expect(Math.abs(mark.b)).toBeGreaterThan(1);
        }
        if (phase === 'their-flight')
          r.once('dive', n, () =>
            r.press(r.now - since + 0.3, mark.b > 0 ? 'KeyA' : 'KeyD', 0.2),
          );
      },
      200,
    );
    game.dispose();
    const { kicks } = game.state;
    return [
      kicks.filter((k) => k.team === 0 && k.scored).length,
      kicks.filter((k) => k.team === 0).length,
    ] as const;
  };
  test('the ring goes to a corner and stays between the posts', () => {
    let goals = 0,
      all = 0;
    for (const seed of [1, 2, 3, 4]) {
      const [a, b] = keys(seed, 'normal', 0.7);
      goals += a;
      all += b;
    }
    expect(goals / all).toBeGreaterThan(0.55);
  });
  test('on Easy a tap or a bar held too long still scores', () => {
    for (const hold of [0.1, 1.5]) {
      let goals = 0,
        all = 0;
      for (const seed of [1, 2, 3, 4]) {
        const [a, b] = keys(seed, 'easy', hold);
        goals += a;
        all += b;
      }
      expect(goals / all, `${hold}`).toBeGreaterThan(0.6);
    }
  });
});

describe('before the first kick', () => {
  test('from the phone it asks for the level; Begin starts the kicks', () => {
    const robot = new Robot({ seed: 1 });
    const game = new Penalties(robot.context(venue, { seed: 1 }));
    robot.frame(game);
    const rows = game.hud().setup?.rows ?? [];
    expect(rows.map((r) => r.id)).toContain('level');
    game.act?.('level:hard');
    game.act?.('go');
    robot.frame(game);
    expect(game.hud().setup).toBeUndefined();
    game.dispose();
  });
  test('after a match the level is known: nothing is asked', () => {
    const robot = new Robot({ seed: 1 });
    const game = new Penalties(robot.context(venue, { seed: 1 }), 'easy');
    robot.frame(game);
    expect(game.hud().setup).toBeUndefined();
    game.dispose();
  });
});
