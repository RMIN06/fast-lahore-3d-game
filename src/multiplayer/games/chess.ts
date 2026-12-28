import { z } from 'zod';
import { acceptsDraw } from '../../minigames/chess/engine';
import type { Level } from '../../minigames/chess/engine';
import { ChessSession, RIVAL } from '../../minigames/chess/game';
import {
  BLACK,
  ChessGame,
  colorOf,
  coordinates,
  from,
  WHITE,
} from '../../minigames/chess/rules';
import type { Move } from '../../minigames/chess/rules';
import type { MiniGameHud, MiniGameResult } from '../../minigames/types';
import type { Rival } from '../../minigames/board/rival';
import { rng } from '../../systems/npc';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { does, placeFor } from './order';
import type { TurnSign } from './order';
import { other } from './rally-rules';
import type { Team } from './rally-rules';
import { chosen } from './setup/others';
import { Crew, LOOKS_ON, Table } from './table';

// Chess for two teams at one board: partners move in turns. The whole game is
// the list of its moves, and that list is what travels. A "=" after a move
// offers a draw with it, as chess players do; "draw" takes the offer.

/** Seconds for one move, when the leader has chosen nothing else. */
export const MOVE_S = 45;
const LEVELS: readonly Level[] = ['easy', 'medium', 'hard'];
/** After so many moves of each side the pieces are counted. */
export const MOVES = 80;
/** The end stays on the board so long (s). */
const SHOW_END = 4;
const WORTH = [0, 1, 3, 3, 5, 9, 0];

export const chessEvent = z.strictObject({
  k: z.literal('chess'),
  log: z
    .string()
    .max(1100)
    .regex(/^(([a-h][1-8]){2}[nbrq]?=?( (?!$)|$))*(resign|draw)?$/),
});
const words = (log: string) => (log ? log.split(' ') : []);
const add = (log: string, word: string) => (log ? `${log} ${word}` : word);

/** Too long a game: the better pieces win. */
function count(game: ChessGame) {
  if (game.end || game.moves.length < MOVES * 2) return;
  let sum = 0;
  game.position.board.forEach((code, s) => {
    if (code && !(s & 0x88))
      sum += WORTH[code & 7]! * (colorOf(code) === WHITE ? 1 : -1);
  });
  game.end = sum
    ? { winner: sum > 0 ? WHITE : BLACK, reason: 'more pieces' }
    : { reason: 'equal pieces' };
}

const moveOf = (game: ChessGame, word: string): Move | undefined => {
  const name = word.replace('=', '');
  return game.legal.find((m) => coordinates(m) === name);
};

/** The game of a list; undefined when a word breaks the rules. */
export function replay(log: string): ChessGame | undefined {
  const game = new ChessGame();
  let offered = false;
  for (const word of words(log)) {
    if (game.end) return undefined;
    if (word === 'resign') game.resign(game.turn);
    else if (word === 'draw') {
      if (!offered) return undefined;
      game.agreeDraw();
    } else {
      const m = moveOf(game, word);
      if (m === undefined) return undefined;
      game.play(m);
      count(game);
    }
    offered = word.endsWith('=');
  }
  return game;
}

/** Who makes half move `ply`: the teams in turn, and in each team one after the other. */
export function moverAt(
  teams: SharedContext['match']['teams'],
  white: Team,
  ply: number,
  picks?: SharedContext['match']['picks'],
): Member {
  const side = ply % 2 ? other(white) : white,
    n = ply >> 1;
  const team = teams[side];
  return team[placeFor(picks, side, 'play', n, n, team.length)] ?? { bot: 1 };
}

export class SharedChess extends ChessSession {
  readonly crew: Crew;
  readonly turns: Table<string>;
  /** The team with the white pieces. */
  readonly white: Team;
  /** The moves that are on this board. */
  private shown = '';
  private known: { log: string; game: ChessGame | undefined };
  /** Everybody of the other team; one of them sits there. */
  private readonly sitters: Rival[];
  /** Your next move offers a draw. */
  private offers = false;
  /** So well the computer plays for those who are not there. */
  private readonly skill: Level;
  /** The turn for which the computer was asked. */
  private askedAt = -1;
  private ended = 0;
  private readonly unhide: () => void;

  constructor(readonly room: SharedContext) {
    const crew = new Crew(room);
    const across = room.match.teams[other(crew.team)];
    const names = across.map((_, i) => (i ? `across ${i}` : RIVAL.medium.id));
    super(
      {
        ...room,
        cast: (id) => {
          const m = across[names.indexOf(id)];
          return m && room.lookOf(m);
        },
      },
      'medium',
    );
    this.crew = crew;
    this.skill = LEVELS[chosen(room, 'chess', 'level')]!;
    const white = chosen(room, 'chess', 'white');
    const lot = rng(room.match.seed)() < 0.5 ? 0 : 1;
    this.white = white === 0 || white === 1 ? white : lot;
    this.known = { log: '', game: new ChessGame() };
    this.turns = new Table(crew, '', {
      limit: chosen(room, 'chess', 'move'),
      player: (log) => {
        const game = this.gameOf(log);
        return !game || game.end
          ? undefined
          : moverAt(
              room.match.teams,
              this.white,
              game.moves.length,
              room.match.picks,
            );
      },
      wrap: ({ s }) => ({ k: 'chess', log: s }),
      valid: (log) => this.gameOf(log) !== undefined,
    });
    this.sitters = names.map((id, i) =>
      i ? this.sit({ ...RIVAL.medium, id }) : this.rival,
    );
    for (const r of this.sitters.slice(1)) {
      r.athlete.root.visible = false;
      this.casters.push(...r.shadows);
    }
    this.unhide = crew.hide();
    this.begin(crew.team === this.white ? WHITE : BLACK);
    room.onEvent((id, raw) => {
      if (!crew.hear(id)) return;
      const e = chessEvent.safeParse(raw);
      if (!e.success) return;
      const s = e.data.log;
      this.turns.hear(id, { n: words(s).length, s });
    });
  }

  private gameOf(log: string) {
    if (this.known.log !== log) this.known = { log, game: replay(log) };
    return this.known.game;
  }
  private get offered() {
    return this.shown.endsWith('=');
  }
  private get upToDate() {
    return this.shown === this.turns.state && !this.coming;
  }

  override get myTurn() {
    return super.myTurn && this.upToDate && this.turns.yours;
  }

  /** Who of the other team moves now or next. */
  private get opponent(): number {
    const ply = this.game.moves.length;
    const theirs = this.game.turn === this.side ? ply + 1 : ply;
    return (theirs >> 1) % this.sitters.length;
  }
  override get name() {
    const { room, crew } = this;
    const m = room.match.teams[other(crew.team)][this.opponent];
    return m ? room.nameOf(m) : 'Computer player';
  }

  // ------------------------------------------------------------- your hand

  /** Your own move, from the mouse or the keys. */
  override play(m: Move, quick = false) {
    if (!this.myTurn) {
      // Your time was up meanwhile: the pawn goes back.
      const piece = this.set.on(from(m));
      if (piece) this.set.move(piece, from(m));
      return;
    }
    const word = coordinates(m) + (this.offers ? '=' : '');
    this.put(m, quick);
    this.shown = add(this.shown, word);
    this.commit(this.shown);
  }
  private commit(log: string) {
    this.computer.cancel();
    this.offers = false;
    this.turns.commit(log);
  }
  private put(m: Move, quick = false, byHand = false) {
    super.play(m, quick, byHand);
    count(this.game);
  }

  override act(id: string) {
    if (id === 'view') super.act(id);
    if (!this.myTurn) return;
    if (id === 'resign') super.act(id);
    if (id !== 'draw') return;
    if (this.offered) return this.commit(add(this.shown, 'draw'));
    this.offers = !this.offers;
    this.tell(
      this.offers
        ? 'Now move: you offer a draw with this move.'
        : 'No draw offer.',
      4,
    );
  }

  override choose(i: number) {
    if (this.phase === 'promote') super.choose(i);
    else if (this.phase === 'resign') {
      this.phase = 'play';
      if (i === 0 && this.myTurn) this.commit(add(this.shown, 'resign'));
    }
  }
  protected override asking() {
    return this.phase === 'over' ? undefined : super.asking();
  }

  // ------------------------------------------------------------ every frame

  override update(dt: number) {
    if (this.phase === 'done') return;
    this.crew.time += dt;
    this.turns.update();
    super.update(dt);
    const next = this.sitters[this.opponent]!;
    if (next === this.rival || this.rival.moving || this.coming) return;
    this.rival.athlete.root.visible = false;
    next.athlete.root.visible = true;
    this.rival = next;
  }

  /** In place of the computer's turn: what the others did, or the computer for one of them. */
  protected override think(dt: number) {
    if (this.coming) {
      this.coming.in -= dt;
      if (this.coming.in > 0) return;
      const { move, byHand } = this.coming;
      this.coming = undefined;
      this.put(move, false, byHand);
    } else if (this.shown !== this.turns.state) this.catchUp();
    else if (this.phase === 'over') {
      this.ended += dt;
      if (this.ended > SHOW_END) this.phase = 'done';
    } else if (this.turns.computer) this.decide();
  }

  private catchUp() {
    const { state } = this.turns;
    this.putDown();
    const next = words(state.slice(this.shown.length).trim());
    const goesOn =
      !this.shown || state.startsWith(`${this.shown} `) ? next[0] : undefined;
    // Far behind (a page that slept), or the chief knows it better.
    if (!goesOn || next.length > 2) return this.setUp(state);
    if (this.hands.busy) return;
    this.shown = add(this.shown, goesOn);
    if (goesOn === 'resign') this.game.resign(this.game.turn);
    else if (goesOn === 'draw') this.game.agreeDraw();
    else {
      const m = moveOf(this.game, goesOn)!;
      if (this.game.turn === this.side) this.put(m);
      else this.reachFor(m);
      return;
    }
    this.finish();
  }

  /** Your time is up: whatever you hold goes back to its square. */
  private putDown() {
    this.computer.cancel();
    this.offers = false;
    if (this.phase === 'promote') super.choose(4);
    if (this.phase === 'resign') this.phase = 'play';
    const held = this.drag?.active ? this.drag.piece : undefined;
    this.drag = undefined;
    if (held?.square !== undefined) this.set.move(held, held.square);
  }

  private setUp(log: string) {
    this.begin(this.side);
    this.game = replay(log)!;
    this.shown = log;
    this.set.setUp(this.game.position, this.side);
    this.marks();
    if (this.game.end) this.finish();
  }

  /** The computer moves for somebody who is not there, or too slow. */
  private decide() {
    const { turns, crew } = this;
    const m = turns.player!;
    const alone = !('id' in m && crew.there(m.id));
    if (this.askedAt !== turns.n) {
      if (this.offered && alone && acceptsDraw(this.question(this.skill)))
        return this.commit(add(this.shown, 'draw'));
      this.askedAt = turns.n;
      this.computer.ask(this.question(this.skill));
    }
    const reply = this.computer.poll();
    if (!reply) return;
    this.askedAt = -1;
    if (moveOf(this.game, reply.move) !== undefined)
      this.commit(add(this.shown, reply.move));
  }

  // ------------------------------------------------------------------- hud

  override get verdict() {
    const { end } = this.game;
    if (!end) return '';
    return this.crew.summary(this.winner, end.reason);
  }
  private get winner(): Team | undefined {
    const winner = this.game.end?.winner;
    if (winner === undefined) return undefined;
    return winner === WHITE ? this.white : other(this.white);
  }

  turnSign(): TurnSign | undefined {
    const { room, crew, game, white, turns } = this;
    if (game.end || !turns.player) return undefined;
    const { teams, picks } = room.match;
    const { team } = crew;
    const ply = game.moves.length;
    const now = moverAt(teams, white, ply, picks),
      then = moverAt(teams, white, ply + 1, picks);
    const moves = (ply % 2 ? other(white) : white) === team;
    const own = ply + (moves ? 2 : 1),
      n = own >> 1;
    const size = teams[team].length;
    return {
      now: does(room.nameOf(now), 'move'),
      next: does(room.nameOf(then), 'move'),
      you: crew.isYou(now) ? 'now' : crew.isYou(then) ? 'next' : undefined,
      ...(crew.watching
        ? {}
        : {
            pick: {
              does: 'moves next for your team',
              who: placeFor(picks, team, 'play', n, n, size),
              size,
              open: true,
              order: { team, role: 'play', from: n, n },
            },
          }),
    };
  }

  override hud(): MiniGameHud {
    const { room, turns, crew, game } = this;
    const base = super.hud();
    const board = base.board!;
    const { player } = turns;
    const over = Boolean(game.end);
    let status = base.status;
    if (!over && this.offered)
      status += this.myTurn
        ? ' · They offer a draw: O takes it, a move says no'
        : ' · A draw is offered';
    if (!over && !turns.yours && player && !crew.watching) {
      const { teams } = room.match;
      const all = teams[0].length * teams[1].length * 2;
      let wait = 1;
      while (
        wait < all &&
        !crew.isYou(
          moverAt(
            teams,
            this.white,
            game.moves.length + wait,
            room.match.picks,
          ),
        )
      )
        wait += 1;
      status += ` · ${wait === 1 ? 'You play next' : `You play in ${wait} moves`}`;
    }
    const check = !over && game.position.inCheck() ? 'Check! ' : '';
    return {
      ...base,
      score:
        over || !player
          ? base.score
          : `${check}${turns.yours ? 'Your turn' : `${room.nameOf(player)} plays`}: ${turns.left} s`,
      status,
      // No hints and nothing back; at the end nobody chooses.
      keys:
        over || crew.watching ? [] : base.keys?.filter(([key]) => key !== 'H'),
      ...(crew.watching ? { help: LOOKS_ON } : {}),
      board: {
        ...board,
        players: board.players.map((p, i) => ({
          ...p,
          name: crew.names(i ? crew.team : other(crew.team)),
        })),
        actions: board.actions
          .filter(({ id }) =>
            crew.watching ? id === 'view' : id !== 'undo' && id !== 'hint',
          )
          .map((a) =>
            a.id === 'draw'
              ? {
                  ...a,
                  label: this.offered ? 'Take the draw' : a.label,
                  on: this.offers,
                }
              : a.id === 'resign'
                ? { ...a, disabled: !this.myTurn }
                : a,
          ),
      },
    };
  }

  override result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const { winner, crew } = this;
    const won = (t: Team) =>
      winner === undefined ? 'draw' : winner === t ? 'won' : 'lost';
    return {
      summary: this.verdict,
      score: {
        a: Number(winner === 0),
        b: Number(winner === 1),
        moves: this.game.moves.length,
      },
      details: crew.details(
        (t) => `${t === this.white ? 'White' : 'Black'}, ${won(t)}`,
      ),
    };
  }

  override dispose() {
    this.unhide();
    for (const r of this.sitters) if (r !== this.rival) r.dispose();
    super.dispose();
  }
}

export const startChess = (ctx: SharedContext) => new SharedChess(ctx);
