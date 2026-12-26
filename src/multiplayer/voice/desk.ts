import { useAppStore } from '../../state/app-store';

// One sound output for all voices, beside the game's own: always 48000 samples
// a second, as the voices travel, so that the pieces join without a seam.

export const RATE = 48_000;
/** Voices, against the campus around them. */
const LOUD = 0.9;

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
      /** Times a voice began or went on after a hole. */
      holes: 0,
      /** Pieces that were left out to catch up. */
      left: 0,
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
      // The smallest buffers run dry while the campus is drawn, and crackle.
      latencyHint: 0.06,
    });
    const voices = ctx.createGain();
    // Three at once must not crackle; one alone passes as it is.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.release.value = 0.15;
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
