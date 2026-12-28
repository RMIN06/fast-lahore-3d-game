import './basketball.css';
import { bodyOf } from './body';
import { Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import { z } from 'zod';
import { aimWithMouse, freeMouse } from '../../state/mouse-lock';
import { playSound } from '../../systems/audio-events';
import { readKept, writeKept } from '../../systems/keep';
import { Charger, yawTo } from '../kit';
import type { Shot } from '../kit';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  SetupHud,
  Vec3,
} from '../types';
import type { Athlete } from '../sports/athlete';
import { Arrival } from '../sports/athlete';
import { basketballCourt, hoopSpots } from '../sports/courts';
import { BALLS, Flight, STEP, solveLaunch } from '../sports/flight';
import { Path, carry } from '../sports/keeping';
import { CATCH, CHEST_PASS, EASY, PICK_UP, SHOT_READY } from '../sports/motion';
import {
  CATCH_BALL,
  CLAPS,
  COURT_EASY,
  JUMPER,
  SET_SHOT,
  TAKE,
} from '../sports/motion-basketball';
import { Pause } from '../sports/pause';
import { Stage, clamp } from '../sports/stage';
import type { Duel } from '../sports/duel';
import type { Score } from '../sports/equipment';
import type { Tone } from '../sports/tv';
import { Hoop, inside } from './hoop';
import { AIM, NONE, POWER } from './keys';
import { Man } from './man';
import type { Moment } from './moments';
import { Racks } from './racks';
import {
  FREE_THROW_DISTANCE,
  RACK,
  RIM_RADIUS,
  SHOOTOUT_SPOTS,
  launchVelocity,
  newShooting,
  recordShot,
  tickShooting,
} from './rules';
import type { ShootingState } from './rules';
import { HoopScreen } from './screen';
import { AIM_FIRST } from './timing';

// Shooting alone: free throws, or 60 seconds round five racks on the arc. Aim
// with the mouse, hold the left mouse for power, let go to shoot. At the
// free-throw line a friend under the ring passes the balls back.

/** A shot that is still in the air after this long counts as missed. */
const FLIGHT_SECONDS = 2.6;

/** Where a ball is: in somebody's hands, on its way, or loose. */
type Place = 'you' | 'friend' | 'shot' | 'pass' | 'loose';

interface Ball {
  f: Flight;
  shown: Object3D;
  place: Place;
  /** It went over the fence: seconds until somebody throws it back. */
  away: number;
}

/** Where the ball leaves a hand of a person of plain size, and the jump then. */
const HAND = { ahead: 0.415, right: 0.156, up: 2.04 },
  HOP = 0.165;
/** From letting go of the button to the ball leaving the fingers (s). */
const LEAVE = 0.24;
/** A shot let go this long before the ball is in your hands still counts (s). */
const KEEP = 0.35;
/** So much longer in the air, until it clears the ring. */
const HIGHER = [1.03, 1.07, 1.12, 1.18, 1.26];
/** Height of your eyes (m). */
const EYES = 1.62;
/** Seconds from an empty to a full bar. */
const FULL = 1.1;
/** Balls that fly and lie about at the same time. */
const BALLS_OUT = { freethrows: 2, shootout: 6 };

const LEVELS = [
  // How much a nearly good shot is made better, and from how far off (m).
  { name: 'Easy', help: 0.84, reach: 0.75 },
  { name: 'Normal', help: 0.68, reach: 0.55 },
  { name: 'Hard', help: 0.4, reach: 0.4 },
] as const;
const SHOTS = [5, 10, 20] as const;
const KEY = 'basketball-shots';
const schema = z.object({
  level: z.number().int().min(0).max(2),
  shots: z.number().int().min(0).max(2),
});

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0];
const plan = new Flight(BALLS.basketball);
const COLORS = ['#1f56b3', '#b23a26'] as const;
const PANTS = { color: '#1b2230', stripe: '#e8eef6' };

export class Shooting implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly balls: Ball[] = [];
  /** Everything worth a word goes through here (commentary later). */
  onMoment?: (m: Moment) => void;
  phase: 'menu' | 'play' = 'menu';
  protected readonly hoop: Hoop;
  /** Who shoots. */
  protected man: Man;
  private readonly friend: Athlete;
  private readonly path: Path;
  protected readonly racks: Racks | undefined;
  protected readonly screen = new HoopScreen('basketball');
  private readonly pause: Pause;
  private readonly arrival = new Arrival();
  private readonly mark: Mesh;
  protected state: ShootingState;
  protected chosen = readKept(KEY, schema, { level: 1, shots: 1 });
  protected readonly charger = new Charger(FULL);
  /** The shot being made: power and view of the moment you let go. */
  protected fired: Shot | undefined;
  /** It was let go in the green. */
  private green = false;
  /** Seconds until it leaves the hands. */
  private leave = 0;
  /** Seconds at this place, for the camera. */
  private here = 0;
  private flight = 0;
  private made = false;
  private touched = false;
  protected decided = false;
  private settle = 0;
  private miss = '';
  protected spot = 0;
  private row = 0;
  private distance = FREE_THROW_DISTANCE;
  private message = '';
  protected done: MiniGameResult | undefined;
  /** Where you shoot from. */
  protected readonly goal = new Vector3();
  private wait = 0;
  /** The friend keeps to the side you do not shoot from. */
  private side = 1;
  protected lift = 0;
  private marks: ('us' | 'miss')[] = [];
  private told: { word: string; sub: string; tone: Tone; sort: string } = {
    word: '',
    sub: '',
    tone: 'plain',
    sort: '',
  };
  private toldFor = 0;
  /** From the shown hand to where the flight began; gone after a moment. */
  private readonly off = new Vector3();
  /** The good part of the bar for where you look now. */
  protected zone = {
    green: [0.6, 0.7] as [number, number],
    fair: [0.55, 0.75] as [number, number],
  };
  private zoneFor = NaN;

  constructor(
    protected readonly ctx: MiniGameContext,
    protected readonly mode: ShootingState['mode'],
  ) {
    const court = basketballCourt(ctx.venue);
    const stage = (this.stage = new Stage(ctx, court, 8, true));
    stage.feel = 'plain';
    const { shop } = stage;
    this.state = newShooting(mode);
    stage.watch('basketball');
    stage.equip('basketball', () => this.sign());
    stage.hidePlayer();
    this.hoop = new Hoop(stage);
    const you = stage.athlete(
      'basketball-you',
      COLORS[0],
      COURT_EASY,
      'you',
      { color: COLORS[0], number: 10 },
      PANTS,
    );
    this.man = this.manOf(you);
    this.friend = bodyOf(
      stage,
      'basketball-friend',
      'student_m2',
      '#c9a227',
      EASY,
      { color: '#c9a227', number: 4 },
      PANTS,
    );
    for (let i = 0; i < BALLS_OUT[mode]; i += 1) {
      const f = new Flight(BALLS.basketball);
      f.floor = court.y;
      const shown = shop.ball('basketball');
      stage.root.add(shown);
      const place: Place =
        mode === 'shootout' ? 'loose' : i === 0 ? 'you' : 'friend';
      const ball: Ball = { f, shown, place, away: 0 };
      f.onGround = (speed) => {
        this.hoop.ground(f, speed);
        if (ball.place === 'shot') this.decide(0.15);
      };
      this.balls.push(ball);
    }
    if (mode === 'shootout') this.racks = new Racks(stage, this.hoop.a);
    // A thin ring in the air shows where you aim.
    this.mark = new Mesh(
      new RingGeometry(0.085, 0.108, 32),
      new MeshBasicMaterial({
        color: 0xffc928,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        fog: false,
      }),
    );
    this.mark.renderOrder = 20;
    stage.root.add(this.mark);
    this.path = new Path(this.balls[0]!.f);
    this.pause = new Pause(
      ctx,
      () => [
        ['Play again', () => this.begin()],
        ['Settings', () => this.menu()],
      ],
      () => this.phase !== 'menu',
    );
    this.menu();
  }

  protected manOf(who: Athlete) {
    const man = new Man('you', who, this.ctx.random);
    man.h.onBounce = () =>
      this.stage.sound('ball-bounce', who.at, {
        ball: 'basketball',
        surface: 'concrete',
        strength: 0.3,
      });
    return man;
  }
  /** On the board beside the court. */
  protected sign(): Score {
    const s = this.state;
    return s.mode === 'freethrows'
      ? { left: `${s.made} / ${s.attempts}`, line: 'Free throws' }
      : { left: String(s.points), line: `Time ${Math.ceil(s.clock)}` };
  }
  protected get you() {
    return this.man.who;
  }
  /** How full the bar of whoever shoots is. */
  protected get power() {
    return this.charger.value;
  }
  /** The one at this keyboard shoots now. */
  protected get mine() {
    return true;
  }

  // ------------------------------------------------------------------- menu

  protected menu() {
    this.pause.close();
    this.fresh();
    this.phase = 'menu';
    freeMouse();
  }
  private settings(): SetupHud {
    const free = this.mode === 'freethrows';
    return {
      title: free ? 'Free throws' : 'Shootout',
      lead: free
        ? 'Look at the ring, hold the left mouse and let go in the green.'
        : '60 seconds, five racks round the arc, four balls on each. Every basket is three points.',
      rows: [
        {
          id: 'level',
          label: 'Level',
          options: LEVELS.map((l) => l.name),
          at: this.chosen.level,
        },
        ...(free
          ? [
              {
                id: 'shots',
                label: 'Balls',
                options: SHOTS.map(String),
                at: this.chosen.shots,
              },
            ]
          : []),
      ],
      go: free ? 'To the line' : 'To the first rack',
      foes: {
        title: 'Good to know',
        names: [
          ['Yellow circle', 'that is where you aim'],
          ['Power', free ? 'a bit more than half' : 'more than from the line'],
        ],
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
    if (row !== 'level' && row !== 'shots') return;
    this.chosen = { ...this.chosen, [row]: Number(to) };
    writeKept(KEY, this.chosen);
  }
  private begin() {
    this.pause.close();
    this.fresh();
    this.phase = 'play';
    this.charger.reset(this.ctx.input);
    aimWithMouse(this.ctx);
  }
  /** Everything as before the first shot. */
  protected fresh() {
    const { mode, stage, friend, balls } = this;
    this.state = newShooting(mode, SHOTS[this.chosen.shots]);
    this.done = this.fired = undefined;
    this.made = this.touched = this.decided = false;
    this.flight = this.spot = this.row = this.toldFor = 0;
    this.message = this.miss = '';
    this.marks = [];
    this.man.reset();
    stage.p(this.hoop.a - 1.5, 1.9, 0, p);
    friend.place(p.x, stage.court.y, p.z, stage.yaw + Math.PI);
    balls.forEach((b, i) => {
      b.away = 0;
      b.place = mode === 'shootout' ? 'loose' : i === 0 ? 'you' : 'friend';
      if (mode !== 'shootout') return;
      // They wait at the fence behind the ring until they are needed.
      stage.p(this.hoop.a + 1.1, -2.5 + i, 0.12, p);
      b.f.place(p.x, p.y, p.z);
      b.f.launch(0, 0, 0);
    });
    this.racks?.fill();
    this.toSpot(true);
    this.routine();
  }

  protected ball(place: Place) {
    return this.balls.find((b) => b.place === place);
  }

  /** `turn`: look at the ring anew. */
  protected toSpot(first = false, turn = first) {
    const { stage, ctx, mode } = this;
    const rack = Math.floor(this.spot / RACK) % SHOOTOUT_SPOTS.length;
    const moves = turn || (mode === 'shootout' && this.spot % RACK === 0);
    let d = FREE_THROW_DISTANCE,
      angle = 0;
    if (mode === 'shootout') [d, angle] = SHOOTOUT_SPOTS[rack]!;
    this.distance = d;
    let from = this.hoop.a - Math.cos(angle) * d;
    // Free throws: behind the line that is painted on the court.
    if (mode === 'freethrows') from = hoopSpots(stage.court).freeThrow - 0.24;
    this.side = angle > 0.2 ? -1 : 1;
    stage.p(from, Math.sin(angle) * d, 0, this.goal);
    if (!moves) return;
    const { rim } = this.hoop;
    const yaw = yawTo(this.goal.toArray(), rim);
    if (first) this.you.place(this.goal.x, stage.court.y, this.goal.z, yaw);
    ctx.player.teleport([this.goal.x, stage.court.y, this.goal.z]);
    ctx.player.setYaw(yaw);
    // The view has turned: what was held for the old place is over.
    this.charger.reset(ctx.input);
    this.here = 0;
    // You start out looking at the ring; the mouse moves on from there.
    const far = Math.hypot(rim[0] - this.goal.x, rim[2] - this.goal.z);
    this.lift =
      Math.atan2(rim[1] - stage.court.y - EYES, far) - ctx.player.pitch();
    if (mode === 'shootout') {
      this.racks?.open(rack);
      this.moment({ what: 'rack', number: rack + 1 });
    }
  }
  /** Before a free throw the ball is bounced twice, then a breath. */
  private routine() {
    if (this.mode === 'freethrows' && this.ball('you')) this.man.h.put(1);
    this.bounced = 0;
  }
  private bounced = 0;

  /** How far up you look, or looked when you let go. */
  protected up(pitch = this.ctx.player.pitch()) {
    return clamp(pitch + this.lift, -1, 1.1);
  }

  // ------------------------------------------------------------------ words

  /** The one way of everything that happens. */
  protected moment(m: Moment) {
    this.onMoment?.(m);
    const { crowd } = this.stage;
    switch (m.what) {
      case 'throw': {
        if (!m.made) {
          this.tell('Missed', this.miss || 'Off the ring', 'bad', '');
          if (this.touched) crowd?.gasp();
          break;
        }
        const row = m.row >= 3 ? `${m.row} in a row` : '';
        this.tell(
          m.clean ? 'Swish!' : 'Good shot!',
          row || (m.points > 1 ? `+${m.points}` : ''),
          'good',
          m.clean ? 'is-us' : '',
        );
        crowd?.react(0, m.clean);
        if (m.row >= 3) playSound('applause', { strength: 0.35 });
        break;
      }
      case 'rack':
        if (m.number > 1 || this.spot > 0)
          this.tell(`Rack ${m.number}`, 'Run!', 'plain', '');
        break;
      case 'time':
        this.tell('Time!', `${m.points} points`, 'plain', '');
        break;
      default:
    }
  }
  private tell(word: string, sub: string, tone: Tone, sort: string) {
    this.told = { word, sub, tone, sort };
    this.toldFor = 1.5;
  }

  // ------------------------------------------------------------------- shot

  /** The point you look at, over the place where the ring hangs. */
  private aimPoint(out: Vector3, yaw = this.ctx.player.yaw(), up = this.up()) {
    const { goal, stage } = this;
    const { rim } = this.hoop;
    const d = Math.hypot(rim[0] - goal.x, rim[2] - goal.z);
    return out.set(
      goal.x - Math.sin(yaw) * d,
      stage.court.y + EYES + d * Math.tan(up),
      goal.z - Math.cos(yaw) * d,
    );
  }

  /** The ball of this shot as it leaves: the same at every frame rate. */
  private leaves(f: Flight, { power, yaw: turned, pitch }: Omit<Shot, 'ago'>) {
    const { goal, stage } = this;
    const up = this.up(pitch);
    // From the fingers of the stretched arm.
    const k = this.you.solver.scale,
      s = Math.sin(turned),
      c = Math.cos(turned);
    f.place(
      goal.x - s * HAND.ahead * k + c * HAND.right * k,
      stage.court.y + HAND.up * k + HOP,
      goal.z - c * HAND.ahead * k - s * HAND.right * k,
    );
    this.aimPoint(p, turned, up);
    const yaw = Math.atan2(-(p.x - f.x), -(p.z - f.z));
    const [x, y, w] = launchVelocity(power, yaw, up);
    // Fingers leave the ball last: backspin, two turns a second.
    f.launch(x, y, w, Math.cos(yaw) * 13, 0, -Math.sin(yaw) * 13);
  }

  /** `late`: how long ago the ball left, within this frame. */
  private release(b: Ball, late: number) {
    const { stage } = this;
    this.off.set(b.f.x, b.f.y, b.f.z);
    this.leaves(b.f, this.fired!);
    this.off.sub(q.set(b.f.x, b.f.y, b.f.z));
    this.steady(b.f);
    if (this.green) this.sure(b.f);
    this.launched.set(b.f.vx, b.f.vy, b.f.vz);
    b.place = 'shot';
    this.fired = undefined;
    this.flight = late;
    this.made = this.touched = this.decided = false;
    this.miss = '';
    stage.sound('swing', b.f, { strength: 0.25 });
    for (let t = late; t >= STEP; t -= STEP) this.step(b);
  }

  /** Where the planned flight comes down at the height of the ring. */
  private lands(f: Flight, step: number): number {
    const { rim } = this.hoop;
    plan.copy(f);
    let t = 0;
    while (t < 2.5 && !(plan.vy < 0 && plan.y < rim[1])) {
      plan.step(step);
      t += step;
    }
    return t;
  }
  /** A nearly good shot is made a little better: a trained hand corrects. */
  private steady(f: Flight) {
    const { rim } = this.hoop;
    const { help, reach } = LEVELS[this.chosen.level]!;
    const t = this.lands(f, 1 / 120);
    const ex = rim[0] - plan.x,
      ez = rim[2] - plan.z;
    if (Math.hypot(ex, ez) > reach) return;
    const k = help / t;
    f.vx += ex * k;
    f.vz += ez * k;
  }
  /**
   * What was let go in the green goes in. From far away the ball comes down so
   * flat that it hits the front of the ring: then it flies a little higher.
   */
  private sure(f: Flight) {
    if (this.hoop.tries(f) !== 'out') return;
    const { vx, vy, vz } = f;
    const time = this.lands(f, 1 / 120);
    const spin: Vec3 = [f.wx, f.wy, f.wz];
    for (const more of HIGHER) {
      solveLaunch(f, this.hoop.rim, time * more, v, spin);
      f.launch(...v, ...spin);
      if (this.hoop.tries(f) !== 'out') return;
    }
    f.launch(vx, vy, vz, ...spin);
  }
  /** The part of the bar that is good for the way you look now. */
  protected zones(
    yaw = this.ctx.player.yaw(),
    pitch = this.ctx.player.pitch(),
  ) {
    const key = yaw * 131 + pitch * 1777 + this.spot;
    if (Math.abs(key - this.zoneFor) < 0.05) return;
    this.zoneFor = key;
    const { rim } = this.hoop;
    const { help, reach } = LEVELS[this.chosen.level]!;
    const { green, fair } = this.zone;
    green[0] = fair[0] = 1;
    green[1] = fair[1] = 0;
    for (let i = 0; i <= 40; i += 1) {
      const power = 0.15 + (i / 40) * 0.85;
      this.leaves(probe, { power, yaw, pitch });
      this.lands(probe, 1 / 60);
      let off = Math.hypot(rim[0] - plan.x, rim[2] - plan.z);
      if (off <= reach) off *= 1 - help;
      // Through the middle; and somewhere on the ring.
      if (off < RIM_RADIUS * 0.45) {
        green[0] = Math.min(green[0], power);
        green[1] = Math.max(green[1], power);
      }
      if (off < RIM_RADIUS + 0.06) {
        fair[0] = Math.min(fair[0], power);
        fair[1] = Math.max(fair[1], power);
      }
    }
    // One step of the search on both sides.
    green[0] -= 0.008;
    green[1] += 0.008;
    fair[0] -= 0.01;
    fair[1] += 0.01;
  }

  /** The shot is over; the next ball comes after `soon` seconds. */
  private decide(soon: number) {
    if (this.decided) return;
    this.decided = true;
    this.settle = soon;
    const { state } = this;
    const before = state.points;
    recordShot(state, this.made, this.distance);
    this.row = this.made ? this.row + 1 : 0;
    this.message = this.made
      ? this.touched
        ? 'Good shot!'
        : 'Swish!'
      : `Missed${this.miss && ` · ${this.miss}`}`;
    this.marks.push(this.made ? 'us' : 'miss');
    this.spot += 1;
    this.moment({
      what: 'throw',
      made: this.made,
      clean: !this.touched,
      points: state.points - before,
      row: this.row,
    });
    if (this.mode === 'freethrows' && !this.you.busy) {
      if (this.made && this.row % 3 === 0) this.man.joy();
      else if (!this.made && this.touched && this.ctx.random() < 0.5)
        this.man.sad();
    }
    if (this.made && !this.friend.busy && !this.ball('friend'))
      this.friend.play(CLAPS);
  }

  private step(b: Ball) {
    const { f } = b;
    const { hoop } = this;
    const { rim } = hoop;
    const y = f.y;
    const hit = hoop.step(f);
    b.away = hoop.fence(f, b.away, hoop.a - 2.2, this.side * 1.9);
    if (b.place !== 'shot') return;
    if (hit.ring || hit.board) this.touched = true;
    if (!this.made && hit.through) {
      this.made = true;
      hoop.swish(f);
      this.decide(0.5);
    } else if (!this.miss && y >= rim[1] && f.y < rim[1]) {
      // Where it came down, seen from you: help for the next one.
      const dx = rim[0] - this.you.at.x,
        dz = rim[2] - this.you.at.z,
        d = Math.hypot(dx, dz);
      const long = ((f.x - rim[0]) * dx + (f.z - rim[2]) * dz) / d,
        right = ((f.x - rim[0]) * -dz + (f.z - rim[2]) * dx) / d;
      this.miss = this.touched
        ? ''
        : Math.abs(long) > Math.abs(right)
          ? long > 0
            ? 'too long'
            : 'too short'
          : right > 0
            ? 'to the right'
            : 'to the left';
    }
  }

  // ----------------------------------------------------------------- people

  private shoots(dt: number) {
    const { you, man, ctx, goal } = this;
    const { h } = man;
    const mine = this.ball('you');
    const shot = this.mode === 'freethrows' ? SET_SHOT : JUMPER;
    const makes = you.busy && you.motion === shot;
    const left =
      you.busy && !makes ? 0 : makes ? 0 : you.go(dt, goal.x, goal.z, 5.8, 18);
    if (you.busy) you.push(dt, 0, 0);
    if (left > 0.8) you.face(dt, Math.atan2(-you.vx, -you.vz), 10);
    else you.face(dt, ctx.player.yaw(), 14);
    const air = this.ball('shot') ?? this.ball('loose');
    if (mine) this.aimPoint(you.look);
    else if (this.racks && left < 0.4)
      you.look.set(...this.racks.next(this.spot % RACK));
    else if (air) you.look.set(air.f.x, air.f.y, air.f.z);
    if (this.phase === 'menu') return;
    // ---- the way of the body into the shot follows the bar
    // (never still on the run: he would stay down, too far from his place).
    const there = Math.hypot(you.at.x - goal.x, you.at.z - goal.z) < 0.3;
    const down = this.power > 0 && mine && !this.fired && there;
    if (down && !makes && !(you.busy && you.motion === TAKE)) h.act(shot);
    if (you.motion === shot && you.busy && !this.fired && mine) {
      const low = shot.contact * 0.48;
      // Slowly down while the power grows; let go of nothing: back again.
      if (!down) {
        you.rate = 1;
        you.t = Math.max(you.t, shot.seconds - (shot.fade?.[1] ?? 0.25));
      } else you.rate = you.t < low ? 1.15 : 0;
      if (down && you.t > low) you.t = low;
    }
    if (h.pose === 'dribble') {
      this.bounced += dt;
      if (this.bounced > 1.45 || down) h.pose = 'hold';
    } else h.pose = mine || this.pass() ? 'hold' : left > 0.5 ? 'free' : 'wait';
    // ---- the next ball from the rack
    if (!this.racks || mine || this.decided || this.state.over) return;
    if (left < 0.35 && !you.busy && !this.ball('shot')) {
      h.act(TAKE);
      you.aim.set(...this.racks.next(this.spot % RACK));
      you.aiming = true;
    }
    if (you.motion === TAKE && you.untilContact <= 0 && !this.ball('shot')) {
      const ball = this.balls[this.spot % this.balls.length]!;
      const from = this.racks.take(this.spot % RACK);
      ball.f.place(...from);
      this.from.set(...from);
      this.glue = 0.2;
      ball.away = 0;
      ball.place = 'you';
      this.stage.sound('ball-catch', ball.f, { strength: 0.35 });
    }
  }
  private readonly from = new Vector3();
  private glue = 0;

  private friendly(dt: number) {
    const { stage, you, friend, goal } = this;
    const mine = this.ball('you');
    const air = this.ball('shot') ?? this.ball('loose');
    const has = this.ball('friend');
    const passes = this.mode === 'freethrows';
    const loose =
      passes && this.balls.find((b) => b.place === 'loose' && b.away === 0);
    const flying = this.pass();
    friend.look.set(you.at.x, stage.court.y + 1.4, you.at.z);
    if (air && (passes || air.place === 'shot'))
      friend.look.set(air.f.x, air.f.y, air.f.z);
    if (loose && !has) {
      const { f } = loose;
      this.path.plan(f);
      const i = this.path.meet(friend.at.x, friend.at.z, 5.2, 1.35, 0.1);
      const x = this.path.at[i * 3]!,
        w = this.path.at[i * 3 + 2]!;
      const d = Math.hypot(f.x - friend.at.x, f.z - friend.at.z);
      const dx = x - friend.at.x,
        dz = w - friend.at.z,
        far = Math.hypot(dx, dz);
      const stop = Math.max(0, far - 0.42) / (far || 1);
      friend.go(dt, friend.at.x + dx * stop, friend.at.z + dz * stop, 5.4);
      inside(stage.court, friend.at, 0.45);
      friend.face(
        dt,
        Math.atan2(-(f.x - friend.at.x), -(f.z - friend.at.z)),
        12,
      );
      const h = f.y - stage.court.y;
      const free = !friend.busy || friend.motion === CLAPS;
      if (free && d < 1 && h < 1.9) {
        friend.playFor(h < 0.6 ? PICK_UP : CATCH, 0.2);
        friend.aiming = true;
      }
      friend.aim.set(f.x, f.y, f.z);
      if (
        friend.busy &&
        friend.motion !== CHEST_PASS &&
        friend.motion !== CLAPS &&
        friend.untilContact <= 0 &&
        d < 1.3
      ) {
        loose.place = 'friend';
        stage.sound('ball-catch', f, { strength: 0.5 });
      }
    } else {
      // Back towards the ring, on the open side.
      stage.p(this.hoop.a - 1.5, this.side * 1.9, 0, p);
      const near = Math.hypot(you.at.x - goal.x, you.at.z - goal.z) < 1.6;
      const wants = !mine && !flying && has && !this.ball('shot');
      if (wants) friend.push(dt, 0, 0);
      else if (has || !air || !passes) friend.go(dt, p.x, p.z, 3.2);
      else friend.push(dt, 0, 0);
      const to = has ? you.at : friend.look;
      friend.face(
        dt,
        Math.atan2(-(to.x - friend.at.x), -(to.z - friend.at.z)),
        9,
      );
      if (wants && !friend.busy && near) friend.play(CHEST_PASS);
      if (wants && friend.motion === CHEST_PASS && friend.untilContact <= 0)
        this.throwTo(has);
    }
    friend.stand(has ? SHOT_READY : EASY);
  }
  private pass() {
    return this.ball('pass');
  }

  private throwTo(b: Ball) {
    const { stage, you } = this;
    const yaw = this.ctx.player.yaw();
    target[0] = this.goal.x - Math.sin(yaw) * 0.36;
    target[1] = stage.court.y + 1.18;
    target[2] = this.goal.z - Math.cos(yaw) * 0.36;
    const d = Math.hypot(target[0] - b.f.x, target[2] - b.f.z);
    this.wait = clamp(d / 9, 0.3, 0.75);
    solveLaunch(b.f, target, this.wait, v);
    b.f.launch(...v, 4, 0, 4);
    b.place = 'pass';
    if (!you.busy) {
      this.man.h.act(CATCH_BALL);
      you.playFor(CATCH_BALL, this.wait);
    }
    stage.sound('swing', b.f, { strength: 0.2 });
  }

  // ------------------------------------------------------------------ frame

  update(dt: number) {
    if (this.done) return;
    if (this.pause.holds(dt)) {
      if (this.pause.open) this.words();
      return;
    }
    const { ctx, stage, you, friend, state } = this;
    if (
      this.arrival.waits(dt, [you, friend], ctx.renderer) &&
      this.phase !== 'menu'
    )
      return;
    const plays = this.phase === 'play';
    this.here += dt;
    this.toldFor -= dt;
    this.screen.tick(dt);
    if (plays) {
      const running = !state.over;
      tickShooting(state, dt);
      if (running && state.over)
        this.moment({ what: 'time', points: state.points });
      this.button(dt);
    }
    const n = stage.ticker.due(dt);
    for (const b of this.balls)
      if (b.place !== 'you' && b.place !== 'friend')
        for (let i = 0; i < n; i += 1) this.step(b);
    this.rules(dt);
    if (this.done) return;

    this.shoots(dt);
    this.friendly(dt);
    this.man.h.update(dt);
    stage.update(dt, (this.ball('shot') ?? this.balls[0]!).f);
    const flying = this.pass();
    if (flying) {
      this.wait -= dt;
      if (this.wait <= 0) {
        flying.place = 'you';
        this.from.set(flying.f.x, flying.f.y, flying.f.z);
        this.glue = 0.12;
        stage.sound('ball-catch', flying.f, { strength: 0.6 });
        this.routine();
      }
    }
    this.hands(dt);
    this.hoop.update(dt);
    this.draw(dt);
    this.film(dt);
    this.words();
  }

  /** The shot, once the button is let go. */
  protected aimed(can: boolean): Shot | undefined {
    return this.charger.fire(this.ctx.input, can, KEEP);
  }
  private button(dt: number) {
    const { you, goal, mode } = this;
    const mine = this.ball('you');
    if (this.fired) {
      this.leave -= dt;
      return;
    }
    if (this.state.over) return;
    // You may hold the button while the ball is still coming. As far as the
    // knees bend (shoots) the ball must leave too, or nobody ever gets up again.
    const near = Math.hypot(you.at.x - goal.x, you.at.z - goal.z) < 0.32;
    const shot = this.aimed(Boolean(mine) && near);
    if (!shot) return;
    this.fired = shot;
    this.zones(shot.yaw, shot.pitch);
    const [from, to] = this.zone.green;
    this.green = shot.power >= from && shot.power <= to;
    if (this.mine) this.screen.letGo(shot.power, this.zone);
    // An early one starts when the ball is there.
    this.leave = LEAVE - Math.min(shot.ago, dt);
    const m = mode === 'freethrows' ? SET_SHOT : JUMPER;
    if (you.motion !== m || !you.busy) this.man.h.act(m);
    // From wherever the knees are, the hand opens at the right moment.
    you.rate = (m.contact - you.t) / Math.max(0.05, this.leave + dt);
  }

  private rules(dt: number) {
    const { state } = this;
    if (this.phase !== 'play') return;
    const shot = this.ball('shot');
    if (shot) {
      this.flight += dt;
      if (this.flight > FLIGHT_SECONDS) this.decide(0);
    }
    if (this.decided) {
      this.settle -= dt;
      if (this.settle <= 0) {
        this.decided = false;
        if (shot) shot.place = 'loose';
        if (state.over) this.finish();
        else this.toSpot();
      }
    } else if (state.over && !shot && this.fired === undefined) this.finish();
  }

  /** Balls that are held follow the palms. */
  private hands(dt: number) {
    const { you, friend, man } = this;
    const has = this.ball('friend');
    if (has) carry(friend, true, has.f, p);
    const mine = this.ball('you');
    if (!mine) return;
    const m = you.motion;
    const shooting = you.busy && (m === JUMPER || m === SET_SHOT);
    const one = shooting ? clamp((you.t - m.contact + 0.3) / 0.16, 0, 1) : 0;
    man.h.ball(dt, p, one);
    if (this.glue > 0) {
      this.glue = Math.max(0, this.glue - dt);
      p.lerpVectors(this.from, p, Math.min(1, dt / (this.glue + dt)));
      this.from.copy(p);
    }
    mine.f.place(p.x, p.y, p.z);
    if (this.fired && this.leave <= 0) {
      you.rate = 1;
      this.release(mine, -this.leave);
    }
  }

  private draw(dt: number) {
    const { stage, off, mark } = this;
    const { y } = stage.court;
    off.multiplyScalar(Math.exp(-14 * dt));
    this.balls.forEach((b, i) => {
      const { f, shown } = b;
      stage.show(shown, f);
      if (b.place === 'shot') shown.position.add(off);
      stage.spots.put(i, f.x, y, f.z, 0.13, f.y - y, 0.5);
    });
    [this.you, this.friend].forEach((m, i) =>
      stage.spots.put(
        this.balls.length + i,
        m.at.x,
        y,
        m.at.z,
        0.34,
        m.hop,
        0.32,
      ),
    );
    this.aimPoint(mark.position);
    mark.visible =
      this.mine && this.phase === 'play' && Boolean(this.ball('you'));
    mark.quaternion.copy(this.ctx.camera.quaternion);
  }

  /** For somebody who only looks on: a place of its own, and how wide it sees. */
  protected aside?(at: Vector3, look: Vector3): number | undefined;
  private looksOn = false;
  /** Behind you and a little to the side: the whole body and the ring. */
  private film(dt: number) {
    const { you, ctx, stage } = this;
    const wide = this.aside?.(at, look);
    const cut = this.looksOn !== Boolean(wide);
    this.looksOn = Boolean(wide);
    if (wide) {
      inside(stage.court, at, 0.35);
      if (cut) stage.cutTo(at, look);
      stage.film(dt, at, look, wide, 2.5);
      return;
    }
    if (this.phase === 'menu') {
      const { yaw } = you;
      const s = Math.sin(yaw),
        c = Math.cos(yaw);
      at.set(
        you.at.x - s * 3.1 - c * 1.5,
        stage.court.y + 1.4,
        you.at.z - c * 3.1 + s * 1.5,
      );
      look.set(you.at.x + c * 0.85, stage.court.y + 0.95, you.at.z - s * 0.85);
      if (this.here < 0.05) stage.cutTo(at, look);
      stage.film(dt, at, look, 46);
      return;
    }
    const yaw = ctx.player.yaw(),
      s = Math.sin(yaw),
      c = Math.cos(yaw);
    const back = 3.9,
      beside = 0.95;
    at.set(
      you.at.x + s * back + c * beside,
      stage.court.y + 2.2,
      you.at.z + c * back - s * beside,
    );
    this.aimPoint(look);
    inside(stage.court, at, 0.3);
    // Lower than the aim: the feet stand above the strip, the ring is high up.
    const d = Math.hypot(look.x - at.x, look.z - at.z);
    look.y = at.y + (look.y - at.y) * 0.75 - d * 0.265;
    if (cut || (this.here < 0.05 && this.spot === 0)) stage.cutTo(at, look);
    // The picture follows the hand at once, except on the way to a new place.
    stage.film(dt, at, look, 52, 7, 16 + 60 * clamp(this.here - 0.5, 0, 1));
  }

  protected finish() {
    const s = this.state;
    if (s.made >= s.attempts / 2)
      this.stage.sound('applause', this.friend.at, { strength: 0.5 });
    this.done = {
      summary:
        s.mode === 'freethrows'
          ? `${s.made} of ${s.attempts} free throws`
          : `${s.points} points (${s.made} of ${s.attempts}) in 60 seconds`,
      score: { made: s.made, attempts: s.attempts, points: s.points },
    };
  }

  // ----------------------------------------------------------------- screen

  /** The strip under the picture. */
  protected board(): Duel {
    const s = this.state;
    const free = s.mode === 'freethrows';
    const rack = Math.floor(this.spot / RACK) % SHOOTOUT_SPOTS.length;
    return {
      us: {
        name: free ? 'In' : 'Points',
        score: free ? s.made : s.points,
        on: true,
        note:
          this.row > 1
            ? `${this.row} in a row`
            : free
              ? 'baskets'
              : `${s.made} in`,
      },
      them: {
        name: free ? 'Missed' : 'Balls left',
        score: free ? s.attempts - s.made : RACK - (this.spot % RACK),
        on: false,
        note: free
          ? this.miss || 'so far'
          : `rack ${rack + 1} of ${SHOOTOUT_SPOTS.length}`,
      },
      middle: free
        ? [`${Math.min(s.attempts + 1, s.shots)}/${s.shots}`, 'ball']
        : [String(Math.ceil(s.clock)), 'seconds'],
      marks: this.marks.slice(-9),
      colors: COLORS,
    };
  }
  protected words() {
    const { screen, state: s, told } = this;
    if (this.phase === 'menu') {
      screen.duel(undefined);
      screen.keys(NONE);
      screen.big('');
      screen.forget();
      screen.shot(undefined, 0);
      return;
    }
    screen.duel(this.board());
    if (this.toldFor > 0)
      screen.big(
        told.word,
        told.sub,
        told.tone,
        `${told.sort} is-court`.trim(),
      );
    else screen.big('');
    const shows = this.mine && this.ball('you') && !s.over && !this.fired;
    if (shows) this.zones();
    const { green } = this.zone;
    screen.shot(
      shows ? this.zone : undefined,
      this.charger.value,
      shows && green[1] <= green[0] ? AIM_FIRST : '',
    );
  }

  escape() {
    // At the setup screen there is nothing to lose: out at once.
    if (this.done || (this.phase === 'menu' && !this.pause.open)) return false;
    return this.pause.toggle();
  }
  get quit() {
    return this.pause.left;
  }

  hud(): MiniGameHud {
    const s = this.state;
    const free = s.mode === 'freethrows';
    const score = free ? `${s.made} / ${s.attempts}` : `${s.points} pts`;
    const menu = this.pause.hud(free ? 'Free throws' : 'Shootout', score);
    if (menu) return menu;
    if (this.phase === 'menu')
      return {
        own: true,
        score,
        status: '',
        help: 'Arrow keys and Enter work too',
        setup: this.settings(),
      };
    return {
      own: true,
      score,
      status:
        (free
          ? `Shot ${Math.min(s.attempts + 1, s.shots)} of ${s.shots}`
          : `${Math.ceil(s.clock)} s left`) +
        (this.message ? ` · ${this.message}` : ''),
      keys: this.charger.value > 0 ? POWER : AIM,
      help: 'Mouse aims · hold left mouse for power, let go in the green · Esc pause',
      ...(this.charger.value > 0 ? { charge: this.charger.value } : {}),
    };
  }

  /** For tests: speed of the last shot as it left, and where things are. */
  readonly launched = new Vector3();
  get seen() {
    return {
      ready: this.phase === 'play' && Boolean(this.ball('you')) && !this.fired,
      spot: this.spot,
      attempts: this.state.attempts,
      made: this.state.made,
      goal: this.goal,
      rim: this.hoop.rim,
      lift: this.lift,
      message: this.message,
      air: this.ball('shot')?.f,
      zone: this.zone,
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.screen.dispose();
    this.mark.geometry.dispose();
    (this.mark.material as MeshBasicMaterial).dispose();
    this.racks?.dispose();
    this.stage.dispose();
  }
}

const probe = new Flight(BALLS.basketball);
