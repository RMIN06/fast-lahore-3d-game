import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import type { VoiceState } from '../src/multiplayer/voice/store';
import type { seen } from '../src/multiplayer/voice/desk';
import { enterRoom, startRooms } from './multiplayer-helpers';

// Two players in a real local room. The browser's own test microphone beeps.
// The pages hold the voices without the campus: two campuses side by side are
// too much for a small laptop.

declare global {
  interface Window {
    __voice: NonNullable<typeof seen>;
  }
}

test.use({
  launchOptions: {
    args: [
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--use-angle=default',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const STORE = '/src/multiplayer/voice/store.ts';
const voice = (page: Page): Promise<Omit<VoiceState, 'turnOn'>> =>
  page.evaluate(async (address) => {
    const { useVoiceStore } = await import(/* @vite-ignore */ address);
    return JSON.parse(JSON.stringify(useVoiceStore.getState()));
  }, STORE);
const press = (page: Page, what: string, ...args: unknown[]) =>
  page.evaluate(
    async ([address, name, values]) => {
      const { useVoiceStore } = await import(/* @vite-ignore */ address);
      useVoiceStore.getState()[name](...values);
    },
    [STORE, what, args] as const,
  );
const sent = (page: Page) =>
  page.evaluate(() => ({
    packets: window.__voice.packets,
    bytes: window.__voice.bytes,
    track: window.__voice.track?.readyState,
    output: window.__voice.output(),
  }));
/** The loudest sample that leaves the voices' output in this time. */
const loudest = (page: Page, ms: number) =>
  page.evaluate(async (time) => {
    const { meter } = window.__voice;
    if (!meter) return 0;
    const wave = new Float32Array(meter.fftSize);
    let top = 0;
    for (const end = Date.now() + time; Date.now() < end;) {
      meter.getFloatTimeDomainData(wave);
      for (const v of wave) top = Math.max(top, Math.abs(v));
      await new Promise((r) => setTimeout(r, 20));
    }
    return top;
  }, ms);

let stopRooms: (() => Promise<void>) | undefined;
let a: Page, b: Page;
let idA: string;
const errors: string[] = [];

/** A page of the game's address with nothing but the room and its voices. */
async function player(browser: Browser, name: string, room: 5 | string) {
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/draco/LICENSE.txt');
  await page.evaluate(async () => {
    const load = (address: string) => import(/* @vite-ignore */ address);
    const { useAppStore } = await load('/src/state/app-store.ts');
    const { DEFAULT_AVATAR } = await load('/src/systems/save.ts');
    useAppStore.setState({ profile: { avatar: DEFAULT_AVATAR } });
    const { startVoice } = await load('/src/multiplayer/voice/index.ts');
    startVoice();
  });
  await enterRoom(page, name, room);
  // Sound needs one click, as in the game.
  await page.mouse.click(200, 200);
  return page;
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  stopRooms = await startRooms();
  a = await player(browser, 'Friend 1', 5);
  const room = await a.evaluate(() => {
    const { code, you } = window.__room!.store.getState();
    return { code: code!, you: you! };
  });
  idA = room.you;
  b = await player(browser, 'Friend 2', room.code);
  await expect
    .poll(() => a.evaluate(() => window.__room!.store.getState().peers.length))
    .toBe(1);
});
test.afterAll(async () => {
  await a?.context().close();
  await b?.context().close();
  await stopRooms?.();
});

test('the microphone is off until it is turned on, and Z does nothing', async () => {
  expect((await voice(a)).mic).toBe('off');
  await a.keyboard.down('z');
  await a.waitForTimeout(400);
  await a.keyboard.up('z');
  expect(await sent(a)).toEqual({ packets: 0, bytes: 0 });
});

test('A holds Z and B hears it; let go and nothing travels', async () => {
  await press(a, 'turnOn');
  await expect.poll(async () => (await voice(a)).mic).toBe('on');
  await a.waitForTimeout(500);
  expect((await sent(a)).packets).toBe(0);

  await a.keyboard.down('z');
  await expect.poll(async () => (await voice(b)).speaking[idA]).toBe(true);
  expect((await voice(a)).talking).toBe(true);
  expect(await loudest(b, 2000)).toBeGreaterThan(0.02);

  const from = await sent(a),
    start = Date.now();
  await a.waitForTimeout(5000);
  const to = await sent(a),
    seconds = (Date.now() - start) / 1000;
  const rate = (to.bytes - from.bytes) / seconds;
  console.log(
    `voice: ${rate.toFixed(0)} bytes/s in ${((to.packets - from.packets) / seconds).toFixed(1)} packets/s`,
  );
  expect(rate).toBeGreaterThan(500);
  expect(rate).toBeLessThan(6 * 1024);

  await a.keyboard.up('z');
  await expect.poll(async () => (await voice(b)).speaking[idA]).toBe(false);
  expect((await voice(a)).talking).toBe(false);
  const quiet = await sent(a);
  await a.waitForTimeout(300);
  expect(await loudest(b, 1500)).toBeLessThan(0.001);
  expect((await sent(a)).bytes).toBe(quiet.bytes);

  const [caught, played] = await Promise.all([
    a.evaluate(() => window.__voice.caught),
    b.evaluate(() => window.__voice.played),
  ]);
  // The microphone runs evenly; the page may only see a piece too late.
  const first = Math.min(...caught.map((t, i) => t - i * 20));
  const delays = played
    .map((t, i) => (t ? t - (first + i * 20) : NaN))
    .filter((d) => !Number.isNaN(d))
    .sort((x, y) => x - y);
  const middle = delays[Math.floor(delays.length / 2)]!;
  console.log(
    `voice: delay ${middle.toFixed(0)} ms in the middle, ${delays[0]!.toFixed(0)} to ${delays.at(-1)!.toFixed(0)} ms; ${delays.length} of ${caught.length} pieces played`,
  );
  expect(middle).toBeLessThan(600);
  // The first piece may be shorter, the others join without a click.
  expect(await b.evaluate(() => window.__voice.seams)).toBeLessThan(2);
  expect(delays.length).toBeGreaterThan(caught.length * 0.8);
});

test('leaving the window lets go of the key', async () => {
  await a.keyboard.down('z');
  await expect.poll(async () => (await voice(a)).talking).toBe(true);
  await a.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(async () => (await voice(a)).talking).toBe(false);
  await a.keyboard.up('z');
});

test('typing a z in a field does not talk', async () => {
  await a.evaluate(() => {
    const field = document.createElement('input');
    field.id = 'voice-field';
    document.body.append(field);
    field.focus();
  });
  await a.keyboard.down('z');
  await a.waitForTimeout(400);
  expect((await voice(a)).talking).toBe(false);
  await a.keyboard.up('z');
  await a.evaluate(() => document.getElementById('voice-field')!.remove());
});

test('a muted friend is silent, and heard again afterwards', async () => {
  await a.keyboard.down('z');
  await expect.poll(async () => (await voice(b)).speaking[idA]).toBe(true);
  await press(b, 'mute', idA, true);
  expect((await voice(b)).speaking[idA]).toBe(false);
  await b.waitForTimeout(400);
  expect(await loudest(b, 1500)).toBeLessThan(0.001);
  expect((await voice(b)).speaking[idA]).toBe(false);
  await press(b, 'mute', idA, false);
  await expect.poll(async () => (await voice(b)).speaking[idA]).toBe(true);
  expect(await loudest(b, 2000)).toBeGreaterThan(0.02);
  await a.keyboard.up('z');
});

test('always open sends the beeps without a key', async () => {
  await press(a, 'setMode', 'open');
  await expect.poll(async () => (await voice(b)).speaking[idA]).toBe(true);
  await press(a, 'setMode', 'hold');
  await expect.poll(async () => (await voice(b)).speaking[idA]).toBe(false);
});

test('bytes that are no voice break nothing', async () => {
  await a.evaluate(async () => {
    for (let i = 0; i < 20; i += 1) {
      const junk = crypto.getRandomValues(new Uint8Array(65));
      // Half of them look like a packet with one piece.
      if (i % 2) junk.set([0, i, 1, 0, 60]);
      window.__room!.wire.sendVoice(junk);
      await new Promise((r) => setTimeout(r, 50));
    }
  });
  await a.keyboard.down('z');
  await expect.poll(async () => (await voice(b)).speaking[idA]).toBe(true);
  expect(await loudest(b, 2000)).toBeGreaterThan(0.02);
  await a.keyboard.up('z');
});

test('turning off closes the microphone, leaving the room everything', async () => {
  await press(a, 'turnOff');
  expect((await voice(a)).mic).toBe('off');
  expect((await sent(a)).track).toBe('ended');

  await press(a, 'turnOn');
  await expect.poll(async () => (await voice(a)).mic).toBe('on');
  expect((await sent(a)).track).toBe('live');
  for (const page of [a, b])
    await page.evaluate(() => window.__room!.store.getState().leave());
  expect((await voice(a)).mic).toBe('off');
  expect(await sent(a)).toMatchObject({ track: 'ended' });
  expect((await sent(a)).output).toBeUndefined();
  expect((await sent(b)).output).toBeUndefined();
  expect(errors).toEqual([]);
});

test('a browser that says no, and one that cannot code a voice', async () => {
  await a.evaluate(() => window.__room!.store.getState().create(5, 'Friend'));
  await expect
    .poll(() => a.evaluate(() => window.__room!.store.getState().status))
    .toBe('in');
  await a.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await press(a, 'turnOn');
  await expect.poll(async () => (await voice(a)).mic).toBe('blocked');
  await a.evaluate(() => Reflect.deleteProperty(window, 'AudioEncoder'));
  await press(a, 'turnOn');
  await expect.poll(async () => (await voice(a)).mic).toBe('missing');
});
