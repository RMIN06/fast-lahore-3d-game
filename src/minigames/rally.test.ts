import { describe, expect, test } from 'vitest';
import { badminton } from './badminton/game';
import { campus, layouts } from './classroom/testing';
import { RallyGame } from './rally-game';
import { Robot } from './sports/robot';
import type { RobotOptions } from './sports/robot';
import { tabletennis } from './tabletennis/game';
import { venueOf } from './venue';

const GAMES = {
  badminton: [badminton, venueOf(campus, layouts, { area: 'area:badminton' })!],
  tabletennis: [
    tabletennis,
    venueOf(campus, layouts, { space: 'C-B1-TABLETENNIS' })!,
  ],
} as const;

/** Hits every ball `off` seconds from the right moment, plus its error. */
function play(id: keyof typeof GAMES, options: RobotOptions, off = 0) {
  const [def, venue] = GAMES[id];
  const robot = new Robot({ seed: 4, reaction: 0.15, ...options });
  const game = def.start(
    robot.context(venue, { seed: 9 }),
    'quick',
  ) as RallyGame;
  let n = 0,
    was: number | undefined;
  const { result } = robot.play(
    game,
    (r, g) => {
      const { left, held, busy, score } = g.state;
      if (g.phase === 'serve-you' && held && !busy)
        r.once('serve', score[0] * 100 + score[1], () => r.press(r.now + 1.5));
      // A new ball on its way.
      if (left !== undefined && was === undefined) n += 1;
      was = left;
      if (left !== undefined && !busy)
        r.once('ball', n, () => {
          r.look(g.stage.yaw - (n % 2 ? 0.25 : -0.25));
          r.press(r.now + left + off);
        });
    },
    400,
  );
  game.dispose();
  expect(result, id).toBeDefined();
  return { ...(result!.score as { you: number; them: number }), n };
}

describe.each(['badminton', 'tabletennis'] as const)('%s', (id) => {
  test('the same game at 20, 30, 60 and uneven pictures', () => {
    const human = { timing: 0.05, aim: 0.05 };
    const runs = ([20, 30, 60, [20, 144]] as const).map((fps) =>
      play(id, { ...human, fps }),
    );
    for (const run of runs) expect(run).toEqual(runs[0]);
  }, 90_000);
  test('good timing wins, bad timing loses', () => {
    const points = (timing: number) =>
      [1, 2, 3].reduce((n, seed) => {
        const { you, them } = play(id, { seed, timing });
        return n + you - them;
      }, 0);
    const good = points(0.03),
      bad = points(0.25);
    expect(good, `${good} and ${bad}`).toBeGreaterThan(4);
    expect(bad, `${good} and ${bad}`).toBeLessThan(0);
  }, 90_000);
});
