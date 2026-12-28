import { afterEach, describe, expect, test, vi } from 'vitest';
import { placeOf } from '../../minigames/places';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Member, PeerLook } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import {
  MISS,
  RINGS,
  SharedArm,
  boutsOf,
  duel,
  readPlan,
  standing,
  startArmwrestling,
  writePlan,
} from './armwrestling';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';

type Body = PeerLook['body'];
const venue = placeOf('arm-table');

describe('who meets whom', () => {
  const m = 'male',
    f = 'female';
  test('men with men, women with women, everybody once', () => {
    const plan = (a: (Body | undefined)[], b: (Body | undefined)[]) =>
      writePlan(boutsOf(a, b));
    expect(plan([m, f], [f, m])).toBe('01m 10f');
    expect(plan([m], [f])).toBe('0xm x0f');
    expect(plan([m, m], [m, f])).toBe('00m 1xm x1f');
    // The computer's player is what he has to be.
    expect(plan([f, m], [m, undefined])).toBe('10m 01f');
    expect(plan([f], [undefined])).toBe('00f');
  });
  test('a plan is read again, and nonsense is not', () => {
    const bouts = boutsOf([m, f], [m, m]);
    expect(readPlan(writePlan(bouts), [2, 2])).toEqual(bouts);
    for (const bad of ['', '00', '03m', '00m  11m', '00q'])
      expect(readPlan(bad, [2, 2])).toBeUndefined();
  });
  test('a win against the computer counts, a lost one gives nobody a point', () => {
    const bouts = boutsOf([m], [f]);
    expect(standing('0011', bouts).score).toEqual([1, 1]);
    expect(standing('1100', bouts).score).toEqual([0, 0]);
    expect(standing('01011', bouts)).toMatchObject({ bout: 2, score: [1, 1] });
  });
});

test('the nearer click wins, and every round has an end', () => {
  expect(
    duel([10, 10, 10, 10, 10, 10, 10], Array(7).fill(MISS), 0).winner,
  ).toBe(0);
  expect(duel([90], [10], 0).lean).toBeLessThan(0);
  expect(duel([90, 10], [10], 0)).toEqual(duel([90], [10], 0));
  const same = Array<number>(RINGS).fill(50);
  expect(duel(same, same, 1).winner).toBe(1);
});

function table(
  n: number,
  body: (id: string) => Body = () => 'male',
  line: { lag?: number; loss?: number } = {},
) {
  const r = friendsRoom<SharedArm>(
    n,
    { id: 'armwrestling', mode: 'medium' },
    (ctx) => {
      Object.assign(ctx, {
        venue,
        lookOf: (m: Member) =>
          'id' in m ? { ...DEFAULT_AVATAR, body: body(m.id) } : undefined,
      });
      return startArmwrestling(ctx) as SharedArm;
    },
    line,
  );
  const random = rng(n);
  const idle = new Set<string>();
  const clicks = new Map<string, number>();
  const play = (f: Friend<SharedArm>) => {
    const { beat } = f.game.round;
    if (idle.has(f.id) || beat.kind !== 'push' || beat.hit) return;
    if (beat.t < beat.at - 0.05 + random() * 0.05) return;
    f.game.push();
    clicks.set(f.id, (clicks.get(f.id) ?? 0) + 1);
  };
  return { ...r, play, idle, clicks };
}

let last: ReturnType<typeof table> | undefined;
const open = (...a: Parameters<typeof table>) => (last = table(...a));
afterEach(() => {
  last?.list.forEach((f) => f.game.dispose());
  last = undefined;
  expect(hiddenFriends.size).toBe(0);
});

function same(r: ReturnType<typeof table>) {
  const here = r.here();
  const { turns } = here[0]!.game;
  const end = here[0]!.game.result()!;
  for (const { game } of here) {
    expect(game.turns.log).toBe(turns.log);
    expect(game.turns.plan).toBe(turns.plan);
    expect(game.result()?.score).toEqual(end.score);
  }
  return { log: turns.log, ...end };
}

describe('a match together', () => {
  for (const n of [2, 3, 4])
    test(`${n} friends, delay and loss: the same rounds and the same end`, () => {
      const r = open(n, undefined, { loss: 0.1 });
      r.run(900, r.play);
      const { score } = same(r);
      expect(score.a! + score.b!).toBe(Math.ceil(n / 2));
      // Everybody has had his turn.
      expect(r.clicks.size).toBe(n);
    }, 60_000);

  test('both see the same arms, each from his own side', () => {
    const r = open(2, undefined, { lag: 0 });
    const [a, b] = r.list.map((f) => f.game) as [SharedArm, SharedArm];
    let seen = 0;
    r.run(60, r.play, () => {
      const [x, y] = [a, b].map((g) => g['hits'].map((h) => h.length).join());
      if (a.phase !== 'play' || b.phase !== 'play' || x !== y) return false;
      if (a['hits'][0].length !== a['hits'][1].length) return false;
      if (a.nth !== b.nth || !a.round.lean || !b.round.lean) return false;
      seen += 1;
      return false;
    });
    expect(seen).toBeGreaterThan(20);
    r.run(900, r.play);
    same(r);
  }, 60_000);

  test('a man and a woman never hold hands', () => {
    const r = open(4, (id) => (id === 'p1' ? 'female' : 'male'));
    const pairs = new Set<string>();
    r.run(900, r.play, () => {
      for (const { game } of r.list) {
        const n = game['seated'];
        if (n < 0) continue;
        const { sides, body } = game.bouts[n]!;
        for (const t of [0, 1] as const) {
          const i = sides[t];
          const m = i === undefined ? undefined : game.turns.roster[t][i];
          if (m && 'id' in m)
            expect(body).toBe(m.id === 'p1' ? 'female' : 'male');
        }
        pairs.add(`${n}`);
      }
      return false;
    });
    expect(pairs.size).toBe(3);
    same(r);
  }, 60_000);
});

describe('nobody waits for ever', () => {
  test('a friend who does nothing loses', () => {
    const r = open(2);
    r.idle.add('p2');
    r.run(300, r.play);
    same(r);
    expect(r.list[0]!.game.result()!.summary).toMatch(/^You won/);
    expect(r.now()).toBeLessThan(90);
  }, 60_000);

  test('the host leaves in the middle of a round', () => {
    for (const n of [2, 4]) {
      const r = open(n);
      r.run(60, r.play, () => r.list[0]!.game['hits'][0].length === 2);
      r.leave('p1');
      r.run(900, r.play);
      same(r);
      r.list.forEach((f) => f.game.dispose());
    }
  }, 60_000);

  test('a page that sleeps, and a line that is cut', () => {
    const r = open(4);
    r.run(60, r.play, () => r.list[0]!.game.nth === 1);
    r.list[0]!.asleep = true;
    r.run(30, r.play);
    r.list[0]!.asleep = false;
    r.run(4, r.play);
    r.list[1]!.cut = true;
    r.run(15, r.play);
    r.list[1]!.cut = false;
    r.run(900, r.play);
    same(r);
  }, 60_000);
});

test('who leaves the match is no longer drawn at the table, and seen on the campus', () => {
  const r = (last = table(4));
  const play = () => undefined;
  r.run(5, play);
  const { game } = r.list[0]!;
  const waits = () => {
    const put = vi.spyOn(game['bench'], 'put');
    game['wait'](game.bouts[0]!);
    return [...put.mock.lastCall![0].keys()];
  };
  const [first] = waits().filter((id) => id !== 'p1');
  expect(first).toBeDefined();
  const put = vi.spyOn(game['bench'], 'put');
  put.mockClear();
  r.leave(first!);
  r.run(1.5, play);
  expect(put).toHaveBeenCalledOnce();
  expect([...put.mock.lastCall![0].keys()]).not.toContain(first);
  expect(hiddenFriends.has(first!)).toBe(false);
});
