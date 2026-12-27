import { MAX_VOICE } from '../protocol';

// Pieces of coded voice, some in one packet, so that the line carries 17
// messages a second instead of 50:
//   number of the first piece (2 bytes), how many (1), length of each (2), pieces

/** One piece of sound. */
export const FRAME_MS = 20;
/** Pieces that travel together. */
export const FRAMES = 3;
const MOST = 6;

export function pack(seq: number, frames: readonly Uint8Array[]): Uint8Array {
  let at = 3 + 2 * frames.length;
  const out = new Uint8Array(frames.reduce((sum, f) => sum + f.length, at));
  const view = new DataView(out.buffer);
  view.setUint16(0, seq);
  out[2] = frames.length;
  frames.forEach((f, i) => {
    view.setUint16(3 + 2 * i, f.length);
    out.set(f, at);
    at += f.length;
  });
  return out;
}

/** Undefined when it is not exactly a packet: it comes from outside. */
export function unpack(
  bytes: Uint8Array,
): { seq: number; frames: Uint8Array[] } | undefined {
  if (bytes.length < 3 || bytes.length > MAX_VOICE) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const count = bytes[2]!;
  let at = 3 + 2 * count;
  if (count < 1 || count > MOST || at > bytes.length) return undefined;
  const frames: Uint8Array[] = [];
  for (let i = 0; i < count; i += 1) {
    const length = view.getUint16(3 + 2 * i);
    if (!length || at + length > bytes.length) return undefined;
    frames.push(bytes.subarray(at, (at += length)));
  }
  return at === bytes.length ? { seq: view.getUint16(0), frames } : undefined;
}
