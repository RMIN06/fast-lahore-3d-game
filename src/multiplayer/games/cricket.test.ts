import { Group, PerspectiveCamera } from 'three';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import campusJson from '../../../data/campus.json';
import type { MiniGameContext } from '../../minigames/types';
import { venueOf } from '../../minigames/venue';
import { rng } from '../../systems/npc';
import { InputState } from '../../systems/input-map';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadCampus } from '../../world/campus-loader';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { SharedCricket, cricketEvent } from './cricket';
import { inningsOf, nextBall, resultOf } from './cricket-rules';

// Whole matches between computers that are only simulated: every friend has a
// session of his own, a line with a delay, and his own frame rate.

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const venue = venueOf(campus, [], { area: 'cricket-ground' })!;

interface Friend {
  id: string;
  game: SharedCricket;
  input: InputState;
  /** Seconds of a frame. */
  frame: number;
  next: number;
  last: number;
  /** Page in the background, or no line. */
  asleep: boolean;
  cut: boolean;
  gone: boolean;
  scores: Map<number, string>;
}

function room(friends: number, lag = 0.06) {
  const all: Member[] = Array.from({ length: friends }, (_, i) => ({
    id: `p${i + 1}`,
  }));
  if (friends % 2) all.push({ bot: 1 });
  let match: Match = {
    id: 1,
    game: 'cricket',
    mode: 'batting',
    sides: 'two',
    seed: 77 + friends,
    teams: [
      all.filter((_, i) => i % 2 === 0),
      all.filter((_, i) => i % 2 === 1),
    ],
    host: 'p1',
  };
  let now = 0;
  const post: { at: number; to: Friend; from: string; text: string }[] = [];
  const list: Friend[] = [];
  const listeners = new Map<string, (from: string, e: unknown) => void>();
  const random = rng(friends);

  for (let i = 1; i <= friends; i += 1) {
    const id = `p${i}`;
    const input = new InputState();
    input.setContext('minigame');
    const ctx = {
      scene: new Group(),
      camera: new PerspectiveCamera(),
      input,
      player: { teleport: () => {}, setYaw: () => {} },
      venue,
      random,
      listen: () => {},
      get match() {
        return match;
      },
      you: id,
      isHost: () => match.host === id,
      present: () =>
        new Set(
          list
            .filter((f) => f.id === id || !(f.gone || f.cut))
            .map((f) => f.id),
        ),
      nameOf: (m: Member) => ('id' in m ? m.id : 'Computer player'),
      lookOf: (m: Member) => ('id' in m ? DEFAULT_AVATAR : undefined),
      send: (e: unknown) => {
        const me = list.find((f) => f.id === id);
        if (me?.cut) return false;
        expect(cricketEvent.safeParse(e).success).toBe(true);
        for (const to of list)
          if (to !== me && !to.cut && !to.gone)
            post.push({ at: now + lag, to, from: id, text: JSON.stringify(e) });
        return true;
      },
      onEvent: (fn: (from: string, e: unknown) => void) => {
        listeners.set(id, fn);
      },
    } as unknown as MiniGameContext as SharedContext;
    list.push({
      id,
      input,
      game: new SharedCricket(ctx),
      frame: [1 / 30, 1 / 24, 1 / 18, 1 / 21][i % 4]!,
      next: 0,
      last: 0,
      asleep: false,
      cut: false,
      gone: false,
      scores: new Map(),
    });
  }

  /** Clicks as a person does: a little beside the right moment, by the picture. */
  function play(f: Friend) {
    const { game, input } = f;
    const { bowler, batter } = game['roles'];
    if (game['aiming']) {
      const held = game['held'];
      if (held === undefined) {
        input.up('Mouse0');
        input.down('Mouse0');
      } else if (held > 0.9) input.up('Mouse0');
    } else if (
      'id' in batter &&
      batter.id === f.id &&
      game.batting.phase === 'delivery' &&
      !game['swings'].has(game.at) &&
      game.batting.t > 0.72 + 0.16 * game['chance'].more[63]!
    ) {
      input.up('Mouse0');
      input.down('Mouse0');
    } else if (!('id' in bowler && bowler.id === f.id)) input.up('Mouse0');
  }

  return {
    list,
    now: () => now,
    patch: (change: Partial<Match>) => (match = { ...match, ...change }),
    match: () => match,
    tell: (from: string, to: Friend, e: unknown) =>
      listeners.get(to.id)!(from, e),
    run(seconds: number, each?: () => void) {
      const end = now + seconds;
      while (now < end) {
        now += 1 / 120;
        while (post.length && post[0]!.at <= now) {
          const { to, from, text } = post.shift()!;
          if (!to.cut && !to.gone)
            listeners.get(to.id)!(from, JSON.parse(text));
        }
        for (const f of list) {
          if (f.asleep || f.gone || now < f.next) continue;
          const dt = Math.min(0.25, now - f.last);
          f.last = now;
          f.next = now + f.frame;
          play(f);
          f.game.update(dt);
          const [a, b] = f.game.log;
          f.scores.set(a.length + b.length, `${a}|${b}`);
        }
        each?.();
        if (list.every((f) => f.gone || f.game.result())) return;
      }
    },
  };
}
type Room = ReturnType<typeof room>;

function same(r: Room) {
  const here = r.list.filter((f) => !f.gone);
  const [first] = here;
  expect(nextBall(first!.game.log)).toBeUndefined();
  for (const f of here) {
    expect(f.game.log).toEqual(first!.game.log);
    expect(f.game.result()?.summary).toBe(resultOf(first!.game.log));
  }
}

beforeAll(() => {
  vi.stubGlobal('window', {});
});

describe('cricket together', () => {
  for (const n of [1, 2, 3, 8])
    test(`${n} friends play a whole match and agree on every ball`, () => {
      const r = room(n);
      const differ = new Set<string>();
      r.run(400, () => {
        for (const f of r.list) {
          const { game } = f;
          const seen = game['seen'];
          const word = seen && nextWord(game);
          if (word && word !== seen)
            differ.add(
              `${f.id} ball ${game.at}: ${word}, seen ${seen}, click ${game['swings'].get(game.at)}, bat ${JSON.stringify(game['roles'].batter)}, luck ${game['chance'].luck}`,
            );
        }
      });
      same(r);
      // Everybody has seen the same score after every ball.
      const [first] = r.list;
      for (const f of r.list)
        for (const [k, log] of f.scores) expect(first!.scores.get(k)).toBe(log);
      // And the others saw what the batter saw, not only the same number.
      expect([...differ]).toEqual([]);
      console.log(
        `${n}: ${r.list[0]!.game.result()!.summary}, ${inningsOf(first!.game.log[0]).runs} runs first, ${Math.round(r.now())} s`,
      );
      r.list.forEach((f) => f.game.dispose());
    }, 60_000);

  test('the host leaves in the middle: the next one goes on', () => {
    const r = room(4);
    r.run(20);
    r.list[0]!.gone = true;
    r.patch({
      host: 'p2',
      teams: [[{ bot: 1 }, { id: 'p3' }], r.match().teams[1]],
    });
    r.run(400);
    same(r);
  }, 60_000);

  test('nobody is left waiting for a page that sleeps, even the host', () => {
    for (const who of [0, 1]) {
      const r = room(2);
      r.run(9);
      r.list[who]!.asleep = true;
      r.run(60);
      const known = r.list[1 - who]!.game.log.join('').length;
      expect(known).toBeGreaterThan(2);
      // He comes back and hears what he has missed.
      r.list[who]!.asleep = false;
      r.run(400);
      same(r);
    }
  }, 60_000);

  test('a very slow line: pictures may differ, the score does not', () => {
    const r = room(2, 0.45);
    r.run(500);
    same(r);
  }, 60_000);

  test('a lost line: he comes back into the same match', () => {
    const r = room(3);
    r.run(12);
    r.list[1]!.cut = true;
    r.run(30);
    r.list[1]!.cut = false;
    r.run(400);
    same(r);
  }, 60_000);

  test('words of others out of turn, twice or without sense change nothing', () => {
    const r = room(4);
    r.run(3);
    const [, p2, p3] = r.list;
    const { at } = p3!.game;
    const log = [...p3!.game.log];
    // p3 bats later, p2 bowls: neither decides this ball.
    r.tell('p2', p3!, { k: 'ball', b: at, code: '6' });
    r.tell('p9', p3!, { k: 'ball', b: at, code: '6' });
    r.tell('p1', p3!, { k: 'ball', b: at + 4, code: '6' });
    r.tell('p1', p3!, { k: 'ball', b: at, code: '9' });
    r.tell('p2', p3!, { k: 'here', log: ['666666', ''] });
    r.tell('p1', p3!, 'hello');
    expect(p3!.game.log).toEqual(log);
    r.tell('p1', p3!, { k: 'ball', b: at, code: '1' });
    r.tell('p1', p3!, { k: 'ball', b: at, code: '1' });
    expect(p3!.game.log).toEqual([`${log[0]}1`, '']);
    expect(p2!.game.log).toEqual(log);
  });
});

/** The word of the batter for the ball that is on this screen. */
const nextWord = (game: SharedCricket) =>
  game.at < 12 ? game.log[0][game.at] : game.log[1][game.at - 12];
