import { create } from 'zustand';
import { AudioEngine } from '../world/audio-engine';
import type { OneShot, Vec3 } from '../world/audio-engine';

// M12: one audio engine for the app, plus a few readouts for the dev
// overlay and tests (updated a few times a second, never per frame).

export const audioEngine = new AudioEngine();

/** Play a one-shot sound (positional when `at` is given). */
export const sfx = (kind: OneShot, at?: Vec3) => audioEngine.oneShot(kind, at);

export interface AudioReadout {
  state: 'off' | 'running' | 'suspended' | 'unsupported';
  /** Audible layers, loudest first: "birds 0.55, wind 0.20". */
  mix: string;
  surface: string;
  footsteps: number;
  lastCue: string;
}

export const useAudioStore = create<AudioReadout>(() => ({
  state: 'off',
  mix: '',
  surface: '',
  footsteps: 0,
  lastCue: '',
}));
