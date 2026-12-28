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

type Court = ReturnType<typeof court>;
/** Where the man of a friend was on his own screen, by his own clock. */
function wayOf(f: Court['list'][number]) {
  const way: { t: number; n: number; x: number; z: number }[] = [];
  const { game: g, id } = f;
  return {
    id,
    note() {
      const t = g['time'];
      if (g.phase !== 'live' || !g.active || way.at(-1)?.t === t) return;
      const { x, z } = g.you.at;
      way.push({ t, n: g.n, x, z });
      if (way.length > 60) way.shift();
    },
    /** How far off he is drawn by `o`; undefined when that cannot be said. */
    off(o: SharedDuel) {
      const m = o['manOf'](id);
      const shown = o['wires'].get(id)?.clock.shown;
      if (!m || shown === undefined || o.phase !== 'live' || o['t'] < 1) return;
      const i = way.findIndex((w) => w.t > shown);
      const [a, b] = [way[i - 1], way[i]];
      if (!a || !b || a.n !== o.n || b.n !== o.n) return;
      const k = (shown - a.t) / (b.t - a.t);
      return Math.hypot(
        m.at.x - a.x - (b.x - a.x) * k,
        m.at.z - a.z - (b.z - a.z) * k,
      );
    },
  };
}
/** After the same word everybody has the same score, and the ball in the same hands. */
function agree(r: Court) {
  const by = new Map<number, string>();
  for (const { game: g, id } of r.here()) {
    if (g.phase !== 'live') continue;
    const { owner } = g;
    const now = `${g.log} ${g['pair']} ${owner && g['teamOf'](owner)}`;
    expect(by.get(g.c) ?? now, `${id} at word ${g.c}`).toBe(now);
    by.set(g.c, now);
  }
}

describe('one against one with friends', () => {
  for (const n of [1, 2, 3, 5])
    test(`${n} play to the end and count the same`, () => {
      const r = open(n);
      const late: number[] = [];
      const way = r.list.map((f) => wayOf(f));
      const played = new Set<string>();
      r.run(1500, r.play, () => {
        for (const f of r.list) if (f.game.active) played.add(f.id);
        for (const w of way) w.note();
        for (const f of r.list)
          for (const w of way) {
            const off = f.id === w.id ? undefined : w.off(f.game);
            if (off !== undefined) late.push(off);
          }
        agree(r);
        return r.list.every((f) => f.game.result());
      });
      const log = same(r);
      late.sort((x, y) => x - y);
      if (process.env.TELL)
        console.log(
          `${n}: ${log}, off by ${[0.5, 0.95, 0.99].map((k) => late[Math.floor(late.length * k)]?.toFixed(2))}`,
          said(r),
        );
      expect(played.size).toBe(n);
      if (n > 1) {
        // Where he is drawn against where he was at that moment of his own
        // clock: what is left is a real mistake, not the way of the words.
        expect(late.length).toBeGreaterThan(500);
        expect(late[Math.floor(late.length * 0.5)]).toBeLessThan(0.1);
        expect(late[Math.floor(late.length * 0.95)]).toBeLessThan(1);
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

  // Nothing may be lost for ever: the same score and the same end for both.
  for (const [what, seconds] of [
    ['for a moment', 1.2],
    ['for long: each plays on against the computer', 12],
  ] as const)
    for (const who of ['p1', 'p2'])
      test(`the line of ${who} is cut ${what}, three times`, () => {
        const r = open(2, { lag: 0.1 });
        const f = r.list.find((o) => o.id === who)!;
        for (let i = 0; i < 3; i += 1) {
          r.run(14 + i * 1.7, r.play);
          f.cut = true;
          r.run(seconds, r.play);
          f.cut = false;
        }
        // A word or two later both have the same again.
        r.run(6, r.play);
        let same_ = 0,
          all = 0;
        r.run(1500, r.play, () => {
          const [a, b] = r.list.map((o) => o.game);
          if (a!.phase === 'live' && b!.phase === 'live') {
            all += 1;
            if (a!.log === b!.log) same_ += 1;
          }
          return r.list.every((o) => o.game.result());
        });
        if (process.env.TELL) console.log(who, seconds, same_, all);
        same(r);
        // (It may have ended while the line was cut.)
        if (all) expect(same_ / all).toBeGreaterThan(0.95);
      }, 120_000);

  for (const loss of [0.03, 0.05, 0.08])
    test(`${loss * 100} of 100 words are lost: the same score all the same`, () => {
      const r = open(2, { lag: 0.1, loss });
      r.run(1500, r.play, () => r.list.every((f) => f.game.result()));
      same(r);
    }, 120_000);

  for (const when of ['hand', 'shot', 'score'] as const)
    for (const who of ['p1', 'p2'])
      test(`${who} leaves (${when}): the other one plays on`, () => {
        const r = open(2);
        const g = r.list.find((f) => f.id === who)!.game;
        r.run(200, r.play, () => {
          if (g.log.length < 2) return false;
          if (when === 'score') return g.phase === 'score';
          if (g.phase !== 'live') return false;
          return when === 'hand'
            ? g.owner === g.you
            : g['place'] === 'shot' && g['from']?.man === g.you;
        });
        r.leave(who);
        const [left] = r.here();
        const before = left!.game.log.length;
        r.run(40, r.play);
        expect(left!.game.log.length).toBeGreaterThan(before + 1);
      }, 60_000);
});
