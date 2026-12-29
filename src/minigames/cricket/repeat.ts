import { Vector3 } from 'three';
import { Replay } from '../sports/replay';
import type { Angle, Now } from '../sports/replay';
import { clamp } from '../sports/stage';
import { Tape } from '../sports/tape';
import { reachOf } from './fields';
import type { Cricket } from './game';

// Wickets, catches and sixes once more, when one plays alone: the match is kept on
// a tape as it was drawn and shown slowly from two places. A room of friends still
// plays the same ball again (`Cricket.replay`), and so do the unit tests.

/** A long hit is in the air for five seconds. */
const LONG = 7;
/** The tape goes on for a moment after the ball is dead (s). */
const AFTER = 0.8;

const p = new Vector3();

/** CAUGHT! → Caught */
const plain = (word: string) =>
  word.charAt(0) + word.slice(1).toLowerCase().replace(/!$/, '');

/**
 * A ball high in the air stands in the upper part of the picture, so that the
 * ground stays below it: nobody looks into an empty sky.
 */
function low(at: Vector3, look: Vector3, fov: number) {
  const far = Math.hypot(look.x - at.x, look.z - at.z);
  const up = Math.atan2(look.y - at.y, far);
  const less = Math.max(Math.min(up, 0), up - (fov * 0.36 * Math.PI) / 180);
  look.y = at.y + far * Math.tan(less);
}

export class Repeats {
  private readonly tape: Tape;
  private readonly replay: Replay;
  /** The clock of the tape when this ball left the hand, and when it was dead. */
  private zero = 0;
  private end = Infinity;
  private ball = 0;

  /** Only for one player with a screen. */
  static for(g: Cricket): Repeats | undefined {
    return g.ctx.renderer && !g.ctx.cast ? new Repeats(g) : undefined;
  }
  private constructor(private readonly g: Cricket) {
    const { stage, shown, sticks } = g;
    this.tape = new Tape(
      { people: () => stage.athletes, things: [shown, ...sticks] },
      LONG,
    );
    this.replay = new Replay(this.tape, stage, shown);
  }

  /** After the picture of the match has been made. */
  record(dt: number) {
    const { phase, clock, balls } = this.g;
    const { tape } = this;
    if (balls !== this.ball) {
      this.ball = balls;
      this.end = Infinity;
      tape.clear();
    }
    if (phase === 'result') this.end = Math.min(this.end, tape.now);
    else if (phase !== 'play' && (phase !== 'runup' || clock < -0.8)) return;
    if (tape.now - this.end > AFTER) return;
    tape.record(dt);
    if (phase !== 'result') this.zero = tape.now - clock;
  }

  /** The wicket or the six that was just counted; false when there is no replay. */
  begin(): boolean {
    const { play, last } = this.g;
    const angles = this.angles();
    const hit = this.zero + play.hitAt;
    const at = this.tape.thingAt(hit, 0, new Vector3());
    const { stage } = this.g;
    return this.replay.begin(plain(last?.word ?? ''), angles, {
      cues: Number.isFinite(play.hitAt)
        ? [
            {
              at: hit,
              play: () => stage.sound('cricket-bat', at, { strength: 0.7 }),
            },
          ]
        : [],
    });
  }

  /** In every picture before the match; `over`: go on to the next ball. */
  update(dt: number): Now {
    const { stage, shown, streak, phase } = this.g;
    // The match was begun anew in the pause menu.
    if (phase !== 'result' && phase !== 'replay') this.replay.stop();
    if (this.replay.shows) stage.update(dt, shown.position);
    const now = this.replay.update(dt);
    if (now !== 'shows') return now;
    streak.clear();
    const { x, y, z } = shown.position;
    const floor = stage.court.y;
    stage.spots.put(0, x, floor, z, 0.06, y - floor, 0.55);
    let n = 1;
    for (const m of stage.athletes)
      if (m.root.visible && n < 14)
        stage.spots.put(
          n++,
          m.root.position.x,
          floor,
          m.root.position.z,
          0.34,
          0,
          0.32,
        );
    return now;
  }
  get skipped() {
    return this.replay.skipped;
  }

  private angles(): Angle[] {
    const { tape, zero, end } = this;
    const { play, ground, stage } = this.g;
    const { half } = ground;
    const { done, plan } = play;
    const bat = zero + (Number.isFinite(play.hitAt) ? play.hitAt : plan.bat);
    /** A place on the ground, looking at one place or along with the ball. */
    const from = (
      a: number,
      b: number,
      h: number,
      to: readonly [number, number, number],
      fov: number,
      follow = 0,
    ): Angle['view'] => {
      const eye = stage.p(a, b, h),
        still = stage.p(...to);
      return (at, look, t, share) => {
        at.copy(eye);
        at.y += 0.15 * share;
        look.copy(still);
        if (follow) look.lerp(tape.thingAt(t, 0, p), follow);
        look.y = Math.max(look.y, stage.court.y + 0.35);
        return fov - 3 * share;
      };
    };
    const out = done?.out;
    if (out === 'bowled' || out === 'lbw') {
      const hit = zero + (out === 'bowled' ? plan.stumps : plan.bat);
      const slow = { at: hit + 0.05, speed: 0.16, round: 0.3 };
      return [
        {
          from: hit - 0.75,
          to: hit + 0.45,
          speed: 0.6,
          slow,
          view: from(half - 5.2, 1.5, 0.95, [half, 0, 0.55], 32),
        },
        {
          from: hit - 0.3,
          to: hit + 0.7,
          speed: 0.45,
          slow,
          view: from(half + 0.4, -3.1, 0.5, [half - 0.25, 0, 0.45], 42),
        },
      ];
    }
    if (out === 'runout') {
      const side = stage.a(...flat(tape.thingAt(end, 0, p))) > 0 ? 1 : -1;
      const slow = { at: end, speed: 0.18, round: 0.35 };
      return [
        {
          from: end - 1.3,
          to: end + 0.35,
          speed: 0.6,
          slow,
          view: from(
            side * (half - 1),
            5.6,
            1.2,
            [side * (half - 1), 0, 0.6],
            40,
          ),
        },
        {
          from: end - 0.5,
          to: end + 0.6,
          speed: 0.45,
          slow,
          view: from(side * (half - 4.6), -1.7, 0.8, [side * half, 0, 0.5], 34),
        },
      ];
    }
    // At the bat: the stroke, and the ball that leaves it.
    const first: Angle = {
      from: bat - 0.6,
      to: Math.min(bat + 0.6, end + 0.2),
      speed: 0.6,
      slow: { at: bat, speed: 0.16, round: 0.24 },
      view: (at, look, t) => {
        stage.p(half - 6.2, 4.2, 1.35, at);
        stage.p(half - 1.2, 0, 1, look);
        const k = Math.max(0, Math.min(1, (t - bat) / 0.5));
        look.lerp(tape.thingAt(t, 0, p), 0.8 * k * k);
        look.y = Math.max(look.y, stage.court.y + 0.5);
        low(at, look, 40 + 6 * k);
        return 40 + 6 * k;
      },
    };
    const goal = tape.thingAt(end, 0, new Vector3());
    const a = stage.a(goal.x, goal.z),
      b = stage.b(goal.x, goal.z);
    const far = Math.hypot(a - ground.crease, b) || 1;
    const ca = (a - ground.crease) / far,
      cb = b / far;
    // Nearer the middle of the ground nothing stands in the way.
    const side = cb > 0 ? 1 : -1;
    if (out === 'caught') {
      const near = far < 4;
      const [x, z] = near
        ? [a - 3.4, b + 3]
        : [a - ca * 4.4 + cb * side * 2.2, b - cb * 4.4 - ca * side * 2.2];
      const eye = stage.p(x, z, near ? 1.15 : 1.5);
      return [
        first,
        {
          from: end - (near ? 0.45 : 0.95),
          to: end + 0.75,
          speed: near ? 0.4 : 0.7,
          slow: { at: end, speed: 0.18, round: 0.35 },
          view: (at, look, t, share) => {
            at.copy(eye);
            tape.thingAt(t, 0, look);
            // He is in the picture, and the ball comes down into it.
            look.lerp(goal, 0.6 + 0.2 * share);
            look.y = clamp(look.y, stage.court.y + 0.7, stage.court.y + 1.7);
            return 50 - 8 * share;
          },
        },
      ];
    }
    // A six: from the rope, where it comes down over our heads.
    const reach = reachOf(ground, play.stroke?.angle ?? 0);
    const d = Math.min(far, reach) - 4.5;
    const eye = stage.p(
      ground.crease + ca * d + cb * side * 6,
      cb * d - ca * side * 6,
      1.3,
    );
    const middle = stage.p(ground.crease, 0, 3);
    return [
      first,
      {
        from: end - 1.7,
        to: end + 0.5,
        speed: 0.75,
        slow: { at: end, speed: 0.35, round: 0.5 },
        view: (at, look, t, share) => {
          at.copy(eye);
          tape.thingAt(t, 0, look).lerp(middle, 0.18 * (1 - share));
          look.y = Math.max(look.y, stage.court.y + 0.6);
          low(at, look, 54);
          return 54;
        },
      },
    ];
  }

  dispose() {
    this.replay.dispose();
  }
}
const flat = (v: Vector3): [number, number] => [v.x, v.z];
