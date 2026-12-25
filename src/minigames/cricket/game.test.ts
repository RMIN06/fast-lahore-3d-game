import { describe, expect, test } from 'vitest';
import type { Venue } from '../venue';
import { Robot } from '../sports/robot';
import type { Brain, RobotOptions } from '../sports/robot';
import { reachOf } from './ai';
import { DEG, wrap } from './batting';
import { batPlane, KINDS } from './bowling';
import { cricket } from './game';
import type { Cricket } from './game';

const venue = { id: 'x', label: 'x', y: 0, center: [0, 0] } as unknown as Venue;

/** Somebody who has read the help: aims at a gap, clicks, runs when called. */
const player =
  (smart: number): Brain<Cricket> =>
  (r, g) => {
    if (g.phase === 'menu') {
      r.once('ask', g.hud().question?.text, () =>
        r.press(r.now + 0.3, 'Digit1'),
      );
      return;
    }
    if (g.batting) {
      if (g.phase === 'ready' || g.phase === 'runup')
        r.once('aim', g.balls, () => {
          let aim = 0,
            best = -1;
          for (let d = -80; d <= 80; d += 5) {
            const a = d * DEG;
            const near = Math.min(
              ...g.play.men.map((m) =>
                Math.abs(wrap(Math.atan2(-m.z, g.ground.crease - m.x) - a)),
              ),
            );
            const v =
              smart * Math.min(near, 0.25) +
              (reachOf(g.ground, a) > 38 ? 0.1 : 0);
            if (v > best) {
              best = v;
              aim = a;
            }
          }
          r.look(g.yawFor(aim));
        });
      if (g.phase !== 'play') return;
      r.once('hit', g.balls, () => r.press(r.now + g.play.plan.bat - g.clock));
      if (g.play.phase === 'live' && !g.play.running && g.play.spare() > 0.35)
        r.once('run', `${g.balls}:${g.play.legs}`, () =>
          r.press(r.now, 'KeyW'),
        );
    } else if (g.phase === 'ready')
      r.once('bowl', g.balls, () => {
        r.press(r.now, `Digit${1 + (g.balls % KINDS.length)}`);
        r.look(...g.viewFor(batPlane(g.ground) - 5, -0.05));
        const from = r.now + 0.7;
        r.charge(from, 1.9);
      });
  };

const run = (mode: string, seed: number, o: RobotOptions = {}, smart = 1) => {
  const robot = new Robot({ seed, fps: 60, ...o });
  const game = cricket.start(robot.context(venue, { seed }), mode) as Cricket;
  const played = robot.play(game, player(smart), 1500);
  game.dispose();
  return { game, ...played };
};

describe('a cricket match from the first question to the last ball', () => {
  test('every mode ends, with sums that fit', () => {
    for (const mode of ['batting', 'bowling', 'match'])
      for (const seed of [1, 2, 3]) {
        const { result, game } = run(mode, seed, { timing: 0.04, fps: 30 });
        expect(result, `${mode} ${seed}`).toBeDefined();
        for (const i of game.match!.innings) {
          const off = i.batters.reduce((n, b) => n + b.runs, 0);
          expect(off + i.extras).toBe(i.runs);
        }
      }
  }, 180_000);

  test('the same hands play the same match at 20, 60 and uneven pictures', () => {
    const marks = ([20, 60, [20, 144]] as const).map((fps) => {
      const { game } = run('batting', 4, { timing: 0, fps });
      return game.match!.innings[0]!.marks[0];
    });
    expect(marks[1]).toBe(marks[0]);
    expect(marks[2]).toBe(marks[0]);
  }, 180_000);

  test('after the last replay the ball comes down before the break is over', () => {
    let ends = 0;
    for (const seed of [1, 2, 3, 5]) {
      const robot = new Robot({ seed, fps: 30, timing: 0.04 });
      const game = cricket.start(
        robot.context(venue, { seed }),
        'match',
      ) as Cricket;
      let phase = game.phase,
        flies = false;
      robot.play(game, player(1), 1500, (g) => {
        if (phase === 'break' && g.phase !== 'break') {
          ends += 1;
          expect(flies).toBe(false);
        }
        phase = g.phase;
        flies = g.play.phase !== 'dead';
      });
      game.dispose();
    }
    expect(ends).toBe(4);
  }, 60_000);

  test('a beginner scores, an expert mostly wins but not always', () => {
    let first = 0,
      won = 0;
    const N = 24;
    for (let seed = 1; seed <= N; seed += 1) {
      first += run('batting', seed, { timing: 0.085, aim: 0.3, fps: 30 }, 0)
        .result!.score.runs!;
      won += run('batting', seed, { timing: 0.03, aim: 0.03, fps: 30 }).result!
        .score.won!;
    }
    console.info(`beginner ${first / N} runs, expert ${won} of ${N}`);
    expect(first / N).toBeGreaterThan(4);
    expect(won).toBeGreaterThan(N / 2);
    expect(won).toBeLessThan(N);
  }, 300_000);

  test('a button held a moment too early starts the run, a tap does not', () => {
    for (const hold of [2, 0.05]) {
      const robot = new Robot({ seed: 3, fps: 60, timing: 0, reaction: 0 });
      const game = cricket.start(robot.context(venue), 'bowling') as Cricket;
      let since = -1;
      let ran = false;
      robot.play(
        game,
        (r) => {
          r.once('ask', game.hud().question?.text, () =>
            r.press(r.now + 0.3, 'Digit1'),
          );
          // In the short pause before he may run in.
          const { wait } = game as unknown as { wait: number };
          if (game.phase !== 'ready' || wait < 0.15 || since >= 0) return;
          since = r.now;
          r.charge(r.now + 0.03, hold);
        },
        12,
        (g) => {
          if (since >= 0 && robot.now < since + 1.5)
            ran ||= g.phase === 'runup';
        },
      );
      game.dispose();
      expect(since).toBeGreaterThan(0);
      expect(ran).toBe(hold > 1);
    }
  });

  test('a cricket ball let go on time lands on the mark', () => {
    const robot = new Robot({ seed: 2 });
    const game = cricket.start(robot.context(venue), 'bowling') as Cricket;
    const errors: number[] = [];
    let seen = 0;
    robot.play(game, player(1), 90, (g) => {
      if (g.phase !== 'play' || seen === g.balls) return;
      seen = g.balls;
      const { land } = g.play.plan;
      errors.push(Math.hypot(land!.x - g.mark.x, land!.z - g.mark.z));
    });
    game.dispose();
    expect(errors.length).toBeGreaterThan(4);
    for (const e of errors) expect(e).toBeLessThan(0.25);
  }, 30_000);
});
