import { describe, expect, test } from 'vitest';
import { campusFixtures, campusFurniture } from '../../systems/fixtures';
import { rng } from '../../systems/npc';
import { venueOf } from '../venue';
import { Robot } from '../sports/robot';
import { PaperThrow, SHEETS } from './paperthrow';
import { classroomOf } from './room';
import { campus, layouts, roomContext } from './testing';
import {
  EYES,
  Flight,
  TERMINAL_SPEED,
  binPlace,
  draught,
  fly,
  reward,
  throwSeats,
  toss,
} from './throw';
import type { Air, Hit } from './throw';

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

describe.each(['C-1-CS1', 'D-1-EM5', 'F-2-NB201', 'B-B1-CE5', 'F-2-NB207'])(
  '%s',
  (space) => {
    const room = read(space);
    const bin = binPlace(room);
    const seats = throwSeats(room, bin);
    test('five different desks, further and further', () => {
      expect(new Set(seats.map((s) => s.id)).size).toBe(5);
      const far = seats.map((s) => Math.hypot(s.x - bin.x, s.z - bin.z));
      expect([...far].sort((a, b) => a - b)).toEqual(far);
      expect(far[4]!).toBeGreaterThan(far[0]! + 1.5);
      expect(far[4]!).toBeLessThan(10.5);
    });
    test('every desk can be scored from, with fans and draught', () => {
      seats.forEach((s, stop) => {
        const air = { ...draught(stop, rng(stop + 3)), fans: room.fans };
        let hits = 0;
        for (let p = 0.05; p <= 1; p += 0.025)
          for (let up = -0.3; up <= 0.3; up += 0.1)
            for (let side = -0.12; side <= 0.12; side += 0.02) {
              const yaw = Math.atan2(bin.x - s.x, s.z - bin.z) + side;
              const flight = new Flight(
                toss(s.x, EYES, s.z - 0.3, yaw, up, p),
                room,
                room.boxes,
                [],
                bin,
                air,
              );
              let last: Hit | undefined;
              while (!flight.over)
                flight.update(1 / 30, (h) => {
                  last = h;
                });
              if (last?.what === 'bin') hits += 1;
            }
        expect(hits, `${space} desk ${stop}`).toBeGreaterThan(4);
      });
    }, 60_000); // thousands of flights, slow on a busy computer
  },
);

test('harder throws pay more', () => {
  expect(reward(4, 0, 1)).toBeGreaterThan(reward(0, 0, 1));
  expect(reward(1, 0, 6)).toBeGreaterThan(reward(1, 0, 1));
  expect(reward(1, 2, 1)).toBeGreaterThan(reward(1, 1, 1));
});

test('a game ends when the paper is used up and leaves nothing behind', () => {
  const ctx = roomContext('C-1-CS1', 5);
  const game = new PaperThrow(ctx, 'khansi');
  const tap = (code: string) => {
    ctx.input.down(code);
    ctx.input.up(code);
  };
  let held = 0;
  for (let i = 0; i < 30 * 400 && !game.result(); i += 1) {
    const [phase, , doing] = game.hud().classroom.state.split('|');
    if (phase === 'intro') tap('Space');
    else if (phase === 'end') tap('Digit2');
    else if (phase === 'play' && doing === 'write') {
      if (held === 0) ctx.input.down('Space');
      held += 1;
      if (held > 14) {
        ctx.input.up('Space');
        held = 0;
      }
    } else {
      ctx.input.up('Space');
      held = 0;
    }
    game.update(1 / 30);
  }
  const { score } = game.result()!;
  expect(score.hits).toBeGreaterThanOrEqual(0);
  expect(score.hits).toBeLessThanOrEqual(SHEETS);
  game.dispose();
  expect(ctx.scene.children.length).toBe(0);
});

/** The first throw of a robot, and a second one pressed much too soon. */
function throws(fps: number | readonly [number, number]) {
  const robot = new Robot({ fps, reaction: 0 });
  const game = new PaperThrow(
    robot.context(roomContext('C-1-CS1', 5).venue, { seed: 5 }),
    'khansi',
  );
  const out: number[][] = [];
  robot.play(
    game,
    (r, g) => {
      const [phase, , doing] = g.hud().classroom.state.split('|');
      if (phase === 'intro' && r.now > 0.8)
        r.once('go', 0, () => r.press(r.now, 'Space'));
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
