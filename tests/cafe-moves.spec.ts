import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame, teleport } from './helpers';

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
  await expect
    .poll(async () => new Set(await cafeActs(page)).size, { timeout: 60_000 })
    .toBeGreaterThan(3);
  await page.addStyleTag({
    content:
      'body * { visibility: hidden !important; } body canvas { visibility: visible !important; }',
  });
  for (const [act, second, stands] of CLOSE) {
    // Somebody who really eats here, held still at one second of the act.
    const id = await page.evaluate(
      async ([wanted, time, up]) => {
        const load = (path: string) => import(/* @vite-ignore */ path);
        const { forcedActs, actClock } = (await load(
          '/src/state/acts-store.ts',
        )) as {
          forcedActs: Map<string, { act: string; start: number; eyes: null }>;
          actClock: { now: number };
        };
        const { useRoomShot } = (await load('/src/dev/room-start.ts')) as {
          useRoomShot: { setState: (s: unknown) => void };
        };
        const { gameClock } = (await load('/src/state/clock-store.ts')) as {
          gameClock: { paused: boolean };
        };
        gameClock.paused = true;
        const w = window as unknown as { __guest?: string; __hold?: number };
        const all = window.__acts!.people();
        const eats = (p: { act?: string | undefined; state: string }) =>
          p.state === 'sit' && p.act?.startsWith('cafe.');
        const guest =
          all.find((p) => eats(p) && p.act === wanted) ??
          all.find((p) => p.id === w.__guest) ??
          all.find((p) => eats(p) && !/share|fries/.test(p.act!));
        w.__guest ??= guest?.id;
        const p =
          up > 1.1 ? all.find((q) => q.state === 'idle')! : (guest ?? all[0]!);
        const wish = { act: wanted, start: actClock.now - time, eyes: null };
        forcedActs.set(p.id, wish);
        cancelAnimationFrame(w.__hold ?? 0);
        const hold = () => {
          wish.start = actClock.now - time;
          w.__hold = requestAnimationFrame(hold);
        };
        hold();
        const [x, y, z] = p.position;
        const a = p.yaw - 0.5;
        const d = 1.15;
        useRoomShot.setState({
          shot: {
            eye: [x - Math.sin(a) * d, y + up + 0.2, z - Math.cos(a) * d],
            look: [
              x - Math.sin(p.yaw) * 0.25,
              y + up - 0.13,
              z - Math.cos(p.yaw) * 0.25,
            ],
            fov: 52,
            solo: false,
          },
        });
        return p.id;
      },
      [act, second, stands ? 1.3 : 1] as const,
    );
    await page.waitForFunction(
      ([who, wanted]) =>
        window.__acts!.people().find((q) => q.id === who)?.act === wanted,
      [id, act] as const,
      { timeout: 20_000 },
    );
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: `${folder}/${act.replace('.', '-')}.jpg`,
      type: 'jpeg',
      quality: 90,
    });
    await page.evaluate(() => window.__acts!.release());
  }
});

test('Cafe: frames per second without and with tea and food', async ({
  page,
}) => {
  test.skip(!process.env.PICTURES, 'only when numbers are wanted');
  test.setTimeout(420_000);
  await lunch(page);
  await expect
    .poll(async () => (await cafeActs(page)).length, { timeout: 60_000 })
    .toBeGreaterThan(5);
  /** The same guests on the same chairs; only one part of the work is left out. */
  const leaveOut = (part: string) =>
    page.evaluate(async (off) => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      type Class = { prototype: Record<string, (...a: unknown[]) => unknown> };
      const { HeldThings } = (await load('/src/realism/held/index.ts')) as {
        HeldThings: Class;
      };
      const { ActNoises } = (await load('/src/realism/acts/noises.ts')) as {
        ActNoises: Class;
      };
      const { PICKERS } = (await load('/src/systems/acts/index.ts')) as {
        PICKERS: [string, unknown][];
      };
      const w = window as unknown as {
        __parts?: { add: () => void; hear: () => void; cafe: unknown };
      };
      const row = PICKERS.find(([name]) => name === 'cafe')!;
      w.__parts ??= {
        add: HeldThings.prototype.add as () => void,
        hear: ActNoises.prototype.hear as () => void,
        cafe: row[1],
      };
      const none = () => undefined;
      HeldThings.prototype.add = /things|all/.test(off) ? none : w.__parts.add;
      ActNoises.prototype.hear = /sounds|all/.test(off) ? none : w.__parts.hear;
      row[1] = /acts|all/.test(off) ? none : w.__parts.cafe;
    }, part);
  const cdp = await page.context().newCDPSession(page);
  for (const part of ['all', '', 'things', 'sounds', 'acts', 'all', '']) {
    await leaveOut(part);
    await page.waitForTimeout(4000);
    const { fps, slow } = await frames(page, 7);
    const calls = await page.evaluate(
      () => document.body.innerText.match(/Draw calls\s+(\d+)/)?.[1],
    );
    test.info().annotations.push({
      type: 'fps',
      description: `without ${part || 'nothing'}: ${fps} fps, ${slow} slow frames, ${calls} calls, ${(await cafeActs(page)).length} act`,
    });
    console.log(test.info().annotations.at(-1)!.description);
  }
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.start');
  await page.waitForTimeout(6000);
  const { profile } = await cdp.send('Profiler.stop');
  const each = new Map<number, number>();
  profile.samples!.forEach((id, i) =>
    each.set(id, (each.get(id) ?? 0) + profile.timeDeltas![i]!),
  );
  const own = new Map<string, number>();
  for (const { id, callFrame: f } of profile.nodes) {
    const name = `${f.functionName} ${f.url.split('/').pop()!.split('?')[0]}:${f.lineNumber}`;
    own.set(name, (own.get(name) ?? 0) + (each.get(id) ?? 0) / 6000);
  }
  console.log(
    [...own]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 28)
      .map(([name, ms]) => `${ms.toFixed(1)} ms/s ${name}`)
      .join('\n'),
  );
});
