import { afterAll, beforeAll, expect, test } from 'vitest';
import { createPhysicsWorld, initRapier } from '../../systems/physics';
import type { Rapier, World } from '../../systems/physics';
import type { FutsalEvent } from './events';
import type { Man } from './match';
import { openMatch } from './testing';
import type { Level } from './think';

// How good does it look when the computer plays against itself? Passes that
// arrive, shots, goals, how long somebody keeps the ball, and whether they all
// crowd round it. QUALITY=12 plays so many matches of each kind and shows it.

let R: Rapier, world: World;
beforeAll(async () => {
  R = await initRapier();
  world = createPhysicsWorld(R, [], {
    groundCenter: [0, 0],
    groundHalfSize: 1000,
  });
});
afterAll(() => world.free());

export function quality(size: 3 | 5, level: Level, count: number) {
  const sum = {
    passes: 0,
    arrived: 0,
    shots: 0,
    saves: 0,
    goals: 0,
    tackles: 0,
    outs: 0,
    /** Seconds one man, and one team, keeps the ball. */
    man: 0,
    team: 0,
    /** Men (no keepers) nearer than 3 m to the ball, and the share of time with four or more. */
    round: 0,
    crowd: 0,
    /** Metres between the outfield men of the side that has the ball. */
    wide: 0,
    play: 0,
  };
  let ticks = 0,
    spells = 0,
    turns = 0;
  for (let k = 0; k < count; k += 1) {
    const { match: g, robot } = openMatch(
      R,
      world,
      { size, half: 60, level, extra: 0, auto: true },
      { seed: k + 1, fps: 30 },
    );
    let flying: Man | undefined,
      had: Man | undefined,
      side = -1;
    g.onEvent = (e: FutsalEvent) => {
      if (e.type === 'pass') {
        sum.passes += 1;
        flying = g.men.find((m) => m.id === e.by);
      } else if (e.type === 'shot') sum.shots += 1;
      else if (e.type === 'save') sum.saves += 1;
      else if (e.type === 'tackle') sum.tackles += 1;
      else if (e.type === 'restart') {
        sum.outs += 1;
        flying = undefined;
      }
    };
    robot.play(
      g,
      () => {},
      400,
      () => {
        if (g.match.phase !== 'play') return;
        ticks += 1;
        const { owner } = g;
        if (owner && owner !== had) {
          if (flying && owner !== flying) {
            if (owner.team === flying.team) sum.arrived += 1;
            flying = undefined;
          }
          spells += 1;
          if (owner.team !== side) turns += 1;
          side = owner.team;
          had = owner;
        }
        if (owner) sum.man += 1;
        let near = 0,
          apart = 0,
          n = 0;
        for (const m of g.men) {
          if (m.keeper) continue;
          if (Math.hypot(m.who.at.x - g.ball.x, m.who.at.z - g.ball.z) < 3)
            near += 1;
          if (m.team !== side) continue;
          for (const o of g.men)
            if (o.n > m.n && o.team === m.team && !o.keeper) {
              apart += Math.hypot(
                m.who.at.x - o.who.at.x,
                m.who.at.z - o.who.at.z,
              );
              n += 1;
            }
        }
        sum.round += near;
        if (near >= 4) sum.crowd += 1;
        if (n) sum.wide += apart / n;
      },
    );
    const [a, b] = g.match.score;
    sum.goals += a + b;
    g.dispose();
  }
  const of = (n: number, by: number) => Number((n / (by || 1)).toFixed(2));
  return {
    passes: of(sum.passes, count),
    arrived: of(sum.arrived, sum.passes),
    shots: of(sum.shots, count),
    saves: of(sum.saves, count),
    goals: of(sum.goals, count),
    tackles: of(sum.tackles, count),
    outs: of(sum.outs, count),
    man: of(sum.man / 30, spells),
    team: of(ticks / 30, turns),
    round: of(sum.round, ticks),
    crowd: of(sum.crowd, ticks),
    wide: of(sum.wide, ticks),
    play: of(ticks / 30, count),
  };
}

const COUNT = Number(process.env.QUALITY ?? 0);
test.runIf(COUNT)('how it plays', { timeout: 3_600_000 }, () => {
  const lines: string[] = [];
  for (const size of [3, 5] as const)
    for (const level of ['easy', 'normal', 'hard'] as const)
      lines.push(
        `${size} v ${size} ${level} ${JSON.stringify(quality(size, level, COUNT))}`,
      );
  console.log(lines.join('\n'));
  expect(lines).toHaveLength(6);
});
