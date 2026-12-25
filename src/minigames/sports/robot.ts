import { Group, PerspectiveCamera } from 'three';
import { InputState, MAX_FRAME } from '../../systems/input-map';
import type { Look } from '../../systems/input-map';
import { DEFAULT_PLAYER, speedOf } from '../../systems/player-controller';
import type { MoveInput, Vec3 } from '../../systems/player-controller';
import { rng } from '../../systems/npc';
import type {
  MiniGameContext,
  MiniGameResult,
  PlayerHandle,
  Session,
} from '../types';
import type { Venue } from '../venue';

// A player for tests: it plays a sports game through the same keys and mouse
// as a person, on a clock of its own, with a reaction time and with errors.
// Frames come at any rate, even or uneven, and never change what it means to
// do. So a test can ask whether a game is fair and the same on every laptop.

export interface RobotOptions {
  /** Same seed, same errors, at every frame rate. */
  seed?: number;
  /** Pictures per second: one number, or uneven between two. */
  fps?: number | readonly [slowest: number, fastest: number];
  /** Seconds until it acts on something new. */
  reaction?: number;
  /** Spread (standard deviation) of the moment of a click (s). */
  timing?: number;
  /** Spread of the direction it looks or aims (radians). */
  aim?: number;
  /** Who walks; left out: a point on a flat floor without walls. */
  body?: RobotBody;
}

/** `PlayerController` is one; so is the plain point. */
export interface RobotBody {
  feet(): Vec3;
  teleport(feet: Vec3): void;
  step(dt: number, input: MoveInput): void;
  readonly collider?: PlayerHandle['collider'];
}

/** What to do now; called before every frame with what the last one showed. */
export type Brain<S extends Session> = (robot: Robot, session: S) => void;

export interface Played {
  result: MiniGameResult | undefined;
  /** Seconds of game time. */
  seconds: number;
  frames: number;
}

/** A person cannot be further off than this many spreads. */
const FAR = 2.5;
/** Fixed steps of the walking body, as in the game (s). */
const STEP = 1 / 60;

class Point implements RobotBody {
  private at: Vec3 = [0, 0, 0];
  feet(): Vec3 {
    return [...this.at];
  }
  teleport(feet: Vec3) {
    this.at = [...feet];
  }
  step(dt: number, { forward, right, sprint, yaw, pace }: MoveInput) {
    const length = Math.hypot(forward, right);
    if (!length) return;
    const way = (speedOf(DEFAULT_PLAYER, sprint, pace) * dt) / length;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    this.at[0] += (-sin * forward + cos * right) * way;
    this.at[2] += (-cos * forward - sin * right) * way;
  }
}

interface Plan {
  at: number;
  /** Order of planning, for two things at the same moment. */
  n: number;
  run: (stamp: number) => void;
}

export class Robot {
  readonly input = new InputState();
  readonly reaction: number;
  readonly body: RobotBody;
  /** Seconds since the start; a press planned for `now + 0.3` comes then. */
  now = 0;
  frames = 0;
  private readonly timing: number;
  private readonly spread: number;
  private readonly fps: number | readonly [number, number];
  /** Errors and frames are drawn apart: other frames, same errors. */
  private readonly random: () => number;
  private readonly uneven: () => number;
  private readonly view: Look = { yaw: 0, pitch: 0 };
  private readonly plans: Plan[] = [];
  private planned = 0;
  private readonly known = new Map<string, unknown>();
  private readonly walking = new Set<string>();
  private left = 0;

  constructor(options: RobotOptions = {}) {
    const seed = options.seed ?? 1;
    this.random = rng(seed);
    this.uneven = rng(seed + 7919);
    this.fps = options.fps ?? 60;
    this.reaction = options.reaction ?? 0.22;
    this.timing = options.timing ?? 0;
    this.spread = options.aim ?? 0;
    this.body = options.body ?? new Point();
    this.input.setContext('minigame');
  }

  /** The hands and eyes for a game's context. */
  readonly player: PlayerHandle = {
    feet: () => this.body.feet(),
    teleport: (feet) => this.body.teleport(feet),
    yaw: () => this.view.yaw,
    pitch: () => this.view.pitch,
    setYaw: (yaw) => {
      this.view.yaw = yaw;
      this.view.pitch = 0;
    },
    action: () => {},
    collider: undefined as never,
  };

  /** A context to start a game with; `more` brings physics, data and so on. */
  context(
    venue: Venue,
    more: Partial<MiniGameContext> & { seed?: number } = {},
  ): MiniGameContext {
    const { seed = 1, ...rest } = more;
    const { collider } = this.body;
    return {
      R: undefined as never,
      world: undefined as never,
      scene: new Group(),
      camera: new PerspectiveCamera(75, 16 / 9, 0.1, 400),
      input: this.input,
      player: collider ? { ...this.player, collider } : this.player,
      venue,
      random: rng(seed),
      listen: () => {},
      data: undefined,
      focus: () => undefined,
      shelves: [],
      ...rest,
    };
  }

  // ------------------------------------------------------------------ errors

  /** Bell-shaped, 0 in the middle. */
  private bell(spread: number): number {
    const u = Math.max(1e-9, this.random()),
      w = this.random();
    const x = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * w);
    return Math.max(-FAR, Math.min(FAR, x)) * spread;
  }
  /** Error of one click (s). */
  late(): number {
    return this.bell(this.timing);
  }
  /** Error of one aim (radians), for games that keep their own aim. */
  miss(): number {
    return this.bell(this.spread);
  }

  /**
   * Runs `act` once for every new `value` under this name: one decision for
   * each ball. Errors are then drawn once per ball at every frame rate.
   */
  once(name: string, value: unknown, act: () => void): void {
    if (this.known.has(name) && this.known.get(name) === value) return;
    this.known.set(name, value);
    act();
  }

  // ----------------------------------------------------------------- actions

  private plan(at: number, run: Plan['run']) {
    this.plans.push({ at, n: (this.planned += 1), run });
  }

  /**
   * Clicks at the moment `due` (on `now`) plus its own error, and holds for
   * `hold` seconds. Never earlier than its reaction time from now. Returns the
   * moment it will really click.
   */
  press(due: number, code = 'Mouse0', hold = 0.06): number {
    const at = Math.max(this.now + this.reaction, due + this.late());
    this.plan(at, (stamp) => this.input.down(code, stamp, this.view));
    this.plan(at + hold, (stamp) => this.input.up(code, stamp, this.view));
    return at;
  }

  /** Holds a button from `due` on and lets go after `hold` seconds plus its error. */
  charge(due: number, hold: number, code = 'Mouse0'): number {
    const at = Math.max(this.now + this.reaction, due);
    const end = at + Math.max(0.01, hold + this.late());
    this.plan(at, (stamp) => this.input.down(code, stamp, this.view));
    this.plan(end, (stamp) => this.input.up(code, stamp, this.view));
    return end;
  }

  /** Turns the view after its reaction time, with its own error. */
  look(yaw: number, pitch = 0): void {
    const y = yaw + this.miss(),
      p = pitch + this.miss();
    this.plan(this.now + this.reaction, () => {
      this.view.yaw = y;
      this.view.pitch = p;
    });
  }

  /** Runs with W A S D and Shift from now on; nothing stops it. */
  walk(forward = 0, right = 0, sprint = false): void {
    this.key('KeyW', forward > 0);
    this.key('KeyS', forward < 0);
    this.key('KeyD', right > 0);
    this.key('KeyA', right < 0);
    this.key('ShiftLeft', sprint);
  }
  private key(code: string, down: boolean) {
    if (down === this.walking.has(code)) return;
    const stamp = this.now * 1000;
    if (down) {
      this.walking.add(code);
      this.input.down(code, stamp, this.view);
    } else {
      this.walking.delete(code);
      this.input.up(code, stamp, this.view);
    }
  }

  // ------------------------------------------------------------------- clock

  private length(): number {
    const { fps } = this;
    if (typeof fps === 'number') return 1 / fps;
    const [slow, fast] = fps;
    return 1 / (slow + (fast - slow) * this.uneven());
  }

  /** One picture: what was planned happens on time, then the game goes on. */
  frame(session: Session): number {
    const dt = Math.min(MAX_FRAME, this.length());
    const end = this.now + dt;
    this.plans.sort((a, b) => a.at - b.at || a.n - b.n);
    while (this.plans.length && this.plans[0]!.at <= end) {
      const { at, run } = this.plans.shift()!;
      run(at * 1000);
    }
    this.now = end;
    this.frames += 1;
    this.input.frame(end * 1000, dt, this.view);
    // As PlayerRig: the body goes in fixed steps before the game looks.
    this.left += dt;
    const free = session.freeMovement;
    const { forward, right } = this.input.axes();
    for (; this.left >= STEP - 1e-9; this.left -= STEP)
      if (free)
        this.body.step(STEP, {
          forward,
          right,
          sprint: this.input.isHeld('sprint'),
          jump: false,
          yaw: this.view.yaw,
          pace: session.pace,
        });
    session.update(dt);
    return dt;
  }

  /** Plays until the game is over or `seconds` have gone by. */
  play<S extends Session>(
    session: S,
    brain: Brain<S>,
    seconds = 600,
    each?: (session: S) => void,
  ): Played {
    const from = this.now,
      before = this.frames;
    while (!session.result() && this.now - from < seconds) {
      brain(this, session);
      this.frame(session);
      each?.(session);
    }
    return {
      result: session.result(),
      seconds: this.now - from,
      frames: this.frames - before,
    };
  }
}
