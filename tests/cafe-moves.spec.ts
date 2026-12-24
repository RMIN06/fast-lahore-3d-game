import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { forceAct, startNewGame, teleport } from './helpers';

// Lunch time in the F-Block cafe: guests drink tea and eat by themselves, the
// pack comes only when somebody does. The second test takes a picture of every
// style from close by (test-results, or the folder PICTURES).

const folder = process.env.PICTURES ?? 'test-results/cafe';
test.use({ viewport: { width: 1280, height: 720 } });

/** Monday at five to one, in the middle of the room. */
async function lunch(page: Page) {
  await startNewGame(page, { graphics: 'medium' });
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 60_000,
  });
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await setTime(page, 'Mon');
  await teleport(page, 'room:F-G-CAFE');
}
async function setTime(page: Page, day: string) {
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption(day);
  await panel.getByLabel('Time', { exact: true }).fill('12:55');
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
}

/** Frames per second over some seconds, and how many frames took over 25 ms. */
const frames = (page: Page, seconds: number) =>
  page.evaluate(
    (s) =>
      new Promise<{ fps: number; slow: number }>((done) => {
        const begin = performance.now();
        let n = 0,
          slow = 0,
          last = begin;
        const next = (now: number) => {
          n += 1;
          if (now - last > 25) slow += 1;
          last = now;
          if (now - begin < s * 1000) requestAnimationFrame(next);
          else
            done({ fps: Math.round((n * 10_000) / (now - begin)) / 10, slow });
        };
        requestAnimationFrame(next);
      }),
    seconds,
  );

const cafeActs = (page: Page) =>
  page.evaluate(() =>
    window
      .__acts!.people()
      .flatMap((p) => (p.act?.startsWith('cafe.') ? [p.act] : [])),
  );

test('Cafe: guests drink tea and eat at lunch by themselves', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const packs: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on(
    'request',
    (r) => /acts-cafe\.glb/.test(r.url()) && packs.push(r.url()),
  );
  await lunch(page);
  await expect
    .poll(async () => new Set(await cafeActs(page)).size, { timeout: 60_000 })
    .toBeGreaterThan(2);
  const with_ = await frames(page, 6);
  test.info().annotations.push({
    type: 'fps',
    description: `${with_.fps} frames per second, ${with_.slow} slow ones, with ${(await cafeActs(page)).length} drinking or eating`,
  });
  await page.screenshot({ path: `${folder}/room.png` });
  expect(packs).toHaveLength(1);
  expect(errors).toEqual([]);
});

const CLOSE: readonly (readonly [string, number, boolean?])[] = [
  ['cafe.sip', 4.9],
  ['cafe.slurp', 3.2],
  ['cafe.gulp', 2.3],
  ['cafe.warm', 3],
  ['cafe.tell', 3.4],
  ['cafe.stir', 2.6],
  ['cafe.samosa', 3],
  ['cafe.rice', 2.35],
  ['cafe.roti', 1.6],
  ['cafe.fries', 1.9],
  ['cafe.roll', 2.6],
  ['cafe.wipe', 1.9],
  ['cafe.paper-sip', 2.4, true],
  ['cafe.paper', 2, true],
];

test('Cafe: a picture of every style', async ({ page }) => {
  test.skip(!process.env.PICTURES, 'only when pictures are wanted');
  test.setTimeout(420_000);
  await lunch(page);
  await page.waitForTimeout(3000);
  /** Stops the clock of the day, so that nobody leaves; frames go on. */
  await page.evaluate(async () => {
    const path = '/src/state/clock-store.ts';
    const { gameClock } = (await import(/* @vite-ignore */ path)) as {
      gameClock: { paused: boolean };
    };
    gameClock.paused = true;
  });
  await page.addStyleTag({
    content:
      'body * { visibility: hidden !important; } body canvas { visibility: visible !important; }',
  });
  for (const [act, second, stands] of CLOSE) {
    const id = await forceAct(
      page,
      { act: act as `${string}.${string}`, in: 0.6, eyes: null },
      stands ? 'idle' : 'sit',
    );
    const at = (time: number) =>
      page.waitForFunction(
        ([who, t]) => {
          const w = window as unknown as { __since?: Record<string, number> };
          w.__since ??= {};
          const p = window.__acts!.people().find((q) => q.id === who);
          if (!p?.act) return false;
          w.__since[who] ??= performance.now();
          return performance.now() - w.__since[who] > t * 1000;
        },
        [id, time] as const,
        { polling: 'raf' },
      );
    // From the front, a little to the side, the way a friend at the table sees it.
    await page.evaluate(
      async ([who, up]) => {
        const path = '/src/dev/room-start.ts';
        const { useRoomShot } = (await import(/* @vite-ignore */ path)) as {
          useRoomShot: { setState: (s: unknown) => void };
        };
        const p = window.__acts!.people().find((q) => q.id === who)!;
        const [x, y, z] = p.position;
        const a = p.yaw + 0.62;
        const d = 1.25;
        useRoomShot.setState({
          shot: {
            eye: [x - Math.sin(a) * d, y + up + 0.22, z - Math.cos(a) * d],
            look: [
              x - Math.sin(p.yaw) * 0.25,
              y + up - 0.05,
              z - Math.cos(p.yaw) * 0.25,
            ],
            fov: 48,
            solo: false,
          },
        });
      },
      [id, stands ? 1.3 : 1] as const,
    );
    await at(Math.max(0.3, second - 0.3));
    await page.screenshot({
      path: `${folder}/${act.replace('.', '-')}.jpg`,
      type: 'jpeg',
    });
    await page.evaluate(() => window.__acts!.release());
    await page.waitForTimeout(500);
  }
});

test('Cafe: frames per second without and with tea and food', async ({
  page,
}) => {
  test.skip(!process.env.PICTURES, 'only when numbers are wanted');
  test.setTimeout(420_000);
  await lunch(page);
  const pickers = (on: boolean) =>
    page.evaluate(async (wanted) => {
      const path = '/src/systems/acts/index.ts';
      const { PICKERS } = (await import(/* @vite-ignore */ path)) as {
        PICKERS: (readonly [string, unknown])[];
      };
      const w = window as unknown as { __cafe?: readonly [string, unknown] };
      const i = PICKERS.findIndex(([name]) => name === 'cafe');
      if (i >= 0) [w.__cafe] = PICKERS.splice(i, 1);
      if (wanted) PICKERS.push(w.__cafe!);
    }, on);
  // A new day brings new guests, who have nothing on their tables yet.
  for (const [day, on] of [
    ['Tue', false],
    ['Wed', true],
    ['Thu', false],
    ['Mon', true],
  ] as const) {
    await pickers(on);
    await setTime(page, day);
    await page.waitForTimeout(9000);
    const n = await page.evaluate(
      () => window.__acts!.people().filter((p) => p.state === 'sit').length,
    );
    const { fps, slow } = await frames(page, 8);
    test.info().annotations.push({
      type: 'fps',
      description: `${day} ${on ? 'with' : 'without'}: ${fps} fps, ${slow} slow frames, ${n} sitting, ${(await cafeActs(page)).length} act`,
    });
    console.log(test.info().annotations.at(-1)!.description);
  }
});
