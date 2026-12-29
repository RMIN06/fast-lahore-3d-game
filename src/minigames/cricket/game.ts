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
import { CHOICES, Commentary, shotSlot } from './commentary';
import { Asking } from './asking';
import { Bodies, CLAY, GRASS, MOTIONS, runLeft } from './bodies';
import { Fans } from './fans';
import { breaksAfter } from './moves';
import { Lens, TAKE } from './camera';
import type { Choice } from './commentary';
import { Entrance } from './entrance';
import {
  BAT,
  BOWL as BOWLING,
  LET_GO,
  MORE,
  NONE,
  REVIEW,
  RUN as RUNS,
  SKIP,
} from './keys';
import type { Keys } from './keys';
import { LiveCall } from './live';
import { Arrival } from '../sports/athlete';
import type { Athlete, Stance } from '../sports/athlete';
import { CRICKET, VOLLEYBALL_NET, cricketCourt } from '../sports/courts';
import { BALLS, STEP } from '../sports/flight';
import { Debris } from '../sports/keeping';
import {
  BAT_READY,
  CHEER,
  CROUCH,
  DISMAY,
  FIELD_READY,
  SIGNAL_FOUR,
  SIGNAL_OUT,
  SIGNAL_SIX,
} from '../sports/motion';
import {
  APPEAL,
  FREE_HANDS,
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
  nerveOf,
  orderOf,
  wantsRun,
} from './ai';
import type { FieldName, Level, Memory, State } from './ai';
import {
  DEG,
  LEAD,
  SIDES,
  sideFit,
  timingWord,
  TOO_SOON,
  adviceFor,
  wayFor,
  windows,
  wrap,
} from './batting';
import type { Fit, How, Stroke, Way } from './batting';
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
import { FieldEditor } from './field-editor';
import { loadOwn, nextField, spotsOf } from './fields';
import { groundOf } from './ground';
import { JOINED } from './joined';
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
  runsOf,
  scoreOf,
  situation,
  target,
  thisOver,
  toGo,
  verdict,
} from './match';
import type { Match, Side } from './match';
import { isNight, lightOf, lightsAlone, lightUp } from './night';
import { Grass } from './grass';
import { Moments } from './moments';
import type { Light } from './night';
import { BOWLERS, THEM, US } from './people';
import type { Batter, Bowler } from './people';
import { Pitch } from './pitch';
import { FIELDING, Play } from './play';
import type { Event, Ground, Setup } from './play';
import { reviewable, settled } from './review';
import type { Decision } from './review';
import { Screen } from './screen';
import { TimeLimit } from './time-limit';
import type { Bar, Clock, Tone } from './screen';
import { lighterPicture } from './sharpness';
import { Announcer } from './talk';
import { Repeats } from './repeat';
import { dayCounts } from './day-counts';
import { noteDaily } from '../../systems/daily';
import { replayPick } from '../sports/replay';

// Cricket on the cricket ground: a short match against another side. You bat
// (aim with the mouse, click when the ball is at the bat, call the runs) and
// you bowl (set the mark, run in, let go in the green). What happens is worked
// out in play.ts; this file reads the hands, moves the people and the camera.

/** The view turns the aim: this much more, so all sides are in reach. */
const GAIN = 1.7;
/** Share of the normal speed in a replay. */
const SLOW = 0.4;

/** Where the green of the bar lies (share of its width); the ball leaves at 0. */
const GREEN_AT = 0.74;
/** The arrow says whether the direction suits the ball. */
const ARROW: Record<Fit | 'open', number> = {
  open: 0xf3eee4,
  right: 0x46d973,
  fair: 0xffc04a,
  wrong: 0xff5a45,
};
const GRADE: Record<Stroke['grade'], number> = {
  perfect: 0x46d973,
  good: 0xffc04a,
  edge: 0xff5a45,
  miss: 0xff5a45,
};
/** On the hard level the landing spot shows this long before he lets go (s). */
const HARD_EYE = 0.5;
/** After a skip the bowler is there this soon (s). */
const QUICK = 0.45;
/** The ring at the bat keeps the colour of the hit so long (s). */
const SHOWN = 0.7;
/** The wave after a hit (s). */
const WAVE = 0.32;
const CHALK = 0xf2efe6;
/** The bat may be this far short of the line, with a hand's breadth more (m). */
const SHORT = 0.9;
/** Seconds to find the mouse again after the pause. */
const CATCH_UP = 1.3;
/** Runs an over to choose from; the first answer is a surprise. */
const RATES = [6, 9, 12, 15, 18] as const;
const OVERS = [2, 5, 10] as const;

type Phase =
  | 'menu'
  | 'walk'
  | 'toss'
  | 'ready'
  | 'runup'
  | 'play'
  | 'appeal'
  | 'review'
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
  at = new Vector3(),
  look = new Vector3();
const turned = new Quaternion();
const UP = new Vector3(0, 1, 0);

/** What the player chose the last time. */
const MANNERS = stylesOf('cricket');

const SETUP_KEY = 'cricket-setup';
const upTo = (n: number) => z.number().int().min(0).max(n);
const setupSchema = z.object({
  level: upTo(2),
  overs: upTo(OVERS.length - 1),
  goal: upTo(RATES.length),
  light: z.string().optional(),
});
/** The people round the ground stay behind the commentators (share). */
const CROWD = 0.21;

/** A second press so soon after the first is not a second run (s). */
const TWICE = 0.7;
const KEEP_HOLDING = 'Keep holding until the needle is in the green';
/** His time is up and nobody holds the button: he lets go so late, a fair ball (s). */
const BY_HIMSELF = 0.05;
/** So long the bowler waits for men on their way to a new place, at most (s). */
const WALKING = 5;

export class Cricket implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly ground: Ground;
  private readonly screen: Screen;
  protected readonly editor: FieldEditor;
  private lampsOff: (() => void) | undefined;
  private readonly voice = new CommentaryVoice('cricket', savedStyle(MANNERS));
  readonly talk = new Commentary(savedVoice(), this.voice, undefined, true);
  readonly live = new LiveCall(this.talk);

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
  last:
    | { word: string; stroke?: Stroke | undefined; by?: 'keeper' | undefined }
    | undefined;

  private ask: Ask | undefined;
  /** The setup screen is open. */
  private sets = false;
  protected chosen: z.infer<typeof setupSchema> = readKept(
    SETUP_KEY,
    setupSchema,
    {
      level: 0,
      overs: 0,
      goal: 0,
    },
  );
  /** Esc: the match stands still behind this menu. */
  private paused: Ask | undefined;
  /** Seconds until it goes on after the pause. */
  private resumeIn = 0;
  private left = false;
  /** Plays the same match again. */
  private again: (() => void) | undefined;
  /** What a shot to the wrong side brings on this ball. */
  private luck = 0;
  wait = 0;
  private share = 0;
  bowlerNow: Bowler = BOWLERS[0]!;
  /** In which order they bowl in this innings. */
  private bowlers: readonly Bowler[] = BOWLERS;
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
  slip = 0;
  private home = 0;
  protected word = '';
  protected told: { word: string; sub: string; tone: Tone } | undefined;
  private barAt: number | undefined;
  private replayed = false;
  /** How long you may still set the field and choose the ball. */
  readonly limit = new TimeLimit();
  /** The field was changed so far into that time (s). */
  private changedAt = 0;
  /** The button was pressed while the men were still walking. */
  private keen = false;
  /** His time was up: he runs in by himself and nothing stops him. */
  private forced = false;
  /** Somebody clicked to go on: the next ball comes quickly. */
  protected quick = false;
  /** The striker has tapped his bat before this ball. */
  private tapped = false;
  /** Before the first ball of an innings: fielders run out, batters walk in. */
  taking = false;
  /** The computer's batter does not play at this one. */
  lets = false;
  /** Speed out of the hand (km/h). */
  private speed = 0;
  /** How bold their batters run on this ball. */
  protected nerve = 0;
  private thinkIn = 0;
  private calls = '';
  private done: MiniGameResult | undefined;

  // ---- what is drawn
  readonly shown: Object3D;
  readonly streak: Streak;
  /** Stumps and bails of both ends. */
  readonly sticks: Object3D[] = [];
  /** Slow replays; only when one plays alone (repeat.ts). */
  private readonly repeats: Repeats | undefined;
  private readonly wickets: Debris[] = [];
  private readonly pitch: Pitch;
  private readonly grass: Grass;
  readonly bodies: Bodies;
  /** The people round the ground. */
  readonly crowd: Fans;
  private readonly lens = new Lens(this);
  protected readonly announcer = new Announcer(this);
  readonly asking = new Asking(this);
  private readonly arrival = new Arrival();
  readonly entrance: Entrance;
  /** What follows when they have walked in, or when the coin is down. */
  private then: (() => void) | undefined;
  protected coming = false;
  /** Way from the worked-out ball to the drawn one: hands are never exact. */
  private readonly off = new Vector3();
  private carried = false;
  private readonly arrow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  /** The middle of the landing spot. */
  private readonly spot: Mesh<RingGeometry, MeshBasicMaterial>;
  /** Closes round `goal`, the place where bat and ball meet, in time. */
  private readonly closing: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly goal: Mesh<RingGeometry, MeshBasicMaterial>;
  /** The right side for a ball, drawn on the ground. */
  private readonly fans: Record<Way, Mesh<RingGeometry, MeshBasicMaterial>>;
  private readonly sharpAgain = lighterPicture();

  constructor(
    readonly ctx: MiniGameContext,
    readonly mode: string,
  ) {
    const stage = (this.stage = new Stage(ctx, cricketCourt(ctx.venue), 14));
    const { shop, court } = stage;
    this.ground = groundOf(court);
    this.screen = new Screen(this.ground);
    this.editor = new FieldEditor(this.ground);
    this.fetchVoices();
    stage.hidePlayer();
    this.crowd = stage.crowd = new Fans(stage.root, court, shop);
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
    this.pitch = new Pitch(stage, this.ground);
    this.grass = new Grass(stage, this.ground);
    for (const end of [-1, 1]) {
      const w = shop.wicket(CRICKET.drawn.stumpGap);
      stage.p(end * half, 0, 0, w.group.position);
      w.group.rotation.y = Math.atan2(-court.u[1], court.u[0]);
      stage.root.add(w.group);
      const d = new Debris();
      w.stumps.forEach((s) => d.add(s, 0.02));
      w.bails.forEach((b) => d.add(b, 0.01));
      this.sticks.push(...w.stumps, ...w.bails);
      this.wickets.push(d);
    }
    this.shown = shop.ball('cricket');
    stage.root.add(this.shown);
    this.streak = stage.streak(BALLS.cricket.radius, 0xffe9e0);
    this.streak.strength = 0.32;

    this.bodies = new Bodies(this);
    this.entrance = new Entrance(stage, this.bodies.umpire);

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
    // These two stand upright at the bat, in front of everything.
    this.closing = new Mesh(new RingGeometry(0.93, 1, 40), flat(0xffffff, 0.9));
    this.goal = new Mesh(new RingGeometry(0.8, 1, 32), flat(0xffffff, 0.9));
    this.closing.material.depthTest = this.goal.material.depthTest = false;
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
        if (this.asks || this.sets || this.editor.open) freeMouse();
      });

    this.repeats = Repeats.for(this);
    this.lamps();
    this.begin();
  }

  private get marks() {
    const { arrow, ring, spot, closing, goal, fans } = this;
    return [
      arrow,
      ring,
      spot,
      closing,
      goal,
      fans.off,
      fans.straight,
      fans.leg,
    ];
  }
  /** The menu that is open. */
  private get asks(): Ask | undefined {
    return this.paused ?? this.ask;
  }

  // ------------------------------------------------------------ before a match

  protected begin() {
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
    const { lights } = this;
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
        ...(lights.length
          ? [
              {
                id: 'light',
                label: 'Light',
                options: lights.map((l) => l.label),
                at: lights.findIndex((l) => l.id === this.light),
              },
            ]
          : []),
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
  /** The lights to choose from; none before they are joined. */
  private get lights() {
    return JOINED.light ? lightsAlone(isNight()) : [];
  }
  private get light(): Light {
    const night = isNight();
    // Friends have three lights to choose from, and those stay theirs.
    return this.glides
      ? lightOf(this.chosen.light, night)
      : lightOf(this.chosen.light, night, lightsAlone(night));
  }
  protected lamps() {
    if (!JOINED.light) return;
    this.lampsOff = lightUp(this.ground, this.light, this.stage.root);
    this.talk.lamps = this.light === 'lit';
  }
  /** A choice of the setup screen, or its button. */
  act(id: string) {
    if (!this.sets || this.paused) return;
    if (id === 'go') return this.walkOut();
    const [row, to] = id.split(':');
    const i = Number(to);
    if (row === 'voice') return this.voices(i);
    if (row === 'style') return this.manner(i);
    if (row === 'light') {
      const light = this.lights[i]?.id;
      if (!light) return;
      this.chosen = { ...this.chosen, light };
      writeKept(SETUP_KEY, this.chosen);
      return this.lamps();
    }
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
  protected walkIn(title: string, then: () => void, bats?: boolean) {
    this.ask = undefined;
    this.then = then;
    this.phase = 'walk';
    this.told = { word: title, sub: 'The teams walk in', tone: 'plain' };
    const { you, ours, theirs, fielders, keeper, theirBowler } = this.bodies;
    const mates = ours.slice(1);
    this.bodies.dress(bats !== false);
    if (bats === undefined)
      this.entrance.begin(
        ...this.files([
          [you, ...mates, ...fielders.slice(0, 2)],
          [...theirs, theirBowler, ...fielders.slice(2, 4)],
        ]),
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
  /** Who walks in on which side, and whether the captains shake hands. */
  protected files(
    two: [Athlete[], Athlete[]],
  ): [Athlete[], Athlete[], boolean?] {
    return two;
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
    this.asking.close();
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
  private newInnings() {
    this.announcer.met.clear();
    this.past = [];
    this.hits = [];
    // Whoever has drawn a field of his own bowls to it from the first ball.
    const bowls = now(this.match!).side !== 'you';
    this.field =
      JOINED.field && bowls && loadOwn(this.ground) ? 'own' : 'normal';
    this.asking.innings(this.match!.rules.overs);
    this.bodies.seats = new Map();
    this.bowlers = orderOf(BOWLERS, this.ctx.random);
    this.nextBall();
  }

  // ---------------------------------------------------------------- the pause

  /** Esc: the match waits; a second Esc goes on. */
  escape(): boolean {
    if (this.done) return false;
    if (this.editor.open) {
      this.editor.leave();
      return true;
    }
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
      ...(JOINED.field && this.match && !asked && this.mayMove
        ? [['Set the field', () => this.setField()] as [string, () => void]]
        : []),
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
      ...(this.repeats ? [replayPick(() => this.pauseMenu())] : []),
      ['Leave match', () => (this.left = true)],
    ];
    this.paused = {
      title: 'Paused',
      text: this.match ? situation(this.match) : 'The match has not begun yet.',
      options: picks.map(([name]) => name),
      pick: (i) => picks[i]![1](),
    };
  }
  /** The plan of the field opens; the match stands still. */
  private setField() {
    this.paused = undefined;
    if (!this.mayMove) return this.resume();
    this.limit.more('plan');
    this.editor.start(spotsOf(this.field, this.ground));
    if (this.editor.open) freeMouse();
    else this.resume();
    this.planned();
  }
  private fieldSet(saved: boolean) {
    if (saved && this.mayChange) {
      this.field = 'own';
      this.moveMen();
    }
    this.resume();
  }
  /** Another field: everybody walks there, and the bowler waits for them. */
  private moveMen() {
    this.play = this.newPlay();
    this.changedAt = this.limit.spent;
    this.planned();
  }
  /** The field, or the time for it, has changed (for friends). */
  protected planned() {}
  /**
   * From the first step of the run-up until the ball is dead nothing of the
   * field changes: no place, no part, no keeper.
   */
  get locked(): boolean {
    return ['runup', 'play', 'appeal', 'review'].includes(this.phase);
  }
  /** The field can be changed, as far as the ball is concerned. */
  private get mayChange() {
    return this.phase === 'ready' && !this.batting;
  }
  private get mayMove() {
    return this.mayChange && !this.taking && !this.limit.over && !this.locked;
  }
  /** The time for the field and the ball runs now. */
  protected get counts() {
    return this.mayChange && !this.taking && !this.coming && this.wait < 0;
  }
  /** For the clock on the screen; undefined: nobody has to decide anything. */
  protected get clockFor(): Clock | undefined {
    const { left, limit } = this.limit;
    return this.counts
      ? { who: 'Your field, your ball', left, limit }
      : undefined;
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
      'interact',
    ] as const)
      input.consume(a);
    input.released('primary');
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
    const spots = spotsOf(this.field, this.ground);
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
    this.live.begin();
    this.announcer.before(m);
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
    this.prepare();
  }
  /** The ball is chosen: everybody to his place. */
  protected prepare() {
    const m = this.match!;
    const i = now(m);
    this.luck = this.ctx.random();
    this.play = this.newPlay();
    this.phase = 'ready';
    this.taking = i.marks.length === 0;
    this.wait = this.taking
      ? this.pauseBefore + TAKE
      : this.quick
        ? Math.min(QUICK, this.pauseBefore)
        : this.pauseBefore;
    this.quick = false;
    this.lets = this.bodies.sighs = false;
    this.clock = -RUNUP;
    this.slip = 0;
    this.told = this.taking ? { ...this.opening(), tone: 'plain' } : undefined;
    this.word = '';
    this.streak.tint(kindOf(this.next!.kind).tint);
    this.barAt = undefined;
    this.replayed = false;
    this.tapped = false;
    this.bodies.hero = undefined;
    this.limit.begin(thisOver(i).length === 0);
    this.changedAt = 0;
    this.keen = this.forced = false;
    this.keyAim = this.keyLong = 0;
    this.calls = '';
    this.ranAt = -9;
    this.home = this.stage.yaw + (this.batting ? Math.PI : 0);
    stagePlayer(this);
    this.forget();
    this.place(this.glides && !this.taking);
  }

  /** Seconds before he may run in. */
  get pauseBefore() {
    return this.batting ? 1.3 : 0.25;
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

  /** Everybody to his place for the ball; `soft`: whoever is seen walks there. */
  protected place(soft = false) {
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
      who.root.visible = true;
      if (seen?.has(who)) return this.bodies.setsOff(who);
      who.place(p.x, stage.court.y, p.z, yaw);
      this.bodies.arrived(who);
    };
    const seen = soft
      ? new Set(stage.athletes.filter((who) => who.root.visible))
      : undefined;
    for (const who of stage.athletes) who.root.visible = false;
    this.seat();
    // Side-on: the bat's side (−x of the body) towards the bowler.
    const [a0, b0] = this.taking ? [crease - 7.6, 2.1] : [crease - 0.02, 0.36];
    const [a1, b1] = this.taking ? [-crease - 7, 2.6] : [-crease - 0.15, 1.5];
    if (this.taking) {
      put(
        this.bodies.pair[0]!,
        a0,
        b0,
        stage.yawTo(a0, b0, crease, 0),
        RUN_WITH_BAT,
      );
      put(
        this.bodies.pair[1]!,
        a1,
        b1,
        stage.yawTo(a1, b1, -crease, 1),
        RUN_WITH_BAT,
      );
    } else {
      put(this.bodies.pair[0]!, a0, b0, away + Math.PI / 2, BAT_READY);
      put(this.bodies.pair[1]!, a1, b1, away, RUN_WITH_BAT);
    }
    put(this.bodies.umpire, -half - 1.7, 0.95, away, FREE_HANDS);
    this.bodies.men = this.crew();
    play.men.forEach((m, k) => {
      if (k === play.bowler)
        put(
          this.bodies.men[k]!,
          -crease - runLeft(RUNUP),
          -0.75,
          away,
          FREE_HANDS,
        );
      else
        put(
          this.bodies.men[k]!,
          m.x,
          m.z,
          k === play.keeper ? home : stage.yawTo(m.x, m.z, crease, 0),
          k === play.keeper ? CROUCH : FIELD_READY,
        );
    });
    this.dress();
    this.wickets.forEach((w) => w.reset());
    this.falls = this.taker = undefined;
    this.moments.stop();
    this.carried = true;
    this.off.set(0, 0, 0);
    this.streak.clear();
    this.lens.cutIn = Infinity;
    this.lens.view(at, look);
    // The camera of the broadcast stays where it is.
    if (!soft || this.ctx.camera.position.distanceTo(at) > 4)
      stage.cutTo(at, look);
  }
  protected seat() {
    this.bodies.seat();
  }
  /** Who fields, in the order of `play.men`: the keeper and the bowler last. */
  protected crew(): Athlete[] {
    const { fielders, keeper, theirBowler, you } = this.bodies;
    return [...fielders, keeper, this.batting ? theirBowler : you];
  }
  protected dress() {
    this.bodies.dress(this.batting);
  }

  // ---------------------------------------------------- what friends change
  // (src/multiplayer/games/cricket.ts)

  /** What the two teams are called, when they have names. */
  protected get teams(): Readonly<Record<Side, string>> | undefined {
    return undefined;
  }
  /** Nobody on this side of the screen plays: they only look on. */
  get looksOn() {
    return false;
  }
  /** The picture of the broadcast, for those who neither bat nor bowl. */
  get tv() {
    return false;
  }
  /** Where a man of the field is; your own is where your keys have brought him. */
  whereIs(k: number): { readonly x: number; readonly z: number } {
    return this.play.men[k]!;
  }
  /** The camera goes with this man of the field. */
  get followed(): Athlete | undefined {
    return undefined;
  }
  /** You have the ball in your hand, and the others do not know it yet. */
  protected get claims(): Athlete | undefined {
    return undefined;
  }
  /** Friends look on: nobody jumps to his place, everybody walks. */
  get glides() {
    return false;
  }
  /** Said while an innings begins. */
  protected opening(): { word: string; sub: string } {
    return {
      word: this.weBat ? 'Your batters walk out' : 'Take the field',
      sub: 'Click to skip',
    };
  }
  /** The commentary of this match only: numbers of the rows of the start screen. */
  protected speak(voice: number, style: number) {
    const choice = (Object.keys(CHOICES) as Choice[])[voice];
    const manner = MANNERS[style];
    if (manner && manner !== this.voice.style) {
      this.talk.silence();
      this.voice.style = manner;
    }
    if (choice && choice !== this.talk.choice) this.talk.choose(choice);
    this.fetchVoices();
  }

  /** Your own hands hold the bat. */
  protected get yours() {
    return this.batting;
  }
  /** You decide about the runs: the signs for them are for you. */
  protected get callsRuns() {
    return this.yours;
  }
  /** This computer plays the batter. */
  protected get robotBats() {
    return !this.batting;
  }
  /** Your team bats. */
  get weBat() {
    return this.batting;
  }
  /** Luck that everybody has to see alike: the umpire's eye. */
  chance() {
    return this.ctx.random();
  }
  /** Who may ask for a review now. */
  asker(side: Side, out: boolean): 'you' | 'computer' | 'friend' | 'nobody' {
    void out;
    return side === 'you' ? 'you' : 'computer';
  }
  askerName(out: boolean) {
    void out;
    return 'They ask';
  }
  /** You have asked, or not; and what a friend has said. */
  says(yes: boolean) {
    void yes;
  }
  /** The commentators know everybody by name. */
  get named() {
    return true;
  }
  asked(): boolean | undefined {
    return undefined;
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
  protected press(action: InputAction) {
    const e = this.ctx.input.take(action);
    return e && { t: this.clock - e.ago, yaw: e.yaw };
  }
  skips() {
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
    if (this.editor.open) {
      this.limit.run(dt);
      this.editor.time(this.limit.left);
      if (this.limit.over) this.editor.timeUp();
      const s = this.editor.update(dt, this.ctx.input);
      if (s !== 'open') this.fieldSet(s === 'saved');
      return;
    }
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
    const d =
      this.phase === 'review'
        ? this.asking.slow(dt)
        : this.phase === 'replay'
          ? dt * SLOW
          : this.slowly && (this.phase === 'play' || this.phase === 'result')
            ? this.moments.step(dt, this.play, this.ground.crease)
            : dt;
    this.noise(dt);
    this.talk.update(dt);
    const repeat = this.repeats?.update(dt);
    if (repeat === 'shows') {
      this.phase = 'replay';
      return;
    }
    if (repeat === 'over') {
      this.quick = this.repeats!.skipped;
      this.skips();
      return this.onwards();
    }
    this.steer(dt);
    this.coming =
      this.phase === 'ready' &&
      this.arrival.waits(dt, this.bodies.men, this.ctx.renderer);
    if (!this.coming) this.wait -= dt;
    if (this.counts) this.limit.run(dt);
    switch (this.phase) {
      case 'menu':
        this.lens.flown += dt;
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
        if (this.phase === 'play' && !this.told && this.lost())
          this.told = {
            word: 'RUN OUT!',
            sub: '',
            tone: this.batting ? 'bad' : 'good',
          };
        break;
      case 'appeal':
        this.clock += d;
        this.go(this.clock);
        this.asking.update(dt);
        break;
      case 'review':
        this.clock = this.asking.time;
        this.go(this.clock);
        break;
      case 'result':
        this.clock += d;
        this.go(this.clock);
        // A click goes on to the next ball, without the replay.
        if (this.wait < this.skipAt && this.skips()) {
          this.quick = true;
          this.onwards();
        } else if (this.wait < 0) this.after();
        break;
      case 'replay':
        this.clock += d;
        this.go(this.clock);
        if (this.skips()) this.quick = true;
        if (this.wait < 0 || this.quick) this.onwards();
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
    this.bodies.update(d);
    const { falls } = this;
    if (falls && this.clock >= falls.at) {
      this.falls = undefined;
      this.breakWicket(falls.end, falls.line, false);
    }
    for (const w of this.wickets) w.update(d);
    this.stage.update(d, this.shown.position);
    if (!this.bodies.geared)
      for (const o of this.bodies.gear) o.visible = false;
    this.draw(d);
    this.repeats?.record(d);
    // The review has a camera of its own.
    if (this.phase === 'review') this.asking.film(dt);
    else this.lens.film(dt);
    this.tell(dt);
  }
  /** Only for whoever plays alone, and who does not mind such pictures. */
  private get slowly() {
    return !this.glides && !this.calm;
  }
  private readonly calm =
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ??
    false;
  readonly moments = new Moments();
  /** Where the last catch or run-out was (m along and across the pitch). */
  readonly scene = { x: 0, z: 0 };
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
        // The whole ground holds its breath.
        (this.moments.now ? 0.35 : 1) *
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
  protected takesField(): boolean {
    const skip = this.batting ? this.skips() : this.ctx.input.isHeld('primary');
    if (!skip && this.wait > this.pauseBefore) return true;
    this.taking = false;
    this.told = undefined;
    this.wait = skip ? Math.min(QUICK, this.pauseBefore) : this.pauseBefore;
    this.place(this.glides);
    return false;
  }

  protected ready() {
    const { input } = this.ctx;
    if (this.taking && this.takesField()) return;
    if (this.batting) {
      const striker = this.bodies.pair[0]!;
      if (this.wait < 1.2 && !this.tapped && !this.bodies.far(striker)) {
        this.tapped = true;
        striker.play(TAP);
      }
      if (this.wait < 0 || (this.wait < 1 && this.skips())) {
        this.phase = 'runup';
        this.clock = -RUNUP;
      }
      return;
    }
    const mayMove = !this.limit.over;
    for (let i = 0; i < KINDS.length; i += 1)
      if (input.consume(`choice${(i + 1) as 1}`) && i !== this.kind) {
        this.kind = i;
        this.limit.more('change');
        // The keeper stands up for spin and back for pace: he walks there now.
        this.next = this.myBall();
        this.moveMen();
      }
    if (input.consume('choice9') && mayMove) {
      this.field = nextField(this.field, this.ground);
      this.limit.more('change');
      this.moveMen();
    }
    if (JOINED.field && input.consume('tackle') && mayMove)
      return this.setField();
    if (this.wait >= 0) return;
    const held = input.isHeld('primary');
    const why = this.holdsUp();
    if (why) {
      // Whoever holds the button already runs in as soon as they stand.
      if (input.take('primary', 0.6)) this.keen = true;
      this.keen &&= held;
      this.word = this.held = why;
      return;
    }
    if (this.held && this.word === this.held) this.word = '';
    this.held = '';
    // Held a little too early: he runs in as soon as he may.
    const e = input.take('primary', 0.6);
    const { over } = this.limit;
    if (e && !held && !over) {
      // A click, or a tap on a touchpad: too short to run in. One that came
      // before he was ready was meant for something else.
      if (e.ago <= -this.wait) this.word = KEEP_HOLDING;
      return;
    }
    if (!e && !(this.keen && held) && !over) return;
    this.keen = false;
    this.forced = over;
    this.phase = 'runup';
    this.clock = -RUNUP + (e && held ? Math.min(e.ago, -this.wait) : 0);
    this.word = over ? 'Time is up: he runs in' : '';
    input.released('primary');
  }
  /** What was said about it last. */
  private held = '';
  /** Why the bowler still waits at his mark. */
  protected holdsUp(): string | undefined {
    const { limit, bodies } = this;
    if (bodies.settled) return undefined;
    if (limit.spent - this.changedAt > WALKING) {
      bodies.settle();
      return undefined;
    }
    return 'The field is still moving…';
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
    else if (this.forced && !input.isHeld('primary')) {
      if (this.clock > BY_HIMSELF) slip = BY_HIMSELF;
    } else if (this.clock > LINE + 0.02) slip = LINE + 0.02;
    if (slip === undefined) return;
    if (slip < -0.55) {
      // His time is over: he cannot stop any more.
      if (this.forced) return;
      // Let go on the way: he stops and starts again.
      this.phase = 'ready';
      this.wait = 0.25;
      this.clock = -RUNUP;
      this.place(this.glides);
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
    this.answer();
    this.leaves();
    this.go(this.clock);
  }
  /** The computer's batter makes up his mind about this ball. */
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
    const { aid } = this.play.setup;
    if (shot)
      this.play.swing(shot.at - (aid ? LEAD : 0), shot.aim, shot.how, shot);
    this.lets = !shot;
    this.nerve = nerveOf(who.risk, this.ctx.random);
  }
  /** The ball leaves the hand. */
  protected leaves() {
    this.phase = 'play';
    this.speed = Math.round(this.play.ball.speed * 3.6);
    this.streak.tint(kindOf(this.play.setup.delivery.kind).tint);
    if (this.play.setup.delivery.noball) this.bodies.umpire.play(SIGNAL_NOBALL);
    this.stage.sound('swing', this.bodies.men[this.play.bowler]!.at, {
      strength: 0.3,
    });
    this.thinkIn = 0;
  }

  /** When you last called for a run (s of this ball). */
  private ranAt = -9;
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
      if (e.t < play.moment - TOO_SOON) {
        this.word = 'Wait: click when the needle is in the green';
        return;
      }
      const { input } = this.ctx;
      // W and S are the feet as long as the ball is not hit; then they run.
      const front = input.isHeld('moveForward'),
        back = input.isHeld('moveBack');
      play.swing(e.t, this.aimOf(e.yaw), how, {
        foot: front === back ? undefined : front ? 'front' : 'back',
        special: how !== 'block' && input.isHeld('sprint'),
      });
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
        this.call(e.t, 'run');
      }
    }
    const back = this.press('moveBack');
    if (back) this.call(back.t, 'back');
  }
  /** You call for a run, or back. */
  protected call(t: number, what: 'run' | 'back') {
    this.play.call(t, what);
  }
  /** The computer's batter wants to run. */
  protected wants(play: Play, nerve: number): boolean {
    return wantsRun(play, nerve);
  }

  /** Plays the ball on until `t`. */
  protected go(t: number) {
    const { play } = this;
    const n = Math.floor(t / STEP + 1e-6);
    const chase =
      this.robotBats && this.phase === 'play' ? this.nerve : undefined;
    while (play.steps < n) {
      if (
        chase !== undefined &&
        play.steps % 24 === 0 &&
        this.wants(play, chase)
      )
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
    const where = stage.p(ball.x, ball.z, ball.y, this.bodies.seen);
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
        const who = this.bodies.pair[0]!;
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
          who.aiming = true;
          stage.p(
            Math.min(this.ground.half - 0.08, e.x),
            plan.line,
            plan.height,
            who.aim,
          );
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
              s.shot === 'block'
                ? 0.4
                : s.grade === 'perfect'
                  ? 1
                  : // A thin edge is a whisper, or a crack.
                    s.thin
                    ? 0.3 + 0.6 * (s.loud ?? 0.5)
                    : 0.7,
          },
        );
        // The hand feels it: a clean one hits hard, an edge only stings.
        if (live && s.shot !== 'block') {
          this.lens.jolt(
            s.grade === 'perfect' ? 1 : s.grade === 'good' ? 0.5 : 0.25,
          );
          stage.dust.puff(
            where.x,
            where.y,
            where.z,
            s.grade === 'perfect' ? 0.55 : 0.25,
            CHALK,
          );
        }
        // Up and away: some of them are on their feet already.
        if (live && s.sure === 6 && this.weBat) this.crowd.hopes();
        // A clean one: they know it at once.
        if (live && s.grade === 'perfect' && s.shot !== 'block')
          this.roar('crowd-ooh', 0.5, 0.15);
        this.lens.cutIn =
          Math.abs(s.angle) > 75 * DEG ? play.t + 0.16 : Infinity;
        break;
      }
      case 'pads':
        stage.sound('ball-catch', where, { strength: 0.8 });
        if (live) {
          stage.sound('cricket-appeal', where, { delay: 0.12 });
          this.bodies.appeals();
        }
        break;
      case 'stumps':
        this.scene.x = e.end * this.ground.crease;
        this.scene.z = 0.9;
        if (live && e.end === -1)
          stage.sound('cricket-appeal', where, { delay: 0.1 });
        {
          const hard = play.done === undefined && e.end === 1;
          // With the ball in his hands he still has to get down to the bails.
          const later =
            this.taker && breaksAfter(this.bodies.plays(this.taker));
          if (later)
            this.falls = {
              at: play.t + later,
              end: e.end,
              line: e.line,
            };
          else this.breakWicket(e.end, e.line, hard);
        }
        break;
      case 'run':
      case 'back':
        this.bodies.calls(e.type === 'run');
        break;
      case 'pick':
        if (play.steers(e.man) && this.claims !== this.bodies.men[e.man])
          this.bodies.grabs(this.bodies.men[e.man]!, e.air);
        stage.sound('ball-catch', where, { strength: 0.7 });
        this.scene.x = ball.x;
        this.scene.z = ball.z;
        if (e.dive && !e.air) this.scrapes(where, 0.7, GRASS);
        // A ball out of the air: the whole ground holds its breath.
        if (live && e.air) this.lens.jolt(0.6);
        break;
      case 'take':
        stage.sound('ball-catch', where, { strength: 0.7 });
        this.taker = this.bodies.men[e.man];
        break;
      case 'spill':
        stage.sound('ball-catch', where, { strength: 0.5 });
        this.bodies.drops(e.man);
        if (live) {
          this.word = 'Dropped!';
          this.talk.say('dropped', { now: true });
          this.roar('crowd-ooh', 1);
        }
        break;
      case 'throw':
        if (play.steers(e.man)) this.bodies.hurls(this.bodies.men[e.man]!);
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
  /** A body or a bat slides over the ground. */
  scrapes(at: { x: number; z: number }, strength: number, color = CLAY) {
    const { dust, court } = this.stage;
    dust.puff(at.x, court.y, at.z, strength, CLAY);
    dust.crumbs(at.x, court.y, at.z, strength * 0.8, color);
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
    if (onPitch) this.pitch.mark(ball.x, ball.z, speed);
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
      stage.dust.crumbs(p.x, stage.court.y, p.z, 0.35, GRASS, ctx.random);
  }
  /** Who has taken the last throw. */
  private taker: Athlete | undefined;
  /** A wicket that is about to be broken by hand. */
  private falls: { at: number; end: 1 | -1; line: number } | undefined;
  private breakWicket(end: 1 | -1, line: number, hard: boolean) {
    const { stage, ctx } = this;
    const w = this.wickets[end === 1 ? 1 : 0]!;
    const r = ctx.random;
    stage.p(end * this.ground.half, line, 0.5, p);
    stage.sound('cricket-stumps', p, { strength: hard ? 0.9 : 0.6 });
    // Stump space: x is +u, z is +v.
    if (hard) {
      const k = clamp(Math.round(line / CRICKET.drawn.stumpGap), -1, 1) + 1;
      // The quicker the ball, the further the stump that it hits cartwheels.
      const f = clamp(this.play.ball.speed / 22, 0.55, 1.35);
      w.knock(
        k,
        4.9 * f,
        1.3 + 1.1 * f,
        (r() - 0.5) * 1.2 + (line - (k - 1) * CRICKET.drawn.stumpGap) * -6,
        0,
        (r() - 0.5) * 6,
        -8 - 5 * f - r() * 3,
      );
      if (k !== 1) w.knock(1, 0.7, 0.2, 0, 0, 0, -1.5);
      else w.knock(r() < 0.5 ? 0 : 2, 0.9, 0.3, (r() - 0.5) * 0.6, 0, 0, -1.8);
      this.lens.jolt(0.8);
      this.scrapes(p, 0.6);
    }
    w.knock(3, 2.2 + r(), 2.6 + r(), -0.6 - r(), 14 * r(), 9, 11);
    w.knock(4, 1.2 + r(), 2.2 + r(), 0.5 + r(), 9, 12 * r(), 13);
  }

  /**
   * The throw is in the air, he is past the point of turning round and cannot
   * be in before it: that is known now, not when the stumps fall.
   */
  private lost(): boolean {
    const { play, ground } = this;
    if (!play.flying || !play.running) return false;
    const i = play.runners[0].end === play.flying ? 0 : 1;
    const way = Math.abs(play.flying * ground.crease - play.runners[i].x);
    const most = play.setup.legs[i]!;
    return (
      way < ground.crease * 0.85 &&
      (way - SHORT - 0.1) / most > play.due - play.t + 0.15
    );
  }

  /** The ball is dead: count it, or ask the umpire first. */
  protected over(play: Play) {
    const { appeal, extra, out } = play.done!;
    // So near the bat that they all ask for it.
    if (appeal?.kind === 'behind' && !out) {
      const at = this.bodies.men[play.keeper]!.at;
      this.stage.sound('cricket-appeal', at, { delay: 0.12 });
      this.bodies.appeals();
      this.roar('crowd-ooh', 0.6, 0.1);
    }
    const { freeHit } = now(this.match!);
    if (
      !JOINED.review ||
      !reviewable(appeal, { freeHit, noball: extra === 'noball' })
    )
      return this.settle(play);
    if (out) this.bodies.appeals();
    this.asking.open(play, appeal);
  }
  /** The last word about the ball: count it, once, and say what it was. */
  settle(play: Play, decision?: Decision) {
    const m = this.match!;
    if (decision) play.done = settled(play.done!, decision);
    const d = play.done!;
    const free = now(m).freeHit;
    const were = now(m).batters.filter((b) => !b.out);
    const real = count(m, d);
    noteDaily('cricket', dayCounts(m));
    const gone = were.find((b) => b.out);
    const { weBat: batting, stage } = this;
    this.last = { word: d.word, stroke: d.stroke, by: d.by };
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
    sub = sub.charAt(0).toUpperCase() + sub.slice(1);
    if (d.out && !real.out)
      sub = free ? 'Free hit: not out' : 'No-ball: not out';
    else if (d.extra === 'noball') sub = 'No-ball: one run and a free hit';
    // The card of a wicket begins with him who has to go.
    if (gone)
      sub = `${gone.name}: ${gone.runs} from ${gone.balls}${sub && '. '}${sub}`;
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
    const reviewed = decision?.reviewed ?? false;
    this.announcer.callBall(d, real, b.kind, reviewed);
    this.phase = 'result';
    // After a review everybody knows it already.
    const known = reviewed ? 1.2 : 0;
    this.wait = (real.out ? 3.2 : real.boundary ? 2.8 : 1.5) - known;
    this.skipAt = this.wait - 0.3;
    this.calls = '';
    if (good !== undefined)
      this.crowd.cheers(
        real.out ? 'wicket' : real.boundary === 6 ? 'six' : 'four',
        good ? 0 : 1,
      );
    else if (real.runs) stage.crowd?.react(batting ? 0 : 1);
    const { umpire } = this.bodies;
    this.bodies.sighs = !real.out && d.stroke?.grade === 'miss';
    if (d.extra === 'wide') umpire.play(SIGNAL_WIDE);
    if (real.out) {
      // After an appeal he has lifted his finger already.
      if (!decision) umpire.play(SIGNAL_OUT);
      const holder = this.bodies.men[play.holder];
      this.bodies.hero =
        d.out === 'caught' && holder ? holder : this.bodies.men[play.bowler];
      this.bodies.joy = 0;
      for (const f of this.bodies.men)
        if (f !== holder && !f.busy)
          f.play(
            f === this.bodies.hero ? APPEAL : CHEER,
            this.ctx.random() * 0.2,
          );
      this.bodies.pair[real.partner ? 1 : 0]!.play(DISMAY, 0, 0.9);
      if (d.out === 'caught')
        stage.sound(
          'cricket-appeal',
          (holder ?? this.bodies.men[play.bowler]!).at,
        );
      this.roar('crowd-roar', batting ? 0.75 : 1, 0.1);
    } else if (real.boundary) {
      umpire.play(real.boundary === 6 ? SIGNAL_SIX : SIGNAL_FOUR);
      for (const who of this.bodies.pair) {
        who.stand(RUN_WITH_BAT);
        who.play(RAISE_BAT);
      }
      this.bodies.men[play.bowler]!.play(DISMAY, 0, 0.9);
    }
    this.replayed = reviewed || !(real.out || real.boundary === 6);
  }

  private after() {
    if (!this.replayed && this.repeats?.begin()) return;
    if (this.replayed || this.repeats) this.onwards();
    else this.replay();
  }

  /** The same ball once more: same clicks, slowly and from another side. */
  private replay() {
    this.replayed = true;
    const old = this.play;
    // A run out is worth seeing at its end, everything else at the bat.
    const { out, by } = old.done ?? {};
    const far = out === 'caught' && by !== 'keeper';
    this.rewind(
      'replay',
      out === 'runout'
        ? Math.max(0, old.t - 1.1)
        : far
          ? // A catch in the field: him, not the bat.
            Math.max(old.plan.bat - 0.4, old.t - 0.95)
          : old.plan.bat - 0.4,
    );
    this.wait = old.done?.boundary ? 3.4 : 3;
    this.lens.view(at, look);
    this.stage.cutTo(at, look);
  }
  /** Sets this ball up again, as it was `from` seconds after the hand let go. */
  rewind(phase: 'replay' | 'review', from: number) {
    const old = this.play;
    this.place();
    this.phase = phase;
    const play = (this.play = new Play(old.setup));
    play.on = (e) => this.hear(e, play);
    for (const i of old.inputs) play.feed(i);
    this.clock = from;
    this.go(from);
    this.carried = false;
    this.bodies.settlePeople();
  }
  /** After the review: everybody is where the ball had left them. */
  back(old: Play) {
    this.play = old;
    this.clock = old.t;
    this.place();
    this.bodies.settlePeople();
  }
  /** What flies about, for pictures without it. */
  get loose(): Object3D[] {
    return [this.shown];
  }
  protected onwards() {
    const m = this.match!;
    this.word = '';
    if (matchOver(m)) {
      const won = ending(m)?.winner;
      this.told = {
        word: verdict(m, this.teams),
        sub: this.card(),
        tone: won === 'you' ? 'good' : won ? 'bad' : 'plain',
      };
      this.phase = 'end';
      this.crowd.empties(0.5);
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
      // Some have only come for the first half.
      this.crowd.empties(0.18);
      const { teams } = this;
      const other = i.side === 'you' ? 'them' : 'you';
      const next = i.side === 'you' ? 'Now you bowl.' : 'Now you bat.';
      this.told = {
        word: `${teams?.[i.side] ?? (i.side === 'you' ? 'You' : 'They')} made ${scoreOf(i)}`,
        sub: `${teams?.[other] ?? (i.side === 'you' ? 'They' : 'You')} need ${i.runs + 1} to win.${this.looksOn ? '' : ` ${next}`}`,
        tone: 'plain',
      };
      this.phase = 'break';
      this.announcer.hitBefore = undefined;
      this.talk.say('break', { now: true });
      this.wait = 5;
      this.skipAt = this.wait - 0.8;
    } else this.nextBall();
  }
  private card(): string {
    return this.match!.innings.map(
      (i) =>
        `${this.teams?.[i.side] ?? (i.side === 'you' ? 'You' : 'They')} ${scoreOf(i)} (${overs(i.balls)})`,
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
    const { teams } = this;
    if (me)
      details.push(
        `${teams ? `Best of ${teams.you}` : 'Your best'}: ${me.name}, ${me.runs} (${me.balls})`,
      );
    if (he)
      details.push(
        `${teams ? `Best of ${teams.them}` : 'Their best'}: ${he.name}, ${he.runs} (${he.balls})`,
      );
    this.done = {
      summary: `${verdict(m, teams)}. ${this.card()}`,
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
      ? this.bodies.men[play.bowler]
      : play.holder >= 0
        ? this.bodies.men[play.holder]
        : this.claims;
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
    // The review draws the way of the ball itself.
    if (hand || this.phase === 'review') this.streak.clear();
    else this.streak.update(dt, x, y, z, ball.speed, this.ctx.camera);
    const floor = stage.court.y;
    stage.spots.put(0, x, floor, z, 0.06, y - floor, 0.55);
    let n = 1;
    for (const m of stage.athletes)
      if (m.root.visible && n < 14)
        stage.spots.put(n++, m.at.x, floor, m.at.z, 0.34, 0, 0.32);
    for (; n < 14; n += 1) stage.spots.hide(n);

    // ---- marks on the ground
    const { arrow, ring, spot, ground } = this;
    const flies = this.phase === 'play' && play.phase === 'flight';
    const aims = this.yours && (waits || flies) && !intro;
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
    this.timing();
  }
  /** The right moment, shown where the ball is and not at the edge. */
  private timing() {
    const { play, stage, closing, goal } = this;
    const { stroke, moment } = play;
    const left = moment - this.clock;
    const waits =
      this.yours &&
      this.helped &&
      this.phase === 'play' &&
      play.phase === 'flight' &&
      !stroke &&
      left > -0.1;
    // Afterwards it says for a moment how good it was, on every level.
    const told =
      this.yours &&
      this.phase === 'play' &&
      stroke !== undefined &&
      this.barAt !== undefined &&
      this.clock - moment - this.barAt < SHOWN;
    const age = told ? this.clock - moment - this.barAt! : 0;
    // Met: a wave runs out from the bat, the wider the better it was.
    const wave = told && stroke.grade !== 'miss' && age < WAVE;
    closing.visible = (waits && left > 0) || wave;
    goal.visible = waits || told;
    if (!goal.visible) return;
    const { line, height } = play.plan;
    stage.p(batPlane(this.ground), line, height, goal.position);
    goal.quaternion.copy(this.ctx.camera.quaternion);
    goal.scale.setScalar(told ? 0.26 : 0.17);
    const now = waits && Math.abs(left) < windows(play.setup.aid!).perfect;
    goal.material.color.setHex(
      stroke ? GRADE[stroke.grade] : now ? GRADE.perfect : 0xffffff,
    );
    if (!closing.visible) return;
    closing.position.copy(goal.position);
    closing.quaternion.copy(goal.quaternion);
    const far = stroke?.grade === 'perfect' ? 1.5 : 0.75;
    closing.scale.setScalar(
      wave ? 0.26 + far * (age / WAVE) ** 0.6 : 0.17 + left * 1.5,
    );
    closing.material.opacity = 0.9 * (wave ? 1 - age / WAVE : 1);
    closing.material.color.copy(goal.material.color);
  }
  /** What to bowl at the man who faces now. */
  protected get tip() {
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
  get intro() {
    return (
      this.phase === 'menu' || this.phase === 'walk' || this.phase === 'toss'
    );
  }
  /** A ring closes round the right moment, too. */
  private get helped() {
    return this.level !== 'hard';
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
    screen.board({
      team: this.teams
        ? `${this.teams[i.side]} bat`
        : i.side === 'you'
          ? 'You bat'
          : 'They bat',
      target: goal,
      runs: i.runs,
      wickets: i.wickets,
      over: `${overs(i.balls)} of ${m.rules.overs}`,
      need: toGo(m),
      marks: thisOver(i),
      pair: [i.striker, i.other].map((n) => {
        const { name, runs, balls } = i.batters[n]!;
        return [name, String(runs), String(balls)] as const;
      }),
      theirs: i.side === 'them',
      bowler: this.batting ? this.bowlerNow.name : 'You',
      given: runsOf(thisOver(i)),
    });
    screen.clock(this.clockFor);
    const { stroke } = play;
    screen.shot(
      stroke && this.yours && this.phase === 'play' && stroke.shot !== 'block'
        ? stroke
        : undefined,
    );
    const waits =
      !this.taking && (this.phase === 'ready' || this.phase === 'runup');
    if (this.told) screen.big(this.told.word, this.told.sub, this.told.tone);
    else screen.big('');
    if (this.phase === 'replay') screen.big('Replay', 'Click to skip');
    this.thinkIn -= dt;
    if (this.thinkIn <= 0) {
      this.thinkIn = 0.1;
      this.calls =
        this.callsRuns &&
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
        (this.yours && this.seen && !play.stroke && this.level !== 'hard'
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
    // The bar helps beginners; the others look at the ball.
    screen.bar(this.bar(), this.batting && this.level !== 'easy');
    screen.due(
      this.yours &&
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
      this.yours && (waits || play.phase === 'flight')
        ? this.aimOf(this.ctx.player.yaw())
        : undefined,
      `#${this.arrow.material.color.getHexString()}`,
    );
  }
  /** What works now, for the sign at the edge. */
  protected keys(): Keys {
    const { play, phase } = this;
    if (phase === 'appeal' && this.asking.step === 'ask') return REVIEW;
    if (this.taking || ['replay', 'review', 'appeal'].includes(phase))
      return SKIP;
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
      phase === 'appeal' ||
      phase === 'review' ||
      phase === 'break' ||
      phase === 'end' ||
      this.taking ||
      (this.batting && !this.yours) ||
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
        // Behind the stumps nothing can be hit any more, however wide the bar.
        over: w(Math.min(edge, play.plan.stumps - play.moment)),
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
    // The mouse has turned the hidden view up and down all the time. Level
    // again, or the camera behind the player ends up under his feet.
    this.ctx.player.setYaw(this.ctx.player.yaw());
    this.lampsOff?.();
    this.asking.close();
    this.repeats?.dispose();
    this.editor.dispose();
    this.sharpAgain();
    this.talk.silence();
    this.voice.leave();
    this.entrance.dispose();
    this.screen.dispose();
    for (const m of this.marks) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.pitch.dispose();
    this.grass.dispose();
    this.crowd.dispose();
    this.stage.dispose();
  }
}

/** The unseen player stands at the crease: ears and view belong to him. */
function stagePlayer(game: Cricket) {
  const { stage, ground, batting, ctx } = game;
  // Somebody who only looks on stays beside the ground.
  if (game.looksOn) return;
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
