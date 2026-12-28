import { Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPhysicsWorld, initRapier } from '../../systems/physics';
import type { Rapier, World } from '../../systems/physics';
import { rng } from '../../systems/npc';
import { Beginner } from './beginner';
import type { FutsalEvent } from './events';
import { runYaw } from './match';
import type { FutsalMatch, MatchPlan } from './match';
import { alone, openMatch, put } from './testing';
import type { Robot } from '../sports/robot';

// Futsal from the side line, played with the keys alone.

let R: Rapier, world: World;
beforeAll(async () => {
  R = await initRapier();
  world = createPhysicsWorld(R, [], {
    groundCenter: [0, 0],
    groundHalfSize: 1000,
  });
});
afterAll(() => world.free());

const PLAN: MatchPlan = { size: 3, half: 60, level: 'easy', extra: 0 };
const open = (plan: Partial<MatchPlan> = {}, options = {}) =>
  openMatch(R, world, { ...PLAN, ...plan }, options);
const run = (robot: Robot, g: FutsalMatch, seconds: number) => {
  for (const end = robot.now + seconds; robot.now < end;) robot.frame(g);
};
const at = (g: FutsalMatch, p: { x: number; z: number }) =>
  [g.stage.a(p.x, p.z), g.stage.b(p.x, p.z)] as const;

describe('running', () => {
  test('from standing to running he turns little by little, never at once', () => {
    let last = runYaw({ vx: 0, vz: 0 }, 0);
    expect(last).toBe(0);
    // He looks to -z and runs to +x: a quarter turn.
    for (let v = 0; v <= 3; v += 0.05) {
      const yaw = runYaw({ vx: v, vz: 0 }, 0);
      expect(Math.abs(yaw - last)).toBeLessThan(0.15);
      last = yaw;
    }
    expect(last).toBeCloseTo(-Math.PI / 2);
  });
  test('every key runs that way on the screen, in both halves', () => {
    for (const half of [1, 2] as const)
      for (const [forward, right] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
      ] as const) {
        const { match: g, robot, ctx } = open();
        robot.frame(g);
        if (half === 2) {
          // The second half: you still attack to the right.
          alone(robot, g, 0, 0);
          g.match.clock = 0.01;
          run(robot, g, 4);
          expect(g.match.ends).toBe(-1);
        }
        alone(robot, g, 0, 0);
        g.drop(-6, 4);
        run(robot, g, 0.3);
        put(robot, g, g.you, 0, 0);
        const eye = (p: Vector3) => p.clone().project(ctx.camera);
        const from = eye(g.you.who.at);
        robot.walk(forward, right);
        run(robot, g, 0.35);
        const to = g.you.who.at.clone();
        // Seen with the camera of now, so that its own way does not count.
        const back = eye(g.stage.p(0, 0));
        const now = eye(to);
        expect(from.z).toBeLessThan(1);
        const dx = now.x - back.x,
          dy = now.y - back.y;
        const what = `${half}: ${forward},${right}`;
        if (right) expect(dx * right, what).toBeGreaterThan(0.02);
        else expect(Math.abs(dx), what).toBeLessThan(0.02);
        if (forward) expect(dy * forward, what).toBeGreaterThan(0.02);
        else expect(Math.abs(dy), what).toBeLessThan(0.02);
        g.dispose();
      }
  });

  test('sets off and stops with weight, and is slower than before', () => {
    for (const fps of [30, 60, 144]) {
      const { match: g, robot } = open({}, { fps });
      robot.frame(g);
      alone(robot, g, -8, 0);
      g.drop(14, -7);
      const speed = () => Math.hypot(g.you.who.vx, g.you.who.vz);
      robot.walk(0, 1);
      run(robot, g, 0.1);
      expect(speed(), `${fps}`).toBeLessThan(2);
      run(robot, g, 0.8);
      expect(speed()).toBeCloseTo(3.3, 1);
      robot.walk(0, 1, true);
      run(robot, g, 0.8);
      expect(speed()).toBeCloseTo(4.2, 1);
      g.dispose();
    }
  });

  test('the ball stays near the foot, also in sharp turns', () => {
    for (const fps of [30, 60, 144]) {
      const { match: g, robot } = open({}, { fps });
      robot.frame(g);
      alone(robot, g, 0, 0);
      g.drop(0.4, 0);
      run(robot, g, 0.4);
      expect(g.owner).toBe(g.you);
      let far = 0,
        lost = 0;
      for (const [f, r] of [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, -1],
        [0, 1],
        [1, -1],
        [-1, 0],
      ] as const) {
        robot.walk(f, r);
        for (const end = robot.now + 0.9; robot.now < end;) {
          robot.frame(g);
          const { x, z } = g.you.who.at;
          far = Math.max(far, Math.hypot(g.ball.x - x, g.ball.z - z));
          if (g.owner !== g.you) lost += 1;
        }
      }
      expect(lost, `${fps}`).toBe(0);
      expect(far, `${fps}`).toBeLessThan(1.15);
      g.dispose();
    }
  });

  test('the ball is not run over a line on Easy', () => {
    const { match: g, robot } = open();
    robot.frame(g);
    alone(robot, g, 0, 4);
    g.drop(0.4, 4);
    run(robot, g, 0.4);
    robot.walk(-1, 0);
    run(robot, g, 3);
    robot.walk(1, 0);
    run(robot, g, 6);
    expect(g.match.phase).toBe('play');
    expect(g.owner).toBe(g.you);
    g.dispose();
  });
});

describe('the ball', () => {
  test('J plays to the friend in the direction of the keys', () => {
    for (const up of [1, -1] as const) {
      const { match: g, robot } = open({ size: 5 });
      robot.frame(g);
      alone(robot, g, 0, 0);
      const mates = g.men.filter((m) => m.team === 0 && !m.you && !m.keeper);
      for (const m of mates) m.cool = 0;
      put(robot, g, mates[0]!, -5, 5);
      put(robot, g, mates[1]!, -5, -5);
      put(robot, g, mates[2]!, 8, 0);
      g.drop(-0.4, 0);
      run(robot, g, 0.3);
      robot.walk(up, 1);
      run(robot, g, 0.15);
      robot.press(robot.now, 'KeyJ');
      for (const end = robot.now + 0.8; robot.now < end;) {
        robot.frame(g);
        if (g.tally.passes) break;
      }
      expect(g.tally.passes).toBe(1);
      const who = g.you;
      // The camera is at -b: up on the screen is +b.
      expect(who, `up ${up}`).toBe(up > 0 ? mates[0] : mates[1]);
      robot.walk();
      run(robot, g, 1.6);
      expect(g.owner, 'he gets it').toBe(who);
      g.dispose();
    }
  });

  test('on Easy a red player beside the way of the pass does not get it', () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const { match: g, robot } = open({}, { seed });
      let mate = g.you;
      // The kick-off may still be on its way: until the ball is yours.
      for (let i = 0; i < 6 && (i === 0 || g.owner !== g.you); i += 1) {
        run(robot, g, 0.3);
        alone(robot, g, 0, 0);
        mate = g.men.find((m) => m.team === 0 && !m.you && !m.keeper)!;
        mate.cool = 0;
        put(robot, g, mate, -5, 5);
        g.drop(-0.4, 0);
        run(robot, g, 0.3);
      }
      expect(g.owner, `${seed}`).toBe(g.you);
      robot.walk(1, 1);
      run(robot, g, 0.15);
      const { passes } = g.tally;
      robot.press(robot.now, 'KeyJ');
      for (const end = robot.now + 0.8; robot.now < end;) {
        robot.frame(g);
        if (g.tally.passes > passes) break;
      }
      expect(g.tally.passes).toBe(passes + 1);
      robot.walk();
      // He stands a foot beside the way of the ball, half-way to the mate.
      const { ball, stage } = g;
      const { x, z } = mate.who.at;
      const v = Math.hypot(ball.vx, ball.vz),
        half = Math.hypot(x - ball.x, z - ball.z) / 2,
        px = ball.x + (ball.vx * half - ball.vz * 0.35) / v,
        pz = ball.z + (ball.vz * half + ball.vx * 0.35) / v;
      const foe = g.men.find((m) => m.team === 1 && !m.keeper)!;
      put(robot, g, foe, stage.a(px, pz), stage.b(px, pz));
      foe.stun = 9;
      foe.cool = 0;
      for (const end = robot.now + 2; robot.now < end && !g.owner;)
        robot.frame(g);
      expect(g.owner?.id, `${seed}`).toBe(mate.id);
      g.dispose();
    }
  });

  /** You with the ball at your feet, one mate in front of you, nobody else near. */
  const two = (options = {}, plan = {}) => {
    const { match: g, robot } = open(plan, options);
    robot.frame(g);
    alone(robot, g, 2, -2);
    const mate = g.men.find((m) => m.team === 0 && !m.you && !m.keeper)!;
    mate.cool = 0;
    g.drop(1.6, -2);
    run(robot, g, 0.3);
    put(robot, g, mate, -3, 1);
    expect(g.owner).toBe(g.you);
    return { g, robot, mate };
  };

  test('nobody plays the ball for you, not even when you get it', () => {
    for (let seed = 1; seed <= 5; seed += 1) {
      const { g, robot } = two({ seed });
      run(robot, g, 2);
      expect(g.tally.passes).toBe(0);
      expect(g.owner).toBe(g.you);
      g.dispose();
    }
  });

  test('J held goes into the run, and the mate gets it there', () => {
    let got = 0;
    for (let seed = 1; seed <= 6; seed += 1) {
      const { g, robot, mate } = two({ seed });
      robot.walk(0, 1);
      robot.charge(robot.now, 0.45, 'KeyJ');
      for (const end = robot.now + 1; robot.now < end && !g.tally.passes;)
        robot.frame(g);
      const from = at(g, mate.who.at)[0];
      robot.walk();
      for (const end = robot.now + 2.5; robot.now < end && !g.owner;)
        robot.frame(g);
      // To the left on the court is forward here.
      if (g.owner === mate && at(g, mate.who.at)[0] < from - 1.2) got += 1;
      g.dispose();
    }
    expect(got).toBeGreaterThanOrEqual(5);
  });

  test('Space while J or K is held lifts the ball', () => {
    for (const key of ['KeyJ', 'KeyK']) {
      const { g, robot } = two({ seed: 2 });
      if (key === 'KeyK') {
        put(robot, g, g.you, -12, 0);
        g.drop(-12.4, 0);
        run(robot, g, 0.3);
      }
      robot.walk(0, 1);
      robot.charge(robot.now, 0.45, key);
      robot.press(robot.now + 0.2, 'Space');
      let top = 0;
      for (const end = robot.now + 1.6; robot.now < end;) {
        robot.frame(g);
        if (Math.abs(at(g, g.ball)[0]) < g.pitch.half)
          top = Math.max(top, g.ball.y - g.stage.court.y);
      }
      expect(top, key).toBeGreaterThan(0.9);
      g.dispose();
    }
  });

  test('the first touch goes where the keys point', () => {
    for (const side of [1, -1] as const) {
      const { match: g, robot } = open();
      robot.frame(g);
      alone(robot, g, 0, 0);
      g.drop(-5, 0);
      const { u } = g.stage.court;
      g.ball.launch(u[0] * 8, 0, u[1] * 8);
      for (const end = robot.now + 1; robot.now < end && g.owner !== g.you;) {
        robot.frame(g);
        // The key goes down just before the ball is there.
        if (at(g, g.ball)[0] > -1.4) robot.walk(side, 0);
      }
      expect(g.owner).toBe(g.you);
      const [, b] = at(g, g.ball);
      run(robot, g, 0.35);
      // Up on the screen is +b.
      expect((at(g, g.ball)[1] - b) * side).toBeGreaterThan(0.5);
      expect(g.owner).toBe(g.you);
      g.dispose();
    }
  });

  test('K shoots at the goal: the held key chooses the corner', () => {
    for (const [forward, side] of [
      [1, 1],
      [-1, -1],
    ] as const) {
      const { match: g, robot } = open();
      robot.frame(g);
      alone(robot, g, -9, 0);
      g.drop(-9.4, 0);
      run(robot, g, 0.3);
      robot.walk(forward, 0);
      robot.charge(robot.now, 0.5, 'KeyK');
      let b = 0;
      for (const end = robot.now + 2; robot.now < end;) {
        robot.frame(g);
        const [a, c] = at(g, g.ball);
        if (-a > g.pitch.half) break;
        b = c;
      }
      expect(g.tally.shots).toBe(1);
      expect(b * side).toBeGreaterThan(0.6);
      run(robot, g, 0.5);
      expect(g.match.score[0]).toBe(1);
      g.dispose();
    }
  });

  test('on Easy a bar held to the end still goes on goal', () => {
    const { match: g, robot } = open();
    robot.frame(g);
    alone(robot, g, -8, -2);
    g.drop(-8.4, -2);
    run(robot, g, 0.3);
    robot.charge(robot.now, 1.6, 'KeyK');
    run(robot, g, 3);
    expect(g.match.score[0]).toBe(1);
    g.dispose();
  });
});

describe('without the ball', () => {
  test('hold J: you run to the one with the ball and win it', () => {
    let won = 0;
    for (let seed = 1; seed <= 10; seed += 1) {
      const { match: g, robot } = open({}, { seed });
      robot.frame(g);
      alone(robot, g, 4, 0);
      const foe = g.men.find((m) => m.team === 1 && !m.keeper)!;
      foe.cool = 0;
      put(robot, g, foe, -1, -1);
      g.drop(-0.6, -1);
      run(robot, g, 0.3);
      expect(g.owner).toBe(foe);
      // He carries it on and thinks of nothing else.
      foe.think = 99;
      robot.charge(robot.now, 4, 'KeyJ');
      for (const end = robot.now + 4; robot.now < end;) {
        robot.frame(g);
        if (g.owner?.team === 0) break;
      }
      if (g.owner?.team === 0) won += 1;
      g.dispose();
    }
    expect(won).toBeGreaterThanOrEqual(7);
  });

  test('the game gives you the one who can defend, L another one', () => {
    const { match: g, robot } = open({ size: 5 });
    robot.frame(g);
    alone(robot, g, -10, 0);
    const near = g.men.find((m) => m.team === 0 && !m.you && !m.keeper)!;
    const foe = g.men.find((m) => m.team === 1 && !m.keeper)!;
    put(robot, g, near, 7, 0);
    put(robot, g, foe, 3, 0);
    foe.cool = 0;
    g.drop(3.4, 0);
    run(robot, g, 0.3);
    expect(g.you).toBe(near);
    robot.press(robot.now, 'KeyL');
    run(robot, g, 0.3);
    expect(g.you).not.toBe(near);
    expect(g.men.filter((m) => m.you)).toHaveLength(1);
    g.dispose();
  });
});

describe('somebody who plays for the first time', () => {
  // MATCHES=40 for the long run.
  const matches = Number(process.env.MATCHES ?? 10);
  test(
    `${matches} matches of two minutes on Easy: scores in most of them`,
    { timeout: 30_000 * matches },
    () => {
      let scored = 0,
        won = 0;
      const lines: string[] = [];
      for (let k = 0; k < matches; k += 1) {
        const { match: g, robot } = open(
          { size: k % 2 ? 5 : 3 },
          { seed: k + 1, fps: [30, 60], reaction: 0.25 },
        );
        const count = new Map<string, number>();
        g.onEvent = (e: FutsalEvent) => {
          const key =
            'team' in e
              ? `${e.type}${e.team}`
              : 'by' in e && e.by
                ? `${e.type}${e.by.team}`
                : e.type;
          count.set(key, (count.get(key) ?? 0) + 1);
        };
        const who = new Beginner(rng(k + 77));
        let mine = 0,
          theirs = 0;
        const { seconds } = robot.play(
          g,
          () => who.play(robot, g),
          400,
          () => {
            if (g.owner?.team === 0) mine += 1;
            else if (g.owner) theirs += 1;
          },
        );
        expect(g.result(), 'the match ends').toBeDefined();
        const [a, b] = g.match.score;
        if (a > 0) scored += 1;
        if (a > b) won += 1;
        lines.push(
          `${a}:${b} ball ${((100 * mine) / (mine + theirs)).toFixed(0)} % ${seconds.toFixed(0)} s ${[...count].map((c) => c.join(' ')).join(', ')}`,
        );
        g.dispose();
      }
      if (process.env.MATCHES) console.log(lines.join('\n'));
      expect(scored / matches, lines.join('\n')).toBeGreaterThanOrEqual(0.8);
      expect(won / matches, lines.join('\n')).toBeGreaterThanOrEqual(0.4);
    },
  );
});
