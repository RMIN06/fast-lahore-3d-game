import { describe, expect, test } from 'vitest';
import {
  BLACK,
  ChessGame,
  Position,
  QUEEN,
  START,
  WHITE,
  coordinates,
  perft,
  squareNamed,
} from './rules';

// Well-known positions with published move counts (chessprogramming.org, "Perft Results").
const PERFT: [name: string, fen: string, counts: number[]][] = [
  ['start', START, [20, 400, 8902, 197281]],
  [
    'position 2 (castling, pins, en passant)',
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    [48, 2039, 97862],
  ],
  [
    'position 3 (en passant pins)',
    '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    [14, 191, 2812, 43238],
  ],
  [
    'position 4 (promotions)',
    'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    [6, 264, 9467],
  ],
  [
    'position 5',
    'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    [44, 1486, 62379],
  ],
  [
    'position 6',
    'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
    [46, 2079, 89890],
  ],
];

const playAll = (g: ChessGame, line: string) => {
  for (const m of line.split(' ')) g.playNamed(m);
  return g;
};

describe('move generation', () => {
  test.each(PERFT)('perft: %s', (_, fen, counts) => {
    const p = new Position(fen);
    const before = [p.fen(), p.key];
    counts.forEach((n, i) => expect(perft(p, i + 1), `depth ${i + 1}`).toBe(n));
    // Playing and undoing every move leaves no trace.
    expect([p.fen(), p.key]).toEqual(before);
  });
  test('hash follows the position, however it was reached', () => {
    const a = playAll(new ChessGame(), 'Nf3 Nf6 d4 d5');
    const b = playAll(new ChessGame(), 'd4 d5 Nf3 Nf6');
    expect(a.position.key).toBe(b.position.key);
    expect(a.position.key).toBe(new Position(a.position.fen()).key);
  });
  test('FEN round trip', () => {
    for (const [, fen] of PERFT) expect(new Position(fen).fen()).toBe(fen);
  });
});

describe('special moves', () => {
  test('castling: both sides, not through or out of check, rights are lost', () => {
    const open = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const g = playAll(new ChessGame(open), 'O-O O-O-O');
    expect(g.position.fen()).toBe('2kr3r/8/8/8/8/8/8/R4RK1 w - - 2 2');
    const names = (fen: string) => new ChessGame(fen).legal.map(coordinates);
    expect(names('r3kr2/8/8/8/8/8/8/R3K2R w KQq - 0 1')).not.toContain('e1g1'); // f1 attacked
    expect(names('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1')).not.toContain('e1c1'); // in check
    expect(names('1r2k3/8/8/8/8/8/8/R3K3 w Q - 0 1')).toContain('e1c1'); // only b1 attacked: fine
    const moved = playAll(new ChessGame(open), 'Rh2 Ra7 Rh1 Ra8');
    expect(moved.position.fen().split(' ')[2]).toBe('Qk');
  });
  test('en passant only right after the double step', () => {
    const g = playAll(new ChessGame(), 'e4 a6 e5 d5');
    expect(g.legal.map(coordinates)).toContain('e5d6');
    playAll(g, 'exd6');
    expect(g.position.board[squareNamed('d5')]).toBe(0);
    expect(g.moves.at(-1)).toMatchObject({ san: 'exd6', captured: 1 + BLACK });
    const late = playAll(new ChessGame(), 'e4 a6 e5 d5 h3 h6');
    expect(late.legal.map(coordinates)).not.toContain('e5d6');
  });
  test('promotion to every piece, also with a capture', () => {
    const g = new ChessGame('1n5k/P7/8/8/8/8/8/K7 w - - 0 1');
    expect(
      g.legal
        .map(coordinates)
        .filter((m) => m.startsWith('a7'))
        .sort(),
    ).toEqual([
      'a7a8b',
      'a7a8n',
      'a7a8q',
      'a7a8r',
      'a7b8b',
      'a7b8n',
      'a7b8q',
      'a7b8r',
    ]);
    g.play(g.find(squareNamed('a7'), squareNamed('b8'), QUEEN)!);
    expect(g.moves[0]!.san).toBe('axb8=Q+');
    g.takeBack();
    expect(g.position.fen()).toBe('1n5k/P7/8/8/8/8/8/K7 w - - 0 1');
  });
  test('move names tell twins apart', () => {
    const g = new ChessGame('4k3/8/8/R6R/8/8/8/R3K3 w - - 0 1');
    const name = (m: string) => {
      g.playNamed(m);
      const { san } = g.moves.at(-1)!;
      g.takeBack();
      return san;
    };
    expect(name('h5d5')).toBe('Rhd5');
    expect(name('a1a3')).toBe('R1a3');
  });
});

describe('how games end', () => {
  test('checkmate', () => {
    expect(playAll(new ChessGame(), 'f3 e5 g4 Qh4').end).toEqual({
      winner: BLACK,
      reason: 'checkmate',
    });
    const g = playAll(new ChessGame(), 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7');
    expect(g.end).toEqual({ winner: WHITE, reason: 'checkmate' });
    expect(g.moves.at(-1)!.san).toBe('Qxf7#');
  });
  test('stalemate', () => {
    expect(
      playAll(new ChessGame('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'), 'Qf7').end,
    ).toEqual({ reason: 'stalemate' });
  });
  test('threefold repetition, counting the starting position', () => {
    const g = playAll(new ChessGame(), 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1');
    expect(g.end).toBeUndefined();
    expect(playAll(g, 'Ng8').end).toEqual({ reason: 'threefold repetition' });
  });
  test('a lost castling right makes a different position', () => {
    const g = playAll(
      new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'),
      'Ke2 Ke7 Ke1 Ke8 Ke2 Ke7 Ke1 Ke8',
    );
    expect(g.end).toBeUndefined();
  });
  test('fifty-move rule, but mate comes first', () => {
    expect(
      playAll(new ChessGame('7k/8/8/8/8/8/R7/K7 w - - 99 80'), 'Ra3').end,
    ).toEqual({ reason: 'fifty-move rule' });
    expect(
      playAll(new ChessGame('7k/8/6K1/8/8/8/R7/8 w - - 99 80'), 'Ra8').end
        ?.reason,
    ).toBe('checkmate');
    expect(
      playAll(new ChessGame('7k/8/8/8/8/P7/R7/K7 w - - 99 80'), 'a4').end,
    ).toBeUndefined();
  });
  test('insufficient material', () => {
    const end = (fen: string) => new ChessGame(fen).end?.reason;
    const none = 'insufficient material';
    expect(end('7k/8/8/8/8/8/8/K7 w - - 0 1')).toBe(none);
    expect(end('7k/8/8/8/8/8/8/KN6 w - - 0 1')).toBe(none);
    expect(end('7k/8/8/8/8/8/8/KB6 w - - 0 1')).toBe(none);
    expect(end('5b1k/8/8/8/8/8/8/K1B5 w - - 0 1')).toBe(none); // both on dark squares
    expect(end('4b2k/8/8/8/8/8/8/K1B5 w - - 0 1')).toBeUndefined();
    expect(end('6nk/8/8/8/8/8/8/KN6 w - - 0 1')).toBeUndefined();
    expect(end('7k/8/8/8/8/8/P7/K7 w - - 0 1')).toBeUndefined();
  });
  test('resignation, agreed draw, and take-back after the end', () => {
    const g = new ChessGame();
    g.resign(WHITE);
    expect(g.end).toEqual({ winner: BLACK, reason: 'resignation' });
    const d = playAll(new ChessGame(), 'f3 e5 g4 Qh4');
    d.takeBack();
    expect(d.end).toBeUndefined();
    d.agreeDraw();
    expect(d.end).toEqual({ reason: 'agreement' });
  });
});
