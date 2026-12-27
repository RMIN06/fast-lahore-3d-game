import { openDesk, RATE, seen } from './desk';
import { Jitter } from './jitter';
import { FRAME_MS, unpack } from './packet';

/** Below this loudness a piece is silence between words. */
const QUIET = 0.004;
/** A voice that begins, or goes on after a hole, comes up in 4 ms: no click. */
const RISE = 192;

/** One friend's voice: packets in, sound out. */
export class Speaker {
  private readonly jitter = new Jitter();
  private readonly desk = openDesk();
  private readonly out = this.desk.ctx.createGain();
  private decoder?: AudioDecoder | undefined;
  private quiet = 0;
  /** Pieces that went into the decoder: they come out in the same order. */
  private put = 0;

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
    // Every piece is decoded, also one that will not be heard: each builds on
    // the one before. When it is played is decided when it is ready.
    for (const data of packet.frames) {
      if (decoder.state !== 'configured') break;
      decoder.decode(
        new EncodedAudioChunk({
          type: 'key',
          timestamp: this.put * FRAME_MS * 1000,
          data,
        }),
      );
      this.put += 1;
    }
    this.speaking(true);
    clearTimeout(this.quiet);
    this.quiet = window.setTimeout(
      () => this.speaking(false),
      Math.max(0.2, this.jitter.end - ctx.currentTime) * 1000 + 100,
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
    if (ctx.state !== 'running') return;
    const buffer = ctx.createBuffer(1, sound.numberOfFrames, sound.sampleRate);
    const wave = buffer.getChannelData(0);
    sound.copyTo(wave, { planeIndex: 0, format: 'f32-planar' });
    let sum = 0;
    for (const v of wave) sum += v * v;
    const before = this.jitter.end;
    const when = this.jitter.place(
      ctx.currentTime,
      Math.sqrt(sum / wave.length) < QUIET,
    );
    if (when === undefined) return void (seen && (seen.left += 1));
    if (when !== before) {
      if (seen) seen.holes += 1;
      for (let i = 0; i < RISE && i < wave.length; i += 1) wave[i]! *= i / RISE;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.out);
    // On a whole sample: a little beside it, every seam would click.
    source.start(Math.round(when * RATE) / RATE);
    if (seen)
      seen.played[Math.round(sound.timestamp / 1000 / FRAME_MS)] =
        Date.now() + (when - ctx.currentTime) * 1000;
  }
}
