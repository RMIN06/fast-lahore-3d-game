import { LAYERS } from '../systems/audio';
import type { Layer, Mix, Surface } from '../systems/audio';

// M12 Web Audio engine: every sound is synthesised at runtime (own work, no
// audio files ship). Ambience layers loop and cross-fade to the mix that
// src/systems/audio.ts decides; one-shots (footsteps, kicks, doors, bells,
// the Jummah chime) are short synthesised events, positional where given.

export type OneShot =
  'kick' | 'impact' | 'door' | 'bell' | 'jummah' | 'click' | 'swing';
export type Vec3 = [number, number, number];

export interface Volumes {
  master: number;
  ambience: number;
  effects: number;
  ui: number;
}

const FADE = 0.6; // seconds to cross-fade ambience

export class AudioEngine {
  ctx?: AudioContext;
  private master?: GainNode;
  private buses?: { ambience: GainNode; effects: GainNode; ui: GainNode };
  private layers = new Map<Layer, GainNode>();
  private noise?: AudioBuffer;
  private reverb?: ConvolverNode;
  private reverbSend?: GainNode;
  private targets: Mix = Object.fromEntries(LAYERS.map((l) => [l, 0])) as Mix;
  private nextChirp = 0;
  private nextBounce = 0;
  /** Counters for the dev overlay and tests. */
  readonly stats = { footsteps: 0, oneShots: 0, lastSurface: '', lastCue: '' };

  /** Create the context (must follow a user gesture: autoplay rules). */
  start(): boolean {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return true;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return false;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.buses = {
      ambience: ctx.createGain(),
      effects: ctx.createGain(),
      ui: ctx.createGain(),
    };
    for (const bus of Object.values(this.buses)) bus.connect(this.master);
    this.noise = this.makeNoise(2);
    // Indoor reverb for effects (corridor feel): a generated decaying impulse.
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(1.4);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0;
    this.reverbSend.connect(this.reverb).connect(this.buses.effects);
    for (const layer of LAYERS) this.layers.set(layer, this.buildLayer(layer));
    return true;
  }

  get running() {
    return this.ctx?.state === 'running';
  }

  setVolumes(v: Volumes) {
    if (!this.ctx || !this.master || !this.buses) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.master, t, 0.05);
    this.buses.ambience.gain.setTargetAtTime(v.ambience, t, 0.05);
    this.buses.effects.gain.setTargetAtTime(v.effects, t, 0.05);
    this.buses.ui.gain.setTargetAtTime(v.ui, t, 0.05);
  }

  /** Cross-fade ambience toward a mix; indoors adds reverb to effects. */
  setMix(mix: Mix, indoors: boolean) {
    if (!this.ctx) return;
    this.targets = mix;
    const t = this.ctx.currentTime;
    for (const [layer, gain] of this.layers)
      gain.gain.setTargetAtTime(mix[layer], t, FADE / 3);
    this.reverbSend?.gain.setTargetAtTime(indoors ? 0.35 : 0, t, 0.2);
  }

  get mix(): Mix {
    return { ...this.targets };
  }

  /** Listener at the camera. */
  setListener(p: Vec3, yaw: number) {
    const l = this.ctx?.listener;
    if (!l || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(p[0], t);
      l.positionY.setValueAtTime(p[1], t);
      l.positionZ.setValueAtTime(p[2], t);
      l.forwardX.setValueAtTime(-Math.sin(yaw), t);
      l.forwardY.setValueAtTime(0, t);
      l.forwardZ.setValueAtTime(-Math.cos(yaw), t);
    } else l.setPosition(p[0], p[1], p[2]);
  }

  /** Scheduled ambience events (bird chirps, distant ball bounces). */
  tick(now: number) {
    if (!this.ctx || !this.buses) return;
    if (this.targets.birds > 0.05 && now >= this.nextChirp) {
      this.birdSong(this.targets.birds);
      this.nextChirp =
        now + 1.5 + (Math.random() * 5) / (0.5 + this.targets.birds);
    }
    if (this.targets.court > 0.05 && now >= this.nextBounce) {
      this.thump(
        this.buses.ambience,
        0.25 * this.targets.court,
        110 + Math.random() * 40,
      );
      this.nextBounce =
        now + 0.4 + (Math.random() * 2.5) / (0.3 + this.targets.court);
    }
  }

  footstep(surface: Surface, gain = 0.5) {
    if (!this.ctx || !this.buses || !this.noise) return;
    this.stats.footsteps += 1;
    this.stats.lastSurface = surface;
    const f: Record<Surface, [BiquadFilterType, number, number, number]> = {
      // filter type, frequency, length (s), loudness
      grass: ['lowpass', 1300, 0.12, 0.55],
      paving: ['bandpass', 1900, 0.06, 0.7],
      tile: ['highpass', 1500, 0.05, 0.6],
      stairs: ['bandpass', 650, 0.09, 0.8],
      carpet: ['lowpass', 500, 0.08, 0.35],
      asphalt: ['bandpass', 1200, 0.07, 0.6],
      clay: ['lowpass', 900, 0.1, 0.5],
    };
    const [type, freq, length, loud] = f[surface];
    this.noiseBurst(
      this.buses.effects,
      type,
      freq * (0.9 + Math.random() * 0.2),
      length,
      loud * gain,
      true,
    );
  }

  oneShot(kind: OneShot, at?: Vec3) {
    if (!this.ctx || !this.buses) return;
    this.stats.oneShots += 1;
    if (kind === 'bell' || kind === 'jummah') this.stats.lastCue = kind;
    const out = at
      ? this.panner(at, kind === 'bell' || kind === 'jummah' ? 60 : 25)
      : this.buses.effects;
    switch (kind) {
      case 'kick':
        this.thump(out, 0.8, 80);
        this.noiseBurst(out, 'highpass', 2500, 0.03, 0.3);
        break;
      case 'impact':
        this.thump(out, 0.5, 130);
        break;
      case 'swing':
        this.noiseBurst(out, 'bandpass', 900, 0.25, 0.25);
        break;
      case 'door':
        this.creak(out);
        break;
      case 'click':
        this.tone(this.buses.ui, 1800, 0.04, 0.15, 'square');
        break;
      case 'bell':
        // Electric class bell: a bright inharmonic ring, three pulses.
        for (let i = 0; i < 3; i += 1)
          this.bellTone(out, 880, 0.45, i * 0.55, 0.9);
        break;
      case 'jummah':
        // A gentle, respectful chime (not a voice): three low tones.
        [392, 330, 294].forEach((hz, i) =>
          this.bellTone(out, hz, 0.35, i * 1.1, 3.5),
        );
        break;
    }
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = undefined;
    this.layers.clear();
  }

  // ---- synthesis helpers ----

  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(
      1,
      ctx.sampleRate * seconds,
      ctx.sampleRate,
    );
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private makeImpulse(seconds: number) {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(
      2,
      ctx.sampleRate * seconds,
      ctx.sampleRate,
    );
    for (let c = 0; c < 2; c += 1) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < d.length; i += 1)
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    return buffer;
  }

  private loopNoise() {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise!;
    src.loop = true;
    src.start();
    return src;
  }

  private lfo(rate: number, depth: number, target: AudioParam) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.value = rate;
    const g = ctx.createGain();
    g.gain.value = depth;
    osc.connect(g).connect(target);
    osc.start();
  }

  /** A looping ambience layer, silent until its gain is raised. */
  private buildLayer(layer: Layer): GainNode {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.buses!.ambience);
    const filter = ctx.createBiquadFilter();
    const shape = ctx.createGain();
    shape.gain.value = 1;
    switch (layer) {
      case 'wind':
        filter.type = 'lowpass';
        filter.frequency.value = 400;
        this.lfo(0.08, 250, filter.frequency);
        this.loopNoise().connect(filter).connect(shape).connect(out);
        shape.gain.value = 0.6;
        break;
      case 'room':
        filter.type = 'lowpass';
        filter.frequency.value = 180;
        this.loopNoise().connect(filter).connect(shape).connect(out);
        shape.gain.value = 0.5;
        break;
      case 'hush':
        filter.type = 'bandpass';
        filter.frequency.value = 700;
        filter.Q.value = 0.4;
        this.loopNoise().connect(filter).connect(shape).connect(out);
        shape.gain.value = 0.25;
        break;
      case 'traffic':
      case 'chatter': {
        // Murmur: band-passed noise (speech-like formants) with uneven swells.
        filter.type = 'bandpass';
        filter.frequency.value = layer === 'chatter' ? 600 : 350;
        filter.Q.value = 0.8;
        const second = ctx.createBiquadFilter();
        second.type = 'bandpass';
        second.frequency.value = layer === 'chatter' ? 1700 : 900;
        const src = this.loopNoise();
        src.connect(filter).connect(shape);
        src.connect(second).connect(shape);
        shape.gain.value = 0.5;
        this.lfo(layer === 'chatter' ? 3.1 : 0.7, 0.25, shape.gain);
        this.lfo(layer === 'chatter' ? 4.7 : 1.3, 0.15, shape.gain);
        shape.connect(out);
        break;
      }
      case 'crickets': {
        // A high tone pulsed fast, gated by a slower chirp rhythm.
        const osc = ctx.createOscillator();
        osc.frequency.value = 4600;
        const pulse = ctx.createGain();
        pulse.gain.value = 0;
        osc.connect(pulse).connect(shape).connect(out);
        this.lfo(28, 0.5, pulse.gain);
        shape.gain.value = 0.12;
        this.lfo(0.9, 0.12, shape.gain);
        osc.start();
        break;
      }
      case 'birds':
      case 'court':
        // Event-driven (see tick); the layer gain scales them.
        shape.connect(out);
        break;
    }
    return out;
  }

  private panner(at: Vec3, distance: number) {
    const ctx = this.ctx!;
    const p = ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = 2;
    p.maxDistance = distance;
    p.rolloffFactor = 1;
    if (p.positionX) {
      p.positionX.value = at[0];
      p.positionY.value = at[1];
      p.positionZ.value = at[2];
    } else p.setPosition(at[0], at[1], at[2]);
    p.connect(this.buses!.effects);
    if (this.reverbSend) p.connect(this.reverbSend);
    return p;
  }

  private envelope(gain: GainNode, peak: number, length: number, delay = 0) {
    const t = this.ctx!.currentTime + delay;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    return t;
  }

  private noiseBurst(
    out: AudioNode,
    type: BiquadFilterType,
    freq: number,
    length: number,
    peak: number,
    reverb = false,
  ) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    src.connect(f).connect(g).connect(out);
    if (reverb && this.reverbSend) g.connect(this.reverbSend);
    const t = this.envelope(g, peak, length);
    src.start(t, Math.random());
    src.stop(t + length + 0.05);
  }

  private tone(
    out: AudioNode,
    hz: number,
    length: number,
    peak: number,
    type: OscillatorType = 'sine',
    delay = 0,
  ) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    const g = ctx.createGain();
    osc.connect(g).connect(out);
    const t = this.envelope(g, peak, length, delay);
    osc.start(t);
    osc.stop(t + length + 0.05);
    return osc;
  }

  private thump(out: AudioNode, peak: number, hz: number) {
    const osc = this.tone(out, hz, 0.18, peak);
    osc.frequency.exponentialRampToValueAtTime(
      hz * 0.5,
      this.ctx!.currentTime + 0.15,
    );
  }

  private bellTone(
    out: AudioNode,
    hz: number,
    peak: number,
    delay: number,
    length: number,
  ) {
    // Inharmonic partials of a struck bell.
    [1, 2.76, 5.4].forEach((k, i) =>
      this.tone(out, hz * k, length / (i + 1), peak / (i + 1.5), 'sine', delay),
    );
  }

  private creak(out: AudioNode) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 6;
    const g = ctx.createGain();
    osc.connect(f).connect(g).connect(out);
    const t = this.envelope(g, 0.12, 0.45);
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.linearRampToValueAtTime(120, t + 0.4);
    osc.start(t);
    osc.stop(t + 0.5);
    this.thump(out, 0.4, 70);
  }

  private birdSong(level: number) {
    const ctx = this.ctx!;
    const notes = 2 + Math.floor(Math.random() * 4);
    const base = 2600 + Math.random() * 2000;
    for (let i = 0; i < notes; i += 1) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.connect(g).connect(this.layers.get('birds')!);
      const t = this.envelope(g, 0.18 * level + 0.05, 0.12, i * 0.16);
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(
        base * (1.3 + Math.random() * 0.4),
        t + 0.09,
      );
      osc.start(t);
      osc.stop(t + 0.15);
    }
  }
}
