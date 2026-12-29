import {
  BISHOP,
  ChessGame,
  KING,
  KNIGHT,
  PAWN,
  Position,
  QUEEN,
  ROOK,
  coordinates,
  fileOf,
  from,
  promotion,
  rankOf,
  sanBody,
  to,
  typeOf,
} from './rules';
import type { Move } from './rules';

// The computer chess player (own work): alpha-beta search with iterative
// deepening, a transposition table and a quiet-position search, on top of a
// hand-written evaluation. It runs in a web worker (engine.worker.ts), so the
// picture never waits for it; where workers are missing, a small node limit
// keeps one call under a frame.

export type Level = 'easy' | 'medium' | 'hard';

export interface Strength {
  /** Search limits: plies, positions, milliseconds. */
  depth: number;
  nodes: number;
  ms: number;
  /** Centipawns of "human" uncertainty when choosing between moves. */
  slack: number;
  /** Chance of not seeing the answer to a move at all: a piece is left hanging. */
  careless: number;
  /** Half moves that may come from the opening book. */
  book: number;
}

// Three honest strengths: the easy one is a beginner who takes what is offered
// and often does not see what can be taken back, the medium one sees exchanges
// but not far, the hard one gives all it has in a second and a half.
export const LEVELS: Record<Level, Strength> = {
  easy: { depth: 2, nodes: 30_000, ms: 400, slack: 80, careless: 0.3, book: 2 },
  medium: {
    depth: 3,
    nodes: 120_000,
    ms: 800,
    slack: 22,
    careless: 0,
    book: 6,
  },
  hard: {
    depth: 30,
    nodes: 4_000_000,
    ms: 1500,
    slack: 0,
    careless: 0,
    book: 10,
  },
};
/** Longest search (ms) on the main thread, used only where workers are missing. */
export const INLINE_MS = 8;

export const MATE = 30_000;
const MATE_ZONE = MATE - 200;

// ------------------------------------------------------------- evaluation

const VALUE = [0, 100, 325, 335, 500, 960, 0];
/** How much each piece counts towards "middlegame" (24 = all on the board). */
const PHASE = [0, 0, 1, 1, 2, 4, 0];

/** Piece-square values for White, written as rules instead of tables. */
function squareValue(type: number, file: number, rank: number, end: boolean) {
  const cf = 3.5 - Math.abs(file - 3.5), // 0 on the edge, 3 in the middle
    cr = 3.5 - Math.abs(rank - 3.5);
  switch (type) {
    case PAWN: {
      if (end) return [0, 0, 6, 16, 34, 62, 105, 0][rank]!;
      const middle = file === 3 || file === 4;
      const step = [0, 0, 2, 8, 14, 26, 48, 0][rank]!;
      if (rank === 1) return middle ? -14 : 0;
      return step + (middle ? 16 : file === 2 || file === 5 ? 6 : -4);
    }
    case KNIGHT:
      return (
        (cf + cr) * 9 -
        32 -
        (rank === 0 ? 8 : 0) +
        (rank === 4 || rank === 5 ? 8 : 0)
      );
    case BISHOP:
      return (
        (cf + cr) * 4 -
        10 -
        (rank === 0 ? 10 : 0) +
        (rank === 1 && (file === 1 || file === 6) ? 12 : 0)
      );
    case ROOK:
      return (end ? 0 : cf * 3) + (rank === 6 ? 22 : 0) - 5;
    case QUEEN:
      return end
        ? (cf + cr) * 5 - 12
        : (cf + cr) * 1.5 - (rank > 1 && rank < 5 ? 4 : 0);
    default: // king
      if (end) return (cf + cr) * 12 - 36;
      return (
        (rank === 0 ? 0 : -22 - rank * 14) +
        (file === 6 || file === 2 || file === 1
          ? 26
          : file === 7 || file === 0
            ? 16
            : file === 5
              ? -4
              : -10)
      );
  }
}
const table = (end: boolean) => {
  const t = new Int16Array(16 * 128);
  for (let type = PAWN; type <= KING; type += 1)
    for (let s = 0; s < 120; s += 1) {
      if (s & 0x88) continue;
      const v = Math.round(
        VALUE[type]! + squareValue(type, fileOf(s), rankOf(s), end),
      );
      t[type * 128 + s] = v;
      t[(type | 8) * 128 + (s ^ 0x70)] = -v;
    }
  return t;
};
const MIDDLE = table(false),
  END = table(true);

const pawns = [new Int8Array(10), new Int8Array(10)];
/** Most and least advanced pawn per file, for passed-pawn checks. */
const rear = [new Int8Array(10), new Int8Array(10)];
const passedBonus = [0, 6, 10, 20, 38, 68, 110, 0];

/** Score in centipawns for the side to move. */
export function evaluate(p: Position): number {
  const b = p.board;
  let mid = 0,
    end = 0,
    phase = 0,
    bishops = 0;
  pawns[0]!.fill(0);
  pawns[1]!.fill(0);
  rear[0]!.fill(8);
  rear[1]!.fill(-1);
  for (let s = 0; s < 120; s += 1) {
    if (s & 0x88) {
      s += 7;
      continue;
    }
    const piece = b[s]!;
    if (!piece) continue;
    mid += MIDDLE[piece * 128 + s]!;
    end += END[piece * 128 + s]!;
    const type = piece & 7;
    phase += PHASE[type]!;
    if (type === PAWN) {
      const side = piece >> 3,
        f = (s & 7) + 1,
        r = s >> 4;
      pawns[side]![f]! += 1;
      // The least advanced pawn stops an enemy pawn from passing.
      if (side === 0) rear[0]![f] = Math.min(rear[0]![f]!, r);
      else rear[1]![f] = Math.max(rear[1]![f]!, r);
    } else if (type === BISHOP) bishops += piece & 8 ? 16 : 1;
  }
  for (let s = 0; s < 120; s += 1) {
    if (s & 0x88) {
      s += 7;
      continue;
    }
    const piece = b[s]!;
    if (!piece) continue;
    const side = piece >> 3,
      sign = side ? -1 : 1,
      f = (s & 7) + 1,
      r = s >> 4;
    const own = pawns[side]!,
      other = pawns[1 - side]!;
    switch (piece & 7) {
      case PAWN: {
        if (own[f]! > 1) {
          mid -= sign * 7;
          end -= sign * 12;
        }
        if (!own[f - 1] && !own[f + 1]) {
          mid -= sign * 11;
          end -= sign * 12;
        }
        const enemy = rear[1 - side]!;
        const passed = side
          ? enemy[f - 1]! >= r && enemy[f]! >= r && enemy[f + 1]! >= r
          : enemy[f - 1]! <= r && enemy[f]! <= r && enemy[f + 1]! <= r;
        if (passed) {
          const bonus = passedBonus[side ? 7 - r : r]!;
          mid += sign * bonus * 0.5;
          end += sign * bonus * 1.4;
        }
        break;
      }
      case ROOK:
        if (!own[f]) mid += sign * (other[f] ? 12 : 24);
        break;
      case KNIGHT:
      case BISHOP: {
        // Free squares around a bishop: a cheap stand-in for mobility.
        if ((piece & 7) === BISHOP) {
          let free = 0;
          for (const d of DIAGONAL)
            for (let a = s + d; !(a & 0x88); a += d) {
              if (b[a]) break;
              free += 1;
            }
          mid += sign * (free - 5) * 3;
          end += sign * (free - 5) * 4;
        }
        break;
      }
      case KING: {
        // Pawns in front of a castled king.
        const home = side ? 7 : 0;
        if (Math.abs(r - home) > 1) break;
        let shield = 0;
        for (let k = f - 1; k <= f + 1; k += 1) {
          if (k < 1 || k > 8) continue;
          const near =
            b[(home + sign) * 16 + k - 1] === (PAWN | (side << 3))
              ? 2
              : b[(home + 2 * sign) * 16 + k - 1] === (PAWN | (side << 3))
                ? 1
                : 0;
          shield += near ? near * 9 : own[k] ? -6 : -16;
        }
        mid += sign * shield;
        break;
      }
    }
  }
  if ((bishops & 15) > 1) {
    mid += 25;
    end += 40;
  }
  if (bishops >> 4 > 1) {
    mid -= 25;
    end -= 40;
  }
  // Winning without pawns: push the bare king to the edge, bring ours closer.
  if (phase <= 6 && Math.abs(end) > 250) {
    const win = end > 0 ? 0 : 1;
    const weak = p.king[1 - win]!,
      strong = p.king[win]!;
    const edge =
      Math.max(Math.abs(fileOf(weak) - 3.5), Math.abs(rankOf(weak) - 3.5)) +
      Math.abs(fileOf(weak) - 3.5) * 0.4 +
      Math.abs(rankOf(weak) - 3.5) * 0.4;
    const gap =
      Math.abs(fileOf(weak) - fileOf(strong)) +
      Math.abs(rankOf(weak) - rankOf(strong));
    end += (win ? -1 : 1) * (edge * 14 + (14 - gap) * 5);
  }
  const k = Math.min(24, phase) / 24;
  const score = Math.trunc(mid * k + end * (1 - k)) + (p.turn ? -8 : 8);
  return p.turn ? -score : score;
}
const DIAGONAL = [-17, -15, 15, 17];

// ----------------------------------------------------------------- search

const BITS = 17;
const SIZE = 1 << BITS;
const EXACT = 1,
  LOWER = 2,
  UPPER = 3;

class OutOfTime extends Error {}

export interface Limits {
  depth: number;
  nodes: number;
  ms: number;
}
export interface Found {
  move: Move;
  /** Centipawns for the side to move; ±(MATE − plies) when mate is seen. */
  score: number;
  depth: number;
  nodes: number;
}

export class Searcher {
  private readonly lo = new Int32Array(SIZE);
  private readonly hi = new Int32Array(SIZE);
  private readonly best = new Int32Array(SIZE);
  /** score << 16 | depth << 2 | bound */
  private readonly info = new Int32Array(SIZE);
  private readonly history = new Int32Array(16 * 128);
  private readonly killers = new Int32Array(256);
  private nodes = 0;
  private limit = 0;
  private deadline = 0;
  /** The clock is read every pace + 1 positions. */
  private pace = 1023;
  private position!: Position;

  /** Best move, searching deeper until a limit is reached. */
  think(p: Position, limits: Limits): Found | undefined {
    const moves = p.legal();
    if (!moves.length) return undefined;
    this.begin(p, limits);
    let found: Found = {
      move: moves[0]!,
      score: evaluate(p),
      depth: 0,
      nodes: 0,
    };
    const mark = p.fen();
    for (let depth = 1; depth <= limits.depth; depth += 1) {
      try {
        const score = this.search(depth, -MATE, MATE, 0, true);
        const slot = p.lo & (SIZE - 1);
        const move =
          this.lo[slot] === p.lo && this.hi[slot] === p.hi
            ? this.best[slot]!
            : 0;
        if (moves.includes(move))
          found = { move, score, depth, nodes: this.nodes };
        if (Math.abs(score) > MATE_ZONE || moves.length === 1) break;
      } catch (e) {
        if (!(e instanceof OutOfTime)) throw e;
        this.unwind(mark);
        break;
      }
    }
    return { ...found, nodes: this.nodes };
  }

  /** Every legal move with its score, best first (used by the weaker levels). */
  rank(p: Position, limits: Limits): { move: Move; score: number }[] {
    this.begin(p, limits);
    const mark = p.fen();
    let list = p.legal().map((move) => ({ move, score: 0 }));
    for (let depth = 1; depth <= limits.depth; depth += 1) {
      try {
        const next = list.map(({ move }) => {
          p.play(move);
          const score = -this.search(depth - 1, -MATE, MATE, 1, true);
          p.undo();
          return { move, score };
        });
        list = next.sort((x, y) => y.score - x.score);
      } catch (e) {
        if (!(e instanceof OutOfTime)) throw e;
        this.unwind(mark);
        break;
      }
    }
    return list;
  }

  private begin(p: Position, { nodes, ms }: Limits) {
    this.position = p;
    this.nodes = 0;
    this.limit = nodes;
    this.pace = ms < 50 ? 31 : 1023;
    this.deadline = performance.now() + ms;
    this.history.fill(0);
    this.killers.fill(0);
    this.depthNow = 0;
  }
  private depthNow = 0;
  /** After running out of time deep in the tree: take every tried move back. */
  private unwind(mark: string) {
    while (this.depthNow > 0) {
      this.depthNow -= 1;
      const passed = this.trail[this.depthNow];
      if (passed) this.position.unpass();
      else this.position.undo();
    }
    // `rank` plays its root move outside the search.
    if (this.position.fen() !== mark) this.position.undo();
  }
  private readonly trail: boolean[] = [];
  private play(m: Move) {
    if (!this.position.play(m)) return false;
    this.trail[this.depthNow++] = false;
    return true;
  }
  private back() {
    this.depthNow -= 1;
    this.position.undo();
  }

  private tick() {
    this.nodes += 1;
    if (this.nodes > this.limit) throw new OutOfTime();
    if (!(this.nodes & this.pace) && performance.now() > this.deadline)
      throw new OutOfTime();
  }

  private search(
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
    main: boolean,
  ): number {
    const p = this.position;
    if (
      ply &&
      (p.half >= 100 || p.occurrences() > 1 || (!p.half && p.insufficient()))
    )
      return 0;
    const check = p.inCheck();
    if (check && ply < 40) depth += 1;
    if (depth <= 0) return this.quiet(alpha, beta, ply);
    this.tick();
    const slot = p.lo & (SIZE - 1);
    let first = 0;
    if (this.lo[slot] === p.lo && this.hi[slot] === p.hi) {
      first = this.best[slot]!;
      const info = this.info[slot]!;
      if (ply && ((info >> 2) & 0xff) >= depth) {
        let score = info >> 16;
        if (score > MATE_ZONE) score -= ply;
        else if (score < -MATE_ZONE) score += ply;
        const bound = info & 3;
        if (
          bound === EXACT ||
          (bound === LOWER && score >= beta) ||
          (bound === UPPER && score <= alpha)
        )
          return score;
      }
    }
    // Giving the opponent a free move and still standing well: skip the branch.
    if (
      !main &&
      !check &&
      depth >= 3 &&
      beta < MATE_ZONE &&
      this.hasPieces() &&
      evaluate(p) >= beta
    ) {
      p.pass();
      this.trail[this.depthNow++] = true;
      const score = -this.search(depth - 3, -beta, -beta + 1, ply + 1, false);
      this.depthNow -= 1;
      p.unpass();
      if (score >= beta) return score > MATE_ZONE ? beta : score;
    }
    const moves = p.pseudo();
    const scores = this.order(moves, first, ply);
    let best = -MATE,
      bestMove = 0,
      bound = UPPER,
      played = 0;
    for (let i = 0; i < moves.length; i += 1) {
      const m = pick(moves, scores, i);
      const quietMove = !p.board[to(m)] && !promotion(m);
      const mover = p.board[from(m)]!;
      if (!this.play(m)) continue;
      played += 1;
      let score: number;
      if (played === 1)
        score = -this.search(depth - 1, -beta, -alpha, ply + 1, main);
      else {
        // Later quiet moves are usually worse: look less deep first.
        const cut =
          depth >= 3 && played > 4 && quietMove && !check
            ? played > 12
              ? 2
              : 1
            : 0;
        score = -this.search(
          depth - 1 - cut,
          -alpha - 1,
          -alpha,
          ply + 1,
          false,
        );
        if (score > alpha && (cut || score < beta))
          score = -this.search(depth - 1, -beta, -alpha, ply + 1, main);
      }
      this.back();
      if (score > best) {
        best = score;
        bestMove = m;
      }
      if (score > alpha) {
        alpha = score;
        bound = EXACT;
      }
      if (alpha >= beta) {
        bound = LOWER;
        if (quietMove) {
          this.history[mover * 128 + to(m)]! += depth * depth;
          if (this.killers[ply * 2] !== m) {
            this.killers[ply * 2 + 1] = this.killers[ply * 2]!;
            this.killers[ply * 2] = m;
          }
        }
        break;
      }
    }
    if (!played) return check ? ply - MATE : 0;
    let store = best;
    if (store > MATE_ZONE) store += ply;
    else if (store < -MATE_ZONE) store -= ply;
    this.lo[slot] = p.lo;
    this.hi[slot] = p.hi;
    this.best[slot] = bestMove;
    this.info[slot] = (store << 16) | (Math.min(255, depth) << 2) | bound;
    return best;
  }

  /** Only captures, so that a score is never taken in the middle of an exchange. */
  private quiet(alpha: number, beta: number, ply: number): number {
    this.tick();
    const p = this.position;
    const still = evaluate(p);
    if (still >= beta || ply > 60) return still;
    let best = still;
    if (still > alpha) alpha = still;
    const moves = p.pseudo([], true);
    const scores = this.order(moves, 0, ply);
    for (let i = 0; i < moves.length; i += 1) {
      const m = pick(moves, scores, i);
      // Even winning this piece would not help.
      if (
        still +
          VALUE[typeOf(p.board[to(m)]!)]! +
          (promotion(m) ? 800 : 0) +
          200 <
        alpha
      )
        continue;
      if (!this.play(m)) continue;
      const score = -this.quiet(-beta, -alpha, ply + 1);
      this.back();
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  private order(moves: Move[], first: Move, ply: number): number[] {
    const b = this.position.board;
    return moves.map((m) => {
      if (m === first) return 1e9;
      const victim = typeOf(b[to(m)]!),
        mover = b[from(m)]!;
      if (victim) return 1e7 + VALUE[victim]! * 16 - VALUE[typeOf(mover)]!;
      if (promotion(m)) return 1e7 + VALUE[promotion(m)]!;
      if (m === this.killers[ply * 2]) return 9e6;
      if (m === this.killers[ply * 2 + 1]) return 8e6;
      return Math.min(7e6, this.history[mover * 128 + to(m)]!);
    });
  }

  private hasPieces() {
    const { board, turn } = this.position;
    for (let s = 0; s < 120; s += 1) {
      if (s & 0x88) continue;
      const piece = board[s]!;
      if (
        piece &&
        (piece & 8) === turn &&
        (piece & 7) !== PAWN &&
        (piece & 7) !== KING
      )
        return true;
    }
    return false;
  }
}

/** Selection sort, one step at a time: most branches stop after a few moves. */
function pick(moves: Move[], scores: number[], i: number): Move {
  let k = i;
  for (let j = i + 1; j < moves.length; j += 1)
    if (scores[j]! > scores[k]!) k = j;
  if (k !== i) {
    [moves[i], moves[k]] = [moves[k]!, moves[i]!];
    [scores[i], scores[k]] = [scores[k]!, scores[i]!];
  }
  return moves[i]!;
}

// ------------------------------------------------------------------- book

/** Well-known opening lines, so that games start in different, natural ways. */
const BOOK = [
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4',
  'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
  'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7',
  'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6',
  'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7',
  'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6',
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6',
  'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5',
  'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5',
  'd4 d5 Nf3 Nf6 Bf4 e6 e3 Bd6 Bg3 O-O',
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O',
  'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5',
  'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7',
  'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5',
  'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4 d3 Nbd7',
].map((line) => line.split(' '));

export function bookMove(
  game: ChessGame,
  random: () => number,
): Move | undefined {
  const played = game.moves.map((m) => m.san.replace(/[+#]/g, ''));
  const next = BOOK.filter(
    (line) =>
      line.length > played.length && played.every((san, i) => line[i] === san),
  ).map((line) => line[played.length]!);
  if (!next.length) return undefined;
  const san = next[Math.floor(random() * next.length)]!;
  return game.legal.find((m) => sanBody(game.position, m, game.legal) === san);
}

// ----------------------------------------------------------------- player

export interface Question {
  fen: string;
  /** Moves played since `fen` ("e2e4"), so repetitions are known. */
  moves: string[];
  level: Level;
  seed: number;
}
export interface Reply {
  move: string;
  score: number;
  depth: number;
  nodes: number;
}

const searcher = { current: undefined as Searcher | undefined };

/** Chooses a move for the side to play. `cap` lowers the level's own limits (tests, no worker). */
export function chooseMove(
  q: Question,
  cap: Partial<Limits> = {},
): Reply | undefined {
  const game = new ChessGame(q.fen);
  for (const m of q.moves) game.playNamed(m);
  if (game.end) return undefined;
  const s = LEVELS[q.level];
  let seed = q.seed | 1;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 8) / 0x1000000;
  };
  random();
  if (game.fen === new ChessGame().fen && game.moves.length < s.book) {
    const m = bookMove(game, random);
    if (m) return { move: coordinates(m), score: 0, depth: 0, nodes: 0 };
  }
  const engine = (searcher.current ??= new Searcher());
  const limits = {
    depth: s.depth,
    nodes: Math.min(cap.nodes ?? s.nodes, s.nodes),
    ms: Math.min(cap.ms ?? s.ms, s.ms),
  };
  if (!s.slack) {
    const found = engine.think(game.position, limits);
    return (
      found && {
        move: coordinates(found.move),
        score: found.score,
        depth: found.depth,
        nodes: found.nodes,
      }
    );
  }
  const list =
    random() < s.careless
      ? glance(game.position)
      : engine.rank(game.position, limits);
  // Moves close to the best one are chosen too, less often the worse they are.
  const top = list[0]!.score;
  const weights = list.map(({ score }) => Math.exp((score - top) / s.slack));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  const i = Math.max(
    0,
    weights.findIndex((w) => (r -= w) <= 0),
  );
  return {
    move: coordinates(list[i]!.move),
    score: list[i]!.score,
    depth: s.depth,
    nodes: 0,
  };
}

/** Every move judged by how the board looks right after it, best first. */
function glance(p: Position): { move: Move; score: number }[] {
  return p
    .legal()
    .map((move) => {
      p.play(move);
      const score = -evaluate(p);
      p.undo();
      return { move, score };
    })
    .sort((x, y) => y.score - x.score);
}

/** Is a draw a fair result now? Used when you offer one. */
export function acceptsDraw(q: Question): boolean {
  const game = new ChessGame(q.fen);
  for (const m of q.moves) game.playNamed(m);
  if (game.end || game.moves.length < 30) return false;
  const engine = (searcher.current ??= new Searcher());
  const found = engine.think(game.position, {
    depth: 4,
    nodes: 2000,
    ms: INLINE_MS,
  });
  return Boolean(found) && Math.abs(found!.score) < 40;
}
