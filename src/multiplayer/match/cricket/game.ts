import {
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import type { InputAction } from '../../../systems/input-map';
import { aimWithMouse } from '../../../state/mouse-lock';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../../../minigames/types';
import { Arrival } from '../../../minigames/sports/athlete';
import type {
  Athlete,
  Motion,
  Stance,
} from '../../../minigames/sports/athlete';
import {
  CRICKET,
  VOLLEYBALL_NET,
  cricketCourt,
} from '../../../minigames/sports/courts';
import { BALLS, STEP } from '../../../minigames/sports/flight';
import { Debris, catchFor } from '../../../minigames/sports/keeping';
import {
  BAT_DRIVE,
  BAT_LOFT,
  BAT_READY,
  BOWL,
  CATCH,
  CHEER,
  CROUCH,
  DISMAY,
  DIVE_LEFT,
  DIVE_RIGHT,
  FIELD_READY,
  PICK_UP,
  SIGNAL_FOUR,
  SIGNAL_OUT,
  SIGNAL_SIX,
  THROW,
} from '../../../minigames/sports/motion';
import {
  BAT_BLOCK,
  BAT_CUT,
  BAT_GLANCE,
  BAT_PULL,
  BAT_SWEEP,
  FREE_HANDS,
  RUN_WITH_BAT,
} from '../../../minigames/sports/motion-cricket';
import type { Streak } from '../../../minigames/sports/effects';
import { Stage, clamp } from '../../../minigames/sports/stage';
import {
  bowlerOf,
  callFor,
  chooseBall,
  chooseField,
  chooseShot,
  LEVELS,
  moveField,
  placeField,
  reachOf,
  nerveOf,
  wantsRun,
} from './ai';
import type { FieldName, Level, Memory, Spot, State } from './ai';
import {
  DEG,
  EDGE,
  GOOD,
  PERFECT,
  timingWord,
  TOO_SOON,
  wrap,
} from './batting';
import type { How, ShotName, Stroke } from './batting';
import {
  batPlane,
  delivery,
  GREEN,
  KINDS,
  letGo,
  LINE,
  release,
  RUNUP,
} from './bowling';
import type { Delivery } from './bowling';
import { groundOf } from './ground';
import {
  ballsLeft,
  count,
  ending,
  inningsOver,
  matchOver,
  needed,
  newMatch,
  nextInnings,
  now,
  overs,
  scoreOf,
  situation,
  target,
  thisOver,
  verdict,
} from './match';
import type { Match, Side } from './match';
import { BOWLERS, THEM, US } from './people';
import type { Batter, Bowler } from './people';
import { FIELDING, Play } from './play';
import type { Event, Ground, Setup } from './play';
import { Screen } from './screen';
import type { Bar, Tone } from './screen';
import { lighterPicture } from './sharpness';

// Cricket on the cricket ground: a short match against another side. You bat
// (aim with the mouse, click when the ball is at the bat, call the runs) and
// you bowl (set the mark, run in, let go in the green). What happens is worked
// out in play.ts; this file reads the hands, moves the people and the camera.

/** The view turns the aim: this much more, so all sides are in reach. */
const GAIN = 1.7;
const CLAY = 0xb8a079;
const SPEED = 5.4;
/** Share of the normal speed in a replay. */
const SLOW = 0.4;

const MOTIONS: Record<ShotName, Motion> = {
  'straight drive': BAT_DRIVE,
  'cover drive': BAT_DRIVE,
  'on drive': BAT_DRIVE,
  'big hit': BAT_LOFT,
  cut: BAT_CUT,
  'late cut': BAT_CUT,
  pull: BAT_PULL,
  sweep: BAT_SWEEP,
  glance: BAT_GLANCE,
  block: BAT_BLOCK,
};

/** Metres the bowler still has to run, `t` seconds after he set off. */
const RUN = (() => {
  const list: number[] = [];
  const gather = RUNUP - BOWL.contact;
  const speed = (t: number) =>
    t < gather
      ? SPEED * Math.min(1, (t / 0.75) ** 0.8)
      : SPEED + (2.3 - SPEED) * Math.min(1, (t - gather) / 0.42);
  let d = 0;
  for (let t = RUNUP; t > -0.01; t -= 0.01) {
    list.push(d);
    d += speed(Math.max(0, t - 0.005)) * 0.01;
  }
  return list;
})();
/** Metres before the crease, `before` seconds before the ball should leave. */
function runLeft(before: number) {
  const i = clamp(before / 0.01, 0, RUN.length - 1);
  const k = Math.min(RUN.length - 2, Math.floor(i));
  return RUN[k]! + (RUN[k + 1]! - RUN[k]!) * (i - k);
}

type Phase =
  'menu' | 'ready' | 'runup' | 'play' | 'result' | 'replay' | 'break' | 'end';

interface Ask {
  text: string;
  options: string[];
  pick: (i: number) => void;
}

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const turned = new Quaternion();
const UP = new Vector3(0, 1, 0);

const FIELDS: readonly { id: FieldName; name: string }[] = [
  { id: 'attack', name: 'Close field' },
  { id: 'normal', name: 'Normal field' },
  { id: 'defend', name: 'Deep field' },
];
export const spotsOf = (f: FieldName) =>
  CRICKET.fields[f] as unknown as readonly Spot[];

export class Cricket implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly ground: Ground;
  private readonly screen: Screen;

  phase: Phase = 'menu';
  level: Level = 'normal';
  match: Match | undefined;
  /** The ball that is being played (or got ready). */
  play!: Play;
  /** Seconds after the hand let go, or before it (negative). */
  clock = 0;
  /** Counts every ball, for tests and for "once per ball". */
  balls = 0;
  /** You bat in this innings. */
  batting = true;
  /** Everything that came of the last ball, for tests. */
  last: { word: string; stroke?: Stroke | undefined } | undefined;

  private ask: Ask | undefined;
  protected wait = 0;
  private share = 0;
  private bowlerNow: Bowler = BOWLERS[0]!;
  protected next: Delivery | undefined;
  protected past: Memory[] = [];
  protected hits: { deg: number; high: boolean }[] = [];
  protected field: FieldName = 'normal';
  /** Index in KINDS of the ball you bowl. */
  private kind = 0;
  /** Where your ball should land. */
  readonly mark = { x: 0, z: 0 };
  private keyAim = 0;
  /** How far from the right moment your hand let go. */
  protected slip = 0;
  private home = 0;
  protected word = '';
  protected told: { word: string; sub: string; tone: Tone } | undefined;
  private barAt: number | undefined;
  private replayed = false;
  /** How bold their batters run on this ball. */
  protected nerve = 0;
  private thinkIn = 0;
  private calls = '';
  private done: MiniGameResult | undefined;

  // ---- what is drawn
  private readonly shown: Object3D;
  private readonly streak: Streak;
  private readonly wickets: Debris[] = [];
  protected readonly you: Athlete;
  /** You, two of yours; two of theirs. */
  protected readonly ours: Athlete[] = [];
  protected readonly theirs: Athlete[] = [];
  private seats = new Map<number, Athlete>();
  protected readonly fielders: Athlete[] = [];
  protected readonly keeper: Athlete;
  private readonly theirBowler: Athlete;
  private readonly umpire: Athlete;
  /** In the order of `play.men`, and of `play.runners`. */
  protected men: Athlete[] = [];
  private readonly arrival = new Arrival();
  protected coming = false;
  protected pair: Athlete[] = [];
  private readonly gear: Object3D[] = [];
  /** Bat, helmet, pads and gloves of everybody who can bat. */
  protected readonly kit = new Map<Athlete, Object3D[]>();
  private geared = true;
  /** Way from the worked-out ball to the drawn one: hands are never exact. */
  private readonly off = new Vector3();
  private carried = false;
  private readonly arrow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly closing: Mesh<RingGeometry, MeshBasicMaterial>;
  private cutIn = Infinity;
  private readonly sharpAgain = lighterPicture();

  constructor(
    readonly ctx: MiniGameContext,
    readonly mode: string,
  ) {
    const stage = (this.stage = new Stage(ctx, cricketCourt(ctx.venue), 14));
    const { shop, court } = stage;
    this.ground = groundOf(court);
    this.screen = new Screen(this.ground);
    stage.hidePlayer();
    stage.watch('cricket');
    stage.equip('cricket', () => {
      const m = this.match;
      if (!m) return { left: '0/0', line: 'Overs 0.0' };
      const i = now(m),
        aim = target(m);
      return {
        left: scoreOf(i),
        line: `Overs ${overs(i.balls)}${aim === undefined ? '' : `   Target ${aim}`}`,
      };
    });
    const { half } = this.ground;

    // The still stumps of the campus, and the concrete block that stands for
    // the other wicket (art/south.py), make room for ones that can fly.
    stage.cut(
      'south',
      ['cream', 'cement'],
      [-1, 1].map((e) =>
        stage.box(e * half, 0, court.y + 0.4, [0.24, 0.5, 0.24]),
      ),
      'cricket',
    );
    // Nobody leaves the volleyball net standing in the outfield.
    stage.cut(
      'south',
      VOLLEYBALL_NET.materials,
      [VOLLEYBALL_NET.box],
      'volleyball',
    );
    // Loose bricks lie on the pitch: nobody plays between them.
    stage.cut(
      'south',
      ['terracotta'],
      [stage.box(0, 0, court.y, [half + 2, 0.4, court.width / 2 + 1])],
      'cricket-bricks',
    );
    for (const end of [-1, 1]) {
      const w = shop.wicket(CRICKET.drawn.stumpGap);
      stage.p(end * half, 0, 0, w.group.position);
      w.group.rotation.y = Math.atan2(-court.u[1], court.u[0]);
      stage.root.add(w.group);
      const d = new Debris();
      w.stumps.forEach((s) => d.add(s, 0.02));
      w.bails.forEach((b) => d.add(b, 0.01));
      this.wickets.push(d);
    }
    this.shown = shop.ball('cricket');
    stage.root.add(this.shown);
    this.streak = stage.streak(BALLS.cricket.radius, 0xffe9e0);
    this.streak.strength = 0.32;

    // ---- people
    this.you = this.batter('you', stage.avatar.outfitColor, 0x16324f, true);
    this.ours.push(
      this.you,
      this.batter('ours-1', '#5f86a8', 0x16324f),
      this.batter('ours-2', '#3f6d8f', 0x16324f),
    );
    this.theirs.push(
      this.batter('theirs-1', '#a34a3c', 0x5a1c18),
      this.batter('theirs-2', '#b8663f', 0x5a1c18),
    );
    const whites = '#e8e6dc';
    for (let i = 0; i < CRICKET.fields.normal.length; i += 1)
      this.fielders.push(
        stage.athlete(`cricket-field-${i}`, whites, FIELD_READY),
      );
    this.keeper = stage.athlete('cricket-keeper', whites, CROUCH);
    this.pads(this.keeper, true);
    this.theirBowler = stage.athlete('cricket-bowler', whites, FREE_HANDS);
    this.umpire = stage.athlete('cricket-umpire', '#2b3138', FREE_HANDS);

    // ---- marks on the ground
    const flat = (color: number, opacity: number) =>
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
    // Starts at the feet and points along −Z, narrow at the far end.
    const blade = new PlaneGeometry(0.34, 5, 1, 1)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, -3.4);
    const pos = blade.getAttribute('position');
    for (let i = 0; i < pos.count; i += 1)
      if (pos.getZ(i) < -3) pos.setX(i, pos.getX(i) * 0.15);
    this.arrow = new Mesh(blade, flat(0xffc978, 0.75));
    this.ring = new Mesh(
      new RingGeometry(0.13, 0.2, 28).rotateX(-Math.PI / 2),
      flat(0xffe0a0, 0.85),
    );
    this.closing = new Mesh(
      new RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2),
      flat(0xffffff, 0.8),
    );
    for (const m of [this.arrow, this.ring, this.closing]) {
      m.visible = false;
      m.renderOrder = 2;
      stage.root.add(m);
    }

    this.begin();
  }

  protected batter(id: string, shirt: string, cap: number, you = false) {
    const { stage } = this;
    const { shop } = stage;
    const who = stage.athlete(
      `cricket-${id}`,
      shirt,
      RUN_WITH_BAT,
      you ? 'you' : 'other',
    );
    const bat = shop.bat(you ? 0x8c2a22 : 0x2a4a7a);
    const helmet = shop.helmet(0.104, cap);
    who.holdThing(bat);
    who.wear(helmet, 'head', undefined, new Vector3(0, 0.062, -0.002));
    const pads = this.pads(who);
    this.kit.set(who, [bat, helmet, ...pads]);
    if (you) this.gear.push(bat, helmet, ...pads);
    return who;
  }
  private pads(who: Athlete, keeps = false): Object3D[] {
    const { shop } = this.stage;
    const list: Object3D[] = [];
    for (const [s, k] of [
      ['l', -1],
      ['r', 1],
    ] as const) {
      const pad = shop.pad(0.43, k),
        glove = keeps ? shop.keeperGlove(k) : shop.glove(k);
      who.wear(pad, `calf_${s}`, `foot_${s}`);
      who.wear(glove, `hand_${s}`, `middle_01_${s}`);
      list.push(pad, glove);
    }
    return list;
  }

  // ------------------------------------------------------------ before a match

  protected begin() {
    const r = this.ctx.random;
    if (this.mode === 'match') {
      const level = (go: () => void): Ask => ({
        text: 'How good is the other side?',
        options: Object.values(LEVELS).map((l) => l.name),
        pick: (i) => {
          this.level = (Object.keys(LEVELS) as Level[])[i]!;
          go();
        },
      });
      this.ask = {
        text: 'How long is the match?',
        options: ['2 overs each', '5 overs each', '10 overs each'],
        pick: (i) => {
          const o = [2, 5, 10][i]!;
          this.ask = level(() => this.toss(o));
        },
      };
    } else if (this.mode === 'bowling') {
      this.ask = {
        text: 'You defend a small score with two overs. Who bats?',
        options: Object.values(LEVELS).map((l) => l.name),
        pick: (i) => {
          this.level = (Object.keys(LEVELS) as Level[])[i]!;
          const [from, more] = [
            [11, 5],
            [18, 6],
            [21, 7],
          ][i]!;
          this.start(2, 3, 'them', from! + Math.floor(r() * more!));
        },
      };
    } else {
      this.start(2, 3, 'you', 14 + Math.floor(r() * 7));
      return;
    }
    // Something to look at behind the questions.
    this.match = undefined;
    this.batting = true;
    this.next = delivery(this.ground, 'fast', 0, 0);
    this.play = this.newPlay();
    this.place();
  }

  private toss(o: number) {
    this.ask = {
      text: 'The toss. What do you call?',
      options: ['Heads', 'Tails'],
      pick: (call) => {
        const heads = this.ctx.random() < 0.5;
        const side = heads ? 'Heads' : 'Tails';
        if (heads === (call === 0)) {
          this.ask = {
            text: `${side}: you won the toss. What do you do?`,
            options: ['Bat first', 'Bowl first'],
            pick: (i) => this.start(o, 5, i === 0 ? 'you' : 'them'),
          };
          return;
        }
        const first: Side = this.ctx.random() < 0.5 ? 'them' : 'you';
        this.ask = {
          text: `${side}: they won the toss and ${first === 'them' ? 'bat' : 'bowl'} first.`,
          options: [first === 'them' ? 'I bowl' : 'I bat'],
          pick: () => this.start(o, 5, first),
        };
      },
    };
  }

  private start(o: number, wickets: number, first: Side, given?: number) {
    this.ask = undefined;
    // The questions are answered: from now on the mouse aims.
    aimWithMouse(this.ctx);
    this.match = newMatch(
      { overs: o, wickets },
      first,
      { you: US.map((b) => b.name), them: THEM.map((b) => b.name) },
      given,
    );
    this.newInnings();
  }
  private newInnings() {
    this.past = [];
    this.hits = [];
    this.field = 'normal';
    this.seats = new Map();
    this.nextBall();
  }

  // ----------------------------------------------------------------- one ball

  protected get state(): State {
    const m = this.match!;
    return {
      needed: needed(m),
      balls: ballsLeft(m),
      wicketsLeft: m.rules.wickets - now(m).wickets,
    };
  }
  protected team(): readonly Batter[] {
    return this.batting ? US : THEM;
  }

  protected setup(): Setup {
    const m = this.match;
    const i = m && now(m);
    const team = this.team();
    const spots = spotsOf(this.field);
    return {
      ground: this.ground,
      delivery: this.next!,
      field: placeField(
        this.ground,
        this.batting ? moveField(spots, this.hits) : spots,
      ),
      legs: [team[i?.striker ?? 0]!.legs, team[i?.other ?? 1]!.legs],
      power: this.batting ? 1 : team[i?.striker ?? 0]!.power,
      skill: this.batting ? FIELDING[this.level] : FIELDING.normal,
    };
  }
  protected newPlay(): Play {
    const play = new Play(this.setup());
    play.on = (e) => this.hear(e, play);
    return play;
  }

  protected nextBall() {
    const m = this.match!;
    const i = now(m);
    const { ctx, ground } = this;
    this.batting = i.side === 'you';
    this.balls += 1;
    if (this.batting) {
      this.bowlerNow = bowlerOf(Math.floor(i.balls / 6), BOWLERS);
      this.field = chooseField(this.state);
      this.next = chooseBall(
        ground,
        this.bowlerNow,
        this.level,
        this.state,
        this.past,
        ctx.random,
      );
    } else {
      this.mark.x = this.markX(0);
      this.mark.z = -0.15;
      this.next = this.myBall();
    }
    this.prepare();
  }
  /** Everything for the ball `next`. */
  protected prepare() {
    const { ctx } = this;
    this.play = this.newPlay();
    this.phase = 'ready';
    this.wait = this.batting ? 1.3 : 0.25;
    this.clock = -RUNUP;
    this.slip = 0;
    this.told = undefined;
    this.word = '';
    this.barAt = undefined;
    this.replayed = false;
    this.keyAim = this.keyLong = 0;
    this.calls = '';
    this.home = this.stage.yaw + (this.batting ? Math.PI : 0);
    stagePlayer(this);
    for (const a of ['primary', 'secondary', 'jump', 'moveForward'] as const)
      ctx.input.consume(a);
    ctx.input.released('primary');
    this.place();
  }

  protected myBall(let_?: ReturnType<typeof letGo>): Delivery {
    const { mark, ground } = this;
    return delivery(
      ground,
      KINDS[this.kind]!.id,
      mark.x + (let_?.fuller ?? 0),
      mark.z + (let_?.wide ?? 0),
      let_,
    );
  }
  /** `up` −1…1: short to full; 0 is a good length. */
  protected markX(up: number) {
    const bat = batPlane(this.ground),
      way = bat - release(this.ground)[0];
    return bat - way * clamp(0.28 - up * 0.3, -0.01, 0.56);
  }

  /** Everybody to his place for the ball. */
  protected place() {
    const { stage, ground, play } = this;
    const { half, crease } = ground;
    const away = stage.yaw,
      home = stage.yaw + Math.PI;
    const put = (
      who: Athlete,
      a: number,
      b: number,
      yaw: number,
      stance: Stance,
    ) => {
      stage.p(a, b, 0, p);
      who.stand(stance);
      who.place(p.x, stage.court.y, p.z, yaw);
      who.root.visible = true;
    };
    for (const who of stage.athletes) who.root.visible = false;
    this.seat();
    // Side-on: the bat's side (−x of the body) towards the bowler.
    put(this.pair[0]!, crease - 0.02, 0.36, away + Math.PI / 2, BAT_READY);
    put(this.pair[1]!, -crease - 0.15, 1.5, away, RUN_WITH_BAT);
    put(this.umpire, -half - 1.7, 0.95, away, FREE_HANDS);
    this.men = this.side();
    play.men.forEach((m, k) => {
      if (k === play.bowler)
        put(this.men[k]!, -crease - runLeft(RUNUP), -0.75, away, FREE_HANDS);
      else
        put(
          this.men[k]!,
          m.x,
          m.z,
          k === play.keeper ? home : stage.yawTo(m.x, m.z, crease, 0),
          k === play.keeper ? CROUCH : FIELD_READY,
        );
    });
    this.dress(this.batting);
    this.wickets.forEach((w) => w.reset());
    this.carried = true;
    this.off.set(0, 0, 0);
    this.streak.clear();
    this.cutIn = Infinity;
    this.view(at, look);
    stage.cutTo(at, look);
  }
  /** Who fields; the keeper and the bowler come last. */
  protected side(): Athlete[] {
    return [
      ...this.fielders,
      this.keeper,
      this.batting ? this.theirBowler : this.you,
    ];
  }
  /** Bat, pads and helmet come off while you bowl. */
  protected dress(on: boolean) {
    if (on && !this.geared) for (const o of this.gear) o.visible = true;
    this.geared = on;
  }
  /** Who of the drawn people is which batter. */
  protected seat() {
    const m = this.match;
    if (!m) {
      this.pair = [this.ours[0]!, this.ours[1]!];
      return;
    }
    const i = now(m);
    const pool = this.batting ? this.ours : this.theirs;
    const two = [i.striker, i.other];
    for (const n of this.seats.keys())
      if (!two.includes(n)) this.seats.delete(n);
    for (const n of two) {
      if (this.seats.has(n)) continue;
      const taken = [...this.seats.values()];
      const free = pool.filter(
        (a) =>
          !taken.includes(a) &&
          (!this.batting || (a === this.you) === (n === 0)),
      );
      this.seats.set(n, free[0]!);
    }
    this.pair = two.map((n) => this.seats.get(n)!);
  }

  // ------------------------------------------------------------------ the hands

  /** Direction of the shot for a view; 0 straight, + the off side. */
  aimOf(yaw: number) {
    return wrap((this.home - yaw) * GAIN + this.keyAim);
  }
  /** The view for a direction (tests and the robot). */
  yawFor(aim: number) {
    return this.home - (aim - this.keyAim) / GAIN;
  }
  /** The view that puts the mark somewhere: yaw and pitch. */
  viewFor(x: number, z: number): [yaw: number, pitch: number] {
    const bat = batPlane(this.ground),
      way = bat - release(this.ground)[0];
    const up = (0.28 - (bat - x) / way) / 0.3;
    return [this.home - (z + 0.15) / 2.6, up / 3.2];
  }
  private press(action: InputAction) {
    const e = this.ctx.input.take(action);
    return e && { t: this.clock - e.ago, yaw: e.yaw };
  }
  protected skips() {
    const { input } = this.ctx;
    const a = input.take('primary'),
      b = input.take('jump'),
      c = input.take('secondary');
    return a !== undefined || b !== undefined || c !== undefined;
  }

  private steer(dt: number) {
    const { input, player } = this.ctx;
    const { forward, right } = input.axes();
    if (this.batting) {
      // Before the ball is hit A and D turn the aim too.
      if (this.phase !== 'play' || this.play.phase === 'flight')
        this.keyAim += right * 2.4 * dt;
      return;
    }
    this.keyAim += right * 0.7 * dt;
    this.keyLong = clamp(this.keyLong + forward * 0.9 * dt, -1.5, 1.5);
    this.mark.z = clamp(
      -0.15 + (this.home - player.yaw()) * 2.6 + this.keyAim,
      -1.05,
      0.8,
    );
    this.mark.x = this.markX(
      clamp(player.pitch() * 3.2 + this.keyLong, -1.1, 1.1),
    );
  }
  private keyLong = 0;

  // -------------------------------------------------------------------- frame

  update(dt: number) {
    if (this.done) return;
    const slow = this.phase === 'replay' ? SLOW : 1;
    const d = dt * slow;
    this.steer(dt);
    this.coming =
      this.phase === 'ready' &&
      this.arrival.waits(dt, this.men, this.ctx.renderer);
    if (!this.coming) this.wait -= dt;
    switch (this.phase) {
      case 'menu':
        this.choose();
        break;
      case 'ready':
        this.ready();
        break;
      case 'runup':
        this.clock += d;
        this.runup();
        break;
      case 'play':
        this.clock += d;
        this.hands();
        this.go(this.clock);
        break;
      case 'result':
        this.clock += d;
        this.go(this.clock);
        if (this.wait < 0 || (this.wait < this.skipAt && this.skips()))
          this.after();
        break;
      case 'replay':
        this.clock += d;
        this.go(this.clock);
        if (this.wait < 0 || this.skips()) this.onwards();
        break;
      case 'break':
        // What the replay began goes on: no ball hangs in the air.
        this.clock += d;
        this.go(this.clock);
        if (this.wait < 0 || (this.wait < this.skipAt && this.skips())) {
          nextInnings(this.match!);
          this.newInnings();
        }
        break;
      case 'end':
        this.clock += d;
        this.go(this.clock);
        if (this.wait < 0 || (this.wait < this.skipAt && this.skips()))
          this.finish();
        break;
    }
    if (this.done) return;
    this.people(d);
    for (const w of this.wickets) w.update(d);
    this.stage.update(d, this.shown.position);
    if (!this.geared) for (const o of this.gear) o.visible = false;
    this.draw(d);
    this.film(dt);
    this.tell(dt);
  }
  /** Clicks skip from here on (seconds before the end). */
  private skipAt = 0;

  private choose() {
    const { ask } = this;
    if (!ask) return;
    for (let i = 0; i < ask.options.length; i += 1)
      if (this.ctx.input.consume(`choice${(i + 1) as 1}`)) {
        ask.pick(i);
        return;
      }
  }

  protected ready() {
    const { input } = this.ctx;
    if (this.batting) {
      if (this.wait < 0 || (this.wait < 1 && this.skips())) {
        this.phase = 'runup';
        this.clock = -RUNUP;
      }
      return;
    }
    for (let i = 0; i < KINDS.length; i += 1)
      if (input.consume(`choice${(i + 1) as 1}`)) this.kind = i;
    FIELDS.forEach((f, i) => {
      if (!input.consume(`choice${(i + 5) as 5}`) || f.id === this.field)
        return;
      this.field = f.id;
      this.play = this.newPlay();
    });
    if (this.wait >= 0) return;
    // Held a little too early: he runs in as soon as he may.
    const e = input.take('primary', 0.6);
    if (!e || (e.ago > -this.wait && !input.isHeld('primary'))) return;
    this.phase = 'runup';
    this.clock = -RUNUP + Math.min(e.ago, -this.wait);
    this.word = '';
    input.released('primary');
  }

  protected runup() {
    const { input } = this.ctx;
    if (this.batting) {
      input.consume('primary');
      input.consume('secondary');
      input.consume('jump');
      if (this.clock < 0) return;
      this.leaves();
      this.go(this.clock);
      return;
    }
    const e = input.released('primary');
    let slip: number | undefined;
    if (e) slip = this.clock - e.ago;
    else if (this.clock > LINE + 0.02) slip = LINE + 0.02;
    if (slip === undefined) return;
    if (slip < -0.55) {
      // Let go on the way: he stops and starts again.
      this.phase = 'ready';
      this.wait = 0.25;
      this.clock = -RUNUP;
      this.place();
      this.word = 'Keep holding until the needle is in the green';
      return;
    }
    const l = letGo(slip);
    this.slip = slip;
    this.barAt = slip;
    this.word =
      l.grade === 'perfect'
        ? 'Perfect: right on the mark'
        : l.grade === 'good'
          ? 'Good ball'
          : l.grade === 'early'
            ? 'Too early: too full'
            : l.grade === 'late'
              ? 'Too late: short and slow'
              : 'Over the line: no-ball';
    this.next = this.myBall(l);
    this.play = this.newPlay();
    this.clock -= slip;
    this.answer();
    this.leaves();
    this.go(this.clock);
  }
  /** What the computer's batter does with this ball. */
  protected answer() {
    const who = this.team()[now(this.match!).striker]!;
    const shot = chooseShot(
      who,
      this.level,
      this.ground,
      this.play.plan,
      this.next!,
      this.play.men,
      this.state,
      this.past,
      this.ctx.random,
    );
    if (shot) this.play.swing(shot.at, shot.aim, shot.how);
    this.nerve = nerveOf(who.risk, this.ctx.random);
  }
  /** The ball leaves the hand. */
  protected leaves() {
    this.phase = 'play';
    this.stage.sound('swing', this.men[this.play.bowler]!.at, {
      strength: 0.3,
    });
    this.thinkIn = 0;
  }

  /** Clicks and calls while the ball is in play. */
  protected hands() {
    if (!this.batting) {
      this.ctx.input.consume('primary');
      return;
    }
    const { play } = this;
    const swing = (action: InputAction, how: How) => {
      const e = this.press(action);
      if (!e) return;
      if (e.t < play.plan.bat - TOO_SOON) {
        this.word = 'Wait: click when the ball is at the bat';
        return;
      }
      play.swing(e.t, this.aimOf(e.yaw), how);
    };
    if (play.phase === 'flight' && !play.stroke) {
      swing('primary', 'ground');
      swing('secondary', 'loft');
      swing('jump', 'block');
    } else {
      for (const a of ['jump', 'moveForward'] as const) {
        const e = this.press(a);
        if (e) play.call(e.t, 'run');
      }
    }
    const back = this.press('moveBack');
    if (back) play.call(back.t, 'back');
  }

  /** The computer calls the runs. */
  protected get robotBats() {
    return !this.batting;
  }
  /** The bat is in your hands when you look from behind it. */
  protected get yours() {
    return true;
  }
  /** Plays the ball on until `t`. */
  protected go(t: number) {
    const { play } = this;
    const n = Math.floor(t / STEP + 1e-6);
    const chase =
      this.robotBats && this.phase === 'play' ? this.nerve : undefined;
    while (play.steps < n) {
      if (chase !== undefined && play.steps % 24 === 0 && wantsRun(play, chase))
        play.call(play.t, 'run');
      play.step();
    }
    this.share = clamp(t / STEP - play.steps, 0, 1);
  }

  // --------------------------------------------------------------- what happens

  private hear(e: Event, play: Play) {
    if (play !== this.play) return;
    const { stage } = this;
    const { ball } = play;
    const live = this.phase === 'play';
    const where = stage.p(ball.x, ball.z, ball.y, q);
    // Seconds this frame is already past the event.
    const late = Math.max(0, this.clock - play.t);
    switch (e.type) {
      case 'land':
        this.bounce(e.speed, true);
        break;
      case 'bounce':
        this.bounce(e.speed, false);
        break;
      case 'swing': {
        const who = this.pair[0]!;
        const s = e.stroke;
        const inTime = Math.max(0.03, e.in - late);
        stage.sound('swing', who.at, { strength: 0.6 });
        who.playFor(MOTIONS[s.shot], inTime);
        if (s.grade !== 'miss') {
          const { plan } = play;
          const a = Math.min(
            this.ground.half - 0.08,
            batPlane(this.ground) +
              Math.max(0, play.hitAt - plan.bat) * ball.vx,
          );
          who.aiming = true;
          stage.p(a, plan.line, plan.height, who.aim);
        }
        if (!live) break;
        if (this.batting) {
          this.barAt = s.error;
          this.word =
            s.fit === 'wrong' && s.grade !== 'perfect'
              ? `${timingWord(s)} · ${s.shot}: not the shot for this ball`
              : `${timingWord(s)} · ${s.shot}`;
        }
        break;
      }
      case 'hit': {
        const s = e.stroke;
        stage.sound(
          s.grade === 'edge' ? 'cricket-edge' : 'cricket-bat',
          where,
          {
            strength:
              s.shot === 'block' ? 0.4 : s.grade === 'perfect' ? 1 : 0.7,
          },
        );
        this.cutIn = Math.abs(s.angle) > 75 * DEG ? play.t + 0.16 : Infinity;
        break;
      }
      case 'pads':
        stage.sound('ball-catch', where, { strength: 0.8 });
        break;
      case 'stumps':
        this.breakWicket(e.end, e.line, play.done === undefined && e.end === 1);
        break;
      case 'pick':
      case 'take':
        stage.sound('ball-catch', where, { strength: 0.7 });
        break;
      case 'spill':
        stage.sound('ball-catch', where, { strength: 0.5 });
        if (live) this.word = 'Dropped!';
        break;
      case 'throw':
        stage.sound('swing', where, { strength: 0.4 });
        break;
      case 'fence':
        stage.sound('goal-net', where, { strength: 0.5 });
        break;
      case 'rope':
        if (!live) break;
        stage.sound('applause', this.pair[0]!.at, {
          strength: e.runs === 6 ? 0.9 : 0.6,
        });
        break;
      case 'dead':
        if (live) this.over(play);
        break;
    }
  }
  private bounce(speed: number, onPitch: boolean) {
    const { stage, play, ctx } = this;
    const { ball } = play;
    if (speed < 0.5) return;
    stage.p(ball.x, ball.z, 0, p);
    stage.sound('ball-bounce', p, {
      ball: 'cricket',
      surface: onPitch ? 'clay' : 'grass',
      strength: Math.min(1, speed / 9),
    });
    if (onPitch)
      stage.dust.puff(
        p.x,
        stage.court.y,
        p.z,
        Math.min(0.8, speed / 9),
        CLAY,
        0,
        0,
        ctx.random,
      );
    else if (speed > 2.5)
      stage.dust.crumbs(p.x, stage.court.y, p.z, 0.35, 0x6f7a3c, ctx.random);
  }
  private breakWicket(end: 1 | -1, line: number, hard: boolean) {
    const { stage, ctx } = this;
    const w = this.wickets[end === 1 ? 1 : 0]!;
    const r = ctx.random;
    stage.p(end * this.ground.half, line, 0.5, p);
    stage.sound('cricket-stumps', p, { strength: hard ? 0.9 : 0.6 });
    // Stump space: x is +u, z is +v.
    if (hard) {
      const k = clamp(Math.round(line / CRICKET.drawn.stumpGap), -1, 1) + 1;
      w.knock(k, 4.6, 1.6, (r() - 0.5) * 1.2, 0, (r() - 0.5) * 6, -9 - r() * 4);
      if (k !== 1) w.knock(1, 0.7, 0.2, 0, 0, 0, -1.5);
      else w.knock(r() < 0.5 ? 0 : 2, 0.9, 0.3, (r() - 0.5) * 0.6, 0, 0, -1.8);
    }
    w.knock(3, 2.2 + r(), 2.6 + r(), -0.6 - r(), 14 * r(), 9, 11);
    w.knock(4, 1.2 + r(), 2.2 + r(), 0.5 + r(), 9, 12 * r(), 13);
  }

  /** The ball is dead: count it and say what it was. */
  protected over(play: Play) {
    const m = this.match!;
    const d = play.done!;
    const free = now(m).freeHit;
    const real = count(m, d);
    const { batting, stage } = this;
    this.last = { word: d.word, stroke: d.stroke };
    const b = play.setup.delivery;
    this.past.push({ kind: b.kind, x: b.x, z: b.z, runs: real.runs });
    if (real.boundary && d.stroke)
      this.hits.push({
        deg: d.stroke.angle / DEG,
        high: real.boundary === 6 || d.stroke.up > 0.3,
      });
    const ours = now(m).side === 'you';
    const good = real.out ? !ours : real.runs >= 4 ? ours : undefined;
    let sub = d.stroke && !batting ? `${d.stroke.shot}` : '';
    if (d.stroke && batting && d.stroke.grade !== 'miss')
      sub = `${d.stroke.shot} · ${timingWord(d.stroke)}`;
    if (d.out && !real.out)
      sub = free ? 'Free hit: not out' : 'No-ball: not out';
    else if (d.extra === 'noball') sub = 'No-ball: one run and a free hit';
    this.told = {
      word:
        d.out && !real.out
          ? 'Not out!'
          : d.extra === 'noball' && !d.runs
            ? 'No-ball!'
            : d.word,
      sub,
      tone: good === undefined ? 'plain' : good ? 'good' : 'bad',
    };
    this.phase = 'result';
    this.wait = real.out ? 2.6 : real.boundary ? 2.5 : 1.5;
    this.skipAt = this.wait - 0.6;
    this.calls = '';
    if (good !== undefined) stage.crowd?.react(good ? 0 : 1, true);
    else if (real.runs) stage.crowd?.react(batting ? 0 : 1);
    const { umpire } = this;
    if (real.out) {
      umpire.play(SIGNAL_OUT);
      const holder = this.men[play.holder];
      for (const f of this.men)
        if (f !== holder && !f.busy && f !== this.you)
          f.play(CHEER, this.ctx.random() * 0.2);
      this.pair[real.partner ? 1 : 0]!.play(DISMAY, 0, 0.9);
      stage.sound('applause', this.men[play.bowler]!.at, { strength: 0.45 });
    } else if (real.boundary)
      umpire.play(real.boundary === 6 ? SIGNAL_SIX : SIGNAL_FOUR);
    this.replayed = !(real.out || real.boundary === 6);
  }

  private after() {
    if (this.replayed) this.onwards();
    else this.replay();
  }

  /** The same ball once more: same clicks, slowly and from another side. */
  private replay() {
    this.replayed = true;
    const old = this.play;
    this.place();
    this.phase = 'replay';
    const play = (this.play = new Play(old.setup));
    play.on = (e) => this.hear(e, play);
    for (const i of old.inputs)
      if (i.do === 'swing') play.swing(i.at, i.aim, i.how);
      else if (i.do === 'field') play.field(i.at, i.man, i.said);
      else play.call(i.at, i.do);
    // A run out is worth seeing at its end, everything else at the bat.
    const from =
      old.done?.out === 'runout'
        ? Math.max(0, old.t - 1.4)
        : play.plan.bat - 0.4;
    this.clock = from;
    this.go(from);
    this.carried = false;
    this.wait = old.done?.boundary ? 3.4 : 3;
    this.settlePeople();
    this.view(at, look);
    this.stage.cutTo(at, look);
  }
  /** Puts everybody where the play has them, without running there. */
  private settlePeople() {
    const { stage, play } = this;
    play.men.forEach((m, k) => {
      stage.p(m.x, m.z, 0, p);
      const who = this.men[k]!;
      who.place(p.x, stage.court.y, p.z, who.yaw);
    });
  }

  protected onwards() {
    const m = this.match!;
    this.word = '';
    if (matchOver(m)) {
      const won = ending(m)?.winner;
      this.told = {
        word: verdict(m),
        sub: this.card(),
        tone: won === 'you' ? 'good' : won ? 'bad' : 'plain',
      };
      this.phase = 'end';
      this.wait = 3.2;
      this.skipAt = this.wait - 0.8;
      this.stage.sound('applause', this.you.at, { strength: 0.7 });
    } else if (inningsOver(m)) {
      const i = now(m);
      this.told = {
        word: `${i.side === 'you' ? 'You' : 'They'} made ${scoreOf(i)}`,
        sub: `${i.side === 'you' ? 'They need' : 'You need'} ${i.runs + 1} to win. ${i.side === 'you' ? 'Now you bowl.' : 'Now you bat.'}`,
        tone: 'plain',
      };
      this.phase = 'break';
      this.wait = 5;
      this.skipAt = this.wait - 0.8;
    } else this.nextBall();
  }
  private card(): string {
    return this.match!.innings.map(
      (i) =>
        `${i.side === 'you' ? 'You' : 'They'} ${scoreOf(i)} (${overs(i.balls)})`,
    ).join(' · ');
  }
  private finish() {
    const m = this.match!;
    const mine = m.innings.find((i) => i.side === 'you'),
      yours = m.innings.find((i) => i.side === 'them');
    const best = (side: Side) =>
      m.innings
        .find((i) => i.side === side)
        ?.batters.reduce((a, b) => (b.runs > a.runs ? b : a));
    const details: string[] = [];
    const me = best('you'),
      he = best('them');
    if (me) details.push(`Your best: ${me.name}, ${me.runs} (${me.balls})`);
    if (he) details.push(`Their best: ${he.name}, ${he.runs} (${he.balls})`);
    this.done = {
      summary: `${verdict(m)}. ${this.card()}`,
      score: {
        runs: mine?.runs ?? 0,
        wickets: mine?.wickets ?? 0,
        balls: mine?.balls ?? 0,
        theirs: yours?.runs ?? 0,
        won: Number(ending(m)?.winner === 'you'),
      },
      details,
    };
  }

  // ------------------------------------------------------------------- people

  private people(dt: number) {
    const { stage, play, ground } = this;
    const { ball } = play;
    const before = this.phase === 'ready' || this.phase === 'runup';
    const bowler = this.men[play.bowler]!;
    if (before || this.phase === 'menu')
      q.copy(bowler.at).setY(stage.court.y + 1.3);
    else stage.p(ball.x, ball.z, ball.y, q);
    for (const who of stage.athletes) who.look.copy(q);
    if (before) stage.p(ground.crease, 0, 1, bowler.look);
    for (let k = 0; k < this.men.length; k += 1)
      if (k === play.bowler) this.bowls(dt, bowler);
      else this.fields(dt, k);
    this.bats(dt);
    if (!this.umpire.busy) this.umpire.push(dt, 0, 0);
  }

  /** Runs in, bowls, follows through; then he is a fielder like the others. */
  private bowls(dt: number, who: Athlete) {
    const { stage, play, ground } = this;
    if (this.phase === 'menu') return who.push(dt, 0, 0);
    // Counted from the moment the ball should have left.
    const arm = this.clock + (this.phase === 'runup' ? 0 : this.slip);
    const m = play.men[play.bowler]!;
    const k = clamp(arm, 0, 1);
    const a =
      -ground.crease -
      runLeft(Math.max(0, -arm)) +
      (m.home[0] + ground.crease) * (1 - (1 - k) ** 2) +
      (m.x - m.home[0]);
    const b = -0.75 + (m.home[1] + 0.75) * k + (m.z - m.home[1]);
    stage.p(a, b, 0, p);
    who.follow(dt, p.x, p.z);
    if (this.phase === 'runup' && !who.busy && arm >= -BOWL.contact)
      who.play(BOWL, arm + BOWL.contact);
    if (arm < 1 || play.phase === 'flight') who.face(dt, stage.yaw);
    else this.acts(dt, play.bowler, who);
    if (arm < 0 && who.footfall > 1.4)
      stage.dust.puff(
        who.at.x,
        stage.court.y,
        who.at.z,
        0.16,
        CLAY,
        0,
        0,
        this.ctx.random,
      );
  }

  private fields(dt: number, k: number) {
    const { stage, play } = this;
    const who = this.men[k]!,
      m = play.men[k]!;
    stage.p(m.x, m.z, 0, p);
    // A new field: they walk there.
    if (Math.hypot(p.x - who.at.x, p.z - who.at.z) > 0.7)
      who.go(dt, p.x, p.z, 7);
    else who.follow(dt, p.x, p.z);
    if (k === play.keeper && this.phase !== 'ready')
      who.stand(this.clock > 0.35 ? FIELD_READY : CROUCH);
    this.acts(dt, k, who);
  }

  /** Turning, catching, picking up and throwing. */
  private acts(dt: number, k: number, who: Athlete) {
    const { stage, play, ground } = this;
    const { ball } = play;
    const left = play.due - play.t;
    const speed = Math.hypot(who.vx, who.vz);
    const toBall = Math.atan2(-(q.x - who.at.x), -(q.z - who.at.z));
    const mine = k === play.chaser && play.holder < 0 && !play.flying;
    if (play.holder === k && play.away) {
      stage.p((play.due - play.t < 2 ? 1 : -1) * ground.half, 0, 0, p);
      who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 8);
      if (!who.busy && left < THROW.contact)
        who.playFor(THROW, Math.max(0.05, left));
      return;
    }
    who.face(
      dt,
      speed > 1.4 && !(mine && left < 0.45)
        ? Math.atan2(-who.vx, -who.vz)
        : toBall,
      speed > 1.4 ? 9 : 5,
    );
    if (play.phase === 'dead' && play.done?.out) return;
    let motion: Motion | undefined,
      due = left;
    if (play.phase === 'live' && mine && play.catching) {
      const h = Math.max(0.1, ball.y + ball.vy * left - 4.9 * left * left);
      const side = this.sideOf(who);
      motion = play.diving ? (side > 0 ? DIVE_RIGHT : DIVE_LEFT) : catchFor(h);
    } else if (play.phase === 'live' && mine) {
      if (left > -0.1 && ball.y < 1.2) motion = PICK_UP;
    } else if (play.flying) {
      const end = play.flying === 1 ? play.keeper : play.bowler;
      if (k === end) motion = CATCH;
    } else if (
      k === play.keeper &&
      play.phase === 'flight' &&
      ball.x > batPlane(ground) - 1 &&
      play.stroke?.grade !== 'perfect' &&
      play.hitAt === Infinity
    ) {
      due = (play.men[k]!.x - 0.45 - ball.x) / Math.max(2, ball.vx);
      motion = catchFor(
        Math.max(0.1, ball.y + ball.vy * due - 4.9 * due * due),
      );
    }
    if (!motion) return;
    if (!who.busy && due < motion.contact)
      who.playFor(motion, Math.max(0.05, due));
    if (who.motion !== motion) return;
    who.aiming = true;
    const t = Math.max(0, due);
    stage.p(
      ball.x + ball.vx * t,
      ball.z + ball.vz * t,
      Math.max(
        0.05,
        ball.rolling ? ball.y : ball.y + ball.vy * t - 4.9 * t * t,
      ),
      who.aim,
    );
  }
  /** Is the ball to the right of somebody (+) or to the left? */
  private sideOf(who: Athlete) {
    const { ball } = this.play;
    const t = Math.max(0, this.play.due - this.play.t);
    this.stage.p(ball.x + ball.vx * t, ball.z + ball.vz * t, 0, p);
    return who.local(p, p).x;
  }

  private bats(dt: number) {
    const { stage, play, ground } = this;
    const [striker, partner] = this.pair as [Athlete, Athlete];
    const { crease } = ground;
    if (play.phase === 'flight' || this.phase === 'menu') {
      if (
        this.phase === 'play' &&
        !striker.busy &&
        !play.stroke &&
        !play.passed &&
        this.clock > play.plan.bat - 0.5
      )
        striker.windUp(BAT_DRIVE, 0.14);
      if (play.passed) striker.relax();
      striker.push(dt, 0, 0);
      // The partner backs up while the ball is on its way.
      const out = clamp((this.clock - 0.1) / 0.6, 0, 1) * 0.9;
      stage.p(-crease - 0.15 + out, 1.5, 0, p);
      partner.follow(dt, p.x, p.z);
      return;
    }
    play.runners.forEach((r, i) => {
      const who = i ? partner : striker;
      const runs = r.v > 0.6;
      const lane = i ? 1.6 : 0.95;
      const b0 = stage.b(who.at.x, who.at.z);
      const b = runs ? b0 + clamp(lane - b0, -2.2 * dt, 2.2 * dt) : b0;
      stage.p(r.x - (i ? 0.15 : 0.02), b, 0, p);
      who.follow(dt, p.x, p.z);
      if (runs) {
        who.stand(RUN_WITH_BAT);
        // Whatever the arms were doing, the legs have to go now.
        if (who.motion && who.motion !== DISMAY && who.untilContact < -0.12)
          who.t = Math.max(who.t, who.motion.seconds - 0.3);
        stage.p(r.end * ground.half, lane, 0, p);
        who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 11);
      } else if (!who.busy && (i || play.legs)) {
        who.face(dt, Math.atan2(-(q.x - who.at.x), -(q.z - who.at.z)), 5);
      }
    });
  }

  // ------------------------------------------------------------------ pictures

  private draw(dt: number) {
    const { stage, play, shown, off } = this;
    const { ball } = play;
    const k = this.share;
    stage.p(
      ball.px + (ball.x - ball.px) * k,
      ball.pz + (ball.z - ball.pz) * k,
      ball.py + (ball.y - ball.py) * k,
      at,
    );
    const waits =
      this.phase === 'ready' || this.phase === 'runup' || this.phase === 'menu';
    const hand = waits
      ? this.men[play.bowler]
      : play.holder >= 0
        ? this.men[play.holder]
        : undefined;
    if (hand) {
      hand.palm(1, p);
      if (waits) shown.position.copy(p);
      else shown.position.lerp(p, this.carried ? 1 : 1 - Math.exp(-22 * dt));
      if (shown.position.distanceTo(p) < 0.04) this.carried = true;
      off.copy(shown.position).sub(at);
    } else {
      if (this.carried) off.clampLength(0, 0.8);
      this.carried = false;
      off.multiplyScalar(Math.exp(-13 * dt));
      shown.position.copy(at).add(off);
      turned.setFromAxisAngle(
        UP,
        Math.atan2(-stage.court.u[1], stage.court.u[0]),
      );
      shown.quaternion
        .set(ball.qx, ball.qy, ball.qz, ball.qw)
        .premultiply(turned);
    }
    stage.readable(shown, 6, 2.6);
    const { x, y, z } = shown.position;
    if (hand) this.streak.clear();
    else this.streak.update(dt, x, y, z, ball.speed, this.ctx.camera);
    const floor = stage.court.y;
    stage.spots.put(0, x, floor, z, 0.06, y - floor, 0.55);
    let n = 1;
    for (const m of stage.athletes)
      if (m.root.visible && n < 14)
        stage.spots.put(n++, m.at.x, floor, m.at.z, 0.34, 0, 0.32);
    for (; n < 14; n += 1) stage.spots.hide(n);

    // ---- marks on the ground
    const { arrow, ring, closing, ground } = this;
    const flies = this.phase === 'play' && play.phase === 'flight';
    const aims =
      this.batting && this.yours && (waits || flies) && this.phase !== 'menu';
    arrow.visible = aims;
    if (aims) {
      stage.p(ground.crease, 0, 0.012, arrow.position);
      arrow.rotation.y =
        stage.yaw + Math.PI - this.aimOf(this.ctx.player.yaw());
    }
    ring.visible = false;
    if (!this.batting && (waits || flies) && this.phase !== 'menu') {
      // Seen from far behind: large enough to steer.
      ring.scale.set(1.7, 1, 2.4);
      ring.rotation.y = stage.yaw + Math.PI / 2;
      stage.p(this.mark.x, this.mark.z, 0.014, ring.position);
      ring.visible = true;
    } else if (this.batting && flies && this.level !== 'hard') {
      // Where it lands, as a good eye reads it from the hand.
      const { land } = play.plan;
      if (land && !play.bowled.bounced && this.clock > 0.08) {
        ring.scale.setScalar(1);
        stage.p(land.x, land.z, 0.014, ring.position);
        ring.visible = true;
      }
    }
    const helps = this.batting && flies && !play.stroke && this.helped;
    const left = play.plan.bat - this.clock;
    closing.visible = helps && left > 0;
    if (closing.visible) {
      stage.p(batPlane(ground), play.plan.line, 0.016, closing.position);
      closing.scale.setScalar(0.22 + left * 2.2);
    }
  }
  /** A ring closes round the right moment: practice and the easy level. */
  private get helped() {
    return this.level === 'easy' || this.mode === 'batting';
  }

  /** The place the ball is played from: behind the striker or the bowler. */
  private view(from: Vector3, to: Vector3) {
    const { stage, ground } = this;
    const { half } = ground;
    if (this.phase === 'replay') {
      const out = this.play.done?.out ?? this.last?.word;
      if (out === 'BOWLED!' || out === 'bowled') {
        stage.p(half + 2.2, 1.5, 1, from);
        stage.p(half - 3, 0, 0.7, to);
      } else {
        stage.p(half - 6.5, 4.6, 1.5, from);
        stage.p(half - 1, 0, 1, to);
      }
    } else if (this.batting) {
      stage.p(half + 5.3, 0.95, 2.75, from);
      stage.p(half - 9.5, -0.1, 0.72, to);
    } else {
      stage.p(-half - 6.4, -1.5, 3.7, from);
      stage.p(half - 5.5, -0.1, 0.4, to);
    }
  }

  private film(dt: number) {
    const { stage, play, ground, shown } = this;
    this.view(at, look);
    let fov = this.batting ? 42 : 28,
      gaze = 3;
    const s = play.stroke;
    const after =
      (this.phase === 'play' ||
        this.phase === 'result' ||
        this.phase === 'end' ||
        this.phase === 'break') &&
      play.phase !== 'flight' &&
      s &&
      s.grade !== 'miss' &&
      s.shot !== 'block';
    if (this.phase === 'runup' && !this.batting) {
      // Along with the bowler, a little.
      const run = runLeft(RUNUP) - runLeft(Math.max(0, -this.clock));
      stage.p(-ground.half - 6.4 + run * 0.2, -1.5, 3.7, at);
    } else if (this.phase === 'play' && !this.batting && !after) {
      stage.p(-ground.half - 4.2, -1.5, 3.7, at);
    } else if (this.phase === 'replay') {
      if (play.phase !== 'flight') {
        look.copy(shown.position);
        gaze = 7;
      }
      fov = 38;
    } else if (after) {
      // From the other side of the bat, so the ball runs away into the picture.
      const back = s.angle + Math.PI;
      const room = Math.min(7.5, reachOf(ground, back) - 1.2);
      if (
        Math.abs(s.angle) > 75 * DEG &&
        play.t < this.cutIn &&
        this.cutIn < 99
      )
        this.view(at, look);
      else {
        // The trees behind the wicket hang low: from there no higher than the
        // place you bat from.
        const under = Math.cos(s.angle) > 0;
        const d = clamp(room, 2.6, under ? 6 : 7.5);
        stage.p(
          ground.crease - Math.cos(back) * d,
          -Math.sin(back) * d,
          under ? 2.6 : 3.5,
          at,
        );
        look.copy(shown.position);
        look.y = Math.max(look.y, stage.court.y + 0.4);
        const far = Math.hypot(look.x - at.x, look.z - at.z);
        const high = s.up > 0.3;
        fov = clamp(54 - far * 0.65, high ? 38 : 26, 50);
        // A high ball stays in the upper half: the ground is never lost.
        look.y = Math.min(
          look.y,
          at.y + far * Math.tan(((fov / 2 - 5) * Math.PI) / 180),
        );
        gaze = 6;
        if (this.cutIn < 99 && this.cutIn > 0) {
          this.cutIn = -1;
          stage.cutTo(at, look);
        }
      }
    } else if (this.phase === 'result' && play.done?.out === 'bowled') {
      stage.p(ground.half + 0.4, 0, 0.45, look);
      fov = 30;
    }
    stage.film(dt, at, look, fov, 3, gaze);
  }

  // -------------------------------------------------------------------- words

  private tell(dt: number) {
    const { screen, match: m, play } = this;
    if (!m) {
      screen.board('', '', []);
      screen.plan(undefined, 1);
      return;
    }
    const i = now(m);
    const goal = target(m);
    screen.board(
      `${i.side === 'you' ? 'You' : 'They'} ${scoreOf(i)} · ${overs(i.balls)} of ${m.rules.overs}${goal === undefined ? '' : ` · target ${goal}`}`,
      `${situation(m)} · ${this.names()}${i.freeHit ? ' · FREE HIT' : ''}`,
      thisOver(i),
    );
    const waits = this.phase === 'ready' || this.phase === 'runup';
    if (this.told) screen.big(this.told.word, this.told.sub, this.told.tone);
    else screen.big('');
    if (this.phase === 'replay') screen.big('Replay', 'Click to skip');
    this.thinkIn -= dt;
    if (this.thinkIn <= 0) {
      this.thinkIn = 0.1;
      this.calls =
        this.batting &&
        this.yours &&
        this.phase === 'play' &&
        play.phase === 'live'
          ? play.running
            ? play.more
              ? 'MORE'
              : 'S: go back'
            : callFor(play.spare())
          : '';
    }
    screen.call(
      this.calls === 'YES'
        ? 'YES! Press W and run'
        : this.calls === 'MORE'
          ? 'One more! Press W again'
          : this.calls === 'WAIT'
            ? 'Wait…'
            : this.calls === 'NO'
              ? 'NO, stay'
              : this.calls,
      this.calls === 'YES' || this.calls === 'MORE'
        ? 'yes'
        : this.calls === 'NO'
          ? 'no'
          : '',
    );
    screen.word(
      this.word ||
        (this.phase === 'ready'
          ? this.coming
            ? 'The players are coming…'
            : this.batting
              ? `${this.bowlerNow.name} bowls: ${this.bowlerNow.note}`
              : this.wait < 0
                ? 'Set the mark, then hold the left button'
                : ''
          : ''),
    );
    screen.bar(this.bar());
    screen.due(
      this.batting &&
        this.phase === 'play' &&
        play.phase === 'flight' &&
        !play.stroke
        ? play.plan.bat - this.clock
        : undefined,
    );
    screen.keys(
      !this.batting && waits
        ? [
            ...KINDS.map((k, n) => ({
              key: String(n + 1),
              text: k.name,
              on: n === this.kind,
            })),
            ...FIELDS.map((f, n) => ({
              key: String(n + 5),
              text: f.name,
              on: f.id === this.field,
            })),
          ]
        : [],
    );
    screen.plan(
      play,
      this.batting ? 1 : -1,
      this.batting && this.yours && (waits || play.phase === 'flight')
        ? this.aimOf(this.ctx.player.yaw())
        : undefined,
    );
  }
  private bar(): Bar | undefined {
    const { phase } = this;
    if (phase === 'replay' || phase === 'break' || phase === 'end')
      return undefined;
    if (this.batting) {
      if (this.barAt === undefined) return undefined;
      const w = (s: number) => clamp(0.5 + s / 0.5, 0, 1);
      return {
        fair: [w(-GOOD), w(GOOD)],
        green: [w(-PERFECT), w(PERFECT)],
        over: w(EDGE),
        needle: w(this.barAt),
      };
    }
    // The last part of the run-up is wide, so the green can be hit.
    const w = (s: number) => clamp((s + 0.9) / 1.2, 0, 1);
    return {
      fair: [w(-0.14), w(LINE)],
      green: [w(-GREEN), w(GREEN)],
      over: w(LINE),
      needle:
        this.barAt !== undefined
          ? w(this.barAt)
          : phase === 'runup'
            ? w(this.clock)
            : undefined,
    };
  }
  private names() {
    const i = now(this.match!);
    const a = i.batters[i.striker]!,
      b = i.batters[i.other]!;
    return `${a.name}* ${a.runs}, ${b.name} ${b.runs}`;
  }

  hud(): MiniGameHud {
    const { match: m, ask } = this;
    if (ask)
      return {
        score: 'Cricket match',
        status:
          this.mode === 'bowling'
            ? 'You bowl every ball. Three wickets end it.'
            : 'You bat and you bowl for your side.',
        help: 'Press a number to choose · Esc exit',
        question: { text: ask.text, options: ask.options },
      };
    if (!m) return { score: '', status: '', help: '' };
    const i = now(m);
    return {
      score: scoreOf(i),
      status: `Over ${overs(i.balls)} of ${m.rules.overs} · ${this.told?.word ?? situation(m)}`,
      help: this.batting
        ? 'Mouse or A/D: aim · Left click when the ball is at the bat · Right click: hit it high · Space: block · W: run · S: go back · Esc exit'
        : 'Mouse or WASD: where it lands · 1–4 ball · 5–7 field · Hold left to run in, let go in the green · Esc exit',
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.sharpAgain();
    this.screen.dispose();
    for (const m of [this.arrow, this.ring, this.closing]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.stage.dispose();
  }
}

/** The unseen player stands at the crease: ears and view belong to him. */
function stagePlayer(game: Cricket) {
  const { stage, ground, batting, ctx } = game;
  stage.p((batting ? 1 : -1) * ground.crease, 0.35, 0, p);
  ctx.player.teleport([p.x, stage.court.y, p.z]);
  ctx.player.setYaw(stage.yaw + (batting ? Math.PI : 0));
}

export const cricket: MiniGameDef = {
  id: 'cricket',
  title: 'Cricket',
  modes: [
    { id: 'batting', label: 'Bat: chase a target in two overs' },
    { id: 'match', label: 'A match: bat and bowl' },
    { id: 'bowling', label: 'Bowl: defend a score in two overs' },
  ],
  start: (ctx, mode) => new Cricket(ctx, mode),
};
