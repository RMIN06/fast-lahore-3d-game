import type { Mix, Surface } from '../systems/audio';
import { LAYERS } from '../systems/audio';
import { onSound } from '../systems/audio-events';
import type { SoundId, SoundOptions } from '../systems/audio-events';
import { airCutoff, hitCutoff, hitGain, reach } from '../systems/audio-scene';
import type { SpaceKind } from '../systems/audio-scene';
import { nextTake, stepSound } from '../systems/footsteps';
import type { Gait } from '../systems/footsteps';
import { SoundBank } from './audio-bank';
import type { GroupId } from './audio-bank';
import { GROUPS, namesOf, SURFACES } from './audio-library';

// The Web Audio side of the game's sound. Sounds are computed once by
// src/world/audio-library.ts (in a worker) and played from memory; recordings of
// the same names take over as they arrive (src/world/audio-recorded.ts, and
// src/world/footstep-takes.ts for steps). This file owns the
// mixing desk (buses, echo, limiter), the pool of one-shot voices and the
// loops. WHAT plays where and when is decided by src/world/audio-director.ts,
// which `start()` loads.
//
//   voice/loop -> [outside | inside] of a bus -> bus volume -> master -> limiter
//                      \-> echo of the place (two convolvers, cross-faded)
//
// "Outside" goes through one filter per bus that walls close when you go in.

export type OneShot = 'kick' | 'impact' | 'door' | 'bell' | 'click' | 'swing';
export type Vec3 = [number, number, number];

export interface Volumes {
  master: number;
  ambience: number;
  effects: number;
  /** Everybody's footsteps, clothes and landings. */
  steps: number;
  ui: number;
}
export type BusId = 'ambience' | 'effects' | 'steps' | 'ui';

/** What walls do to one source. */
export interface SoundPath {
  /** The source stands outdoors (then it also goes through `setWalls`). */
  outside: boolean;
  /** Low-pass (Hz) and loudness on top of that. */
  cutoff: number;
  gain: number;
}

export interface PlayOptions {
  bus?: BusId;
  at?: readonly [number, number, number] | undefined;
  /** 1 = the library level at the reference distance. */
  gain?: number;
  /** Upper limit of brightness (Hz). */
  cutoff?: number;
  rate?: number;
  /** Seconds from now. */
  delay?: number;
  /** -1..1 for sounds without a position. */
  pan?: number;
  /** Must be heard: may use the voices kept back. */
  vital?: boolean;
  /** Movement (m/s) along x and z while it plays. */
  move?: readonly [number, number];
  /** Distance does not change its loudness (the recording already swells). */
  even?: boolean;
  /** Full loudness up to the first distance (m), silent from the second. */
  range?: readonly [number, number];
  /** Who makes the sound: each remembers its own last take. */
  by?: string;
}

/** Decides what is heard; the campus one is src/world/audio-director.ts. */
export interface Director {
  silentNotice(): void;
  tick(now: number): void;
  surface(surface: Surface): Surface;
  /** True when the director plays this one itself. */
  oneShot(kind: OneShot, at?: Vec3): boolean;
  path(x: number, y: number, z: number, out: SoundPath): void;
  /** The game screen is gone or back. */
  sleep(asleep: boolean): void;
  dispose(): void;
}

/** Full loudness up to the first distance (m), silent from the second. */
const RANGES: readonly [RegExp, number, number][] = [
  // Birds carry far: they must be heard over the fountain and the street.
  [/^sparrow|^bulbul|^dove/, 11, 110],
  [/^myna|^parakeet/, 12, 150],
  [/^thunder/, 900, 6000],
  [/^crow(-|$)/, 15, 200],
  [/^kite/, 32, 240],
  [/^flutter/, 2.5, 25],
  [/^(car|bike|rickshaw|horn)$/, 14, 320],
  [/^(step|run|foot)-/, 1.6, 17],
  [/^(cloth|jump|sit|stand)/, 1.5, 8],
  [/^door-/, 2.2, 32],
  [/^(cup|spoon|plates|tray|chair)$/, 2.2, 32],
  [/^(page|book|keys|creak)$/, 1.6, 16],
  [/^(sip|blow)$/, 1.2, 9],
  [/^cricket-/, 6, 190],
  [/^ball-|^goal-/, 4.5, 130],
  [/^bounce-tabletennis|^paddle/, 2.5, 45],
  [/^bounce-/, 3.5, 100],
  [/^basket-/, 4.5, 120],
  [/^(racket|shuttle|swing)/, 3, 75],
  [/^whistle/, 9, 260],
  [/^applause/, 6, 140],
  [/^crowd-/, 40, 260],
  [/^bell/, 9, 210],
  [/^piece-/, 1.2, 16],
  [/^(marker|cough|paper)-/, 3, 40],
  [/^whisper/, 1.4, 14],
  [/^(carrom|tea)-/, 1.3, 22],
  [/^moto-/, 2.4, 70],
  [/^(call|clap)-/, 7, 170],
  [/^(follow-step|keyring)$/, 4.5, 40],
  [/^(meow|rattle|owl|bin)$/, 6, 120],
  [/^(line-|duff-)/, 12, 200],
];
const ranges = new Map<string, readonly [number, number]>();
const rangeOf = (name: string) => {
  let r = ranges.get(name);
  if (!r) {
    const hit = RANGES.find(([test]) => test.test(name));
    ranges.set(name, (r = hit ? [hit[1], hit[2]] : [2, 45]));
  }
  return r;
};

/** Sounds at the player's ear, on the interface volume. */
/** Sounds with strokes of the duff; a soft click takes their place in a quiet spot. */
export const DUFF =
  /^(duff-|rhythm-|go-start$|checkpoint$|well-done$|too-bad$)/;
const INTERFACE = /^(ui|phone|map|talk)-|^notice$|^your-turn$/;
/** Sounds where `strength` also makes the hit brighter. */
const STEADY =
  /^(ui|phone|map|talk|whistle|bell|notice|your-turn|call-|crowd-|cricket-appeal|clap-|go-|checkpoint|well-done|too-bad|power-|duff-)/;

/** People beside a ground: they give way while a commentator speaks. */
const STANDS = /^crowd-|^applause$/;
/** What is left of them then: about 5 dB less, so that every word is understood. */
const UNDER_VOICE = 0.55;

/** Overall loudness of each group on the way out (see reference/shots/sound). */
const DESK = { ambience: 2.4, effects: 1.7, steps: 1.7, ui: 1.7, echo: 1 };
/** Steps: nothing below this (Hz), so no thump; and only a hint of the room. */
const STEP_FLOOR = 130;
const STEP_ECHO = 0.35;
const LIMIT = { threshold: -7, ratio: 20 };
/** A compressor node adds this much gain by itself (Web Audio spec 1.19.4). */
const MAKEUP = Math.pow(
  10,
  (0.6 * -LIMIT.threshold * (1 - 1 / LIMIT.ratio)) / 20,
);

const UNSET: Volumes = {
  master: -1,
  ambience: -1,
  effects: -1,
  steps: -1,
  ui: -1,
};
const BUSES = ['ambience', 'effects', 'steps', 'ui'] as const;
const VOICES = 30;
const KEPT_BACK = 6;
const SILENT = 0.0015;

const put = (p: AudioParam, v: number, t: number) => {
  p.cancelScheduledValues(0);
  p.setValueAtTime(v, t);
};
const slow = (p: AudioParam) => {
  // Filters recompute 375 times a second instead of 48000: same sound, less CPU.
  try {
    p.automationRate = 'k-rate';
  } catch {
    // Fixed in this browser.
  }
};

interface Bus {
  volume: GainNode;
  /** With echo. */
  outside: GainNode;
  inside: GainNode;
  /** Without echo: loops. */
  outsideBed: GainNode;
  insideBed: GainNode;
  wall: BiquadFilterNode;
  wallGain: GainNode;
  /** To the echo, scaled like the volume. */
  send: GainNode;
  outsideSend: GainNode;
}

interface Voice {
  low: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
  port?: AudioNode | undefined;
  source?: AudioBufferSourceNode | undefined;
  ends: number;
  starts: number;
  placed: boolean;
  even: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  ref: number;
  far: number;
  level: number;
  limit: number;
  path: SoundPath;
  /** Last values sent to the nodes. */
  g: number;
  p: number;
  c: number;
}

/** One looping sound that can be faded, moved and dulled. */
export interface Loop {
  /** Wide bed: 0..1 loudness, brightness. */
  bed(level: number, cutoff?: number): void;
  /**
   * From a point: loudness at `ref` metres, silent at `far`. `line` sources
   * (a street) fade more slowly; `around` (-1..1) keeps it to one side of the
   * ear, for a crowd the player stands in.
   */
  point(
    x: number,
    y: number,
    z: number,
    level: number,
    ref: number,
    far: number,
    options?: { line?: boolean; around?: number },
  ): void;
  readonly playing: boolean;
  /** Fades out and is given back; for loops that belong to one game. */
  free(): void;
}

export class AudioEngine {
  ctx?: AudioContext | undefined;
  bank?: SoundBank | undefined;
  private out?: BaseAudioContext | undefined;
  private master?: GainNode;
  private world?: GainNode;
  private buses?: Record<BusId, Bus>;
  private echoes: { node: ConvolverNode; gain: GainNode }[] = [];
  private sends?: GainNode;
  /** Everybody beside the ground goes through here. */
  private stands?: GainNode;
  /** The echo that has faded out but is still being computed. */
  private spent?: ConvolverNode | undefined;
  private echo = 0;
  private duck = 1;
  private calm = 1;
  private held = false;
  private space?: SpaceKind;
  private echoReady = 0;
  private voices: Voice[] = [];
  private loops: LoopVoice[] = [];
  private director?: Director | undefined;
  private lastTake = new Map<string, number>();
  private lastTime = new Map<string, number>();
  private volumes: Volumes = { ...UNSET };
  private readonly shade = { gain: 1, rate: 1, cutoff: 20000 };
  private targets: Mix = Object.fromEntries(LAYERS.map((l) => [l, 0])) as Mix;
  private asleep = true;
  private unsubscribe?: () => void;
  private nextPlacing = 0;
  private foot = 1;
  private readonly heard = { gain: 0, pan: 0, cutoff: 0 };
  /** Camera position and direction. */
  readonly ear = { x: 0, y: 0, z: 0, yaw: 0, rx: 1, rz: 0 };
  indoors = false;
  /** Counters for the dev overlay and tests. */
  readonly stats = {
    footsteps: 0,
    oneShots: 0,
    lastSurface: '',
    lastCue: '',
    /** Most voices playing at once, and sounds dropped because all were busy. */
    voices: 0,
    dropped: 0,
  };
  private readonly recent: string[] = Array.from({ length: 40 }, () => '');
  private played = 0;

  /** Create the context (must follow a user gesture: autoplay rules). */
  start(): boolean {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden)
        void this.ctx.resume();
      return true;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return false;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.attach(ctx);
    document.addEventListener('visibilitychange', this.onVisibility);
    // For the browser tests: `campusSound()` tells what is playing.
    if (import.meta.env.DEV)
      Object.assign(window, { campusSound: () => this.report() });
    void import('./audio-director').then((m) => {
      if (this.ctx === ctx) this.direct(m.createDirector(this));
    });
    // The recordings are not worth a moment of loading time: until they are
    // here, computed steps are heard at the same loudness.
    setTimeout(() => {
      if (this.ctx !== ctx) return;
      void import('./footstep-takes')
        .then((m) => m.loadFootsteps(ctx))
        .then((takes) => this.bank?.add(takes))
        .catch((e: unknown) => console.warn('No recorded footsteps:', e));
    }, 1500);
    return true;
  }

  get running() {
    return this.ctx?.state === 'running';
  }

  /** Build the desk on a context (an offline one for measurements). */
  attach(ctx: BaseAudioContext, bank = new SoundBank(ctx.sampleRate)) {
    this.out = ctx;
    this.bank = bank;
    for (const g of ['start', 'space', 'ui'] as GroupId[]) bank.want(g);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = LIMIT.threshold;
    limiter.knee.value = 0;
    limiter.ratio.value = LIMIT.ratio;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    const trim = ctx.createGain();
    trim.gain.value = 1 / MAKEUP;
    // Whatever still slips through is rounded off instead of cut.
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i += 1) {
      const x = i / 1024 - 1,
        a = Math.abs(x);
      curve[i] =
        a < 0.7 ? x : Math.sign(x) * (0.7 + 0.26 * Math.tanh((a - 0.7) / 0.26));
    }
    clip.curve = curve;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master
      .connect(limiter)
      .connect(trim)
      .connect(clip)
      .connect(ctx.destination);

    // Everything but the interface: quieter while the game is paused.
    this.world = ctx.createGain();
    this.world.connect(this.master);
    const sends = ctx.createGain();
    sends.gain.value = DESK.echo;
    for (let i = 0; i < 2; i += 1) {
      const node = ctx.createConvolver();
      node.normalize = false;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      node.connect(gain).connect(this.world);
      this.echoes.push({ node, gain });
    }
    this.sends = sends;
    this.buses = {
      ambience: this.bus(ctx, this.world, sends),
      effects: this.bus(ctx, this.world, sends),
      steps: this.bus(ctx, this.world, sends, STEP_FLOOR),
      ui: this.bus(ctx, this.master),
    };
    this.stands = ctx.createGain();
    this.stands.connect(this.buses.effects.outside);
    for (let i = 0; i < VOICES; i += 1) this.voices.push(newVoice(ctx));
    this.unsubscribe = onSound((id, o) => this.sound(id, o));
  }

  direct(director: Director | undefined) {
    this.director = director;
    director?.sleep(this.asleep);
  }

  setVolumes(v: Volumes) {
    const t = this.out?.currentTime;
    if (t === undefined || !this.master || !this.buses) return;
    const was = this.volumes;
    if (v.master !== was.master)
      this.master.gain.setTargetAtTime(v.master, t, 0.05);
    for (const id of BUSES) {
      if (v[id] !== was[id]) this.turn(id, v[id], t);
    }
    Object.assign(this.volumes, v);
  }
  private turn(id: BusId, volume: number, t: number) {
    const bus = this.buses![id];
    const level = id === 'effects' && this.held ? 0 : volume * DESK[id];
    bus.volume.gain.setTargetAtTime(level, t, 0.05);
    bus.send.gain.setTargetAtTime(
      level * (id === 'steps' ? STEP_ECHO : 1),
      t,
      0.05,
    );
  }

  /** A commentator speaks from `from` to `to` (s, context time): the stands hush. */
  speaking(from: number, to: number) {
    const gain = this.stands?.gain;
    const now = this.out?.currentTime;
    if (!gain || now === undefined) return;
    const at = Math.max(now, from - 0.06);
    gain.cancelScheduledValues(at);
    gain.setTargetAtTime(UNDER_VOICE, at, 0.07);
    gain.setTargetAtTime(1, Math.max(at + 0.1, to), 0.35);
  }
  /** He stops in the middle of a line. */
  silent() {
    const now = this.out?.currentTime;
    if (now === undefined || !this.stands) return;
    this.stands.gain.cancelScheduledValues(now);
    this.stands.gain.setTargetAtTime(1, now, 0.35);
  }

  /**
   * The game waits behind a menu: its effects, engines and voices are silent
   * until it goes on. Interface, campus and recitation are not touched.
   */
  setHeld(held: boolean) {
    if (held === this.held) return;
    this.held = held;
    const t = this.out?.currentTime,
      { effects } = this.volumes;
    // Below zero: the volumes have not been set yet.
    if (t !== undefined && this.buses && effects >= 0)
      this.turn('effects', effects, t);
  }

  /**
   * What the rules in src/systems/audio.ts say about this place (shown in the
   * dev overlay). The director mixes the exact sounds from positions; an empty
   * mix means the game screen is gone, and everything falls silent.
   */
  setMix(mix: Mix, indoors: boolean) {
    this.targets = mix;
    this.indoors = indoors;
    const asleep = LAYERS.every((l) => !(mix[l] > 0));
    if (asleep === this.asleep) return;
    this.asleep = asleep;
    this.director?.sleep(asleep);
    if (!asleep) return;
    for (const loop of this.loops) loop.bed(0);
    setTimeout(() => {
      const t = this.out?.currentTime;
      if (this.asleep && t !== undefined) this.restLoops(t);
    }, 3200);
  }

  /** Stops the loops that have faded out, and forgets the ones given back. */
  private restLoops(now: number) {
    let gone = false;
    for (const loop of this.loops) {
      loop.rest(now);
      gone ||= loop.freed && !loop.playing;
    }
    if (gone) this.loops = this.loops.filter((l) => !l.freed || l.playing);
  }

  get mix(): Mix {
    return { ...this.targets };
  }

  /** Listener at the camera. */
  setListener(p: Vec3, yaw: number) {
    const e = this.ear;
    e.x = p[0];
    e.y = p[1];
    e.z = p[2];
    if (yaw === e.yaw) return;
    e.yaw = yaw;
    e.rx = Math.cos(yaw);
    e.rz = -Math.sin(yaw);
  }

  /** Once a frame: scene logic, then sources that move against the ear. */
  tick(now: number) {
    if (!this.out || this.asleep) return;
    this.director?.tick(now);
    if (now < this.nextPlacing) return;
    this.nextPlacing = now + 0.06;
    let busy = 0;
    for (const v of this.voices) {
      if (!v.source || v.ends <= now) continue;
      busy += 1;
      if (v.placed && v.ends - v.starts > 0.35 && v.starts <= now)
        this.follow(v, now);
    }
    this.stats.voices = Math.max(this.stats.voices, busy);
    this.restLoops(now);
    if (this.spent && now > this.echoReady) {
      this.sends?.disconnect(this.spent);
      this.spent = undefined;
    }
  }

  /** The player's own foot comes down. */
  footstep(surface: Surface, gait: Gait) {
    if (!this.out) return;
    this.stats.footsteps += 1;
    this.stats.lastSurface = surface;
    const real = this.director?.surface(surface) ?? surface;
    const { gain, rate, cutoff } = stepSound(gait, Math.random, this.shade);
    this.foot = -this.foot;
    this.play(this.stepName(real, gait), {
      bus: 'steps',
      by: 'own-steps',
      gain,
      rate,
      cutoff,
      pan: this.foot * 0.09,
      vital: true,
    });
    if (gait === 'run' || Math.random() < 0.4)
      this.rustle(gait === 'run' ? 0.6 : 0.35, 0.05 + Math.random() * 0.12);
  }

  /** Both feet come down after a jump or a fall; `hard` is 0..1. */
  landing(surface: Surface, hard: number) {
    const real = this.director?.surface(surface) ?? surface;
    for (const delay of [0, 0.03 + Math.random() * 0.03]) {
      const s = stepSound('land', Math.random, this.shade);
      this.foot = -this.foot;
      this.play(this.stepName(real, 'run'), {
        bus: 'steps',
        by: 'own-steps',
        gain: s.gain * (0.7 + 0.5 * hard) * (delay ? 0.8 : 1),
        rate: s.rate,
        cutoff: s.cutoff,
        delay,
        pan: this.foot * 0.12,
        vital: true,
      });
    }
    this.rustle(0.5 + 0.4 * hard, 0.02);
  }

  /** Somebody else's foot, on the ground they walk on. */
  otherStep(
    surface: Surface,
    gait: Gait,
    at: readonly [number, number, number],
    range: readonly [number, number],
  ) {
    const s = stepSound(gait, Math.random, this.shade);
    this.play(this.stepName(surface, gait), {
      bus: 'steps',
      by: 'other-steps',
      at,
      range,
      gain: s.gain * 0.7,
      rate: s.rate,
      cutoff: s.cutoff,
    });
  }

  private rustle(gain: number, delay: number) {
    this.play('cloth', {
      bus: 'steps',
      gain: gain * (0.6 + Math.random() * 0.6),
      rate: 0.9 + Math.random() * 0.25,
      delay,
      pan: -this.foot * 0.12,
    });
  }

  /** The recording, or the computed step while it is not there yet. */
  private stepName(surface: Surface, gait: Gait) {
    const real = RECORDED[surface];
    if (this.bank?.get(real)) return real;
    return gait === 'run' ? RUNS[surface] : WALKS[surface];
  }

  oneShot(kind: OneShot, at?: Vec3) {
    if (!this.out) return;
    this.stats.oneShots += 1;
    if (kind === 'bell') this.stats.lastCue = kind;
    if (this.director?.oneShot(kind, at)) return;
    this.sound(SAME[kind], at ? { at } : {});
  }

  /** The notice of this moment is only seen, not heard. */
  silentNotice() {
    this.director?.silentNotice();
  }

  /** A sound of the game's own API (src/systems/audio-events.ts). */
  sound(id: SoundId, o: SoundOptions = {}) {
    const strength = o.strength ?? 0.7;
    if (strength < 0.02 || !this.out) return;
    const name =
      id === 'ball-bounce'
        ? `bounce-${o.ball ?? 'football'}-${o.surface ?? 'concrete'}`
        : id;
    const steady = STEADY.test(id);
    this.play(name, {
      bus: INTERFACE.test(id) ? 'ui' : 'effects',
      at: o.at,
      // No hit is as loud as the one before it (one decibel up or down).
      gain: hitGain(strength) * (steady ? 1 : 0.89 + Math.random() * 0.22),
      cutoff: steady ? 20000 : hitCutoff(strength),
      rate: steady ? 1 : 0.97 + Math.random() * 0.06,
      delay: o.delay ?? 0,
      vital: true,
    });
  }

  /** True where people pray and while Jummah begins: no duff then. */
  quiet: () => boolean = () => false;

  /** Play one take of a library sound. False when it cannot (yet). */
  play(name: string, o: PlayOptions = {}): boolean {
    if (DUFF.test(name) && this.quiet())
      return this.play('ui-click', {
        bus: 'ui',
        vital: true,
        delay: o.delay ?? 0,
        gain: 0.5,
      });
    const ctx = this.out;
    if (!ctx || !this.buses || !this.bank) return false;
    const takes = this.takes(name);
    if (!takes) return false;
    const now = ctx.currentTime;
    const starts = now + (o.delay ?? 0);
    // The same hit reported twice by physics is one hit.
    const who = o.by ?? name;
    if (starts - (this.lastTime.get(who) ?? -1) < 0.028) return false;
    const [ref, far] = o.range ?? rangeOf(name);
    const bus = o.bus ?? 'effects';
    const level = o.gain ?? 1;

    const voice = this.freeVoice(now, o.vital ?? false);
    if (!voice) {
      this.stats.dropped += 1;
      return false;
    }
    voice.placed = Boolean(o.at);
    voice.even = o.even ?? false;
    voice.level = level;
    voice.limit = o.cutoff ?? 20000;
    voice.ref = ref;
    voice.far = far;
    voice.vx = o.move?.[0] ?? 0;
    voice.vz = o.move?.[1] ?? 0;
    voice.path.outside = !this.indoors;
    voice.path.gain = 1;
    voice.path.cutoff = 20000;
    let g = level,
      p = o.pan ?? 0,
      c = voice.limit;
    if (o.at) {
      [voice.x, voice.y, voice.z] = o.at;
      this.director?.path(voice.x, voice.y, voice.z, voice.path);
      const h = this.hear(voice);
      g = h.gain;
      p = h.pan;
      c = h.cutoff;
      // Too far to be heard: do not spend a voice on it.
      if (g < SILENT && !voice.vx && !voice.vz) return false;
    }
    this.lastTime.set(who, starts);
    this.recent[this.played % this.recent.length] = name;
    this.played += 1;

    const take = nextTake(
      takes.length,
      this.lastTake.get(who) ?? -1,
      Math.random(),
    );
    this.lastTake.set(who, take);
    const buffer = takes[take];
    if (!buffer) return false;

    const b = this.buses[bus];
    const port =
      voice.path.outside && bus !== 'ui'
        ? bus === 'effects' && STANDS.test(name)
          ? this.stands!
          : b.outside
        : b.inside;
    if (voice.port !== port) {
      if (voice.port) voice.pan.disconnect();
      voice.pan.connect(port);
      voice.port = port;
    }
    put(voice.gain.gain, g, now);
    put(voice.pan.pan, p, now);
    put(voice.low.frequency, c, now);
    voice.g = g;
    voice.p = p;
    voice.c = c;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const rate = o.rate ?? 1;
    source.playbackRate.value = rate;
    source.connect(voice.low);
    source.start(starts);
    voice.source = source;
    voice.starts = starts;
    voice.ends = starts + buffer.duration / rate + 0.03;
    return true;
  }

  /** All takes of a library sound; ordered at once when they are not there. */
  takes(name: string): readonly AudioBuffer[] | undefined {
    const takes = this.bank?.get(name);
    const group = takes ? undefined : groupOf(name);
    if (group) this.bank?.want(group, true);
    return takes;
  }

  /** A loop of the library on a bus; silent until it gets a level. */
  loop(name: string, take = 0, bus: BusId = 'ambience'): Loop {
    const loop = new LoopVoice(this, name, take, bus);
    this.loops.push(loop);
    return loop;
  }

  /** How walls dull everything on the "outside" inputs. */
  setWalls(cutoff: number, gain: number, seconds = 0.12) {
    const t = this.out?.currentTime;
    if (t === undefined || !this.buses) return;
    for (const id of BUSES) {
      if (id === 'ui') continue;
      const b = this.buses[id];
      b.wall.frequency.setTargetAtTime(cutoff, t, seconds);
      b.wallGain.gain.setTargetAtTime(gain, t, seconds);
      // A muffled outside does not excite the room.
      b.outsideSend.gain.setTargetAtTime(cutoff > 15000 ? 1 : 0, t, seconds);
    }
  }

  /** Cross-fade to the echo of another kind of place. */
  setSpace(space: SpaceKind) {
    const ctx = this.out;
    if (!ctx || space === this.space || ctx.currentTime < this.echoReady)
      return;
    const buffer = this.bank?.get(`space-${space}`)?.[0];
    if (!buffer) return;
    const t = ctx.currentTime;
    const old = this.echoes[this.echo]!;
    this.echo = 1 - this.echo;
    const now = this.echoes[this.echo]!;
    now.node.buffer = buffer;
    this.sends?.connect(now.node);
    this.spent = this.space ? old.node : undefined;
    put(old.gain.gain, old.gain.gain.value, t);
    old.gain.gain.setTargetAtTime(0, t, 0.14);
    put(now.gain.gain, now.gain.gain.value, t);
    now.gain.gain.setTargetAtTime(1, t, 0.14);
    this.space = space;
    this.echoReady = t + 0.9; // the old one is silent by then
  }

  /** What is playing, for tests and the dev overlay. */
  report() {
    const n = this.recent.length;
    return {
      loops: this.loops.filter((l) => l.playing).map((l) => l.id),
      /** The last single sounds, oldest first. */
      recent: Array.from(
        { length: Math.min(n, this.played) },
        (_, i) => this.recent[(Math.max(0, this.played - n) + i) % n]!,
      ),
      voices: this.stats.voices,
      dropped: this.stats.dropped,
      megabytes: Math.round(this.bank?.size ?? 0),
      /** Sounds that are real recordings by now. */
      recorded: this.bank?.recorded ?? [],
      echo: this.space,
    };
  }

  /** Quieter world while a menu is open (interface sounds stay). */
  setDuck(gain: number) {
    this.duck = gain;
    this.quieten(0.18);
  }

  /** Softer campus at the quiet spot and under a recitation; slowly. */
  setCalm(gain: number) {
    if (gain === this.calm) return;
    this.calm = gain;
    this.quieten(0.9);
  }

  private quieten(seconds: number) {
    const t = this.out?.currentTime;
    if (t !== undefined)
      this.world?.gain.setTargetAtTime(this.duck * this.calm, t, seconds);
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.unsubscribe?.();
    this.director?.dispose();
    this.director = undefined;
    this.bank?.dispose();
    this.bank = undefined;
    void this.ctx?.close();
    this.ctx = undefined;
    this.out = undefined;
    this.voices = [];
    this.loops = [];
    this.echoes = [];
    this.space = undefined as never;
    this.volumes = { ...UNSET };
  }

  // ---- inside ----

  /** Used by loops. */
  port(bus: BusId, outside: boolean): AudioNode | undefined {
    const b = this.buses?.[bus];
    return outside ? b?.outsideBed : b?.insideBed;
  }
  get context() {
    return this.out;
  }
  pathOf(x: number, y: number, z: number, out: SoundPath) {
    out.outside = !this.indoors;
    out.cutoff = 20000;
    out.gain = 1;
    this.director?.path(x, y, z, out);
  }

  /** Loudness, side and brightness of a source from where the camera is. */
  hear(s: {
    x: number;
    y: number;
    z: number;
    ref: number;
    far: number;
    level: number;
    limit: number;
    even: boolean;
    path: SoundPath;
    line?: boolean;
  }) {
    const e = this.ear;
    const dx = s.x - e.x,
      dy = s.y - e.y,
      dz = s.z - e.z;
    const flat = Math.hypot(dx, dz);
    const d = Math.hypot(flat, dy);
    const near = s.ref / Math.max(d, s.ref);
    const side = flat > 0.01 ? (dx * e.rx + dz * e.rz) / flat : 0;
    // Forward is (rz, -rx) turned a quarter: behind the head it is duller.
    const front = flat > 0.01 ? (dx * e.rz - dz * e.rx) / flat : 1;
    const wide = flat / (flat + 0.7);
    const h = this.heard;
    h.gain =
      s.level *
      s.path.gain *
      (s.even ? 1 : (s.line ? Math.sqrt(near) : near) * reach(d, s.far));
    h.pan = side * wide * 0.9;
    h.cutoff = Math.min(
      s.limit,
      s.path.cutoff,
      airCutoff(d) * (1 - 0.4 * wide * Math.max(0, -front)),
    );
    return h;
  }

  private follow(v: Voice, now: number) {
    if (v.vx || v.vz) {
      v.x += v.vx * 0.06;
      v.z += v.vz * 0.06;
    }
    if (v.ends - v.starts > 3) this.director?.path(v.x, v.y, v.z, v.path);
    const h = this.hear(v);
    if (Math.abs(h.gain - v.g) > 0.02 * Math.max(v.g, 0.01)) {
      v.g = h.gain;
      v.gain.gain.setTargetAtTime(h.gain, now, 0.03);
    }
    if (Math.abs(h.pan - v.p) > 0.01) {
      v.p = h.pan;
      v.pan.pan.setTargetAtTime(h.pan, now, 0.03);
    }
    if (Math.abs(h.cutoff - v.c) > 0.04 * v.c) {
      v.c = h.cutoff;
      v.low.frequency.setTargetAtTime(h.cutoff, now, 0.04);
    }
  }

  private freeVoice(now: number, vital: boolean): Voice | undefined {
    const n = vital ? VOICES : VOICES - KEPT_BACK;
    for (let i = 0; i < n; i += 1) {
      const v = this.voices[i]!;
      if (v.ends > now) continue;
      v.source?.disconnect();
      v.source = undefined;
      return v;
    }
    return undefined;
  }

  private bus(
    ctx: BaseAudioContext,
    to: AudioNode,
    sends?: AudioNode,
    floor = 0,
  ): Bus {
    /** Cuts everything below `floor` on the way to a node. */
    const above = (next: AudioNode): AudioNode => {
      if (!floor) return next;
      const high = ctx.createBiquadFilter();
      high.type = 'highpass';
      high.Q.value = -3;
      high.frequency.value = floor;
      high.connect(next);
      return high;
    };
    const g = () => ctx.createGain();
    const wall = ctx.createBiquadFilter();
    wall.type = 'lowpass';
    wall.Q.value = -3; // dB: no bump at the edge
    wall.frequency.value = 20000;
    slow(wall.frequency);
    const b: Bus = {
      volume: g(),
      outside: g(),
      inside: g(),
      outsideBed: g(),
      insideBed: g(),
      wall,
      wallGain: g(),
      send: g(),
      outsideSend: g(),
    };
    b.volume.gain.value = 0;
    b.send.gain.value = 0;
    b.outside.connect(wall);
    b.outsideBed.connect(wall);
    wall.connect(b.wallGain).connect(b.volume);
    b.inside.connect(b.volume);
    b.insideBed.connect(b.volume);
    b.volume.connect(above(to));
    if (sends) {
      b.inside.connect(b.send);
      b.outside.connect(b.outsideSend).connect(b.send);
      b.send.connect(above(sends));
    }
    return b;
  }

  private onVisibility = () => {
    if (!this.ctx) return;
    // Nothing to hear from a tab in the background, and no CPU for it.
    if (document.hidden) void this.ctx.suspend();
    else void this.ctx.resume();
  };
}

const named = (how: string) =>
  Object.fromEntries(SURFACES.map((s) => [s, `${how}-${s}`])) as Record<
    Surface,
    string
  >;
const RECORDED = named('foot');
const WALKS = named('step');
const RUNS = named('run');

const SAME: Record<OneShot, SoundId> = {
  kick: 'ball-kick',
  impact: 'ball-bounce',
  door: 'door-open',
  bell: 'bell',
  click: 'ui-click',
  swing: 'swing',
};

let groupIndex: Map<string, GroupId> | undefined;
function groupOf(name: string): GroupId | undefined {
  groupIndex ??= new Map(
    GROUPS.flatMap((g) => namesOf(g).map((n) => [n, g] as const)),
  );
  return groupIndex.get(name);
}

function newVoice(ctx: BaseAudioContext): Voice {
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.Q.value = -3;
  slow(low.frequency);
  const gain = ctx.createGain();
  const pan = ctx.createStereoPanner();
  low.connect(gain).connect(pan);
  return {
    low,
    gain,
    pan,
    ends: -1,
    starts: -1,
    placed: false,
    even: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vz: 0,
    ref: 1,
    far: 1,
    level: 1,
    limit: 20000,
    path: { outside: true, cutoff: 20000, gain: 1 },
    g: 0,
    p: 0,
    c: 20000,
  };
}

class LoopVoice implements Loop {
  private low?: BiquadFilterNode;
  private gain?: GainNode;
  private pan?: StereoPannerNode;
  private source?: AudioBufferSourceNode | undefined;
  /** Between source and filter, to pass from one recording to another. */
  private fade?: GainNode | undefined;
  private port?: AudioNode | undefined;
  private quietSince = Infinity;
  private g = 0;
  private p = 0;
  private c = 20000;
  private readonly spot = {
    x: 0,
    y: 0,
    z: 0,
    ref: 1,
    far: 1,
    level: 0,
    limit: 20000,
    even: false,
    line: false,
    path: { outside: true, cutoff: 20000, gain: 1 } as SoundPath,
  };

  constructor(
    private readonly engine: AudioEngine,
    readonly id: string,
    private readonly take: number,
    private readonly bus: BusId,
  ) {}

  get playing() {
    return Boolean(this.source);
  }

  freed = false;
  free() {
    this.bed(0);
    this.freed = true;
  }

  bed(level: number, cutoff = 20000) {
    this.set(level, 0, cutoff, true, !INSIDE.test(this.id));
  }

  point(
    x: number,
    y: number,
    z: number,
    level: number,
    ref: number,
    far: number,
    options?: { line?: boolean; around?: number },
  ) {
    const s = this.spot;
    s.x = x;
    s.y = y;
    s.z = z;
    s.level = level;
    s.ref = ref;
    s.far = far;
    s.line = options?.line ?? false;
    if (!(level > 0)) return this.set(0, this.p, this.c, false, true);
    this.engine.pathOf(x, y, z, s.path);
    const h = this.engine.hear(s);
    const turn = options?.around ?? 0;
    const pan = h.pan * (1 - Math.abs(turn)) + turn;
    this.set(h.gain, pan, h.cutoff, false, s.path.outside);
  }

  /** Stop the source some time after it has faded out. */
  rest(now: number) {
    if (!this.source || now - this.quietSince < 2.5) return;
    this.source.stop();
    this.fade?.disconnect();
    this.source = this.fade = undefined;
    this.pan?.disconnect();
    this.gain?.disconnect();
    this.port = undefined;
  }

  private set(
    level: number,
    pan: number,
    cutoff: number,
    bed: boolean,
    outside: boolean,
  ) {
    const ctx = this.engine.context;
    if (!ctx) return;
    const t = ctx.currentTime;
    // Not worth a voice below this; the gap stops it from flickering.
    if (level < (this.quietSince === Infinity && this.source ? 0.008 : 0.014)) {
      if (!this.source || this.quietSince < Infinity) return;
      this.quietSince = t;
      this.g = 0;
      this.gain!.gain.setTargetAtTime(0, t, 0.35);
      return;
    }
    // No echo for loops: they already fill their place, and an echo that
    // never rests is the most expensive thing on this desk.
    const port = this.engine.port(this.bus, outside);
    if (!port) return;
    if (!this.source && !this.begin(ctx, t, bed)) return;
    this.quietSince = Infinity;
    // The real recording has arrived while the computed one is playing.
    const best = this.engine.bank?.get(this.id)?.[this.take];
    if (best && best !== this.source!.buffer) this.pour(ctx, t, best);
    if (port !== this.port) {
      const last = this.last(bed);
      if (this.port) last.disconnect();
      last.connect(port);
      this.port = port;
    }
    if (Math.abs(level - this.g) > 0.015 * Math.max(this.g, 0.02)) {
      this.g = level;
      this.gain!.gain.setTargetAtTime(level, t, 0.22);
    }
    if (!bed && Math.abs(pan - this.p) > 0.008) {
      this.p = pan;
      this.pan!.pan.setTargetAtTime(pan, t, 0.06);
    }
    if (Math.abs(cutoff - this.c) > 0.03 * this.c) {
      this.c = cutoff;
      this.low!.frequency.setTargetAtTime(cutoff, t, 0.12);
    }
  }

  private last(bed: boolean): AudioNode {
    return bed ? this.gain! : this.pan!;
  }

  private begin(ctx: BaseAudioContext, t: number, bed: boolean): boolean {
    const buffer = this.engine.bank?.get(this.id)?.[this.take];
    if (!buffer) {
      const group = groupOf(this.id);
      if (group) this.engine.bank?.want(group);
      return false;
    }
    if (!this.low) {
      this.low = ctx.createBiquadFilter();
      this.low.type = 'lowpass';
      this.low.Q.value = -3;
      this.low.frequency.value = this.c; // a new filter starts at 350 Hz
      slow(this.low.frequency);
      this.gain = ctx.createGain();
      this.pan = ctx.createStereoPanner();
      this.low.connect(this.gain);
    }
    if (!bed) this.gain!.connect(this.pan!);
    put(this.gain!.gain, 0, t);
    this.g = 0;
    this.pour(ctx, t, buffer);
    return true;
  }
  /** Starts a buffer; one that is playing fades out under it. */
  private pour(ctx: BaseAudioContext, t: number, buffer: AudioBuffer) {
    const { source: old, fade: before } = this;
    const source = ctx.createBufferSource(),
      fade = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    if (old && before) {
      fade.gain.value = 0;
      fade.gain.setTargetAtTime(1, t, 0.4);
      before.gain.setTargetAtTime(0, t, 0.4);
      old.onended = () => before.disconnect();
      old.stop(t + 2.5);
    }
    source.connect(fade).connect(this.low!);
    source.start(t, Math.random() * buffer.duration);
    this.source = source;
    this.fade = fade;
  }
}

/** Beds that belong to a room; every other bed is outdoors. */
const INSIDE = /^(room|room-rain|corridor|hush|fans|ceiling-fan)$/;
