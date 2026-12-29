import * as THREE from 'three';
import { FONT, Tag } from '../free/tag';
import type { Athlete } from '../sports/athlete';
import type { Court } from '../sports/courts';
import type { Streak } from '../sports/effects';
import { BALLS, Flight, meetPlane, solveLaunch, STEP } from '../sports/flight';
import type { BallSpec, Meeting } from '../sports/flight';
import { carry, catchFor, Debris, Path, standFor } from '../sports/keeping';
import { look } from '../sports/look';
import {
  BAT_DRIVE,
  BAT_READY,
  BOWL,
  CHEER,
  DISMAY,
  EASY,
  FIELD_READY,
  PICK_UP,
  SIGNAL_OUT,
} from '../sports/motion';
import { piece } from '../sports/props';
import { clamp, Stage } from '../sports/stage';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../types';
import type { Place } from '../places';
import { lookSpeed } from '../../state/look-speed';
import { aimWithMouse, freeMouse } from '../../state/mouse-lock';
import type { Venue } from '../venue';
import { streetKeys } from './keys';
import { AGAIN_HINT } from '../../ui/world/again';
import { bestOf, ownBest } from '../world/best';
import {
  count,
  finished,
  Judge,
  newScore,
  ROUNDS,
  stroke,
  verdict,
  won,
} from './rules';
import type { Call, Round, Score } from './rules';

// Street cricket: a tape ball, a crate for stumps and four walls. The ball is
// bowled, hit, bounced off walls and caught by the same physics as the big
// cricket; the house rules say what it counts (rules.ts).

/** A tennis ball in tape: light, lively, brakes in the air. */
const TAPE: BallSpec = {
  ...BALLS.cricket,
  radius: 0.033,
  drag: 0.0125,
  lift: 0.001,
  bounce: 0.6,
  grip: 0.42,
  roll: 1.5,
  inertia: 0.62,
};
/** The fence, and the parked bikes that are the wall on the left. */
export const WALL = 2.6,
  BIKES = 1.05;
/** The crate stands this far from the wall behind it; the bat this far before it. */
const BEHIND = 1.5,
  CREASE = 1.05;
/** From the hand of the bowler to the bat (m). */
const PITCH = 12.5;
/** The bat needs this long: click when you see the ball at the bat. */
const SWING = 0.04;
/** Turning the arrow with the keys (rad/s). */
const TURN = 1.9;
const RUNUP = 1.15,
  WALK = 3.4;
/** Half width and height of the crate. */
const CRATE = [0.17, 0.62] as const;
const AIM = 0.62;

type Phase = 'ready' | 'runup' | 'flight' | 'hit' | 'called' | 'round' | 'done';

const p = new THREE.Vector3(),
  q = new THREE.Vector3(),
  at = new THREE.Vector3(),
  to = new THREE.Vector3();
const v: Vec3 = [0, 0, 0],
  target: Vec3 = [0, 0, 0];
const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };

const tapeLook = () =>
  look(
    'tape-ball',
    { color: 0xeeeae0, roughness: 0.42 },
    {
      map: `
    vec3 s = normalize(vO);
    // Strips of tape laid over each other, each edge a little dirty.
    float a = abs(fract((s.x + 0.35 * s.y) * 2.6) - 0.5), b = abs(fract((s.z - 0.4 * s.y) * 2.6) - 0.5);
    float line = min(smoothstep(0.0, 0.05, a), smoothstep(0.0, 0.05, b));
    diffuseColor.rgb *= mix(0.72, 1.0, line) * (0.86 + 0.2 * nFbm(s.xz * 4.0 + s.y * 3.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.12, 0.09), smoothstep(0.02, 0.0, abs(s.y) - 0.13));
    rough = 0.38 + 0.25 * (1.0 - line);`,
    },
  );

export interface Delivery {
  slower: boolean;
  /** 0 the slowest ball of this round, 1 the fastest. */
  share: number;
  /** Metres before the bat, and to the side. */
  length: number;
  line: number;
}
/** A swing: seconds ago, hard or soft, and where to. */
export interface Click {
  ago: number;
  hard: boolean;
  aim: number;
}

interface Wallside {
  /** Outward direction in the lane's frame, and how far from the middle (m). */
  a: number;
  b: number;
  d: number;
  high: number;
  which: 'side' | 'far' | 'back' | 'bikes';
}
/** The real fence of the yard on three sides; the parked bikes on the fourth. */
function wallsOf(
  venue: Venue & Partial<Pick<Place, 'fence'>>,
  half: number,
  wide: number,
): Wallside[] {
  const q = venue.fence ?? [
    [-half, -wide],
    [half, -wide],
    [half, wide],
    [-half, wide],
  ];
  const side = (i: number, which: Wallside['which']): Wallside => {
    const p = q[i]!,
      n = q[(i + 1) % 4]!;
    // Clockwise with +b down the picture: outwards is to the left of the way.
    const l = Math.hypot(n[0] - p[0], n[1] - p[1]);
    const a = (n[1] - p[1]) / l,
      b = -(n[0] - p[0]) / l;
    return { a, b, d: p[0] * a + p[1] * b, high: WALL, which };
  };
  return [
    side(1, 'back'),
    side(2, 'side'),
    side(3, 'far'),
    { a: 0, b: -1, d: wide, high: BIKES, which: 'bikes' },
  ];
}

const courtOf = (venue: Venue): Court => {
  const { center: c, u, v: w, length, width } = venue;
  const corner = (a: number, b: number) =>
    [c[0] + u[0] * a + w[0] * b, c[1] + u[1] * a + w[1] * b] as const;
  const l = length / 2,
    d = width / 2;
  return {
    ...venue,
    edge: [corner(-l, -d), corner(l, -d), corner(l, d), corner(-l, d)],
  };
};

export class StreetSession implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly ball = new Flight(TAPE);
  phase: Phase = 'ready';
  round = 0;
  score: Score = newScore();
  roundsWon = 0;
  total = 0;
  /** Where the shot is meant to go (rad, + to the right of the picture). */
  aim = 0;
  protected t = 0;
  protected judge = new Judge();
  protected last: Call | undefined;
  protected swungAt: number | undefined;
  /** Where the shot was meant to go when the button went down. */
  protected shotAim = 0;
  /** What the mouse has turned since the last click. */
  private since = 0;
  /** Part of a physics step that had passed when the ball was let go. */
  private offset = 0;
  protected hard = true;
  protected contact = 1;
  private meets = false;
  protected passed = false;
  private bent = false;
  /** Protected parts are for friends who play together. */
  protected you: Athlete;
  protected bowler: Athlete;
  protected readonly wood: THREE.Object3D;
  protected readonly mates: Athlete[] = [];
  private readonly homes: THREE.Vector3[] = [];
  private readonly path = new Path(this.ball);
  private chaser = -1;
  private due = 0;
  private holder: { who: Athlete; both: boolean } | undefined;
  private readonly crate = new Debris();
  private readonly shown: THREE.Mesh;
  private readonly streak: Streak;
  protected readonly arrow: THREE.Mesh;
  private readonly arrowLook: THREE.MeshBasicMaterial;
  private readonly sign = new Tag(640, 132, 1.7, 40);
  private readonly half: number;
  private readonly wide: number;
  /** Crate, bat and chalk line along the lane. */
  private readonly stumps: number;
  protected readonly bat: number;
  private readonly line: number;
  private readonly planes: Wallside[];
  private readonly box = new THREE.Vector3();

  constructor(readonly ctx: MiniGameContext) {
    const court = courtOf(ctx.venue);
    const stage = (this.stage = new Stage(ctx, court, 6));
    stage.hidePlayer();
    stage.watch('streetcricket');
    stage.equip('streetcricket');
    this.half = court.length / 2;
    this.wide = court.width / 2;
    this.stumps = this.half - BEHIND;
    this.bat = this.stumps - CREASE;
    this.line = this.bat - 7;
    this.planes = wallsOf(ctx.venue, this.half, this.wide);
    this.ball.floor = court.y;
    this.ball.onGround = (speed) => this.onGround(speed);
    this.props();
    this.shown = stage.shop.mesh(
      new THREE.SphereGeometry(TAPE.radius, 24, 16),
      'tape-ball',
      tapeLook,
    );
    stage.root.add(this.shown);
    this.streak = stage.streak(TAPE.radius, 0xfff6e0);
    this.streak.strength = 0.35;
    this.you = stage.athlete(
      'street-you',
      stage.avatar.outfitColor,
      BAT_READY,
      'you',
    );
    this.wood = stage.shop.bat(0x2d6b4f);
    this.you.holdThing(this.wood);
    this.bowler = stage.athlete('street-bowler', '#b5482f', EASY);
    for (const [i, [a, b]] of (
      [
        [this.bat - 5.2, -this.wide * 0.56],
        [this.bat - 9.4, this.wide * 0.5],
        [-this.half + 1.7, -this.wide * 0.3],
      ] as const
    ).entries()) {
      const who = stage.athlete(
        `street-field-${i}`,
        ['#3f6fa3', '#c79a35', '#6b4f8f'][i]!,
        FIELD_READY,
      );
      this.mates.push(who);
      this.homes.push(stage.p(a, b));
    }
    this.mates.push(this.bowler);
    this.homes.push(stage.p(this.bat - PITCH + 1.4, -0.7));

    // Where the shot is meant to go: an arrow of chalk before the bat.
    const s = new THREE.Shape();
    s.moveTo(-0.04, 0);
    s.lineTo(-0.04, 1.9);
    s.lineTo(-0.15, 1.9);
    s.lineTo(0, 2.3);
    s.lineTo(0.15, 1.9);
    s.lineTo(0.04, 1.9);
    s.lineTo(0.04, 0);
    this.arrowLook = new THREE.MeshBasicMaterial({
      color: '#ffd98a',
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    this.arrow = new THREE.Mesh(
      stage.shop.own(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2)),
      this.arrowLook,
    );
    this.arrow.renderOrder = 4;
    stage.root.add(this.arrow, this.sign.sprite);
    this.sign.sprite.visible = false;
    this.listen();
    this.nextBall();
    this.phase = 'round';
  }

  // ------------------------------------------------------------------- things

  private props() {
    const { stage } = this;
    const flat = (
      a: number,
      b: number,
      la: number,
      lb: number,
      color = 0xe9e6dc,
    ) => {
      const g = piece(new THREE.BoxGeometry(la, 0.004, lb), color, 0.95);
      g.translate(a, 0.004, b);
      return g;
    };
    const w = this.wide;
    const chalk = [
      flat(this.bat + 0.1, 0, 0.045, 1.9),
      flat(this.bat - PITCH + 0.5, 0, 0.045, 1.9),
      // The line behind which it counts one.
      flat(this.line, 0, 0.06, w * 2 - 0.3),
    ];
    const world = (parts: THREE.BufferGeometry[]) => {
      const m = stage.shop.painted(parts);
      stage.p(0, 0, 0, m.position);
      m.rotation.y = Math.atan2(-stage.court.u[1], stage.court.u[0]);
      stage.root.add(m);
      return m;
    };
    const lines = world(chalk);
    lines.castShadow = false;

    // Stumps: a drinks crate on its end with a brick on top.
    const crate: THREE.BufferGeometry[] = [];
    const [hw, high] = CRATE;
    const bar = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
    ) =>
      crate.push(
        piece(new THREE.BoxGeometry(sx, sy, sz), 0xc23a25, 0.45, 0, [x, y, z]),
      );
    for (const x of [-0.13, 0.13])
      for (const z of [-hw + 0.015, hw - 0.015])
        bar(x, high / 2, z, 0.03, high, 0.03);
    for (let i = 0; i < 6; i += 1) {
      const y = 0.03 + (i * (high - 0.06)) / 5;
      for (const x of [-0.135, 0.135]) bar(x, y, 0, 0.012, 0.05, hw * 2);
      for (const z of [-hw + 0.008, hw - 0.008])
        bar(0, y, z, 0.26, 0.05, 0.012);
    }
    bar(0, 0.01, 0, 0.27, 0.02, hw * 2);
    const c = stage.shop.painted(crate),
      brick = stage.shop.painted([
        piece(new THREE.BoxGeometry(0.11, 0.07, 0.22), 0x9b4a31, 0.95),
      ]);
    const g = new THREE.Group();
    stage.p(this.stumps, 0, 0, g.position);
    g.rotation.y = Math.atan2(-stage.court.u[1], stage.court.u[0]);
    brick.position.y = high + 0.036;
    g.add(c, brick);
    stage.root.add(g);
    this.crate.add(c, 0.15);
    this.crate.add(brick, 0.04);
  }

  // --------------------------------------------------------------------- ball

  protected get level(): Round {
    return ROUNDS[this.round]!;
  }

  protected nextBall() {
    const { stage } = this;
    this.t = 0;
    this.phase = 'ready';
    this.judge = new Judge();
    this.swungAt = undefined;
    this.meets = this.passed = this.bent = false;
    this.chaser = -1;
    this.crate.reset();
    this.sign.sprite.visible = false;
    const put = (who: Athlete, a: number, b: number, yaw: number) => {
      stage.p(a, b, 0, p);
      who.place(p.x, stage.court.y, p.z, yaw);
    };
    put(this.you, this.bat, 0.36, stage.yaw + Math.PI / 2);
    this.you.stand(BAT_READY);
    put(this.bowler, this.bat - PITCH - RUNUP * WALK, -0.55, stage.yaw);
    this.bowler.stand(EASY);
    for (let i = 0; i < 3; i += 1) {
      const h = this.homes[i]!,
        a = stage.a(h.x, h.z),
        b = stage.b(h.x, h.z);
      put(this.mates[i]!, a, b, stage.yawTo(a, b, this.bat, 0));
      this.mates[i]!.stand(FIELD_READY);
    }
    this.holder = { who: this.bowler, both: false };
    this.streak.clear();
    this.view(at, to);
    stage.cutTo(at, to);
  }

  /** What the bowler does with this ball. */
  protected deliver(): Delivery {
    const r = this.ctx.random;
    return {
      slower: r() < this.level.slower,
      share: r(),
      // It bounces three to five metres before the bat.
      length: 3 + 2 * r(),
      line: (r() - 0.45) * 0.34,
    };
  }

  private release() {
    const { stage, ball, level } = this;
    this.phase = 'flight';
    this.t = 0;
    this.offset = stage.ticker.share;
    this.holder = undefined;
    const { slower, share, length, line } = this.deliver();
    const pace =
      (level.pace[0] + (level.pace[1] - level.pace[0]) * share) *
      (slower ? 0.76 : 1);
    stage.p(this.bat - length, line, TAPE.radius, p).toArray(target);
    const a = stage.a(ball.x, ball.z);
    solveLaunch(ball, target, (this.bat - length - a) / pace, v);
    const { u } = stage.court;
    ball.launch(...v, -u[1] * 40, 0, u[0] * 40);
    this.predict();
    stage.sound('swing', this.bowler.at, { strength: 0.25 });
  }
  /** When the ball will be at the bat. */
  private predict() {
    const { stage, ball } = this;
    stage.p(this.bat - 0.1, 0, 0, q);
    const { u } = stage.court;
    const m = meetPlane(ball, q.x, q.z, u[0], u[1], meeting, 3);
    this.contact = this.t + (m?.time ?? 0.8);
  }

  private onGround(speed: number) {
    const { stage, ball } = this;
    if (speed > 0.6)
      stage.sound('ball-bounce', ball, {
        ball: 'tape',
        surface: 'concrete',
        strength: Math.min(1, speed / 8),
      });
    if (this.phase === 'hit') this.judge.bounce();
    if (this.phase !== 'flight' || this.bent) return;
    this.bent = true;
    // Tape and rough concrete: it goes one way or the other.
    const { v: w } = stage.court;
    const left =
      (this.bat - stage.a(ball.x, ball.z)) /
      Math.max(4, Math.hypot(ball.vx, ball.vz));
    const side =
      ((this.ctx.random() - 0.5) * 2 * this.level.turn) / Math.max(0.12, left);
    ball.vx += w[0] * side;
    ball.vz += w[1] * side;
    ball.vy = clamp(ball.vy, 2.2, 4.4);
    this.predict();
  }

  /** The player swings: hard, or a soft push; `at` is the moment of the click. */
  swing(hard: boolean, at = this.t, aim = this.aim) {
    if (this.phase !== 'flight' || this.swungAt !== undefined || this.passed)
      return;
    this.hard = hard;
    this.swungAt = at;
    this.shotAim = aim;
    this.stage.sound('swing', this.you.at, { strength: hard ? 0.6 : 0.3 });
    const error = at + SWING - this.contact;
    const s = stroke(error, 0, hard, () => 0.5);
    this.meets = s !== undefined;
    this.you.playFor(
      BAT_DRIVE,
      this.meets ? Math.max(0.03, this.contact - this.t) : SWING,
    );
    this.you.aiming = this.meets;
  }

  protected hit() {
    const { stage, ball, you } = this;
    const error = this.swungAt! + SWING - this.contact;
    const s = stroke(error, this.shotAim, this.hard, this.ctx.random);
    this.meets = false;
    // The bounce made it slower than it looked.
    if (!s) return;
    you.aim.set(ball.x, ball.y, ball.z);
    stage.sound(s.feel === 'thin' ? 'cricket-edge' : 'cricket-bat', ball, {
      strength: this.hard ? (s.feel === 'middle' ? 1 : 0.7) : 0.45,
    });
    const { u, v: w } = stage.court;
    // Away from the bat is −u; right of the picture is −v (see view()).
    const side = clamp(s.side, -1.25, 1.25);
    const da = -Math.cos(side),
      db = -Math.sin(side);
    const flat = s.speed * Math.cos(s.up);
    ball.launch(
      (u[0] * da + w[0] * db) * flat,
      s.speed * Math.sin(s.up),
      (u[1] * da + w[1] * db) * flat,
    );
    ball.y = Math.max(ball.y, stage.court.y + 0.3);
    this.phase = 'hit';
    this.t = 0;
    this.path.plan(ball, (f) => this.walls(f, false));
    this.send();
  }

  /** Four walls; `real` ones are heard and judged. */
  private walls(f: Flight, real: boolean) {
    const { stage } = this;
    const { u, v: w, y } = stage.court;
    const a = stage.a(f.x, f.z),
      b = stage.b(f.x, f.z),
      h = f.y - y;
    for (const p of this.planes) {
      const out = a * p.a + b * p.b - p.d + f.spec.radius;
      if (out <= 0) continue;
      if (h > p.high || out > 0.6) {
        // Over the fence it is gone; over the bikes nobody finds it again.
        if (real && this.phase === 'hit' && out > 0.1) {
          if (p.which !== 'bikes') this.judge.over();
          else if (h < 1 && this.judge.bounces) this.judge.lost();
          else if (h < 0.5) this.judge.over();
        }
        continue;
      }
      const nx = -(u[0] * p.a + w[0] * p.b),
        nz = -(u[1] * p.a + w[1] * p.b);
      f.x += nx * out;
      f.z += nz * out;
      const rolling = f.rolling;
      const bikes = p.which === 'bikes';
      const speed = f.collide(nx, 0, nz, bikes ? 0.3 : 0.45, 0.25);
      f.rolling = rolling;
      if (!real || speed <= 0) continue;
      if (bikes)
        stage.sound('moto-clunk', f, { strength: clamp(speed / 12, 0.15, 1) });
      else
        stage.sound('ball-bounce', f, {
          ball: 'tape',
          surface: 'wood',
          strength: clamp(speed / 14, 0.1, 1),
        });
      stage.dust.puff(
        f.x,
        f.y,
        f.z,
        Math.min(0.6, speed / 20),
        0xb9ab93,
        0,
        0,
        this.ctx.random,
      );
      if (this.phase === 'hit')
        this.judge.wall(p.which === 'bikes' ? 'side' : p.which);
    }
  }

  /** Who goes for the ball. */
  private send() {
    let best = Infinity;
    this.mates.forEach((m, k) => {
      const i = this.path.meet(m.at.x, m.at.z, 4.6, 1.95, 0.34);
      if (i < best) {
        best = i;
        this.chaser = k;
      }
    });
    this.due = best * this.path.gap;
  }

  protected step() {
    this.t += STEP;
    if (this.holder) return;
    const { stage, ball, judge } = this;
    ball.step(STEP);
    if (this.phase === 'flight' && this.meets && this.t >= this.contact) {
      this.hit();
      return;
    }
    if (this.phase === 'flight' && !this.passed) {
      const a = stage.a(ball.x, ball.z);
      if (a > this.stumps - 0.12) {
        this.passed = true;
        const b = stage.b(ball.x, ball.z),
          h = ball.y - stage.court.y;
        if (Math.abs(b) < CRATE[0] + 0.03 && h < CRATE[1] + 0.09) {
          judge.bowled();
          this.fall(b);
        }
      }
    }
    this.walls(ball, true);
    if (this.phase === 'hit') {
      const a = stage.a(ball.x, ball.z);
      if (a < this.line && judge.bounces) judge.line();
      if (ball.speed < 0.25 && ball.rolling) judge.dead();
    }
    if (
      this.phase === 'flight' &&
      this.passed &&
      !judge.call &&
      this.t > this.contact + 0.55
    )
      judge.dead();
    if (judge.call && this.phase !== 'called') this.called(judge.call);
  }

  private fall(b: number) {
    const { stage, ball, ctx } = this;
    const r = ctx.random;
    this.crate.knock(0, 1.1, 0.4, b * -2, 0, 0, -2.2);
    this.crate.knock(1, 1.6 + r(), 1.4, (r() - 0.5) * 2, 3, 2, -6);
    stage.sound('cricket-stumps', ball, { strength: 0.8 });
    ball.vx *= -0.2;
    ball.vz *= -0.2;
  }

  protected called(c: Call) {
    const { stage, ball } = this;
    this.phase = 'called';
    this.t = 0;
    this.last = c;
    count(this.score, c);
    this.total += c.runs;
    if (c.out) stage.crowd?.react(1, true);
    else if (c.runs) stage.crowd?.react(0, c.runs >= 3);
    // The call stands where it happened.
    this.sign.sprite.visible = true;
    this.sign.sprite.position.set(
      ball.x,
      Math.max(stage.court.y + 1.5, Math.min(ball.y + 0.7, stage.court.y + 3)),
      ball.z,
    );
    this.box.copy(this.sign.sprite.position).sub(ctxCamera(this.ctx));
    this.sign.size(clamp(this.box.length() * 0.3, 1.1, 5));
    this.sign.draw(c.label, (g) => {
      g.beginPath();
      g.roundRect(4, 4, 632, 124, 22);
      g.fillStyle = c.out ? '#8f1f16f0' : c.runs ? '#0e5b2ef0' : '#0c1130e0';
      g.fill();
      g.lineWidth = 5;
      g.strokeStyle = '#fff3d6';
      g.stroke();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let size = 66;
      do g.font = `800 ${size}px ${FONT}`;
      while (g.measureText(c.label).width > 590 && (size -= 2) > 20);
      g.fillText(c.label, 320, 70);
    });
    if (c.out) {
      for (const m of this.mates)
        if (!m.busy) m.play(CHEER, this.ctx.random() * 0.2);
      if (!this.you.busy) this.you.play(DISMAY);
      this.mates[2]!.play(SIGNAL_OUT);
      stage.sound('applause', this.bowler.at, { strength: 0.25 });
    } else if (c.runs >= 3) {
      if (!this.you.busy) this.you.play(CHEER);
      stage.sound('applause', this.you.at, { strength: 0.35 });
    }
  }

  // ------------------------------------------------------------------- people

  private people(dt: number) {
    const { stage, ball, you, bowler } = this;
    const eye = this.holder?.who.at ?? ball;
    const height = this.holder ? stage.court.y + 1.3 : ball.y;
    for (const who of stage.athletes) who.look.set(eye.x, height, eye.z);
    const { u } = stage.court;
    if (this.phase === 'runup' || this.phase === 'flight') {
      const t = this.phase === 'runup' ? this.t : RUNUP + this.t;
      const s =
        t < RUNUP
          ? WALK * Math.min(1, t / 0.3)
          : Math.max(0, 2 - (t - RUNUP) * 3);
      bowler.push(dt, u[0] * s, u[1] * s, 40);
      bowler.face(dt, stage.yaw);
      if (this.phase === 'runup' && !bowler.busy && t >= RUNUP - BOWL.contact)
        bowler.play(BOWL, Math.max(0, t - (RUNUP - BOWL.contact)));
    }
    you.push(dt, 0, 0);
    if (this.phase === 'flight') {
      if (
        !you.busy &&
        this.swungAt === undefined &&
        this.t > 0.15 &&
        !this.passed
      )
        you.windUp(BAT_DRIVE, 0.13);
      if (this.passed) you.relax();
      if (this.meets) {
        const left = Math.max(0, this.contact - this.t);
        you.aim.set(
          ball.x + ball.vx * left,
          Math.max(
            stage.court.y + 0.12,
            ball.y + ball.vy * left - 4.9 * left * left,
          ),
          ball.z + ball.vz * left,
        );
      }
    }
    this.mates.forEach((m, k) => this.fielder(dt, m, k));
  }

  private fielder(dt: number, who: Athlete, k: number) {
    const { stage, ball } = this;
    if (who === this.bowler && this.phase !== 'hit' && this.phase !== 'called')
      return;
    const facing = Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z));
    if (k !== this.chaser || this.holder || this.phase !== 'hit') {
      who.push(dt, 0, 0, 9);
      who.face(dt, facing, 6);
      return;
    }
    const left = this.due - this.t;
    const near = Math.hypot(ball.x - who.at.x, ball.z - who.at.z);
    if (left > -0.1) {
      const i = Math.min(59, Math.round(this.due / this.path.gap)) * 3;
      p.fromArray(this.path.at, i);
      const h = p.y - stage.court.y;
      const motion = catchFor(h);
      standFor(who, motion, p.x, p.z, facing, q);
      who.go(dt, q.x, q.z, 4.9, 16);
      who.face(dt, facing);
      if (!who.busy && left < motion.contact)
        who.playFor(motion, Math.max(0.05, left));
      if (who.busy) {
        who.aiming = true;
        who.aim.copy(p);
      }
    } else {
      who.go(dt, ball.x, ball.z, 4.4);
      who.face(dt, facing);
      if (!who.busy && near < 1) {
        who.play(PICK_UP);
        who.aiming = true;
      }
      who.aim.set(ball.x, ball.y, ball.z);
    }
    const reach = who.palm(1, at).distanceTo(p.set(ball.x, ball.y, ball.z));
    if (reach > 0.55 && near > 0.5) return;
    if (!who.busy || who.untilContact > 0.05) return;
    const air = !ball.rolling && ball.y - stage.court.y > 0.28;
    // Hard ones burst through the hands; the one-hand catch is rare.
    const luck = this.ctx.random();
    if (
      air &&
      luck > (this.judge.bounces === 0 ? 1.15 - ball.speed / 32 : 0.45)
    ) {
      this.dropped(who);
      return;
    }
    this.holder = { who, both: this.judge.bounces === 0 };
    stage.sound('ball-catch', ball, { strength: 0.6 });
    this.judge.taken(air);
    if (this.judge.call) this.called(this.judge.call);
  }
  private dropped(who: Athlete) {
    const { ball } = this;
    ball.vx *= 0.35;
    ball.vz *= 0.35;
    ball.vy = Math.abs(ball.vy) * 0.3 + 0.8;
    this.stage.sound('ball-catch', ball, { strength: 0.35 });
    who.motion = undefined;
    this.path.plan(ball, (f) => this.walls(f, false));
    this.due = this.t + 0.75;
    // The path starts now: look it up from here.
    this.t = 0;
    this.due = 0.75;
  }

  // -------------------------------------------------------------------- frame

  update(dt: number) {
    const { ctx, stage } = this;
    const { input } = ctx;
    if (this.phase === 'done') return;
    this.steer(dt);
    if (this.phase === 'round') {
      input.consume('primary');
      if (input.consume('choice1')) {
        this.phase = 'ready';
        aimWithMouse(ctx);
      } else if (input.consume('choice2')) this.phase = 'done';
    } else if (this.phase === 'ready') {
      this.forget();
      this.t += dt;
      if (this.t > 0.7 && this.bowls()) {
        this.t = 0;
        this.phase = 'runup';
      }
    } else if (this.phase === 'runup') {
      this.forget();
      this.t += dt;
      if (this.t >= RUNUP) {
        carry(this.bowler, false, this.ball, p);
        this.release();
      }
    } else {
      const n = stage.ticker.due(dt);
      const click = this.phase === 'flight' ? this.click() : undefined;
      // The moment of the click on the clock of the ball: it is judged there,
      // before the ball goes on.
      const at = click
        ? this.t + (n + stage.ticker.share - this.offset) * STEP - click.ago
        : Infinity;
      let due = click;
      const swing = () => {
        if (!due) return;
        this.swing(due.hard, at, due.aim);
        due = undefined;
      };
      for (let i = 0; i < n; i += 1) {
        if (this.t + STEP / 2 >= at) swing();
        this.step();
      }
      swing();
      if (this.phase === 'called' && this.t > (this.last?.out ? 2 : 1.5))
        this.next();
    }
    this.people(dt);
    this.crate.update(dt);
    stage.update(dt, this.ball);
    if (this.holder) carry(this.holder.who, this.holder.both, this.ball, p);
    this.draw(dt);
    this.film(dt);
  }

  /** The bowler may start. */
  protected bowls() {
    return true;
  }

  /** The first click or Space since the last frame. */
  protected click(): Click | undefined {
    const { input } = this.ctx;
    const soft = input.take('secondary');
    let press = soft;
    for (const k of ['primary', 'jump'] as const) {
      const other = input.take(k);
      if (other && (!press || other.ago > press.ago)) press = other;
    }
    if (!press) return undefined;
    return {
      ago: press.ago,
      hard: press !== soft && !input.isHeld('sprint'),
      // Without what the mouse and the keys have turned since then.
      aim: clamp(
        this.aim - this.since - this.keys * TURN * press.ago,
        -AIM,
        AIM,
      ),
    };
  }

  /** Clicks before the ball is on its way do not count. */
  private forget() {
    for (const k of [
      'primary',
      'secondary',
      'jump',
      'choice1',
      'choice2',
    ] as const)
      this.ctx.input.consume(k);
  }

  /** −1 left, +1 right, from the keys. */
  private get keys() {
    const { input } = this.ctx,
      { arrows } = this;
    return (
      Number(input.isHeld('moveRight') || arrows.has('ArrowRight')) -
      Number(input.isHeld('moveLeft') || arrows.has('ArrowLeft'))
    );
  }
  private steer(dt: number) {
    const { keys } = this;
    if (keys) this.aim = clamp(this.aim + keys * dt * TURN, -AIM, AIM);
  }
  private readonly arrows = new Set<string>();
  /** The mouse turns the arrow; the arrow keys do it too. */
  private listen() {
    if (typeof window === 'undefined') return;
    const { ctx, arrows } = this;
    ctx.listen(window, 'mousemove', (e) => {
      const was = this.aim;
      this.aim = document.pointerLockElement
        ? clamp(this.aim + e.movementX * lookSpeed(), -AIM, AIM)
        : clamp((e.clientX / window.innerWidth - 0.5) * 2.4 * AIM, -AIM, AIM);
      this.since += this.aim - was;
    });
    ctx.listen(window, 'mousedown', () => {
      this.since = 0;
    });
    ctx.listen(window, 'keydown', (e) => {
      if (e.code.startsWith('Arrow')) arrows.add(e.code);
      if (e.code === 'Space' && !e.repeat) this.since = 0;
    });
    ctx.listen(window, 'keyup', (e) => arrows.delete(e.code));
    ctx.listen(window, 'blur', () => arrows.clear());
  }

  protected next() {
    if (!finished(this.score, this.level)) {
      this.nextBall();
      return;
    }
    if (won(this.score, this.level)) this.roundsWon += 1;
    this.nextBall();
    if (this.round === ROUNDS.length - 1) this.phase = 'done';
    else {
      this.round += 1;
      this.before = { ...this.score };
      this.score = newScore();
      this.phase = 'round';
      if (typeof document !== 'undefined') freeMouse();
    }
  }
  private before: Score | undefined;

  protected view(at: THREE.Vector3, to: THREE.Vector3) {
    const { stage } = this;
    stage.p(this.half - 0.35, 1.05, 2.02, at);
    stage.p(this.bat - 9, -0.35, 0.55, to);
  }
  private film(dt: number) {
    const { stage, ball } = this;
    this.view(at, to);
    let fov = 58,
      rate = 4;
    if (this.phase === 'hit' || (this.phase === 'called' && !this.passed)) {
      const e = this.holder?.who.at ?? ball;
      p.set(e.x, Math.max(ball.y, stage.court.y + 0.7), e.z);
      to.lerp(p, 0.62);
      fov = 50;
      rate = 5;
    }
    stage.film(dt, at, to, fov, 4, rate);
  }
  protected draw(dt: number) {
    const { stage, ball, shown } = this;
    stage.show(shown, ball);
    stage.readable(shown, 4, 2.6);
    if (this.holder) this.streak.clear();
    else
      this.streak.update(
        dt,
        shown.position.x,
        shown.position.y,
        shown.position.z,
        ball.speed,
        this.ctx.camera,
      );
    stage.spots.put(
      0,
      ball.x,
      stage.court.y,
      ball.z,
      0.055,
      ball.y - stage.court.y,
      0.6,
    );
    for (let i = 0; i < 5; i += 1) {
      const m = i ? this.mates[i - 1]! : this.you;
      stage.spots.put(i + 1, m.at.x, stage.court.y, m.at.z, 0.34, 0, 0.34);
    }
    const { arrow } = this;
    arrow.visible =
      this.phase === 'ready' ||
      this.phase === 'runup' ||
      this.phase === 'flight';
    stage.p(this.bat - 1.7, 0, 0.03, arrow.position);
    // The arrow is drawn towards −z; that is yaw + π for "away from the bat".
    arrow.rotation.y = stage.yaw + Math.PI - this.aim;
    // Bright at the right moment.
    const left = this.phase === 'flight' ? this.contact - SWING - this.t : 1;
    this.arrowLook.color.set(Math.abs(left) < 0.05 ? '#7dff9b' : '#ffd98a');
  }

  private kept?: number;
  /** Read once; the result notes the new one. */
  private bestRuns() {
    return (this.kept ??= bestOf('streetcricket') ?? 0);
  }

  hud(): MiniGameHud {
    const { score: s, level } = this;
    const rules =
      'Fence or bikes on the full: out. Over the fence: out. One hand, one bounce: out. Past the line 1, fence or bikes 2, lost behind the bikes 3, far fence 4.';
    const help =
      'Mouse or A D: where to. Left click or Space: hit hard. Right click, or Shift and Space: soft push. Swing when the ball is at the bat, the arrow turns green. Early goes up, late goes aside. Esc leaves.';
    const keys = streetKeys(this.phase, this.swungAt !== undefined);
    if (this.phase === 'round') {
      const b = this.before,
        was = ROUNDS[this.round - 1];
      return {
        score: level.name,
        status:
          b && was
            ? won(b, was)
              ? `You chased ${was.target}. Now ${level.bowler} takes the ball.`
              : `${b.runs} of ${was.target}. New round, new luck.`
            : `${level.bowler} bowls. No running today: the walls count.`,
        help,
        keys,
        question: {
          text: [
            `Make ${level.target} in ${level.balls} balls.`,
            // The house rules are told once; Esc shows the keys any time.
            ...(this.round === 0
              ? [
                  'Bounce it first: on the full into the fence is out.',
                  'Line 1 · side fence 2 · bikes 3 · far fence 4.',
                ]
              : []),
            ...(this.bestRuns() ? [`Your best: ${this.bestRuns()} runs.`] : []),
          ].join('\n'),
          options: ['Take guard', 'Leave'],
        },
      };
    }
    const call = this.phase === 'called' ? this.last : undefined;
    const left = level.balls - s.balls,
      need = level.target - s.runs;
    return {
      score: `${s.runs} of ${level.target}`,
      status: call
        ? `${call.label}${call.label.endsWith('!') ? '' : '.'} “${call.shout}”`
        : left === 1
          ? `LAST BALL! Need ${need}`
          : `Need ${need} · ${left} balls left · ${level.wickets - s.wickets} chances left`,
      help: `${rules} ${help}`,
      keys,
    };
  }

  /** For tests. */
  get state() {
    return {
      phase: this.phase,
      contact: this.contact,
      t: this.t,
      call: this.last,
      swing: SWING,
      shotAim: this.shotAim,
      /** Of the last swing: seconds after the right moment. */
      error:
        this.swungAt === undefined
          ? undefined
          : this.swungAt + SWING - this.contact,
    };
  }

  private made?: MiniGameResult;
  result(): MiniGameResult | undefined {
    if (this.phase !== 'done') return undefined;
    return (this.made ??= {
      summary: verdict(this.roundsWon, this.total),
      score: { rounds: this.roundsWon, runs: this.total },
      details: [ownBest('streetcricket', this.total, 'runs'), AGAIN_HINT],
    });
  }

  dispose() {
    this.sign.dispose();
    this.arrowLook.dispose();
    this.stage.dispose();
  }
}

const ctxCamera = (ctx: MiniGameContext) => ctx.camera.position;

export const streetcricket: MiniGameDef = {
  id: 'streetcricket',
  title: 'Street cricket',
  modes: [{ id: 'three', label: 'Three quick rounds' }],
  start: (ctx) => new StreetSession(ctx),
};
