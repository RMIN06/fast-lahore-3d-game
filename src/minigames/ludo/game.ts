import * as THREE from 'three';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { TableLight } from '../board/light';
import { Hands } from '../board/motion';
import { hitLevel, Seat as Chair } from '../board/seat';
import { bringTable, makeMat, MAT, release, tableFor } from '../board/table';
import type {
  BoardHud,
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { cellPoint, LUDO, LudoBoard, TOP } from './board';
import type { LudoMark } from './board';
import { DiceTray, still, throwDie, TRAY } from './dice';
import { INK } from './print';
import {
  cellOf,
  chooseToken,
  COLORS,
  HOME,
  isOver,
  legalMoves,
  newLudo,
  placeOf,
  playMove,
  rollDie,
  stillPlaying,
  takeRoll,
  YARD,
} from './rules';
import type { Ludo, LudoMove, Seat } from './rules';
import { TOKEN, Tokens } from './tokens';
import type { Token } from './tokens';

// Ludo at a games table: the player has red, the computer the other colours.

const ME: Seat = 0;
/** Invented table companions, by seat. */
const NAMES = ['You', 'Hina', 'Bilal', 'Sana'];
const PLACES = ['', '1st', '2nd', '3rd', '4th'];
const label = (seat: Seat) => (seat === ME ? 'You' : NAMES[seat]!);

interface Mode {
  players: number;
  tokens?: number;
  out?: number;
}
const MODES: Record<string, Mode> = {
  two: { players: 2 },
  three: { players: 3 },
  four: { players: 4 },
  quick: { players: 2, tokens: 2, out: 1 },
};

type Phase =
  'roll' | 'rolling' | 'choose' | 'walking' | 'pause' | 'over' | 'done';

export class LudoSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly chair: Chair;
  g: Ludo;
  phase: Phase = 'pause';
  fast = false;
  private readonly hands = new Hands();
  private readonly light: TableLight;
  private readonly board: LudoBoard;
  private readonly tokens: Tokens;
  private readonly tray: DiceTray;
  private readonly mat: THREE.Mesh;
  private readonly table?: THREE.Group;
  /** Seconds until `next` runs (short looks at the die, computer players). */
  private wait = 0;
  private next?: () => void;
  private moves: LudoMove[] = [];
  /** Token chosen with the keys, and under the mouse. */
  private chosen?: number;
  private hover?: number;
  private message = '';
  private lastRoll = 0;

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly mode: Mode,
  ) {
    const spot = tableFor(ctx, mode.players > 2 ? 4 : 2);
    this.chair = new Chair(
      ctx,
      spot,
      {
        move: (ray) => this.pointAt(ray),
        press: (ray) => this.click(ray),
        key: (code) => this.key(code),
      },
      new THREE.Vector3(0.1, 0, -0.018),
      0.79,
    );
    this.light = new TableLight(ctx.renderer, {
      x: LUDO.x,
      z: 0,
      half: LUDO.half,
      height: TOP,
      mat: MAT.thick,
    });
    this.mat = makeMat(this.light, [0.02, 0.03, 0.062]);
    this.board = new LudoBoard(this.light);
    this.tokens = new Tokens(this.light, this.hands);
    this.tray = new DiceTray(this.light, (kind, at) =>
      this.sound(
        kind === 'shake' ? 'dice-shake' : 'dice-roll',
        at.clone().add(this.tray.group.position),
        0.8,
      ),
    );
    if (spot.bring) this.table = bringTable();
    this.chair.root.add(
      this.mat,
      this.board.mesh,
      this.tokens.mesh,
      this.tray.group,
      ...(this.table ? [this.table] : []),
    );
    this.g = this.fresh();
    this.chair.reveal();
  }

  private fresh(): Ludo {
    const { players, tokens, out } = this.mode;
    this.g = newLudo(players, Math.floor(this.ctx.random() * players), {
      ...(tokens ? { tokens } : {}),
      ...(out ? { out } : {}),
    });
    this.tokens.setUp(this.g);
    this.moves = [];
    this.chosen = this.hover = undefined;
    this.lastRoll = 0;
    this.message = `Lots were drawn: ${this.mine ? 'you start' : `${label(this.g.turn)} starts`}.`;
    this.after(this.mine ? 0.1 : 1.1, () => this.startTurn());
    return this.g;
  }

  private get mine() {
    return this.g.turn === ME;
  }
  private get pace() {
    return this.fast ? 0.42 : 1;
  }
  private after(seconds: number, next: () => void) {
    this.phase = 'pause';
    this.wait = seconds * this.pace;
    this.next = next;
  }

  // ------------------------------------------------------------ one turn

  private startTurn() {
    this.phase = 'roll';
    this.marks();
    if (!this.mine) this.after(0.35, () => this.roll());
  }

  /** Throw the die for whoever's turn it is. */
  roll() {
    if (this.phase !== 'roll' && !(this.phase === 'pause' && !this.mine))
      return;
    const { random, R } = this.ctx;
    const number = rollDie(random),
      seat = this.g.turn;
    this.phase = 'rolling';
    this.message = this.mine
      ? 'You throw the die…'
      : `${label(seat)} throws the die…`;
    const t = R ? throwDie(R, number, seat, random) : still(number, random);
    this.tray.roll(t, this.fast ? 0.12 : 0.5, () => this.rolled(number));
    this.marks();
  }

  private rolled(number: number) {
    const { g } = this;
    const seat = g.turn;
    this.lastRoll = number;
    const who = label(seat);
    // What the roll allows must be read before it is played.
    const outcome = takeRoll(g, number);
    if (outcome === 'three sixes') {
      this.message = `Third six in a row: ${seat === ME ? 'your' : `${who}’s`} turn is over.`;
      this.after(1.3, () => this.startTurn());
    } else if (outcome === 'no move') {
      this.message = `${who} rolled ${number}: no token can move.`;
      this.after(1, () => this.startTurn());
    } else {
      this.moves = legalMoves(g);
      this.message = `${who} rolled ${number}.`;
      if (seat !== ME) {
        const token = chooseToken(g, this.ctx.random);
        this.after(0.45, () => this.play(token));
      } else if (this.onlyOne())
        this.after(0.45, () => this.play(this.moves[0]!.token));
      else {
        this.message = `You rolled ${number}: choose a token.`;
        this.phase = 'choose';
        this.chosen = this.chair.mouse ? undefined : this.moves[0]!.token;
      }
    }
    this.marks();
  }

  /** Every choice would come to the same thing. */
  private onlyOne() {
    return this.moves.every((m) => m.from === this.moves[0]!.from);
  }

  play(token: number) {
    const { g } = this;
    const m = legalMoves(g).find((x) => x.token === token);
    if (!m) return;
    const seat = g.turn,
      piece = this.tokens.find(seat, token),
      who = label(seat);
    this.phase = 'walking';
    this.moves = [];
    this.chosen = this.hover = undefined;
    this.chair.cursor('');
    const captured = m.captures
      ? this.tokens.find(m.captures.seat, m.captures.token)
      : undefined;
    const done = playMove(g, token);
    this.tokens.tidy(g, piece);
    if (captured) this.hands.carry(captured, { time: 0 }); // stays until it is hit
    this.marks();

    const arrive = () => {
      if (m.to === HOME) this.sound('token-home', piece.at, 0.8);
      if (captured) {
        this.sound('piece-capture', captured.at, 0.8);
        this.hands.carry(captured, {
          to: this.tokens.spot(g, captured.seat, captured.index),
          lift: 0.07,
          time: 0.6 * this.pace,
        });
      }
      const again = done.again
        ? seat === ME
          ? ' Roll again!'
          : ' Another roll.'
        : '';
      this.message = captured
        ? `${who} sent ${captured.seat === ME ? 'you' : label(captured.seat)} back to the yard!${again}`
        : m.to === HOME
          ? `${who} brought a token home!${again}`
          : m.from === YARD
            ? `${who} brought a token into play.${again}`
            : `${who} moved ${m.to - m.from}.${again}`;
      if (done.finished && seat === ME) {
        this.finish();
        return;
      }
      if (isOver(g)) {
        this.finish();
        return;
      }
      if (done.finished)
        this.message = `${who} has all tokens home: ${PLACES[g.finished.length]} place.`;
      this.after(captured || m.to === HOME ? 0.75 : 0.22, () =>
        this.startTurn(),
      );
    };
    this.walk(piece, m, arrive);
  }

  /** Square by square, as a hand taps them; out of the yard in one lift. */
  private walk(piece: Token, m: LudoMove, arrive: () => void) {
    const end = this.tokens.spot(this.g, piece.seat, piece.index);
    const stops: THREE.Vector3[] = [];
    for (let s = Math.max(m.from, YARD) + 1; s < m.to; s += 1)
      stops.push(cellPoint(cellOf(piece.seat, s)));
    stops.push(end);
    const hop = (i: number) => {
      const last = i === stops.length - 1;
      this.hands.carry(piece, {
        to: stops[i]!,
        lift: m.from === YARD ? 0.05 : 0.013,
        time: (m.from === YARD ? 0.42 : 0.17) * this.pace,
        end: () => {
          this.sound('token-step', stops[i]!, last ? 0.7 : 0.45);
          if (last) arrive();
          else hop(i + 1);
        },
      });
    };
    hop(0);
  }

  private finish() {
    this.phase = 'over';
    this.marks();
    const place = placeOf(this.g, ME);
    if (place === 1) playSound('applause', { strength: 0.6 });
    this.message =
      place === 1
        ? `All your tokens are home after ${this.g.rolls} rolls.`
        : `All of ${label(this.g.finished[0]!)}’s tokens are home.`;
  }

  get verdict() {
    const place = placeOf(this.g, ME);
    if (place === 1) return 'You won!';
    return this.g.seats.length === 2
      ? `${label(this.g.seats[1]!)} won`
      : `You came ${PLACES[place]}`;
  }

  // ------------------------------------------------------------ mouse and keys

  private legalToken(t: Token | undefined) {
    return this.phase === 'choose' &&
      t?.seat === ME &&
      this.moves.some((m) => m.token === t.index)
      ? t.index
      : undefined;
  }

  /** A token that can move: under the mouse, or on the cell or goal it points at. */
  private under(ray: THREE.Ray): number | undefined {
    const direct = this.legalToken(this.tokens.pick(ray));
    if (direct !== undefined || this.phase !== 'choose') return direct;
    const p = hitLevel(ray, TOP);
    if (!p) return undefined;
    const near = (at: THREE.Vector3) =>
      Math.hypot(at.x - p[0], at.z - p[1]) < 0.013;
    return this.moves.find(
      (m) => near(this.goal(m)) || near(this.tokens.find(ME, m.token).at),
    )?.token;
  }

  private overTray(ray: THREE.Ray) {
    const p = hitLevel(ray, MAT.thick + 0.008);
    return Boolean(
      p &&
      Math.max(Math.abs(p[0] - TRAY.x), Math.abs(p[1] - TRAY.z)) <
        TRAY.half + TRAY.wide,
    );
  }

  private pointAt(ray: THREE.Ray) {
    this.hover = this.under(ray);
    if (this.hover !== undefined) this.chosen = undefined;
    const die = this.phase === 'roll' && this.mine && this.overTray(ray);
    this.chair.cursor(this.hover !== undefined || die ? 'pointer' : '');
    this.marks();
  }

  private click(ray: THREE.Ray) {
    if (this.phase === 'roll' && this.mine && this.overTray(ray)) this.roll();
    else if (this.phase === 'choose') {
      const token = this.under(ray);
      if (token !== undefined) this.play(token);
    }
  }

  private key(code: string): boolean {
    if (code === 'KeyF') this.act('fast');
    else if (
      code === 'Space' ||
      code === 'Enter' ||
      code === 'KeyE' ||
      code === 'KeyR'
    ) {
      if (this.phase === 'choose' && code !== 'KeyR') {
        if (this.chosen !== undefined) this.play(this.chosen);
        else this.step(1);
      } else if (this.mine && this.phase === 'roll') this.roll();
    } else if (/^Arrow(Right|Up)$|^Key[DW]$/.test(code)) this.step(1);
    else if (/^Arrow(Left|Down)$|^Key[AS]$/.test(code)) this.step(-1);
    else return false;
    return true;
  }

  /** Next token that can move. */
  private step(by: number) {
    if (this.phase !== 'choose') return;
    const n = this.moves.length,
      now = this.moves.findIndex((m) => m.token === this.chosen);
    this.chosen = this.moves[now < 0 ? 0 : (now + by + n) % n]!.token;
    this.hover = undefined;
    this.marks();
  }

  act(id: string) {
    if (id === 'view') this.chair.toggle();
    if (id === 'fast') this.fast = !this.fast;
    if (id === 'roll' && this.mine) this.roll();
  }

  /** Where the token would land. */
  private goal(m: LudoMove) {
    const { tokens } = this.g,
      mine = tokens[ME]!,
      now = mine[m.token]!;
    mine[m.token] = m.to;
    const p = this.tokens.spot(this.g, ME, m.token);
    mine[m.token] = now;
    return p;
  }

  private marks() {
    const list: { mark: LudoMark; at: THREE.Vector3 }[] = [];
    const focus = this.hover ?? this.chosen;
    const add = (kind: LudoMark['kind'], at: THREE.Vector3) =>
      list.push({ mark: { cell: [0, 0], kind }, at });
    if (this.phase === 'choose')
      for (const m of this.moves) {
        add(m.token === focus ? 2 : 1, this.tokens.find(ME, m.token).at);
        if (m.token === focus)
          add(
            m.captures ? 4 : 3,
            cellPoint(m.to === HOME ? [7, 7.9] : cellOf(ME, m.to)),
          );
      }
    this.board.mark(
      list.map((x) => x.mark),
      (m) => list.find((x) => x.mark === m)!.at,
    );
    for (const t of this.tokens.list)
      t.wantGlow =
        this.phase === 'choose' && t.seat === ME && t.index === focus ? 1 : 0;
  }

  // ------------------------------------------------------------ every frame

  update(dt: number) {
    if (!this.chair.root.visible) {
      // Nobody rolls before the table can be seen.
      this.light.update(this.chair.root, []);
      this.chair.update(dt);
      return;
    }
    this.answer();
    if (this.phase === 'pause' && !this.hands.busy) {
      this.wait -= dt;
      if (this.wait <= 0) {
        const { next } = this;
        this.next = undefined;
        next?.();
      }
    }
    const dieMoves = this.tray.update(dt * (this.fast ? 1.7 : 1)),
      moving = this.hands.update(dt);
    this.board.update(dt);
    if (this.tokens.update(dt, moving) || dieMoves) this.light.touch();
    this.light.update(this.chair.root, [
      this.board.mesh,
      this.tokens.mesh,
      ...this.tray.casters,
    ]);
    this.chair.update(dt);
  }

  private answer() {
    for (let i = 0; i < 9; i += 1) {
      if (!this.ctx.input.consume(`choice${(i + 1) as 1}`)) continue;
      if (this.phase === 'over') this.choose(i);
      else if (this.phase === 'choose' && this.moves.some((m) => m.token === i))
        this.play(i);
    }
  }
  /** After the game: again, or leave. */
  choose(i: number) {
    if (this.phase !== 'over') return;
    if (i === 0) this.fresh();
    if (i === 1) this.phase = 'done';
  }

  private sound(id: SoundId, table: THREE.Vector3, strength: number) {
    const at = table.clone().applyMatrix4(this.chair.root.matrixWorld);
    playSound(id, { at: [at.x, at.y, at.z], strength });
  }

  // ------------------------------------------------------------ what the player reads

  hud(): MiniGameHud {
    const { g } = this;
    const score =
      this.phase === 'over'
        ? this.verdict
        : this.mine
          ? this.phase === 'choose'
            ? `${this.lastRoll}: choose a token`
            : this.phase === 'roll'
              ? 'Your roll'
              : 'Your turn'
          : `${label(g.turn)}’s turn`;
    return {
      score,
      status: this.chair.root.visible ? this.message : 'Setting up the table…',
      help: 'Click the tray or press Space to roll, then click a token. Keys: arrows and Enter. Right drag turns the view, wheel zooms. Esc leaves.',
      ...(this.phase === 'over'
        ? {
            question: {
              text: 'Another game?',
              options: ['Play again', 'Leave the table'],
            },
          }
        : {}),
      board: this.panel(),
    };
  }

  private panel(): BoardHud {
    const { g } = this;
    const over = this.phase === 'over' || this.phase === 'done';
    return {
      players: g.seats.map((seat) => {
        const mine = g.tokens[seat]!,
          home = mine.filter((s) => s === HOME).length,
          place = g.finished.indexOf(seat);
        return {
          name: label(seat),
          note:
            place >= 0 ? PLACES[place + 1]! : `${home} of ${mine.length} home`,
          color: INK[COLORS[seat]!],
          active: !over && g.turn === seat,
        };
      }),
      actions: over
        ? []
        : [
            {
              id: 'roll',
              label: 'Roll the die',
              key: 'Space',
              disabled: this.phase !== 'roll' || !this.mine,
            },
            { id: 'fast', label: 'Faster', key: 'F', on: this.fast },
            { id: 'view', label: 'Top view', key: 'C', on: this.chair.above },
          ],
      say: this.message,
      state: `${this.phase}|${COLORS[g.turn]}|${g.roll ?? this.lastRoll}|${g.seats.map((s) => g.tokens[s]!.join(',')).join('/')}`,
    };
  }

  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    const place = placeOf(this.g, ME);
    return {
      summary: this.verdict,
      score: {
        place,
        players: this.g.seats.length,
        rolls: this.g.rolls,
        left: stillPlaying(this.g).length,
      },
    };
  }

  dispose() {
    this.next = undefined;
    this.hands.clear();
    this.board.dispose();
    this.tokens.dispose();
    this.tray.dispose();
    this.mat.removeFromParent();
    this.mat.geometry.dispose();
    (this.mat.material as THREE.Material).dispose();
    if (this.table) release(this.table);
    this.light.dispose();
    this.chair.dispose();
  }
}

export const ludo: MiniGameDef = {
  id: 'ludo',
  title: 'Ludo',
  modes: [
    { id: 'quick', label: 'Quick game' },
    { id: 'two', label: '2 players' },
    { id: 'three', label: '3 players' },
    { id: 'four', label: '4 players' },
  ],
  start: (ctx, mode) => new LudoSession(ctx, MODES[mode] ?? MODES.two!),
};
export { TOKEN };
