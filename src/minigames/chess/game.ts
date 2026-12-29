import * as THREE from 'three';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { Friends } from '../board/friends';
import type { Spot as Stool } from '../board/friends';
import { TableLight } from '../board/light';
import { Hands } from '../board/motion';
import { Steam } from '../board/puffs';
import { BETWEEN, keepClear, REACH, Rival, sitterOf } from '../board/rival';
import type { RivalLook, Spot } from '../board/rival';
import { Seat } from '../board/seat';
import { bringTable, makeMat, MAT, release, tableFor } from '../board/table';
import {
  ChessClock,
  notebook,
  phone,
  teaCup,
  teaGlass,
  thingsMesh,
} from '../board/things';
import { Players } from '../sports/players';
import type {
  BoardHud,
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { BOARD } from './board';
import { Banner } from '../board/ending';
import { acceptsDraw } from './engine';
import type { Level, Question } from './engine';
import { SIZE } from './pieces';
import { ComputerPlayer } from './player';
import {
  BISHOP,
  BLACK,
  ChessGame,
  colorOf,
  coordinates,
  fileOf,
  from,
  isCastle,
  isEnPassant,
  KING,
  KNIGHT,
  nameOf,
  promotion,
  QUEEN,
  rankOf,
  ROOK,
  squareAt,
  START,
  to,
  WHITE,
} from './rules';
import type { Color, Move } from './rules';
import { CAPTURE_TIME, ChessSet, standing } from './set';
import type { Piece } from './set';

// Chess at a games table against the computer: click, drag or use the keys.

const LEVEL_NAMES: Record<Level, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};
/** Invented students; the moves are the computer's. */
export const RIVAL = {
  easy: { id: 'Omer', body: 'male', shirt: '#4d7fa8', person: 'student_m2' },
  medium: {
    id: 'Mahnoor',
    body: 'female',
    shirt: '#2f7d5b',
    person: 'student_f4',
  },
  hard: { id: 'Faizan', body: 'male', shirt: '#cfc7b4', person: 'student_m3' },
} as const;
/** Where friends may sit and watch, best places first (table frame). */
const STOOLS: readonly Stool[] = [
  [-0.88, -0.72],
  [0.62, -1.22],
  [0.88, -0.72],
  [-0.6, -1.25],
  [-1.04, 0.02],
];
/** Beside the board, both dials where the player can read them. */
const CLOCK = { x: -0.305, z: -0.29, turn: 0.42 };
const WORTH = [0, 1, 3, 3, 5, 9, 0];
const PROMOTIONS = [QUEEN, ROOK, BISHOP, KNIGHT];
const SIDE_NAME = (side: Color) => (side === WHITE ? 'White' : 'Black');
/** The computer never moves faster than this (s): it should feel like a person. */
const THINK_AT_LEAST = 0.55;
/** Finger tips hold a piece this far below its top (m). */
const HELD = 0.013;

/** What happened on the board in one move, so that it can be taken back. */
interface Step {
  moved: [piece: Piece, from: number, to: number][];
  captured?: { piece: Piece; square: number };
  promoted?: Piece;
}

type Phase = 'side' | 'play' | 'promote' | 'resign' | 'over' | 'done';

const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

export class ChessSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly seat: Seat;
  readonly set: ChessSet;
  game = new ChessGame();
  phase: Phase = 'side';
  /** The player's colour. */
  side: Color = WHITE;
  selected?: number;
  private cursor = squareAt(4, 1);
  private showCursor = false;
  protected readonly hands = new Hands();
  private readonly light: TableLight;
  private readonly mat: THREE.Mesh;
  private readonly table?: THREE.Group;
  protected readonly computer = new ComputerPlayer();
  private asked = false;
  private wantsHint = false;
  private hint?: Move;
  private wait = 0;
  /** Who sits across now; friends take turns there. */
  rival: Rival;
  readonly friends: Friends;
  private readonly players = new Players();
  private readonly undoCrowd: () => void;
  private readonly things: THREE.Mesh;
  private readonly clock: ChessClock;
  private readonly steam: Steam;
  protected readonly casters: THREE.Mesh[];
  private readonly focus = new THREE.Vector3();
  /** The move the hand is on its way to make, and in how many seconds. */
  protected coming?: { move: Move; in: number; byHand: boolean };
  private steps: Step[] = [];
  protected pendingPromotion?: [from: number, to: number, quick: boolean];
  protected drag?: {
    piece: Piece;
    x: number;
    y: number;
    active: boolean;
    again: boolean;
  };
  private notice = '';
  protected noticeFor = 0;
  /** The big words over the board: check, and how it ended. */
  readonly banner = new Banner();
  private overFor = 0;
  protected say = 'Choose your side.';
  private score = { played: 0, won: 0, drawn: 0 };

  constructor(
    protected readonly ctx: MiniGameContext,
    readonly level: Level,
  ) {
    const spot = tableFor(ctx, 2);
    this.seat = new Seat(ctx, spot, {
      move: (ray) => this.pointAt(ray),
      press: (ray) => this.grab(ray),
      release: (ray) => this.drop(ray),
      key: (code) => this.key(code),
    });
    this.light = new TableLight(ctx.renderer, {
      x: 0,
      z: 0,
      half: BOARD.half,
      height: MAT.thick + BOARD.thick,
      mat: MAT.thick,
    });
    this.mat = makeMat(this.light);
    this.set = new ChessSet(this.light, this.hands, ctx.random);
    if (spot.bring) this.table = bringTable();
    this.seat.root.add(
      this.mat,
      this.set.group,
      ...(this.table ? [this.table] : []),
    );
    this.set.setUp(this.game.position, WHITE);
    // Somebody sits across, friends look on, and the table is lived at.
    const [x, y, z] = spot.top;
    this.undoCrowd = keepClear(x, y, z);
    this.rival = this.sit(RIVAL[level]);
    this.friends = new Friends(ctx, this.seat.root, STOOLS, 3, RIVAL[level]);
    const put = (g: THREE.BufferGeometry, px: number, pz: number, turn = 0) =>
      g.rotateY(turn).translate(px, MAT.thick, pz);
    this.things = thingsMesh(this.light, [
      put(teaGlass(), 0.322, 0.29),
      put(teaCup(), 0.302, -0.3, 2.6),
      put(phone(), 0.316, -0.165, 0.16),
      put(notebook(), -0.288, 0.312, 0.12),
      put(ChessClock.body(), CLOCK.x, CLOCK.z, CLOCK.turn),
    ]);
    this.clock = new ChessClock(this.light);
    this.clock.group.position.set(CLOCK.x, MAT.thick, CLOCK.z);
    this.clock.group.rotation.y = CLOCK.turn;
    this.steam = new Steam([
      [0.322, 0.07, 0.29, 0.03],
      [0.302, 0.052, -0.3, 0.036],
    ]);
    this.seat.root.add(this.things, this.clock.group, this.steam.puffs.points);
    this.casters = [...this.set.casters, this.things, ...this.rival.shadows];
    this.seat.reveal((renderer, first) => this.set.board.draw(renderer, first));
  }

  /** Somebody on the stool across the table. */
  protected sit(look: RivalLook) {
    return new Rival(this.players, sitterOf(this.ctx, look), this.seat.root, {
      left: [0.16, 0.036, -0.292],
      right: [-0.12, 0.034, -0.292],
    });
  }

  // ------------------------------------------------------------ new game

  /** Start as White or Black. */
  begin(side: Color, fen = START) {
    this.side = side;
    this.game = new ChessGame(fen);
    this.steps = [];
    this.banner.hide();
    this.selected = this.hint = this.pendingPromotion = this.drag = undefined;
    this.computer.cancel();
    this.letGo();
    this.clock.used.fill(0);
    this.rival.lookUp(1.6);
    this.asked = this.wantsHint = false;
    this.wait = 0;
    this.phase = 'play';
    this.cursor = side === WHITE ? squareAt(4, 1) : squareAt(3, 6);
    this.set.setUp(this.game.position, side);
    this.say = `You play ${SIDE_NAME(side)}. ${this.myTurn ? 'Your move.' : `${this.name} moves first.`}`;
    this.marks();
    this.sound('your-turn', squareAt(3, 3), 0.4);
    if (this.game.end) this.finish();
  }

  get myTurn() {
    return (
      this.phase === 'play' && !this.game.end && this.game.turn === this.side
    );
  }

  // ------------------------------------------------------------ the player's hand

  /** Choose, move or let go: a click or the Enter key on a square. */
  press(square: number, quick = false) {
    if (!this.myTurn) return;
    const chosen = this.selected;
    if (chosen !== undefined && this.targets(chosen).includes(square)) {
      this.tryMove(chosen, square, quick);
      return;
    }
    const piece = this.set.on(square);
    this.selected =
      square !== chosen && this.movable(square) ? square : undefined;
    if (
      this.selected === undefined &&
      piece?.side === this.side &&
      square !== chosen
    )
      this.tell(`This ${NAMES[piece.type]} has no legal move now.`, 2.5);
    this.hint = undefined;
    if (this.selected !== undefined) this.sound('piece-lift', square, 0.35);
    this.marks();
  }

  private targets(square: number): number[] {
    return this.game.legal.filter((m) => from(m) === square).map(to);
  }

  private tryMove(a: number, z: number, quick = false) {
    const all = this.game.legal.filter((m) => from(m) === a && to(m) === z);
    if (!all.length) return;
    if (promotion(all[0]!)) {
      this.pendingPromotion = [a, z, quick];
      this.phase = 'promote';
      // The pawn already steps forward while the player chooses.
      const pawn = this.set.on(a)!;
      this.hands.carry(pawn, {
        to: standing(z).setY(standing(z).y + (this.set.on(z) ? 0.05 : 0)),
        lift: 0.03,
        time: 0.4,
      });
      this.say = 'Choose the new piece.';
      return;
    }
    this.play(all[0]!, quick);
  }

  private pointAt(ray: THREE.Ray) {
    this.showCursor = false;
    if (this.drag) {
      this.dragTo(ray);
      return;
    }
    const hit = this.target(ray);
    const mine =
      this.myTurn &&
      hit !== undefined &&
      this.set.on(hit)?.side === this.side &&
      this.targets(hit).length > 0;
    const legal =
      this.selected !== undefined &&
      hit !== undefined &&
      this.targets(this.selected).includes(hit);
    for (const p of this.set.pieces)
      p.wantGlow =
        mine && p.square === hit
          ? 0.75
          : p.square !== undefined && p.square === this.selected
            ? 1
            : 0;
    this.seat.cursor(mine || legal ? 'pointer' : '');
    this.marks(legal ? hit : undefined);
  }

  /** A piece of the player's that has a move. */
  private movable(square: number) {
    return (
      this.myTurn &&
      this.set.on(square)?.side === this.side &&
      this.targets(square).length > 0
    );
  }

  /** The square meant by the mouse: a tall piece may stand in front of it. */
  private target(ray: THREE.Ray): number | undefined {
    const { pieces, square } = this.set.pick(ray);
    const hit = pieces.map((p) => p.square!);
    const mine = hit.find((s) => s !== this.selected && this.movable(s));
    if (this.selected !== undefined) {
      const legal = this.targets(this.selected);
      const capture = hit.find((s) => legal.includes(s));
      if (capture !== undefined) return capture;
      if (square !== undefined && legal.includes(square) && mine === undefined)
        return square;
      if (hit[0] === this.selected) return hit[0];
    }
    return mine ?? hit[0] ?? square;
  }

  private grab(ray: THREE.Ray) {
    this.showCursor = false;
    const square = this.target(ray);
    if (square === undefined) {
      if (this.selected !== undefined) this.press(this.selected);
      return;
    }
    this.cursor = square; // the keyboard carries on from here
    const again = this.selected === square;
    const piece = this.set.on(square);
    if (this.myTurn && piece?.side === this.side) {
      if (!again) this.press(square);
      this.drag = {
        piece,
        x: ray.direction.x,
        y: ray.direction.y,
        active: false,
        again,
      };
    } else this.press(square);
  }

  private dragTo(ray: THREE.Ray) {
    const d = this.drag!;
    // A little shake of the hand is still a click.
    if (
      !d.active &&
      Math.hypot(ray.direction.x - d.x, ray.direction.y - d.y) < 0.012
    )
      return;
    if (!this.myTurn) {
      this.drag = undefined;
      return;
    }
    if (!d.active) {
      this.selected = d.piece.square;
      d.active = true;
      this.seat.cursor('grabbing');
    }
    const at = this.set.hold(ray);
    if (!at) return;
    d.piece.at.copy(at);
    this.set.touch();
    const over = this.set.below(at);
    this.marks(
      over !== undefined && this.targets(this.selected!).includes(over)
        ? over
        : undefined,
    );
  }

  private drop(ray: THREE.Ray) {
    const d = this.drag;
    this.drag = undefined;
    if (!d) return;
    if (!d.active) {
      // A second click on the chosen piece puts it back.
      if (d.again && this.selected !== undefined) this.press(this.selected);
      return;
    }
    this.seat.cursor('');
    const at = this.set.hold(ray) ?? d.piece.at,
      home = d.piece.square!,
      over = this.set.below(at);
    if (
      this.myTurn &&
      over !== undefined &&
      over !== home &&
      this.targets(home).includes(over)
    ) {
      this.cursor = over;
      this.tryMove(home, over, true);
    } else {
      this.set.move(d.piece, home, {
        quick: true,
        end: () => this.sound('piece-place', home, 0.3),
      });
      this.marks();
    }
  }

  private key(code: string): boolean {
    const step: Record<string, [number, number]> = {
      ArrowUp: [0, 1],
      KeyW: [0, 1],
      ArrowDown: [0, -1],
      KeyS: [0, -1],
      ArrowLeft: [-1, 0],
      KeyA: [-1, 0],
      ArrowRight: [1, 0],
      KeyD: [1, 0],
    };
    const by = step[code];
    if (by) {
      if (this.showCursor) {
        // Seen from the player's chair.
        const turn = this.side === WHITE ? 1 : -1;
        const clamp = (v: number) => Math.max(0, Math.min(7, v));
        this.cursor = squareAt(
          clamp(fileOf(this.cursor) + by[0] * turn),
          clamp(rankOf(this.cursor) + by[1] * turn),
        );
      }
      this.showCursor = true;
      this.describe();
      this.marks();
      return true;
    }
    if (code === 'Enter' || code === 'Space' || code === 'KeyE') {
      // Another game at once; not by the press that was still meant for this one.
      if (code === 'Enter' && this.phase === 'over') {
        if (this.overFor > 1.2 && this.asking()) this.choose(0);
        return true;
      }
      if (this.phase !== 'play') return false;
      if (this.showCursor) this.press(this.cursor);
      this.showCursor = true;
      this.marks();
      return true;
    }
    const act: Record<string, string> = {
      KeyU: 'undo',
      KeyH: 'hint',
      KeyO: 'draw',
      KeyR: 'resign',
    };
    if (!act[code]) return false;
    this.act(act[code]!);
    return true;
  }

  /** Says what is on the cursor's square, for screen readers. */
  private describe() {
    const p = this.set.on(this.cursor);
    this.say = `${nameOf(this.cursor)}${p ? `, ${SIDE_NAME(p.side)} ${NAMES[p.type]}` : ', empty'}`;
  }

  // ------------------------------------------------------------ buttons

  act(id: string) {
    if (id === 'view') this.seat.toggle();
    if (this.phase !== 'play') return;
    if (id === 'undo') this.takeBack();
    if (id === 'hint' && this.myTurn && !this.wantsHint) {
      this.computer.ask(this.question('medium'));
      this.wantsHint = true;
      this.tell('Looking for a good move…', 4);
    }
    if (id === 'draw' && this.myTurn) {
      if (acceptsDraw(this.question(this.level))) {
        this.game.agreeDraw();
        this.finish();
      } else {
        this.rival.shake();
        this.tell(`${this.name} plays on: no draw yet.`, 3);
      }
    }
    if (id === 'resign') {
      this.phase = 'resign';
      this.say = 'Resign this game?';
    }
  }

  protected question(level: Level): Question {
    return {
      fen: this.game.fen,
      moves: this.game.moves.map((m) => coordinates(m.move)),
      level,
      seed: Math.floor(this.ctx.random() * 2 ** 31),
    };
  }

  /** Back to the player's last decision. */
  private takeBack() {
    if (!this.steps.length || (this.steps.length === 1 && this.side === BLACK))
      return;
    this.computer.cancel();
    this.letGo();
    this.asked = this.wantsHint = false;
    this.wait = 0;
    do this.undoStep();
    while (this.steps.length && this.game.turn !== this.side);
    this.selected = this.hint = undefined;
    this.say = 'Move taken back. Your move.';
    this.marks();
  }

  private undoStep() {
    const step = this.steps.pop()!;
    this.game.takeBack();
    if (step.promoted) this.set.become(step.promoted, 1);
    for (const [piece, a] of step.moved) this.set.move(piece, a);
    if (step.captured)
      this.set.restore(step.captured.piece, step.captured.square);
    this.sound('piece-slide', step.moved[0]![1], 0.5);
  }

  // ------------------------------------------------------------ playing a move

  play(m: Move, quick = false, byHand = false) {
    const a = from(m),
      z = to(m);
    const mover = this.set.on(a)!;
    const victimAt = isEnPassant(m) ? squareAt(fileOf(z), rankOf(a)) : z;
    const victim = this.set.on(victimAt);
    const step: Step = { moved: [[mover, a, z]] };
    this.steps.push(step);
    this.game.play(m);
    this.selected = this.hint = undefined;
    const last = this.game.moves.at(-1)!;
    this.say = `${SIDE_NAME(mover.side)}: ${last.san}`;
    // One hand does it all: it takes the piece away, then moves its own.
    let wait = 0;
    if (victim && byHand) wait = CAPTURE_TIME + BETWEEN;
    else if (victim && !quick) wait = 0.16;
    if (victim) {
      step.captured = { piece: victim, square: victimAt };
      this.set.capture(victim, {
        begin: () => this.sound('piece-capture', victimAt, 0.7),
      });
    }
    if (!quick) this.sound('piece-lift', a, 0.4);
    if (mover.side === this.side) this.rival.lookUp(1.1);
    this.judge(mover, victim);
    this.set.move(mover, z, {
      quick,
      delay: wait,
      end: () => {
        this.sound('piece-place', z, mover.type === KING ? 0.75 : 0.6);
        if (promotion(m)) this.set.become(mover, promotion(m));
        this.landed();
      },
    });
    if (promotion(m)) step.promoted = mover;
    if (isCastle(m)) {
      const right = fileOf(z) === 6,
        rank = rankOf(z);
      const rook = this.set.on(squareAt(right ? 7 : 0, rank))!;
      const [rookFrom, rookTo] = [rook.square!, squareAt(right ? 5 : 3, rank)];
      step.moved.push([rook, rookFrom, rookTo]);
      this.set.move(rook, rookTo, {
        delay: byHand ? this.set.secondsTo(a, z) + BETWEEN : 0.34,
        end: () => this.sound('piece-place', rookTo, 0.6),
      });
    }
    this.asked = false;
    this.wait = 0;
    this.marks();
  }

  /** The moved piece stands: is there check, or is the game over? */
  private landed() {
    if (this.game.end) this.finish();
    else if (this.game.position.inCheck()) {
      this.sound('your-turn', to(this.game.moves.at(-1)!.move), 0.6);
      this.say = `${this.say}. Check!`;
      this.banner.show({ mood: 'warn', title: 'Check!', seconds: 1.6 });
    }
  }

  protected finish() {
    const end = this.game.end;
    if (!end || this.phase === 'over') return;
    this.phase = 'over';
    this.selected = this.hint = undefined;
    this.score.played += 1;
    if (end.winner === undefined) this.score.drawn += 1;
    else if (end.winner === this.side) this.score.won += 1;
    if (end.winner !== undefined) {
      const king = this.set.pieces.find(
        (p) => p.type === KING && p.side !== end.winner,
      );
      if (king?.square !== undefined) {
        const at = king.square;
        this.set.layDown(king);
        this.sound('piece-topple', at, 0.7, 0.35);
      }
    }
    this.letGo();
    if (end.winner === this.side) this.rival.shake();
    else this.rival.nod();
    if (end.winner === undefined) this.friends.watchers.applaud();
    else this.friends.watchers.react(end.winner === this.side ? 0 : 1, true);
    if (end.winner === this.side)
      playSound('applause', { strength: 0.5, delay: 0.7 });
    this.say = this.verdict;
    this.marks();
    this.overFor = 0;
    this.announce(end.winner, end.reason);
  }

  /** How it ended, in big words over the board. */
  private announce(winner: Color | undefined, reason: string) {
    const moves = Math.ceil(this.game.moves.length / 2);
    const again = this.asking();
    this.banner.show({
      mood:
        winner === undefined ? 'even' : winner === this.side ? 'win' : 'lose',
      title:
        winner === undefined
          ? 'Draw'
          : reason === 'checkmate'
            ? 'Checkmate!'
            : winner === this.side
              ? 'You won'
              : 'You resigned',
      line: `${this.verdict} · ${moves} move${moves === 1 ? '' : 's'}`,
      ...(again
        ? {
            keys: [
              ['Enter', 'play again'],
              ['2', 'swap colours'],
              ['3', 'leave the table'],
            ] as const,
          }
        : {}),
    });
  }

  get verdict(): string {
    const end = this.game.end;
    if (!end) return '';
    if (end.winner === undefined) return `Draw: ${end.reason}`;
    const won = end.winner === this.side;
    return end.reason === 'checkmate'
      ? `Checkmate: you ${won ? 'won' : 'lost'}`
      : `You ${won ? 'won' : 'lost'} by ${end.reason}`;
  }

  // ------------------------------------------------------------ the people

  get name(): string {
    return RIVAL[this.level].id;
  }

  /** The friends have an eye for what a move is worth. */
  private judge(mover: Piece, victim: Piece | undefined) {
    const won = victim ? WORTH[victim.type]! : 0;
    if (won < 3) return;
    const mine = mover.side === this.side;
    this.friends.watchers.react(mine ? 0 : 1, won >= 5);
    if (mine && won >= 5) this.rival.shake();
  }

  /** The other one's hand goes home, and what it was about to do is off. */
  protected letGo() {
    this.coming = undefined;
    this.rival.drop();
  }

  /** The set is turned half round when the player has Black. */
  private get turned() {
    return this.side === WHITE ? 1 : -1;
  }
  /** Where the finger tips hold a piece, wherever it is carried. */
  private gripOf(p: Piece): Spot {
    const { turned } = this,
      high = SIZE[p.type]!.height / 1000 - HELD;
    return (out) => out.set(p.at.x * turned, p.at.y + high, p.at.z * turned);
  }
  private canHold(p: Piece, square: number) {
    const { turned } = this,
      at = standing(square);
    at.y += SIZE[p.type]!.height / 1000 - HELD;
    return this.rival.reaches(at.set(at.x * turned, at.y, at.z * turned));
  }

  /** The hand sets off; the move itself is played when it has arrived. */
  protected reachFor(m: Move) {
    const { set, rival } = this;
    const a = from(m),
      z = to(m),
      mover = set.on(a)!;
    const victimAt = isEnPassant(m) ? squareAt(fileOf(z), rankOf(a)) : z,
      victim = set.on(victimAt);
    // Too far for this arm: better no hand than one that does not arrive.
    const byHand =
      this.canHold(mover, a) &&
      this.canHold(mover, z) &&
      (!victim || this.canHold(victim, victimAt));
    this.coming = { move: m, in: byHand ? REACH : 0, byHand };
    if (!byHand) return;
    let t = REACH;
    if (victim) {
      rival.take(this.gripOf(victim), t, t + CAPTURE_TIME);
      t += CAPTURE_TIME + BETWEEN;
    }
    rival.take(this.gripOf(mover), t, t + set.secondsTo(a, z));
    if (!isCastle(m)) return;
    t += set.secondsTo(a, z) + BETWEEN;
    const right = fileOf(z) === 6,
      r0 = squareAt(right ? 7 : 0, rankOf(z)),
      r1 = squareAt(right ? 5 : 3, rankOf(z));
    rival.take(this.gripOf(set.on(r0)!), t, t + set.secondsTo(r0, r1));
  }

  private people(dt: number) {
    const { seat, rival } = this;
    const on = this.phase !== 'side' && !this.game.end;
    // The left dial is the player's.
    this.clock.update(
      dt,
      on ? (this.game.turn === this.side ? 0 : 1) : undefined,
    );
    rival.thinking = on && this.game.moves.length > 1;
    rival.update(dt, seat.eye);
    this.focus.set(0, 0.03, -0.02);
    this.friends.update(
      dt,
      rival.moving ? rival.tips : this.focus,
      this.ctx.camera,
    );
    if (rival.moving) {
      rival.castShadow(seat.root);
      this.light.touch();
    }
    this.steam.update(dt);
  }

  // ------------------------------------------------------------ every frame

  update(dt: number) {
    this.answer();
    this.noticeFor -= dt;
    this.overFor += dt;
    this.banner.update(dt);
    this.think(dt);
    const moving = this.hands.update(dt);
    if (this.set.update(dt, moving)) this.light.touch();
    this.people(dt);
    this.light.update(this.seat.root, this.casters);
    this.seat.update(dt);
  }

  protected think(dt: number) {
    if (this.wantsHint) {
      const reply = this.computer.poll();
      if (!reply) return;
      this.wantsHint = false;
      this.hint = this.game.legal.find((m) => coordinates(m) === reply.move);
      if (this.hint !== undefined)
        this.tell(
          `Try ${nameOf(from(this.hint))} to ${nameOf(to(this.hint))}.`,
          6,
        );
      this.marks();
      return;
    }
    if (this.phase !== 'play' || this.game.end || this.game.turn === this.side)
      return;
    if (this.coming) {
      this.coming.in -= dt;
      if (this.coming.in > 0) return;
      const { move, byHand } = this.coming;
      this.coming = undefined;
      this.play(move, false, byHand);
      return;
    }
    if (!this.asked) {
      if (this.hands.busy) return;
      this.asked = true;
      this.computer.ask(this.question(this.level));
    }
    this.wait += dt;
    if (this.wait < THINK_AT_LEAST) return;
    const reply = this.computer.poll();
    if (!reply) return;
    const m = this.game.legal.find((x) => coordinates(x) === reply.move);
    if (m !== undefined) this.reachFor(m);
    else this.asked = false;
  }

  /** Numbered choices, by key or button. */
  private answer() {
    const question = this.asking();
    for (let i = 0; i < 9; i += 1) {
      const pressed = this.ctx.input.consume(`choice${(i + 1) as 1}`);
      if (pressed && question && i < question.options.length) {
        this.choose(i);
        return;
      }
    }
  }

  choose(i: number) {
    if (this.phase === 'side')
      this.begin(
        i === 2
          ? this.ctx.random() < 0.5
            ? WHITE
            : BLACK
          : i === 0
            ? WHITE
            : BLACK,
      );
    else if (this.phase === 'promote' && this.pendingPromotion) {
      const [a, z] = this.pendingPromotion;
      this.pendingPromotion = undefined;
      this.phase = 'play';
      if (i === 4) {
        // Changed their mind: the pawn goes back.
        this.selected = undefined;
        this.set.move(this.set.on(a)!, a);
        this.marks();
      } else this.play(this.game.find(a, z, PROMOTIONS[i])!, true);
    } else if (this.phase === 'resign') {
      this.phase = 'play';
      if (i === 0) {
        this.computer.cancel();
        this.game.resign(this.side);
        this.finish();
      }
    } else if (this.phase === 'over') {
      if (i === 0) this.begin(this.side);
      else if (i === 1) this.begin((this.side ^ 8) as Color);
      else this.phase = 'done';
    }
  }

  protected asking(): { text: string; options: string[] } | undefined {
    if (this.phase === 'side')
      return {
        text: 'Which pieces do you take?',
        options: ['White (moves first)', 'Black', 'Draw lots'],
      };
    if (this.phase === 'promote')
      return {
        text: 'Your pawn becomes a…',
        options: ['Queen', 'Rook', 'Bishop', 'Knight', 'Take the move back'],
      };
    if (this.phase === 'resign')
      return {
        text: 'Resign this game?',
        options: ['Yes, resign', 'No, play on'],
      };
    if (this.phase === 'over')
      return {
        text: 'Another game?',
        options: [
          'Play again',
          `Play again as ${SIDE_NAME((this.side ^ 8) as Color)}`,
          'Leave the table',
        ],
      };
    return undefined;
  }

  /** Lights up the squares. */
  protected marks(over?: number) {
    const { board } = this.set;
    board.clearMarks();
    const mark = (s: number, m: Parameters<typeof board.mark>[2]) =>
      board.mark(fileOf(s), rankOf(s), m);
    const last = this.game.moves.at(-1)?.move;
    if (last !== undefined)
      for (const s of [from(last), to(last)]) mark(s, { last: 1 });
    if (this.phase !== 'side' && this.game.position.inCheck()) {
      const king = this.set.pieces.find(
        (p) => p.type === KING && p.side === this.game.turn,
      );
      if (king?.square !== undefined) mark(king.square, { check: 1 });
    }
    if (this.hint !== undefined) {
      mark(from(this.hint), { cursor: 1 });
      mark(to(this.hint), { hint: this.set.on(to(this.hint)) ? 1 : 0.5 });
    }
    if (this.selected !== undefined) {
      mark(this.selected, { cursor: 1 });
      for (const m of this.game.legal)
        if (from(m) === this.selected)
          mark(to(m), { hint: this.set.on(to(m)) || isEnPassant(m) ? 1 : 0.5 });
    }
    if (over !== undefined) mark(over, { cursor: 0.5 });
    if (
      this.showCursor &&
      this.phase === 'play' &&
      this.cursor !== this.selected
    )
      mark(this.cursor, { cursor: 0.5 });
    if (!this.seat.mouse || this.showCursor)
      for (const p of this.set.pieces)
        p.wantGlow =
          p.square !== undefined && p.square === this.selected ? 1 : 0;
  }

  private sound(id: SoundId, square: number, strength: number, delay = 0) {
    const at = standing(square).applyMatrix4(this.set.group.matrixWorld);
    playSound(id, {
      at: [at.x, at.y, at.z],
      strength,
      ...(delay ? { delay } : {}),
    });
  }

  protected tell(text: string, seconds: number) {
    this.notice = text;
    this.noticeFor = seconds;
    this.say = text;
  }

  // ------------------------------------------------------------ what the player reads

  hud(): MiniGameHud {
    const question = this.asking();
    const check = this.phase === 'play' && this.game.position.inCheck();
    const thinking = this.phase === 'play' && !this.game.end && !this.myTurn;
    const score =
      this.phase === 'side'
        ? 'Chess'
        : this.game.end
          ? this.verdict
          : check
            ? this.myTurn
              ? 'Check! Your move'
              : 'Check!'
            : thinking
              ? `${this.name}’s move`
              : 'Your move';
    const number = Math.floor(this.game.moves.length / 2) + 1,
      made = Math.ceil(this.game.moves.length / 2);
    const status = !this.seat.root.visible
      ? 'Setting up the board…'
      : this.noticeFor > 0
        ? this.notice
        : this.phase === 'side'
          ? `Against ${this.name}: ${LEVEL_NAMES[this.level]}`
          : this.game.end
            ? `After ${made === 1 ? 'one move' : `${made} moves`}.`
            : `Move ${number}`;
    return {
      score,
      status,
      help: 'Click or drag a piece. Keys: arrows and Enter. Right drag turns the view, wheel zooms. Esc leaves.',
      keys: this.keys(),
      ...(question ? { question } : {}),
      board: this.panel(thinking),
    };
  }

  /** What works now, for the bar of keys. */
  private keys(): NonNullable<MiniGameHud['keys']> {
    const view = [
      ['Right drag', 'turn the view'],
      ['Wheel', 'zoom'],
    ] as const;
    if (this.phase === 'side') return [['1–3', 'choose your side'], ...view];
    if (this.phase === 'promote')
      return [
        ['1–4', 'choose the piece'],
        ['5', 'take the move back'],
      ];
    if (this.phase === 'resign')
      return [
        ['1', 'yes, give up'],
        ['2', 'no, play on'],
      ];
    if (this.phase === 'over')
      return [['Enter', 'play again'], ['1–3', 'choose'], ...view];
    if (this.phase !== 'play') return [['1–3', 'choose'], ...view];
    if (!this.myTurn) return [...view, ['C', 'look from above']];
    const held = this.selected !== undefined;
    return [
      ['Click / drag', held ? 'move to a dot' : 'pick your piece'],
      ['Arrows', held ? 'go to a dot' : 'go to your piece'],
      ['Enter', held ? 'move there' : 'pick it'],
      ['H', 'show a good move'],
      ...view,
    ];
  }

  private panel(thinking: boolean): BoardHud {
    const { moves } = this.game;
    const lines: string[] = [];
    for (let i = 0; i < moves.length; i += 2)
      lines.push(
        `${i / 2 + 1}. ${moves[i]!.san}${moves[i + 1] ? ` ${moves[i + 1]!.san}` : ''}`,
      );
    const playing = this.phase === 'play' || this.phase === 'promote';
    const player = (side: Color) => ({
      name: side === this.side ? 'You' : this.name,
      note:
        this.phase !== 'side' && side !== this.side && thinking
          ? 'thinking…'
          : this.lead(side),
      color: side === WHITE ? '#e3c48f' : '#4a2318',
      active: playing && !this.game.end && this.game.turn === side,
    });
    return {
      players:
        this.phase === 'side'
          ? []
          : [player((this.side ^ 8) as Color), player(this.side)],
      moves: lines,
      actions:
        this.phase === 'side'
          ? []
          : [
              {
                id: 'undo',
                label: 'Take back',
                key: 'U',
                disabled:
                  this.phase !== 'play' ||
                  this.steps.length < (this.side === WHITE ? 1 : 2),
              },
              {
                id: 'hint',
                label: 'Hint',
                key: 'H',
                disabled: !this.myTurn || this.wantsHint,
              },
              { id: 'view', label: 'Top view', key: 'C', on: this.seat.above },
              {
                id: 'draw',
                label: 'Offer draw',
                key: 'O',
                disabled: !this.myTurn,
              },
              {
                id: 'resign',
                label: 'Resign',
                key: 'R',
                disabled: this.phase !== 'play',
              },
            ],
      say: this.say,
      state: `${this.phase}|${this.side === WHITE ? 'w' : 'b'}|${this.hands.busy || !this.seat.still ? 'moving' : 'still'}|${this.game.position.fen()}`,
    };
  }

  /** Material ahead, as chess players count it: "+3". */
  private lead(side: Color): string {
    const worth = [0, 1, 3, 3, 5, 9, 0];
    let sum = 0;
    this.game.position.board.forEach((code, s) => {
      if (code && !(s & 0x88))
        sum += worth[code & 7]! * (colorOf(code) === side ? 1 : -1);
    });
    return sum > 0 ? `+${sum}` : '';
  }

  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const { played, won, drawn } = this.score;
    const more =
      played > 1
        ? ` (${won} won, ${drawn} drawn, ${played - won - drawn} lost)`
        : '';
    return {
      summary: `${this.verdict}${more}`,
      score: { played, won, drawn, moves: this.game.moves.length },
    };
  }

  dispose() {
    this.banner.hide();
    this.computer.dispose();
    this.hands.clear();
    this.set.dispose();
    this.friends.dispose();
    this.undoCrowd();
    this.rival.dispose();
    this.players.dispose();
    this.things.removeFromParent();
    this.things.geometry.dispose();
    (this.things.material as THREE.Material).dispose();
    this.clock.dispose();
    this.steam.dispose();
    this.mat.removeFromParent();
    this.mat.geometry.dispose();
    (this.mat.material as THREE.Material).dispose();
    if (this.table) release(this.table);
    this.light.dispose();
    this.seat.dispose();
  }
}

export const chess: MiniGameDef = {
  id: 'chess',
  title: 'Chess',
  modes: [
    { id: 'easy', label: 'Easy' },
    { id: 'medium', label: 'Medium' },
    { id: 'hard', label: 'Hard' },
  ],
  start: (ctx, mode) =>
    new ChessSession(
      ctx,
      (['easy', 'medium', 'hard'] as const).find((m) => m === mode) ?? 'medium',
    ),
};
