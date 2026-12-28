import { afterEach, describe, expect, test } from 'vitest';
import { placeOf } from '../../minigames/places';
import { SharedArm, kindsOf, startArmwrestling } from './armwrestling';
import type { Kind } from './armwrestling';
import type { Match } from '../protocol';
import { watchRoom } from './watch-room';
import type { Screen } from './watch-room';

// What one sees of the other one at the table, over a line of 80 to 150 ms.

const venue = placeOf('arm-table');
type Arm = Screen<SharedArm>;

function table(
  choice: Record<string, number> = {},
  teams?: Match['teams'],
  seed = 5,
) {
  const r = watchRoom<SharedArm>(
    {
      id: 'armwrestling',
      mode: 'medium',
      seed,
      choice,
      ctx: () => ({ venue }),
      live: ['do'],
      ...(teams ? { teams } : {}),
    },
    (ctx) => startArmwrestling(ctx) as SharedArm,
  );
  /** Clicks well, and holds while the other one pushes. */
  const play =
    (off: Record<string, number> = {}) =>
    ({ id, game }: Arm) => {
      const { beat } = game.round;
      game['held'].mouse = beat.kind === 'hold' && beat.t > 0.3;
      if (
        beat.kind === 'push' &&
        !beat.hit &&
        beat.t >= beat.at + (off[id] ?? 0)
      )
        game.push();
    };
  return { ...r, play };
}
/** What the body of a team does on this screen. */
const body = ({ game }: Arm, team: 0 | 1) =>
  (game['near'] === team ? game['you'] : game['other']).effort['now'];

let last: ReturnType<typeof table> | undefined;
const open = (...a: Parameters<typeof table>) => (last = table(...a));
afterEach(() => last?.list.forEach((s) => s.game.dispose()));

test('each pushes as often as the other, and a round begins with a ring for both', () => {
  for (let seed = 0; seed < 50; seed += 1) {
    const kinds = kindsOf(seed);
    expect(kinds[0]).toBe('both');
    const n = (k: Kind) => kinds.filter((x) => x === k).length;
    expect(n(0)).toBe(n(1));
  }
});

describe('the friend on the other screen', () => {
  test('his push begins, comes to its full strength and ends; one is warned before', () => {
    const r = open({ rounds: 2 });
    const [a, b] = r.list as [Arm, Arm];
    const seen: { from: number; full: number; end: number; warned: number }[] =
      [];
    let warned = 0,
      now: (typeof seen)[number] | undefined;
    let clicks = 0,
      was = false,
      attacks = 0,
      late = 0,
      clicked = 0;
    r.run(60, r.play({ p2: 0.09 }), () => {
      const { round } = b.game;
      if (b.game.phase !== 'play') {
        now = undefined;
        was = false;
        return;
      }
      if (round.beat.kind === 'hold' && !round.attacked) warned += 1 / 60;
      if (round.beat.kind === 'push') warned = 0;
      const going = a.game['attacks'] === 0;
      if (going && !was) {
        clicks += 1;
        clicked = r.now();
      }
      was = going;
      if (round.attacked && !now) {
        attacks += 1;
        now = { from: r.now(), full: 0, end: 0, warned };
        late = Math.max(late, r.now() - clicked);
        warned = 0;
      }
      if (now) {
        now.full = Math.max(now.full, body(b, 0).push);
        if (!round.attacked && body(b, 0).push < 0.3) {
          now.end = r.now();
          seen.push(now);
          now = undefined;
        }
      }
    });
    expect(clicks).toBeGreaterThan(2);
    expect(attacks).toBeGreaterThanOrEqual(clicks - 1);
    expect(seen.length).toBeGreaterThan(1);
    // Hardly later than the word needs.
    expect(late).toBeLessThan(0.4);
    for (const s of seen) {
      expect(s.warned).toBeGreaterThan(0.5);
      expect(s.full).toBeGreaterThan(0.95);
      expect(s.end - s.from).toBeGreaterThan(1);
      expect(s.end - s.from).toBeLessThan(2.5);
    }
  });

  test('one sees him hold, and get tired of it', () => {
    const r = open({ rounds: 2 });
    const [a, b] = r.list as [Arm, Arm];
    let guard = 0,
      tired = 0,
      open_ = 1;
    r.run(40, r.play(), () => {
      if (a.game['attacks'] !== 0 || a.game.phase !== 'play') return;
      guard = Math.max(guard, body(a, 1).guard);
      tired = Math.max(tired, body(a, 1).tired);
      open_ = Math.min(open_, b.game.round.strength);
    });
    expect(guard).toBeGreaterThan(0.9);
    expect(tired).toBeGreaterThan(0.1);
    expect(tired).toBeCloseTo(1 - open_, 0);
  });

  test('the hands never jump, and both see the same', () => {
    const r = open();
    const was = new Map<string, { x: number; y: number }>();
    let most = 0,
      apart = 0,
      count = 0;
    r.run(200, r.play({ p1: 0.03, p2: 0.06 }), () => {
      for (const { id, game } of r.list) {
        const { x, y } = game['hands'];
        const before = was.get(id);
        // The fall on the table is meant to be quick.
        if (before && game.phase === 'play')
          most = Math.max(most, Math.hypot(x - before.x, y - before.y));
        was.set(id, { x, y });
      }
      const [a, b] = r.list.map((s) => s.game) as [SharedArm, SharedArm];
      if (a.phase !== 'play' || b.phase !== 'play' || a.nth !== b.nth) return;
      apart += Math.abs(a['lean'] + b['lean']);
      count += 1;
    });
    // 1.2 cm in a sixtieth of a second.
    expect(most).toBeLessThan(0.012);
    expect(apart / count).toBeLessThan(0.08);
    const [a, b] = r.list as [Arm, Arm];
    expect(a.game.turns.log).toBe(b.game.turns.log);
    expect(a.game.result()?.score).toEqual(b.game.result()?.score);
  });
});

describe('who watches', () => {
  test('comes in the middle, has the score, and sees both push', () => {
    const r = open({ rounds: 2 });
    r.run(60, r.play({ p2: 0.12 }), () => r.list[0]!.game.nth === 1);
    r.run(3, r.play({ p2: 0.12 }));
    const w = r.watch();
    const pushed = [0, 0];
    let sent = false;
    r.run(200, r.play({ p2: 0.12 }), () => {
      for (const t of [0, 1] as const)
        pushed[t] = Math.max(pushed[t]!, body(w, t).push);
      sent ||= w.game.turns.isChief;
      expect(w.game.round.beat.kind).toBe('rest');
    });
    expect(sent).toBe(false);
    expect(pushed[0]).toBeGreaterThan(0.9);
    expect(pushed[1]).toBeGreaterThan(0.9);
    r.run(12, r.play());
    expect(w.game.turns.log).toBe(r.list[0]!.game.turns.log);
    expect(w.game.hud().score).toMatch(/^p1 \d – \d p2$/);
    w.game.dispose();
  });

  test('comes at any moment of a short game: is never behind, and sees the end', () => {
    // Who does nothing has lost to the computer after half a minute.
    const short = () => open({}, [[{ id: 'p1' }], [{ bot: 1 }]], 8);
    const alone = short();
    expect(alone.run(60, () => {})).toBe(true);
    const all = alone.now();
    alone.list[0]!.game.dispose();
    /** Rounds and pushes that are known on a screen. */
    const known = (g: SharedArm) =>
      100 * g.nth + g['hits'][0].length + g['hits'][1].length;
    let seen = 0;
    for (let from = 0.5; from < all - 3; from += 1.5) {
      const r = short();
      const { game } = r.list[0]!;
      r.run(from, () => {});
      const w = r.watch();
      // When the player knew it; what he knew before is old by now.
      const news: { n: number; at: number }[] = [];
      let had = known(game),
        behind = 0;
      const done = r.run(
        60,
        () => {},
        () => {
          const n = known(game);
          if (n > had && game.phase === 'play') news.push({ n, at: r.now() });
          had = n;
          for (; news[0] && known(w.game) >= news[0].n; seen += 1) {
            const { at } = news.shift()!;
            // The score is said every two seconds: so long he may not know the round.
            const more = at < from + 2.3 ? 2.3 : 0;
            behind = Math.max(behind, r.now() - at - more);
          }
        },
      );
      expect(done).toBe(true);
      expect(news).toEqual([]);
      expect(behind).toBeLessThan(0.7);
      expect(w.game.result()?.score).toEqual(game.result()?.score);
      expect(w.game.result()?.summary).toBe(
        'p1 lost 0–1 against Computer player',
      );
      w.game.dispose();
      game.dispose();
    }
    expect(seen).toBeGreaterThan(100);
  });

  test('a whole game against the computer, and a friend who sees it', () => {
    for (const level of [0, 1, 2]) {
      const r = open({ level }, [[{ id: 'p1' }], [{ bot: 1 }]], level + 3);
      const w = r.watch();
      let attacked = 0;
      const done = r.run(200, r.play({ p1: 0.05 }), () => {
        if (r.list[0]!.game.round.attacked) attacked += 1;
        expect(w.game.hud().status).not.toMatch(/\byour\b/i);
      });
      expect(done).toBe(true);
      expect(attacked).toBeGreaterThan(0);
      expect(w.game.turns.log).toBe(r.list[0]!.game.turns.log);
      w.game.dispose();
      r.list.forEach((s) => s.game.dispose());
    }
  });
});

test('the number of rounds is chosen on the start screen', () => {
  for (const [rounds, need] of [
    [0, 1],
    [2, 3],
  ] as const) {
    const r = open({ rounds });
    expect(r.run(300, r.play({ p2: 0.1 }))).toBe(true);
    const { log } = r.list[0]!.game.turns;
    expect(Math.max(log.split('0').length, log.split('1').length) - 1).toBe(
      need,
    );
    r.list.forEach((s) => s.game.dispose());
  }
});
