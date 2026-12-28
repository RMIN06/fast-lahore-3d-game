import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { campus, layouts } from '../../minigames/classroom/testing';
import { venueOf } from '../../minigames/venue';
import type { Match } from '../protocol';
import { startBasketball } from './basketball';
import type { SharedShooting } from './basketball';
import { watchRoom } from './watch-room';
import type { Screen } from './watch-room';

// What one SEES of the free throws and the shootout of the others.

const venue = venueOf(campus, layouts, { area: 'area:basketball' })!;
beforeAll(() => {
  vi.stubGlobal('window', {});
});

function court(
  mode: 'freethrows' | 'shootout',
  choice: Record<string, number> = {},
  teams?: Match['teams'],
) {
  const looks = new Map<string, number>();
  const pitches = new Map<string, number>();
  const r = watchRoom<SharedShooting>(
    {
      id: 'basketball',
      mode,
      live: ['me'],
      choice,
      ctx: (id) => ({
        venue,
        player: {
          position: () => [0, 0, 0],
          yaw: () => looks.get(id) ?? 0,
          pitch: () => pitches.get(id) ?? 0,
          setYaw: (yaw: number) => void looks.set(id, yaw),
        } as unknown as Screen<SharedShooting>['ctx']['player'],
      }),
      ...(teams ? { teams } : {}),
    },
    (ctx) => startBasketball(ctx) as SharedShooting,
  );
  const hands = new Map<string, { last: number; from: number; at: number }>();
  /** Looks a little to the side first, then back, and holds the button. */
  const play = (f: Screen<SharedShooting>) => {
    const { input } = f.ctx;
    const now = r.now();
    let hand = hands.get(f.id);
    if (!hand) hands.set(f.id, (hand = { last: 0, from: -1, at: -1 }));
    const { game: g } = f;
    const yours =
      g['turns'].isYou(g['memberAt'](g['turn'])) && g['ball']('you');
    if (hand.from < 0 && yours) {
      if (hand.at < 0) hand.at = now;
      const yaw = looks.get(f.id) ?? 0;
      const t = now - hand.at;
      if (t < 0.5) looks.set(f.id, yaw + 0.2 / 30);
      else if (t < 1) looks.set(f.id, yaw - 0.2 / 30);
      else {
        hand.from = now;
        input.down('Mouse0', now * 1000);
      }
    } else if (hand.from >= 0) {
      const [low, high] = g['zone'].green;
      if (now - hand.from > ((low + high) / 2) * 1.1) {
        input.up('Mouse0', now * 1000);
        hand.from = hand.at = -1;
      }
    }
    input.frame(now * 1000, now - hand.last, {
      yaw: looks.get(f.id) ?? 0,
      pitch: 0,
    });
    hand.last = now;
  };
  return { ...r, play };
}
let last: ReturnType<typeof court> | undefined;
const open = (...a: Parameters<typeof court>) => (last = court(...a));
afterEach(() => last?.list.forEach((s) => s.game.dispose()));

describe('free throws of a friend', () => {
  test('he is seen aiming and going down before the ball flies', () => {
    const r = open('freethrows', { balls: 0 });
    const [a, b] = r.list.map((s) => s.game) as [
      SharedShooting,
      SharedShooting,
    ];
    let first = Infinity,
      most = -Infinity,
      low = 0,
      jump = 0,
      was: number | undefined;
    const turn = a['turns'].isYou(a['memberAt'](0)) ? 0 : 1;
    const other = turn ? a : b;
    // The other one looks at the first throw of all.
    r.run(12, r.play, () => {
      if (other['turn'] !== 0 || other['turns'].isYou(other['memberAt'](0)))
        return;
      const { yaw } = other['eyes'];
      if (was !== undefined) jump = Math.max(jump, Math.abs(yaw - was));
      was = yaw;
      first = Math.min(first, yaw);
      most = Math.max(most, yaw);
      low = Math.max(low, other['power']);
    });
    expect(most - first).toBeGreaterThan(0.12);
    expect(jump).toBeLessThan(0.05);
    expect(low).toBeGreaterThan(0);
  });

  for (const [at, balls] of [5, 10, 20].entries())
    test(`${balls} balls for each team, the same score for who watches`, () => {
      const r = open('freethrows', { balls: at, level: 2 });
      const [a, b] = r.list.map((s) => s.game) as [
        SharedShooting,
        SharedShooting,
      ];
      expect(a['total']).toBe(2 * balls);
      expect(a['chosen'].level).toBe(2);
      if (balls > 5) return;
      r.run(16, r.play);
      const w = r.watch().game;
      r.run(5, r.play);
      expect(w['turn']).toBeGreaterThan(0);
      expect(w['you']['at'].x).toBeDefined();
      expect(w.hud().score).toMatch(/^Lions \d+ – \d+ Eagles$/);
      expect(w.hud().help).toContain('You watch');
      expect(w.hud().keys).toEqual([['Esc', 'stop watching']]);
      r.run(200, r.play);
      expect(a.result()).toBeDefined();
      expect(b.score()).toEqual(a.score());
      expect(w.score()).toEqual(a.score());
    });
});

describe('shootout', () => {
  for (const [at, seconds] of [30, 60, 90].entries())
    test(`${seconds} seconds for each team`, () => {
      const r = open('shootout', { time: at });
      expect(r.list[0]!.game['seconds']).toBe(seconds);
    });
  test('who comes in the middle has the clock and the balls of the shooter', () => {
    const r = open('shootout', { time: 0 });
    const a = r.list[0]!.game;
    r.run(14, r.play);
    const w = r.watch().game;
    r.run(6, r.play);
    expect(w['turn']).toBe(a['turn']);
    expect(Math.abs(w['spot'] - a['spot'])).toBeLessThan(3);
    expect(Math.abs(w['state'].clock - a['state'].clock)).toBeLessThan(1.5);
  });
});

test('one alone against the computer, and a friend watches', () => {
  const r = open('freethrows', { balls: 0, level: 0 }, [
    [{ id: 'p1' }],
    [{ bot: 1 }],
  ]);
  const w = r.watch().game;
  r.run(260, r.play);
  const a = r.list[0]!.game;
  expect(a.result()).toBeDefined();
  expect(w.score()).toEqual(a.score());
});
