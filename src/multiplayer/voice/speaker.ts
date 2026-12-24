import { openDesk, RATE, seen } from './desk';
import { Jitter } from './jitter';
import { unpack } from './packet';

/** One friend's voice: packets in, sound out. */
export class Speaker {
  private readonly jitter = new Jitter();
  private readonly desk = openDesk();
  private readonly out = this.desk.ctx.createGain();
  private decoder?: AudioDecoder | undefined;
  private quiet = 0;
  /** When the last piece ends; for the tests. */
  private ends = 0;

  /** `speaking` is told when the voice begins and ends. */
  constructor(private readonly speaking: (on: boolean) => void) {
    this.out.connect(this.desk.voices);
  }

  hear(bytes: Uint8Array): void {
    const packet = unpack(bytes);
    if (!packet || typeof AudioDecoder === 'undefined') return;
    const { ctx } = this.desk;
    // Asleep its clock stands still, and everything would pile up.
    if (ctx.state !== 'running') return void openDesk();
    const decoder = (this.decoder ??= this.open());
    packet.frames.forEach((data, i) => {
      const seq = (packet.seq + i) & 0xffff;
      const at = this.jitter.place(seq, ctx.currentTime);
      if (at === undefined || decoder.state !== 'configured') return;
      if (seen) seen.played[seq] = Date.now() + (at - ctx.currentTime) * 1000;
      decoder.decode(
        new EncodedAudioChunk({
          type: 'key',
          timestamp: Math.round(at * 1e6),
          data,
        }),
      );
    });
    this.speaking(true);
    clearTimeout(this.quiet);
    this.quiet = window.setTimeout(
      () => this.speaking(false),
      Math.max(0, this.jitter.end - ctx.currentTime) * 1000 + 100,
    );
  }

  close(): void {
    clearTimeout(this.quiet);
    this.speaking(false);
    this.out.disconnect();
    if (this.decoder?.state !== 'closed') this.decoder?.close();
    this.decoder = undefined;
  }

  private open(): AudioDecoder {
    const decoder = new AudioDecoder({
      output: (sound) => {
        this.play(sound);
        sound.close();
      },
      // Bytes that are no voice: begin again with the next packet.
      error: () => {
        if (this.decoder === decoder) this.decoder = undefined;
      },
    });
    decoder.configure({
      codec: 'opus',
      sampleRate: RATE,
      numberOfChannels: 1,
    });
    return decoder;
  }

  private play(sound: AudioData): void {
    const { ctx } = this.desk;
    if (ctx.state === 'closed') return;
    const buffer = ctx.createBuffer(1, sound.numberOfFrames, sound.sampleRate);
    sound.copyTo(buffer.getChannelData(0), {
      planeIndex: 0,
      format: 'f32-planar',
    });
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.out);
    // On a whole sample: a little beside it, every seam would click.
    const at = Math.round((sound.timestamp / 1e6) * RATE) / RATE;
    source.start(at);
    if (seen) {
      const gap = Math.abs(at - this.ends) * RATE;
      if (gap > 0.5 && gap < RATE / 10) seen.seams += 1;
      this.ends = at + buffer.duration;
    }
  }
}
