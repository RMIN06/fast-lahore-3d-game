import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPhysicsWorld, initRapier } from '../../systems/physics';
import type { Rapier, World } from '../../systems/physics';
import { rng } from '../../systems/npc';
import { Robot } from '../sports/robot';
import type { Venue } from '../venue';
import { Beginner } from './beginner';
import { Penalties } from './penalties';
import { Skilled } from './skilled';
import { openMatch } from './testing';
import type { Level } from './think';

// Are the three levels three steps, and can somebody good win each of them?
// LEVELS=16 plays so many matches of each kind and shows the numbers.

let R: Rapier, world: World;
beforeAll(async () => {
  R = await initRapier();
  world = createPhysicsWorld(R, [], {
    groundCenter: [0, 0],
    groundHalfSize: 1000,
  });
});
afterAll(() => world.free());

const LEVELS: readonly Level[] = ['easy', 'normal', 'hard'];
const LONG = Number(process.env.LEVELS ?? 0);
const show = (what: string, o: unknown) => {
  if (LONG) console.log(what, JSON.stringify(o));
};

/** Goals per match and the share of points (a draw is half). */
function matches(who: 'first' | 'good', level: Level, count: number) {
  const sum = { goals: 0, against: 0, points: 0, passes: 0 };
  for (let k = 0; k < count; k += 1) {
    const { match: g, robot } = openMatch(
      R,
      world,
      { size: k % 2 ? 5 : 3, half: 60, level, extra: 0 },
      { seed: k + 1, fps: 30, reaction: who === 'good' ? 0.2 : 0.25 },
    );
    const brain =
      who === 'good' ? new Skilled(rng(k + 77)) : new Beginner(rng(k + 77));
    robot.play(g, () => brain.play(robot, g), 400);
    const [a, b] = g.match.score;
    sum.goals += a / count;
    sum.against += b / count;
    sum.points += (a > b ? 1 : a === b ? 0.5 : 0) / count;
    sum.passes += g.tally.passes / count;
    g.dispose();
  }
  return sum;
}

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
/** Spread of the ring (m) and of the bar (s), when the dive comes, and how often to the right side. */
const HANDS = {
  first: { ring: 0.35, bar: 0.22, dive: 0.42, guess: 0.7 },
  good: { ring: 0.14, bar: 0.08, dive: 0.3, guess: 0.95 },
} as const;
function penalties(who: keyof typeof HANDS, level: Level, count: number) {
  const hand = HANDS[who];
  const sum = { goals: 0, saves: 0, won: 0 };
  for (let seed = 1; seed <= count; seed += 1) {
    const robot = new Robot({ seed, reaction: 0.1, fps: 30 });
    const game = new Penalties(robot.context(venue, { seed }), level);
    const random = rng(seed + 500);
    const spread = (by: number) => (random() + random() - 1) * 1.6 * by;
    robot.play(
      game,
      (r, g) => {
        const { phase, kicks, mark, since, far } = g.state;
        const n = kicks.length;
        if (phase === 'aim')
          r.once('kick', n, () => {
            // On Easy the ring already waits beside the keeper.
            const from = level === 'easy' ? (n % 4 ? -0.8 : 0.8) : 0;
            const side = from || (random() < 0.5 ? -1 : 1);
            const to = Math.sign(side) * 1.12 + spread(hand.ring);
            r.look(g.stage.yaw - Math.atan((to - from) / far) / 0.6, -0.03);
            r.charge(
              r.now + 0.6,
              Math.max(
                0.05,
                (level === 'easy' ? 0.64 : 0.7) + spread(hand.bar),
              ),
              'KeyK',
            );
          });
        if (phase === 'their-flight')
          r.once('dive', n, () => {
            const right = random() < hand.guess;
            r.press(
              r.now - since + hand.dive + spread(0.1),
              mark.b > 0 === right ? 'KeyA' : 'KeyD',
              0.2,
            );
          });
      },
      200,
    );
    const { kicks } = game.state;
    const of = (team: 0 | 1) => kicks.filter((k) => k.team === team);
    const mine = of(0).filter((k) => k.scored).length,
      theirs = of(1).filter((k) => k.scored).length;
    sum.goals += mine / of(0).length / count;
    sum.saves += (1 - theirs / of(1).length) / count;
    sum.won += Number(mine > theirs) / count;
    game.dispose();
  }
  return sum;
}

describe('three levels', () => {
  test(
    'penalties: each level is a step, and a good hand wins each',
    {
      timeout: 600_000,
    },
    () => {
      const [easy, normal, hard] = LEVELS.map((level) => {
        const first = penalties('first', level, LONG ? 30 : 8),
          good = penalties('good', level, LONG ? 30 : 8);
        show(`penalties ${level}`, { first, good });
        return { first, good };
      });
      expect(easy!.first.won).toBeGreaterThan(normal!.first.won + 0.1);
      expect(normal!.first.won).toBeGreaterThan(hard!.first.won + 0.05);
      expect(normal!.good.won).toBeGreaterThan(hard!.good.won + 0.05);
      expect(hard!.good.won).toBeGreaterThan(0.4);
    },
  );

  test.runIf(LONG)('matches', { timeout: 3_600_000 }, () => {
    const only = process.env.ONLY?.split(',') ?? LEVELS;
    for (const who of ['good', 'first'] as const)
      for (const level of LEVELS.filter((l) => only.includes(l)))
        show(`${who} ${level}`, matches(who, level, LONG));
  });
});
