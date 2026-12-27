import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { onSound } from '../../systems/audio-events';
import { bareContext } from '../board/testing';
import { ChessSession } from './game';
import {
  BLACK,
  from,
  KING,
  KNIGHT,
  PAWN,
  QUEEN,
  squareNamed,
  to,
  WHITE,
} from './rules';
import { standing } from './set';

const start = (seed = 3) => {
  const ctx = bareContext(seed);
  const session = new ChessSession(ctx, 'easy');
  return { ctx, session };
};
/** Runs the clock until the pieces rest and it is the player's turn (or the game is over). */
const settle = (s: ChessSession, seconds = 6) => {
  for (let t = 0; t < seconds; t += 0.05) s.update(0.05);
};
/** The computer has no worker here; give it time to answer in small searches. */
const waitForMe = (s: ChessSession) => {
  for (
    let i = 0;
    i < 400 &&
    !(s.myTurn && !s.hud().board!.state.includes('moving')) &&
    s.phase === 'play';
    i += 1
  )
    s.update(0.05);
};
const ray = (s: ChessSession, square: string, height = 0) => {
  const at = standing(squareNamed(square)).applyMatrix4(s.set.group.matrix);
  const target = at.clone().setY(at.y + height),
    eye = new THREE.Vector3(0, 0.6, 0.6);
  return new THREE.Ray(eye, target.sub(eye).normalize());
};
/** The private mouse handlers, as the seat calls them. */
const mouse = (s: ChessSession) =>
  (
    s.seat as unknown as {
      handlers: {
        move(r: THREE.Ray): void;
        press(r: THREE.Ray): void;
        release(r: THREE.Ray): void;
        key(c: string): boolean;
      };
    }
  ).handlers;

describe('chess session', () => {
  test('asks for a side, then plays by clicks; the computer answers', () => {
    const { session: s } = start();
    expect(s.hud().question?.options).toHaveLength(3);
    s.choose(0);
    expect(s.side).toBe(WHITE);
    s.press(squareNamed('e2'));
    expect(s.selected).toBe(squareNamed('e2'));
    s.press(squareNamed('e5')); // not legal: lets go
    expect(s.selected).toBeUndefined();
    s.press(squareNamed('e2'));
    s.press(squareNamed('e4'));
    expect(s.game.moves[0]!.san).toBe('e4');
    waitForMe(s);
    expect(s.game.moves).toHaveLength(2);
    expect(s.hud().board!.moves![0]).toMatch(/^1\. e4 \S+$/);
    s.dispose();
  });

  test('the bar shows the keys that work now', () => {
    const { session: s } = start();
    const keys = () => Object.fromEntries(s.hud().keys!);
    expect(keys()).toHaveProperty('1–3');
    s.choose(0);
    expect(keys()['Click / drag']).toBe('pick your piece');
    s.press(squareNamed('e2'));
    expect(keys()['Click / drag']).toBe('move to a dot');
    s.press(squareNamed('e4'));
    expect(keys()).not.toHaveProperty('Enter');
    waitForMe(s);
    expect(keys()['Enter']).toBe('pick it');
    s.act('resign');
    expect(s.hud().keys).toHaveLength(2);
    s.dispose();
  });

  test('a click goes past a piece that cannot move to the one behind it', () => {
    const { session: s } = start();
    s.choose(0);
    // The king stands in front of his pawn.
    const aim = ray(s, 'e2');
    expect(s.set.pick(aim).pieces.map((p) => p.type)).toEqual([KING, PAWN]);
    mouse(s).press(aim);
    mouse(s).release(aim);
    expect(s.selected).toBe(squareNamed('e2'));
    s.press(squareNamed('e2'));
    s.press(squareNamed('e1'));
    expect(s.selected).toBeUndefined();
    expect(s.hud().status).toBe('This king has no legal move now.');
    s.dispose();
  });

  test('every piece stands where the rules say after a whole game against itself', () => {
    const { session: s } = start(11);
    s.choose(0);
    for (let n = 0; n < 160 && !s.game.end; n += 1) {
      const legal = s.game.legal;
      s.play(legal[(n * 7919) % legal.length]!);
      settle(s, 0);
      // Let every movement finish before looking.
      for (let i = 0; i < 40; i += 1)
        (s as unknown as { hands: { update(dt: number): void } }).hands.update(
          0.1,
        );
      s.game.position.board.forEach((code, square) => {
        if (square & 0x88) return;
        const p = s.set.on(square);
        expect(p ? p.type | p.side : 0, `${n}: square ${square}`).toBe(code);
        if (p && !p.lean)
          expect(p.at.distanceTo(standing(square))).toBeLessThan(0.003);
      });
    }
    // Captured pieces stand beside the board, never two in one place.
    const off = s.set.pieces.filter((p) => p.square === undefined);
    expect(off.length).toBeGreaterThan(3);
    off.forEach((p, i) => {
      expect(Math.abs(p.at.x)).toBeGreaterThan(0.235);
      expect(Math.abs(p.at.x)).toBeLessThan(0.36);
      off
        .slice(i + 1)
        .forEach((q) => expect(p.at.distanceTo(q.at)).toBeGreaterThan(0.03));
    });
    expect(s.set.pieces).toHaveLength(32);
    s.dispose();
  });

  test('take-back restores captures, castling, en passant and promotion', () => {
    const { session: s } = start();
    const cases: [fen: string, move: string][] = [
      ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1'],
      ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1c1'],
      ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6'],
      ['1r2k3/P7/8/8/8/8/7P/4K3 w - - 0 1', 'a7b8n'],
      ['4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4d5'],
    ];
    for (const [fen, name] of cases) {
      s.begin(WHITE, fen);
      const before = s.game.position.fen();
      const m = s.game.legal.find(
        (x) =>
          s.game.position &&
          name.startsWith(
            `${'abcdefgh'[from(x) & 7]}${(from(x) >> 4) + 1}${'abcdefgh'[to(x) & 7]}${(to(x) >> 4) + 1}`,
          ) &&
          (name.length === 4 || ((x >> 14) & 7) === KNIGHT),
      )!;
      s.play(m);
      for (let i = 0; i < 40; i += 1) s.update(0.05);
      s.act('undo');
      for (let i = 0; i < 40; i += 1)
        (s as unknown as { hands: { update(dt: number): void } }).hands.update(
          0.1,
        );
      expect(s.game.position.fen(), name).toBe(before);
      s.game.position.board.forEach((code, square) => {
        if (square & 0x88) return;
        const p = s.set.on(square);
        expect(p ? p.type | p.side : 0, `${name} at ${square}`).toBe(code);
      });
    }
    s.dispose();
  });

  test('promotion asks for the piece and can be cancelled', () => {
    const { session: s } = start();
    s.begin(WHITE, '8/P6k/8/8/8/8/8/4K3 w - - 0 1');
    s.press(squareNamed('a7'));
    s.press(squareNamed('a8'));
    expect(s.phase).toBe('promote');
    expect(s.hud().question?.options[0]).toBe('Queen');
    s.choose(4);
    expect(s.game.moves).toHaveLength(0);
    expect(s.set.on(squareNamed('a7'))!.type).toBe(PAWN);
    s.press(squareNamed('a7'));
    s.press(squareNamed('a8'));
    s.choose(0);
    settle(s, 1);
    expect(s.set.on(squareNamed('a8'))!.type).toBe(QUEEN);
    s.dispose();
  });

  test('mouse: click, drag, drop on a wrong square, pieces in front of squares', () => {
    const { session: s } = start();
    for (const side of [WHITE, BLACK] as const) {
      s.begin(
        side,
        side === WHITE
          ? undefined
          : 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
      );
      s.update(0.02);
      const m = mouse(s);
      const [a, b, bad] =
        side === WHITE ? ['g1', 'f3', 'f5'] : ['g8', 'f6', 'f4'];
      // Drag to a square it cannot reach: it goes home.
      m.press(ray(s, a!, 0.03));
      m.move(ray(s, bad!));
      m.release(ray(s, bad!));
      settle(s, 0.5);
      expect(s.game.moves).toHaveLength(0);
      expect(
        s.set.on(squareNamed(a!))!.at.distanceTo(standing(squareNamed(a!))),
      ).toBeLessThan(0.003);
      // Drag to a good square.
      m.press(ray(s, a!, 0.03));
      m.move(ray(s, b!));
      m.release(ray(s, b!));
      expect(s.game.moves[0]!.san).toBe(side === WHITE ? 'Nf3' : 'Nf6');
    }
    s.dispose();
  });

  test('keyboard alone plays a move, seen from the chair of either colour', () => {
    const { session: s } = start();
    const { key } = mouse(s);
    s.choose(0);
    key('ArrowUp'); // shows the cursor on e2
    key('Enter');
    key('ArrowUp');
    key('ArrowUp');
    key('Enter');
    expect(s.game.moves[0]!.san).toBe('e4');
    s.begin(
      BLACK,
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
    );
    key('Enter'); // the cursor stays in use and starts on d7
    key('ArrowUp');
    key('ArrowUp');
    key('Enter');
    expect(s.game.moves[0]!.san).toBe('d5');
    s.dispose();
  });

  test('mate lays the king down; leaving gives the result; nothing is left behind', () => {
    const sounds: string[] = [];
    const off = onSound((id) => sounds.push(id));
    const { ctx, session: s } = start();
    s.begin(WHITE, '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1');
    s.press(squareNamed('f7'));
    s.press(squareNamed('g7'));
    settle(s, 2);
    expect(s.phase).toBe('over');
    expect(s.hud().score).toBe('Checkmate: you won');
    expect(s.set.pieces.find((p) => p.lean > 1)).toBeDefined();
    expect(sounds).toEqual(
      expect.arrayContaining([
        'piece-lift',
        'piece-place',
        'piece-topple',
        'applause',
      ]),
    );
    expect(s.result()).toBeUndefined();
    s.choose(2);
    expect(s.result()).toMatchObject({
      summary: 'Checkmate: you won',
      score: { won: 1, played: 1 },
    });
    s.dispose();
    off();
    expect(ctx.scene.children).toHaveLength(0);
    expect((ctx.camera as THREE.PerspectiveCamera).fov).toBe(75);
  });

  test('resigning needs a yes; the hint is a legal move', () => {
    const { session: s } = start();
    s.choose(0);
    s.act('resign');
    s.choose(1);
    expect(s.phase).toBe('play');
    s.act('hint');
    settle(s, 1);
    expect(s.hud().status).toMatch(/^Try [a-h][1-8] to [a-h][1-8]\.$/);
    s.act('resign');
    s.choose(0);
    expect(s.verdict).toBe('You lost by resignation');
    s.dispose();
  });
});
