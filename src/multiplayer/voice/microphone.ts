import { openDesk, RATE, seen } from './desk';
import { FRAME_MS, FRAMES, pack } from './packet';

// From the microphone to packets. What is not wanted is thrown away at once.

const SAMPLES = (RATE * FRAME_MS) / 1000;
const CODE: AudioEncoderConfig = {
  codec: 'opus',
  sampleRate: RATE,
  numberOfChannels: 1,
  bitrate: 32_000,
  // Tuned for speech.
  opus: { application: 'voip', signal: 'voice' } as OpusEncoderConfig,
};

/** Runs beside the page, where sound is not disturbed by the pictures. */
const COLLECTOR = `registerProcessor('collector', class extends AudioWorkletProcessor {
  piece = new Float32Array(${SAMPLES});
  at = 0;
  process([[sound]]) {
    if (sound) for (const s of sound) {
      this.piece[this.at++] = s;
      if (this.at === ${SAMPLES}) {
        this.port.postMessage(this.piece, [this.piece.buffer]);
        this.piece = new Float32Array(${SAMPLES});
        this.at = 0;
      }
    }
    return true;
  }
});`;

/** This browser can code a voice (WebCodecs with Opus) and has microphones. */
export const canSpeak = async (): Promise<boolean> =>
  typeof AudioEncoder !== 'undefined' &&
  typeof AudioWorkletNode !== 'undefined' &&
  Boolean(navigator.mediaDevices) &&
  Boolean((await AudioEncoder.isConfigSupported(CODE)).supported);

export const askForMicrophone = () =>
  navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

export const release = (stream: MediaStream) =>
  stream.getTracks().forEach((t) => t.stop());

/**
 * Sends what `wanted` lets through, 20 ms at a time. Gives back how to stop;
 * `broken` is called when it stops by itself (the microphone was pulled out).
 */
export async function speak(
  stream: MediaStream,
  wanted: (samples: Float32Array) => boolean,
  send: (packet: Uint8Array) => void,
  broken: () => void,
  /** Pieces from just before that go along when somebody begins to talk. */
  lead: () => number = () => 0,
): Promise<() => void> {
  const { ctx } = openDesk();
  const code = URL.createObjectURL(
    new Blob([COLLECTOR], { type: 'text/javascript' }),
  );
  await ctx.audioWorklet
    .addModule(code)
    .finally(() => URL.revokeObjectURL(code));

  let seq = 0,
    taken = 0,
    frames: Uint8Array[] = [];
  const encoder = new AudioEncoder({
    output: (chunk) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      frames.push(bytes);
      if (frames.length < FRAMES) return;
      const packet = pack(seq, frames);
      seq = (seq + FRAMES) & 0xffff;
      frames = [];
      if (seen) {
        seen.packets += 1;
        seen.bytes += packet.length;
      }
      send(packet);
    },
    error: broken,
  });
  encoder.configure(CODE);

  const source = ctx.createMediaStreamSource(stream);
  const collector = new AudioWorkletNode(ctx, 'collector', {
    channelCount: 1,
    channelCountMode: 'explicit',
  });
  let before: Float32Array[] = [];
  collector.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
    // A begun packet is always filled, so nothing old waits for the next word.
    if (!wanted(data) && taken % FRAMES === 0) {
      before.push(data);
      if (before.length > lead()) before = before.slice(before.length - lead());
      return;
    }
    for (const piece of before) take(piece);
    before = [];
    take(data);
  };
  const take = (data: Float32Array) => {
    if (encoder.state !== 'configured') return;
    if (seen) seen.caught[taken & 0xffff] = Date.now() - FRAME_MS;
    const sound = new AudioData({
      format: 'f32-planar',
      sampleRate: RATE,
      numberOfFrames: SAMPLES,
      numberOfChannels: 1,
      timestamp: taken * FRAME_MS * 1000,
      data: data as Float32Array<ArrayBuffer>,
    });
    taken += 1;
    encoder.encode(sound);
    sound.close();
  };
  // Its output stays silent; without a way out some browsers let it sleep.
  source.connect(collector).connect(ctx.destination);
  const track = stream.getAudioTracks()[0];
  track?.addEventListener('ended', broken);
  if (seen) seen.track = track;

  return () => {
    collector.port.onmessage = null;
    source.disconnect();
    collector.disconnect();
    if (encoder.state !== 'closed') encoder.close();
    release(stream);
  };
}
