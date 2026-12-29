import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { startNewGame, teleport, toMenu } from './helpers';

test.use({ viewport: { width: 960, height: 540 } });

/** Monday on Lahore time: in the middle of a lesson, and when the library is full. */
const LESSON = '2026-12-21T11:15:00+05:00',
  AFTERNOON = '2026-12-21T14:25:00+05:00';
const OUT = 'reference/out';

test('Studying: the library reads, the class writes and the lab types', async ({
  page,
}) => {
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  const errors: string[] = [];
  const packs: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on(
    'request',
    (r) => /acts-study\.glb/.test(r.url()) && packs.push(r.url()),
  );
  await page.goto('/');
  await toMenu(page);
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
  // Not part of the first load: only once somebody studies within sight.
  expect(packs).toEqual([]);
  await startNewGame(page, { graphics: 'medium' });
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 30_000,
  });
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  for (const [room, name, time, acts] of [
    [
      'room:C-2-CS8',
      'class',
      LESSON,
      /^study\.(write|think|raise|whisper|listen)/,
    ],
    ['room:D-1-CSLAB7', 'lab', LESSON, /^study\.(type|mouse|leanBack)/],
    [
      'room:E-G-LIBRARY',
      'library',
      AFTERNOON,
      /^study\.(read|page|finger|worry|doze|write)/,
    ],
  ] as const) {
    await page.evaluate(async (from) => {
      const path = '/src/state/clock-store.ts';
      const { gameClock } = (await import(/* @vite-ignore */ path)) as {
        gameClock: { now: () => number; setLive: (live: boolean) => void };
      };
      const base = Date.parse(from) - performance.now();
      gameClock.now = () => base + performance.now();
      gameClock.setLive(true);
    }, time);
    await teleport(page, room);
    await page.waitForFunction(
      (wanted) =>
        (window.__acts?.people() ?? []).filter(
          (p) =>
            p.state === 'sit' &&
            p.act &&
            new RegExp(wanted).test(p.act) &&
            p.distance < 15,
        ).length >= 2,
      acts.source,
      { timeout: 40_000 },
    );
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/study-${name}.png` });
    test.info().annotations.push({
      type: 'fps',
      description: `${name}: ${await page.getByTestId('fps').textContent()} frames per second`,
    });
  }
  expect(packs).toHaveLength(1);
  expect(errors).toEqual([]);
});
