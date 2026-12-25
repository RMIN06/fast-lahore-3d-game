import { describe, expect, test } from 'vitest';
import {
  coordinates,
  from,
  squareNamed,
  to,
  WHITE,
} from '../../minigames/chess/rules';
import { rng } from '../../systems/npc';
import { hiddenFriends } from '../scene/hidden';
import { MOVE_S, MOVES, moverAt, replay, startChess } from './chess';
import type { SharedChess } from './chess';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';

// Whole games between computers that are only simulated (friends-room.ts).

const room = (n: number, line = {}, seed = 40 + n) =>
  friendsRoom(n, { id: 'chess', mode: 'medium', seed }, startChess, line);
type Room = ReturnType<typeof room>;

/** Everybody moves with his own hand, at random, taking what he can. */
const hands = (seed = 1) => {
  const random = rng(seed);
  return ({ game }: Friend<SharedChess>) => {
    if (game.phase === 'promote') return game.choose(0);
    if (!game.myTurn || random() < 0.6) return;
    const { legal, position } = game.game;
    const takes = legal.filter((m) => position.board[to(m)]);
    const list = takes.length ? takes : legal;
    const m = list[Math.floor(random() * list.length)]!;
    game.press(from(m));
    game.press(to(m), true);
  };
};
const idle = () => undefined;

function same(r: Room) {
  const here = r.here();
  const { state } = here[0]!.game.turns;
  const end = replay(state)?.end;
  expect(end).toBeDefined();
  for (const { game } of here) {
    expect(game.turns.state).toBe(state);
    expect(game.game.moves.map((m) => coordinates(m.move))).toEqual(
      state
        .split(' ')
        .filter((w) => /\d/.test(w))
        .map((w) => w.replace('=', '')),
    );
    const result = game.result()!;
    expect(result.score).toEqual(here[0]!.game.result()!.score);
    const own = result.score[game.crew.team ? 'b' : 'a'];
    expect(result.summary).toMatch(
      end!.winner === undefined ? /^Draw/ : own ? / won: / : / lost: /,
    );
    expect(result.details).toHaveLength(2);
    game.dispose();
  }
  expect(hiddenFriends.size).toBe(0);
  expect(r.traffic.most).toBeLessThan(1200);
  return state;
}

describe('the list of moves', () => {
  test('is a game by the rules, or nothing', () => {
    expect(replay('')!.moves).toHaveLength(0);
    expect(replay('e2e4 e7e5')!.moves).toHaveLength(2);
    expect(replay('e2e5')).toBeUndefined();
    expect(replay('e2e4 draw')).toBeUndefined();
    expect(replay('e2e4= draw')!.end).toEqual({ reason: 'agreement' });
    expect(replay('e2e4 resign')!.end!.winner).toBe(WHITE);
    expect(replay('e2e4 resign e7e5')).toBeUndefined();
  });

  test('partners move in turns', () => {
    const teams = [
      [{ id: 'p1' }, { id: 'p2' }],
      [{ id: 'p3' }, { bot: 1 }],
    ] as Parameters<typeof moverAt>[0];
    expect([0, 1, 2, 3, 4].map((p) => moverAt(teams, 1, p))).toEqual([
      { id: 'p3' },
      { id: 'p1' },
      { bot: 1 },
      { id: 'p2' },
      { id: 'p3' },
    ]);
  });

  test('ends after the last move that is allowed, by the pieces', () => {
    const random = rng(3);
    const reasons = new Set<string>();
    for (let k = 0; k < 12; k += 1) {
      let log = '';
      for (;;) {
        const g = replay(log)!;
        if (g.end) {
          expect(g.moves.length).toBeLessThanOrEqual(MOVES * 2);
          reasons.add(g.end.reason);
          break;
        }
        const m = g.legal[Math.floor(random() * g.legal.length)]!;
        log += `${log && ' '}${coordinates(m)}`;
      }
    }
    expect([...reasons]).toContain('more pieces');
  });
});

describe('a game together', () => {
  for (const n of [1, 2, 3, 4])
    test(`${n} friends, delay and loss: the same game everywhere`, () => {
      const r = room(n, { loss: 0.1 });
      r.run(3000, hands(n));
      const state = same(r);
      expect(state.split(' ').length).toBeGreaterThan(8);
    });

  test('everybody sees whose turn it is, from the own side', () => {
    const r = room(4);
    r.run(3, idle);
    const signs = r.list.map((f) => f.game.hud());
    expect(signs.filter((h) => h.score.startsWith('Your turn'))).toHaveLength(
      1,
    );
    expect(
      signs.filter((h) => /^p\d plays: \d+ s$/.test(h.score)),
    ).toHaveLength(3);
    for (const { game } of r.list) {
      expect(game.hud().board!.players[1]!.name).toMatch(/^You and p\d$/);
      expect(game.hud().board!.actions.map((a) => a.id)).toEqual([
        'view',
        'draw',
        'resign',
      ]);
      game.dispose();
    }
  });

  test('resign, and a draw that is offered and taken', () => {
    for (const how of ['resign', 'draw'] as const) {
      const r = room(2);
      const turn = () => r.list.find((f) => f.game.myTurn)?.game;
      r.run(20, idle, () => Boolean(turn()));
      const first = turn()!;
      if (how === 'resign') {
        first.act('resign');
        first.choose(0);
      } else {
        first.act('draw');
        const m = first.game.legal[0]!;
        first.press(from(m));
        first.press(to(m), true);
        r.run(20, idle, () => Boolean(turn()) && turn() !== first);
        expect(turn()!.hud().status).toContain('They offer a draw');
        turn()!.act('draw');
      }
      r.run(20, idle);
      const state = same(r);
      expect(state.endsWith(how)).toBe(true);
    }
  });
});

describe('nobody waits for ever', () => {
  test('who does not move: the computer moves when the time is up', () => {
    const r = room(2);
    r.run(MOVE_S - 2, idle);
    expect(r.list[0]!.game.turns.n).toBe(0);
    r.run(8, idle);
    for (const f of r.list) {
      expect(f.game.turns.n).toBe(1);
      expect(f.game.game.moves).toHaveLength(1);
      f.game.dispose();
    }
  });

  test('time is up with a pawn between two squares', () => {
    const r = room(2);
    r.run(20, idle, () => r.list.some((f) => f.game.myTurn));
    const { game } = r.list.find((f) => f.game.myTurn)!;
    game.press(squareNamed(game.side === WHITE ? 'e2' : 'e7'));
    game.phase = 'promote';
    game['pendingPromotion'] = [squareNamed('e2'), squareNamed('e4'), true];
    r.run(MOVE_S + 8, idle);
    expect(game.phase).toBe('play');
    expect(game.turns.n).toBeGreaterThan(0);
    r.list.forEach((f) => f.game.dispose());
  });

  test('the host leaves, and somebody else as well', () => {
    const r = room(4, { loss: 0.1 });
    const play = hands(8);
    r.run(200, play, () => r.list[1]!.game.turns.n >= 6);
    r.leave('p1');
    r.run(200, play, () => r.list[1]!.game.turns.n >= 14);
    r.leave('p3');
    r.run(3000, play);
    same(r);
  });

  test('a page that sleeps, a line that is cut', () => {
    for (const how of ['asleep', 'cut'] as const)
      for (const who of [0, 1]) {
        const r = room(3, {}, 50 + who);
        const play = hands(who + 3);
        r.run(200, play, () => r.list[0]!.game.turns.n >= 4);
        const n = r.list[2]!.game.turns.n;
        r.list[who]![how] = true;
        // Back while the others still play: after the end the room has closed the match.
        const on = () => r.list[2]!.game.turns.n > n + 4;
        r.run(120, play, on);
        expect(on()).toBe(true);
        expect(r.list[2]!.game.turns.player).toBeDefined();
        r.list[who]![how] = false;
        r.run(3000, play);
        same(r);
      }
  });
});

test('words out of turn, wrong or without sense change nothing', () => {
  const r = room(4);
  r.run(2, idle);
  const { teams } = r.match();
  const mover = moverAt(teams, r.list[0]!.game.white, 0);
  if (!('id' in mover)) throw new Error('no friend');
  const others = r.list.filter((f) => f.id !== mover.id);
  const f = others.at(-1)!;
  const foreign = others.find((o) => o !== f && o.id !== 'p1')!.id;
  const good = { k: 'chess', log: 'e2e4' };
  r.tell(foreign, f.id, good);
  r.tell('p9', f.id, good);
  r.tell(mover.id, f.id, { k: 'chess', log: 'e2e5' });
  r.tell(mover.id, f.id, { k: 'chess', log: 'e2e4 hello' });
  r.tell(mover.id, f.id, { ...good, more: 1 });
  r.tell(mover.id, f.id, 'hello');
  expect(f.game.turns.state).toBe('');
  r.tell(mover.id, f.id, good);
  r.tell(mover.id, f.id, good);
  expect(f.game.turns.state).toBe('e2e4');
  r.list.forEach((o) => o.game.dispose());
});
