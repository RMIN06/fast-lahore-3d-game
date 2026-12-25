import { describe, expect, test } from 'vitest';
import { decide } from '../../minigames/carrom/player';
import { COINS } from '../../minigames/carrom/rules';
import { rng } from '../../systems/npc';
import { hiddenFriends } from '../scene/hidden';
import { startCarrom, STROKE_S } from './carrom';
import type { SharedCarrom } from './carrom';
import {
  after,
  boardOf,
  discsOf,
  endOf,
  opening,
  stateSchema,
  strikerAt,
  STROKES,
  strokeOf,
} from './carrom-rules';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';

// Whole boards between computers that are only simulated (friends-room.ts).

const room = (n: number, line = {}, seed = 40 + n) =>
  friendsRoom(n, { id: 'carrom', mode: 'two', seed }, startCarrom, line);
type Room = ReturnType<typeof room>;

/** Everybody strikes himself, about as well as the computer. */
const hands = (seed = 1) => {
  const random = rng(seed);
  return ({ game }: Friend<SharedCarrom>) => {
    if (game.phase !== 'aim' || random() < 0.8) return;
    game.play(decide(game.board, game.discs, 'medium', random));
  };
};
const idle = () => undefined;

function same(r: Room) {
  const here = r.here();
  const { state, n } = here[0]!.game.turns;
  expect(state.over).toBeDefined();
  for (const { game } of here) {
    expect(game.turns.state).toEqual(state);
    expect(game.turns.n).toBe(n);
    // What lies on the screen is what was said.
    for (const c of COINS) {
      const d = game.discs[c]!,
        said = discsOf(state)[c]!;
      expect(d.out).toBe(said.out);
      if (!d.out)
        expect(Math.hypot(d.x - said.x, d.z - said.z)).toBeLessThan(1e-6);
    }
    const result = game.result()!;
    expect(result.score).toEqual(here[0]!.game.result()!.score);
    const { winner } = state.over!;
    expect(result.summary).toContain(endOf(state));
    expect(result.summary).toMatch(
      winner === undefined
        ? /^Draw/
        : winner === game.crew.team
          ? / won: /
          : / lost: /,
    );
    expect(result.details).toHaveLength(2);
    game.dispose();
  }
  expect(hiddenFriends.size).toBe(0);
  expect(r.traffic.most).toBeLessThan(2500);
  return n;
}

test('a board always ends, and every state may travel', () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const random = rng(seed);
    let s = opening(seed),
      n = 0;
    while (!s.over) {
      const shot = decide(boardOf(s), discsOf(s), 'medium', random);
      n += 1;
      s = after(s, strokeOf(s, shot), n);
      expect(
        stateSchema.safeParse(JSON.parse(JSON.stringify(s))).error,
      ).toBeUndefined();
    }
    expect(n).toBeLessThanOrEqual(STROKES);
  }
});

describe('a board together', () => {
  for (const n of [1, 2, 3, 4])
    test(`${n} friends, delay and loss: the same board everywhere`, () => {
      const r = room(n, { loss: 0.1 });
      const turns = new Map<string, number>();
      let before = -1;
      const play = hands(n);
      r.run(4000, play, () => {
        const { turns: t } = r.list[0]!.game;
        if (t.n !== before && t.player) {
          before = t.n;
          const who = JSON.stringify(t.player);
          turns.set(who, (turns.get(who) ?? 0) + 1);
        }
        return false;
      });
      same(r);
      expect(turns.size).toBe(n + (n % 2));
    });

  test('the sign says whose turn it is; the others see him aim', () => {
    const r = room(4);
    r.run(3, idle);
    const plays = r.list.filter((f) =>
      /^Your turn: \d+ s$/.test(f.game.hud().score),
    );
    expect(plays).toHaveLength(1);
    const [me] = plays;
    me!.game.shot.angle = 0.4;
    me!.game.shot.power = 0.9;
    r.run(2, idle);
    for (const f of r.list) {
      expect(f.game.hud().question).toBeUndefined();
      expect(f.game.shot.angle).toBeCloseTo(0.4, 2);
      expect(f.game.shot.power).toBeCloseTo(0.9, 2);
      if (f !== me) expect(f.game.hud().score).toMatch(/^p\d plays: \d+ s$/);
      f.game.dispose();
    }
  });
});

describe('nobody waits for ever', () => {
  test('who does not strike: the computer strikes when the time is up', () => {
    const r = room(2);
    r.run(STROKE_S - 2, idle);
    expect(r.list[0]!.game.turns.n).toBe(0);
    r.run(9, idle);
    for (const f of r.list) {
      expect(f.game.turns.n).toBe(1);
      f.game.dispose();
    }
  });

  test('the host leaves in the middle of a stroke, and somebody else as well', () => {
    const r = room(4, { loss: 0.1 });
    const play = hands(8);
    r.run(200, play, () => r.list[0]!.game.phase === 'slide');
    r.leave('p1');
    r.run(200, play, () => r.list[1]!.game.turns.n >= 8);
    r.leave('p3');
    r.run(4000, play);
    same(r);
  });

  test('a page that sleeps, a line that is cut', () => {
    for (const how of ['asleep', 'cut'] as const)
      for (const who of [0, 1]) {
        const r = room(3, {}, 50 + who);
        const play = hands(who + 3);
        r.run(200, play, () => r.list[0]!.game.turns.n >= 3);
        const { n } = r.list[2]!.game.turns;
        r.list[who]![how] = true;
        // Back while the others still play: after the end the room has closed the match.
        const on = () => r.list[2]!.game.turns.n > n + 4;
        r.run(180, play, on);
        expect(on()).toBe(true);
        expect(r.list[2]!.game.turns.player).toBeDefined();
        r.list[who]![how] = false;
        r.run(4000, play);
        same(r);
      }
  });
});

test('words out of turn, wrong or without sense change nothing', () => {
  const r = room(4);
  r.run(2, idle);
  const first = opening(44);
  const mover = strikerAt(r.match().teams, first.turn, first.visits);
  if (!('id' in mover)) throw new Error('no friend');
  const others = r.list.filter((f) => f.id !== mover.id);
  const f = others.at(-1)!;
  const foreign = others.find((o) => o !== f && o.id !== 'p1')!.id;
  const shot = { x: 0, angle: 0, power: 0.9 };
  const s = after(first, strokeOf(first, shot), 1);
  const good = { k: 'carrom', n: 1, s };
  r.tell(foreign, f.id, good);
  r.tell('p9', f.id, good);
  r.tell(mover.id, f.id, { ...good, more: 1 });
  r.tell(mover.id, f.id, { ...good, s: { ...s, down: [[2, 2], []] } });
  r.tell(mover.id, f.id, { ...good, s: { ...s, coins: [] } });
  r.tell(mover.id, f.id, 'hello');
  expect(f.game.turns.n).toBe(0);
  r.tell(mover.id, f.id, good);
  r.tell(mover.id, f.id, good);
  expect(f.game.turns.n).toBe(1);
  expect(f.game.turns.state).toEqual(s);
  r.list.forEach((o) => o.game.dispose());
});
