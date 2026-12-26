import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPhysicsWorld, initRapier } from '../../systems/physics';
import type { Rapier, World } from '../../systems/physics';
import type { FutsalEvent } from './events';
import type { FutsalMatch, MatchPlan } from './match';
import { alone, closest, lookAt, openMatch, put } from './testing';

let R: Rapier, world: World;
beforeAll(async () => {
  R = await initRapier();
  world = createPhysicsWorld(R, [], {
    groundCenter: [0, 0],
    groundHalfSize: 1000,
  });
});
afterAll(() => world.free());

const PLAN: MatchPlan = {
  size: 3,
  half: 120,
  level: 'normal',
  extra: 0,
  view: 'behind',
};
const court = (g: FutsalMatch) => ({
  a: g.stage.a(g.ball.x, g.ball.z),
  b: g.stage.b(g.ball.x, g.ball.z),
  h: g.ball.y - g.stage.court.y,
});

describe('the computer plays against itself', () => {
  // MATCHES=30 for the long run.
  const matches = Number(process.env.MATCHES ?? 8);
  test(
    `${matches} matches: goals, places, and the ball never lies still`,
    { timeout: 40_000 * matches },
    () => {
      let goals = 0;
      let first = 0;
      const seen = new Set<string>();
      for (let k = 0; k < matches; k += 1) {
        const { match: g, robot } = openMatch(
          R,
          world,
          { ...PLAN, size: k % 2 ? 5 : 3, auto: true },
          { seed: k + 1, fps: [20, 40] },
        );
        let still = 0,
          tight = Infinity,
          touching = 0,
          longest = 0,
          worst = 0,
          apart = 0,
          n = 0;
        const { seconds } = robot.play(
          g,
          () => {},
          500,
          () => {
            const gap = closest(g);
            tight = Math.min(tight, gap);
            touching = gap < 0.45 ? touching + 1 : 0;
            longest = Math.max(longest, touching);
            const { phase, restart } = g.match;
            if (restart) seen.add(restart.kind);
            if (phase !== 'play') {
              still = 0;
              return;
            }
            still = g.ball.speed < 0.15 ? still + 1 / 30 : 0;
            worst = Math.max(worst, still);
            const { a, b } = court(g);
            const { lines } = g.pitch;
            // Out of the lines means out of play.
            if (g.ball.speed > 0.01) {
              expect(Math.abs(a)).toBeLessThan(lines.end + lines.r + 0.7);
              expect(Math.abs(b)).toBeLessThan(lines.side + lines.r + 0.7);
            }
            for (const m of g.men) {
              if (m.keeper) continue;
              let d = Infinity;
              for (const o of g.men)
                if (o !== m && o.team === m.team && !o.keeper)
                  d = Math.min(
                    d,
                    Math.hypot(
                      o.who.at.x - m.who.at.x,
                      o.who.at.z - m.who.at.z,
                    ),
                  );
              apart += d;
              n += 1;
            }
          },
        );
        expect(g.result(), 'the match ends').toBeDefined();
        expect(seconds).toBeLessThan(330);
        expect(worst, 'ball lies still in play').toBeLessThan(3);
        // Hips: a dive or a slide can swing them together for one step
        // (0.44 seen); the next step takes them apart again.
        expect(longest, 'steps with bodies in each other').toBeLessThan(2);
        expect(tight, 'bodies overlap').toBeGreaterThan(0.38);
        expect(apart / n, 'team-mates keep apart').toBeGreaterThan(3);
        const [x, y] = g.match.score;
        goals += x + y;
        first += x;
        expect(x + y).toBeLessThan(16);
        g.dispose();
      }
      expect(goals / matches).toBeGreaterThan(2);
      expect(goals / matches).toBeLessThan(10);
      // Nobody wins only because of the side.
      expect(first / goals).toBeGreaterThan(0.25);
      expect(first / goals).toBeLessThan(0.75);
      for (const kind of ['kickoff', 'kickin', 'clearance'])
        expect(seen).toContain(kind);
    },
  );
});

describe('you play', () => {
  test('the ball lands where the mark is, at every frame rate', () => {
    for (const fps of [20, 60, 144])
      for (const [a, b, ta, tb, h] of [
        [8, 0, 15.8, 1.2, 1.6],
        [6, 5, 15.8, -1.1, 0.4],
        [11, -4, 15.8, 0.8, 1.9],
        [2, -6, 15.8, 0, 1],
        [-6, 3, -15.8, -1, 1.3],
        [0, 0, 5, 6, 0.1],
      ] as const) {
        const { match: g, robot } = openMatch(R, world, PLAN, { fps });
        robot.frame(g);
        alone(robot, g, a, b);
        const ahead = Math.sign(ta - a) * 0.6;
        g.drop(a + ahead, b);
        for (let i = 0; i < fps / 2; i += 1) robot.frame(g);
        const { yaw, pitch } = lookAt(g, ta, tb, h);
        robot.look(yaw, pitch);
        robot.charge(robot.now + 0.05, 0.5);
        let least = Infinity;
        const { x, y, z } = g.stage.p(ta, tb, h);
        const from = robot.now;
        let left = 0;
        for (let i = 0; i < fps * 2.2; i += 1) {
          robot.frame(g);
          if (!left && g.tally.shots) left = robot.now - from;
          // Between two frames the ball flies on.
          const { ball } = g;
          const ux = ball.vx * (1 / fps),
            uy = ball.vy * (1 / fps),
            uz = ball.vz * (1 / fps);
          const l = ux * ux + uy * uy + uz * uz || 1;
          const k = Math.max(
            -1,
            Math.min(
              0,
              ((x - ball.x) * ux + (y - ball.y) * uy + (z - ball.z) * uz) / l,
            ),
          );
          least = Math.min(
            least,
            Math.hypot(
              ball.x + ux * k - x,
              ball.y + uy * k - y,
              ball.z + uz * k - z,
            ),
          );
        }
        const what = `${fps} per second from ${a},${b} to ${ta},${tb},${h}`;
        expect(g.tally.shots, what).toBe(1);
        // The button is let go after 0.55 s.
        expect(left - 0.55, what).toBeLessThan(0.06 + 1.6 / fps);
        expect(least, what).toBeLessThan(0.22);
        g.dispose();
      }
  });

  test('the camera never looks through the fence', () => {
    const { match: g, robot } = openMatch(R, world, PLAN);
    robot.frame(g);
    const { edge, center } = g.stage.court;
    const from = g.stage.p(0, 0),
      to = from.clone();
    for (const [a, b] of [
      [0, 9],
      [16.5, 8.6],
      [-16.5, -8.6],
      [16.5, 0],
    ] as const) {
      alone(robot, g, a, b);
      for (let yaw = 0; yaw < 6.3; yaw += 0.4) {
        g.view(yaw, 0, from, to);
        for (let i = 0; i < edge.length; i += 1) {
          const p = edge[i]!,
            q = edge[(i + 1) % edge.length]!;
          const side = (x: number, z: number) =>
            ((q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0])) /
            Math.hypot(q[0] - p[0], q[1] - p[1]);
          const d = side(from.x, from.z) * Math.sign(side(...center));
          expect(d, `${a},${b} yaw ${yaw}`).toBeGreaterThan(0.3);
        }
      }
    }
    g.dispose();
  });

  test('a click 0.3 s too early still kicks, one much too early does not', () => {
    for (const fps of [20, 60])
      for (const [early, kicks] of [
        [0.3, 1],
        [0.7, 0],
      ] as const) {
        const { match: g, robot } = openMatch(R, world, PLAN, { fps });
        robot.frame(g);
        alone(robot, g, 0, 0);
        // It rolls towards you and is in reach after about a second.
        g.drop(6.3, 0);
        const u = g.stage.court.u;
        g.ball.vx = -u[0] * 5.3;
        g.ball.vz = -u[1] * 5.3;
        robot.press(robot.now + 1 - early, 'Mouse0', 0.05);
        for (let i = 0; i < fps * 1.6; i += 1) robot.frame(g);
        expect(g.tally.shots, `${early} s early at ${fps}`).toBe(kicks);
        g.dispose();
      }
  });

  test('the pass goes to the friend you look at', () => {
    for (const fps of [20, 60]) {
      const { match: g, robot } = openMatch(
        R,
        world,
        { ...PLAN, size: 5 },
        { fps },
      );
      robot.frame(g);
      alone(robot, g, -3, 0);
      const mates = g.men.filter((m) => m.team === 0 && !m.you && !m.keeper);
      put(robot, g, mates[0]!, 5, -6);
      put(robot, g, mates[1]!, 5, 0.5);
      put(robot, g, mates[2]!, -5, 6);
      g.drop(-2.5, 0);
      for (const m of mates) m.cool = 0;
      const to = mates[0]!;
      const from = robot.player.feet();
      robot.look(
        Math.atan2(-(to.who.at.x - from[0]), -(to.who.at.z - from[2])),
      );
      robot.press(robot.now + 0.04, 'Mouse2');
      let owner = -1;
      for (let i = 0; i < fps * 2 && owner < 0; i += 1) {
        robot.frame(g);
        if (g.tally.passes && g.feet && g.feet !== g.you) owner = g.feet.n;
      }
      expect(owner).toBe(to.n);
      g.dispose();
    }
  });

  test('F takes the ball from somebody near, and only then', () => {
    for (const [d, won] of [
      [1, true],
      [2.6, false],
    ] as const) {
      const { match: g, robot } = openMatch(R, world, PLAN);
      robot.frame(g);
      alone(robot, g, 0, 0);
      const foe = g.men.find((m) => m.team === 1 && !m.keeper)!;
      put(robot, g, foe, d + 0.4, 0);
      foe.cool = 0;
      foe.think = 9;
      g.drop(d, 0);
      robot.frame(g);
      robot.frame(g);
      expect(g.feet?.n).toBe(foe.n);
      robot.press(robot.now, 'KeyF');
      for (let i = 0; i < 14; i += 1) robot.frame(g);
      expect(g.feet === g.you).toBe(won);
      g.dispose();
    }
  });

  test('you run into people all the time: nobody stands inside you', () => {
    for (const fps of [20, 60])
      for (const seed of [1, 2]) {
        const { match: g, robot } = openMatch(
          R,
          world,
          { ...PLAN, half: 45 },
          { fps, seed },
        );
        const least: Record<string, number> = {};
        let touching = 0,
          longest = 0;
        robot.play(
          g,
          (r) => {
            // Somebody else every two seconds, the keepers too.
            const others = g.men.filter((m) => !m.you);
            const to = others[Math.floor(r.now / 2) % others.length]!.who.at;
            const [x, , z] = r.body.feet();
            r.look(Math.atan2(-(to.x - x), -(to.z - z)));
            r.walk(1, 0, true);
            r.once('call', Math.floor(r.now / 5), () => r.press(r.now, 'KeyF'));
          },
          200,
          () => {
            const { phase } = g.match;
            const gap = closest(g);
            least[phase] = Math.min(least[phase] ?? Infinity, gap);
            // Somebody who gets up beside you may touch you for one step.
            touching = gap < 0.5 ? touching + 1 : 0;
            longest = Math.max(longest, touching);
          },
        );
        expect(g.result()).toBeDefined();
        expect(least.over).toBeDefined();
        for (const [phase, d] of Object.entries(least))
          expect(d, `${phase} at ${fps}, ${seed}`).toBeGreaterThan(0.38);
        expect(longest, `${fps}, ${seed}`).toBeLessThan(2);
        g.dispose();
      }
  });

  test('a marker beside you still wins the ball', () => {
    const { match: g, robot } = openMatch(R, world, PLAN);
    robot.frame(g);
    alone(robot, g, 0, 0);
    const foe = g.men.find((m) => m.team === 1 && !m.keeper)!;
    put(robot, g, foe, 2, 0.5);
    foe.cool = 0;
    g.drop(0.5, 0);
    let lost = false;
    let near = Infinity;
    robot.play(
      g,
      () => {},
      4,
      () => {
        near = Math.min(near, closest(g));
        lost ||= g.feet?.team === 1;
      },
    );
    expect(lost).toBe(true);
    expect(near).toBeGreaterThan(0.5);
    expect(near).toBeLessThan(1.2);
    g.dispose();
  });

  test('E goes on as the friend nearest to the ball', () => {
    const { match: g, robot } = openMatch(R, world, PLAN);
    robot.frame(g);
    alone(robot, g, -8, 0);
    const mate = g.men.find((m) => m.team === 0 && !m.you && !m.keeper)!;
    put(robot, g, mate, 6, 2);
    g.drop(7, 2);
    const before = g.you;
    robot.press(robot.now, 'KeyE');
    for (let i = 0; i < 5; i += 1) robot.frame(g);
    expect(g.you.n).toBe(mate.n);
    expect(before.you).toBe(false);
    expect(
      g.stage.a(robot.player.feet()[0], robot.player.feet()[2]),
    ).toBeCloseTo(6, 0);
    g.dispose();
  });

  test('you kick it out: whistle, their kick-in, and play goes on', () => {
    const { match: g, robot } = openMatch(R, world, PLAN);
    robot.frame(g);
    alone(robot, g, 2, 6);
    for (const m of g.men) m.cool = 0;
    g.drop(2, 6.6);
    const { yaw, pitch } = lookAt(g, 2, 9, 0.1);
    robot.look(yaw, pitch);
    robot.charge(robot.now + 0.1, 0.4);
    const phases: string[] = [];
    robot.play(
      g,
      () => {},
      14,
      () => {
        const { phase, restart } = g.match;
        const now = restart
          ? `${restart.kind} ${restart.team} ${restart.ready ? 'ready' : 'fetch'}`
          : phase;
        if (phases.at(-1) !== now) phases.push(now);
        if (restart?.kind === 'kickin')
          expect(restart.b).toBeCloseTo(g.pitch.lines.side, 5);
      },
    );
    expect(phases.slice(0, 4)).toEqual([
      'play',
      'kickin 1 fetch',
      'kickin 1 ready',
      'play',
    ]);
    g.dispose();
  });

  test('your kick-in: go there, four seconds, then it is theirs', () => {
    const { match: g, robot } = openMatch(R, world, PLAN);
    robot.frame(g);
    alone(robot, g, 2, 5);
    const foe = g.men.find((m) => m.team === 1 && !m.keeper)!;
    put(robot, g, foe, 2, 6.3);
    foe.cool = 0;
    // Theirs, over the line: yours.
    g.drop(2, 6.6);
    robot.frame(g);
    const { v } = g.stage.court;
    g.ball.vx = v[0] * 6;
    g.ball.vz = v[1] * 6;
    put(robot, g, foe, -6, 0);
    let mine = 0,
      theirs = 0;
    robot.play(
      g,
      (r) => {
        const yaw = Math.atan2(-v[0], -v[1]);
        r.once('look', 1, () => r.look(yaw));
        const b = g.stage.b(r.body.feet()[0], r.body.feet()[2]);
        r.walk(b < 7.6 ? 1 : 0);
      },
      12,
      () => {
        const r = g.match.restart;
        if (r?.kind === 'kickin' && r.team === 0 && r.ready) mine += 1 / 60;
        if (r?.kind === 'kickin' && r.team === 1) theirs += 1;
      },
    );
    expect(mine).toBeGreaterThan(3.8);
    expect(mine).toBeLessThan(4.2);
    expect(theirs).toBeGreaterThan(0);
    expect(g.tally.late).toBe(1);
    g.dispose();
  });

  test('running off at the kick-off takes the ball along', () => {
    for (const sprint of [false, true]) {
      const { match: g, robot } = openMatch(R, world, PLAN, { fps: 30 });
      let mine = 0;
      robot.play(
        g,
        (r) => r.walk(1, 0, sprint),
        1.1,
        () => {
          if (g.feet === g.you) mine += 1 / 30;
        },
      );
      expect(g.match.phase).toBe('play');
      expect(mine).toBeGreaterThan(0.6);
      g.dispose();
    }
  });

  test('somebody who does nothing: friends play, the match ends', () => {
    const { match: g, robot } = openMatch(
      R,
      world,
      { ...PLAN, half: 45 },
      { fps: 30 },
    );
    const { seconds } = robot.play(g, () => {}, 200);
    expect(g.result()).toBeDefined();
    expect(seconds).toBeLessThan(140);
    g.dispose();
  });

  test('Space in front of somebody can send him the wrong way', () => {
    let beaten = 0;
    for (let seed = 1; seed <= 6; seed += 1) {
      const { match: g, robot } = openMatch(R, world, PLAN, { seed });
      robot.frame(g);
      alone(robot, g, 0, 0);
      g.drop(0.4, 0);
      for (let i = 0; i < 4; i += 1) robot.frame(g);
      expect(g.feet).toBe(g.you);
      const foe = g.men.find((m) => m.team === 1 && !m.keeper)!;
      put(robot, g, foe, 1.9, 0);
      const events: FutsalEvent[] = [];
      g.onEvent = (e) => events.push(e);
      robot.press(robot.now, 'Space');
      for (let i = 0; i < 3; i += 1) robot.frame(g);
      const feint = events.find((e) => e.type === 'feint');
      expect(feint).toBeDefined();
      if (feint?.type === 'feint' && feint.past) {
        beaten += 1;
        expect(foe.stun).toBeGreaterThan(0.5);
      }
      g.dispose();
    }
    expect(beaten).toBeGreaterThan(1);
  });

  test('a ball in the air: held to the end is a header, not over the bar', () => {
    const { match: g, robot } = openMatch(R, world, PLAN, { seed: 2 });
    robot.frame(g);
    const line = g.pitch.half;
    alone(robot, g, line - 5, 0);
    const events: FutsalEvent[] = [];
    g.onEvent = (e) => events.push(e);
    const to = lookAt(g, line, 0, 1);
    robot.look(to.yaw, to.pitch);
    // Held for 1.5 s while the ball is on its way.
    const end = robot.charge(robot.now, 1.5);
    while (robot.now < end) robot.frame(g);
    g.drop(line - 4.6, 0);
    g.ball.place(g.ball.x, g.stage.court.y + 1.6, g.ball.z);
    for (let i = 0; i < 4; i += 1) robot.frame(g);
    const shot = events.find((e) => e.type === 'shot');
    expect(shot).toMatchObject({ how: 'header' });
    if (shot?.type === 'shot') expect(shot.verdict).not.toBe('over');
    g.dispose();
  });

  test('every match tells its story: kick-offs, shots, goals, the end', () => {
    const { match: g, robot } = openMatch(
      R,
      world,
      { ...PLAN, auto: true },
      { seed: 3, fps: 30 },
    );
    const events: FutsalEvent[] = [];
    g.onEvent = (e) => events.push(e);
    robot.play(g, () => {}, 500);
    const count = (type: FutsalEvent['type']) =>
      events.filter((e) => e.type === type).length;
    const [x, y] = g.match.score;
    expect(count('goal')).toBe(x + y);
    expect(count('kickoff')).toBeGreaterThanOrEqual(2);
    expect(count('shot')).toBeGreaterThan(x + y - 1);
    expect(count('pass')).toBeGreaterThan(5);
    expect(count('halftime')).toBe(1);
    expect(count('full-time')).toBe(1);
    g.dispose();
  });

  test('one screen asks for players, time and level first', () => {
    const { match: g, robot } = openMatch(R, world, { size: 3, extra: 120 });
    robot.frame(g);
    expect(g.hud().setup?.rows.map((r) => r.id)).toEqual([
      'players',
      'time',
      'level',
      'view',
      'voice',
      // Funky or Standard: both are recorded.
      'style',
    ]);
    g.act('players:1');
    g.act('time:2');
    g.act('level:2');
    robot.frame(g);
    expect(g.men).toHaveLength(10);
    expect(g.hud().setup?.foes.names).toHaveLength(5);
    g.act('players:0');
    expect(g.men).toHaveLength(6);
    expect(g.you.you).toBe(true);
    g.act('go');
    for (let i = 0; i < 8; i += 1) robot.frame(g);
    expect(g.hud().setup).toBeUndefined();
    expect(g.match.halfSeconds).toBe(300);
    expect(g.men.find((m) => m.team === 1)!.skill.run).toBeGreaterThan(3.8);
    expect(g.hud().status).toMatch(/5:00|4:59|Kick-off/);
    g.dispose();
  });
});
