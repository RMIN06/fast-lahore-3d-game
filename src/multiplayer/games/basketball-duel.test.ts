import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Moment } from '../../minigames/basketball/moments';
import { campus, layouts } from '../../minigames/classroom/testing';
import { venueOf } from '../../minigames/venue';
import { hiddenFriends } from '../scene/hidden';
import type { SharedDuel } from './basketball-duel';
import { startBasketball } from './basketball';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';

// Whole matches one against one between computers that are only simulated.

const venue = venueOf(campus, layouts, { area: 'area:basketball' })!;
const KEYS = {
  primary: 'Mouse0',
  jump: 'Space',
  tackle: 'KeyF',
  sprint: 'ShiftLeft',
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
} as const;
type Key = keyof typeof KEYS;
const VIEW = { yaw: 0, pitch: 0 };

function court(n: number, line: { lag?: number; loss?: number } = {}) {
  const r = friendsRoom<SharedDuel>(
    n,
    { id: 'basketball', mode: 'duel' },
    (ctx) => startBasketball(Object.assign(ctx, { venue })) as SharedDuel,
    line,
  );
  const seen = new Map<string, Moment[]>();
  const hands = new Map<
    string,
    { held: Set<Key>; wait: number; aim: number; last: number }
  >();
  for (const f of r.list) {
    seen.set(f.id, []);
    hands.set(f.id, { held: new Set(), wait: 0, aim: 0.7, last: 0 });
    f.game.onMoment = (m) => seen.get(f.id)!.push(m);
  }
  /** To the ring with the ball, in front of the other one without it. */
  const play = (f: Friend<SharedDuel>) => {
    const { game: g } = f;
    const { input, random } = f.ctx;
    const hand = hands.get(f.id)!;
    const now = r.now();
    const hold = (k: Key, on: boolean) => {
      if (on === hand.held.has(k)) return;
      hand.held[on ? 'add' : 'delete'](k);
      input[on ? 'down' : 'up'](KEYS[k], now * 1000, VIEW);
    };
    const tap = (k: Key) => {
      input.down(KEYS[k], now * 1000, VIEW);
      input.up(KEYS[k], now * 1000 + 1, VIEW);
    };
    const frame = () => {
      input.frame(now * 1000, now - hand.last, VIEW);
      hand.last = now;
    };
    const { you, them, f: ball, hoop, stage } = g;
    if (g.phase !== 'live' || !g.active) {
      for (const k of [...hand.held]) hold(k, false);
      return frame();
    }
    const a = stage.a(you.at.x, you.at.z),
      b = stage.b(you.at.x, you.at.z);
    const go = (ta: number, tb: number) => {
      hold('moveForward', ta - a > 0.25);
      hold('moveBack', ta - a < -0.25);
      hold('moveRight', tb - b > 0.25);
      hold('moveLeft', tb - b < -0.25);
    };
    const near = Math.hypot(them.at.x - you.at.x, them.at.z - you.at.z);
    if (g.owner === you) {
      if (you.shot) {
        if (you.shot.t / you.bar >= hand.aim) hold('primary', false);
        return frame();
      }
      hold('primary', false);
      const d = Math.hypot(hoop.a - a, b);
      if (!g.cleared) go(hoop.a - 7.6, b);
      else {
        go(hoop.a - 0.5, Math.sin(now) * 2);
        hold('sprint', true);
        if (near < 1.3 && now > hand.wait) {
          tap('jump');
          hand.wait = now + 0.8;
        }
        if (d < 2.6 || (near > 2 && d < 6)) {
          hand.aim = 0.7 + (random() - 0.5) * 0.25;
          hold('primary', true);
        }
      }
    } else if (g.owner === them) {
      const ta = stage.a(them.at.x, them.at.z),
        tb = stage.b(them.at.x, them.at.z);
      go(ta + (hoop.a - ta) * 0.2, tb * 0.8);
      const { shot } = them;
      if (now > hand.wait && near < 1.6) {
        if (shot && shot.motion.contact - them.who.t < 0.36) {
          tap('jump');
          hand.wait = now + 1;
        } else if (!shot && !them.h.inHand && random() < 0.1) {
          tap('tackle');
          hand.wait = now + 1.2;
        }
      }
    } else go(stage.a(ball.x, ball.z), stage.b(ball.x, ball.z));
    frame();
  };
  return { ...r, play, seen };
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
        expect(far[Math.floor(far.length * 0.95)]).toBeLessThan(1);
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
