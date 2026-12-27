import { describe, expect, test } from 'vitest';
import { MAX_VOICE } from '../protocol';
import { FRAMES, pack, unpack } from './packet';

const frame = (length: number, fill: number) =>
  new Uint8Array(length).fill(fill);

describe('voice packets', () => {
  test('come out as they went in', () => {
    const frames = [frame(60, 1), frame(1, 2), frame(300, 3)];
    expect(unpack(pack(65_535, frames))).toEqual({ seq: 65_535, frames });
  });

  test('read from the middle of a longer message', () => {
    const whole = new Uint8Array([7, ...pack(5, [frame(4, 9)])]);
    expect(unpack(whole.subarray(1))).toEqual({
      seq: 5,
      frames: [frame(4, 9)],
    });
  });

  test('ordinary speech stays far under the limits', () => {
    // 24 kbit/s: 60 bytes in 20 ms.
    const size = pack(0, Array(FRAMES).fill(frame(60, 1))).length;
    expect(size).toBeLessThan(MAX_VOICE);
    expect((size * 50) / FRAMES).toBeLessThan(4000);
  });

  test('nonsense is dropped whole', () => {
    const good = pack(1, [frame(10, 1), frame(10, 2)]);
    expect(unpack(new Uint8Array())).toBeUndefined();
    expect(unpack(new Uint8Array([0, 1, 0]))).toBeUndefined(); // no frames
    expect(unpack(new Uint8Array([0, 1, 1, 0, 0]))).toBeUndefined(); // empty one
    expect(unpack(new Uint8Array([0, 1, 200, 0, 1, 1]))).toBeUndefined();
    expect(unpack(frame(MAX_VOICE + 1, 1))).toBeUndefined();
    expect(unpack(new Uint8Array([...good, 0]))).toBeUndefined();
    for (let cut = 0; cut < good.length; cut += 1)
      expect(unpack(good.subarray(0, cut))).toBeUndefined();
  });

  test('any bytes at all never throw', () => {
    for (let i = 0; i < 5000; i += 1)
      unpack(crypto.getRandomValues(new Uint8Array(i % 40)));
  });
});
