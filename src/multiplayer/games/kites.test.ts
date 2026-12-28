import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import { beforeAll, describe, expect, test } from 'vitest';
import { newMind, decide, RIVALS } from '../../minigames/world/kites/rules';
import { walkMap } from '../../state/npc-store';
import { rng } from '../../systems/npc';
import { loadedCampus } from '../../world/campus';
import { createNpcSim } from '../../world/npc-world';
import { secondCourt } from '../server/teams';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';
import { FLY_S, pointsOf, rowOf, SharedKites, startKites } from './kites';

// A whole sky of kites between computers that are only simulated (friends-room.ts).

beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  walkMap.query = createNpcSim(navMesh, loadedCampus.campus).query;
});

const room = (n: number, line = {}) =>
  friendsRoom(
    n,
    { id: 'kites', mode: 'day' },
    (ctx) => new SharedKites(ctx),
    line,
  );
type Room = ReturnType<typeof room>;

/** Everybody flies with the keys, as well as the best rival. */
function hands(seed = 1) {
  const random = rng(seed);
  const minds = new Map<string, ReturnType<typeof newMind>>();
  const ustad = RIVALS[2]!;
  return (f: Friend<SharedKites>) => {
    const { flyers } = f.game;
    const own = f.game['own'];
    const mind = minds.get(f.id) ?? newMind(ustad);
    minds.set(f.id, mind);
    const goal = f.game['nearest'](own);
    if (!goal) return;
    const h = decide(
      ustad,
      mind,
      own.kite,
      own.x,
      goal.kite,
      goal.x,
      own.touching,
      f.frame,
      random,
    );
    expect(flyers).toContain(goal);
    const { input } = f.ctx;
    const key = (code: string, on: boolean) =>
      on ? input.down(code) : input.up(code);
    key('KeyD', h.turn > 0);
    key('KeyA', h.turn < 0);
    key('KeyW', h.pull);
    key('KeyS', h.give);
  };
}
const idle = () => undefined;

function same(r: Room) {
  const here = r.here();
  const first = here[0]!.game.result()!;
  for (const { game } of here) {
    const result = game.result()!;
    expect(result.score).toEqual(first.score);
    const { a, b } = result.score as { a: number; b: number };
    const [mine, theirs] = game.crew.team ? [b, a] : [a, b];
    expect(result.summary).toMatch(
      a === b ? /^Draw/ : mine > theirs ? / won: / : / lost: /,
    );
    expect(result.details).toHaveLength(2);
    game.dispose();
  }
  expect(r.traffic.most).toBeLessThan(3000);
  return first.score as { a: number; b: number };
}

test('the row: the teams mixed, and room for all', () => {
  for (let n = 1; n <= 8; n += 1) {
    const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
    const row = rowOf(secondCourt(ids)!);
    expect(row).toHaveLength(n + (n % 2));
    row.forEach((f, i) => {
      if (i) {
        expect(f.team).not.toBe(row[i - 1]!.team);
        expect(f.x - row[i - 1]!.x).toBeGreaterThanOrEqual(10);
      }
      expect(Math.abs(f.x)).toBeLessThanOrEqual(35);
    });
  }
  const flyers = [{ team: 0 }, { team: 1 }] as const;
  expect(pointsOf(flyers, [[0, 2, 1], [3]], 0)).toBe(3);
  expect(pointsOf(flyers, [[0, 2, 1], [3]], 1)).toBe(3);
});

describe('one sky', () => {
  for (const n of [1, 2, 3, 4, 8])
    test(`${n} friends, delay and loss: the same end everywhere`, () => {
      const r = room(n, { loss: 0.1 });
      r.run(FLY_S + 20, hands(n));
      const { a, b } = same(r);
      // Lines were cut, and not only by the computer.
      if (n > 1) expect(a + b).toBeGreaterThan(0);
    });

  test('all see every kite where its flyer sees it', () => {
    const r = room(4, { lag: 0.05 });
    r.run(9, hands(2));
    for (const f of r.list) {
      const { own } = f.game as unknown as { own: SharedKites['flyers'][0] };
      for (const o of r.list) {
        const seen = o.game.flyers[own.i]!;
        expect(seen.paper.at.distanceTo(own.paper.at)).toBeLessThan(3);
        expect(seen.hand.distanceTo(own.hand)).toBeLessThan(0.01);
      }
      expect(f.game.hud().score).toBe('Your team 0 – 0');
      expect(f.game.hud().status).toMatch(/^2:5\d · Nobody can cut you/);
    }
    r.list.forEach((f) => f.game.dispose());
  });

  test('a cut counts for the other team, on every screen', () => {
    const r = room(2, { loss: 0.2 });
    r.run(11, idle);
    const [one, two] = r.list as [Friend<SharedKites>, Friend<SharedKites>];
    const own = one.game['own'];
    one.game['lost'](own, two.game['own'].i, 'cut');
    r.run(2, idle);
    expect(one.game.hud().score).toBe('Your team 0 – 1');
    expect(two.game.hud().score).toBe('Your team 1 – 0');
    expect(two.game.flyers[own.i]!.paper.loose).toBe(true);
    r.run(4, idle);
    expect(two.game.flyers[own.i]!.paper.loose).toBe(false);
    r.list.forEach((f) => f.game.dispose());
  });
});

describe('nobody waits for ever', () => {
  test('the host leaves: the computer flies his kite, the clock goes on', () => {
    const r = room(4, { loss: 0.1 });
    const play = hands(5);
    r.run(50, play);
    r.leave('p1');
    r.run(FLY_S, play);
    same(r);
    expect(r.now()).toBeLessThan(FLY_S + 15);
  });

  test('a page that sleeps, a line that is cut', () => {
    for (const how of ['asleep', 'cut'] as const)
      for (const who of [0, 1]) {
        const r = room(3);
        const play = hands(who + 3);
        r.run(30, play);
        r.list[who]![how] = true;
        r.run(40, play);
        r.list[who]![how] = false;
        r.run(FLY_S, play);
        same(r);
        expect(r.now()).toBeLessThan(FLY_S + 15);
      }
  });
});

test('words about the kites of others, wrong or without sense change nothing', () => {
  const r = room(4);
  r.run(1, idle);
  const [host, , f] = r.list as [
    Friend<SharedKites>,
    Friend<SharedKites>,
    Friend<SharedKites>,
  ];
  const { flyers } = f.game;
  const of = (id: string) => r.list.find((o) => o.id === id)!.game['own'].i;
  const by = Array.from({ length: 9 }, () => 1);
  const { side, up, line, nose, vs, vu, run, tension, health } =
    flyers[0]!.kite;
  const kite = { side, up, line, nose, vs, vu, run, tension, health };
  const word = { i: of('p4'), n: 999, by, wait: 0, safe: 0, kite };
  const say = (from: string, list: unknown[]) =>
    r.tell(from, f.id, { k: 'kites', t: 1, list });
  say('p2', [word]);
  say('p9', [word]);
  say('p4', [{ ...word, i: 9 }]);
  say('p4', [{ ...word, by: [1] }]);
  r.tell('p4', f.id, { k: 'end', by: flyers.map(() => by) });
  r.tell('p4', f.id, 'hello');
  expect(f.game.hud().score).toBe('Your team 0 – 0');
  expect(f.game.result()).toBeUndefined();
  say('p4', [word]);
  expect(f.game.hud().score).not.toBe('Your team 0 – 0');
  expect(host.game.hud().score).toBe('Your team 0 – 0');
  r.list.forEach((o) => o.game.dispose());
});

test('the start waits for the walking map', async () => {
  const r = room(1);
  const s = startKites(r.list[0]!.ctx);
  expect(s.ownsCamera).toBe(true);
  // The code of the game is loaded with some patience.
  for (let i = 0; i < 50 && !s.hud().score; i += 1) {
    await new Promise((r) => setTimeout(r, 5));
    s.update(0.1);
  }
  expect(s.hud().score).toBe('Your team 0 – 0');
  s.dispose();
  r.list[0]!.game.dispose();
});

test('with names for the teams everybody still knows which score is his', () => {
  const r = friendsRoom(
    2,
    { id: 'kites', mode: 'duel', names: ['Team A', 'Team B'], eyes: true },
    (ctx) => new SharedKites(ctx),
  );
  r.run(1, idle);
  expect(r.list.map((f) => f.game.hud().score)).toEqual([
    'Team A (you) 0 – 0 Team B',
    'Team B (you) 0 – 0 Team A',
    'Team A 0 – 0 Team B',
  ]);
  r.list.forEach((f) => f.game.dispose());
});
