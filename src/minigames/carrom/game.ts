import * as THREE from 'three';
import { impactStrength, playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { Friends } from '../board/friends';
import type { Spot as Stool } from '../board/friends';
import { TableLight } from '../board/light';
import { Hands } from '../board/motion';
import { Puffs, Steam } from '../board/puffs';
import { keepClear, Rival, sitterOf } from '../board/rival';
import type { RivalLook } from '../board/rival';
import { hitLevel, Seat } from '../board/seat';
import { bringTable, release, tableFor } from '../board/table';
import { powderTin, teaGlass, thingsMesh, tray } from '../board/things';
import { Players } from '../sports/players';
import type {
  BoardHud,
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';
import { Banner } from '../board/ending';
import { aimLine, coinRun } from './aim';
import { BOARD, POCKETS, resting, Slide } from './physics';
import type { Disc, Hit } from './physics';
import { launch, think } from './player';
import type { Level, Shot } from './player';
import {
  addPoints,
  BASE,
  baseZ,
  blocked,
  colorOf,
  judge,
  leftOf,
  MATCH,
  mayTakeQueen,
  newBoard,
  onBase,
  other,
  ownerOf,
  placeBack,
  QUEEN,
  setUp,
  STRIKER,
} from './rules';
import type { Board, Outcome, Side } from './rules';
import { CarromSet, RAIL, TOP } from './set';

// Carrom at the games table: against the computer, or two players who take
// turns at one computer. Aim with the mouse or finely with the keys.

type Phase =
  'aim' | 'charge' | 'slide' | 'collect' | 'think' | 'show' | 'over' | 'done';

/** Invented opponents. */
const RIVAL: Record<Level, RivalLook> = {
  easy: { id: 'Hamza', body: 'male', shirt: '#b5563c', person: 'student_m1' },
  medium: {
    id: 'Areeba',
    body: 'female',
    shirt: '#7a4f8c',
    person: 'student_f1',
  },
  hard: {
    id: 'Ustad Rafiq',
    body: 'male',
    shirt: '#6d5c46',
    person: 'teacher',
  },
};
/** Two who play at one computer see each other across the board. */
export const PAIR: readonly RivalLook[] = [
  { id: 'Player 2', body: 'male', shirt: '#2f6f9a', person: 'student_m4' },
  { id: 'Player 1', body: 'male', shirt: '#9a7a2f', person: 'student_m2' },
];
/** Where friends may sit and watch, best places first (table frame). */
const STOOLS: readonly Stool[] = [
  [-0.95, -0.6],
  [0.66, -1.2],
  [0.98, -0.66],
  [-0.62, -1.26],
  [-1.08, 0.1],
];
/** A stool with tea stands here if the room has space. */
const TEA: Stool = [0.69, 0.04];
/** The tin stands on the rail where no coins are laid down. */
const TIN = { x: 0.3955, z: -0.24 };
/** The finger is behind the striker, and goes this far when it flicks (m). */
const BEHIND = 0.034,
  FLICK = 0.05;
const INK = { white: '#e8d3a4', black: '#26221f' };
const LIMIT = 1.5;
const AIMING = new Set([
  'KeyA',
  'KeyD',
  'KeyW',
  'KeyS',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
]);

export class CarromSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly chair: Seat;
  board: Board;
  discs: Disc[] = [];
  score: [number, number] = [0, 0];
  phase: Phase = 'aim';
  /** The stroke being prepared. */
  shot: Shot = { x: 0, angle: 0, power: 0.5 };
  private boards = 0;
  protected slide!: Slide;
  protected readonly hands = new Hands();
  private readonly light: TableLight;
  protected readonly set: CarromSet;
  private readonly table?: THREE.Group;
  private readonly names: [string, string];
  protected thinking?: ReturnType<typeof think>;
  protected planned?: Shot;
  protected wait = 0;
  protected message = '';
  protected grabbed = false;
  private charge = 0;
  private readonly held = new Set<string>();
  /** What happened in the running stroke. */
  protected fell: number[] = [];
  protected lost = false;
  protected touched = false;
  private readonly loud = { coin: 0, cushion: 0 };
  private readonly where = new THREE.Vector3();
  private strokes = 0;
  /** The big words over the board: a foul, the queen, who has won. */
  readonly banner = new Banner();
  private overFor = 0;
  /** Who sits across; with two players the first one is on the near side. */
  readonly rivals: Rival[];
  readonly friends: Friends;
  private readonly players = new Players();
  private readonly undoCrowd: () => void;
  private readonly things: THREE.Mesh;
  private readonly tea?: THREE.Mesh;
  private readonly steam?: Steam;
  private readonly puffs = new Puffs(28, '#efece4', 0.9);
  protected readonly casters: THREE.Mesh[];
  private readonly focus = new THREE.Vector3();
  /** Seconds since the other one flicked. */
  protected flicked = 9;

  constructor(
    protected readonly ctx: MiniGameContext,
    /** Undefined: two players. */
    private readonly level: Level | undefined,
  ) {
    // The table it was started at; the room's last one when nobody says.
    const table =
      ctx.tables?.find(
        ({ position: [x, , z] }) =>
          ctx.spot &&
          Math.hypot(x - ctx.spot.position[0], z - ctx.spot.position[2]) < 0.1,
      ) ?? ctx.tables?.at(-1);
    const spot = tableFor(
      { venue: ctx.venue, tables: table ? [table] : [] },
      2,
    );
    this.names = level ? ['You', RIVAL[level].id] : ['Player 1', 'Player 2'];
    this.chair = new Seat(
      ctx,
      spot,
      {
        move: (ray) => this.point(ray),
        press: (ray) => this.press(ray),
        release: () => this.letGo(),
        key: (code) => this.key(code),
      },
      new THREE.Vector3(0.15, 0, 0.015),
      { far: 1.12, pitch: 0.8, tilt: 0.17, fov: 59 },
    );
    this.light = new TableLight(ctx.renderer, {
      x: 0,
      z: 0,
      half: BOARD.half,
      height: TOP,
      mat: 0,
    });
    this.set = new CarromSet(this.light);
    if (spot.bring) this.table = bringTable();
    this.chair.root.add(this.set.group, ...(this.table ? [this.table] : []));
    const [x, y, z] = spot.top;
    this.undoCrowd = keepClear(x, y, z);
    this.rivals = (level ? [RIVAL[level]] : PAIR).map((look, i) =>
      this.sit(look, i),
    );
    this.friends = new Friends(
      ctx,
      this.chair.root,
      STOOLS,
      3,
      level ? RIVAL[level] : PAIR[0]!,
      TEA,
    );
    this.things = thingsMesh(this.light, [
      powderTin().translate(TIN.x, RAIL, TIN.z),
    ]);
    this.chair.root.add(this.things, this.puffs.points);
    if (this.friends.beside) {
      const [tx, ty, tz] = this.friends.beside,
        glasses = [
          [-0.05, -0.045],
          [0.056, -0.03],
          [-0.004, 0.058],
        ] as const;
      this.tea = thingsMesh(undefined, [
        tray().translate(tx, ty, tz),
        ...glasses.map(([gx, gz], i) =>
          teaGlass(0.84 - i * 0.13).translate(tx + gx, ty + 0.0014, tz + gz),
        ),
      ]);
      this.tea.castShadow = this.tea.receiveShadow = true;
      this.steam = new Steam(
        glasses.map(([gx, gz]) => [tx + gx, ty + 0.07, tz + gz, 0.028]),
      );
      this.chair.root.add(this.tea, this.steam.puffs.points);
    }
    this.casters = [
      ...this.set.casters,
      this.things,
      ...this.rivals.flatMap((r) => r.shadows),
    ];
    if (typeof window !== 'undefined') {
      ctx.listen(window, 'keydown', (e) => {
        if (AIMING.has(e.code) || e.code.startsWith('Shift'))
          this.held.add(e.code);
      });
      ctx.listen(window, 'keyup', (e) => {
        this.held.delete(e.code);
        if (e.code === 'Space' && this.phase === 'charge' && this.byKey)
          this.letGo();
      });
      ctx.listen(window, 'blur', () => this.held.clear());
    }
    const first: Side = ctx.random() < 0.5 ? 0 : 1;
    this.board = this.fresh(first);
    this.chair.reveal((renderer, start) => this.set.draw(renderer, start));
  }

  /** Somebody on a stool: 0 across the table, 1 on the near side. */
  protected sit(look: RivalLook, i: number) {
    return new Rival(
      this.players,
      sitterOf(this.ctx, look),
      this.chair.root,
      {
        left: [0.17, RAIL + 0.022, -0.415],
        right: [-0.15, RAIL + 0.02, -0.415],
      },
      i ? 1 : -1,
    );
  }

  /** The turning screen has two sides only when two people play. */
  protected get far() {
    return !this.level && this.board.turn === 1;
  }
  protected get mine() {
    return !this.level || this.board.turn === 0;
  }
  /** Right on the screen is this way along x. */
  private get right() {
    return this.far ? -1 : 1;
  }
  protected name(s: Side): string {
    return this.names[s];
  }

  private fresh(white: Side): Board {
    this.banner.hide();
    this.board = newBoard(white);
    this.discs = setUp((this.ctx.random() * Math.PI) / 3);
    this.slide = new Slide(this.discs);
    this.hands.clear();
    this.set.powder.dust(this.ctx.random);
    this.boards += 1;
    for (const d of this.discs) {
      const p = this.set.pieces.get(d.id)!;
      p.at.set(d.x, TOP, d.z);
      p.turn = d.turn;
      p.wantGlow = 0;
      p.visible = !d.out;
    }
    this.startTurn(
      `${this.name(white)} ${this.name(white) === 'You' ? 'have' : 'has'} white and break${this.name(white) === 'You' ? '' : 's'}.`,
    );
    this.light.touch();
    return this.board;
  }

  // ------------------------------------------------------------ one turn

  protected startTurn(message: string) {
    this.message = message;
    this.fell = [];
    this.lost = this.touched = false;
    this.charge = 0;
    this.grabbed = false;
    this.chair.swap(this.far, this.boards === 1 && this.strokes === 0);
    const x = this.freePlace(this.shot.x);
    this.shot = { x, angle: 0, power: this.board.breaking ? 0.85 : 0.5 };
    this.putStriker(true);
    if (this.mine) this.phase = 'aim';
    else {
      this.phase = 'think';
      this.wait = 0.5;
      this.thinking = think(
        this.board,
        this.discs,
        this.level ?? 'medium',
        this.ctx.random,
      );
    }
  }

  /** A place on the base line where no coin lies. */
  private freePlace(x: number) {
    const z = baseZ(this.board.turn);
    for (let i = 0; i < 80; i += 1) {
      const at = onBase(x + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.006);
      if (!blocked(this.discs, at, z)) return at;
    }
    return 0;
  }

  private get bad() {
    return blocked(this.discs, this.shot.x, baseZ(this.board.turn));
  }

  private putStriker(show: boolean) {
    const p = this.set.pieces.get(STRIKER)!;
    p.visible = show;
    p.at.set(this.shot.x, TOP, baseZ(this.board.turn));
    this.light.touch();
  }

  protected shoot(s: Shot) {
    const d = this.discs[STRIKER]!;
    d.out = false;
    d.x = s.x;
    d.z = baseZ(this.board.turn);
    d.spin = 0;
    [d.vx, d.vz] = launch(this.board.turn, s);
    this.strokes += 1;
    this.phase = 'slide';
    this.message = '';
    for (const p of this.set.pieces.values()) p.wantGlow = 0;
    this.sound('carrom-flick', d.x, d.z, 0.35 + 0.65 * s.power);
    this.flicked = 0;
    this.cloud(d.x, d.z, d.vx, d.vz, 0.35 + 0.65 * s.power);
  }

  /** Powder flies up behind the striker and where discs hit hard. */
  private cloud(x: number, z: number, vx: number, vz: number, hard: number) {
    const fast = Math.hypot(vx, vz) || 1,
      n = Math.round(3 + 5 * hard);
    for (let i = 0; i < n; i += 1) {
      const side = Math.sin(i * 2.4 + x * 50),
        on = (i / n) * 0.05;
      this.puffs.emit({
        x: x + (vx / fast) * on + (vz / fast) * side * 0.014,
        y: TOP + 0.004,
        z: z + (vz / fast) * on - (vx / fast) * side * 0.014,
        vx: (vx / fast) * 0.1 * hard + (vz / fast) * side * 0.09,
        vy: 0.05 + 0.05 * hard,
        vz: (vz / fast) * 0.1 * hard - (vx / fast) * side * 0.09,
        life: 0.55 + 0.4 * hard,
        from: 0.018,
        to: 0.05 + 0.05 * hard,
        thick: 0.3 + 0.45 * hard,
      });
    }
  }

  private readonly heard = (h: Hit) => {
    if (h.kind === 'coin') {
      this.touched = true;
      this.loud.coin = Math.max(this.loud.coin, h.speed);
      this.where.set(h.x, TOP, h.z);
    } else if (h.kind === 'cushion') {
      this.loud.cushion = Math.max(this.loud.cushion, h.speed);
      this.where.set(h.x, TOP, h.z);
    } else {
      if (h.a === STRIKER) this.lost = true;
      else this.fell.push(h.a);
      this.sound('carrom-pocket', h.x, h.z, 0.5 + Math.min(0.5, h.speed / 3));
      const p = this.set.pieces.get(h.a)!,
        n = this.discs.filter(
          (d) => d.out && Math.hypot(d.x - h.x, d.z - h.z) < 0.03,
        ).length;
      this.hands.carry(p, {
        to: new THREE.Vector3(
          h.x,
          TOP - 0.033 + Math.min(3, n - 1) * 0.0083,
          h.z,
        ),
        time: 0.16,
        ease: (t) => t * t,
      });
    }
  };

  protected settled() {
    const { board } = this;
    const me = board.turn;
    const queenWas = board.queen.state;
    const outcome = judge(board, {
      fell: this.fell,
      striker: this.lost,
      touched: this.touched,
    });
    this.phase = 'collect';
    this.collect(outcome);
    this.feel(me, outcome);
    if (board.over) {
      this.score = addPoints(this.score, board);
      if (board.over.winner === 0 || !this.level)
        playSound('applause', { strength: 0.5 });
      this.message = this.verdict(me);
      this.announce();
      return;
    }
    if (outcome.queen === 'covered') playSound('your-turn', { strength: 0.6 });
    this.message = this.tell(me, outcome, queenWas === 'open');
    this.shout(me, outcome);
  }

  /** What was special about the stroke, for a moment. */
  private shout(me: Side, o: Outcome) {
    const who = this.name(me),
      good = this.level ? me === 0 : true;
    const title = o.foul
      ? 'Foul'
      : o.queen === 'covered'
        ? 'Queen won'
        : o.queen === 'taken'
          ? 'Queen! Cover her'
          : o.queen === 'returned'
            ? 'Queen goes back'
            : o.own > 1
              ? `${o.own} coins!`
              : undefined;
    if (title)
      this.banner.show({
        mood: o.foul || !good ? 'lose' : 'win',
        title,
        line: who === 'You' ? 'You' : who,
        seconds: 1.8,
      });
  }

  /** The board is over: who won, and how to go on. */
  private announce() {
    const { winner } = this.board.over!,
      [a, b] = this.score;
    this.overFor = 0;
    this.banner.show({
      mood: this.level && winner !== 0 ? 'lose' : 'win',
      title: this.headline,
      line: this.matchOver
        ? `Match ${a} : ${b}`
        : `${a} : ${b}, first to ${MATCH} wins the match`,
      keys: [
        ['Enter', this.matchOver ? 'new match' : 'next board'],
        ['2', 'leave the table'],
      ],
    });
  }

  /** What the others think of this stroke. */
  private feel(me: Side, o: Outcome) {
    const { watchers } = this.friends,
      [across] = this.rivals,
      mine = me === 0;
    if (this.board.over) {
      const { winner } = this.board.over;
      watchers.react(winner, true);
      if (winner === 0) across!.shake();
      else across!.nod();
    } else if (o.foul) {
      watchers.gasp();
      if (!mine) across!.shake();
    } else if (o.own || o.queen === 'covered') {
      watchers.react(me, o.own > 1 || o.queen === 'covered');
      if (mine) across!.nod();
      else across!.lookUp(1.2);
    } else if (mine) across!.lookUp(0.9);
  }

  /** Hands take what fell out of the pockets, and put back what is owed. */
  protected collect(o: Outcome) {
    const striker = this.discs[STRIKER]!;
    striker.out = true;
    this.set.pieces.get(STRIKER)!.visible = false;
    let delay = 0.12;
    const carry = (id: number, to: THREE.Vector3, sound: SoundId) => {
      const p = this.set.pieces.get(id)!;
      this.hands.carry(p, {
        to,
        time: 0.42,
        delay,
        lift: 0.05,
        end: () => this.sound(sound, to.x, to.z, 0.5),
      });
      delay += 0.13;
    };
    for (const id of o.back) {
      const [x, z] = placeBack(this.discs);
      const d = this.discs[id]!;
      Object.assign(d, { x, z, vx: 0, vz: 0, spin: 0, out: false });
      carry(id, new THREE.Vector3(x, TOP, z), 'piece-place');
    }
    // Everything that stays down lies in order on the rails.
    for (const side of [0, 1] as const)
      this.board.down[side].forEach((id, i) => this.rail(id, side, i, carry));
    const { by, state } = this.board.queen;
    if (by !== undefined && state !== 'board') this.rail(QUEEN, by, 9.4, carry);
  }
  private rail(
    id: number,
    side: Side,
    i: number,
    carry: (id: number, to: THREE.Vector3, sound: SoundId) => void,
  ) {
    const s = side === 0 ? 1 : -1;
    const to = new THREE.Vector3(s * 0.3955, RAIL, s * (0.335 - i * 0.0335));
    if (this.set.pieces.get(id)!.at.distanceTo(to) > 0.001)
      carry(id, to, 'carrom-place');
  }

  private tell(me: Side, o: Outcome, wasOpen: boolean): string {
    const who = this.name(me),
      you = who === 'You',
      next = this.name(this.board.turn);
    const turn = o.again
      ? you
        ? ' Play on.'
        : ` ${who} plays on.`
      : next === 'You'
        ? ' Your turn.'
        : ` ${next}’s turn.`;
    if (o.retry) return 'No coin was touched. Try the break again.';
    if (o.foul)
      return `Foul: the striker fell in. ${
        o.back.some((id) => id !== QUEEN)
          ? `${you ? 'You give' : `${who} gives`} back ${o.back.filter((id) => id !== QUEEN).length}.`
          : `${you ? 'You owe' : `${who} owes`} a coin.`
      }${turn}`;
    if (o.queen === 'covered')
      return `The queen is covered: she belongs to ${you ? 'you' : who}.${turn}`;
    if (o.queen === 'taken')
      return you
        ? 'The queen! Cover her now: pocket one of your own coins.'
        : `${who} has the queen and must cover her now.`;
    if (o.queen === 'returned')
      return wasOpen
        ? `The queen was not covered and goes back.${turn}`
        : `Pocket one of your own coins before the queen. She goes back.${turn}`;
    if (o.own)
      return `${o.own > 1 ? `${o.own} coins` : 'A coin'} for ${you ? 'you' : who}.${turn}`;
    if (o.theirs)
      return `That was ${this.board.turn === me ? 'the other' : next === 'You' ? 'your' : `${next}’s`} coin.${turn}`;
    return turn.trim();
  }

  private verdict(me: Side) {
    const { winner, points, why } = this.board.over!;
    const who = this.name(winner),
      p = `${points} point${points === 1 ? '' : 's'}`;
    if (why === 'early')
      return `${this.name(me)} cleared the coins before the queen was won, and that loses the board. ${who} get${who === 'You' ? '' : 's'} ${p}.`;
    return `${who} cleared the board: ${p}.`;
  }

  // ------------------------------------------------------------ mouse and keys

  private byKey = false;

  private point(ray: THREE.Ray) {
    if (!this.mine || (this.phase !== 'aim' && this.phase !== 'charge')) return;
    const p = hitLevel(ray, TOP);
    if (!p) return;
    const base = baseZ(this.board.turn),
      ahead = (base - p[1]) * Math.sign(base);
    if (this.grabbed) this.shot.x = onBase(p[0]);
    else {
      const dx = p[0] - this.shot.x;
      if (ahead > 0.012 && Math.hypot(dx, ahead) > 0.045)
        this.shot.angle = Math.max(
          -LIMIT,
          Math.min(LIMIT, Math.atan2(dx, ahead)),
        );
      this.chair.cursor(this.overLine(p) ? 'grabbing' : '');
    }
  }
  /** On the base line: here one takes hold of the striker. */
  private overLine(p: readonly [number, number]) {
    return (
      Math.abs(p[1] - baseZ(this.board.turn)) < 0.032 &&
      Math.abs(p[0]) < BASE.circle + 0.04
    );
  }
  private press(ray: THREE.Ray) {
    if (this.phase !== 'aim' || !this.mine) return;
    const p = hitLevel(ray, TOP);
    if (!p || Math.max(Math.abs(p[0]), Math.abs(p[1])) > 0.5) return;
    if (this.overLine(p)) {
      this.grabbed = true;
      this.shot.x = onBase(p[0]);
      return;
    }
    this.point(ray);
    this.startCharge(false);
  }
  private startCharge(byKey: boolean) {
    if (this.bad) {
      this.message = 'A coin lies there. Move the striker first.';
      playSound('ui-error', { strength: 0.4 });
      return;
    }
    this.byKey = byKey;
    this.charge = 0;
    this.phase = 'charge';
  }
  /** Button or key let go: the striker flies. */
  letGo() {
    if (this.grabbed) {
      this.grabbed = false;
      return;
    }
    if (this.phase !== 'charge') return;
    this.shoot(this.shot);
  }

  private key(code: string): boolean {
    if (AIMING.has(code) || code.startsWith('Shift')) return true;
    // On at once; not by the press that was still meant for the last stroke.
    if (code === 'Enter' && this.phase === 'over') {
      if (this.overFor > 1.2) this.choose(0);
      return true;
    }
    if (code === 'Enter') {
      // Exactly the power the bar shows.
      if (this.phase === 'aim' && this.mine) {
        this.startCharge(true);
        if ((this.phase as Phase) === 'charge') this.letGo();
      }
    } else if (code === 'Space') {
      if (this.phase === 'aim' && this.mine) this.startCharge(true);
    } else return false;
    return true;
  }

  private steer(dt: number) {
    const on = (a: string, b?: string) =>
      Number(this.held.has(a) || (b !== undefined && this.held.has(b)));
    const slow = on('ShiftLeft', 'ShiftRight') ? 0.15 : 1;
    const side = on('KeyD') - on('KeyA'),
      turn = on('ArrowRight') - on('ArrowLeft'),
      more = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    if (side) {
      const step = side * this.right * 0.24 * slow * dt,
        x = this.shot.x + step;
      const at = onBase(x);
      // Over the gap before the circle in one go.
      this.shot.x =
        Math.sign(at - this.shot.x) === -Math.sign(step) || at === this.shot.x
          ? onBase(this.shot.x + Math.sign(step) * 0.033)
          : at;
    }
    if (turn)
      this.shot.angle = Math.max(
        -LIMIT,
        Math.min(LIMIT, this.shot.angle + turn * this.right * 0.75 * slow * dt),
      );
    if (more && this.phase === 'aim')
      this.shot.power = Math.max(
        0.05,
        Math.min(1, this.shot.power + more * 0.7 * slow * dt),
      );
  }

  act(id: string) {
    if (id === 'view') this.chair.toggle();
    if (id === 'shoot') this.key('Enter');
  }

  /** Play a chosen stroke at once (tests). */
  play(s: Shot) {
    if (this.phase !== 'aim') return;
    this.shot = { ...s };
    this.shoot(this.shot);
  }

  // ------------------------------------------------------------ every frame

  update(dt: number) {
    if (!this.chair.root.visible) {
      this.light.update(this.chair.root, []);
      this.chair.update(dt);
      return;
    }
    // Pressed during the game they mean nothing, not even later.
    for (let i = 0; i < 2; i += 1)
      if (
        this.ctx.input.consume(`choice${(i + 1) as 1}`) &&
        this.phase === 'over'
      )
        this.choose(i);
    const moving = this.hands.update(dt);
    this.overFor += dt;
    this.banner.update(dt);
    if (this.phase === 'aim' || this.phase === 'charge') {
      this.steer(dt);
      if (this.phase === 'charge') {
        // Up and down again, so nobody has to hurry.
        this.charge += dt / 1.5;
        const t = this.charge % 2;
        this.shot.power = Math.max(0.05, t < 1 ? t : 2 - t);
      }
    } else if (this.phase === 'think') this.ponder(dt);
    else if (this.phase === 'show') {
      this.wait -= dt;
      const goal = this.planned!;
      const k = 1 - Math.exp(-dt * 9);
      this.shot.x += (goal.x - this.shot.x) * k;
      this.shot.angle += (goal.angle - this.shot.angle) * k;
      this.shot.power += (goal.power - this.shot.power) * k;
      if (this.wait <= 0) this.shoot(goal);
    } else if (this.phase === 'slide') {
      this.slide.update(dt, this.heard);
      this.follow();
      if (resting(this.discs) && !this.hands.busy) this.settled();
    } else if (this.phase === 'collect' && !this.hands.busy) {
      if (this.board.over) this.phase = 'over';
      else this.startTurn(this.message);
    }
    this.showAim();
    this.set.update(dt);
    if (moving || this.phase === 'slide') this.light.touch();
    this.people(dt);
    this.light.update(this.chair.root, this.casters);
    this.chair.update(dt);
  }

  protected ponder(dt: number) {
    this.wait -= dt;
    const end = performance.now() + 5;
    while (!this.planned && performance.now() < end) {
      const r = this.thinking!.next();
      if (r.done) this.planned = r.value;
    }
    if (this.planned && this.wait <= 0) {
      this.phase = 'show';
      this.wait = 0.95;
      this.flick(this.wait);
    }
  }
  /** The hand goes behind the striker, flicks and stays a moment. */
  protected flick(wait: number) {
    this.flicked = -9;
    this.rivals[0]!.take(this.finger, wait - 0.4, wait + 0.32);
  }

  /** Where the other one's finger is: behind the striker, then through. */
  protected readonly finger = (out: THREE.Vector3) => {
    const s = this.planned ?? this.shot,
      through =
        this.flicked < 0
          ? 0
          : Math.min(1, this.flicked / 0.05) *
            (1 - 0.35 * Math.min(1, this.flicked / 0.3)),
      way = through * FLICK - BEHIND;
    // Each side plays towards the other.
    out.set(
      this.shot.x + Math.sin(s.angle) * way,
      TOP + 0.013,
      baseZ(this.board.turn) -
        Math.cos(s.angle) * way * Math.sign(baseZ(this.board.turn)),
    );
  };

  private people(dt: number) {
    const { chair, rivals } = this,
      { eye, round } = chair;
    this.flicked += dt;
    // The eyes of all follow the fastest disc.
    let fast = 0.05;
    this.focus.set(0, TOP, this.phase === 'aim' ? 0.05 : -0.04);
    if (this.phase === 'slide')
      for (const d of this.discs) {
        const v = Math.hypot(d.vx, d.vz);
        if (d.out || v < fast) continue;
        fast = v;
        this.focus.set(d.x, TOP, d.z);
      }
    for (let i = 0; i < rivals.length; i += 1) {
      const r = rivals[i]!;
      // Nobody looks out of a player's own head.
      const there = i ? round > 0.32 : round < 0.68;
      r.athlete.root.visible = there;
      if (!there) continue;
      if (this.level) r.thinking = this.phase === 'think';
      r.update(dt, eye, this.focus);
      if (r.moving) {
        r.castShadow(chair.root);
        this.light.touch();
      }
    }
    this.friends.update(dt, this.focus, this.ctx.camera);
    this.puffs.update(dt);
    this.steam?.update(dt);
  }

  /** The discs on the table follow the physics. */
  private follow() {
    for (const d of this.discs) {
      const p = this.set.pieces.get(d.id)!;
      if (d.out) continue;
      if (p.at.x !== d.x || p.at.z !== d.z)
        this.set.powder.wipe(
          p.at.x,
          p.at.z,
          d.x,
          d.z,
          d.id === STRIKER ? BOARD.striker : BOARD.coin,
          0.3,
        );
      p.at.set(d.x, TOP, d.z);
      p.turn = d.turn;
    }
    if (this.loud.coin > 1.1)
      this.cloud(
        this.where.x,
        this.where.z,
        0,
        0.01,
        Math.min(0.8, this.loud.coin / 5),
      );
    if (this.loud.coin > 0.04)
      this.sound(
        'carrom-hit',
        this.where.x,
        this.where.z,
        impactStrength(this.loud.coin, 4, 0.04),
      );
    if (this.loud.cushion > 0.06)
      this.sound(
        'carrom-cushion',
        this.where.x,
        this.where.z,
        impactStrength(this.loud.cushion, 4, 0.06),
      );
    this.loud.coin = this.loud.cushion = 0;
  }

  private showAim() {
    const aiming =
      this.phase === 'aim' || this.phase === 'charge' || this.phase === 'show';
    if (!aiming) {
      this.planned = this.phase === 'think' ? this.planned : undefined;
      this.set.aim(undefined, 0, false, 1);
      if (this.phase === 'think') this.placeStriker();
      return;
    }
    this.placeStriker();
    const { x, angle, power } = this.shot,
      z = baseZ(this.board.turn),
      bad = this.bad;
    const line = aimLine(
      this.discs,
      x,
      z,
      Math.sin(angle),
      Math.cos(angle) * -Math.sign(z),
    );
    // The hard rival leaves you the judging of where it goes.
    const { coin } = line,
      run =
        coin && this.level !== 'hard'
          ? coinRun(this.discs, coin.id, coin.x, coin.z, coin.dx, coin.dz)
          : undefined;
    this.set.aim(line, power, bad, z > 0 ? 1 : -1, run);
    // Drawn back with the finger, as far as it will be hard.
    if (this.phase === 'charge') {
      const p = this.set.pieces.get(STRIKER)!,
        back = 0.012 * power;
      p.at.set(
        x - Math.sin(angle) * back,
        TOP,
        z + Math.cos(angle) * Math.sign(z) * back,
      );
      this.light.touch();
    }
    for (const p of this.set.pieces.values())
      p.wantGlow = !bad && this.mine && p.id === line.coin?.id ? 0.7 : 0;
  }
  private placeStriker() {
    const p = this.set.pieces.get(STRIKER)!,
      z = baseZ(this.board.turn);
    if (p.at.x === this.shot.x && p.at.z === z && p.at.y === TOP) return;
    p.at.set(this.shot.x, TOP, z);
    this.light.touch();
  }

  private sound(id: SoundId, x: number, z: number, strength: number) {
    const at = new THREE.Vector3(x, TOP, z).applyMatrix4(
      this.chair.root.matrixWorld,
    );
    playSound(id, { at: [at.x, at.y, at.z], strength });
  }

  /** After a board: the next one, or leave. */
  choose(i: number) {
    if (this.phase !== 'over') return;
    if (i === 1) this.phase = 'done';
    else {
      const next = other(this.board.white);
      if (this.matchOver) {
        this.score = [0, 0];
        this.boards = 0;
      }
      this.fresh(next);
    }
  }
  private get matchOver() {
    return Math.max(...this.score) >= MATCH || this.boards >= 8;
  }

  // ------------------------------------------------------------ what the player reads

  protected get headline(): string {
    const { over, turn } = this.board;
    if (over && (this.phase === 'over' || this.phase === 'done')) {
      if (this.matchOver) {
        const [a, b] = this.score;
        return a === b
          ? 'The match is a draw'
          : `${this.name(a > b ? 0 : 1)} won the match`;
      }
      return `${this.name(over.winner)} won the board`;
    }
    const who = this.name(turn);
    if (this.phase === 'charge')
      return `Power ${Math.round(this.shot.power * 100)}%`;
    return who === 'You' ? 'Your turn' : `${who}’s turn`;
  }

  hud(): MiniGameHud {
    const ended = this.phase === 'over';
    return {
      score: this.headline,
      status: this.chair.root.visible
        ? this.message || 'The coins are moving…'
        : 'Setting up the board…',
      help: 'Drag the striker along your line. Point to aim, hold the button for power, let go to flick. Keys: A D striker, ← → aim, ↑ ↓ power (Shift: finer), Enter flicks. Clear your colour, but win the queen first: pocket her, then cover her with your own coin. Esc leaves.',
      keys: this.keys(),
      ...(ended
        ? {
            question: {
              text: this.matchOver
                ? `Match ${this.score[0]} : ${this.score[1]}`
                : `Match to ${MATCH}: ${this.score[0]} : ${this.score[1]}`,
              options: [
                this.matchOver ? 'New match' : 'Next board',
                'Leave the table',
              ],
            },
          }
        : {}),
      board: this.panel(),
    };
  }

  /** What works now, for the bar of keys. */
  private keys(): NonNullable<MiniGameHud['keys']> {
    if (this.phase === 'over')
      return [
        ['1 / Enter', this.matchOver ? 'new match' : 'next board'],
        ['2', 'leave the table'],
      ];
    if (this.phase === 'charge')
      return [
        [
          this.byKey ? 'Let go of Space' : 'Let go of left mouse',
          'flick at this power',
        ],
        ['Mouse / ← / →', 'aim'],
      ];
    if (this.phase === 'aim' && this.mine) {
      if (this.grabbed)
        return [
          ['Drag', 'along your line'],
          ['Let go of left mouse', 'leave it there'],
        ];
      return [
        ['Drag / A / D', this.bad ? 'move off the coin' : 'move the striker'],
        ['Mouse / ← / →', 'aim'],
        ['Hold left mouse', 'power, then let go'],
        ['↑ / ↓', 'set the power'],
        ['Enter', 'flick'],
        ['Shift', 'hold: aim finer'],
      ];
    }
    return [
      ['Right drag', 'turn the view'],
      ['Wheel', 'zoom'],
      ['C', 'look from above'],
    ];
  }

  private panel(): BoardHud {
    const { board } = this,
      over = this.phase === 'over' || this.phase === 'done';
    const queen = board.queen;
    return {
      players: ([0, 1] as const).map((s) => ({
        name: this.name(s),
        note: `${leftOf(board, s)} left${
          queen.by === s
            ? queen.state === 'covered'
              ? ' + queen'
              : ' · cover!'
            : board.due[s]
              ? ` · owes ${board.due[s]}`
              : ''
        } · ${this.score[s]} pts`,
        color: INK[colorOf(board, s)],
        active: !over && board.turn === s,
      })),
      actions: over
        ? []
        : [
            {
              id: 'shoot',
              label: `Flick, ${Math.round(this.shot.power * 100)}%`,
              key: 'Enter',
              disabled: this.phase !== 'aim' || !this.mine,
            },
            {
              id: 'view',
              label: 'Top view',
              key: 'C',
              on: this.chair.above,
            },
          ],
      say: this.message,
      state: [
        this.phase,
        board.turn,
        `${leftOf(board, 0)},${leftOf(board, 1)}`,
        queen.state,
        `${this.shot.x.toFixed(3)},${this.shot.angle.toFixed(3)},${this.shot.power.toFixed(2)}`,
        this.strokes,
        this.score.join(','),
      ].join('|'),
    };
  }

  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    return {
      summary: `${this.headline}, ${this.score[0]} : ${this.score[1]}`,
      score: {
        you: this.score[0],
        other: this.score[1],
        boards: this.boards,
        strokes: this.strokes,
      },
    };
  }

  dispose() {
    this.banner.hide();
    this.hands.clear();
    this.held.clear();
    this.friends.dispose();
    this.undoCrowd();
    for (const r of this.rivals) r.dispose();
    this.players.dispose();
    for (const m of [this.things, this.tea]) {
      m?.removeFromParent();
      m?.geometry.dispose();
      (m?.material as THREE.Material | undefined)?.dispose();
    }
    this.puffs.dispose();
    this.steam?.dispose();
    this.set.dispose();
    if (this.table) release(this.table);
    this.light.dispose();
    this.chair.dispose();
  }
}

/** For tests: is this coin something the player may aim at? */
export const target = (b: Board, id: number) =>
  ownerOf(b, id) === b.turn || (id === QUEEN && mayTakeQueen(b, b.turn));
export { POCKETS };

export const carrom: MiniGameDef = {
  id: 'carrom',
  title: 'Carrom',
  modes: [
    { id: 'easy', label: 'Easy' },
    { id: 'medium', label: 'Medium' },
    { id: 'hard', label: 'Hard' },
    { id: 'two', label: '2 players' },
  ],
  start: (ctx, mode) =>
    new CarromSession(ctx, mode === 'two' ? undefined : (mode as Level)),
};
