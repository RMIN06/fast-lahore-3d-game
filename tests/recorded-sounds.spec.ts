import { expect, test } from '@playwright/test';

// The recorded sounds as a real browser unpacks them: how loud, and how soon the hit
// comes. The page for listening is enough, the campus is not needed.

interface Heard {
  name: string;
  loop: boolean;
  want: number;
  loud: number;
  peak: number;
  /** When a single sound is first as loud as a third of its top (ms). */
  soon: number;
}

test('every recording is unpacked, at its loudness and at its moment', async ({
  page,
}) => {
  await page.goto('/src/dev/listen/index.html');
  const heard = await page.evaluate(async () => {
    const at = (file: string) =>
      import(/* @vite-ignore */ `/src/world/${file}.ts`);
    const { PACKS, loadRecorded } = await at('audio-recorded');
    const { recipeOf } = await at('audio-library');
    const { loudness } = await at('audio-dsp');
    const out: Heard[] = [];
    for (const group of Object.keys(PACKS))
      await loadRecorded(group, 48000, (name: string, takes: AudioBuffer[]) => {
        const { lufs, loop } = recipeOf(name);
        for (const b of takes) {
          const channels = Array.from({ length: b.numberOfChannels }, (_, c) =>
            b.getChannelData(c),
          );
          let peak = 0;
          for (const x of channels)
            for (const v of x) peak = Math.max(peak, Math.abs(v));
          const first = channels[0]!.findIndex((v) => Math.abs(v) > peak / 3);
          out.push({
            name,
            loop: Boolean(loop),
            want: lufs,
            loud: loudness(channels, b.sampleRate, Boolean(loop)),
            peak,
            soon: (first / b.sampleRate) * 1000,
          });
        }
      });
    return out;
  });
  console.log(
    heard
      .map(
        (h) =>
          `${h.name} want ${h.want} is ${h.loud.toFixed(1)} peak ${h.peak.toFixed(2)} after ${h.soon.toFixed(1)} ms`,
      )
      .join('\n'),
  );
  expect(heard.length).toBeGreaterThan(200);
  expect(heard.filter((h) => Math.abs(h.loud - h.want) > 2)).toEqual([]);
  expect(heard.filter((h) => h.peak > 1)).toEqual([]);
  // What is hit is heard within one picture.
  const hit =
    /^(ball-kick|bounce-|cricket-(bat|edge|stumps)|racket-hit|goal-post|ui-)/;
  expect(heard.filter((h) => hit.test(h.name) && h.soon > 16)).toEqual([]);
  // A door shuts when the picture shows it: the handle first, then the leaf.
  const doors = heard.filter((h) => h.name === 'door-close');
  expect(doors.length).toBeGreaterThan(2);
  for (const d of doors) expect(Math.abs(d.soon - 575)).toBeLessThan(20);
});
