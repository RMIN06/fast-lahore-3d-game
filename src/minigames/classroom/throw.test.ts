import { describe, expect, test } from 'vitest';
import { campusFixtures, campusFurniture } from '../../systems/fixtures';
import { useConductStore } from '../../state/conduct-store';
import { venueOf } from '../venue';
import { Robot } from '../sports/robot';
import { PaperThrow, SHEETS } from './paperthrow';
import { classroomOf } from './room';
import { campus, layouts, roomContext } from './testing';
import {
  EYES,
  Flight,
  TERMINAL_SPEED,
  RADIUS,
  fly,
  missWord,
  passing,
  toss,
} from './throw';
import type { Air } from './throw';
import { touches } from './targets';

const read = (space: string) =>
  classroomOf(
    venueOf(campus, layouts, { space })!,
    campusFixtures(campus, layouts),
    campusFurniture(campus, layouts),
  )!;
const STILL: Air = { x: 0, z: 0, fans: [] };

test('paper falls no faster than air allows', () => {
  const b = toss(0, 100, 0, 0, 0, 0);
  for (let i = 0; i < 2000; i += 1) fly(b, STILL, 1 / 240);
  expect(-b.vy).toBeLessThanOrEqual(TERMINAL_SPEED + 0.01);
  expect(-b.vy).toBeGreaterThan(TERMINAL_SPEED - 0.4);
});

test('the draught carries the paper to its side', () => {
  const end = (x: number) => {
    const b = toss(0, 1.5, 6, 0, 0, 0.6);
    while (b.y > 0) fly(b, { x, z: 0, fans: [] }, 1 / 240);
    return b.x;
  };
  expect(end(1)).toBeGreaterThan(0.08);
  expect(end(-1)).toBeCloseTo(-end(1), 3);
});

/** Can a throw from the chair touch it, without the teacher in the way? */
function reachable(space: string) {
  const game = new PaperThrow(roomContext(space, 5));
  const { seat, people, bin, targets } = game;
  const room = read(space);
  const mates = people.filter((p) => p.id !== 'teacher');
  const air: Air = { x: 0, z: 0, fans: room.fans };
  const ways = targets.map((t) => {
    const yaw = Math.atan2(t.x - seat.x, seat.z - t.z);
    let n = 0;
    for (let p = 0.05; p <= 1; p += 0.07)
      for (let up = -0.45; up <= 0.5; up += 0.09)
        for (let side = -0.12; side <= 0.12; side += 0.06) {
          const flight = new Flight(
            toss(seat.x, EYES, seat.z - 0.3, yaw + side, up, p),
            room,
            room.boxes,
            mates,
            bin,
            air,
          );
          let hit = false;
          const was = { ...flight.ball };
          while (!flight.over && !hit) {
            Object.assign(was, flight.ball);
            flight.update(1 / 120, (h) => {
              hit ||=
                (h.what === 'bin' && t.id === 'bin') ||
                (h.what === 'person' && h.id === t.id);
            });
            if (t.id !== 'bin' && t.id !== 'sleeper')
              hit ||= touches(t, was, flight.ball, RADIUS);
          }
          if (hit) n += 1;
        }
    return [t.id, n] as const;
  });
  game.dispose();
  return ways;
}

describe.each(['C-1-CS1', 'D-1-EM5', 'F-2-NB201', 'B-B1-CE5', 'F-2-NB207'])(
  '%s',
  (space) => {
    test('everything that is asked for can be hit from the chair', () => {
      const ways = reachable(space);
      if (process.env.SHOW) console.log(space, JSON.stringify(ways));
      expect(ways.length).toBeGreaterThanOrEqual(4);
      for (const [id, n] of ways)
        expect(n, `${space} ${id}`).toBeGreaterThan(1);
    }, 60_000); // thousands of flights, slow on a busy computer
  },
);

/** Plays with `act` until the game is over; everything must be gone then. */
function run(seed: number, act: (g: PaperThrow, doing: string) => void) {
  useConductStore.setState({ notices: 0 });
  const ctx = roomContext('C-1-CS1', seed);
  const game = new PaperThrow(ctx);
  for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
    const [phase, , doing] = game.hud().classroom.state.split('|');
    act(game, phase === 'play' ? doing! : '');
    game.update(1 / 30);
  }
  const result = game.result()!;
  game.dispose();
  expect(ctx.scene.children.length).toBe(0);
  return result;
}

test('the last sheet is the end, without a notice', () => {
  let t = 0;
  const { score, summary } = run(5, (g, doing) => {
    t += 1;
    // Into the free corner on the right.
    if (doing === 'write' && t % 20 === 0)
      g.throwIt(0.05, { yaw: 1.2, pitch: -0.6 });
  });
  expect(score.throws).toBe(SHEETS);
  expect(summary).toBe('No paper left');
  expect(useConductStore.getState().notices).toBe(0);
});

test('the last sheet in a bin that was hit before is the end, too', () => {
  let t = 0;
  let aim: { power: number; yaw: number; pitch: number } | undefined;
  const { score, summary } = run(5, (g, doing) => {
    aim ??= intoTheBin(g);
    t += 1;
    if (doing !== 'write' || t % 20) return;
    const { sheets } = g as unknown as { sheets: number };
    if (sheets === SHEETS || sheets === 1) g.throwIt(aim.power, aim);
    else g.throwIt(0.05, { yaw: 1.2, pitch: -0.6 });
  });
  expect(score.throws).toBe(SHEETS);
  expect(summary).toBe('No paper left');
});
/** A throw that lands in the bin when nobody is in the way. */
function intoTheBin(g: PaperThrow) {
  const inside = g as unknown as {
    start: (o: object, power: number, view: object) => never;
    stage: { room: ReturnType<typeof read> };
    air: Air;
  };
  const { room } = inside.stage;
  const mates = g.people.filter((p) => p.id !== 'teacher');
  const straight = Math.atan2(g.bin.x - g.seat.x, g.seat.z - g.bin.z);
  for (let power = 0.05; power <= 1; power += 0.05)
    for (let pitch = -0.4; pitch <= 0.5; pitch += 0.06)
      for (let side = -0.1; side <= 0.1; side += 0.04) {
        const yaw = straight + side;
        const flight = new Flight(
          inside.start({ x: 0, y: 0, z: 0 }, power, { yaw, pitch }),
          room,
          room.boxes,
          mates,
          g.bin,
          inside.air,
        );
        let hit = false;
        while (!flight.over)
          flight.update(1 / 120, (h) => (hit ||= h.what === 'bin'));
        if (hit) return { power, yaw, pitch };
      }
  throw new Error('No way into the bin');
}

test('paper on the teacher: carried out, one notice', () => {
  let t = 0;
  const { summary } = run(5, (g, doing) => {
    t += 1;
    if (doing !== 'write' || t % 20) return;
    const { x, z } = g.people.find((p) => p.id === 'teacher')!;
    const yaw = Math.atan2(x - g.seat.x, g.seat.z - z);
    g.throwIt(0.85 + 0.15 * ((t / 20) % 2), {
      yaw,
      pitch: -0.32 + 0.04 * ((t / 20) % 5),
    });
  });
  expect(summary).toContain('hit the teacher');
  expect(useConductStore.getState().notices).toBe(1);
});

/** The first throw of a robot, and a second one pressed much too soon. */
function throws(fps: number | readonly [number, number]) {
  const robot = new Robot({ fps, reaction: 0 });
  const game = new PaperThrow(
    robot.context(roomContext('C-1-CS1', 5).venue, { seed: 5 }),
  );
  const out: number[][] = [];
  robot.play(
    game,
    (r, g) => {
      const [phase, , doing] = g.hud().classroom.state.split('|');
      if (phase !== 'play') return;
      if (doing === 'write' && r.now > 2)
        r.once('throw', 0, () => {
          const yaw = r.player.yaw();
          r.look(yaw - 0.1, 0.05);
          const end = r.charge(r.now + 0.2, 0.6, 'Space');
          // At once again, and the view moves on.
          r.charge(end + 0.2, 0.7, 'Space');
        });
      for (const { flight } of g.flying.slice(out.length)) {
        const { vx, vy, vz } = flight.first;
        out.push([vx, vy, vz]);
        r.look(r.player.yaw() + 0.3, 0.05);
      }
    },
    9,
  );
  game.dispose();
  return out;
}
test('power and aim are those of the moment you let go, on every laptop', () => {
  const slow = throws(20);
  expect(slow).toHaveLength(2); // the early press was kept
  for (const fps of [30, 60, [20, 144]] as const) {
    const other = throws(fps);
    slow[0]!.forEach((v, i) => expect(other[0]![i]).toBeCloseTo(v, 5));
  }
});

test('30 and 60 pictures per second throw the same', () => {
  const room = read('C-1-CS1');
  const game = new PaperThrow(roomContext('C-1-CS1', 5));
  const { seat, people, bin, targets } = game;
  const air: Air = { x: 0, z: 0, fans: room.fans };
  const goal = targets[0]!;
  const yaw = Math.atan2(goal.x - seat.x, seat.z - goal.z);
  const end = (rate: number, power: number, up: number) => {
    const flight = new Flight(
      toss(seat.x, EYES, seat.z - 0.3, yaw, up, power),
      room,
      room.boxes,
      people,
      bin,
      air,
    );
    const met: string[] = [];
    for (let i = 0; i < rate * 12 && !flight.over; i += 1)
      // As in PaperThrow.papers.
      for (let left = 1 / rate; left > 1e-6 && !flight.over; left -= 1 / 120)
        flight.update(Math.min(left, 1 / 120), (h) => met.push(h.what));
    return { met, x: flight.ball.x, z: flight.ball.z };
  };
  let bins = 0;
  for (let power = 0.1; power <= 1; power += 0.1)
    for (const up of [-0.2, 0, 0.2, 0.4]) {
      const a = end(30, power, up),
        b = end(60, power, up);
      expect(a.met).toEqual(b.met);
      expect(a.x).toBeCloseTo(b.x, 4);
      expect(a.z).toBeCloseTo(b.z, 4);
      if (a.met.includes('bin')) bins += 1;
    }
  expect(bins).toBeGreaterThan(0);
  game.dispose();
});

test('a miss says where the ball went past, seen from the chair', () => {
  // The chair at z = 6, the target 4 m ahead of it.
  const from = { x: 0, z: 6 },
    t = { x: 0, y: 0.5, z: 2, r: 0.16 };
  const say = (x: number, y: number, z: number) =>
    missWord(from, t, { x, y, z });
  expect(say(0.2, 0.5, 2)).toBe('So close!');
  expect(say(0.8, 0.5, 2)).toBe('Right of it');
  expect(say(-0.8, 0.5, 2)).toBe('Left of it');
  expect(say(0, 0.05, 3.4)).toBe('Too short');
  expect(say(0, 0.6, 0.9)).toBe('Too far');
  expect(say(0, 1.6, 2)).toBe('Too high');
  // A throw to the side of the room: left and right turn with the eyes.
  expect(missWord(from, { ...t, x: 4, z: 6 }, { x: 4, y: 0.5, z: 7 })).toBe(
    'Right of it',
  );
  const near = { x: 0, y: 0, z: 0 };
  expect(
    passing({ x: -1, y: 0.5, z: 2 }, { x: 1, y: 0.5, z: 2 }, t, near),
  ).toBeCloseTo(0);
  expect(near.x).toBeCloseTo(0);
});
