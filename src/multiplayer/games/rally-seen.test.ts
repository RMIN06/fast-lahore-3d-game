import { expect, test, vi } from 'vitest';
import campusJson from '../../../data/campus.json';
import { venueOf } from '../../minigames/venue';
import { loadCampus } from '../../world/campus-loader';
import { interiorLayouts } from '../../world/interiors';
import { startRally } from './rally';
import type { SharedRally } from './rally';
import { watchRoom } from './watch-room';
import type { Screen } from './watch-room';

// What one SEES of a friend in badminton and table tennis: he runs to the ball,
// takes the racket back, swings through it and goes back.

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const venues = {
  badminton: venueOf(campus, [], { area: 'badminton' })!,
  tabletennis: venueOf(campus, interiorLayouts(campus), {
    space: 'C-B1-TABLETENNIS',
  })!,
};
type Sport = keyof typeof venues;
const SPORTS = ['badminton', 'tabletennis'] as const;
vi.stubGlobal('window', {});

type Room = Parameters<typeof watchRoom>[0];
const open = (sport: Sport, more: Partial<Room> = {}) =>
  watchRoom<SharedRally>(
    {
      id: sport,
      mode: 'quick',
      seed: 5,
      ...more,
      ctx: () => ({ venue: venues[sport] }),
    },
    (c) => startRally(sport)(c) as SharedRally,
  );

/** Somebody who hits nearly every ball, a little early or late. */
function player() {
  const clicked = new Map<string, string>();
  let n = 0;
  return ({ id, game, ctx }: Screen<SharedRally>) => {
    const { input } = ctx;
    for (const b of ['Mouse0', 'Mouse2', 'Space']) input.up(b);
    const ball = `${game.at}:${game.stroke}`;
    const ready =
      game.phase === 'serve-you'
        ? game['t'] > 0.8 && game['placed']
        : game.phase === 'to-you' &&
          game['t'] >
            (game['meet']?.time ?? Infinity) -
              game.sport.ahead +
              ((n % 7) - 3) * 0.02;
    if (ready && clicked.get(id) !== ball) {
      n += 1;
      clicked.set(id, ball);
      input.down(n % 3 ? 'Mouse0' : 'Mouse2');
    }
    input.frame(n, 1 / 60, { yaw: 0, pitch: 0 });
  };
}

/** Looks at the figure on `side` in every picture. */
function look(game: SharedRally, side: 0 | 1) {
  const strokes: { off: number; swing: number; rate: number; ran: number }[] =
    [];
  let jump = 0,
    swing = 0,
    rate = 0,
    ran = 0,
    first = true;
  let was: { at: number; stroke: number; x: number; z: number } | undefined;
  return {
    strokes,
    jump: () => jump,
    see() {
      const m = game.players[side];
      const { phase } = game;
      if (phase === 'walk' || phase === 'end') return;
      const { x, z } = m.at;
      if (was) {
        const step = Math.hypot(x - was.x, z - was.z);
        // The cut from the net to the first serve is a cut of the camera, too.
        if (!first) jump = Math.max(jump, step);
        first = false;
        ran += step;
        if (m.motion && !m.waiting) {
          swing += 1 / 60;
          rate = Math.max(rate, m.rate);
        } else swing = rate = 0;
        const hit = game.stroke > was.stroke && game.at === was.at;
        const his = hit && game.striker === side;
        if (his && m.motion) {
          strokes.push({ off: m.t - m.motion.contact, swing, rate, ran });
          ran = 0;
        }
      }
      was = { at: game.at, stroke: game.stroke, x, z };
    },
  };
}

test.each(SPORTS)(
  '%s: every stroke of a friend is a whole swing that meets the ball',
  (sport) => {
    const room = open(sport);
    const friend = look(room.list[1]!.game, 1);
    room.run(70, player(), friend.see);
    expect(friend.strokes.length).toBeGreaterThan(12);
    for (const { off, swing, rate } of friend.strokes) {
      // The ball leaves the racket when the racket is there.
      expect(Math.abs(off)).toBeLessThan(0.04);
      expect(swing).toBeGreaterThan(0.13);
      expect(rate).toBeLessThan(1.3);
    }
    // He really runs, and never jumps: 9 m/s would be 0.15 m in a picture.
    expect(Math.max(...friend.strokes.map((s) => s.ran))).toBeGreaterThan(0.5);
    expect(friend.jump()).toBeLessThan(0.15);
  },
  60_000,
);
