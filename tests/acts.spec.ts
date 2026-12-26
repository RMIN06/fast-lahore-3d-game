import { expect, test } from '@playwright/test';
import { forceAct, startNewGame, teleport } from './helpers';
import {
  EXAMPLE_ACTS,
  EXAMPLE_BOXES,
  EXAMPLE_URL,
} from './fixtures/acts-example';

test.use({ viewport: { width: 800, height: 450 } });

test('Acts: a pack is fetched when it is wanted and played by people of the crowd', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const packs: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on(
    'request',
    (r) => /acts-\w+\.glb/.test(r.url()) && packs.push(r.url()),
  );
  await startNewGame(page, { graphics: 'medium' });
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 30_000,
  });
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption('Mon');
  await panel.getByLabel('Time', { exact: true }).fill('12:55');
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
  await teleport(page, 'room:F-G-CAFE');
  expect(packs.filter((url) => url.includes('example'))).toEqual([]);

  await page.evaluate(
    ([url, acts, boxes]) =>
      window.__acts!.register('example', url, acts, boxes),
    [EXAMPLE_URL, EXAMPLE_ACTS, EXAMPLE_BOXES] as const,
  );
  await forceAct(page, { act: 'example.glass' }, 'sit');
  const waver = await forceAct(page, { act: 'example.wave' });
  await page.screenshot({ path: 'test-results/acts-cafe.png' });
  // It ends by itself. Whoever walks on stops waving: then somebody else waves.
  const seen: string[] = [];
  const ended = (id: string) =>
    page.evaluate(async (who) => {
      const states: string[] = [];
      for (let i = 0; i < 40; i += 1) {
        const p = window.__acts!.people().find((q) => q.id === who);
        if (p?.ended === 'example.wave') return { ok: true, states };
        if (!p || p.state !== states.at(-1)) states.push(p?.state ?? 'gone');
        if (!p || p.state === 'walk') break;
        await new Promise((r) => setTimeout(r, 250));
      }
      return { ok: false, states };
    }, id);
  let done = await ended(waver);
  seen.push(done.states.join(' '));
  for (let i = 0; i < 6 && !done.ok; i += 1) {
    await page.evaluate(() => window.__acts!.release());
    done = await ended(await forceAct(page, { act: 'example.wave' }));
    seen.push(done.states.join(' '));
  }
  console.info('waved:', seen.join(' | '));
  expect(done.ok).toBe(true);
  expect(packs.filter((url) => url.includes('example'))).toHaveLength(1);
  await page.evaluate(() => window.__acts!.release());
  expect(errors).toEqual([]);
});
