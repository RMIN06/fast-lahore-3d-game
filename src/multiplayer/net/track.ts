import { POSE_STATES, SAMPLE_MS } from '../protocol';
import type { PoseState, Sample } from '../protocol';

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: PoseState;
  /** Of the vehicle, at the wheel. */
  colour?: number | undefined;
}

/** Friends are shown this far in the past: one bundle and some unsteadiness of the net. */
export const DELAY_MS = 400;
/** More than this in one step is a teleport. */
const JUMP_M = 3;
/** A longer gap means that nothing was sent because the friend stood still. */
const GAP_MS = 3 * SAMPLE_MS;
/** No news in the middle of a step: stop the legs. */
const STALE_MS = 300;
/** Off by more than this: set the clock anew instead of running faster or slower. */
const RESET_MS = 1000;
const MAX_KEPT = 64;

/** The way of one friend, made smooth out of samples that arrive unevenly. */
export class Track {
  private samples: Sample[] = [];
  /** Own clock minus the clock of the friend, without the delays of the net. */
  private offset = 0;
  /** Moment of the friend that is shown now. */
  private shown = 0;
  private asked?: number | undefined;

  /** `now` in ms, from the same clock as in `at`. */
  push(samples: readonly Sample[], now: number) {
    const newest = samples.at(-1);
    if (!newest) return;
    const known = this.samples.at(-1);
    // The friend's page was loaded again: his clock starts anew.
    if (known && newest[0] < known[0]) this.samples = [];
    const fresh = this.samples.length === 0;
    const offset = now - newest[0];
    const off = offset - this.offset;
    // The quickest message knows the clock best; slower ones move it a little.
    this.offset =
      fresh || off < 0 || off > RESET_MS ? offset : this.offset + off * 0.05;
    if (fresh) this.asked = undefined;
    for (const s of samples)
      if (s[0] > (this.samples.at(-1)?.[0] ?? -1)) this.samples.push(s);
    if (this.samples.length > MAX_KEPT)
      this.samples.splice(0, this.samples.length - MAX_KEPT);
  }

  /** Writes the place at `now` into `out`; false as long as nothing is known. */
  at(now: number, out: TrackPoint): boolean {
    const { samples } = this;
    if (!samples.length) return false;
    const target = now - this.offset - DELAY_MS;
    const off = target - this.shown;
    const passed = now - (this.asked ?? now);
    if (this.asked === undefined || Math.abs(off) > RESET_MS + passed)
      this.shown = target;
    else {
      const rest = off - passed;
      this.shown +=
        passed * (1 + Math.min(0.25, Math.max(-0.25, rest / RESET_MS)));
    }
    this.asked = now;

    while (samples.length > 1 && samples[1]![0] <= this.shown) samples.shift();
    const a = samples[0]!;
    const b = samples[1];
    let f = 0;
    if (b) {
      const from = b[0] - a[0] > GAP_MS ? b[0] - SAMPLE_MS : a[0];
      f = Math.min(1, Math.max(0, (this.shown - from) / (b[0] - from)));
      // Only those in a vehicle have a seventh number, and their place is that of
      // the vehicle: nobody slides from its door into its middle.
      if (
        a.length !== b.length ||
        Math.hypot(b[1] - a[1], b[2] - a[2], b[3] - a[3]) > JUMP_M
      )
        f = 0;
    }
    const to = b ?? a;
    out.x = a[1] + (to[1] - a[1]) * f;
    out.y = a[2] + (to[2] - a[2]) * f;
    out.z = a[3] + (to[3] - a[3]) * f;
    const turn = to[4] - a[4];
    out.yaw = a[4] + Math.atan2(Math.sin(turn), Math.cos(turn)) * f;
    out.state = POSE_STATES[f > 0.5 ? to[5] : a[5]]!;
    out.colour = f > 0.5 ? to[6] : a[6];
    if (
      !b &&
      this.shown > a[0] + STALE_MS &&
      (out.state === 'walk' || out.state === 'run')
    )
      out.state = 'idle';
    return true;
  }
}
