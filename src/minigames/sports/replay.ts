import { Vector3 } from 'three';
import type { Object3D } from 'three';
import { z } from 'zod';
import { readKept, writeKept } from '../../systems/keep';
import { ReplayScreen } from './replay-screen';
import type { Stage } from './stage';
import { clamp } from './stage';
import type { Tape } from './tape';

// A great moment once more: slowly, from one or two good places, with soft cuts.
// Any key ends it at once, F keeps a picture in the phone, O switches replays off
// (the pause menu of the match switches them on again).
//
//   const tape = new Tape({ people: () => players, things: [ball], nets });
//   const replay = new Replay(tape, stage, ball);
//   …in every picture of the match, after the bodies:  tape.record(dt);
//   …when it is worth it:                              replay.begin(title, angles);
//   …then in every picture, before the match itself:
//     const now = replay.update(dt);
//     if (now === 'shows') return;        // the picture belongs to the replay
//     if (now === 'over') nextBall();     // 'covers' and 'off': the match goes on
//
// A ROOM OF FRIENDS shows it to all like this: everybody records the match as he
// sees it himself (a tape is never sent). The one who leads the match sends one
// message with the moment, `{ k: 'replay', what: 'goal', by, at }`, where `at` is
// the time of the room; every computer turns that into the clock of its own tape
// (`tape.now - (roomNow - at)`), makes the same angles from it and calls `begin`
// with `{ shared: true }`. Then no key ends it for one alone; its length is known
// before (`lengthOf(angles)`), so the leader waits exactly that long before the
// kick-off, and whoever is late jumps out with `stop()` when the match goes on. A
// skip for all is one more message, sent when everybody has pressed a key.

export interface Angle {
  /** The part of the tape (its own clock, s). */
  from: number;
  to: number;
  /** Share of the normal speed, and the moment at which it is slower still. */
  speed: number;
  slow?: { at: number; speed: number; round: number } | undefined;
  /** Puts the camera; `t` is the moment shown, `share` runs from 0 to 1. Returns the lens (degrees). */
  view: (at: Vector3, look: Vector3, t: number, share: number) => number;
}
/** A sound at a moment of the tape. */
export interface Cue {
  at: number;
  play: () => void;
}
export interface Options {
  cues?: readonly Cue[];
  /** With friends: nobody ends it for himself. */
  shared?: boolean;
}

/** `covers`: the band slides over the match, which still goes on below it. */
export type Now = 'off' | 'covers' | 'shows' | 'over';

/** The band covers the picture after so long (s). */
export const COVER = 0.24;
/** A key from the match before is no answer to the replay (s). */
const DEAF = 0.25;
/** The picture stands still while it is photographed (s). */
const STILL = 0.6;
/** Less than this is not worth a look (s). */
const LEAST = 0.7;

const NAME = 'replays';
/** Does this player want to see replays? */
export const replaysOn = (): boolean => readKept(NAME, z.boolean(), true);
export const setReplays = (on: boolean): void => void writeKept(NAME, on);
/** The row of a pause menu. */
export const replayPick = (after: () => void): [string, () => void] => [
  `Replays: ${replaysOn() ? 'On' : 'Off'}`,
  () => {
    setReplays(!replaysOn());
    after();
  },
];

/** How fast the tape runs at this moment. */
export function paceAt(a: Pick<Angle, 'speed' | 'slow'>, t: number): number {
  const { speed, slow } = a;
  if (!slow) return speed;
  const k = clamp(1 - Math.abs(t - slow.at) / slow.round, 0, 1);
  return speed + (slow.speed - speed) * k * k * (3 - 2 * k);
}
/** Real seconds of these angles, without the bands. */
export function lengthOf(
  angles: readonly Pick<Angle, 'from' | 'to' | 'speed' | 'slow'>[],
): number {
  let sum = 0;
  for (const a of angles)
    for (let t = a.from; t < a.to; sum += 1 / 60) t += paceAt(a, t) / 60;
  return sum;
}

const eye = new Vector3(),
  look = new Vector3();

export class Replay {
  private state: 'off' | 'covers' | 'shows' | 'leaves' = 'off';
  private angles: readonly Angle[] = [];
  private cues: readonly Cue[] = [];
  private shared = false;
  private n = 0;
  /** The moment of the tape that is shown. */
  private t = 0;
  private since = 0;
  private still = 0;
  private whole = 1;
  private gone = 0;
  private fov = 40;
  private readonly screen: ReplayScreen;
  /** It was ended with a key. */
  skipped = false;
  /** With friends: a key was pressed here; it ends when all have (`finish`). */
  wants = false;
  private ends = false;

  constructor(
    readonly tape: Tape,
    private readonly stage: Stage,
    private readonly ball: Object3D,
  ) {
    this.screen = new ReplayScreen(stage.ctx.renderer?.domElement);
  }

  /** The picture belongs to the replay. */
  get shows() {
    return this.state === 'shows' || this.state === 'leaves';
  }
  /** Where the camera is, for things that stand in its way. */
  get eye(): Vector3 {
    return eye;
  }

  /**
   * False when there is nothing to see or the player does not want it. Calling it
   * again while it runs changes nothing.
   */
  begin(
    title: string,
    angles: readonly Angle[],
    { cues = [], shared = false }: Options = {},
  ): boolean {
    if (this.state !== 'off') return true;
    // Friends see it together, also who has switched it off for himself.
    if (!shared && !replaysOn()) return false;
    const { from, to } = this.tape;
    const seen = angles
      .map((a) => ({
        ...a,
        from: Math.max(a.from, from),
        to: Math.min(a.to, to),
      }))
      .filter((a) => a.to - a.from > LEAST / 2);
    if (seen.reduce((sum, a) => sum + a.to - a.from, 0) < LEAST) return false;
    this.angles = seen;
    this.cues = cues;
    this.shared = shared;
    this.state = 'covers';
    this.since = this.gone = this.still = 0;
    this.whole = lengthOf(seen);
    this.skipped = this.wants = this.ends = false;
    this.screen.open(title, shared);
    this.screen.band();
    return true;
  }

  /** `skip`: the match itself has heard a key. */
  update(dt: number, skip = false): Now {
    const { state, screen } = this;
    if (state === 'off') return 'off';
    this.since += dt;
    if (state === 'covers') {
      if (this.since < COVER) return 'covers';
      this.tape.hold();
      this.state = 'shows';
      this.since = 0;
      this.cut(0);
      screen.ready();
      this.picture(0);
      return 'shows';
    }
    if (this.ends) return this.end(true);
    const key = screen.key();
    if (key === 'photo') {
      this.still = STILL;
      screen.photo(this.stage.ctx.camera);
    } else if (key === 'off' && !this.shared) {
      setReplays(false);
      return this.end(true);
    } else if ((key || skip) && this.since + this.gone > DEAF) {
      if (!this.shared) return this.end(true);
      if (!this.wants) screen.waits();
      this.wants = true;
    }
    if (state === 'leaves' && this.since >= COVER) return this.end(false);
    if (this.still > 0) {
      this.still -= dt;
      this.film();
      return 'shows';
    }
    this.gone += dt;
    this.picture(dt);
    return 'shows';
  }

  /** Everybody has pressed a key: it ends with the next picture. */
  finish() {
    this.ends = true;
  }
  /** Ends at once, for example because the others play again. */
  stop() {
    if (this.state === 'off') return;
    if (this.shows) this.tape.release();
    this.state = 'off';
    this.screen.close(true);
  }
  private end(skipped: boolean): 'over' {
    this.skipped = skipped;
    this.tape.release();
    this.state = 'off';
    this.screen.close(skipped);
    return 'over';
  }

  private cut(n: number) {
    this.n = n;
    this.t = this.angles[n]!.from;
  }
  /** The next picture of the tape. */
  private picture(dt: number) {
    const a = this.angles[this.n]!;
    const was = this.t;
    this.t = Math.min(a.to, was + dt * paceAt(a, was));
    for (const c of this.cues) if (c.at > was && c.at <= this.t) c.play();
    this.tape.show(this.t);
    this.fov = a.view(eye, look, this.t, (this.t - a.from) / (a.to - a.from));
    this.film();
    this.screen.share(this.gone / this.whole);
    if (this.t < a.to || this.state === 'leaves') return;
    if (this.angles[this.n + 1]) {
      // The last picture of this place fades over the first of the next one.
      this.screen.melt();
      this.cut(this.n + 1);
    } else {
      this.state = 'leaves';
      this.since = 0;
      this.screen.band();
    }
  }
  private film() {
    const { stage, ball } = this;
    // At once: the places themselves already move softly.
    stage.film(10, eye, look, this.fov, 1e3);
    stage.readable(ball, 7, 2);
  }

  dispose() {
    this.screen.dispose();
  }
}
