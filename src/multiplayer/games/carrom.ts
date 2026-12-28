import { z } from 'zod';
import type { Rival } from '../../minigames/board/rival';
import { CarromSession, PAIR } from '../../minigames/carrom/game';
import { Slide } from '../../minigames/carrom/physics';
import { think } from '../../minigames/carrom/player';
import type { Level, Shot } from '../../minigames/carrom/player';
import { colorOf, COINS, QUEEN } from '../../minigames/carrom/rules';
import type { Side } from '../../minigames/carrom/rules';
import { TOP } from '../../minigames/carrom/set';
import type { MiniGameHud, MiniGameResult, Vec3 } from '../../minigames/types';
import type { SharedContext } from '../contract';
import {
  after,
  boardOf,
  discsOf,
  downOf,
  endOf,
  opening,
  shotSchema,
  stateSchema,
  STROKES,
  strikerAt,
  strokeOf,
} from './carrom-rules';
import type { State, Stroke } from './carrom-rules';
import { does, placeFor } from './order';
import type { TurnSign } from './order';
import { other } from './rally-rules';
import type { Team } from './rally-rules';
import { chosen } from './setup/others';
import { Crew, LOOKS_ON, Table } from './table';

// Carrom for two teams at one table, one board. Everybody sits on the side of
// his team and sees every stroke; partners take turns whenever the turn comes
// back to their team.

/** Seconds for one stroke, when the leader has chosen nothing else. */
export const STROKE_S = 30;
const LEVELS: readonly Level[] = ['easy', 'medium', 'hard'];
/** The end stays on the board so long (s). */
const SHOW_END = 4;
/** The striker of a friend stands ready so long before it flies (s). */
const READY = 0.75;
/** How often the others see the aim move (s). */
const AIM = 0.15;

export const carromEvent = z.discriminatedUnion('k', [
  z.strictObject({
    k: z.literal('carrom'),
    n: z.number().int().min(0).max(STROKES),
    s: stateSchema,
  }),
  z.strictObject({
    k: z.literal('aim'),
    n: z.number().int().min(0).max(STROKES),
    shot: shotSchema,
  }),
]);

export class SharedCarrom extends CarromSession {
  readonly crew: Crew;
  readonly turns: Table<State>;
  /** The board on this screen: this state, or on its way to it. */
  private seen: State;
  private seenN = 0;
  /** Visits before the stroke that runs: they say who plays it. */
  private visits: State['visits'] = [0, 0];
  /** The stroke that runs, with its end. */
  private stroke: Stroke | undefined;
  private readonly sitters: Rival[];
  private aimed: Shot | undefined;
  private told = '';
  private nextAim = 0;
  private ended = 0;
  private readonly unhide: () => void;

  constructor(readonly room: SharedContext) {
    const crew = new Crew(room);
    const across = room.match.teams[other(crew.team)];
    const names = across.map((_, i) =>
      i ? `across ${i}` : PAIR[crew.team]!.id,
    );
    let seat: Vec3 = [0, 0, 0];
    super(
      {
        ...room,
        player: { ...room.player, teleport: (at) => void (seat = at) },
        cast: (id) => {
          const m = across[names.indexOf(id)];
          return m && room.lookOf(m);
        },
      },
      undefined,
    );
    this.crew = crew;
    this.turns = new Table(crew, opening(room.match.seed), {
      limit: chosen(room, 'carrom', 'stroke'),
      player: (s) =>
        s.over
          ? undefined
          : strikerAt(room.match.teams, s.turn, s.visits, room.match.picks),
      wrap: ({ n, s }) => ({ k: 'carrom', n, s }),
    });
    this.seen = this.turns.state;
    this.sitters = names.map((id, i) =>
      i ? this.sit({ ...PAIR[crew.team]!, id }, crew.team) : this.across,
    );
    for (const r of this.sitters.slice(1)) {
      r.athlete.root.visible = false;
      this.casters.push(...r.shadows);
    }
    // The body waits behind the stool of the own team, out of the picture.
    if (crew.team) {
      const { x, z: far } = this.chair.root.position;
      seat = [2 * x - seat[0], seat[1], 2 * far - seat[2]];
      room.player.setYaw(this.chair.root.rotation.y + Math.PI);
    }
    room.player.teleport(seat);
    this.unhide = crew.hide();
    this.chair.swap(this.far, true);
    this.lay();
    room.onEvent((id, raw) => {
      if (!crew.hear(id)) return;
      const parsed = carromEvent.safeParse(raw);
      if (!parsed.success) return;
      const e = parsed.data;
      if (e.k === 'carrom') return this.turns.hear(id, e);
      const m = this.turns.player;
      if (e.n === this.turns.n && m && 'id' in m && m.id === id)
        this.aimed = e.shot;
    });
  }

  /** The one who sits on the other side of the table from you. */
  private get across(): Rival {
    return this.rivals[this.crew.team]!;
  }
  // The game for one asks these while it is being made, before there is a crew.
  protected override get far() {
    return (this.crew as Crew | undefined)?.team === 1;
  }
  protected override get mine() {
    const turns = this.turns as Table<State> | undefined;
    return !turns || (turns.state === this.seen && turns.yours);
  }
  protected override name(s: Side): string {
    if (!(this.crew as Crew | undefined)) return super.name(s);
    return this.room.nameOf(
      strikerAt(this.room.match.teams, s, this.visits, this.room.match.picks),
    );
  }

  // --------------------------------------------------------------- the board

  /** Lays the coins as they are said to lie. */
  private lay() {
    const { state, n } = this.turns;
    this.seen = state;
    this.seenN = n;
    this.stroke = this.planned = undefined;
    this.visits = state.visits;
    this.board = boardOf(state);
    this.hands.clear();
    this.put();
    this.message = n
      ? ''
      : `${this.name(state.white)} ${this.name(state.white) === 'You' ? 'have white and break' : 'has white and breaks'}.`;
    this.phase = 'collect';
    this.collect({ again: false, back: [], own: 0, theirs: 0 });
  }
  /** The coins on the board, exactly where the state has them. */
  private put() {
    this.discs = discsOf(this.seen);
    this.slide = new Slide(this.discs);
    for (const c of COINS) {
      const d = this.discs[c]!,
        p = this.set.pieces.get(c)!;
      p.visible = true;
      if (!d.out) p.at.set(d.x, TOP, d.z);
    }
  }

  protected override startTurn(message: string) {
    if (!(this.turns as Table<State> | undefined))
      return super.startTurn(message);
    this.visits = this.seen.visits;
    this.aimed = undefined;
    this.put();
    if (this.seen.over) this.phase = 'over';
    else super.startTurn(message);
  }

  /** A stroke that somebody else has made: seen here from the start. */
  private watch(stroke: Stroke) {
    this.seen = this.turns.state;
    this.seenN = this.turns.n;
    this.stroke = this.planned = stroke;
    this.grabbed = false;
    this.phase = 'show';
    this.wait = READY;
    this.flick(READY);
  }

  /** The striker flies: by your hand, by the computer, or as a friend has shot it. */
  protected override shoot(s: Shot) {
    if (!this.stroke) {
      if (this.turns.state !== this.seen) {
        // Your time was up in this very moment.
        this.phase = 'think';
        return;
      }
      this.stroke = strokeOf(this.seen, s);
      this.turns.commit(after(this.seen, this.stroke, this.seenN + 1));
      this.seen = this.turns.state;
      this.seenN = this.turns.n;
    }
    super.shoot(s);
  }

  /** Everything lies still: as it was said, not as it was counted here. */
  protected override settled() {
    const { stroke } = this;
    if (stroke) {
      this.fell = [...stroke.fell];
      this.lost = stroke.lost;
      this.touched = stroke.touched;
      for (const c of COINS) {
        const d = this.discs[c]!;
        if (this.fell.includes(c)) d.out = true;
        else if (!this.out(c)) {
          [d.x, d.z] = stroke.rest[c - 1]!;
          d.out = false;
          this.set.pieces.get(c)!.at.set(d.x, TOP, d.z);
        }
      }
    }
    super.settled();
    this.stroke = undefined;
  }
  /** Down since an earlier stroke. */
  private out(c: number) {
    const { down, queen } = this.board;
    return c === QUEEN
      ? queen.state !== 'board'
      : down.some((list) => list.includes(c));
  }

  // ------------------------------------------------------------ every frame

  override update(dt: number) {
    if (this.phase === 'done') return;
    this.crew.time += dt;
    this.turns.update();
    this.follows(dt);
    super.update(dt);
    this.tellAim();
    this.change();
  }

  /** What the others did meanwhile, and whose time is up. */
  private follows(dt: number) {
    const { turns, phase } = this;
    if (phase === 'slide' || phase === 'collect' || this.stroke) return;
    if (turns.state !== this.seen) {
      const { last } = turns.state;
      if (turns.n === this.seenN + 1 && last && phase !== 'over')
        this.watch(last);
      else this.lay();
    } else if (phase === 'over') {
      this.ended += dt;
      if (this.ended > SHOW_END) this.phase = 'done';
    } else if ((phase === 'aim' || phase === 'charge') && turns.computer) {
      this.grabbed = false;
      this.planned = undefined;
      this.wait = 0;
      const level = LEVELS[chosen(this.room, 'carrom', 'level')]!;
      this.thinking = think(this.board, this.discs, level, this.ctx.random);
      this.phase = 'think';
    }
  }

  /** In place of the computer's turn: a friend aims, or the computer for him. */
  protected override ponder(dt: number) {
    if (this.turns.computer) return super.ponder(dt);
    const { aimed, shot } = this;
    if (!aimed) return;
    const k = 1 - Math.exp(-dt * 12);
    shot.x += (aimed.x - shot.x) * k;
    shot.angle += (aimed.angle - shot.angle) * k;
    shot.power += (aimed.power - shot.power) * k;
  }

  private tellAim() {
    const { crew, shot, phase } = this;
    if ((phase !== 'aim' && phase !== 'charge') || crew.time < this.nextAim)
      return;
    this.nextAim = crew.time + AIM;
    const text = `${this.seenN} ${shot.x} ${shot.angle} ${shot.power}`;
    if (text === this.told) return;
    this.told = text;
    crew.send({ k: 'aim', n: this.seenN, shot: { ...shot } });
  }

  // ----------------------------------------------------------------- people

  /** Whoever of the other team plays, or played last, sits across. */
  private change() {
    const { across, crew, sitters } = this;
    const team = other(crew.team);
    const next = sitters[this.visits[team] % sitters.length]!;
    across.thinking = this.phase === 'think' && this.board.turn === team;
    if (next === across || across.moving) return;
    across.athlete.root.visible = false;
    this.rivals[crew.team] = next;
  }

  protected override flick(wait: number) {
    this.flicked = -9;
    // A partner sits where you sit: his hand is not in the picture.
    if (this.board.turn === this.crew.team) return;
    this.across.drop();
    this.across.take(this.finger, wait - 0.4, wait + 0.32);
  }

  // ------------------------------------------------------------------- hud

  /** One board is the match. */
  override choose() {
    // Nothing to choose.
  }

  protected override get headline(): string {
    const { turns, seen, crew, phase } = this;
    if (phase === 'over' || phase === 'done')
      return crew.summary(seen.over?.winner, endOf(seen));
    if (phase === 'charge') return super.headline;
    const who = this.name(this.board.turn);
    if (this.stroke || phase === 'collect')
      return who === 'You' ? 'You play' : `${who} plays`;
    return `${who === 'You' ? 'Your turn' : `${who} plays`}: ${turns.left} s`;
  }

  turnSign(): TurnSign | undefined {
    const { turns, crew, room } = this;
    const { state, player } = turns;
    if (state.over || !player) return undefined;
    const { teams, picks } = room.match;
    const { team } = crew;
    const moves = state.turn === team;
    // Whoever sinks a coin goes on; else it is the other team.
    const then = strikerAt(teams, other(state.turn), state.visits, picks);
    const n = state.visits[team] + (moves ? 1 : 0);
    const size = teams[team].length;
    return {
      now: does(room.nameOf(player), 'play'),
      next: `${does(room.nameOf(then), 'play')} when no coin goes down`,
      you: crew.isYou(player) ? 'now' : crew.isYou(then) ? 'next' : undefined,
      ...(crew.watching
        ? {}
        : {
            pick: {
              does: 'plays next for your team',
              who: placeFor(picks, team, 'play', n, n, size),
              size,
              open: true,
              order: { team, role: 'play', from: n, n },
            },
          }),
    };
  }

  override hud(): MiniGameHud {
    const { crew } = this;
    const base = super.hud();
    delete base.question;
    const board = base.board!;
    return {
      ...base,
      // At the end nobody chooses the next board.
      keys: this.phase === 'over' || crew.watching ? [] : base.keys,
      ...(crew.watching ? { help: LOOKS_ON } : {}),
      board: {
        ...board,
        players: board.players.map((p, i) => ({
          ...p,
          name: crew.names(i as Team),
          // One board only: no points of a longer match.
          note: p.note.replace(/ · \d+ pts$/, ''),
        })),
      },
    };
  }

  override result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const { seen, crew } = this;
    const board = boardOf(seen);
    return {
      summary: this.headline,
      score: { a: downOf(board, 0), b: downOf(board, 1), strokes: this.seenN },
      details: crew.details((t) => {
        const queen = board.queen.state === 'covered' && board.queen.by === t;
        const won = seen.over?.winner;
        return `${colorOf(board, t)}, ${board.down[t].length} of 9 coins down${queen ? ' and the queen' : ''}, ${won === undefined ? 'draw' : won === t ? 'won' : 'lost'}`;
      }),
    };
  }

  override dispose() {
    this.unhide();
    for (const r of this.sitters) if (!this.rivals.includes(r)) r.dispose();
    super.dispose();
  }
}

export const startCarrom = (ctx: SharedContext) => new SharedCarrom(ctx);
