import { Vector3 } from 'three';
import type { Mesh, Object3D } from 'three';
import { aimWithMouse } from '../../../state/mouse-lock';
import { Charger, yawTo } from '../../../minigames/kit';
import type { Shot } from '../../../minigames/kit';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../../../minigames/types';
import type { Athlete } from '../../../minigames/sports/athlete';
import {
  basketballCourt,
  hoopSpots,
  within,
} from '../../../minigames/sports/courts';
import {
  BALLS,
  Flight,
  STEP,
  solveLaunch,
} from '../../../minigames/sports/flight';
import type { Score } from '../../../minigames/sports/equipment';
import { Path, carry } from '../../../minigames/sports/keeping';
import { netLook } from '../../../minigames/sports/look';
import {
  CATCH,
  CHEST_PASS,
  EASY,
  JUMP_SHOT,
  PICK_UP,
  SHOT_LOW,
  SHOT_READY,
  shotHop,
} from '../../../minigames/sports/motion';
import type { Net } from '../../../minigames/sports/net';
import { Stage, clamp } from '../../../minigames/sports/stage';
import {
  FREE_THROW_DISTANCE,
  FREE_THROWS,
  RIM_RADIUS,
  SHOOTOUT_SPOTS,
  launchVelocity,
  newShooting,
  recordShot,
  throughHoop,
  tickShooting,
} from './rules';
import type { ShootingState } from './rules';

// Basketball on the court: free throws or a 60-second shootout. Aim with the
// mouse, hold the left mouse for power, release to shoot. A friend under the
// ring picks the balls up and passes them back.

/** A shot that is still in the air after this long counts as missed. */
const FLIGHT_SECONDS = 2.6;
/** Middle of the ring to the face of the board. */
const TO_BOARD = 0.375;
const NET_DEEP = 0.43;

/** Where a ball is: in somebody's hands, on its way, or loose. */
type Place = 'you' | 'friend' | 'shot' | 'pass' | 'loose';

interface Ball {
  f: Flight;
  shown: Object3D;
  place: Place;
  /** It went over the fence: seconds until somebody throws it back. */
  away: number;
}
/** The fence round the court is this high. */
const FENCE = 2.95;

/** Where the ball leaves a hand of a person of plain size, and the jump then. */
const HAND = { ahead: 0.415, right: 0.156, up: 2.04 },
  HOP = 0.165;

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0],
  before: Vec3 = [0, 0, 0],
  now: Vec3 = [0, 0, 0];

const plan = new Flight(BALLS.basketball);
/** From letting go of the button to the ball leaving the fingers (s). */
const LEAVE = 0.24;
/** A shot let go this long before the ball is in your hands still counts (s). */
const KEEP = 0.35;
/** Height of your eyes (m). */
const EYES = 1.62;

export class Shooting implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly balls: Ball[] = [];
  /** Who shoots. Protected parts are for friends who play together. */
  protected you: Athlete;
  private readonly friend: Athlete;
  private readonly ring: Mesh;
  private readonly net: Net;
  private readonly path: Path;
  protected readonly rim: Vec3;
  protected readonly rimA: number;
  protected state: ShootingState;
  protected readonly charger = new Charger(1.1);
  /** The shot being made: power and view of the moment you let go. */
  protected fired: Shot | undefined;
  /** Seconds until it leaves the hands. */
  private leave = 0;
  /** Seconds at this place, for the camera. */
  private here = 0;
  private flight = 0;
  private made = false;
  private touched = false;
  private decided = false;
  private settle = 0;
  private miss = '';
  protected spot = 0;
  private distance = FREE_THROW_DISTANCE;
  private message = '';
  protected done: MiniGameResult | undefined;
  /** Where you shoot from. */
  protected readonly goal = new Vector3();
  /** The ring bends a little under a hard hit. */
  private flex = 0;
  private flexing = 0;
  private wait = 0;
  /** The friend keeps to the side you do not shoot from. */
  private side = 1;

  constructor(
    private readonly ctx: MiniGameContext,
    mode: ShootingState['mode'],
  ) {
    const court = basketballCourt(ctx.venue);
    const stage = (this.stage = new Stage(ctx, court, 5, true));
    const { shop } = stage;
    stage.watch('basketball');
    stage.equip('basketball', () => this.sign());
    const spots = hoopSpots(court);
    this.state = newShooting(mode);
    this.rimA = spots.rim;
    stage.p(spots.rim, 0, spots.rimHeight, p);
    this.rim = [p.x, p.y, p.z];
    stage.hidePlayer();
    // The still ring and net of the campus make room for moving ones.
    stage.cut(
      'south',
      ['terracotta', 'goal_net'],
      [stage.box(spots.rim + 0.06, 0, p.y - 0.2, [0.4, 0.34, 0.34])],
      'basketball',
    );
    this.ring = shop.ring(RIM_RADIUS, TO_BOARD);
    this.ring.position.copy(p);
    this.ring.rotation.set(0, Math.atan2(-court.u[1], court.u[0]), 0, 'YXZ');
    stage.root.add(this.ring);
    this.net = stage.net(
      {
        cols: 16,
        rows: 7,
        round: true,
        at: (c, r, o) => {
          const a = (c / 16) * Math.PI * 2,
            k = r / 7;
          // Straight at the top, narrow below, a little open at the end.
          const R =
            RIM_RADIUS -
            0.004 -
            0.088 * Math.min(1, k * 1.25) ** 0.8 +
            0.012 * k * k;
          o[0] = this.rim[0] + Math.cos(a) * R;
          o[1] = this.rim[1] - 0.018 - NET_DEEP * k;
          o[2] = this.rim[2] + Math.sin(a) * R;
          o[3] = (c / 16) * 12 * 0.0707;
          o[4] = -NET_DEEP * k;
        },
        held: (_, r) => (r === 0 ? 1 : 0),
        pull: 30,
        calm: 3.4,
        tight: 0.75,
      },
      shop.material('basket-net', () =>
        netLook('basket', 0.05, 0.0052, 0xe8e6df, { turned: true }),
      ),
    );
    this.you = stage.athlete(
      'basketball-you',
      stage.avatar.outfitColor,
      SHOT_READY,
      'you',
    );
    this.friend = stage.athlete('basketball-friend', '#6f7f8c', EASY);
    for (const place of ['you', 'friend'] as const) {
      const f = new Flight(BALLS.basketball);
      f.floor = court.y;
      const shown = shop.ball('basketball');
      stage.root.add(shown);
      const ball: Ball = { f, shown, place, away: 0 };
      f.onGround = (speed) => this.onGround(ball, speed);
      this.balls.push(ball);
    }
    this.path = new Path(this.balls[0]!.f);
    stage.p(spots.rim - 1.5, 1.9, 0, p);
    this.friend.place(p.x, court.y, p.z, stage.yaw + Math.PI);
    this.toSpot(true);
    aimWithMouse(ctx);
  }

  /** On the board beside the court. */
  protected sign(): Score {
    const s = this.state;
    return s.mode === 'freethrows'
      ? { left: `${s.made} / ${s.attempts}`, line: 'Free throws' }
      : { left: String(s.points), line: `Time ${Math.ceil(s.clock)}` };
  }

  protected ball(place: Place) {
    return this.balls.find((b) => b.place === place);
  }

  protected toSpot(first = false) {
    const { stage } = this;
    let d = FREE_THROW_DISTANCE,
      angle = 0,
      from = this.rimA - this.distance;
    if (this.state.mode === 'shootout')
      [d, angle] = SHOOTOUT_SPOTS[this.spot % SHOOTOUT_SPOTS.length]!;
    this.distance = d;
    from = this.rimA - Math.cos(angle) * d;
    // Free throws: behind the line that is painted on the court.
    if (this.state.mode === 'freethrows')
      from = hoopSpots(stage.court).freeThrow - 0.24;
    this.side = angle > 0.2 ? -1 : 1;
    stage.p(from, Math.sin(angle) * d, 0, this.goal);
    if (first)
      this.you.place(
        this.goal.x,
        stage.court.y,
        this.goal.z,
        yawTo(this.goal.toArray(), this.rim),
      );
    if (first || this.state.mode === 'shootout') this.turnToRing();
  }
  protected turnToRing() {
    const { stage, ctx } = this;
    ctx.player.teleport([this.goal.x, stage.court.y, this.goal.z]);
    ctx.player.setYaw(yawTo(this.goal.toArray(), this.rim));
    // The view has turned: what was held for the old place is over.
    this.charger.reset(ctx.input);
    this.here = 0;
    // You start out looking at the ring; the mouse moves on from there.
    const far = Math.hypot(
      this.rim[0] - this.goal.x,
      this.rim[2] - this.goal.z,
    );
    this.lift =
      Math.atan2(this.rim[1] - stage.court.y - EYES, far) - ctx.player.pitch();
  }
  protected lift = 0;
  /** How far up you look, or looked when you let go. */
  protected up(pitch = this.ctx.player.pitch()) {
    return clamp(pitch + this.lift, -1, 1.1);
  }

  private onGround(b: Ball, speed: number) {
    if (speed < 0.6) return;
    this.stage.sound('ball-bounce', b.f, {
      ball: 'basketball',
      surface: 'concrete',
      strength: clamp(speed / 8, 0.1, 1),
    });
    if (speed > 3)
      this.stage.dust.puff(
        b.f.x,
        this.stage.court.y,
        b.f.z,
        0.12,
        0x9a9184,
        0,
        0,
        this.ctx.random,
      );
    if (b.place === 'shot') this.decide(0.15);
  }

  // ------------------------------------------------------------------- shot

  /** The point you look at, over the place where the ring hangs. */
  private aimPoint(out: Vector3, yaw = this.ctx.player.yaw(), up = this.up()) {
    const { goal, rim, stage } = this;
    const d = Math.hypot(rim[0] - goal.x, rim[2] - goal.z);
    return out.set(
      goal.x - Math.sin(yaw) * d,
      stage.court.y + EYES + d * Math.tan(up),
      goal.z - Math.cos(yaw) * d,
    );
  }

  /** `late`: how long ago the ball left, within this frame. */
  private release(b: Ball, late: number) {
    const { stage, goal, you } = this;
    const { power, yaw: turned, pitch } = this.fired!;
    const up = this.up(pitch);
    // From the fingers of the stretched arm, the same at every frame rate.
    const k = you.solver.scale,
      s = Math.sin(turned),
      c = Math.cos(turned);
    b.f.place(
      goal.x - s * HAND.ahead * k + c * HAND.right * k,
      stage.court.y + HAND.up * k + HOP,
      goal.z - c * HAND.ahead * k - s * HAND.right * k,
    );
    this.aimPoint(p, turned, up);
    const yaw = Math.atan2(-(p.x - b.f.x), -(p.z - b.f.z));
    const [x, y, z] = launchVelocity(power, yaw, up);
    // Fingers leave the ball last: backspin, two turns a second.
    b.f.launch(x, y, z, Math.cos(yaw) * 13, 0, -Math.sin(yaw) * 13);
    this.steady(b.f);
    this.launched.set(b.f.vx, b.f.vy, b.f.vz);
    b.place = 'shot';
    this.fired = undefined;
    this.flight = late;
    this.made = this.touched = this.decided = false;
    this.miss = '';
    stage.sound('swing', b.f, { strength: 0.25 });
    for (let t = late; t >= STEP; t -= STEP) this.step(b);
  }

  /** A nearly good shot is made a little better: a trained hand corrects. */
  private steady(f: Flight) {
    const { rim } = this;
    plan.copy(f);
    let t = 0;
    while (t < 2.5 && !(plan.vy < 0 && plan.y < rim[1])) {
      plan.step(1 / 120);
      t += 1 / 120;
    }
    const ex = rim[0] - plan.x,
      ez = rim[2] - plan.z,
      off = Math.hypot(ex, ez);
    if (off > 0.55) return;
    const k = 0.68 / t;
    f.vx += ex * k;
    f.vz += ez * k;
  }

  /** The shot is over; the next ball comes after `soon` seconds. */
  private decide(soon: number) {
    if (this.decided) return;
    this.decided = true;
    this.settle = soon;
    recordShot(this.state, this.made, this.distance);
    if (!this.made) this.message = `Missed${this.miss && ` · ${this.miss}`}`;
    this.spot += 1;
    const { crowd } = this.stage;
    if (this.made) crowd?.react(0, !this.touched);
    else if (this.touched) crowd?.gasp();
  }

  private step(b: Ball) {
    const { f } = b;
    const { stage, rim } = this;
    const { u } = stage.court;
    before[0] = f.x;
    before[1] = f.y;
    before[2] = f.z;
    f.step(STEP);
    const high = f.y - rim[1];
    if (high > -1.2 && Math.hypot(f.x - rim[0], f.z - rim[2]) < 1.8) {
      const onRing = f.hitRing(
        rim[0],
        rim[1],
        rim[2],
        RIM_RADIUS,
        0.0095,
        0.5,
        0.35,
      );
      if (onRing > 0.25) {
        this.touched = true;
        stage.sound('basket-rim', f, { strength: clamp(onRing / 6, 0.12, 1) });
        this.flexing -= onRing * 0.32 * clamp((rim[1] - f.y) * -8, 0.2, 1);
        this.net.shake(
          rim[0],
          rim[1] - 0.2,
          rim[2],
          0.6,
          f.vx * 0.15,
          onRing * 0.3,
          f.vz * 0.15,
        );
      }
      // Board 1.8 × 1.05 m; its face is TO_BOARD behind the ring's middle.
      const a = TO_BOARD + 0.025;
      const onBoard = f.hitBox(
        rim[0] + u[0] * a,
        rim[1] + 0.375,
        rim[2] + u[1] * a,
        u[0],
        u[1],
        0.025,
        0.525,
        0.9,
        0.62,
      );
      if (onBoard > 0.25) {
        this.touched = true;
        stage.sound('basket-board', f, {
          strength: clamp(onBoard / 7, 0.15, 1),
        });
      }
      const flat = Math.hypot(f.x - rim[0], f.z - rim[2]);
      if (high < 0.06 && high > -NET_DEEP - 0.14 && flat < 0.34) {
        this.net.poke(
          f.x,
          f.y,
          f.z,
          f.spec.radius + 0.012,
          f.vx,
          f.vy,
          f.vz,
          0.55,
        );
        if (flat < RIM_RADIUS && high < 0) {
          // Strings hold the ball a little and lead it to the middle.
          const k = 1 - 5.5 * STEP;
          f.vx = f.vx * k - (f.x - rim[0]) * 26 * STEP;
          f.vz = f.vz * k - (f.z - rim[2]) * 26 * STEP;
          if (f.vy < -2.4) f.vy += 21 * STEP;
        }
      }
    }
    // The post behind the board.
    stage.p(this.rimA + 1.615, 0, 0, q);
    f.hitBar(q.x, 0, q.z, q.x, 3.4, q.z, 0.08, 0.5);
    this.fence(b);
    if (b.place !== 'shot') return;
    now[0] = f.x;
    now[1] = f.y;
    now[2] = f.z;
    if (!this.made && throughHoop(before, now, rim)) {
      this.made = true;
      this.message = this.touched ? 'Good shot!' : 'Swish!';
      stage.sound('basket-net', f, { strength: 0.8 });
      this.decide(0.5);
    } else if (!this.miss && before[1] >= rim[1] && now[1] < rim[1]) {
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

  /** The wire stops low balls; what goes over it is thrown back in. */
  private fence(b: Ball) {
    const { f } = b;
    const { stage } = this;
    const { court } = stage;
    if (b.away > 0) {
      if (within(court, f.x, f.z)) b.away = 0;
      else if (b.away < 9) {
        b.away -= STEP;
        if (b.away > 0) return;
        b.away = 9;
        stage.p(this.rimA - 2.2, this.side * 1.9, 0.2, p).toArray(target);
        solveLaunch(f, target, 1.9, v);
        f.rolling = false;
        f.launch(...v);
      }
      return;
    }
    if (f.y - court.y > FENCE) {
      if (!within(court, f.x, f.z)) b.away = 2;
      return;
    }
    const hit = f.hitFence(court.edge, FENCE, 0.4);
    if (hit > 1.2)
      stage.sound('ball-bounce', f, {
        ball: 'basketball',
        surface: 'wood',
        strength: clamp(hit / 12, 0.1, 0.6),
      });
  }

  // ----------------------------------------------------------------- people

  private people(dt: number) {
    const { stage, you, friend, ctx } = this;
    const mine = this.ball('you');
    const air = this.ball('shot') ?? this.ball('loose');
    // You: run to the spot, take the ball, bend, jump, shoot.
    const left = you.busy ? 0 : you.go(dt, this.goal.x, this.goal.z, 5.6, 18);
    if (you.busy) you.push(dt, 0, 0);
    you.face(dt, ctx.player.yaw(), 14);
    you.stand(this.charger.value > 0 && mine ? SHOT_LOW : SHOT_READY);
    if (mine && !this.pass()) this.aimPoint(you.look);
    else if (air) you.look.set(air.f.x, air.f.y, air.f.z);
    you.hop = you.motion === JUMP_SHOT ? shotHop(you.t) : 0;

    // The friend: after the loose ball, then a pass when you need one.
    const has = this.ball('friend');
    const loose = this.balls.find((b) => b.place === 'loose' && b.away === 0);
    const flying = this.pass();
    friend.look.set(you.at.x, 1.4, you.at.z);
    if (air) friend.look.set(air.f.x, air.f.y, air.f.z);
    if (loose && !has) {
      const { f } = loose;
      this.path.plan(f);
      const i = this.path.meet(friend.at.x, friend.at.z, 5.2, 1.35, 0.1);
      const x = this.path.at[i * 3]!,
        z = this.path.at[i * 3 + 2]!;
      const d = Math.hypot(f.x - friend.at.x, f.z - friend.at.z);
      const dx = x - friend.at.x,
        dz = z - friend.at.z,
        far = Math.hypot(dx, dz);
      const stop = Math.max(0, far - 0.42) / (far || 1);
      friend.go(dt, friend.at.x + dx * stop, friend.at.z + dz * stop, 5.4);
      friend.face(
        dt,
        Math.atan2(-(f.x - friend.at.x), -(f.z - friend.at.z)),
        12,
      );
      const h = f.y - stage.court.y;
      if (!friend.busy && d < 1 && h < 1.9) {
        friend.playFor(h < 0.6 ? PICK_UP : CATCH, 0.2);
        friend.aiming = true;
      }
      friend.aim.set(f.x, f.y, f.z);
      if (
        friend.busy &&
        friend.motion !== CHEST_PASS &&
        friend.untilContact <= 0 &&
        d < 1.3
      ) {
        loose.place = 'friend';
        stage.sound('ball-catch', f, { strength: 0.5 });
      }
    } else {
      // Back towards the ring, on the open side.
      stage.p(this.rimA - 1.5, this.side * 1.9, 0, p);
      const wants = !mine && !flying && has && !this.ball('shot');
      if (wants) friend.push(dt, 0, 0);
      else if (has || !air) friend.go(dt, p.x, p.z, 3.2);
      else friend.push(dt, 0, 0);
      const to = has ? you.at : friend.look;
      friend.face(
        dt,
        Math.atan2(-(to.x - friend.at.x), -(to.z - friend.at.z)),
        9,
      );
      if (wants && !friend.busy && left < 1.6) friend.play(CHEST_PASS);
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
    target[1] = stage.court.y + 1.24;
    target[2] = this.goal.z - Math.cos(yaw) * 0.36;
    const d = Math.hypot(target[0] - b.f.x, target[2] - b.f.z);
    this.wait = clamp(d / 9, 0.3, 0.75);
    solveLaunch(b.f, target, this.wait, v);
    b.f.launch(...v, 4, 0, 4);
    b.place = 'pass';
    you.look.set(b.f.x, b.f.y, b.f.z);
    stage.sound('swing', b.f, { strength: 0.2 });
  }

  /** The shot that is let go in this frame; `can`: the ball is in the hands. */
  protected aimed(can: boolean): Shot | undefined {
    return this.charger.fire(this.ctx.input, can, KEEP);
  }

  // ------------------------------------------------------------------ frame

  update(dt: number) {
    if (this.done) return;
    const { stage, you, state } = this;
    tickShooting(state, dt);
    const mine = this.ball('you');
    this.here += dt;
    if (this.fired) this.leave -= dt;
    else if (!state.over) {
      // You may hold the button while the ball is still coming.
      const near =
        Math.hypot(you.at.x - this.goal.x, you.at.z - this.goal.z) < 0.12;
      const shot = this.aimed(Boolean(mine) && near);
      if (shot) {
        this.fired = shot;
        // An early one starts when the ball is there.
        this.leave = LEAVE - Math.min(shot.ago, dt);
        you.play(JUMP_SHOT, JUMP_SHOT.contact - this.leave);
      }
    }
    const n = stage.ticker.due(dt);
    for (const b of this.balls)
      if (b.place !== 'you' && b.place !== 'friend')
        for (let i = 0; i < n; i += 1) this.step(b);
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
    if (this.done) return;

    this.people(dt);
    stage.update(dt, (this.ball('shot') ?? this.balls[0]!).f);
    const flying = this.pass();
    if (flying) {
      this.wait -= dt;
      if (this.wait <= 0) {
        flying.place = 'you';
        stage.sound('ball-catch', flying.f, { strength: 0.6 });
      }
    }
    this.hands();
    this.bend(dt);
    this.draw();
    this.film(dt);
  }

  /** Balls that are held follow the palms. */
  private hands() {
    const { you, friend } = this;
    const has = this.ball('friend');
    if (has) carry(friend, true, has.f, p);
    const mine = this.ball('you');
    if (!mine) return;
    carry(you, true, mine.f, p);
    if (!this.fired) return;
    // The right hand gets under and behind the ball as it goes up.
    const k = clamp((you.t - 0.16) / 0.2, 0, 1);
    you.palm(1, q);
    const yaw = you.yaw;
    p.lerp(
      q.set(q.x - Math.sin(yaw) * 0.05, q.y + 0.1, q.z - Math.cos(yaw) * 0.05),
      k,
    );
    mine.f.place(p.x, p.y, p.z);
    if (this.leave <= 0) this.release(mine, -this.leave);
  }

  private bend(dt: number) {
    const s = Math.min(dt, 0.05);
    this.flexing += (-this.flex * 900 - this.flexing * 14) * s;
    this.flex = clamp(this.flex + this.flexing * s, -0.09, 0.09);
    if (Math.abs(this.flex) + Math.abs(this.flexing) < 1e-4)
      this.flex = this.flexing = 0;
    this.ring.rotation.z = this.flex;
  }

  private draw() {
    const { stage } = this;
    const { y } = stage.court;
    for (let i = 0; i < 2; i += 1) {
      const { f, shown } = this.balls[i]!;
      stage.show(shown, f);
      stage.spots.put(i, f.x, y, f.z, 0.13, f.y - y, 0.5);
      const m = i ? this.friend : this.you;
      stage.spots.put(i + 2, m.at.x, y, m.at.z, 0.34, m.hop, 0.32);
    }
  }

  /** Over the right shoulder; the middle of the picture is where you aim. */
  private film(dt: number) {
    const { you, ctx, stage } = this;
    const yaw = ctx.player.yaw(),
      s = Math.sin(yaw),
      c = Math.cos(yaw);
    at.set(
      you.at.x + s * 4.3 + c * 0.95,
      you.at.y + 2.5,
      you.at.z + c * 4.3 - s * 0.95,
    );
    this.aimPoint(look);
    // The picture follows the hand at once, except on the way to a new place.
    stage.film(dt, at, look, 54, 7, 16 + 60 * clamp(this.here - 0.5, 0, 1));
  }

  protected finish() {
    const s = this.state;
    if (s.made >= 5)
      this.stage.sound('applause', this.friend.at, { strength: 0.5 });
    this.done = {
      summary:
        s.mode === 'freethrows'
          ? `${s.made} of ${s.attempts} free throws`
          : `${s.points} points (${s.made} of ${s.attempts}) in 60 seconds`,
      score: { made: s.made, attempts: s.attempts, points: s.points },
    };
  }

  hud(): MiniGameHud {
    const s = this.state;
    return {
      score:
        s.mode === 'freethrows'
          ? `${s.made} / ${s.attempts}`
          : `${s.points} pts`,
      status:
        (s.mode === 'freethrows'
          ? `Shot ${Math.min(s.attempts + 1, FREE_THROWS)} of ${FREE_THROWS}`
          : `${Math.ceil(s.clock)} s left`) +
        (this.message ? ` · ${this.message}` : ''),
      help: 'Mouse aims · hold left mouse for power, release to shoot · Esc exit',
      ...(this.charger.value > 0 ? { charge: this.charger.value } : {}),
    };
  }

  /** For tests: speed of the last shot as it left, and where things are. */
  readonly launched = new Vector3();
  get seen() {
    return {
      ready: Boolean(this.ball('you')) && !this.fired,
      spot: this.spot,
      attempts: this.state.attempts,
      made: this.state.made,
      goal: this.goal,
      rim: this.rim,
      lift: this.lift,
      message: this.message,
      air: this.ball('shot')?.f,
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.stage.dispose();
  }
}

export const basketball: MiniGameDef = {
  id: 'basketball',
  title: 'Basketball',
  modes: [
    { id: 'freethrows', label: 'Free throws (10)' },
    { id: 'shootout', label: '60-second shootout' },
  ],
  start: (ctx, mode) =>
    new Shooting(ctx, mode === 'shootout' ? 'shootout' : 'freethrows'),
};
