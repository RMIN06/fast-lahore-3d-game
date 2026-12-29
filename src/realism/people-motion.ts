import { actFor } from './acts';
import type { Act, ActName, HeldSpec } from './acts';
import { mixClip } from './people-clips';
import type { Clip, ClipName, ClipSet, PoseBuffer } from './people-clips';
import { Inertia } from './people-inertia';
import {
  isFolded,
  isUpright,
  joiningFrame,
  maySit,
  prayerFrame,
  waitingFrame,
} from './people-prayer';
import { applyStyle, PLAIN_STYLE } from './people-style';
import type { PersonStyle } from './people-style';
import type { AnimState } from '../systems/character';

export { PLAIN_STYLE };
export type { PersonStyle };

// Which clip plays when, with smooth cross-fades. Gaits advance by the distance
// really covered, so a planted foot stays where it is at any speed. Pure logic,
// nothing is allocated after construction. Acts (src/realism/acts) play instead
// of idling, talking or the phone; walking, turning, jumping and praying win.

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
  /** An act to perform while standing or sitting still. */
  act?: ActName | undefined;
  /**
   * Seconds since the act began, for people who must move together; negative
   * while it has yet to begin. Without it the act runs on its own time.
   */
  actTime?: number | undefined;
  /** Height of the table top (m), for acts at a table. */
  table?: number | undefined;
  /** Height of the seat above the feet (m), for people who sit; once told it is remembered. */
  seat?: number | undefined;
  /** Jumps up from the chair, chest upright, without the slow deep bow over the knees. */
  lively?: boolean;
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
/** The clock of an act went back this far: it begins again (s). */
const ACT_AGAIN = 0.25;
/** Nobody drops what they do faster than this, also at the first step (s). */
const FADE_ACT = 0.3;
/** From the chair to the feet for somebody who jumps up (s). */
const FADE_UP = 0.62;
/** Clips in which the feet are not planted side by side: the style leaves them alone. */
const FREE_FEET: ReadonlySet<Clip['name']> = new Set([
  'SitIdle',
  'SitTalk',
  'SitDown',
  'StandUp',
  'JumpAir',
  'JumpLand',
  'Kick',
  'Swing',
  'Pray',
]);
const SEATED: ReadonlySet<Clip['name']> = new Set([
  'SitIdle',
  'SitTalk',
  'SitDown',
  'StandUp',
]);
/** Between these the body swings over by itself (people-inertia.ts) instead of fading. */
const QUICK: ReadonlySet<Clip['name']> = new Set([
  'Idle',
  'IdleShift',
  'IdleLook',
  'Talk',
  'Turn',
  'JumpAir',
  'JumpLand',
  'Kick',
  'Swing',
]);
/** Half of the difference is gone after this share of the time a fade took. */
const HALF = 0.3;
/** After a jump half of the way from the air to the ground takes arms, legs and running legs so long (s). */
const ARMS_LAND = 0.12,
  LEGS_LAND = 0.03,
  LEGS_RUN_ON = 0.06;
/** Nobody walks on the spot: without way for so long, a walk is over (s). */
const HALT = 0.035;
const NOTHING: readonly HeldSpec[] = [];
const IDLES: readonly ClipName[] = ['Idle', 'IdleShift', 'Idle', 'IdleLook'];
const LAYERS = 4;
/** Where a gait starts from standing: legs passing each other. */
const FIRST_STEP = 0.2;
/** And after a jump: the right foot, which is in front in the air, comes down. */
const RUN_ON = 0.5;
/**
 * Walking goes over into jogging between these speeds (m/s, legs of the usual
 * length). A short way: half walking, half jogging, no foot stands quite still.
 */
const JOG_FROM = 1.9,
  JOG_FULL = 2.4;
/**
 * Fastest change of pace shown (m/s per second): the body really sets off so fast, and
 * legs that lag behind it whirl and snap. Slower paces, and how much faster a runner
 * brakes: with short quick steps.
 */
const PICK_UP = 18,
  LET_UP = 9,
  BRAKES = 1.4;
/** From walking to running and back takes arms and legs at least so long (s). */
const CHANGES = 0.2;
/** Slower than this on the spot does not need steps (rad/s). */
const TURN_FROM = 1.1;

interface Layer {
  clip: Clip;
  gait: boolean;
  time: number;
  weight: number;
  fade: number;
  act: Act | undefined;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const between = (x: number, a: number, b: number) =>
  Math.min(Math.max((x - a) / (b - a), 0), 1);

export class PersonMotion {
  /** Gait cycle 0..1; the left foot is furthest forward at 0. */
  phase = FIRST_STEP;
  /** On stairs the steps are this much shorter; the rig moves the feet to it. */
  short = 1;
  /** How much of the current picture is the phone clip (the phone is shown with it). */
  phone = 0;
  /** Lean towards somebody shorter who is looked at (radians). */
  bend = 0;
  /** How much of the pose belongs to sitting on something. */
  sits = 0;
  /** How much of the pose stands or walks on its feet, and how much walks. */
  stands = 1;
  walks = 0;
  /** The foot that goes first when somebody sets off: 0 left, 1 right. */
  first: 0 | 1;
  /** How much each hand is held at a table or board by an act. */
  readonly reach = { l: 0, r: 0 };
  /** The act that is mostly seen now. */
  act: ActName | undefined;
  /** What it puts into the hands; ask `holds` whether it is there at this moment. */
  held: readonly HeldSpec[] = NOTHING;
  /** The wanted act, once it has played to its end; undefined again when another is wanted. */
  actEnded: ActName | undefined;
  private wanted: ActName | undefined;
  private actTime = 0;
  /** Seconds into the act that is seen. */
  private heldAt = 0;
  private readonly layers: Layer[];
  private count = 1;
  private speed = 0;
  /** How much of the gait is jogging and faster, 0..1. */
  private jogs = 0;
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
  /** Seconds without any way while walking. */
  private halted = 0;
  /** A motion began at once: what is left of the one before dies away with this half-life (s). */
  private cut = 0;
  private since = 0;
  /** Down again after a jump: the legs are there at once, the arms take their time. */
  private lands = false;
  private readonly inertia: Inertia;

  constructor(
    private readonly set: ClipSet,
    /** Leg length relative to the reference body. */
    private readonly scale: number,
    /** 0..1, so that a crowd does not breathe in step. */
    private readonly seed: number,
    /** The prayer of this body; people without one just stand. */
    private readonly prayer?: () => Clip,
    /** May be changed at any time. */
    readonly style: Readonly<PersonStyle> = PLAIN_STYLE,
    /** The clip of an act as this body plays it. */
    private readonly fit: (act: Act) => Clip = (act) => act.clip,
  ) {
    this.idle = Math.floor(seed * 97) % IDLES.length;
    this.first = (seed * 53) % 1 < 0.5 ? 0 : 1;
    this.inertia = new Inertia(
      set.skeleton.names.length,
      set.skeleton.names.map((n) =>
        /^(thigh|calf|foot|ball)/.test(n) ? 1 : 0,
      ),
    );
    const clip = set.clips[IDLES[this.idle]!];
    this.layers = Array.from({ length: LAYERS }, () => ({
      clip,
      gait: false,
      time: seed * clip.duration,
      weight: 1,
      fade: 0.2,
      act: undefined,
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
  private show(clip: Clip, gait: boolean, time: number, act?: Act): void {
    const after = this.clip;
    const under = this.layers[this.count - 1]!;
    const last = under.act;
    const quick =
      !act &&
      !last &&
      (gait || QUICK.has(clip.name)) &&
      (under.gait || QUICK.has(under.clip.name));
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
    layer.act = act;
    if (act) layer.fade = act.fade;
    if (last) layer.fade = Math.max(layer.fade, gait ? FADE_ACT : last.fade);
    if (quick && this.started) {
      layer.weight = 1;
      this.cut = layer.fade * HALF;
      this.lands = after === 'JumpAir';
    }
    this.count += 1;
  }

  /** Somebody was put elsewhere: nothing of what was before is carried on. */
  forget(): void {
    this.inertia.forget();
  }

  /** Follow the group's prayer; false for someone who cannot. */
  private pray(input: MotionInput): boolean {
    const clip = this.prayer?.();
    if (!clip) return false;
    // Nobody moves at exactly the same moment as the others.
    const prayed = (input.prayed ?? 0) - this.seed * 0.5;
    const pace = this.style.praying;
    let frame = prayerFrame(prayed, input.prayer ?? 0, pace);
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
        frame = waitingFrame(this.rested, -prayed, pace);
      }
    } else this.rested = undefined;
    this.layers[this.count - 1]!.time = this.joined
      ? frame
      : joiningFrame(this.late);
    return true;
  }

  /** Seconds into the act that is seen. */
  get actAt(): number {
    return this.heldAt;
  }

  /** Is this held thing in the hand now? */
  holds(spec: HeldSpec): boolean {
    return (
      this.heldAt >= (spec.from ?? 0) && this.heldAt <= (spec.until ?? Infinity)
    );
  }

  /** Forget the end of an act when another one, or the same one again, is wanted. */
  private follow(input: MotionInput): void {
    const time = input.actTime;
    if (
      input.act !== this.wanted ||
      (time !== undefined && time < this.actTime - ACT_AGAIN)
    ) {
      this.wanted = input.act;
      this.actEnded = undefined;
    }
    this.actTime = time ?? 0;
  }

  /** Perform the wanted act; false when there is none, or not (yet) or no longer. */
  private perform(input: MotionInput, posture: 'stand' | 'sit'): boolean {
    if (!input.act || this.actEnded === input.act) return false;
    const act = actFor(input.act, this.set);
    const time = input.actTime;
    if (!act || act.spec.posture !== posture || (time ?? 0) < 0) return false;
    const { loop, duration } = act.clip;
    const top = this.layers[this.count - 1]!;
    const on = top.act === act;
    // It fades out over its own last moments.
    if (!loop && (time ?? (on ? top.time : 0)) >= duration - act.fade) {
      this.actEnded = input.act;
      return false;
    }
    if (!on) {
      const begin = loop ? this.seed * duration : 0;
      this.show(this.fit(act), false, time ?? begin, act);
    } else if (time !== undefined) top.time = time - input.dt;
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
      name === 'SitDown' ||
      name === 'SitIdle' ||
      name === 'SitTalk' ||
      top.act?.spec.posture === 'sit';
    // Whoever stands still stops at once, not in the middle of a step.
    const state =
      this.halted > HALT && (input.state === 'walk' || input.state === 'run')
        ? 'idle'
        : input.state;
    switch (state) {
      case 'walk':
      case 'run':
        if (!top.gait)
          this.phase =
            name === 'JumpAir' ? RUN_ON : FIRST_STEP + (this.first ? 0 : 0.5);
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
        else if (
          (name !== 'SitDown' || this.finished(top)) &&
          !this.perform(input, 'sit')
        )
          this.play(
            input.activity === 'talk' ? 'SitTalk' : 'SitIdle',
            false,
            name === 'SitDown' ? 0 : this.seed * 4,
          );
        return;
      default:
    }
    if (seated) {
      if (input.lively) {
        if (!this.perform(input, 'stand'))
          this.play(IDLES[this.idle]!, false, this.seed * 7);
        const up = this.layers[this.count - 1]!;
        up.fade = Math.max(up.fade, FADE_UP);
      } else this.play('StandUp');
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
    // A small correction does not break off an act.
    if (!top.act && Math.abs(input.turning ?? 0) > TURN_FROM) {
      this.play('Turn');
      return;
    }
    if (input.activity === 'pray' && this.pray(input)) return;
    // Finish a step before the feet come to rest again.
    if (name === 'Turn' && top.time % (top.clip.duration / 2) > 0.12) return;
    if (this.perform(input, 'stand')) return;
    if (input.activity === 'talk') {
      this.play('Talk', false, this.seed * 5);
      return;
    }
    if (input.activity === 'phone') {
      this.play('Phone', false, this.seed * 8);
      return;
    }
    const idling = (IDLES as readonly string[]).includes(name);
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
      const off = distance / dt - this.speed;
      const quick = off < 0 ? 1 + BRAKES * this.style.drive : 1;
      const change = off * Math.min(1, dt * 9 * quick);
      const most = (off < 0 ? LET_UP * quick : PICK_UP) * dt;
      this.speed += Math.min(Math.max(change, -most), most);
      // Whoever sets off hard is through the speeds between in a moment; the arms are not.
      const jog = between(this.speed / this.scale, JOG_FROM, JOG_FULL);
      const step = this.style.drive > 0 ? dt / CHANGES : 1;
      this.jogs += Math.min(Math.max(jog - this.jogs, -step), step);
    }
    this.halted = distance > 1e-4 ? 0 : this.halted + dt;
    this.since += dt;
    this.air = input.state === 'jump' ? this.air + dt : this.air;
    this.follow(input);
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
        top.act = undefined;
      }
      top.weight = 1;
    }
    let lowest = 0;
    this.phone = 0;
    this.reach.l = this.reach.r = 0;
    this.act = undefined;
    this.held = NOTHING;
    for (let i = 0; i < this.count; i += 1) {
      const layer = this.layers[i]!;
      // A prayer follows the clock of its group, not its own.
      if (layer.clip.name !== 'Pray')
        layer.time +=
          layer.act && input.actTime !== undefined ? dt : dt * this.rate(layer);
      if (i > 0 || layer.weight < 1)
        layer.weight = Math.min(1, layer.weight + dt / layer.fade);
      if (layer.weight >= 1) lowest = i;
      const k = smooth(layer.weight);
      this.phone +=
        ((layer.clip.name === 'Phone' && !layer.gait ? 1 : 0) - this.phone) * k;
      const hands = layer.act?.spec.reach;
      this.reach.l += ((hands?.includes('l') ? 1 : 0) - this.reach.l) * k;
      this.reach.r += ((hands?.includes('r') ? 1 : 0) - this.reach.r) * k;
      if (k <= 0.5) continue;
      // Mostly this layer is seen, whatever is under it.
      this.act = layer.act?.name;
      this.held = layer.act?.held ?? NOTHING;
      const { loop, duration } = layer.clip;
      this.heldAt = loop ? layer.time % duration : layer.time;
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
    // Until it is sure that somebody stopped the limbs go on; the feet are held (people-feet.ts).
    const way =
      this.halted > 0 && this.halted <= HALT ? this.speed * dt * 0.7 : distance;
    this.phase += way / (this.stride() * this.short);
    this.phase -= Math.floor(this.phase);
  }

  /** How fast a clip runs for this person; jumps and strokes belong to the games. */
  private rate({ clip, act }: Layer): number {
    const { tempo, sitting } = this.style;
    if (act) return tempo;
    if (clip.name === 'SitDown' || clip.name === 'StandUp') return 1 / sitting;
    return FREE_FEET.has(clip.name) && !clip.loop ? 1 : tempo;
  }

  /** Share of jog, run and sprint in the current gait. */
  private jog(): number {
    return this.jogs;
  }
  private run(): number {
    const { Jog, Run } = this.set.clips;
    return between(this.speed / this.scale, Jog.speed, Run.speed);
  }
  private sprint(): number {
    const { Run, Sprint } = this.set.clips;
    return between(this.speed / this.scale, Run.speed, Sprint.speed);
  }

  /** Ground covered by one full cycle (m) at the current speed. */
  stride(): number {
    const { Walk, Jog, Run, Sprint } = this.set.clips;
    const walk = Walk.speed * Walk.duration;
    const jog = Jog.speed * Jog.duration;
    const run = Run.speed * Run.duration;
    const sprint = Sprint.speed * Sprint.duration;
    const fast =
      jog + (run - jog) * this.run() + (sprint - run) * this.sprint();
    return (walk + (fast - walk) * this.jog()) * this.scale * this.style.stride;
  }

  /** Write the current pose. */
  pose(out: PoseBuffer): void {
    // How much of the picture stands or walks, walks, and is not an act.
    let stands = 0;
    let walks = 0;
    let free = 0;
    let sits = 0;
    for (let i = 0; i < this.count; i += 1) {
      const layer = this.layers[i]!;
      const k = i === 0 ? 1 : smooth(layer.weight);
      const { gait, act, clip } = layer;
      const planted = act
        ? act.spec.posture === 'stand'
        : gait || !FREE_FEET.has(clip.name);
      stands += ((planted ? 1 : 0) - stands) * k;
      walks += ((gait ? 1 : 0) - walks) * k;
      const seated =
        !gait && (act ? act.spec.posture === 'sit' : SEATED.has(clip.name));
      sits += ((seated ? 1 : 0) - sits) * k;
      // The hands of an act meet things and people: no lean of one's own there.
      free += ((planted && !act ? 1 : 0) - free) * k;
      if (!layer.gait) {
        mixClip(out, layer.clip, layer.time, k);
        continue;
      }
      const { Walk, Jog, Run, Sprint } = this.set.clips;
      const jog = this.jog();
      const run = this.run();
      const sprint = this.sprint();
      // Nested blends: each gait over the one below, all under this layer's weight.
      if (k >= 1) {
        if (jog < 1) mixClip(out, Walk, this.phase * Walk.duration, 1);
        if (run < 1) mixClip(out, Jog, this.phase * Jog.duration, jog);
        if (sprint < 1) mixClip(out, Run, this.phase * Run.duration, run);
        mixClip(out, Sprint, this.phase * Sprint.duration, sprint);
      } else {
        mixClip(out, Walk, this.phase * Walk.duration, k);
        mixClip(out, Jog, this.phase * Jog.duration, k * jog);
        mixClip(out, Run, this.phase * Run.duration, k * run);
        mixClip(out, Sprint, this.phase * Sprint.duration, k * sprint);
      }
    }
    this.sits = sits;
    this.stands = stands;
    this.walks = walks;
    applyStyle(
      out,
      this.set,
      this.style,
      stands,
      walks,
      free,
      this.bend,
      this.phase,
      walks * this.jog(),
    );
    if (this.cut > 0) {
      // A gait has a swing of its own; everything else takes over the old one.
      const { lands, cut } = this;
      this.inertia.start(
        out,
        lands ? ARMS_LAND : cut,
        walks > 0 ? 0 : 0.6,
        lands ? (walks > 0 ? LEGS_RUN_ON : LEGS_LAND) : cut,
      );
      this.cut = 0;
    }
    this.inertia.apply(out, this.since);
    this.since = 0;
  }
}
