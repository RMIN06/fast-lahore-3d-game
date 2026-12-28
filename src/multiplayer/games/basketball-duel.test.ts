import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Moment } from '../../minigames/basketball/moments';
import { campus, layouts } from '../../minigames/classroom/testing';
import { venueOf } from '../../minigames/venue';
import { hiddenFriends } from '../scene/hidden';
import type { SharedDuel } from './basketball-duel';
import { startBasketball } from './basketball';
import { duelPlayer } from './basketball-testing';
import { friendsRoom } from './friends-room';

// Whole matches one against one between computers that are only simulated.

const venue = venueOf(campus, layouts, { area: 'area:basketball' })!;
function court(n: number, line: { lag?: number; loss?: number } = {}) {
  const r = friendsRoom<SharedDuel>(
    n,
    { id: 'basketball', mode: 'duel' },
    (ctx) => startBasketball(Object.assign(ctx, { venue })) as SharedDuel,
    line,
  );
  const seen = new Map<string, Moment[]>();
  for (const f of r.list) {
    seen.set(f.id, []);
    f.game.onMoment = (m) => seen.get(f.id)!.push(m);
  }
  return { ...r, play: duelPlayer(r.now), seen };
}

let last: ReturnType<typeof court> | undefined;
const open = (...a: Parameters<typeof court>) => (last = court(...a));
beforeAll(() => {
  vi.stubGlobal('window', {});
});
afterEach(() => {
  last?.list.forEach((f) => f.game.dispose());
  last = undefined;
  expect(hiddenFriends.size).toBe(0);
});

/** The same baskets and the same end for all who are still there. */
function same(r: ReturnType<typeof court>) {
  const here = r.here();
  const { log } = here[0]!.game;
  expect(log.length).toBeGreaterThan(6);
  for (const f of here) {
    expect(f.game.log, f.id).toBe(log);
    expect(f.game.result(), f.id).toBeDefined();
  }
  return log;
}
const said = (r: ReturnType<typeof court>) => {
  const count: Record<string, number> = {};
  for (const m of [...r.seen.values()].flat())
    count[m.what] = (count[m.what] ?? 0) + 1;
  return count;
};

describe('one against one with friends', () => {
  for (const n of [1, 2, 3, 5])
    test(`${n} play to the end and count the same`, () => {
      const r = open(n);
      const far: number[] = [];
      const played = new Set<string>();
      r.run(1500, r.play, () => {
        const [a, b] = r.list.map((f) => f.game);
        for (const f of r.list) if (f.game.active) played.add(f.id);
        if (b && a!.phase === 'live' && b.phase === 'live' && a!.n === b.n) {
          const one = r.list[0]!.game['lines'],
            two = r.list[1]!.game['lines'];
          const [i] = a!['pair'];
          far.push(one[0][i]!.at.distanceTo(two[0][i]!.at));
        }
        return r.list.every((f) => f.game.result());
      });
      const log = same(r);
      if (process.env.TELL) console.log(n, r.now(), log, said(r), r.traffic);
      expect(played.size).toBe(n);
      if (n > 1) {
        far.sort((x, y) => x - y);
        // He is shown about 0.3 s late on this line, so in a sprint he is two
        // metres ahead; basketball-seen.test.ts looks at the way itself.
        expect(far[Math.floor(far.length / 2)]).toBeLessThan(1);
        expect(far[Math.floor(far.length * 0.95)]).toBeLessThan(2.2);
      }
      expect(r.traffic.most).toBeLessThan(400);
    }, 120_000);

  test('steals and blocks reach the other computer', () => {
    const count: Record<string, number> = {};
    for (let i = 0; i < 3; i += 1) {
      const r = open(2, { lag: 0.08 + i * 0.06 });
      r.run(1500, r.play, () => r.list.every((f) => f.game.result()));
      same(r);
      const [one, two] = [...r.seen.values()];
      for (const what of ['steal', 'block', 'basket'] as const) {
        const by = (list: Moment[]) => list.filter((m) => m.what === what);
        expect(by(one!).length, what).toBe(by(two!).length);
        count[what] = (count[what] ?? 0) + by(one!).length;
      }
      if (i < 2) {
        r.list.forEach((f) => f.game.dispose());
        last = undefined;
      }
    }
    if (process.env.TELL) console.log(count);
    expect(count.steal).toBeGreaterThan(0);
  }, 120_000);

  test('one of three leaves in the middle: the others play on', () => {
    const r = open(3);
    r.run(200, r.play, () => r.list[0]!.game.log.length >= 4);
    r.leave('p1');
    r.run(1500, r.play, () => r.here().every((f) => f.game.result()));
    same(r);
  }, 120_000);
});
