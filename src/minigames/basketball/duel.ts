import './basketball.css';
import { Vector3 } from 'three';
import type { Object3D } from 'three';
import { z } from 'zod';
import { aimWithMouse, freeMouse } from '../../state/mouse-lock';
import { playSound } from '../../systems/audio-events';
import { readKept, writeKept } from '../../systems/keep';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  SetupHud,
  Vec3,
} from '../types';
import { Arrival } from '../sports/athlete';
import { basketballCourt } from '../sports/courts';
import { BALLS, Flight, solveLaunch } from '../sports/flight';
import { Path } from '../sports/keeping';
import {
  BLOCK,
  BLOCK_LEFT,
  CATCH_BALL,
  COURT_EASY,
  PASS_BALL,
  PUMP_FAKE,
  REBOUND,
  SCOOP,
  STEAL,
  STEAL_LEFT,
  STUMBLE,
  STUMBLE_LEFT,
} from '../sports/motion-basketball';
import { Pause } from '../sports/pause';
import { Stage, clamp } from '../sports/stage';
import type { Tone } from '../sports/tv';
import {
  LEVELS,
  basket,
  flightTime,
  judge,
  lastPoint,
  newDuel,
  otherSide,
  outside,
  pressureOf,
  winnerOf,
  zoneFor,
} from './duel-rules';
import type { DuelMatch, Level, LevelPlan, ShotKind, Side } from './duel-rules';
import { Entrance } from './entrance';
import { Hoop, inside } from './hoop';
import {
  ATTACK,
  BLOCK_NOW,
  CLEAR,
  GUARD,
  LOOSE,
  NONE,
  SHOOTS,
  SKIP,
  STEAL_NOW,
} from './keys';
import type { Keys } from './keys';
import type { Cross } from './hooper';
import { Man } from './man';
import type { Shot } from './man';
import type { Moment } from './moments';
import { bodyOf } from './body';
import { FOES } from './people';
import type { Foe } from './people';
import { Replay } from './replay';
import { HoopScreen } from './screen';

// One against one on the half court. You run and dribble, beat the defender,
// shoot with the bar; then you defend. The ball is always a real one: in a
// hand, bouncing beside somebody, in the air or loose on the ground.

const POINTS = [7, 11, 15] as const;
const LEVEL_IDS = ['easy', 'normal', 'hard'] as const;
const KEY = 'basketball-duel';
const upTo = (n: number) => z.number().int().min(0).max(n);
const schema = z.object({
  level: upTo(2),
  points: upTo(POINTS.length - 1),
  foe: upTo(FOES.length - 1),
});
export const KITS = ['#1f56b3', '#b23a26'] as const;
/** Shirts under the red bibs: red too, for where the cloth looks through. */
const SLEEVES = ['#b23a26', '#a03222', '#aa3725', '#b8412b'];
export const PANTS = {
  you: { color: '#1b2230', stripe: '#e8eef6' },
  them: { color: '#2a2224', stripe: '#f0d9cf' },
};

/** Speeds with the ball, in a burst, guarding and running back (m/s). */
const RUN = 4.2,
  BURST = 6.1,
  SLIDE = 4.5,
  BACK = 5.6;
/** The ball starts here, metres before the ring. */
const TOP = 7.3;
/** Nobody comes closer to somebody else than this (m). */
const BODY = 0.62;
/** How exact your jump at his shot must be (s). */
const WINDOW: Record<Level, number> = { easy: 0.21, normal: 0.16, hard: 0.12 };
/** So long after the hint a steal still counts as in time (s). */
const ANSWER = 0.25;
/** Why you did not get the ball. */
const REACHED = {
  far: 'Too far away: get closer',
  unlucky: 'So close! Try again',
  early: 'Reach when the ball is at the ground',
} as const;
/** A layup leaves this far from the middle of the ring (m). */
const UNDER = 1.05;
/** Ways to throw the same shot, flat to high (share of the usual time). */
const ARCS = [1, 1.12, 1.25, 1.4, 1.6];
/** Slow repeat: share of the normal speed. */
const SLOW = 0.5;

type Phase = 'menu' | 'walk' | 'check' | 'live' | 'score' | 'replay' | 'end';
/** `held` by the owner; `dead` after a basket: it only bounces. */
type Place = 'held' | 'pass' | 'shot' | 'loose' | 'dead';
type Plan = 'wait' | 'probe' | 'drive' | 'space' | 'clear';

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const v: Vec3 = [0, 0, 0],
  target: Vec3 = [0, 0, 0];
const flat = (a: Vector3, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);
const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export const KIND_WORD: Record<ShotKind, string> = {
  jumper: 'Jump shot',
  fadeaway: 'Fadeaway',
  layup: 'Layup',
  floater: 'Floater',
};

export class Duel implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly hoop: Hoop;
  you: Man;
  /** The chosen one of `foes`. */
  them: Man;
  protected readonly foes: readonly Man[];
  readonly f = new Flight(BALLS.basketball);
  phase: Phase = 'menu';
  match: DuelMatch = newDuel(11);
  place: Place = 'held';
  owner: Man | undefined;
  /** Who attacks, and whether the ball has been outside the arc since. */
  attack: Side = 'you';
  cleared = true;
  level: Level = 'easy';
  foe: Foe = FOES[0]!;
  /** Everything worth a word goes through here (commentary later). */
  onMoment?: (m: Moment) => void;

  protected readonly screen = new HoopScreen('basketball');
  private readonly pause: Pause;
  protected readonly entrance: Entrance;
  private readonly arrival = new Arrival();
  private readonly replay: Replay;
  private readonly path: Path;
  private readonly shown: Object3D;
  private chosen = readKept(KEY, schema, { level: 0, points: 1, foe: 0 });
  protected plan: LevelPlan = LEVELS.easy;
  /** Seconds in this phase. */
  protected t = 0;
  protected done: MiniGameResult | undefined;
  protected away = 0;
  private planIn = 0;
  /** Seconds since the shot left, who shot and what it is worth. */
  protected flying = 0;
  /** Seconds that nobody has got the ball. */
  private lost = 0;
  protected from: { man: Man; shot: Shot; points: number } | undefined;
  protected touched = false;
  /** For tests: 0 the good shot could not go in, 1 it touches, 2 clean. */
  tested = 2;
  /** The ball goes over from the air into the hands. */
  protected readonly caught = new Vector3();
  protected glue = 0;
  /** From where the ball flies to where it is drawn; gone after a moment. */
  protected readonly off = new Vector3();
  protected next: Side = 'you';
  private repeat = false;
  /** Words on the screen, and how long they stay. */
  private told: { word: string; sub: string; tone: Tone; sort: string } = {
    word: '',
    sub: '',
    tone: 'plain',
    sort: '',
  };
  protected toldFor = 0;
  private hint = '';
  private hintFor = 0;
  // ---- the computer's head
  private mind: Plan = 'wait';
  private mindIn = 0;
  private go: 1 | -1 = 1;
  private stuck = 0;
  private clock = 0;
  /** Where he thinks you are. */
  private readonly sees = new Vector3();
  private jumpAt: number | undefined;
  private judged: Shot | undefined;
  private fresh = 1;
  /** He has just shown a shot. */
  private tried = false;
  private lastCross: Cross | undefined;
  private faked = 0;
  // ---- camera
  private readonly dir = new Vector3();
  private readonly focus = new Vector3();
  protected cut = true;

  constructor(protected readonly ctx: MiniGameContext) {
    const court = basketballCourt(ctx.venue);
    const stage = (this.stage = new Stage(ctx, court, 5));
    stage.feel = 'plain';
    stage.watch('basketball');
    stage.equip('basketball', () => ({
      left: String(this.match.you),
      right: String(this.match.them),
      line: `First to ${this.match.to}`,
    }));
    stage.hidePlayer();
    this.hoop = new Hoop(stage);
    this.shown = stage.shop.ball('basketball');
    stage.root.add(this.shown);
    this.f.floor = court.y;
    this.f.onGround = (speed) => this.hoop.ground(this.f, speed);
    this.path = new Path(this.f);
    [this.you, this.foes] = this.people();
    this.them = this.foes[this.chosen.foe] ?? this.foes[0]!;
    for (const m of [this.you, ...this.foes])
      m.h.onBounce = () =>
        stage.sound('ball-bounce', this.f, {
          ball: 'basketball',
          surface: 'concrete',
          strength: m.h.cross ? 0.42 : 0.32,
        });
    this.replay = new Replay();
    this.entrance = new Entrance(stage, this.hoop.a - 5.4);
    this.pause = new Pause(
      ctx,
      () => [
        ['Play again', () => this.restart()],
        ['Settings', () => this.menu()],
      ],
      () => this.phase !== 'menu',
    );
    this.menu();
  }

  /** You, and everybody who can stand against you. */
  protected people(): [Man, readonly Man[]] {
    const { stage, ctx } = this;
    const you = new Man(
      'you',
      stage.athlete(
        'basketball-you',
        KITS[0],
        COURT_EASY,
        'you',
        { color: KITS[0], number: 10 },
        PANTS.you,
      ),
      ctx.random,
    );
    const foes = FOES.map(
      (foe, i) =>
        new Man(
          'them',
          bodyOf(
            stage,
            `basketball-${foe.name}`,
            foe.person,
            SLEEVES[i]!,
            COURT_EASY,
            { color: KITS[1], number: foe.number },
            PANTS.them,
          ),
          ctx.random,
        ),
    );
    return [you, foes];
  }

  protected get men() {
    return [this.you, this.them] as const;
  }
  protected man(s: Side) {
    return s === 'you' ? this.you : this.them;
  }
  protected rival(m: Man) {
    return m === this.you ? this.them : this.you;
  }

  // ------------------------------------------------------------------- menu

  protected menu() {
    const { stage, you } = this;
    this.pause.close();
    this.phase = 'menu';
    this.t = 0;
    freeMouse();
    for (const m of this.men) m.reset();
    this.invite();
    // Both between the menu and the board with the keys.
    stage.p(this.hoop.a - 4.98, -0.23, 0, p);
    you.who.place(p.x, stage.court.y, p.z, stage.yaw + Math.PI + 0.25);
    you.h.put(1);
    this.owner = you;
    this.place = 'held';
    this.cut = true;
  }

  /** The chosen opponent stands beside you while you choose. */
  private invite() {
    const { stage } = this;
    this.them = this.foes[this.chosen.foe]!;
    for (const m of this.foes) m.who.root.visible = m === this.them;
    this.them.reset();
    stage.p(this.hoop.a - 4.4, -0.9, 0, p);
    this.them.who.place(p.x, stage.court.y, p.z, stage.yaw + Math.PI - 0.15);
  }

  private settings(): SetupHud {
    const { level, points, foe } = this.chosen;
    return {
      title: '1 v 1',
      lead: 'Beat your man, or shoot over him. Two points inside the arc, three outside.',
      rows: [
        {
          id: 'level',
          label: 'Level',
          options: LEVEL_IDS.map((l) => LEVELS[l].name),
          at: level,
        },
        {
          id: 'points',
          label: 'First to',
          options: POINTS.map(String),
          at: points,
        },
        {
          id: 'foe',
          label: 'Opponent',
          options: FOES.map((o) => o.name),
          at: foe,
        },
      ],
      go: 'Walk on to the court',
      foes: {
        title: 'Who waits there',
        names: FOES.map((o) => [o.name, o.note]),
      },
    };
  }

  act(id: string) {
    if (this.phase !== 'menu' || this.pause.open) return;
    if (id === 'go') {
      this.begin();
      return;
    }
    const [row, to] = id.split(':');
    if (row !== 'level' && row !== 'points' && row !== 'foe') return;
    this.chosen = { ...this.chosen, [row]: Number(to) };
    writeKept(KEY, this.chosen);
    if (row === 'foe') this.invite();
  }

  private begin() {
    const { chosen } = this;
    this.level = LEVEL_IDS[chosen.level]!;
    this.plan = LEVELS[this.level];
    this.foe = FOES[chosen.foe]!;
    this.match = newDuel(POINTS[chosen.points]!);
    this.invite();
    this.phase = 'walk';
    this.t = 0;
    this.entrance.begin(this.you, this.them);
    this.owner = this.you;
    this.place = 'held';
    this.cut = true;
    this.tell(
      `You v ${this.foe.name}`,
      `First to ${this.match.to}`,
      'plain',
      '',
      3,
    );
    playSound('applause', { strength: 0.3 });
    this.stage.crowd?.applaud();
    aimWithMouse(this.ctx);
    this.moment({ what: 'walk', foe: this.foe.name });
  }
  private restart() {
    this.pause.close();
    this.match = newDuel(this.match.to);
    this.done = undefined;
    this.check('you');
    aimWithMouse(this.ctx);
  }

  escape() {
    // At the setup screen there is nothing to lose: out at once.
    if (this.done || (this.phase === 'menu' && !this.pause.open)) return false;
    return this.pause.toggle();
  }
  get quit() {
    return this.pause.left;
  }

  // ------------------------------------------------------------------ words

  protected tell(
    word: string,
    sub = '',
    tone: Tone = 'plain',
    sort = '',
    s = 1.6,
  ) {
    this.told = { word, sub, tone, sort };
    this.toldFor = s;
  }
  protected say(hint: string, s = 2) {
    this.hint = hint;
    this.hintFor = s;
  }

  /** The one way of everything that happens. */
  protected moment(m: Moment) {
    this.onMoment?.(m);
    this.speak(m);
    const { crowd } = this.stage;
    const mine = 'by' in m && m.by === 'you';
    switch (m.what) {
      case 'basket': {
        const three = m.points === 3;
        crowd?.react(mine ? 0 : 1, three || m.clean);
        if (three || m.kind !== 'jumper')
          playSound('crowd-roar', { strength: 0.35 });
        else playSound('applause', { strength: 0.35 });
        break;
      }
      case 'miss':
        crowd?.gasp();
        break;
      case 'block':
        crowd?.react(mine ? 0 : 1, true);
        playSound('crowd-ooh', { strength: 0.5 });
        break;
      case 'steal':
        crowd?.react(mine ? 0 : 1);
        break;
      case 'cross':
        if (mine && m.fell) playSound('crowd-ooh', { strength: 0.55 });
        break;
      default:
    }
  }
  /** What the screen says about it. */
  protected speak(m: Moment) {
    const mine = 'by' in m && m.by === 'you';
    switch (m.what) {
      case 'basket': {
        const three = m.points === 3;
        const how =
          m.timing === 'perfect' ? 'Perfect timing' : KIND_WORD[m.kind];
        this.tell(
          three ? 'Three!' : m.clean ? 'Swish!' : `+${m.points}`,
          mine ? how : `${this.foe.name}: ${KIND_WORD[m.kind].toLowerCase()}`,
          mine ? 'good' : 'bad',
          mine ? 'is-us' : 'is-them',
          1.7,
        );
        break;
      }
      case 'block':
        this.tell(
          'Blocked!',
          mine ? 'Great jump' : 'Fake him first',
          mine ? 'good' : 'bad',
          '',
          1.4,
        );
        break;
      case 'steal':
        this.tell(
          'Stolen!',
          mine ? 'Quick hands' : 'Keep moving',
          mine ? 'good' : 'bad',
          '',
          1.3,
        );
        break;
      case 'reach':
        if (mine) this.say(REACHED[m.why]);
        break;
      case 'cross':
        if (mine && m.fooled)
          this.tell(
            m.fell ? 'He is down!' : 'Past him!',
            'Now go',
            'good',
            '',
            1,
          );
        break;
      case 'fake':
        if (mine && m.bit) this.tell('He jumped!', 'Shoot now', 'good', '', 1);
        break;
      case 'rebound':
        this.say(
          mine ? 'Your rebound' : `${this.foe.name} has the rebound`,
          1.4,
        );
        break;
      case 'check':
        this.say(
          mine || m.ball === 'you' ? 'Your ball' : 'Stay in front of him',
          2,
        );
        break;
      default:
    }
  }

  // ----------------------------------------------------------------- places

  private get rim() {
    return this.hoop.rim;
  }
  private toRing(m: { x: number; z: number }) {
    return Math.hypot(this.rim[0] - m.x, this.rim[2] - m.z);
  }
  protected isOutside(m: { x: number; z: number }) {
    const { stage } = this;
    return outside(
      stage.a(m.x, m.z),
      stage.b(m.x, m.z),
      stage.court.length / 2,
    );
  }
  /** Cosine between "from him to the ring" and "from him to me". */
  private front(shooter: Man, guard: Man) {
    const ax = this.rim[0] - shooter.at.x,
      az = this.rim[2] - shooter.at.z,
      bx = guard.at.x - shooter.at.x,
      bz = guard.at.z - shooter.at.z;
    const l = Math.hypot(ax, az) * Math.hypot(bx, bz);
    return l > 1e-6 ? (ax * bx + az * bz) / l : 1;
  }
  private pressure(shooter: Man): number {
    const guard = this.rival(shooter);
    const jump = guard.blocks;
    // Who has landed again or lies on the ground disturbs nobody.
    const lost = guard.stun > 0.1 || (jump !== undefined && jump > 0.55);
    const strong = guard === this.them ? 0.8 + 0.2 * this.foe.block : 1;
    return clamp(
      pressureOf(
        flat(guard.at, shooter.at),
        this.front(shooter, guard),
        jump !== undefined || guard.h.up > 0.5,
      ) *
        (lost ? 0.25 : 1) *
        strong,
      0,
      1,
    );
  }

  // ----------------------------------------------------------------- phases

  /** Both to the top; the one without the ball passes it over. */
  protected check(ball: Side) {
    const { stage, hoop } = this;
    this.phase = 'check';
    this.t = 0;
    this.screen.forget();
    this.toldFor = 0;
    this.attack = ball;
    this.cleared = true;
    this.next = otherSide(ball);
    const man = this.man(ball),
      other = this.rival(man);
    for (const [m, a] of [
      [man, hoop.a - TOP],
      [other, hoop.a - TOP + 2.1],
    ] as const) {
      m.reset();
      stage.p(a, 0, 0, p);
      m.who.place(
        p.x,
        stage.court.y,
        p.z,
        stage.yaw + (m === man ? 0 : Math.PI),
      );
    }
    man.h.pose = 'wait';
    man.h.side = 1;
    other.h.pose = 'carry';
    this.owner = other;
    this.place = 'held';
    this.from = undefined;
    this.away = 0;
    this.glue = 0;
    this.cut = true;
    this.mind = 'wait';
    this.mindIn = 0.5 + this.ctx.random() * 0.6;
    this.clock = 0;
    this.stuck = 0;
    this.lost = 0;
    this.tried = false;
    this.jumpAt = undefined;
    this.faked = 0;
    this.sees.copy(this.you.at);
    this.replay.clear(this.you.who, this.them.who);
    const { x, z } = this.you.at;
    this.ctx.player.teleport([x, stage.court.y, z]);
    this.moment({ what: 'check', ball });
  }
  private checks() {
    const man = this.man(this.attack),
      other = this.rival(man);
    const { who } = other;
    if (this.place === 'held' && this.owner === other) {
      if (this.t > 0.45 && !who.busy) other.h.act(PASS_BALL);
      if (who.motion === PASS_BALL && who.t >= PASS_BALL.contact) {
        const { f } = this;
        man.who.world(p.set(0.02, 1.18, -0.36), q).toArray(target);
        solveLaunch(f, target, 0.32, v);
        f.launch(v[0], v[1], v[2], 5, 0, 5);
        this.place = 'pass';
        this.owner = undefined;
        this.flying = 0;
        man.h.act(CATCH_BALL);
        man.who.playFor(CATCH_BALL, 0.32);
        other.h.pose = 'guard';
      }
    } else if (this.place === 'pass' && this.flying >= 0.3) {
      this.take(man, 0.1);
      this.stage.sound('ball-catch', this.f, { strength: 0.5 });
      this.phase = 'live';
      this.t = 0;
      if (this.next !== this.attack) this.next = otherSide(this.attack);
    }
  }

  /** The ball is his now. */
  protected take(m: Man, soft = 0.16) {
    const { f } = this;
    this.owner = m;
    this.place = 'held';
    this.caught.set(f.x, f.y, f.z);
    this.glue = soft;
    f.rolling = false;
    m.h.pose = 'hold';
    m.shy = 0.35;
    m.shot = undefined;
    this.jumpAt = undefined;
    this.rival(m).h.pose = 'guard';
    if (m.side !== this.attack) {
      this.attack = m.side;
      // On the easy level the ball need not go out first.
      this.cleared = this.level === 'easy' || this.isOutside(m.at);
      this.clock = 0;
      this.mind = this.cleared ? 'drive' : 'clear';
      this.mindIn = 2;
    } else if (m === this.them) {
      this.mind = this.cleared ? 'wait' : 'clear';
      this.mindIn = 0.25;
    }
  }

  protected score(by: Man, points: number) {
    const { match, from } = this;
    basket(match, by.side, points);
    const other = this.rival(by);
    this.place = 'dead';
    this.phase = 'score';
    this.t = 0;
    this.next = other.side;
    const shot = from!.shot;
    this.moment({
      what: 'basket',
      by: by.side,
      points,
      kind: shot.kind,
      timing: shot.outcome!.timing,
      clean: !this.touched,
      you: match.you,
      them: match.them,
    });
    // A look from below the ring, not after every single one.
    const great =
      points === 3 || shot.kind !== 'jumper' || Boolean(winnerOf(match));
    this.repeat = great && (by === this.you || Boolean(winnerOf(match)));
    for (const m of this.men) {
      m.h.up = 0;
      m.h.pose = 'free';
    }
  }
  private scored() {
    const by = this.from!.man,
      other = this.rival(by);
    if (this.t > 0.32 && !by.who.busy && by.calm <= 0) {
      by.calm = 9;
      by.joy();
    }
    if (this.t > 0.5 && !other.who.busy && other.calm <= 0) {
      other.calm = 9;
      other.sad();
    }
    if (this.repeat && this.t > 0.62) {
      this.repeat = false;
      if (this.replay.start()) {
        this.phase = 'replay';
        this.t = 0;
        this.cut = true;
        this.toldFor = 0;
        return;
      }
    }
    if (this.t > 2 || (this.t > 0.5 && this.skips())) this.goOn();
  }
  protected goOn() {
    const won = winnerOf(this.match);
    if (!won) {
      this.check(this.next);
      return;
    }
    const { you, them } = this.match;
    this.phase = 'end';
    this.t = 0;
    this.cut = true;
    const winner = this.man(won),
      loser = this.rival(winner);
    winner.calm = loser.calm = 0;
    this.tell(
      this.wins(won),
      `${you} – ${them}`,
      won === 'you' ? 'good' : 'bad',
      won === 'you' ? 'is-us' : 'is-them',
      9,
    );
    // Side by side at the free-throw line, looking at the camera.
    const { stage, hoop } = this;
    for (const [m, b] of [
      [winner, -0.55],
      [loser, 0.75],
    ] as const) {
      m.reset();
      stage.p(hoop.a - 4.4, b, 0, p);
      m.who.place(p.x, stage.court.y, p.z, stage.yaw + b * 0.25);
    }
    winner.joy();
    loser.fair();
    stage.crowd?.applaud();
    playSound(won === 'you' ? 'duff-win' : 'applause', { strength: 0.6 });
    this.moment({ what: 'over', won: won === 'you', you, them });
  }
  protected wins(won: Side) {
    return won === 'you' ? 'You win!' : `${this.foe.name} wins`;
  }
  private skips() {
    const { input } = this.ctx;
    const click = input.consume('primary');
    return input.consume('jump') || click;
  }

  // ----------------------------------------------------------------- moving

  private push(
    dt: number,
    m: Man,
    dx: number,
    dz: number,
    speed: number,
    grip = 15,
  ) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-3) m.who.push(dt, 0, 0, grip);
    else m.who.push(dt, (dx / l) * speed, (dz / l) * speed, grip);
  }
  /** His place is said elsewhere: nobody here pushes him. */
  protected fixed?(m: Man): boolean;
  /** Inside the court, not through the post, not through each other. */
  private bounds(dt: number) {
    const { stage, hoop } = this;
    for (const m of this.men) {
      if (this.fixed?.(m)) continue;
      const a = stage.a(m.at.x, m.at.z),
        b = stage.b(m.at.x, m.at.z);
      // The other half is only for balls that rolled there.
      const low = this.owner ? -1.5 : -30,
        na = clamp(a, Math.min(low, a + dt * 5), hoop.a + 0.95);
      if (na !== a) {
        stage.p(na, b, 0, p);
        m.at.x = p.x;
        m.at.z = p.z;
      }
      inside(stage.court, m.at, 0.45);
    }
    const { you, them } = this;
    const dx = them.at.x - you.at.x,
      dz = them.at.z - you.at.z,
      d = Math.hypot(dx, dz);
    const still = [this.fixed?.(you), this.fixed?.(them)] as const;
    if (d > BODY || d < 1e-4 || (still[0] && still[1])) return;
    const nx = dx / d,
      nz = dz / d,
      over = BODY - d;
    // The one who stands is the wall.
    const share = still[0]
      ? 0
      : still[1]
        ? 1
        : clamp(you.speed / (you.speed + them.speed + 0.01), 0.2, 0.8);
    you.at.x -= nx * over * share;
    you.at.z -= nz * over * share;
    them.at.x += nx * over * (1 - share);
    them.at.z += nz * over * (1 - share);
    const k = Math.min(1, dt * 14);
    const into = you.who.vx * nx + you.who.vz * nz;
    if (into > 0 && !still[0]) {
      you.who.vx -= nx * into * k;
      you.who.vz -= nz * into * k;
    }
    const back = -(them.who.vx * nx + them.who.vz * nz);
    if (back > 0 && !still[1]) {
      them.who.vx += nx * back * k;
      them.who.vz += nz * back * k;
    }
  }
  private faceTo(dt: number, m: Man, x: number, z: number, rate = 9) {
    m.who.face(dt, yawOf(x - m.at.x, z - m.at.z), rate);
  }
  private faceRing(dt: number, m: Man, rate = 10) {
    this.faceTo(dt, m, this.rim[0], this.rim[2], rate);
  }

  // ----------------------------------------------------------------- tricks

  /** The other one is moved by the computer; a friend decides for himself. */
  protected get robot() {
    return true;
  }
  protected crossover(m: Man, how: Cross) {
    const { h, who } = m;
    if (h.pose !== 'dribble' || h.cross) return;
    const old = h.side;
    h.switchHand(how);
    m.calm = 0.5;
    this.stage.sound('swing', this.f, { strength: 0.15 });
    // The feet push off to the new side.
    const s = Math.sin(who.yaw),
      c = Math.cos(who.yaw);
    const push = how === 'legs' ? 0.8 : 2.1;
    who.vx += -old * c * push;
    who.vz += old * s * push;
    if (m !== this.you) return;
    const guard = this.them;
    const d = flat(guard.at, m.at);
    let fooled = false,
      fell = false;
    if (d < 2.4 && guard.stun <= 0 && this.front(m, guard) > -0.2) {
      const near = clamp(1.35 - Math.abs(d - 1.15) * 0.55, 0.4, 1.15);
      const again = how === this.lastCross ? 0.6 : 1;
      const speed = 0.8 + 0.25 * clamp(m.speed / 5, 0, 1);
      const { random } = this.ctx;
      fooled = random() < this.plan.fooled * near * this.fresh * again * speed;
      fell = fooled && random() < (this.level === 'easy' ? 0.35 : 0.2);
      this.fresh *= 0.6;
      if (fooled) {
        guard.stun = fell ? 1.1 : 0.45 + random() * 0.35;
        // He goes with the first hand: the wrong way.
        guard.who.vx += old * c * 1.6;
        guard.who.vz -= old * s * 1.6;
        if (fell) guard.h.act(old > 0 ? STUMBLE_LEFT : STUMBLE);
      }
    }
    this.lastCross = how;
    this.moment({ what: 'cross', by: m.side, how, fooled, fell });
  }
  private crossOf(m: Man): Cross {
    const d = flat(this.rival(m).at, m.at);
    const list: Cross[] =
      m.speed > 3.2 && d < 1.7
        ? ['spin', 'back', 'front']
        : m.speed > 1.2
          ? ['front', 'back', 'front']
          : ['front', 'legs', 'back'];
    const open = list.filter((k) => k !== this.lastCross);
    return open[Math.floor(this.ctx.random() * open.length)] ?? 'front';
  }
  private fake(m: Man) {
    m.h.act(PUMP_FAKE);
    m.h.pose = 'hold';
    m.calm = 0.6;
    if (m !== this.you) return;
    const guard = this.them;
    const d = flat(guard.at, m.at);
    const { random } = this.ctx;
    this.faked += 1;
    const bit =
      this.robot &&
      d < 2.6 &&
      guard.free &&
      random() < (this.plan.fooled + 0.12 * this.foe.block) / this.faked;
    if (bit) {
      this.jumpAt = 0.12 + this.plan.react * 0.4;
      this.bitten = true;
    }
    this.moment({ what: 'fake', by: m.side, bit });
  }
  /** His jump was for a fake. */
  private bitten = false;

  private jump(m: Man) {
    const { who } = m;
    // The hand on the side of the ball.
    who.local(p.set(this.f.x, this.f.y, this.f.z), q);
    m.h.act(q.x < -0.1 ? BLOCK_LEFT : BLOCK);
    m.h.up = 0;
  }
  protected reach(m: Man) {
    const o = this.owner;
    if (!o || o === m) return;
    m.who.local(p.set(this.f.x, this.f.y, this.f.z), q);
    m.h.act(q.x < 0 ? STEAL_LEFT : STEAL);
    m.who.aim.set(this.f.x, this.f.y, this.f.z);
    m.who.aiming = true;
    m.calm = 0.75;
    const d = Math.hypot(this.f.x - m.at.x, this.f.z - m.at.z);
    // The hint F may go out while your finger is on its way.
    const open =
      !o.h.inHand ||
      (m === this.you && this.ctx.input.time - this.hinted < ANSWER);
    const { random } = this.ctx;
    const good =
      m === this.you
        ? open
          ? this.plan.take
          : this.plan.take * 0.18
        : open
          ? 0.75
          : 0.25;
    const got = d < 1.25 && !o.shot && random() < good;
    if (!got) {
      m.stun = 0.5;
      this.stuck = 0;
      if (m === this.you) this.mind = this.cleared ? 'drive' : 'clear';
      this.moment({
        what: 'reach',
        by: m.side,
        why: d >= 1.25 ? 'far' : open ? 'unlucky' : 'early',
      });
      return;
    }
    this.steals(m, o);
  }
  /** Knocked away, towards the one who was quicker. */
  protected steals(m: Man, o: Man) {
    const { f } = this;
    const { random } = this.ctx;
    const dx = m.at.x - o.at.x,
      dz = m.at.z - o.at.z,
      l = Math.hypot(dx, dz) || 1;
    const s = (random() - 0.5) * 2.4;
    this.owner = undefined;
    this.place = 'loose';
    this.away = 0;
    this.from = undefined;
    f.place(f.x, f.y, f.z);
    f.launch((dx / l) * 2.2 - (dz / l) * s, 1.6, (dz / l) * 2.2 + (dx / l) * s);
    o.h.pose = 'free';
    o.stun = 0.55;
    o.shy = 0.6;
    m.shy = 0.12;
    this.stage.sound('ball-catch', f, { strength: 0.7 });
    this.moment({ what: 'steal', by: m.side });
  }

  // ------------------------------------------------------------------ shots

  private kindOf(m: Man): ShotKind {
    const d = this.toRing(m.at);
    const { who } = m;
    const inn =
      ((this.rim[0] - m.at.x) * who.vx + (this.rim[2] - m.at.z) * who.vz) /
      (d || 1);
    const guard = this.rival(m);
    const g = flat(guard.at, m.at);
    const before = this.front(m, guard) > 0.45 && guard.stun <= 0;
    if (d < 1.5) return 'layup';
    if (inn > 1.4 && d < 4.4)
      return before && g < 1.9 && d > 2 ? 'floater' : 'layup';
    return before && g < 1.35 && (inn < -0.6 || g < 0.95)
      ? 'fadeaway'
      : 'jumper';
  }
  private skill(m: Man, kind: ShotKind) {
    if (m === this.you) return this.plan.green;
    return this.foe.shot * (kind === 'layup' ? 1.1 : 1);
  }
  protected shoot(m: Man, plan?: number) {
    const kind = this.kindOf(m);
    const d = this.toRing(m.at);
    const pressure = this.pressure(m);
    m.begin(
      kind,
      d,
      this.isOutside(m.at),
      zoneFor(kind, d, pressure, this.skill(m, kind)),
      pressure,
      plan,
    );
    this.judged = undefined;
    if (kind === 'layup') {
      // To the side of the ring he comes from, and never right under it: the
      // ball needs a way round the ring.
      const { stage, hoop } = this;
      let a = Math.min(0, stage.a(m.at.x, m.at.z) - hoop.a),
        b = stage.b(m.at.x, m.at.z);
      if (Math.hypot(a, b) < 0.2) a = -0.2;
      const l = Math.hypot(a, b);
      a *= UNDER / l;
      b *= UNDER / l;
      stage.p(hoop.a + a, b, 0, m.way);
    } else m.way.set(m.at.x, 0, m.at.z);
  }

  /** A shot that is being made: running up, the bar, letting go. */
  private shooting(dt: number, m: Man) {
    const shot = m.shot!;
    const { who } = m;
    const { contact } = shot.motion;
    shot.t += dt;
    // ---- the feet
    if (shot.kind === 'layup') {
      const left = Math.max(0.05, contact - who.t);
      const dx = m.way.x - m.at.x,
        dz = m.way.z - m.at.z;
      if (who.t < contact) {
        const k = Math.min(6.2, Math.hypot(dx, dz) / left);
        this.push(dt, m, dx, dz, k, 26);
      } else who.push(dt, who.vx * 0.9, who.vz * 0.9, 6);
    } else if (shot.kind === 'floater')
      who.push(dt, who.vx * 0.94, who.vz * 0.94, 8);
    else if (shot.kind === 'fadeaway' && who.t > 0.36 && who.t < 0.95) {
      const d = this.toRing(m.at) || 1;
      who.push(
        dt,
        (-(this.rim[0] - m.at.x) / d) * 1.5,
        (-(this.rim[2] - m.at.z) / d) * 1.5,
        12,
      );
    } else who.push(dt, 0, 0, 17);
    this.faceRing(dt, m, 12);
    who.look.set(...this.rim);
    if (this.owner !== m) {
      if (!who.busy) m.shot = undefined;
      return;
    }
    // ---- the bar
    const now = shot.t / m.bar;
    if (shot.at === undefined) {
      const p1 = this.pressure(m);
      shot.pressure += (p1 - shot.pressure) * Math.min(1, dt * 10);
      shot.zone = zoneFor(
        shot.kind,
        shot.metres,
        shot.pressure,
        this.skill(m, shot.kind),
      );
      if (shot.plan !== undefined) {
        if (now >= shot.plan) shot.at = shot.plan;
      } else {
        const { input } = this.ctx;
        const end = input.released('primary');
        if (end) shot.at = clamp((shot.t - end.ago) / m.bar, 0, 1);
        else if (!input.isHeld('primary')) shot.at = now;
      }
      if (now > 0.985) shot.at = 1;
      if (shot.at !== undefined && m === this.you)
        this.screen.letGo(shot.at, shot.zone);
      // He hangs in the air until the hand opens.
      if (shot.at === undefined && who.t > contact - 0.02) {
        who.t = contact - 0.01;
        who.rate = 0;
      } else who.rate = 1;
    }
    if (shot.at !== undefined) who.rate = Math.max(who.rate, 1);
  }

  /** The ball leaves the hand (after the bodies of this frame were solved). */
  protected letGo(m: Man) {
    const shot = m.shot!;
    if (shot.at === undefined || m.who.t < shot.motion.contact - 0.012) return;
    const { f, stage } = this;
    const { random } = this.ctx;
    const outcome = (shot.outcome = judge(
      shot.at,
      shot.zone,
      shot.pressure,
      random,
    ));
    this.owner = undefined;
    this.flying = 0;
    this.touched = false;
    this.from = { man: m, shot, points: shot.outside ? 3 : 2 };
    m.shy = 0.5;
    this.moment({
      what: 'shot',
      by: m.side,
      kind: shot.kind,
      timing: outcome.timing,
      outside: shot.outside,
    });
    // ---- a hand on it?
    if (this.stops(m, shot)) {
      this.swat(m);
      return;
    }
    // ---- to the ring, short, or long
    const dx = this.rim[0] - f.x,
      dz = this.rim[2] - f.z,
      d = Math.hypot(dx, dz) || 1;
    const side = outcome.good ? 0 : (random() - 0.5) * 0.22;
    target[0] = this.rim[0] + (dx / d) * outcome.long - (dz / d) * side;
    target[1] = this.rim[1];
    target[2] = this.rim[2] + (dz / d) * outcome.long + (dx / d) * side;
    const time = flightTime(shot.kind, d);
    f.place(f.x, f.y, f.z);
    const w = 12;
    const spin: Vec3 = [(-dz / d) * -w, 0, (-dx / d) * w];
    // A good shot is flown in advance: higher until it clears the ring.
    this.tested = 0;
    let best: { how: number; time: number } | undefined;
    for (const more of outcome.good ? ARCS : ARCS.slice(0, 1)) {
      solveLaunch(f, target, time * more, v, spin);
      f.launch(v[0], v[1], v[2], ...spin);
      if (!outcome.good) break;
      const how = ['out', 'in', 'clean'].indexOf(this.hoop.tries(f));
      if (!best || how > best.how) best = { how, time: time * more };
      if (how === 2) break;
    }
    if (best) this.tested = best.how;
    if (best && best.how < 2) {
      solveLaunch(f, target, best.time, v, spin);
      f.launch(v[0], v[1], v[2], ...spin);
    }
    this.place = 'shot';
    stage.sound('swing', f, { strength: 0.25 });
  }

  /** The other one has jumped in time. */
  protected stops(m: Man, shot: Shot): boolean {
    const guard = this.rival(m);
    const jump = guard.blocks;
    const gap = flat(guard.at, m.at);
    const easy = guard === this.you ? WINDOW[this.level] : 0.1;
    return (
      jump !== undefined &&
      Math.abs(jump - 0.36) < easy &&
      gap < (shot.kind === 'fadeaway' ? 0.9 : 1.15) &&
      (this.front(m, guard) > 0.1 || gap < 0.95)
    );
  }
  /** His hand is on the ball of `m`. */
  protected swat(m: Man) {
    const { f, stage } = this;
    const { random } = this.ctx;
    const guard = this.rival(m);
    const dx = m.at.x - guard.at.x,
      dz = m.at.z - guard.at.z,
      l = Math.hypot(dx, dz) || 1,
      s = (random() - 0.5) * 4;
    f.place(f.x, f.y, f.z);
    f.launch(
      (dx / l) * 3.4 - (dz / l) * s,
      1.4,
      (dz / l) * 3.4 + (dx / l) * s,
      6,
      0,
      6,
    );
    this.place = 'loose';
    this.from = undefined;
    stage.sound('ball-catch', f, { strength: 1 });
    this.moment({ what: 'block', by: guard.side });
  }

  // --------------------------------------------------------------- the ball

  private fly(dt: number) {
    const { f, hoop, stage } = this;
    const n = stage.ticker.due(dt);
    if (this.place === 'held' || this.holder) return;
    this.flying += dt;
    for (let i = 0; i < n; i += 1) {
      const hit = hoop.step(f);
      this.away = hoop.fence(f, this.away, hoop.a - 4, 0);
      if (hit.ring || hit.board) {
        this.touched ||= hit.ring > 0.6 || hit.board > 0;
        this.planIn = 0;
      }
      if (hit.through && this.place === 'shot') {
        hoop.swish(f);
        this.score(this.from!.man, this.from!.points);
      }
    }
    if (this.place === 'loose' && this.phase === 'live') {
      this.lost += dt;
      // Nobody gets it: a new ball at the top for the one who defended.
      if (this.lost > 8) this.check(otherSide(this.attack));
    } else this.lost = 0;
    if (this.place !== 'shot') return;
    const low = f.y < this.rim[1] - 0.35 && f.vy < 0;
    if (low && this.flying > 0.3) this.missed();
  }
  protected missed() {
    const { man, shot } = this.from!;
    this.place = 'loose';
    this.moment({
      what: 'miss',
      by: man.side,
      kind: shot.kind,
      timing: shot.outcome!.timing,
    });
  }
  /** Loose, or a shot that has come off the ring. */
  protected get toGet() {
    return (
      this.place === 'loose' ||
      (this.place === 'shot' && this.touched && this.flying > 0.5)
    );
  }
  protected grabs(m: Man) {
    if (this.owner || !this.toGet || m.shy > 0 || m.stun > 0 || this.away > 0)
      return;
    const { f, stage } = this;
    const d = Math.hypot(f.x - m.at.x, f.z - m.at.z);
    const h = f.y - stage.court.y;
    const jump = m.rebounds;
    let soft = 0;
    if (jump !== undefined) {
      const reach = h - m.who.hop;
      if (jump > 0.22 && jump < 0.6 && d < 0.75 && reach > 1.3 && reach < 2.5)
        soft = 0.1;
    } else if (!m.who.busy && d < 0.85 && h < 1.75) {
      m.h.act(h < 0.55 ? SCOOP : CATCH_BALL);
      m.who.t = 0.08;
      soft = 0.18;
    }
    if (soft) this.got(m, soft);
  }
  /** He has the loose ball. */
  protected got(m: Man, soft: number) {
    const { f, stage } = this;
    const shot = this.from;
    const own = shot?.man === m;
    if (shot && this.place === 'shot') this.missed();
    this.take(m, soft);
    if (shot) this.moment({ what: 'rebound', by: m.side, own });
    this.from = undefined;
    stage.sound('ball-catch', f, { strength: 0.6 });
  }

  /** In whose hands it is seen. */
  protected get holder(): Man | undefined {
    return this.owner;
  }
  /** Before the ball is put where the hands of `m` are. */
  protected handles?(m: Man): void;
  /** The ball in somebody's hand follows it. */
  private hold(dt: number) {
    const { holder: owner, f } = this;
    if (!owner) return;
    this.handles?.(owner);
    const { h, shot } = owner;
    h.ball(dt, p, shot ? owner.one : 0, shot?.hand ?? 1);
    if (this.glue > 0) {
      this.glue = Math.max(0, this.glue - dt);
      const k = Math.min(1, dt / (this.glue + dt));
      p.lerpVectors(this.caught, p, k);
      this.caught.copy(p);
    }
    const inv = 1 / Math.max(dt, 1e-3);
    const vx = (p.x - f.x) * inv,
      vy = (p.y - f.y) * inv,
      vz = (p.z - f.z) * inv;
    const { qx, qy, qz, qw } = f;
    f.place(p.x, p.y, p.z);
    // It turns a little while it bounces: the lines are seen moving.
    Object.assign(f, { qx, qy, qz, qw });
    if (h.pose === 'dribble' && !h.inHand) {
      roll.set(owner.who.vz + 1.2, 0, -owner.who.vx);
      turn(f, roll.x * 5 * dt, 0, roll.z * 5 * dt);
    }
    f.vx = clamp(vx, -9, 9);
    f.vy = clamp(vy, -9, 9);
    f.vz = clamp(vz, -9, 9);
    if (shot) this.letGo(owner);
  }

  // -------------------------------------------------------------------- you

  protected play(dt: number) {
    const { you, them } = this;
    const { input } = this.ctx;
    const { forward, right } = input.axes();
    // Up is towards the ring, as the picture shows it.
    const dx = this.dir.x * forward - this.dir.z * right,
      dz = this.dir.z * forward + this.dir.x * right;
    const moves = forward !== 0 || right !== 0;
    const sprint = input.isHeld('sprint') && you.wind > 0.02 && moves;
    you.wind = clamp(you.wind + (sprint ? -dt / 1.7 : dt / 2.8), 0, 1);
    this.fresh = Math.min(1, this.fresh + dt * 0.16);
    const { h, who } = you;
    const has = this.owner === you;
    if (you.shot) {
      this.shooting(dt, you);
      input.consume('jump');
      input.consume('secondary');
      return;
    }
    if (you.stun > 0 || (who.busy && !has && you.blocks === undefined)) {
      who.push(dt, 0, 0, 10);
      input.consume('primary');
      input.consume('jump');
      input.consume('tackle');
      input.consume('secondary');
      return;
    }
    if (has) {
      // ---- with the ball
      const faking = who.motion === PUMP_FAKE;
      const speed = faking ? 0 : sprint ? BURST : RUN;
      this.push(dt, you, dx, dz, moves ? speed : 0, sprint ? 19 : 15);
      if (h.pose === 'hold' && !who.busy && you.speed > 0.7) h.put(h.side);
      h.low = flat(them.at, you.at) < 1.7 && !sprint ? 0.6 : 0;
      if (h.cross !== 'spin') {
        // Going back he keeps his eyes on the ring.
        if (you.speed > 1.8 && forward >= 0 && moves)
          who.face(dt, yawOf(who.vx, who.vz), 9);
        else this.faceRing(dt, you, 8);
      }
      who.look.set(...this.rim);
      if (!this.cleared && this.isOutside(you.at)) {
        this.cleared = true;
        this.moment({ what: 'clear', by: 'you' });
      }
      if (input.consume('jump') && you.calm <= 0) {
        if (h.pose === 'hold' && !who.busy) h.put(h.side);
        this.crossover(you, this.crossOf(you));
      }
      if (input.consume('secondary') && you.calm <= 0 && !h.cross)
        this.fake(you);
      if (input.take('primary', 0.15) && !h.cross) {
        if (this.cleared) this.shoot(you);
        else this.say('First take the ball behind the arc');
      }
      return;
    }
    // ---- without it
    const guards = this.owner === them;
    const aims = guards ? them.at : this.f;
    const near = flat(them.at, you.at);
    const jump = you.blocks !== undefined || you.rebounds !== undefined;
    if (jump) who.push(dt, who.vx * 0.96, who.vz * 0.96, 5);
    else if (!moves && !guards && this.level === 'easy' && this.toGet) {
      this.spotOf(you, p);
      this.push(
        dt,
        you,
        p.x - you.at.x,
        p.z - you.at.z,
        flat(p, you.at) > 0.3 ? 4.4 : 0,
      );
    } else {
      const top = guards ? (sprint ? BACK : SLIDE) : sprint ? BURST : BACK;
      this.push(dt, you, dx, dz, moves ? top : 0, 18);
    }
    h.pose = guards ? 'guard' : this.place === 'shot' ? 'box' : 'free';
    h.up += clamp(
      (guards && them.shot && near < 2.6 ? 1 : 0) - h.up,
      -6 * dt,
      6 * dt,
    );
    if (guards && you.speed > 4.9) who.face(dt, yawOf(who.vx, who.vz), 8);
    else this.faceTo(dt, you, aims.x, aims.z, 10);
    who.look.set(this.f.x, this.f.y, this.f.z);
    if (input.consume('jump') && !who.busy) {
      if (guards) this.jump(you);
      else h.act(REBOUND);
    }
    const hit = input.consume('tackle'),
      click = input.consume('primary');
    input.consume('secondary');
    if ((hit || click) && guards && !who.busy && you.calm <= 0 && !them.shot)
      this.reach(you);
  }

  /** Where somebody can get the loose ball. */
  private spotOf(m: Man, out: Vector3) {
    const i = this.path.meet(m.at.x, m.at.z, 5.2, 1.5, 0.05);
    return out.set(this.path.at[i * 3]!, 0, this.path.at[i * 3 + 2]!);
  }

  // ------------------------------------------------------------------- them

  private bell() {
    const { random } = this.ctx;
    return (random() + random() + random() - 1.5) * 1.15;
  }
  protected think(dt: number) {
    const { them, you } = this;
    const { who, h } = them;
    if (them.shot) {
      this.shooting(dt, them);
      return;
    }
    if (them.stun > 0) {
      who.push(dt, 0, 0, 5);
      return;
    }
    if (this.owner === them) this.attacks(dt);
    else if (this.owner === you) this.defends(dt);
    else {
      // ---- the loose ball
      h.up = 0;
      const jumps = them.rebounds !== undefined;
      if (jumps || who.busy) who.push(dt, who.vx * 0.96, who.vz * 0.96, 6);
      else {
        this.spotOf(them, p);
        const far = flat(p, them.at);
        const wait = this.place === 'shot' && !this.touched;
        h.pose = wait ? 'box' : 'free';
        const top = (wait ? 2.6 : BACK) * this.plan.feet * this.foe.feet;
        this.push(
          dt,
          them,
          p.x - them.at.x,
          p.z - them.at.z,
          far > 0.25 ? top : 0,
          14,
        );
        this.leap();
      }
      this.faceTo(dt, them, this.f.x, this.f.z, 9);
    }
    who.look.set(this.f.x, this.f.y, this.f.z);
  }
  /** Up for a rebound when the ball will be over his head in a moment. */
  private leap() {
    const { them, f, path, stage } = this;
    if (!this.toGet || them.shy > 0 || f.y - stage.court.y < 2) return;
    const i = Math.round(0.4 / path.gap) * 3;
    const y = path.at[i + 1]! - stage.court.y;
    if (y < 2.1 || y > 2.75) return;
    if (Math.hypot(path.at[i]! - them.at.x, path.at[i + 2]! - them.at.z) > 0.6)
      return;
    them.h.act(REBOUND);
  }

  private defends(dt: number) {
    const { them, you, plan, foe, sees, rim } = this;
    const { who, h } = them;
    const { random } = this.ctx;
    const k = 1 - Math.exp(-dt / plan.react);
    sees.x += (you.at.x - sees.x) * k;
    sees.z += (you.at.z - sees.z) * k;
    h.pose = 'guard';
    const near = flat(them.at, you.at);
    const shot = you.shot;
    h.up += clamp((shot && near < 2.8 ? 1 : 0) - h.up, -6 * dt, 7 * dt);
    // ---- a jump at the shot, or at what looked like one
    if (shot && this.judged !== shot) {
      this.judged = shot;
      this.bitten = false;
      const wants =
        near < 2.1 &&
        random() < plan.jumps * foe.block * (near < 1.5 ? 1 : 0.6);
      const { contact } = shot.motion;
      this.jumpAt = wants
        ? Math.max(
            plan.react * 0.5,
            contact - 0.36 + this.bell() * (0.1 + plan.react * 0.6),
          )
        : undefined;
    }
    if (this.jumpAt !== undefined) {
      this.jumpAt -= dt;
      if (this.jumpAt <= 0) {
        this.jumpAt = undefined;
        if (!who.busy) {
          this.jump(them);
          // To the shooter, not straight up.
          const d = near || 1;
          const step = Math.min(1.8, Math.max(0, near - 0.7) * 2.2);
          who.vx = ((you.at.x - them.at.x) / d) * step;
          who.vz = ((you.at.z - them.at.z) / d) * step;
          if (this.bitten) them.calm = 1.3;
          this.bitten = false;
        }
      }
    }
    if (who.busy) {
      who.push(dt, who.vx * 0.97, who.vz * 0.97, 4);
      this.faceTo(dt, them, you.at.x, you.at.z, 8);
      return;
    }
    // ---- between you and the ring
    const dx = rim[0] - sees.x,
      dz = rim[2] - sees.z,
      d = Math.hypot(dx, dz) || 1;
    const mine = this.toRing(them.at),
      yours = this.toRing(you.at);
    const beaten = mine > yours + 0.25;
    let gap = Math.min(
      plan.gap * (yours > 7.6 ? 1.35 : 1),
      Math.max(0.55, d - 0.7),
    );
    if (!this.cleared) gap *= 1.2;
    if (foe.shot < 1 && yours > 5) gap *= 0.95;
    if (beaten) gap = Math.max(gap, Math.min(d - 0.6, 2.2));
    const tx = sees.x + (dx / d) * gap,
      tz = sees.z + (dz / d) * gap;
    const wx = tx - them.at.x,
      wz = tz - them.at.z,
      far = Math.hypot(wx, wz);
    const feet = plan.feet * foe.feet;
    const top = (beaten ? BACK * 1.04 : SLIDE) * feet;
    this.push(dt, them, wx, wz, Math.min(top, far * 6), 15);
    if (beaten && them.speed > 3.5) who.face(dt, yawOf(who.vx, who.vz), 8);
    else this.faceTo(dt, them, you.at.x, you.at.z, 10);
    // ---- a hand at a ball that is shown too long
    if (
      near < 1.3 &&
      them.calm <= 0 &&
      !shot &&
      you.speed < 2.6 &&
      you.h.pose === 'dribble' &&
      random() < plan.steals * foe.hands * dt * (you.h.inHand ? 0.6 : 1.6)
    )
      this.reach(them);
  }

  private attacks(dt: number) {
    const { them, you, plan, foe, stage, hoop, rim } = this;
    const { who, h } = them;
    const { random } = this.ctx;
    this.clock += dt;
    this.mindIn -= dt;
    const d = this.toRing(them.at);
    const near = flat(you.at, them.at);
    const front = this.front(them, you);
    const open = near > 1.9 || front < 0.2 || you.stun > 0.15;
    const feet = plan.feet * foe.feet;
    const a = stage.a(them.at.x, them.at.z),
      b = stage.b(them.at.x, them.at.z);
    who.look.set(...rim);
    h.low = near < 1.7 ? 0.55 : 0;
    const shoots = () => {
      // Too close: he may look at the ring first and wait for your jump.
      if (near < 1.7 && !this.tried && random() < plan.fakes) {
        this.tried = true;
        this.mind = 'wait';
        this.mindIn = 0.62;
        this.fake(them);
        return;
      }
      this.tried = false;
      this.shoot(
        them,
        clamp(0.7 + this.bell() * plan.spread * 1.35, 0.25, 0.97),
      );
    };
    if (who.busy) {
      who.push(dt, 0, 0, 12);
      this.faceRing(dt, them);
      return;
    }
    if (h.pose === 'hold' && this.mindIn < 0.25) h.put(h.side);
    if (!this.cleared && this.isOutside(them.at)) {
      this.cleared = true;
      this.moment({ what: 'clear', by: 'them' });
      this.mind = 'wait';
      this.mindIn = 0.4;
    }
    let ta = a,
      tb = b,
      speed = 0;
    switch (this.mind) {
      case 'clear': {
        if (h.pose === 'hold') h.put(h.side);
        ta = hoop.a - TOP - 0.2;
        tb = b * 0.5;
        speed = RUN * feet;
        break;
      }
      case 'wait':
      case 'probe': {
        // A look at you: a step to one side, then a decision.
        ta = Math.min(a, hoop.a - 6.6);
        tb = clamp(b + this.go * 1.4, -4, 4);
        speed = this.mind === 'probe' ? 1.9 * feet : 0;
        if (this.mindIn > 0) break;
        const away = d > 7.4 ? 0.35 : 1;
        if (
          open &&
          d < 7.8 &&
          random() < (0.55 + 0.35 * (foe.shot - 1)) * away * 1.2
        ) {
          shoots();
          return;
        }
        if (
          random() <
          0.3 + (this.mind === 'probe' ? 0.35 : 0) + foe.drive * 0.25
        ) {
          this.mind = 'drive';
          // To the side you do not stand on.
          const lean = stage.b(you.at.x, you.at.z) - b;
          this.go =
            Math.abs(lean) > 0.25
              ? lean > 0
                ? -1
                : 1
              : random() < 0.5
                ? 1
                : -1;
          this.mindIn = 2.6;
          this.stuck = 0;
        } else {
          this.mind = 'probe';
          this.mindIn = 0.5 + random() * 0.8;
          this.go = -this.go as 1 | -1;
          if (near < 2.6 && random() < 0.55)
            this.crossover(them, this.crossOf(them));
        }
        break;
      }
      case 'drive': {
        ta = hoop.a - 0.7;
        tb = this.go * clamp(0.9 + (d - 2) * 0.32, 0.7, 2.6);
        speed = (them.wind > 0.1 ? 5.4 : RUN) * feet;
        them.wind = Math.max(0, them.wind - dt / 2.2);
        const shut = near < 1.15 && front > 0.35 && you.stun <= 0;
        if (shut) this.stuck += dt;
        else this.stuck = Math.max(0, this.stuck - dt * 0.5);
        if (d < 3.3 && (!shut || d < 1.7)) {
          shoots();
          return;
        }
        if (this.stuck > 0.38 + 0.2 * random()) {
          this.stuck = 0;
          const r = random();
          if (r < 0.42) {
            this.crossover(them, this.crossOf(them));
            this.go = -this.go as 1 | -1;
          } else if (r < 0.75 && d < 6.4) {
            shoots();
            return;
          } else {
            this.mind = 'space';
            this.mindIn = 0.8;
          }
        }
        if (this.mindIn <= 0) this.mind = 'probe';
        break;
      }
      case 'space': {
        ta = hoop.a - 6.3;
        tb = b + this.go * 0.8;
        speed = RUN * feet;
        if (near > 2 || this.mindIn <= 0) {
          this.mind = 'wait';
          this.mindIn = 0;
        }
        break;
      }
    }
    // Nobody holds the ball for ever.
    if (this.cleared && this.clock > 10 && d < 7.6) {
      shoots();
      return;
    }
    if (this.mind !== 'drive') them.wind = Math.min(1, them.wind + dt / 2.5);
    stage.p(ta, tb, 0, p);
    const far = flat(p, them.at);
    this.push(
      dt,
      them,
      p.x - them.at.x,
      p.z - them.at.z,
      Math.min(speed, far * 4),
      14,
    );
    if (h.cross !== 'spin') {
      if (them.speed > 2.2) who.face(dt, yawOf(who.vx, who.vz), 8);
      else this.faceRing(dt, them, 7);
    }
  }

  // ------------------------------------------------------------------ frame

  update(dt: number) {
    if (this.done || this.pause.holds(dt)) {
      if (this.pause.open) this.words();
      return;
    }
    const { stage, you, them, ctx } = this;
    if (
      this.arrival.waits(dt, [you.who, them.who], ctx.renderer) &&
      this.phase !== 'menu'
    )
      return;
    this.t += dt;
    this.toldFor -= dt;
    this.hintFor -= dt;
    this.screen.tick(dt);
    for (const m of this.men) m.update(dt);
    if (this.place !== 'held') {
      this.planIn -= dt;
      if (this.planIn <= 0) {
        this.planIn = 0.12;
        this.path.plan(this.f);
      }
    }
    switch (this.phase) {
      case 'menu':
        you.who.push(dt, 0, 0);
        you.who.look.copy(ctx.camera.position);
        them.who.push(dt, 0, 0);
        them.who.look.copy(ctx.camera.position);
        // A small show: the ball changes hands now and then.
        if (this.t > 3.1) {
          this.t = 0;
          you.h.switchHand(
            (['front', 'legs', 'back'] as const)[Math.floor(ctx.random() * 3)]!,
          );
        }
        break;
      case 'walk': {
        const greets = this.entrance.update(dt, you, them);
        if (greets) {
          this.owner = undefined;
          this.place = 'dead';
          this.f.launch(0, 0, 0);
          playSound('applause', { strength: 0.25 });
        }
        if (this.entrance.over || this.skips()) this.check('you');
        break;
      }
      case 'check':
        for (const m of this.men) {
          m.who.push(dt, 0, 0);
          const o = this.rival(m).at;
          m.who.look.set(o.x, o.y + 1.5, o.z);
        }
        this.checks();
        break;
      case 'live':
        this.play(dt);
        this.think(dt);
        this.bounds(dt);
        break;
      default:
        for (const m of this.men) {
          if (m.shot && !m.who.busy) m.shot = undefined;
          if (m.shot) this.shooting(dt, m);
          else m.who.push(dt, 0, 0, 7);
          m.who.look.copy(
            this.phase === 'end' ? ctx.camera.position : this.rival(m).at,
          );
          m.who.look.y += this.phase === 'end' ? 0 : 1.5;
        }
        // The winner is still glad while the words stand there.
        if (this.phase === 'end') {
          const winner = this.man(winnerOf(this.match) ?? 'you');
          if (!winner.who.busy) winner.joy();
        }
        if (this.phase === 'score') this.scored();
        else if (
          this.phase === 'end' &&
          (this.t > 3.4 || (this.t > 0.8 && this.skips()))
        )
          this.finish();
    }
    if (this.phase !== 'replay') this.fly(dt);
    for (const m of this.men) m.h.update(dt);
    if (this.phase === 'live') for (const m of this.men) this.grabs(m);
    stage.update(dt, this.f);
    this.hold(dt);
    this.hoop.update(dt);
    if (this.phase === 'replay') {
      const on = this.replay.show(dt * SLOW, this.f);
      if (on) {
        const { x, y, z: w } = this.replay.speed;
        this.hoop.shown(this.f, x, y, w);
      }
      if (!on || (this.t > 0.3 && this.skips())) this.goOn();
    } else if (this.phase === 'live' || this.phase === 'score')
      this.replay.keep(dt, this.f);
    this.draw(dt);
    this.film(dt);
    this.words();
  }

  protected finish() {
    const { you, them } = this.match;
    this.done = {
      summary: `You ${you > them ? 'won' : 'lost'} ${you}–${them} against ${this.foe.name}`,
      score: { you, them },
    };
  }

  private draw(dt: number) {
    const { stage, f, shown } = this;
    const { y } = stage.court;
    if (this.place === 'held' || this.phase === 'replay') {
      shown.position.set(f.x, f.y, f.z);
      shown.quaternion.set(f.qx, f.qy, f.qz, f.qw);
    } else stage.show(shown, f);
    if (this.off.lengthSq() > 1e-7) {
      this.off.multiplyScalar(Math.exp(-14 * dt));
      if (this.place !== 'held') shown.position.add(this.off);
    }
    stage.spots.put(0, f.x, y, f.z, 0.13, f.y - y, 0.5);
    this.men.forEach((m, i) => {
      const { position } = m.who.root;
      if (m.who.root.visible)
        stage.spots.put(
          i + 1,
          position.x,
          y,
          position.z,
          0.34,
          position.y - y,
          0.34,
        );
      else stage.spots.hide(i + 1);
    });
  }

  // ----------------------------------------------------------------- camera

  /** For somebody who only looks on: a place of its own, and how wide it sees. */
  protected aside?(dt: number, at: Vector3, look: Vector3): number | undefined;
  private film(dt: number) {
    const { stage, hoop, f, dir, focus, you, them } = this;
    let fov = 50,
      rate = 6;
    const wide = this.aside?.(dt, at, look);
    if (wide) fov = wide;
    else if (this.phase === 'menu') {
      // Both a little right of the middle: the left belongs to the choices.
      stage.p(hoop.a - 9.1, -0.5, 1.45, at);
      stage.p(hoop.a - 5, -1.25, 0.82, look);
      fov = 46;
    } else if (this.phase === 'walk') this.entrance.view(at, look);
    else if (this.phase === 'end') {
      stage.p(hoop.a - 1.0 + this.t * 0.12, 0.1, 1.5, at);
      stage.p(hoop.a - 4.4, 0.1, 1.1, look);
      fov = 46;
    } else if (this.phase === 'replay') {
      // From under the ring, up along the flight of the ball.
      stage.p(hoop.a + 0.25, 1.15, 0.9, at);
      look.set(...hoop.rim);
      look.y -= 0.25;
      p.set(f.x, f.y, f.z);
      look.lerp(p, 0.4);
      fov = 66;
    } else {
      // Behind the one with the ball, a little beside him, ring in the picture.
      const m =
        this.owner ??
        (this.place === 'shot' || this.phase === 'score'
          ? this.from?.man
          : undefined);
      const main = this.phase === 'check' ? this.man(this.attack) : m;
      if (main) p.copy(main.at);
      else p.set(f.x, 0, f.z).lerp(you.at, 0.5);
      // A little towards the other one, so that both stay in the picture.
      p.lerp((main === you ? them : you).at, 0.16);
      p.y = 0;
      if (this.cut) focus.copy(p);
      focus.lerp(p, 1 - Math.exp(-7 * dt));
      stage.p(hoop.a + 3.4, 0, 0, q);
      q.sub(focus);
      q.y = 0;
      q.normalize();
      if (this.cut) dir.copy(q);
      dir.lerp(q, 1 - Math.exp(-5 * dt)).normalize();
      // Near the ring the picture looks up a little, far away it looks down.
      const far = clamp((this.toRing(focus) - 1.5) / 5, 0, 1);
      const back = 4,
        beside = 1.05,
        drop = 1.3 + 0.95 * far;
      at.set(
        focus.x - dir.x * back - dir.z * beside,
        stage.court.y + 2.45,
        focus.z - dir.z * back + dir.x * beside,
      );
      look.set(
        at.x + dir.x * 9 + dir.z * beside * 0.9,
        at.y - drop,
        at.z + dir.z * 9 - dir.x * beside * 0.9,
      );
      rate = 16;
    }
    inside(stage.court, at, 0.3);
    if (this.cut) {
      this.cut = false;
      stage.cutTo(at, look);
    }
    stage.film(dt, at, look, fov, rate);
  }

  // ----------------------------------------------------------------- screen

  /** What works now, for the sign at the edge. */
  private keys(): Keys {
    const { you, them, owner, phase } = this;
    if (phase === 'check') return this.attack === 'you' ? ATTACK : GUARD;
    if (phase !== 'live') return SKIP;
    if (owner === you) return you.shot ? SHOOTS : this.cleared ? ATTACK : CLEAR;
    return owner === them ? GUARD : LOOSE;
  }
  /** When the hint to steal was last there. */
  private hinted = -9;
  /** The key for exactly this moment, in the middle of the picture. */
  private tip() {
    const { you, them, owner, f } = this;
    if (this.phase !== 'live' || owner !== them || you.who.busy) return NONE;
    if (them.shot) return flat(them.at, you.at) < 2.2 ? BLOCK_NOW : NONE;
    const open =
      !them.h.inHand && Math.hypot(f.x - you.at.x, f.z - you.at.z) < 1.25;
    if (!open || you.stun > 0 || you.calm > 0) return NONE;
    this.hinted = this.ctx.input.time;
    return STEAL_NOW;
  }
  /** Names on the strip, and what stands under them. */
  protected names(): [us: [string, string], them: [string, string]] {
    return [
      ['You', 'blue'],
      [this.foe.name, LEVELS[this.level].name.toLowerCase()],
    ];
  }
  protected words() {
    const { screen, match, you, owner, phase } = this;
    if (phase === 'menu') {
      screen.duel(undefined);
      screen.keys(NONE);
      screen.big('');
      screen.forget();
      screen.shot(undefined, 0);
      return;
    }
    const [us, them] = this.names();
    screen.duel({
      us: {
        name: us[0],
        score: match.you,
        on: this.attack === 'you',
        note: lastPoint(match, 'you') ? 'one basket to win' : us[1],
      },
      them: {
        name: them[0],
        score: match.them,
        on: this.attack === 'them',
        note: lastPoint(match, 'them') ? 'one basket to win' : them[1],
      },
      middle: [`${match.to}`, 'first to'],
      marks: match.marks.slice(-9).map((s) => (s === 'you' ? 'us' : 'them')),
      colors: KITS,
    });
    const { told } = this;
    if (phase === 'replay')
      screen.big('Replay', 'Click to skip', 'plain', 'is-court');
    else if (phase === 'walk' && this.toldFor <= 0) screen.big('');
    else if (this.toldFor > 0)
      screen.big(
        told.word,
        told.sub,
        told.tone,
        `${told.sort} is-court`.trim(),
      );
    else screen.big('');
    const shot = you.shot;
    const holds = shot && owner === you && shot.at === undefined;
    screen.shot(
      holds ? shot.zone : undefined,
      holds ? clamp(shot.t / you.bar, 0.001, 1) : 0,
      phase === 'walk'
        ? 'Click to skip'
        : this.hintFor > 0
          ? this.hint
          : phase === 'live' && owner === you && !this.cleared
            ? 'Take it behind the arc'
            : '',
    );
    screen.keys(this.tip());
  }

  hud(): MiniGameHud {
    const menu = this.pause.hud(
      'Basketball',
      `${this.match.you} – ${this.match.them} against ${this.foe.name}`,
    );
    if (menu) return menu;
    if (this.phase === 'menu')
      return {
        own: true,
        score: 'Basketball',
        status: '',
        help: 'Arrow keys and Enter work too',
        setup: this.settings(),
      };
    return {
      own: true,
      score: `${this.match.you} – ${this.match.them}`,
      status: `First to ${this.match.to} · ${this.attack === 'you' ? 'your ball' : `${this.foe.name} has the ball`}`,
      keys: this.keys(),
      help: 'WASD run · Shift burst · Space crossover, in defence jump · Hold left mouse to shoot, let go in the green · Right mouse fake · F steal · Esc pause',
    };
  }
  result() {
    return this.done;
  }
  dispose() {
    this.screen.dispose();
    this.stage.dispose();
  }
}

const roll = new Vector3();
/** Turns the drawn ball a little about an axis (rad). */
function turn(f: Flight, x: number, y: number, z: number) {
  const { qx, qy, qz, qw } = f;
  f.qx += 0.5 * (x * qw + y * qz - z * qy);
  f.qy += 0.5 * (y * qw + z * qx - x * qz);
  f.qz += 0.5 * (z * qw + x * qy - y * qx);
  f.qw += 0.5 * (-x * qx - y * qy - z * qz);
  const n = 1 / Math.hypot(f.qx, f.qy, f.qz, f.qw);
  f.qx *= n;
  f.qy *= n;
  f.qz *= n;
  f.qw *= n;
}
