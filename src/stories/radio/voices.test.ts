import { readFileSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { recordings } from './calls';
import { GAIN } from './voice';

// The packed callers. Loudness and peaks are measured by
// `python scripts/build-radio.py --measure`; here: length, size and the desk.

/** Length (s) of an Ogg Opus file: the last position, counted at 48 kHz. */
function seconds(file: string): number {
  const b = readFileSync(file);
  const at = b.lastIndexOf('OggS'),
    head = b.indexOf('OpusHead');
  return (Number(b.readBigInt64LE(at + 6)) - b.readUInt16LE(head + 10)) / 48000;
}

test.each(Object.entries(recordings()))('%s fits its list', (_, r) => {
  const file = `public${r.file}`;
  const lines = Object.values(r.lines);
  const end = Math.max(...lines.map((l) => l.from + l.long));
  const long = seconds(file);
  expect(long).toBeGreaterThanOrEqual(end - 0.02);
  expect(long).toBeLessThan(end + 0.3);
  // Enough bits for a clear voice: 12,000 a second were not.
  const rate = (statSync(file).size * 8) / long;
  expect(rate).toBeGreaterThan(14_500);
  expect(rate).toBeLessThan(23_000);
  for (const l of lines)
    expect(Math.abs(l.mouth.length / 12 - l.long)).toBeLessThan(0.1);
});

test('the desk does not press a caller down', () => {
  // DESK.effects 1.7, master 0.8, limiter at -7 dB (src/world/audio-engine.ts);
  // the loudest peak of all callers is -2.9 dB.
  const peak = -2.9 + 20 * Math.log10(GAIN * 1.7 * 0.8);
  expect(peak).toBeLessThan(-7 + 6);
});
