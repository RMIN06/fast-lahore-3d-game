import { useAppStore } from '../../state/app-store';

// One sound output for all voices, beside the game's own: always 48000 samples
// a second, as the voices travel, so that the pieces join without a seam.

export const RATE = 48_000;
/** Voices, against the campus around them. */
const LOUD = 1.4;

interface Desk {
  ctx: AudioContext;
  /** Everybody goes in here; it follows the game's volume. */
  voices: GainNode;
}
let desk: Desk | undefined;
let stopVolume: (() => void) | undefined;

/** For the browser tests; times in ms of the clock on the wall, by piece number. */
export const seen = import.meta.env.DEV
  ? {
      caught: [] as number[],
      played: [] as number[],
      /** Pieces that did not join the one before exactly. */
      seams: 0,
      packets: 0,
      bytes: 0,
      meter: undefined as AnalyserNode | undefined,
      track: undefined as MediaStreamTrack | undefined,
      /** Undefined when closed. */
      output: () => desk?.ctx.state,
    }
  : undefined;
if (seen) Object.assign(window, { __voice: seen });

export function openDesk(): Desk {
  if (!desk) {
    const ctx = new AudioContext({
      sampleRate: RATE,
      latencyHint: 'interactive',
    });
    const voices = ctx.createGain();
    // Three at once must not crackle.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    voices.connect(limiter).connect(ctx.destination);
    const follow = () =>
      voices.gain.setTargetAtTime(
        useAppStore.getState().settings.volume * LOUD,
        ctx.currentTime,
        0.05,
      );
    follow();
    stopVolume = useAppStore.subscribe(follow);
    if (seen) limiter.connect((seen.meter = ctx.createAnalyser()));
    desk = { ctx, voices };
  }
  if (desk.ctx.state === 'suspended') void desk.ctx.resume();
  return desk;
}

export function closeDesk(): void {
  stopVolume?.();
  void desk?.ctx.close();
  desk = undefined;
}
