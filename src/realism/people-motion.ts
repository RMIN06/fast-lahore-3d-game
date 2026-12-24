import { mixClip } from './people-clips';
import type { Clip, ClipName, ClipSet, PoseBuffer } from './people-clips';
import {
  isFolded,
  isUpright,
  joiningFrame,
  maySit,
  prayerFrame,
  waitingFrame,
} from './people-prayer';
import type { AnimState } from '../systems/character';

// Which clip plays when, with smooth cross-fades. Gaits advance by the distance
// really covered, so a planted foot stays where it is at any speed. Pure logic,
// nothing is allocated after construction.

/** What someone does while standing or sitting still. */
export type Activity = 'none' | 'talk' | 'phone' | 'pray';

export interface MotionInput {
  state: AnimState;
  /** Ground covered since the last call (m). */
  distance: number;
  dt: number;
  activity?: Activity;
  /** Turning on the spot (rad/s). */
  turning?: number;
  /** Praying: seconds since the group began, and how long it prays. */
  prayed?: number;
  prayer?: number;
}

const FADE: Partial<Record<Clip['name'], number>> = {
  JumpAir: 0.12,
  JumpLand: 0.08,
  Kick: 0.08,
  Swing: 0.1,
  SitDown: 0.25,
  StandUp: 0.2,
  Turn: 0.2,
  Phone: 0.6,
  Talk: 0.5,
  SitTalk: 0.5,
  Pray: 1.2,
};
/** Folded hands come down slowly, also at the first step (s). */
const FADE_PRAYED = 0.6;
/** The clock of a prayer may differ this much from the real one before it counts as changed (s). */
const PRAYER_JUMP = 1.5;
const IDLES: readonly ClipName[] = ['Idle', 'IdleShift', 'Idle', 'IdleLook'];
const LAYERS = 4;
/** Where a gait starts from standing: legs passing each other. */
const FIRST_STEP = 0.2;
/** Fastest change of pace shown (m/s per second). */
const PICK_UP = 9;
/** Slower than this on the spot does not need steps (rad/s). */
const TURN_FROM = 1.1;

interface Layer {
  clip: Clip;
  gait: boolean;
  time: number;
  weight: number;
  fade: number;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const between = (x: number, a: number, b: number) =>
  Math.min(Math.max((x - a) / (b - a), 0), 1);

export class PersonMotion {
  /** Gait cycle 0..1; the left foot is furthest forward at 0. */
  phase = FIRST_STEP;
  /** How much of the current picture is the phone clip (the phone is shown with it). */
  phone = 0;
  private readonly layers: Layer[];
  private count = 1;
  private speed = 0;
  private idle: number;
  private started = false;
  private air = 0;
  /** In step with the group; someone late waits, standing, for its next round. */
  private joined = false;
  /** Seconds since they came too late, for raising the hands by themselves. */
  private late = 0;
  private prayed = 0;
  /** Seconds since someone early sat down on the mat; nothing while standing. */
  private rested: number | undefined;

  constructor(
    private readonly set: ClipSet,
    /** Leg length relative to the reference body. */
    private readonly scale: number,
    /** 0..1, so that a crowd does not breathe in step. */
    private readonly seed: number,
    /** The prayer of this body; people without one just stand. */
    private readonly prayer?: () => Clip,
  ) {
    this.idle = Math.floor(seed * 97) % IDLES.length;
    const clip = set.clips[IDLES[this.idle]!];
    this.layers = Array.from({ length: LAYERS }, () => ({
      clip,
      gait: false,
      time: seed * clip.duration,
      weight: 1,
      fade: 0.2,
    }));
  }

  /** Name of the clip on top (for the dev page and tests). */
  get clip(): Clip['name'] {
    return this.layers[this.count - 1]!.clip.name;
  }

  private play(name: ClipName, gait = false, time = 0): void {
    const top = this.layers[this.count - 1]!;
    if (gait ? top.gait : top.clip.name === name && !top.gait) return;
    this.show(this.set.clips[name], gait, time);
  }

  /** Fade over to a clip. */
  private show(clip: Clip, gait: boolean, time: number): void {
    const after = this.clip;
    if (this.count === LAYERS) {
      const first = this.layers[0]!;
      for (let i = 1; i < LAYERS; i += 1) this.layers[i - 1] = this.layers[i]!;
      this.layers[LAYERS - 1] = first;
      this.layers[0]!.weight = 1;
      this.count -= 1;
    }
    const layer = this.layers[this.count]!;
    layer.clip = clip;
    layer.gait = gait;
    layer.time = time;
    layer.weight = 0;
    layer.fade = gait ? 0.22 : (FADE[clip.name] ?? 0.32);
    if (after === 'Pray') layer.fade = Math.max(layer.fade, FADE_PRAYED);
    this.count += 1;
  }

  /** Follow the group's prayer; false for someone who cannot. */
  private pray(input: MotionInput): boolean {
    const clip = this.prayer?.();
    if (!clip) return false;
    // Nobody moves at exactly the same moment as the others.
    const prayed = (input.prayed ?? 0) - this.seed * 0.5;
    let frame = prayerFrame(prayed, input.prayer ?? 0);
    const jumped = Math.abs(prayed - this.prayed - input.dt) > PRAYER_JUMP;
    this.prayed = prayed;
    const on = this.clip === 'Pray';
    if (!on || (jumped && this.joined)) {
      // Whoever comes while the others already stand with folded hands raises
      // the hands as well, before falling in.
      this.joined =
        !this.started || (isUpright(frame) && (on || !isFolded(frame)));
      this.late = 0;
      this.show(clip, false, 0);
    } else if (!this.joined) {
      this.late += input.dt;
      this.joined = isFolded(frame) && isFolded(joiningFrame(this.late));
    }
    if (prayed < 0) {
      // Already sitting when first seen, or down once the hands are folded.
      if (!on)
        this.rested = maySit(-prayed) ? (this.started ? -1.2 : 60) : undefined;
      if (this.rested !== undefined) {
        this.rested += input.dt;
        frame = waitingFrame(this.rested, -prayed);
      }
    } else this.rested = undefined;
    this.layers[this.count - 1]!.time = this.joined
      ? frame
      : joiningFrame(this.late);
    return true;
  }

  /** Restarts a one-shot even if it is already on top. */
  private finished(top: Layer): boolean {
    return (
      !top.gait && !top.clip.loop && top.time >= top.clip.duration - top.fade
    );
  }

  private choose(input: MotionInput): void {
    const top = this.layers[this.count - 1]!;
    const name = top.gait ? 'Walk' : top.clip.name;
    const seated =
      name === 'SitDown' || name === 'SitIdle' || name === 'SitTalk';
    switch (input.state) {
      case 'walk':
      case 'run':
        if (!top.gait) this.phase = FIRST_STEP;
        this.play('Walk', true);
        return;
      case 'jump':
        this.play('JumpAir');
        return;
      case 'kick':
        this.play('Kick');
        return;
      case 'swing':
        this.play('Swing');
        return;
      case 'sit':
        if (!seated) this.play('SitDown');
        else if (name !== 'SitDown' || this.finished(top))
          this.play(
            input.activity === 'talk' ? 'SitTalk' : 'SitIdle',
            false,
            name === 'SitDown' ? 0 : this.seed * 4,
          );
        return;
      default:
    }
    if (seated) {
      this.play('StandUp');
      return;
    }
    if (name === 'JumpAir' && this.air > 0.25) {
      this.play('JumpLand');
      return;
    }
    if (
      (name === 'StandUp' ||
        name === 'JumpLand' ||
        name === 'Kick' ||
        name === 'Swing') &&
      !this.finished(top)
    )
      return;
    if (Math.abs(input.turning ?? 0) > TURN_FROM) {
      this.play('Turn');
      return;
    }
    if (input.activity === 'pray' && this.pray(input)) return;
    // Finish a step before the feet come to rest again.
    if (name === 'Turn' && top.time % (top.clip.duration / 2) > 0.12) return;
    if (input.activity === 'talk') {
      this.play('Talk', false, this.seed * 5);
      return;
    }
    if (input.activity === 'phone') {
      this.play('Phone', false, this.seed * 8);
      return;
    }
    const idling = name !== 'Pray' && IDLES.includes(name);
    if (!idling) this.play(IDLES[this.idle]!, false, this.seed * 7);
    else if (top.time >= top.clip.duration) {
      top.time -= top.clip.duration;
      this.idle = (this.idle + 1) % IDLES.length;
      this.play(IDLES[this.idle]!);
    }
  }

  /** Move on by `input.dt` seconds. */
  update(input: MotionInput): void {
    const { dt, distance } = input;
    if (dt > 0) {
      // Arms and legs need a moment to change from walking to running.
      const change = (distance / dt - this.speed) * Math.min(1, dt * 9);
      const most = PICK_UP * dt;
      this.speed += Math.min(Math.max(change, -most), most);
    }
    this.air = input.state === 'jump' ? this.air + dt : this.air;
    this.choose(input);
    if (input.state !== 'jump') this.air = 0;
    if (!this.started) {
      // Someone who is already sitting when first seen did not just sit down.
      this.started = true;
      const top = this.layers[this.count - 1]!;
      if (input.state === 'sit') {
        top.clip =
          this.set.clips[input.activity === 'talk' ? 'SitTalk' : 'SitIdle'];
        top.time = this.seed * top.clip.duration;
      }
      top.weight = 1;
    }
    let lowest = 0;
    this.phone = 0;
    for (let i = 0; i < this.count; i += 1) {
      const layer = this.layers[i]!;
      // A prayer follows the clock of its group, not its own.
      if (layer.clip.name !== 'Pray') layer.time += dt;
      if (i > 0 || layer.weight < 1)
        layer.weight = Math.min(1, layer.weight + dt / layer.fade);
      if (layer.weight >= 1) lowest = i;
      const k = smooth(layer.weight);
      this.phone +=
        ((layer.clip.name === 'Phone' && !layer.gait ? 1 : 0) - this.phone) * k;
    }
    if (lowest > 0) {
      // Everything under a fully shown layer is hidden: reuse those slots.
      for (let i = lowest; i < this.count; i += 1) {
        const a = this.layers[i - lowest]!;
        this.layers[i - lowest] = this.layers[i]!;
        this.layers[i] = a;
      }
      this.count -= lowest;
    }
    this.phase += distance / this.stride();
    this.phase -= Math.floor(this.phase);
  }

  /** Share of jog and run in the current gait. */
  private jog(): number {
    const { Walk, Jog } = this.set.clips;
    return between(
      this.speed / this.scale,
      Walk.speed * 1.75,
      Jog.speed * 0.98,
    );
  }
  private run(): number {
    const { Jog, Run } = this.set.clips;
    return between(this.speed / this.scale, Jog.speed, Run.speed);
  }

  /** Ground covered by one full cycle (m) at the current speed. */
  stride(): number {
    const { Walk, Jog, Run } = this.set.clips;
    const walk = Walk.speed * Walk.duration;
    const jog = Jog.speed * Jog.duration;
    const run = Run.speed * Run.duration;
    const fast = jog + (run - jog) * this.run();
    return (walk + (fast - walk) * this.jog()) * this.scale;
  }

  /** Write the current pose. */
  pose(out: PoseBuffer): void {
    for (let i = 0; i < this.count; i += 1) {
      const layer = this.layers[i]!;
      const k = i === 0 ? 1 : smooth(layer.weight);
      if (!layer.gait) {
        mixClip(out, layer.clip, layer.time, k);
        continue;
      }
      const { Walk, Jog, Run } = this.set.clips;
      const jog = this.jog();
      const run = this.run();
      // Nested blends: each gait over the one below, all under this layer's weight.
      if (k >= 1) {
        if (jog < 1) mixClip(out, Walk, this.phase * Walk.duration, 1);
        mixClip(out, Jog, this.phase * Jog.duration, jog);
        mixClip(out, Run, this.phase * Run.duration, run);
      } else {
        mixClip(out, Walk, this.phase * Walk.duration, k);
        mixClip(out, Jog, this.phase * Jog.duration, k * jog);
        mixClip(out, Run, this.phase * Run.duration, k * run);
      }
    }
  }
}
