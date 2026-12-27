import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startFutsal, startNewGame } from './helpers';

// The Standard voices at a futsal match: the file of the chosen language is
// fetched and no other, and the lines that start are those on the screen.

test.use({ viewport: { width: 960, height: 540 } });

type Tongue = 'en' | 'ur';
type Cue = [from: number, bytes: number, seconds: number];
const read = <T>(file: string) => JSON.parse(readFileSync(file, 'utf8')) as T;
const words = read<Record<Tongue, Record<string, string[]>>>(
  'src/minigames/futsal/commentary-words.json',
);
const sheet = read<Record<string, { file: string; cues: Record<string, Cue> }>>(
  'src/world/commentary-sheet.json',
);

/** One line that was started, in seconds of the sound clock. */
interface Line {
  bytes: number;
  seconds: number;
  from: number;
  to: number;
  /** The loudest moment of the recording, 0 to 1. */
  peak: number;
  running: boolean;
  /** What stood on the screen a moment later; empty when it was cut off by then. */
  text: string;
}
type Listening = Window & { lines: Line[] };

/** Writes down every packed line that really starts. Before the page loads. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as Listening;
    w.lines = [];
    const packed = new WeakMap<AudioBuffer, number>();
    const started = new WeakMap<AudioScheduledSourceNode, Line>();
    const unpack = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = async function (data) {
      const ogg = new TextDecoder('latin1').decode(data.slice(0, 4)) === 'OggS';
      const bytes = data.byteLength;
      const buffer = await unpack.call(this, data);
      if (ogg) packed.set(buffer, bytes);
      return buffer;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
      start.call(this, when, ...rest);
      const bytes = this.buffer && packed.get(this.buffer);
      if (!this.buffer || !bytes) return;
      const from = Math.max(when, this.context.currentTime);
      const line: Line = {
        bytes,
        seconds: this.buffer.duration,
        from,
        to: from + this.buffer.duration,
        peak: this.buffer
          .getChannelData(0)
          .reduce((most, x) => Math.max(most, Math.abs(x)), 0),
        running: this.context.state === 'running',
        text: '',
      };
      started.set(this, line);
      w.lines.push(line);
      setTimeout(() => {
        if (line.to < from + line.seconds) return;
        line.text =
          document.querySelector('[data-testid="futsal-talk-text"]')
            ?.textContent ?? '';
      }, 100);
    };
    const stop = AudioScheduledSourceNode.prototype.stop;
    AudioScheduledSourceNode.prototype.stop = function (when = 0) {
      stop.call(this, when);
      const line = started.get(this);
      const at = Math.max(when, this.context.currentTime);
      if (line) line.to = Math.min(line.to, at);
    };
  });
const lines = (page: Page) =>
  page.evaluate(() => (window as unknown as Listening).lines);

/** Files with voices that the page has asked for. */
function voices(page: Page) {
  const files: string[] = [];
  page.on('request', (r) => {
    const file = /commentary-[\w-]+\.bin/.exec(r.url())?.[0];
    if (file) files.push(file);
  });
  return files;
}

/** To the setup screen of a quick match. */
async function setUp(page: Page) {
  await page.getByLabel('Task target').fill('area:futsal');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(700);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  const button = phone.getByTestId('play-futsal-quick');
  await expect(button).toBeEnabled();
  await button.click();
  // On a slow line the screen itself takes a moment.
  await expect(page.getByTestId('futsal-setup')).toBeVisible({
    timeout: 30_000,
  });
  await page.addStyleTag({
    content: '.dev-overlay { pointer-events: none; opacity: 0; }',
  });
}

/** Four lines start one after the other, and each is the one that is written there. */
async function hears(page: Page, tongue: Tongue) {
  await expect
    .poll(async () => (await lines(page)).length, { timeout: 120_000 })
    .toBeGreaterThanOrEqual(4);
  await page.waitForTimeout(300);
  const heard = await lines(page);
  const { cues } = sheet[`futsal-standard-${tongue}`]!;
  let compared = 0;
  heard.forEach((line, i) => {
    // Two lines may be equally long in bytes: then either will do.
    const names = Object.keys(cues).filter((n) => cues[n]![1] === line.bytes);
    expect(names.length, `line ${i} is from this file`).toBeGreaterThan(0);
    expect(
      names.some((n) => Math.abs(cues[n]![2] - line.seconds) < 0.1),
      `line ${i} is as long as the sheet says`,
    ).toBe(true);
    expect(line.running).toBe(true);
    expect(line.peak).toBeGreaterThan(0.05);
    // Never two voices at once; a line that is cut off fades for a moment.
    if (i) expect(line.from).toBeGreaterThan(heard[i - 1]!.to - 0.2);
    if (!line.text) return;
    compared += 1;
    const texts = names.map((n) => {
      const at = n.lastIndexOf('-');
      return words[tongue][n.slice(0, at)]![Number(n.slice(at + 1))];
    });
    expect(texts).toContain(line.text);
  });
  expect(compared).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId('futsal-talk-who')).toHaveText(
    tongue === 'en' ? 'Edward' : 'Zubair',
  );
}

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};

test('Standard in Urdu, chosen on the setup screen', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watch(page);
  const files = voices(page);
  await listen(page);
  await startNewGame(page);
  await setUp(page);
  await page.getByTestId('set-voice-2').click();
  await expect(page.getByTestId('set-style-0')).toHaveText('Standard');
  // Nobody has chosen before: Funky, as the players know it.
  await expect(page.getByTestId('set-style-1')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  const before = files.length;
  await page.getByTestId('set-style-0').click();
  await expect(page.getByTestId('set-style-0')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect
    .poll(() => files.slice(before))
    .toEqual(['commentary-futsal-standard-ur.bin']);
  await startFutsal(page);
  await hears(page, 'ur');
  expect(files.slice(before)).toEqual(['commentary-futsal-standard-ur.bin']);
  expect(
    await page.evaluate(() =>
      ['commentary-style', 'cricket-commentary'].map((name) =>
        localStorage.getItem(`fast-lahore.keep.${name}.v1`),
      ),
    ),
  ).toEqual(['"standard"', '"ur"']);
  expect(errors).toEqual([]);
});

test('Standard in English, kept from the last visit', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watch(page);
  const files = voices(page);
  await listen(page);
  await page.addInitScript(() => {
    localStorage.setItem('fast-lahore.keep.commentary-style.v1', '"standard"');
    localStorage.setItem('fast-lahore.keep.cricket-commentary.v1', '"en"');
  });
  await startNewGame(page);
  await setUp(page);
  for (const row of ['set-style-0', 'set-voice-1'])
    await expect(page.getByTestId(row)).toHaveAttribute('aria-checked', 'true');
  await startFutsal(page);
  await hears(page, 'en');
  // From the first moment only these.
  expect(files).toEqual(['commentary-futsal-standard-en.bin']);
  expect(errors).toEqual([]);
});

test('on a slow line: only what is chosen, and he speaks before all of it is here', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = watch(page);
  await listen(page);
  await startNewGame(page);
  // The code of the game is there already: only the voices are slow.
  await page.evaluate(async () => {
    await import('/src/minigames/futsal/game.ts' as string);
  });
  const line = await page.context().newCDPSession(page);
  await line.send('Network.enable');
  const names = new Map<string, string>();
  const ends: string[] = [];
  const nameOf = (id: string) => names.get(id) ?? '';
  line.on('Network.requestWillBeSent', (e) => {
    const name = /commentary-([\w-]+)\.bin/.exec(e.request.url)?.[1];
    if (name) names.set(e.requestId, name);
  });
  line.on('Network.loadingFinished', (e) => {
    if (names.has(e.requestId)) ends.push(`${nameOf(e.requestId)} whole`);
  });
  line.on('Network.loadingFailed', (e) => {
    if (names.has(e.requestId)) ends.push(`${nameOf(e.requestId)} given up`);
  });
  await line.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 200_000 / 8,
    uploadThroughput: 200_000 / 8,
  });
  await setUp(page);
  await page.getByTestId('set-voice-2').click();
  await page.getByTestId('set-style-0').click();
  await expect
    .poll(() => [...ends].sort())
    .toEqual(['futsal-funky-en given up', 'futsal-funky-ur given up']);
  await startFutsal(page);
  await hears(page, 'ur');
  // 1.2 MB at 25 KB a second: most of it is still on its way.
  expect(ends).toHaveLength(2);
  expect([...names.values()].sort()).toEqual([
    'futsal-funky-en',
    'futsal-funky-ur',
    'futsal-standard-ur',
  ]);
  expect(errors).toEqual([]);
});
