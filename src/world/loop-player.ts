import type { AudioEngine } from './audio-engine';
import type { BusId } from './audio-engine';

/** How long to wait for a sound that is still being worked out (ms). */
const PATIENCE = 30_000,
  LOOK = 80;

/**
 * Plays one long loop of the sound library at the player's ear: the duff on the
 * phone, the campus radio. It remembers where it was when it was halted.
 */
export class LoopPlayer {
  private loop: { id: string; buffer: AudioBuffer } | undefined;
  private source: AudioBufferSourceNode | undefined;
  private amp: GainNode | undefined;
  /** Where the loop is (s), and when that was. */
  private offset = 0;
  private since = 0;
  private turn = 0;

  constructor(
    private readonly engine: AudioEngine,
    private readonly bus: BusId,
  ) {}

  private desk() {
    const { ctx } = this.engine;
    const out = this.engine.port(this.bus, false);
    return ctx && out ? { ctx, out } : undefined;
  }
  get playing(): boolean {
    return Boolean(this.source);
  }
  /** Seconds into the loop. */
  position(): number {
    const long = this.loop?.buffer.duration;
    if (!long) return 0;
    const { ctx } = this.engine;
    const more = this.source && ctx ? ctx.currentTime - this.since : 0;
    return (this.offset + more) % long;
  }

  /** The loop from the library; it is ordered when it is not there yet. */
  private async fetch(id: string, turn: number) {
    for (let waited = 0; waited < PATIENCE; waited += LOOK) {
      const buffer = this.engine.takes(id)?.[0];
      if (buffer) return buffer;
      if (!this.desk()) return undefined;
      await new Promise((done) => setTimeout(done, LOOK));
      if (turn !== this.turn) return undefined; // something else was chosen
    }
    return undefined;
  }

  /**
   * Starts, or goes on with, a loop. False when it cannot. How loud is asked
   * when it begins to sound, not before.
   */
  async play(id: string, volume: () => number): Promise<boolean> {
    const other = this.loop?.id !== id;
    // Before the turn is taken: `halt` calls off whatever is on its way.
    if (other) this.halt(0.15);
    const turn = (this.turn += 1);
    if (other) {
      this.offset = 0;
      this.loop = undefined;
      const buffer = await this.fetch(id, turn);
      if (!buffer || turn !== this.turn) return false;
      this.loop = { id, buffer };
    }
    const d = this.desk();
    if (!this.loop || !d) return false;
    if (this.source) {
      this.volume(volume());
      return true;
    }
    const amp = d.ctx.createGain(),
      source = d.ctx.createBufferSource();
    source.buffer = this.loop.buffer;
    source.loop = true;
    amp.gain.value = 0;
    amp.gain.setTargetAtTime(volume(), d.ctx.currentTime, 0.08);
    source.connect(amp).connect(d.out);
    source.start(0, this.offset);
    this.since = d.ctx.currentTime;
    this.source = source;
    this.amp = amp;
    return true;
  }
  /** Fades to a new loudness. */
  volume(volume: number, time = 0.25): void {
    const { ctx } = this.engine;
    if (ctx) this.amp?.gain.setTargetAtTime(volume, ctx.currentTime, time);
  }
  /** Silent, but remembers the place. */
  halt(fade = 0.3): void {
    this.turn += 1;
    const { source, amp } = this;
    if (!source || !amp) return;
    this.offset = this.position();
    this.source = this.amp = undefined;
    const now = amp.context.currentTime;
    amp.gain.cancelScheduledValues(now);
    amp.gain.setTargetAtTime(0, now, fade / 3);
    source.onended = () => amp.disconnect();
    source.stop(now + fade * 1.6);
  }
}
