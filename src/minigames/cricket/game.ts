import {
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import type { InputAction } from '../../systems/input-map';
import { z } from 'zod';
import { aimWithMouse, freeMouse } from '../../state/mouse-lock';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  SetupHud,
  MiniGameResult,
  Session,
} from '../types';
import { playSound } from '../../systems/audio-events';
import { readKept, writeKept } from '../../systems/keep';
import { CommentaryVoice, stylesOf } from '../../world/commentary-voice';
import { STYLES, tonguesOf } from '../sports/commentary';
import {
  savedStyle,
  savedVoice,
  STYLE_KEY,
  VOICE_KEY,
} from '../sports/commentary-setup';
import {
  CHOICES,
  Commentary,
  fourSlots,
  shotSlot,
  sixSlots,
} from './commentary';
import type { Choice } from './commentary';
import type { Slot } from './commentary-lines';
import { Entrance } from './entrance';
import {
  BAT,
  BOWL as BOWLING,
  LET_GO,
  MORE,
  NONE,
  RUN as RUNS,
  SKIP,
} from './keys';
import type { Keys } from './keys';
import { LiveCall } from './live';
import { Arrival } from '../sports/athlete';
import type { Athlete, Motion, Stance } from '../sports/athlete';
import { CRICKET, VOLLEYBALL_NET, cricketCourt } from '../sports/courts';
import { BALLS, STEP } from '../sports/flight';
import { Debris, catchFor } from '../sports/keeping';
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
} from '../sports/motion';
import {
  APPEAL,
  BAT_BLOCK,
  BAT_CUT,
  BAT_GLANCE,
  BAT_PULL,
  BAT_SWEEP,
  DUCK,
  FREE_HANDS,
  KNEE_STOP,
  LEAVE,
  LOOK_BACK,
  RAISE_BAT,
  RUN_WITH_BAT,
  SIGNAL_NOBALL,
  SIGNAL_WIDE,
  TAP,
} from '../sports/motion-cricket';
import type { Streak } from '../sports/effects';
import { Stage, clamp } from '../sports/stage';
import {
  bowlerOf,
  callFor,
  chooseBall,
  chooseField,
  chooseShot,
  LEVELS,
  moveField,
  placeField,
  tipFor,
  reachOf,
  nerveOf,
  orderOf,
  wantsRun,
} from './ai';
import type { FieldName, Level, Memory, Spot, State } from './ai';
import {
  DEG,
  SIDES,
  sideFit,
  timingWord,
  TOO_SOON,
  adviceFor,
  wayFor,
  windows,
  wrap,
} from './batting';
import type { Fit, How, ShotName, Stroke, Way } from './batting';
import {
  batPlane,
  delivery,
  GREEN,
  KINDS,
  kindOf,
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
import type { Done, Event, Ground, Setup } from './play';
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

/** Seconds in which the field is taken before the first ball. */
const TAKE = 3.4;
/** Where the green of the bar lies (share of its width); the ball leaves at 0. */
const GREEN_AT = 0.74;
/** The arrow says whether the direction suits the ball. */
const ARROW: Record<Fit | 'open', number> = {
  open: 0xf3eee4,
  right: 0x46d973,
  fair: 0xffc04a,
  wrong: 0xff5a45,
};
/** On the hard level the landing spot shows this long before he lets go (s). */
const HARD_EYE = 0.5;
/** Seconds to find the mouse again after the pause. */
const CATCH_UP = 1.3;
/** Runs an over to choose from; the first answer is a surprise. */
const RATES = [6, 9, 12, 15, 18] as const;
const OVERS = [2, 5, 10] as const;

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
  | 'menu'
  | 'walk'
  | 'toss'
  | 'ready'
  | 'runup'
  | 'play'
  | 'result'
  | 'replay'
  | 'break'
  | 'end';

interface Ask {
  title: string;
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
const spotsOf = (f: FieldName) =>
  CRICKET.fields[f] as unknown as readonly Spot[];

/** What the player chose the last time. */
const MANNERS = stylesOf('cricket');

const SETUP_KEY = 'cricket-setup';
const upTo = (n: number) => z.number().int().min(0).max(n);
const setupSchema = z.object({
  level: upTo(2),
  overs: upTo(OVERS.length - 1),
  goal: upTo(RATES.length),
});
/** The people round the ground stay behind the commentators (share). */
const CROWD = 0.3;

/** A second press so soon after the first is not a second run (s). */
const TWICE = 0.7;
const KEEP_HOLDING = 'Keep holding until the needle is in the green';

export class Cricket implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly ground: Ground;
  private readonly screen: Screen;
  private readonly voice = new CommentaryVoice('cricket', savedStyle(MANNERS));
  private readonly talk = new Commentary(
    savedVoice(),
    this.voice,
    undefined,
    true,
  );
  private readonly live = new LiveCall(this.talk);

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
  /** The setup screen is open. */
  private sets = false;
  private chosen = readKept(SETUP_KEY, setupSchema, {
    level: 0,
    overs: 0,
    goal: 0,
  });
  /** Esc: the match stands still behind this menu. */
  private paused: Ask | undefined;
  /** Seconds until it goes on after the pause. */
  private resumeIn = 0;
  private left = false;
  /** Plays the same match again. */
  private again: (() => void) | undefined;
  /** What a shot to the wrong side brings on this ball. */
  private luck = 0;
  private wait = 0;
  private share = 0;
  private bowlerNow: Bowler = BOWLERS[0]!;
  /** In which order they bowl in this innings. */
  private bowlers: readonly Bowler[] = BOWLERS;
  private next: Delivery | undefined;
  private past: Memory[] = [];
  private hits: { deg: number; high: boolean }[] = [];
  private field: FieldName = 'normal';
  /** Index in KINDS of the ball you bowl. */
  private kind = 0;
  /** Where your ball should land. */
  readonly mark = { x: 0, z: 0 };
  private keyAim = 0;
  /** How far from the right moment your hand let go. */
  private slip = 0;
  private home = 0;
  private word = '';
  private told: { word: string; sub: string; tone: Tone } | undefined;
  private barAt: number | undefined;
  private replayed = false;
  /** The striker has tapped his bat before this ball. */
  private tapped = false;
  /** Before the first ball of an innings: fielders run out, batters walk in. */
  taking = false;
  private took = false;
  /** The computer's batter does not play at this one. */
  private lets = false;
  /** Beaten: he shakes his head when the bat is down. */
  private sighs = false;
  /** Speed out of the hand (km/h). */
  private speed = 0;
  /** How bold their batters run on this ball. */
  private nerve = 0;
  private thinkIn = 0;
  private calls = '';
  private done: MiniGameResult | undefined;

  // ---- what is drawn
  private readonly shown: Object3D;
  private readonly streak: Streak;
  private readonly wickets: Debris[] = [];
  private readonly you: Athlete;
  /** You, two of yours; two of theirs. */
  private readonly ours: Athlete[] = [];
  private readonly theirs: Athlete[] = [];
  private seats = new Map<number, Athlete>();
  private readonly fielders: Athlete[] = [];
  private readonly keeper: Athlete;
  private readonly theirBowler: Athlete;
  private readonly umpire: Athlete;
  /** In the order of `play.men`, and of `play.runners`. */
  private men: Athlete[] = [];
  private readonly arrival = new Arrival();
  private readonly entrance: Entrance;
  /** Seconds since the game was started: the camera flies in. */
  private flown = 0;
  /** What follows when they have walked in, or when the coin is down. */
  private then: (() => void) | undefined;
  private coming = false;
  private pair: Athlete[] = [];
  private readonly gear: Object3D[] = [];
  private geared = true;
  /** Way from the worked-out ball to the drawn one: hands are never exact. */
  private readonly off = new Vector3();
  private carried = false;
  private readonly arrow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  /** The middle of the landing spot. */
  private readonly spot: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly closing: Mesh<RingGeometry, MeshBasicMaterial>;
  /** The right side for a ball, drawn on the ground. */
  private readonly fans: Record<Way, Mesh<RingGeometry, MeshBasicMaterial>>;
  private cutIn = Infinity;
  /** Who the camera looks at after a boundary or a wicket. */
  private starred: Athlete | undefined;
  private readonly sharpAgain = lighterPicture();

  constructor(
    readonly ctx: MiniGameContext,
    readonly mode: string,
  ) {
    const stage = (this.stage = new Stage(ctx, cricketCourt(ctx.venue), 14));
    const { shop, court } = stage;
    this.ground = groundOf(court);
    this.screen = new Screen(this.ground);
    this.fetchVoices();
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
    const batter = (id: string, shirt: string, cap: number, you = false) => {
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
      if (you) this.gear.push(bat, helmet, ...pads);
      return who;
    };
    this.you = batter('you', stage.avatar.outfitColor, 0x16324f, true);
    this.ours.push(
      this.you,
      batter('ours-1', '#5f86a8', 0x16324f),
      batter('ours-2', '#3f6d8f', 0x16324f),
    );
    this.theirs.push(
      batter('theirs-1', '#a34a3c', 0x5a1c18),
      batter('theirs-2', '#b8663f', 0x5a1c18),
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
    this.entrance = new Entrance(stage, this.umpire);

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
    const blade = new PlaneGeometry(0.62, 7.6, 1, 1)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, -5);
    const pos = blade.getAttribute('position');
    for (let i = 0; i < pos.count; i += 1)
      if (pos.getZ(i) < -3) pos.setX(i, pos.getX(i) * 0.15);
    this.arrow = new Mesh(blade, flat(ARROW.open, 0.9));
    this.ring = new Mesh(
      new RingGeometry(0.13, 0.2, 28).rotateX(-Math.PI / 2),
      flat(0xffcf3a, 0.95),
    );
    this.spot = new Mesh(
      new RingGeometry(0.005, 0.07, 20).rotateX(-Math.PI / 2),
      flat(0xd8322a, 0.95),
    );
    this.closing = new Mesh(
      new RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2),
      flat(0xffffff, 0.8),
    );
    const fan = (way: Way) => {
      const [from, to] = SIDES[way];
      return new Mesh(
        new RingGeometry(
          1.3,
          6.6,
          20,
          1,
          (90 - to) * DEG,
          (to - from) * DEG,
        ).rotateX(-Math.PI / 2),
        flat(ARROW.right, 0.3),
      );
    };
    this.fans = {
      off: fan('off'),
      straight: fan('straight'),
      leg: fan('leg'),
    };
    for (const m of this.marks) {
      m.visible = false;
      m.renderOrder = 2;
      stage.root.add(m);
    }
    // A click beside a menu must not take the mouse away from it.
    if (typeof document !== 'undefined')
      ctx.listen(document, 'pointerlockchange', () => {
        if (this.asks || this.sets) freeMouse();
      });

    this.begin();
  }

  private get marks() {
    const { arrow, ring, spot, closing, fans } = this;
    return [arrow, ring, spot, closing, fans.off, fans.straight, fans.leg];
  }
  /** The menu that is open. */
  private get asks(): Ask | undefined {
    return this.paused ?? this.ask;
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

  private begin() {
    this.left = false;
    this.ask = undefined;
    this.sets = true;
    freeMouse();
    // Your player in front of the camera: with the bat, or with the ball.
    this.match = undefined;
    this.batting = this.mode !== 'bowling';
    this.next = delivery(this.ground, 'fast', 0, 0);
    this.play = this.newPlay();
    this.place();
  }

  /** The screen before the match. */
  private settings(): SetupHud {
    const { mode, chosen } = this;
    const o = OVERS[chosen.overs]!;
    const bats = mode !== 'bowling';
    const choices = Object.keys(CHOICES) as Choice[];
    return {
      title:
        mode === 'match'
          ? 'Play a match'
          : bats
            ? 'Chase it down'
            : 'Defend it',
      lead:
        mode === 'match'
          ? 'Toss the coin, bat and bowl. Whoever has more runs at the end wins.'
          : bats
            ? 'They have set the target. Get there before the overs or your wickets run out.'
            : 'Your runs are on the board. Do not let them get there.',
      rows: [
        {
          id: 'level',
          label: mode === 'match' ? 'Other side' : bats ? 'Bowlers' : 'Batters',
          options: Object.values(LEVELS).map((l) => l.name),
          at: chosen.level,
        },
        {
          id: 'overs',
          label: mode === 'match' ? 'Overs for each side' : 'Overs',
          options: OVERS.map(String),
          at: chosen.overs,
        },
        ...(mode === 'match'
          ? []
          : [
              {
                id: 'goal',
                label: 'Target',
                options: ['Random', ...RATES.map((n) => String(n * o))],
                at: chosen.goal,
              },
            ]),
        {
          id: 'voice',
          label: 'Commentary',
          options: ['Both', 'English', 'Urdu', 'Off'],
          at: choices.indexOf(this.talk.choice),
        },
        ...(MANNERS.length > 1
          ? [
              {
                id: 'style',
                label: 'Voices',
                options: MANNERS.map((m) => STYLES[m]),
                at: MANNERS.indexOf(this.voice.style),
              },
            ]
          : []),
      ],
      go:
        mode === 'match'
          ? 'To the toss'
          : bats
            ? 'Walk out to bat'
            : 'Take the ball',
      foes: {
        title: bats ? 'You face' : 'You bowl to',
        names: (bats ? BOWLERS : THEM.slice(0, 5)).map((w) => [w.name, w.note]),
      },
    };
  }
  /** A choice of the setup screen, or its button. */
  act(id: string) {
    if (!this.sets || this.paused) return;
    if (id === 'go') return this.walkOut();
    const [row, to] = id.split(':');
    const i = Number(to);
    if (row === 'voice') return this.voices(i);
    if (row === 'style') return this.manner(i);
    if (row !== 'level' && row !== 'overs' && row !== 'goal') return;
    this.chosen = { ...this.chosen, [row]: i };
    writeKept(SETUP_KEY, this.chosen);
  }
  private walkOut() {
    const { mode, chosen } = this;
    const o = OVERS[chosen.overs]!;
    this.sets = false;
    this.level = (Object.keys(LEVELS) as Level[])[chosen.level]!;
    if (mode === 'match')
      return this.walkIn(`${o} overs each`, () => this.toss(o));
    const bats = mode !== 'bowling';
    const runs = chosen.goal
      ? RATES[chosen.goal - 1]! * o
      : Math.round((6.5 + this.ctx.random() * 10) * o);
    this.walkIn(
      `${bats ? 'Chase' : 'Defend'} ${runs} runs`,
      () => this.start(o, o > 2 ? 5 : 3, bats ? 'you' : 'them', runs),
      bats,
    );
  }

  /** The commentary in words, for the menus. */
  private voiced() {
    return `Commentary: ${CHOICES[this.talk.choice]}`;
  }
  private voices(i: number) {
    const all = Object.keys(CHOICES) as Choice[];
    const next = all[i % all.length]!;
    this.talk.choose(next);
    writeKept(VOICE_KEY, next);
    this.fetchVoices();
  }
  private manner(i: number) {
    const next = MANNERS[i % MANNERS.length];
    if (!next) return;
    this.talk.silence();
    this.voice.style = next;
    writeKept(STYLE_KEY, next);
    this.fetchVoices();
  }
  private fetchVoices() {
    this.voice.want(tonguesOf(this.talk.choice));
  }

  /** Both teams walk in; then the toss or the first ball. */
  private walkIn(title: string, then: () => void, bats?: boolean) {
    this.ask = undefined;
    this.then = then;
    this.phase = 'walk';
    this.told = { word: title, sub: 'The teams walk in', tone: 'plain' };
    const { you, ours, theirs, fielders, keeper, theirBowler } = this;
    const mates = ours.slice(1);
    this.dress(bats !== false);
    if (bats === undefined)
      this.entrance.begin(
        [you, ...mates, ...fielders.slice(0, 2)],
        [...theirs, theirBowler, ...fielders.slice(2, 4)],
      );
    else if (bats)
      this.entrance.begin(
        [you, ...mates],
        [theirBowler, keeper, ...fielders.slice(0, 4)],
      );
    else this.entrance.begin([you, keeper, ...fielders.slice(0, 4)], theirs);
    this.entrance.view(at, look);
    this.stage.cutTo(at, look);
    playSound('crowd-roar', { strength: 0.8 * CROWD });
    playSound('duff-win', { delay: 0.3 });
    playSound('applause', { strength: 0.8 * CROWD, delay: 1.4 });
    this.stage.crowd?.applaud();
    this.talk.say('intro', { now: true });
    this.talk.say('intro+', { fresh: 7 });
    aimWithMouse(this.ctx);
    this.forget();
  }
  private walks(dt: number) {
    this.entrance.update(dt);
    if (this.phase === 'walk') {
      if (!this.entrance.over && !this.skips()) return;
      this.told = undefined;
      this.phase = 'toss';
      this.goOn();
    } else if (this.then && this.entrance.landed) this.goOn();
  }
  private goOn() {
    const { then } = this;
    this.then = undefined;
    then?.();
  }

  private toss(o: number) {
    this.phase = 'toss';
    freeMouse();
    this.ask = {
      title: 'The toss',
      text: 'Heads or tails? Then the coin goes up.',
      options: ['Heads', 'Tails'],
      pick: (call) => {
        this.ask = undefined;
        this.entrance.toss();
        this.talk.say('toss', { now: true });
        playSound('carrom-flick', { strength: 0.6 });
        this.then = () => this.landed(o, call);
      },
    };
  }
  private landed(o: number, call: number) {
    const heads = this.ctx.random() < 0.5;
    const side = heads ? 'Heads' : 'Tails';
    freeMouse();
    if (heads === (call === 0)) {
      this.ask = {
        title: `${side}!`,
        text: 'You won the toss. What do you do?',
        options: ['Bat first', 'Bowl first'],
        pick: (i) => this.start(o, 5, i === 0 ? 'you' : 'them'),
      };
      return;
    }
    const first: Side = this.ctx.random() < 0.5 ? 'them' : 'you';
    this.ask = {
      title: `${side}!`,
      text: `They won the toss and ${first === 'them' ? 'bat' : 'bowl'} first.`,
      options: [first === 'them' ? 'I bowl' : 'I bat'],
      pick: () => this.start(o, 5, first),
    };
  }

  private start(o: number, wickets: number, first: Side, given?: number) {
    this.ask = undefined;
    this.again = () => this.start(o, wickets, first, given);
    // The questions are answered: from now on the mouse aims.
    aimWithMouse(this.ctx);
    this.match = newMatch(
      { overs: o, wickets },
      first,
      { you: US.map((b) => b.name), them: THEM.map((b) => b.name) },
      given,
    );
    this.newInnings();
    this.talk.say('start', { now: true });
  }
  /** Batters of theirs who were introduced. */
  private readonly met = new Set<number>();
  private newInnings() {
    this.met.clear();
    this.past = [];
    this.hits = [];
    this.field = 'normal';
    this.seats = new Map();
    this.bowlers = orderOf(BOWLERS, this.ctx.random);
    this.nextBall();
  }

  // ---------------------------------------------------------------- the pause

  /** Esc: the match waits; a second Esc goes on. */
  escape(): boolean {
    if (this.done) return false;
    if (this.paused) {
      this.resume();
      return true;
    }
    this.talk.silence();
    this.pauseMenu();
    freeMouse();
    return true;
  }
  private pauseMenu() {
    const asked = this.ask ?? this.sets;
    const again = asked ? undefined : this.again;
    const picks: [string, () => void][] = [
      [asked ? 'Go on' : 'Resume', () => this.resume()],
      ...(again
        ? [
            [
              'Restart',
              () => {
                this.paused = undefined;
                this.resumeIn = 0;
                again();
              },
            ] as [string, () => void],
          ]
        : []),
      [
        this.voiced(),
        () => {
          const all = Object.keys(CHOICES);
          this.voices(all.indexOf(this.talk.choice) + 1);
          this.pauseMenu();
        },
      ],
      ...(MANNERS.length > 1
        ? [
            [
              `Voices: ${STYLES[this.voice.style]}`,
              () => {
                this.manner(MANNERS.indexOf(this.voice.style) + 1);
                this.pauseMenu();
              },
            ] as [string, () => void],
          ]
        : []),
      ['Leave match', () => (this.left = true)],
    ];
    this.paused = {
      title: 'Paused',
      text: this.match ? situation(this.match) : 'The match has not begun yet.',
      options: picks.map(([name]) => name),
      pick: (i) => picks[i]![1](),
    };
  }
  private resume() {
    this.paused = undefined;
    // Before the match the mouse stays with the questions.
    if (this.ask || this.sets) return;
    this.resumeIn = CATCH_UP;
    aimWithMouse(this.ctx);
    // The button is no longer held: the bowler starts his run again.
    if (this.phase === 'runup' && !this.batting) {
      this.phase = 'ready';
      this.wait = 0.25;
      this.clock = -RUNUP;
      this.place();
    }
  }
  /** The player leaves; the host asks after every frame. */
  get quit() {
    return this.left;
  }
  /** Nothing that was pressed in a menu counts in the game. */
  private forget() {
    const { input } = this.ctx;
    for (const a of [
      'primary',
      'secondary',
      'jump',
      'moveForward',
      'moveBack',
    ] as const)
      input.consume(a);
    input.released('primary');
  }

  // ----------------------------------------------------------------- one ball

  private get state(): State {
    const m = this.match!;
    return {
      needed: needed(m),
      balls: ballsLeft(m),
      wicketsLeft: m.rules.wickets - now(m).wickets,
    };
  }
  private team(): readonly Batter[] {
    return this.batting ? US : THEM;
  }

  private setup(): Setup {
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
      aid: this.batting
        ? { window: LEVELS[this.level].window, luck: this.luck }
        : undefined,
      skill: this.batting ? FIELDING[this.level] : FIELDING.normal,
    };
  }
  private newPlay(): Play {
    const play = new Play(this.setup());
    play.on = (e) => this.hear(e, play);
    return play;
  }

  private nextBall() {
    const m = this.match!;
    const i = now(m);
    const { ctx, ground } = this;
    this.batting = i.side === 'you';
    this.balls += 1;
    this.live.begin();
    this.before(m);
    if (this.batting) {
      this.bowlerNow = bowlerOf(Math.floor(i.balls / 6), this.bowlers);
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
    this.luck = ctx.random();
    this.play = this.newPlay();
    this.phase = 'ready';
    this.taking = i.marks.length === 0;
    this.wait = this.pauseBefore + (this.taking ? TAKE : 0);
    this.lets = this.sighs = false;
    this.clock = -RUNUP;
    this.slip = 0;
    this.told = this.taking
      ? {
          word: this.batting ? 'Your batsmen walk out' : 'Take the field',
          sub: 'Click to skip',
          tone: 'plain',
        }
      : undefined;
    this.word = '';
    this.streak.tint(kindOf(this.next.kind).tint);
    this.barAt = undefined;
    this.replayed = false;
    this.tapped = false;
    this.hero = undefined;
    this.keyAim = this.keyLong = 0;
    this.calls = '';
    this.ranAt = -9;
    this.home = this.stage.yaw + (this.batting ? Math.PI : 0);
    stagePlayer(this);
    this.forget();
    this.place();
  }

  /** Seconds before he may run in. */
  private get pauseBefore() {
    return this.batting ? 1.3 : 0.25;
  }
  /** Before the ball: how the match stands, when nobody speaks. */
  private before(m: Match) {
    const { talk } = this;
    talk.turn();
    talk.clear();
    const left = ballsLeft(m),
      n = needed(m);
    const { balls, freeHit, striker } = now(m);
    if (freeHit) return;
    if (left === 1) {
      talk.say('lastball', { fresh: 2 });
      if (n !== undefined) talk.need(n, 1);
    } else if (left === 6 && m.rules.overs > 1)
      talk.say('lastover', { fresh: 2 });
    else if (n !== undefined && left <= 5) talk.need(n, left);
    // Who comes on: a bowler of theirs with the over, a batter of theirs when he comes in.
    else if (this.batting && balls % 6 === 0)
      talk.say(`by-${this.bowlerNow.name}` as Slot, { fresh: 3 });
    else if (!this.batting && !this.met.has(striker)) {
      this.met.add(striker);
      talk.say(`in-${THEM[striker]!.name}` as Slot, { fresh: 3 });
    } else if (n !== undefined && balls % 6 === 4)
      talk.say(
        n <= 6
          ? 'near'
          : n / left > 1.6
            ? 'tight'
            : n / left < 0.8
              ? 'easy'
              : 'near',
      );
    // Else a word while he runs in, not before every ball.
    else if (balls % 2) talk.say('runup', { fresh: 2 });
  }
  /** What the ball before brought: two in a row are worth a word. */
  private hitBefore: 4 | 6 | undefined;
  /** After the ball: what came of it, what was bowled, and the answer. */
  private callBall(d: Done, real: ReturnType<typeof count>, kind: Slot) {
    const { talk } = this;
    const m = this.match!;
    const { stroke } = d;
    if (d.out && !real.out) talk.say('saved', { now: true });
    else if (real.out) {
      talk.say(real.out, { now: true });
      talk.say('wicket+', { fresh: 7 });
    } else if (d.extra) talk.say(d.extra, { now: true });
    else if (real.boundary) {
      const four = real.boundary === 4;
      const again = this.hitBefore === real.boundary;
      if (stroke)
        talk.say(
          four
            ? fourSlots(stroke, again)
            : sixSlots(stroke, d.over ?? 8, again),
        );
      else talk.say(four ? 'four' : 'six');
      talk.say(four ? 'four+' : 'six+', { fresh: 6 });
    } else if (this.live.close) talk.say('home');
    else if (real.runs)
      talk.say(real.runs === 1 ? 'one' : real.runs === 2 ? 'two' : 'three');
    else {
      // A good one has its name; a quiet ball needs few words, or none.
      const missed = stroke?.grade === 'miss';
      const turn = this.balls % 3;
      if (missed) talk.say('beaten', { now: true });
      if (missed || turn === 0) talk.say(kind, { fresh: 3 });
      else if (turn === 1) talk.say('dot');
      else talk.say('dot+', { fresh: 2.6 });
    }
    this.hitBefore = real.boundary;
    const { balls } = now(m);
    if (balls % 6 === 0 && balls && !inningsOver(m))
      talk.say('over', { fresh: 5 });
  }

  private myBall(let_?: ReturnType<typeof letGo>): Delivery {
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
  private markX(up: number) {
    const bat = batPlane(this.ground),
      way = bat - release(this.ground)[0];
    return bat - way * clamp(0.28 - up * 0.3, -0.01, 0.56);
  }

  /** Everybody to his place for the ball. */
  private place() {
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
    const [a0, b0] = this.taking ? [crease - 7.6, 2.1] : [crease - 0.02, 0.36];
    const [a1, b1] = this.taking ? [-crease - 7, 2.6] : [-crease - 0.15, 1.5];
    if (this.taking) {
      put(this.pair[0]!, a0, b0, stage.yawTo(a0, b0, crease, 0), RUN_WITH_BAT);
      put(this.pair[1]!, a1, b1, stage.yawTo(a1, b1, -crease, 1), RUN_WITH_BAT);
    } else {
      put(this.pair[0]!, a0, b0, away + Math.PI / 2, BAT_READY);
      put(this.pair[1]!, a1, b1, away, RUN_WITH_BAT);
    }
    put(this.umpire, -half - 1.7, 0.95, away, FREE_HANDS);
    this.men = [
      ...this.fielders,
      this.keeper,
      this.batting ? this.theirBowler : this.you,
    ];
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
  /** Bat, pads and helmet come off while you bowl. */
  private dress(on: boolean) {
    if (on && !this.geared) for (const o of this.gear) o.visible = true;
    this.geared = on;
  }
  /** Who of the drawn people is which batter. */
  private seat() {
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
  private skips() {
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
    // A yorker or a bouncer brings its own length; the mouse only corrects it.
    const { up } = KINDS[this.kind]!;
    const more = player.pitch() * 3.2 + this.keyLong;
    this.mark.x = this.markX(
      up === undefined
        ? clamp(more, -1.1, 1.1)
        : clamp(up + clamp(more, -0.6, 0.6) * 0.35, -1.1, 0.95),
    );
  }
  private keyLong = 0;

  // -------------------------------------------------------------------- frame

  update(dt: number) {
    if (this.done || this.left) return;
    if (this.paused) return this.choose(this.paused);
    if (this.resumeIn > 0) {
      this.resumeIn -= dt;
      this.screen.word('Ready…');
      this.forget();
      // Just after Esc the browser keeps the mouse for a second.
      if (this.resumeIn <= 0 && !globalThis.document?.pointerLockElement)
        aimWithMouse(this.ctx);
      return;
    }
    const slow = this.phase === 'replay' ? SLOW : 1;
    const d = dt * slow;
    this.noise(dt);
    this.talk.update(dt);
    this.steer(dt);
    this.coming =
      this.phase === 'ready' &&
      this.arrival.waits(dt, this.men, this.ctx.renderer);
    if (!this.coming) this.wait -= dt;
    switch (this.phase) {
      case 'menu':
        this.flown += dt;
        break;
      case 'walk':
      case 'toss':
        if (this.ask) this.choose(this.ask);
        this.walks(dt);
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
        this.live.follow(this.play.news());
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
  /** Seconds until the next piece of the crowd's hum. */
  private humAt = 0;
  /** How excited they are just now, 0..1; a boundary lifts it, it sinks slowly. */
  private heat = 0;
  /** The people round the ground are never silent, least of all at the end. */
  private noise(dt: number) {
    this.heat = Math.max(0, this.heat - dt / 14);
    if ((this.humAt -= dt) > 0) return;
    this.humAt = 3.6;
    const m = this.match;
    let close = 0;
    if (m && !matchOver(m)) {
      // The last over, most of all when it can still go either way.
      if (ballsLeft(m) <= 6) close = 0.15;
      const need = needed(m);
      if (need !== undefined && close && need <= ballsLeft(m) * 3) close = 0.3;
    }
    const run = this.phase === 'runup' || this.phase === 'play' ? 0.12 : 0;
    playSound('crowd-hum', {
      // They hush a little for the loudspeakers.
      strength:
        CROWD *
        clamp(0.5 + close + run + this.heat * 0.4, 0, 1) *
        (this.talk.busy ? 0.5 : 1),
    });
  }
  /** They shout: at the ear, because they stand all round. */
  private roar(id: 'crowd-roar' | 'crowd-ooh', strength: number, delay = 0) {
    if (this.phase === 'replay') return;
    this.heat = Math.min(1, this.heat + strength * 0.6);
    playSound(id, { strength: strength * CROWD, delay });
  }
  /** Clicks skip from here on (seconds before the end). */
  private skipAt = 0;

  private choose(ask: Ask) {
    for (let i = 0; i < ask.options.length; i += 1)
      if (this.ctx.input.consume(`choice${(i + 1) as 1}`)) {
        ask.pick(i);
        return;
      }
  }

  /** The first ball waits until everybody is there; a click is faster. */
  private takesField(): boolean {
    const skip = this.batting ? this.skips() : this.ctx.input.isHeld('primary');
    if (!skip && this.wait > this.pauseBefore) return true;
    this.taking = false;
    this.told = undefined;
    this.wait = this.pauseBefore;
    this.place();
    return false;
  }

  private ready() {
    const { input } = this.ctx;
    if (this.taking && this.takesField()) return;
    if (this.batting) {
      const striker = this.pair[0]!;
      if (this.wait < 1.2 && !this.tapped) {
        this.tapped = true;
        striker.play(TAP);
      }
      if (this.wait < 0 || (this.wait < 1 && this.skips())) {
        this.phase = 'runup';
        this.clock = -RUNUP;
      }
      return;
    }
    for (let i = 0; i < KINDS.length; i += 1)
      if (input.consume(`choice${(i + 1) as 1}`)) this.kind = i;
    if (input.consume('choice9')) {
      const i = FIELDS.findIndex((f) => f.id === this.field);
      this.field = FIELDS[(i + 1) % FIELDS.length]!.id;
      this.play = this.newPlay();
    }
    if (this.wait >= 0) return;
    // Held a little too early: he runs in as soon as he may.
    const e = input.take('primary', 0.6);
    if (!e) return;
    if (!input.isHeld('primary')) {
      // A click, or a tap on a touchpad: too short to run in. One that came
      // before he was ready was meant for something else.
      if (e.ago <= -this.wait) this.word = KEEP_HOLDING;
      return;
    }
    this.phase = 'runup';
    this.clock = -RUNUP + Math.min(e.ago, -this.wait);
    this.word = '';
    input.released('primary');
  }

  private runup() {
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
      this.word = KEEP_HOLDING;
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
    const who = this.team()[now(this.match!).striker]!;
    const shot = chooseShot(
      who,
      this.level,
      this.ground,
      this.play.plan,
      this.next,
      this.play.men,
      this.state,
      this.past,
      this.ctx.random,
    );
    if (shot) this.play.swing(shot.at, shot.aim, shot.how);
    this.lets = !shot;
    this.nerve = nerveOf(who.risk, this.ctx.random);
    this.leaves();
    this.go(this.clock);
  }
  /** The ball leaves the hand. */
  private leaves() {
    this.phase = 'play';
    this.speed = Math.round(this.play.ball.speed * 3.6);
    this.streak.tint(kindOf(this.play.setup.delivery.kind).tint);
    if (this.play.setup.delivery.noball) this.umpire.play(SIGNAL_NOBALL);
    this.stage.sound('swing', this.men[this.play.bowler]!.at, {
      strength: 0.3,
    });
    this.thinkIn = 0;
  }

  /** When you last called for a run (s of this ball). */
  private ranAt = -9;
  /** Clicks and calls while the ball is in play. */
  private hands() {
    if (!this.batting) {
      this.ctx.input.consume('primary');
      return;
    }
    const { play } = this;
    const swing = (action: InputAction, how: How) => {
      const e = this.press(action);
      if (!e) return;
      if (e.t < play.moment - TOO_SOON) {
        this.word = 'Wait: click when the needle is in the green';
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
        if (!e) continue;
        // Pressed twice in the hurry: that is one run, not two.
        if (play.running && e.t - this.ranAt < TWICE) continue;
        this.ranAt = e.t;
        play.call(e.t, 'run');
      }
    }
    const back = this.press('moveBack');
    if (back) play.call(back.t, 'back');
  }

  /** Plays the ball on until `t`. */
  private go(t: number) {
    const { play } = this;
    const n = Math.floor(t / STEP + 1e-6);
    const chase =
      !this.batting && this.phase === 'play' ? this.nerve : undefined;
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
        if (live && play.bounces === 1) this.live.landed();
        break;
      case 'swing': {
        const who = this.pair[0]!;
        const s = e.stroke;
        const inTime = Math.max(0.03, e.in - late);
        stage.sound('swing', who.at, { strength: 0.6 });
        who.playFor(MOTIONS[s.shot], inTime);
        if (live && s.grade !== 'miss')
          this.talk.say(s.grade === 'edge' ? 'edge' : shotSlot(s.shot, s.up), {
            now: true,
            fresh: 0.8,
          });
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
            s.fit === 'right' || s.shot === 'block'
              ? `${timingWord(s)}, ${s.shot}`
              : `${timingWord(s)}, ${this.hint(play)}`;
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
        // A clean one: they know it at once.
        if (live && s.grade === 'perfect' && s.shot !== 'block')
          this.roar('crowd-ooh', 0.5, 0.15);
        this.cutIn = Math.abs(s.angle) > 75 * DEG ? play.t + 0.16 : Infinity;
        break;
      }
      case 'pads':
        stage.sound('ball-catch', where, { strength: 0.8 });
        if (live) {
          stage.sound('cricket-appeal', where, { delay: 0.12 });
          this.appeals();
        }
        break;
      case 'stumps':
        if (live && e.end === -1)
          stage.sound('cricket-appeal', where, { delay: 0.1 });
        this.breakWicket(e.end, e.line, play.done === undefined && e.end === 1);
        break;
      case 'pick':
      case 'take':
        stage.sound('ball-catch', where, { strength: 0.7 });
        break;
      case 'spill':
        stage.sound('ball-catch', where, { strength: 0.5 });
        if (live) {
          this.word = 'Dropped!';
          this.talk.say('dropped', { now: true });
          this.roar('crowd-ooh', 1);
        }
        break;
      case 'throw':
        stage.sound('swing', where, { strength: 0.4 });
        break;
      case 'fence':
        stage.sound('goal-net', where, { strength: 0.5 });
        break;
      case 'rope':
        if (!live) break;
        this.roar('crowd-roar', e.runs === 6 ? 1 : 0.8);
        break;
      case 'dead':
        if (live) this.over(play);
        break;
    }
  }
  /** What would have been the right side for this ball. */
  private hint(play: Play): string {
    const way = wayFor(play.plan);
    return way === 'straight'
      ? 'this one goes straight back'
      : `this one goes to the ${way === 'off' ? 'right' : 'left'}`;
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
    const turns = Math.abs(play.setup.delivery.turn) > 0.04;
    // A turning ball bites: more dust, and crumbs of clay.
    if (onPitch && turns)
      stage.dust.crumbs(p.x, stage.court.y, p.z, 0.5, CLAY, ctx.random);
    if (onPitch)
      stage.dust.puff(
        p.x,
        stage.court.y,
        p.z,
        Math.min(turns ? 1.1 : 0.8, (speed / 9) * (turns ? 1.6 : 1)),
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
  private over(play: Play) {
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
    const good = real.out ? !batting : real.runs >= 4 ? batting : undefined;
    let sub = d.stroke && !batting ? `${d.stroke.shot}` : '';
    if (d.stroke && batting && d.stroke.grade !== 'miss')
      sub =
        d.stroke.fit === 'right' || d.stroke.shot === 'block'
          ? `${timingWord(d.stroke)}, ${d.stroke.shot}`
          : `${timingWord(d.stroke)}, ${this.hint(play)}`;
    if (batting)
      sub = `${sub ? `${sub}. ` : ''}${KINDS.find((k) => k.id === b.kind)!.name} from ${this.bowlerNow.name}`;
    else
      sub = `${sub ? `${sub}, ` : ''}${kindOf(b.kind).name.toLowerCase()} at ${this.speed} km/h`;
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
    this.callBall(d, real, b.kind);
    this.phase = 'result';
    this.wait = real.out ? 3.2 : real.boundary ? 2.8 : 1.5;
    this.skipAt = this.wait - 0.6;
    this.calls = '';
    if (good !== undefined) stage.crowd?.react(good ? 0 : 1, true);
    else if (real.runs) stage.crowd?.react(batting ? 0 : 1);
    const { umpire } = this;
    this.sighs = !real.out && d.stroke?.grade === 'miss';
    if (d.extra === 'wide') umpire.play(SIGNAL_WIDE);
    if (real.out) {
      umpire.play(SIGNAL_OUT);
      const holder = this.men[play.holder];
      this.hero = d.out === 'caught' && holder ? holder : this.men[play.bowler];
      this.joy = 0;
      for (const f of this.men)
        if (f !== holder && !f.busy)
          f.play(f === this.hero ? APPEAL : CHEER, this.ctx.random() * 0.2);
      this.pair[real.partner ? 1 : 0]!.play(DISMAY, 0, 0.9);
      if (d.out === 'caught')
        stage.sound('cricket-appeal', this.men[play.holder]!.at);
      this.roar('crowd-roar', batting ? 0.75 : 1, 0.1);
    } else if (real.boundary) {
      umpire.play(real.boundary === 6 ? SIGNAL_SIX : SIGNAL_FOUR);
      for (const who of this.pair) {
        who.stand(RUN_WITH_BAT);
        who.play(RAISE_BAT);
      }
      this.men[play.bowler]!.play(DISMAY, 0, 0.9);
    }
    this.replayed = !(real.out || real.boundary === 6);
  }

  /** Bowler and keeper ask the umpire, arms out. */
  private appeals() {
    for (const k of [this.play.bowler, this.play.keeper]) {
      const who = this.men[k]!;
      if (!who.busy || k === this.play.bowler) who.play(APPEAL);
    }
  }
  /** Who took the wicket, and for how long they have been glad (s). */
  private hero: Athlete | undefined;
  private joy = 0;
  /** After a wicket everybody runs to the one who took it. */
  private rejoice(dt: number) {
    const { hero, stage } = this;
    if (!hero || this.phase !== 'result') {
      if (hero) for (const who of this.men) who.hop = 0;
      this.hero = undefined;
      return false;
    }
    this.joy += dt;
    this.men.forEach((who, k) => {
      if (who === hero) {
        who.push(dt, 0, 0);
        who.hop =
          Math.max(0, 0.26 * Math.sin(this.joy * 7)) * Number(this.joy < 1.8);
        if (!who.busy) who.play(CHEER);
        return;
      }
      const turn = (k / this.men.length) * Math.PI * 2;
      const x = hero.at.x + Math.cos(turn) * 1.35,
        z = hero.at.z + Math.sin(turn) * 1.35;
      const left = who.go(dt, x, z, 5.6, 9);
      who.stand(FREE_HANDS);
      who.face(
        dt,
        Math.atan2(-(hero.at.x - who.at.x), -(hero.at.z - who.at.z)),
        8,
      );
      who.hop = left < 3 ? Math.max(0, 0.2 * Math.sin(this.joy * 6.5 + k)) : 0;
      if (!who.busy && left < 4) who.play(CHEER, 0.1 * (k % 3));
    });
    this.bats(dt);
    if (!this.umpire.busy) this.umpire.push(dt, 0, 0);
    for (const who of stage.athletes) stage.p(0, 0, 1.4, who.look);
    for (const who of this.men) who.look.copy(hero.at).setY(hero.at.y + 1.5);
    return true;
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

  private onwards() {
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
      this.talk.say(won === 'you' ? 'won' : won ? 'lost' : 'tie', {
        now: true,
      });
      this.talk.say('end+', { fresh: 6 });
      this.wait = 3.2;
      this.skipAt = this.wait - 0.8;
      this.roar('crowd-roar', won === 'you' ? 1 : 0.7);
      playSound('applause', { strength: CROWD, delay: 1.2 });
      if (won === 'you') playSound('duff-win', { delay: 0.6 });
    } else if (inningsOver(m)) {
      const i = now(m);
      this.told = {
        word: `${i.side === 'you' ? 'You' : 'They'} made ${scoreOf(i)}`,
        sub: `${i.side === 'you' ? 'They need' : 'You need'} ${i.runs + 1} to win. ${i.side === 'you' ? 'Now you bowl.' : 'Now you bat.'}`,
        tone: 'plain',
      };
      this.phase = 'break';
      this.hitBefore = undefined;
      this.talk.say('break', { now: true });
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
    // They walk by themselves (src/minigames/cricket/entrance.ts).
    if (this.phase === 'walk' || this.phase === 'toss') return;
    if (this.rejoice(dt)) return;
    const { stage, play, ground } = this;
    const { ball } = play;
    const before = this.phase === 'ready' || this.phase === 'runup';
    const bowler = this.men[play.bowler]!;
    if (before || this.phase === 'menu')
      q.copy(bowler.at).setY(stage.court.y + 1.3);
    else stage.p(ball.x, ball.z, ball.y, q);
    for (const who of stage.athletes) who.look.copy(q);
    if (before || this.phase === 'menu')
      stage.p(ground.crease, 0, 1.4, bowler.look);
    for (let k = 0; k < this.men.length; k += 1)
      if (k === play.bowler) this.bowls(dt, bowler);
      else this.fields(dt, k);
    this.bats(dt);
    // After a boundary they turn to the people in front of them.
    if (this.phase === 'result' && play.done?.boundary)
      for (const who of this.pair) who.face(dt, stage.yaw + Math.PI, 5);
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
    // Down again after a jump.
    who.hop = Math.max(0, who.hop - 2.4 * dt);
    if (play.holder === k && play.away) {
      stage.p((play.due - play.t < 2 ? 1 : -1) * ground.half, 0, 0, p);
      who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 8);
      // Straight up from the knee, when it has to go fast.
      const up = who.motion === KNEE_STOP && who.untilContact < -0.3;
      if ((!who.busy || up) && left < THROW.contact)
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
      // Over the head: off the ground for it.
      if (motion === CATCH && h > 1.9 && left < 0.3)
        who.hop = Math.max(who.hop, 0.34 * (1 - (left / 0.3) ** 2));
    } else if (play.phase === 'live' && mine) {
      if (left > -0.1 && ball.y < 1.2)
        // Once he is down he stays with it, however slow the ball gets.
        motion =
          who.motion === KNEE_STOP || (!who.busy && ball.speed > 9)
            ? KNEE_STOP
            : PICK_UP;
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
    if (this.taking) {
      // From the edge of the pitch to the two ends.
      for (const [who, a, b] of [
        [striker, crease - 0.02, 0.36],
        [partner, -crease - 0.15, 1.5],
      ] as const) {
        stage.p(a, b, 0, p);
        const left = who.go(dt, p.x, p.z, 2.4, 6);
        const bat = stage.yaw + (who === striker ? Math.PI / 2 : 0);
        who.face(
          dt,
          left > 0.5 ? Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)) : bat,
          6,
        );
        if (left < 0.3 && who === striker) who.stand(BAT_READY);
      }
      return;
    }
    if (this.sighs && this.phase === 'result' && !striker.busy) {
      this.sighs = false;
      striker.play(LOOK_BACK);
    }
    if (play.phase === 'flight' || this.phase === 'menu') {
      if (
        this.lets &&
        this.phase === 'play' &&
        !striker.busy &&
        !play.passed &&
        this.clock > play.plan.bat - 0.42
      )
        // Under a bouncer at the body, otherwise the bat out of the way.
        striker.playFor(
          play.plan.height > 1.05 && Math.abs(play.plan.line) < 0.4
            ? DUCK
            : LEAVE,
          play.plan.bat - this.clock,
        );
      if (
        this.phase === 'play' &&
        !striker.busy &&
        !play.stroke &&
        !this.lets &&
        !play.passed &&
        this.clock > play.plan.bat - 0.62
      )
        // High at the back, so that the click brings a whole swing down.
        striker.windUp(BAT_DRIVE, 0.2);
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
    const intro = this.intro || this.taking;
    const waits = this.phase === 'ready' || this.phase === 'runup' || intro;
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
    shown.visible = !intro || this.phase === 'menu';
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
    const { arrow, ring, spot, closing, ground } = this;
    const flies = this.phase === 'play' && play.phase === 'flight';
    const aims = this.batting && (waits || flies) && !intro;
    arrow.visible = aims;
    const way =
      aims && this.seen && !play.stroke ? wayFor(play.plan) : undefined;
    for (const k of ['off', 'straight', 'leg'] as const) {
      const fan = this.fans[k];
      // On the hard level the arrow alone has to do.
      fan.visible = k === way && this.level !== 'hard';
      if (!fan.visible) continue;
      stage.p(ground.crease, 0, 0.01, fan.position);
      fan.rotation.y = stage.yaw + Math.PI;
    }
    if (aims) {
      const aim = this.aimOf(this.ctx.player.yaw());
      arrow.material.color.setHex(
        ARROW[way ? sideFit(aim, play.plan) : 'open'],
      );
      stage.p(ground.crease, 0, 0.012, arrow.position);
      arrow.rotation.y = stage.yaw + Math.PI - aim;
    }
    ring.visible = spot.visible = false;
    if (!this.batting && (waits || flies) && !intro) {
      // Seen from far behind: large enough to steer.
      ring.scale.set(1.7, 1, 2.4);
      ring.rotation.y = stage.yaw + Math.PI / 2;
      stage.p(this.mark.x, this.mark.z, 0.014, ring.position);
      ring.visible = true;
      const tip = this.phase === 'ready' && !this.taking && this.tip;
      if (tip) {
        // Where it would hurt him.
        spot.material.color.setHex(0x35b56a);
        spot.scale.set(3.6, 1, 5);
        spot.rotation.y = ring.rotation.y;
        stage.p(
          this.markX(kindOf(tip.kind).up ?? 0),
          tip.z,
          0.012,
          spot.position,
        );
        spot.visible = true;
      }
    } else if (this.batting && this.seen) {
      // Where it lands: from his first step, so a shot can be chosen in peace.
      const { land } = play.plan;
      if (land && !play.bowled.bounced) {
        // Closes in while he runs. Long along the pitch: seen from low down.
        const s = 1.5 + 1.1 * clamp(-this.clock / RUNUP, 0, 1);
        ring.scale.set(s, 1, s * 1.5);
        ring.rotation.y = stage.yaw + Math.PI / 2;
        stage.p(land.x, land.z, 0.014, ring.position);
        spot.material.color.setHex(0xd8322a);
        spot.scale.set(1.2, 1, 1.8);
        spot.rotation.y = ring.rotation.y;
        spot.position.copy(ring.position);
        ring.visible = spot.visible = true;
      }
    }
    const helps = this.batting && flies && !play.stroke && this.helped;
    const left = play.moment - this.clock;
    closing.visible = helps && left > 0;
    if (closing.visible) {
      stage.p(batPlane(ground), play.plan.line, 0.016, closing.position);
      closing.scale.setScalar(0.22 + left * 2.2);
    }
  }
  /** What to bowl at the man who faces now. */
  private get tip() {
    if (this.batting || !this.match) return undefined;
    return tipFor(THEM[now(this.match).striker]!, this.past);
  }
  /** You can see where this ball will land: at once, on hard only at the end. */
  private get seen() {
    if (this.phase === 'runup')
      return this.level !== 'hard' || this.clock > -HARD_EYE;
    return this.phase === 'play' && this.play.phase === 'flight';
  }
  /** Before the first ball. */
  private get intro() {
    return (
      this.phase === 'menu' || this.phase === 'walk' || this.phase === 'toss'
    );
  }
  /** A ring closes round the right moment, too. */
  private get helped() {
    return this.level !== 'hard';
  }

  /** Your player beside the menu, which has the left of the picture. */
  private portrait(from: Vector3, to: Vector3) {
    const { stage, ground, batting } = this;
    const t = Math.min(1, this.flown / 9);
    const drift = 0.5 * (1 - (1 - t) ** 2);
    const [a, b] = batting
      ? [ground.crease - 0.02, 0.36]
      : [-ground.crease - runLeft(RUNUP), -0.75];
    if (batting) {
      stage.p(a - 3.6 + drift, b + 2.3 - drift, 1.05, from);
      stage.p(a + 0.35, b - 1.65, 1.12, to);
    } else {
      stage.p(a + 3.6 - drift, b - 2.1 + drift, 1.2, from);
      stage.p(a - 0.4, b + 1.65, 1.2, to);
    }
  }

  /** The place the ball is played from: behind the striker or the bowler. */
  private view(from: Vector3, to: Vector3) {
    const { stage, ground } = this;
    const { half } = ground;
    if (this.taking && this.phase === 'ready') {
      // Over the stumps: the batters come towards us, the others run out.
      const k = clamp((this.wait - this.pauseBefore) / TAKE, 0, 1);
      stage.p(half + 3.6, 2.9 - 1.2 * k, 1.35 + 0.5 * k, from);
      stage.p(half - 7, 0.7, 1.3, to);
    } else if (this.phase === 'menu') this.portrait(from, to);
    else if (this.intro) this.entrance.view(from, to);
    else if (this.phase === 'replay') {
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
    let fov =
        this.phase === 'menu' ? 34 : this.intro ? 44 : this.batting ? 42 : 28,
      gaze = 3;
    if (this.intro) return stage.film(dt, at, look, fov, 5, 5);
    if (this.taking !== this.took) {
      this.took = this.taking;
      stage.cutTo(at, look);
    }
    if (this.taking) return stage.film(dt, at, look, 46, 4, 4);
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
    // The last look belongs to the one who did it: the face, not the back.
    const star =
      this.phase === 'result' && this.wait < (this.hero ? 2.3 : 1.9)
        ? (this.hero ?? (play.done?.boundary ? this.pair[0] : undefined))
        : undefined;
    if (star) {
      const a = stage.a(star.at.x, star.at.z),
        b = stage.b(star.at.x, star.at.z);
      // From the middle of the ground, where nothing stands in the way.
      const side = a > -8 ? -1 : 1;
      const d = this.hero ? 5.2 : 3.6;
      stage.p(a + side * d, b - 1.2 * Math.sign(b || 1), 1.75, at);
      stage.p(a, b, 1.3, look);
      if (this.starred !== star) stage.cutTo(at, look);
      fov = 40;
      gaze = 6;
    }
    this.starred = star;
    stage.film(dt, at, look, fov, 3, gaze);
  }

  // -------------------------------------------------------------------- words

  private tell(dt: number) {
    const { screen, match: m, play } = this;
    const said = this.talk.caption;
    screen.talk(said?.who ?? '', said?.text ?? '');
    if (!m) {
      screen.board(undefined);
      screen.plan(undefined, 1);
      screen.big(
        this.told?.word ?? '',
        this.told ? `${this.told.sub}. Click to skip` : '',
      );
      return;
    }
    const i = now(m);
    const goal = target(m);
    const left = ballsLeft(m),
      runs = needed(m);
    const count = `${left} ball${left === 1 ? '' : 's'}`;
    screen.board({
      team: i.side === 'you' ? 'You bat' : 'They bat',
      target: goal,
      runs: i.runs,
      wickets: i.wickets,
      over: `${overs(i.balls)} of ${m.rules.overs}`,
      need: i.freeHit
        ? ['Free hit', count]
        : runs === undefined
          ? [String(left), left === 1 ? 'ball left' : 'balls left']
          : [`Need ${runs}`, `from ${count}`],
      marks: thisOver(i),
      pair: [i.striker, i.other].map((n) => {
        const { name, runs, balls } = i.batters[n]!;
        return [name, String(runs), String(balls)] as const;
      }),
      theirs: i.side === 'them',
      bowler: this.batting ? this.bowlerNow.name : 'You',
    });
    const waits =
      !this.taking && (this.phase === 'ready' || this.phase === 'runup');
    if (this.told) screen.big(this.told.word, this.told.sub, this.told.tone);
    else screen.big('');
    if (this.phase === 'replay') screen.big('Replay', 'Click to skip');
    this.thinkIn -= dt;
    if (this.thinkIn <= 0) {
      this.thinkIn = 0.1;
      this.calls =
        this.batting &&
        this.phase === 'play' &&
        play.phase === 'live' &&
        !play.stroke?.sure
          ? play.running
            ? play.more
              ? 'MORE'
              : play.late
                ? 'BACK'
                : 'RUN'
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
              : this.calls === 'BACK'
                ? 'Too short! Press S, go back'
                : this.calls === 'RUN'
                  ? 'Run!'
                  : this.calls,
      this.calls === 'YES' || this.calls === 'MORE' || this.calls === 'RUN'
        ? 'yes'
        : this.calls === 'NO' || this.calls === 'BACK'
          ? 'no'
          : '',
    );
    screen.word(
      (this.told ? '' : this.word) ||
        (this.batting && this.seen && !play.stroke && this.level !== 'hard'
          ? adviceFor(play.plan)
          : '') ||
        (this.phase === 'ready'
          ? this.coming
            ? 'The players are coming…'
            : this.batting
              ? `${this.bowlerNow.name} bowls: ${this.bowlerNow.note}`
              : this.wait < 0
                ? `Set the mark. ${this.tip?.text ?? 'Then hold the left button'}`
                : ''
          : ''),
    );
    screen.bar(this.bar());
    screen.due(
      this.batting &&
        this.phase === 'play' &&
        play.phase === 'flight' &&
        !play.stroke
        ? play.moment - this.clock
        : undefined,
      wayFor(play.plan),
      sideFit(this.aimOf(this.ctx.player.yaw()), play.plan),
    );
    screen.balls(
      !this.batting && waits
        ? KINDS.map((k, n) => ({
            key: String(n + 1),
            text: k.name,
            on: n === this.kind,
            tip: k.id === this.tip?.kind,
          }))
        : [],
    );
    screen.plan(
      play,
      this.batting ? 1 : -1,
      this.batting && (waits || play.phase === 'flight')
        ? this.aimOf(this.ctx.player.yaw())
        : undefined,
      `#${this.arrow.material.color.getHexString()}`,
    );
  }
  /** What works now, for the sign at the edge. */
  private keys(): Keys {
    const { play, phase } = this;
    if (this.taking || phase === 'replay') return SKIP;
    if (phase === 'result' || phase === 'break' || phase === 'end')
      return this.wait < this.skipAt ? SKIP : NONE;
    if (!this.batting)
      return phase === 'ready' ? BOWLING : phase === 'runup' ? LET_GO : NONE;
    if (phase === 'ready' || phase === 'runup') return BAT;
    if (phase !== 'play') return NONE;
    if (!play.stroke) return play.phase === 'flight' ? BAT : NONE;
    // A sure four or six needs no legs, a missed ball gives no run.
    if (play.stroke.sure || play.stroke.grade === 'miss') return NONE;
    return play.running ? MORE : RUNS;
  }
  private bar(): Bar | undefined {
    const { phase } = this;
    if (
      phase === 'replay' ||
      phase === 'break' ||
      phase === 'end' ||
      this.taking ||
      (!this.batting && this.play.phase !== 'flight') ||
      (this.batting && this.clock > this.play.moment + 0.9)
    )
      return undefined;
    if (this.batting) {
      // The needle leaves with the ball and is in the green when it arrives.
      const { play } = this;
      const { perfect, good, edge } = windows(play.setup.aid!);
      const w = (s: number) =>
        clamp(GREEN_AT * (1 + s / Math.max(0.1, play.moment)), 0, 1);
      return {
        bat: true,
        fair: [w(-good), w(good)],
        green: [w(-perfect), w(perfect)],
        over: w(edge),
        needle: w(
          this.barAt ??
            (phase === 'play' || phase === 'result'
              ? this.clock - play.moment
              : -9),
        ),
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
  hud(): MiniGameHud {
    const { match: m, asks: ask } = this;
    if (ask)
      return {
        own: true,
        score: 'Cricket',
        status: '',
        help: this.paused
          ? 'Click, or press a number. Esc goes on'
          : 'Click, or press a number',
        question: {
          text: ask.text,
          options: ask.options,
          menu: ask.title,
          low: !this.paused,
        },
      };
    if (this.sets)
      return {
        own: true,
        score: 'Cricket',
        status: '',
        help: 'Arrow keys and Enter work too',
        setup: this.settings(),
      };
    if (!m) return { score: '', status: '', help: '' };
    const i = now(m);
    return {
      own: true,
      score: scoreOf(i),
      status: `Over ${overs(i.balls)} of ${m.rules.overs} · ${this.told?.word ?? situation(m)}`,
      keys: this.keys(),
      help: this.batting
        ? 'Mouse or A/D: turn the arrow until it is green · Click when the needle is in the green: left for a four, right for a six · Space: block · W: run · S: go back · Esc: pause'
        : 'Mouse or WASD: where it lands · 1–8 ball · 9 field · Hold left to run in, let go in the green · Esc: pause',
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.sharpAgain();
    this.talk.silence();
    this.voice.leave();
    this.entrance.dispose();
    this.screen.dispose();
    for (const m of this.marks) {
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
    { id: 'batting', label: 'Bat: chase a target' },
    { id: 'match', label: 'A match: bat and bowl' },
    { id: 'bowling', label: 'Bowl: defend a score' },
  ],
  start: (ctx, mode) => new Cricket(ctx, mode),
};
