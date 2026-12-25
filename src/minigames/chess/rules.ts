// Chess rules (FIDE Laws), pure and headless: positions, legal moves, FEN,
// move names (SAN) and every way a game can end. Move generation is checked
// with perft counts in chess.test.ts.
//
// Board: 0x88 mailbox. Square = rank * 16 + file, a1 = 0, h8 = 0x77.
// Pieces: 1..6 = white pawn, knight, bishop, rook, queen, king; +8 = black.

export const PAWN = 1,
  KNIGHT = 2,
  BISHOP = 3,
  ROOK = 4,
  QUEEN = 5,
  KING = 6;
export const WHITE = 0,
  BLACK = 8;
export type Color = 0 | 8;

/** Move packed in one integer: from (7 bits), to (7), promotion (3), flags (3). */
export type Move = number;
const DOUBLE = 1 << 17,
  EN_PASSANT = 1 << 18,
  CASTLE = 1 << 19;

export const from = (m: Move) => m & 0x7f;
export const to = (m: Move) => (m >> 7) & 0x7f;
/** Piece type a pawn turns into, or 0. */
export const promotion = (m: Move) => (m >> 14) & 7;
export const isCastle = (m: Move) => (m & CASTLE) !== 0;
export const isEnPassant = (m: Move) => (m & EN_PASSANT) !== 0;
const move = (a: number, b: number, promo = 0, flags = 0): Move =>
  a | (b << 7) | (promo << 14) | flags;

export const fileOf = (s: number) => s & 7;
export const rankOf = (s: number) => s >> 4;
export const squareAt = (file: number, rank: number) => rank * 16 + file;
export const typeOf = (piece: number) => piece & 7;
export const colorOf = (piece: number) => (piece & 8) as Color;
export const nameOf = (s: number) => 'abcdefgh'[fileOf(s)]! + (rankOf(s) + 1);
export const squareNamed = (name: string) =>
  squareAt(name.charCodeAt(0) - 97, Number(name[1]) - 1);

const KNIGHT_STEPS = [-33, -31, -18, -14, 14, 18, 31, 33];
const DIAGONALS = [-17, -15, 15, 17];
const STRAIGHTS = [-16, -1, 1, 16];
const ALL = [...DIAGONALS, ...STRAIGHTS];

/** Castling rights bits. */
const WK = 1,
  WQ = 2,
  BK = 4,
  BQ = 8;
/** Rights kept after something moves from or to a square. */
const RIGHTS = new Uint8Array(128).fill(15);
RIGHTS[0x00] = 15 - WQ;
RIGHTS[0x07] = 15 - WK;
RIGHTS[0x04] = 15 - WK - WQ;
RIGHTS[0x70] = 15 - BQ;
RIGHTS[0x77] = 15 - BK;
RIGHTS[0x74] = 15 - BK - BQ;

// Zobrist keys: two 32-bit halves from a fixed generator.
let seed = 0x2f6e2b1;
const random32 = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed | 0;
};
const keys = (n: number) => Int32Array.from({ length: n }, random32);
const PIECE_LO = keys(16 * 128),
  PIECE_HI = keys(16 * 128),
  CASTLE_LO = keys(16),
  CASTLE_HI = keys(16),
  EP_LO = keys(8),
  EP_HI = keys(8);
const [TURN_LO, TURN_HI] = [random32(), random32()];

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LETTERS = '.PNBRQK..pnbrqk';

interface Undo {
  move: Move;
  captured: number;
  castling: number;
  ep: number;
  half: number;
  lo: number;
  hi: number;
}

export class Position {
  readonly board = new Uint8Array(128);
  turn: Color = WHITE;
  castling = 0;
  /** Square a pawn just jumped over, or -1. */
  ep = -1;
  /** Half moves since the last capture or pawn move. */
  half = 0;
  full = 1;
  king: [number, number] = [0, 0];
  /** Hash halves (piece placement, side, castling, usable en passant file). */
  lo = 0;
  hi = 0;
  private readonly undos: Undo[] = [];

  constructor(fen = START) {
    const [placement, turn, castling, ep, half, full] = fen.trim().split(/\s+/);
    placement!.split('/').forEach((row, i) => {
      let file = 0;
      for (const ch of row) {
        const gap = Number(ch);
        if (gap) file += gap;
        else {
          const piece = LETTERS.indexOf(ch);
          if (piece < 1 || file > 7) throw new Error(`Bad FEN: ${fen}`);
          const s = squareAt(file++, 7 - i);
          this.board[s] = piece;
          if (typeOf(piece) === KING) this.king[piece >> 3] = s;
        }
      }
    });
    this.turn = turn === 'b' ? BLACK : WHITE;
    for (const [i, ch] of ['K', 'Q', 'k', 'q'].entries())
      if (castling?.includes(ch)) this.castling |= 1 << i;
    this.ep = ep && ep !== '-' ? squareNamed(ep) : -1;
    this.half = Number(half ?? 0);
    this.full = Number(full ?? 1);
    this.rehash();
  }

  private rehash() {
    this.lo = this.hi = 0;
    for (let s = 0; s < 128; s += 1)
      if (!(s & 0x88) && this.board[s]) this.toggle(this.board[s]!, s);
    this.toggleState();
  }
  private toggle(piece: number, s: number) {
    this.lo ^= PIECE_LO[piece * 128 + s]!;
    this.hi ^= PIECE_HI[piece * 128 + s]!;
  }
  /**
   * Side, castling and en passant. The en passant file only counts when a
   * pawn stands ready to take, so that repetitions compare as the Laws ask.
   */
  private toggleState() {
    this.lo ^= CASTLE_LO[this.castling]!;
    this.hi ^= CASTLE_HI[this.castling]!;
    if (this.turn === BLACK) {
      this.lo ^= TURN_LO;
      this.hi ^= TURN_HI;
    }
    if (this.ep >= 0) {
      const back = this.turn === WHITE ? -16 : 16,
        pawn = PAWN | this.turn;
      for (const side of [-1, 1]) {
        const s = this.ep + back + side;
        if (s & 0x88 || this.board[s] !== pawn) continue;
        this.lo ^= EP_LO[fileOf(this.ep)]!;
        this.hi ^= EP_HI[fileOf(this.ep)]!;
        break;
      }
    }
  }
  get key() {
    return `${this.lo}:${this.hi}`;
  }

  fen(): string {
    const rows: string[] = [];
    for (let r = 7; r >= 0; r -= 1) {
      let row = '',
        gap = 0;
      for (let f = 0; f < 8; f += 1) {
        const piece = this.board[squareAt(f, r)]!;
        if (!piece) gap += 1;
        else {
          row += (gap || '') + LETTERS[piece]!;
          gap = 0;
        }
      }
      rows.push(row + (gap || ''));
    }
    const rights = ['K', 'Q', 'k', 'q']
      .filter((_, i) => this.castling & (1 << i))
      .join('');
    return `${rows.join('/')} ${this.turn ? 'b' : 'w'} ${rights || '-'} ${this.ep < 0 ? '-' : nameOf(this.ep)} ${this.half} ${this.full}`;
  }

  attacked(s: number, by: Color): boolean {
    const b = this.board;
    // Pawns: look back along the way they capture.
    const back = by === WHITE ? -16 : 16;
    for (const side of [-1, 1]) {
      const a = s + back + side;
      if (!(a & 0x88) && b[a] === (PAWN | by)) return true;
    }
    for (const d of KNIGHT_STEPS) {
      const a = s + d;
      if (!(a & 0x88) && b[a] === (KNIGHT | by)) return true;
    }
    for (let i = 0; i < 8; i += 1) {
      const d = ALL[i]!;
      const slider = i < 4 ? BISHOP | by : ROOK | by;
      for (let a = s + d, near = true; !(a & 0x88); a += d, near = false) {
        const p = b[a]!;
        if (!p) continue;
        if (p === slider || p === (QUEEN | by) || (near && p === (KING | by)))
          return true;
        break;
      }
    }
    return false;
  }
  inCheck(side: Color = this.turn): boolean {
    return this.attacked(this.king[side >> 3]!, (side ^ 8) as Color);
  }

  /** Moves that follow how pieces move; the king may still be left in check. */
  pseudo(out: Move[] = [], capturesOnly = false): Move[] {
    const b = this.board,
      us = this.turn;
    for (let s = 0; s < 120; s += 1) {
      if (s & 0x88) {
        s += 7;
        continue;
      }
      const piece = b[s]!;
      if (!piece || (piece & 8) !== us) continue;
      const type = piece & 7;
      if (type === PAWN) this.pawnMoves(s, out, capturesOnly);
      else if (type === KNIGHT || type === KING) {
        for (const d of type === KNIGHT ? KNIGHT_STEPS : ALL) {
          const a = s + d;
          if (a & 0x88) continue;
          const p = b[a]!;
          if (p ? (p & 8) !== us : !capturesOnly) out.push(move(s, a));
        }
        if (type === KING && !capturesOnly) this.castles(s, out);
      } else
        for (const d of type === BISHOP
          ? DIAGONALS
          : type === ROOK
            ? STRAIGHTS
            : ALL)
          for (let a = s + d; !(a & 0x88); a += d) {
            const p = b[a]!;
            if (p) {
              if ((p & 8) !== us) out.push(move(s, a));
              break;
            }
            if (!capturesOnly) out.push(move(s, a));
          }
    }
    return out;
  }

  private pawnMoves(s: number, out: Move[], capturesOnly: boolean) {
    const b = this.board,
      us = this.turn;
    const step = us === WHITE ? 16 : -16;
    const last = us === WHITE ? 7 : 0,
      home = us === WHITE ? 1 : 6;
    const push = (a: number, flags = 0) => {
      if (rankOf(a) === last)
        for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT])
          out.push(move(s, a, promo));
      else out.push(move(s, a, 0, flags));
    };
    const one = s + step;
    // A push to the last rank wins material, so it counts as a "capture".
    if (!b[one] && (!capturesOnly || rankOf(one) === last)) {
      push(one);
      if (!capturesOnly && rankOf(s) === home && !b[one + step])
        push(one + step, DOUBLE);
    }
    for (const side of [-1, 1]) {
      const a = one + side;
      if (a & 0x88) continue;
      if (b[a] ? (b[a]! & 8) !== us : false) push(a);
      else if (a === this.ep) push(a, EN_PASSANT);
    }
  }

  private castles(s: number, out: Move[]) {
    const b = this.board,
      us = this.turn,
      them = (us ^ 8) as Color;
    const short = us === WHITE ? WK : BK,
      long = us === WHITE ? WQ : BQ;
    if (!(this.castling & (short | long)) || this.attacked(s, them)) return;
    // The king's landing square is checked with every other move.
    if (
      this.castling & short &&
      !b[s + 1] &&
      !b[s + 2] &&
      !this.attacked(s + 1, them)
    )
      out.push(move(s, s + 2, 0, CASTLE));
    if (
      this.castling & long &&
      !b[s - 1] &&
      !b[s - 2] &&
      !b[s - 3] &&
      !this.attacked(s - 1, them)
    )
      out.push(move(s, s - 2, 0, CASTLE));
  }

  /** Plays a pseudo-legal move. False (and nothing changed) if it leaves the king in check. */
  play(m: Move): boolean {
    const b = this.board,
      us = this.turn;
    const a = from(m),
      z = to(m),
      piece = b[a]!;
    const taken = isEnPassant(m) ? z + (us === WHITE ? -16 : 16) : z;
    const captured = b[taken]!;
    this.undos.push({
      move: m,
      captured,
      castling: this.castling,
      ep: this.ep,
      half: this.half,
      lo: this.lo,
      hi: this.hi,
    });
    this.toggleState();
    if (captured) {
      this.toggle(captured, taken);
      b[taken] = 0;
    }
    this.toggle(piece, a);
    b[a] = 0;
    const placed = promotion(m) ? promotion(m) | us : piece;
    b[z] = placed;
    this.toggle(placed, z);
    if (typeOf(piece) === KING) {
      this.king[us >> 3] = z;
      if (isCastle(m)) {
        const [r0, r1] = z > a ? [z + 1, z - 1] : [z - 2, z + 1];
        this.toggle(b[r0]!, r0);
        b[r1] = b[r0]!;
        b[r0] = 0;
        this.toggle(b[r1]!, r1);
      }
    }
    this.castling &= RIGHTS[a]! & RIGHTS[z]!;
    this.ep = m & DOUBLE ? (a + z) >> 1 : -1;
    this.half = captured || typeOf(piece) === PAWN ? 0 : this.half + 1;
    if (us === BLACK) this.full += 1;
    this.turn = (us ^ 8) as Color;
    this.toggleState();
    if (this.attacked(this.king[us >> 3]!, this.turn)) {
      this.undo();
      return false;
    }
    return true;
  }

  undo(): Move | undefined {
    const u = this.undos.pop();
    if (!u) return undefined;
    const b = this.board;
    const us = (this.turn ^ 8) as Color;
    const a = from(u.move),
      z = to(u.move);
    b[a] = promotion(u.move) ? PAWN | us : b[z]!;
    b[z] = 0;
    if (u.captured)
      b[isEnPassant(u.move) ? z + (us === WHITE ? -16 : 16) : z] = u.captured;
    if (typeOf(b[a]!) === KING) {
      this.king[us >> 3] = a;
      if (isCastle(u.move)) {
        const [r0, r1] = z > a ? [z + 1, z - 1] : [z - 2, z + 1];
        b[r0] = b[r1]!;
        b[r1] = 0;
      }
    }
    this.turn = us;
    if (us === BLACK) this.full -= 1;
    this.castling = u.castling;
    this.ep = u.ep;
    this.half = u.half;
    this.lo = u.lo;
    this.hi = u.hi;
    return u.move;
  }

  /** Passes the turn (search only): undo with `unpass`. */
  pass() {
    this.undos.push({
      move: 0,
      captured: 0,
      castling: this.castling,
      ep: this.ep,
      half: this.half,
      lo: this.lo,
      hi: this.hi,
    });
    this.toggleState();
    this.ep = -1;
    this.half += 1;
    this.turn = (this.turn ^ 8) as Color;
    this.toggleState();
  }
  unpass() {
    const u = this.undos.pop()!;
    this.turn = (this.turn ^ 8) as Color;
    this.ep = u.ep;
    this.half = u.half;
    this.lo = u.lo;
    this.hi = u.hi;
  }

  legal(): Move[] {
    return this.pseudo().filter((m) => {
      if (!this.play(m)) return false;
      this.undo();
      return true;
    });
  }

  /** Has the current position occurred before in the moves played on this object? */
  occurrences(): number {
    let n = 1;
    const list = this.undos;
    for (let i = list.length - 2, back = 2; i >= 0; i -= 2, back += 2) {
      if (back > this.half) break;
      if (list[i]!.lo === this.lo && list[i]!.hi === this.hi) n += 1;
    }
    return n;
  }

  /**
   * No sequence of legal moves can mate: bare kings, one minor piece, or only
   * bishops that all stand on squares of one colour.
   */
  insufficient(): boolean {
    let minors = 0,
      knights = 0,
      shades = 0;
    for (let s = 0; s < 120; s += 1) {
      if (s & 0x88) continue;
      const type = typeOf(this.board[s]!);
      if (!type || type === KING) continue;
      if (type !== KNIGHT && type !== BISHOP) return false;
      minors += 1;
      if (type === KNIGHT) knights += 1;
      else shades |= (fileOf(s) + rankOf(s)) & 1 ? 1 : 2;
    }
    return minors < 2 || (!knights && shades !== 3);
  }
}

/** Number of move sequences of a given length: the standard check of move generators. */
export function perft(p: Position, depth: number): number {
  if (!depth) return 1;
  let n = 0;
  for (const m of p.pseudo()) {
    if (!p.play(m)) continue;
    n += depth === 1 ? 1 : perft(p, depth - 1);
    p.undo();
  }
  return n;
}

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold repetition'
  | 'fifty-move rule'
  | 'insufficient material'
  | 'resignation'
  | 'agreement'
  // Friends play a limited number of moves.
  | 'more pieces'
  | 'equal pieces';

export interface GameEnd {
  /** Undefined for a draw. */
  winner?: Color;
  reason: EndReason;
}

/** One game: the position, what was played, and how it ended. */
export class ChessGame {
  readonly position: Position;
  readonly moves: { move: Move; san: string; captured: number }[] = [];
  legal: Move[];
  end?: GameEnd;

  constructor(readonly fen = START) {
    this.position = new Position(fen);
    this.legal = this.position.legal();
    this.end = this.judge();
  }

  get turn() {
    return this.position.turn;
  }

  play(m: Move): void {
    if (this.end) throw new Error('The game is over');
    if (!this.legal.includes(m)) throw new Error('Not a legal move');
    const p = this.position;
    const captured = isEnPassant(m) ? PAWN | (p.turn ^ 8) : p.board[to(m)]!;
    const name = sanBody(p, m, this.legal);
    p.play(m);
    this.legal = p.legal();
    const check = p.inCheck();
    this.moves.push({
      move: m,
      san: name + (check ? (this.legal.length ? '+' : '#') : ''),
      captured,
    });
    this.end = this.judge();
  }

  /** Takes back the last move (also after the game has ended). */
  takeBack(): Move | undefined {
    if (!this.moves.pop()) return undefined;
    const m = this.position.undo();
    this.legal = this.position.legal();
    this.end = undefined;
    return m;
  }

  resign(side: Color) {
    this.end ??= { winner: (side ^ 8) as Color, reason: 'resignation' };
  }
  agreeDraw() {
    this.end ??= { reason: 'agreement' };
  }

  /** Find a legal move by squares ("e2", "e4") and optional promotion. */
  find(a: number, z: number, promo = 0): Move | undefined {
    return this.legal.find(
      (m) => from(m) === a && to(m) === z && promotion(m) === promo,
    );
  }
  /** Plays a move by its SAN name or coordinates; for tests and scripts. */
  playNamed(name: string): void {
    const bare = name.replace(/[+#!?]/g, '');
    const m = this.legal.find(
      (x) =>
        sanBody(this.position, x, this.legal) === bare ||
        coordinates(x) === bare,
    );
    if (m === undefined) throw new Error(`No legal move "${name}"`);
    this.play(m);
  }

  private judge(): GameEnd | undefined {
    const p = this.position;
    if (!this.legal.length)
      return p.inCheck()
        ? { winner: (p.turn ^ 8) as Color, reason: 'checkmate' }
        : { reason: 'stalemate' };
    if (p.insufficient()) return { reason: 'insufficient material' };
    if (p.occurrences() >= 3) return { reason: 'threefold repetition' };
    if (p.half >= 100) return { reason: 'fifty-move rule' };
    return undefined;
  }
}

/** "e2e4", "a7a8q". */
export const coordinates = (m: Move) =>
  nameOf(from(m)) +
  nameOf(to(m)) +
  (promotion(m) ? '..nbrq'[promotion(m)]! : '');

/** Standard algebraic name without the check or mate sign. */
export function sanBody(p: Position, m: Move, legal: readonly Move[]): string {
  if (isCastle(m)) return to(m) > from(m) ? 'O-O' : 'O-O-O';
  const a = from(m),
    z = to(m),
    type = typeOf(p.board[a]!);
  const takes = p.board[z] || isEnPassant(m) ? 'x' : '';
  if (type === PAWN)
    return `${takes ? `${nameOf(a)[0]}x` : ''}${nameOf(z)}${promotion(m) ? `=${LETTERS[promotion(m)]}` : ''}`;
  const rivals = legal.filter(
    (o) => to(o) === z && from(o) !== a && typeOf(p.board[from(o)]!) === type,
  );
  let which = '';
  if (rivals.length) {
    if (!rivals.some((o) => fileOf(from(o)) === fileOf(a)))
      which = nameOf(a)[0]!;
    else if (!rivals.some((o) => rankOf(from(o)) === rankOf(a)))
      which = nameOf(a)[1]!;
    else which = nameOf(a);
  }
  return LETTERS[type]! + which + takes + nameOf(z);
}
