import { expect, test } from '@playwright/test';
import { FIXED, STEPS } from '../src/systems/quality';
import { startNewGame, toMenu } from './helpers';

// M14: loading screen and load time, credits and controls, presets, the
// pause-menu controls help, and the WebGL fallback.

test.use({ viewport: { width: 960, height: 540 } });

test('title: Credits (map author, data attribution) and Controls (from the input map)', async ({
  page,
}) => {
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'Credits' }).click();
  const credits = page.getByRole('dialog', { name: 'Credits' });
  await expect(credits).toContainText('Abdul Moiez');
  await expect(credits).toContainText('OpenStreetMap contributors');
  await expect(credits).toContainText('Esri');
  await expect(credits).toContainText('Not an official FAST NUCES product');
  const licences = await page.request.get('/licences.txt');
  expect(await licences.text()).toContain('Permission is hereby granted');
  await expect(credits.getByRole('link', { name: /licence/i })).toHaveAttribute(
    'href',
    '/licences.txt',
  );
  await credits.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  const controls = page.getByRole('dialog', { name: 'Controls' });
  await expect(controls).toContainText('Use, sit, talk, open doors');
  await expect(
    controls.getByRole('rowheader', { name: 'E', exact: true }).first(),
  ).toBeVisible();
  await expect(controls).toContainText('Left mouse');
  await controls.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
});

test('loading screen, load time within budget, presets, controls in the pause menu', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Somebody who has been here: a new student sees the opening instead (proxy-intro.spec.ts).
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'auto', volume: 0.8, clock: 'fast' }),
    ),
  );
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('23L-1234');
  await page.getByLabel('Department *').selectOption('cs');
  await page.getByRole('button', { name: 'Start' }).click();
  // The loading screen shows its steps, then gets out of the way. A fresh test
  // server first has to build the game's files.
  await expect(page.getByTestId('loading')).toBeVisible({ timeout: 20_000 });
  for (const step of [
    'Buildings and gardens',
    'Ground and doors',
    'People and their day',
  ])
    await expect(page.getByTestId('loading')).toContainText(step);
  await expect(page.getByTestId('loading')).toBeHidden({ timeout: 60_000 });
  const loadMs = Number(await page.getByTestId('load-ms').textContent());
  console.log('M14 load time (ms, software WebGL)', loadMs);
  // Budget: in the game within 20 s even on the slow CI renderer.
  expect(loadMs).toBeLessThan(20_000);

  // Presets: Low draws only as many people as its quality step allows.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Low' }).check();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Controls' })).toContainText(
    'Campus map',
  );
  await page
    .getByRole('dialog', { name: 'Controls' })
    .getByRole('button', { name: 'Back' })
    .click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.getByLabel('Teleport target').selectOption('room:F-G-CAFE');
  await page.getByRole('button', { name: 'Teleport' }).click();
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  // Hours can only be set on the fast day.
  await panel.getByRole('radio', { name: /Fast day/ }).check();
  await panel.getByRole('combobox', { name: 'Day' }).selectOption('Mon');
  await panel.getByLabel('Time', { exact: true }).fill('12:40');
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
  await expect
    .poll(
      async () => Number(await page.getByTestId('npc-rendered').textContent()),
      { timeout: 20_000 },
    )
    .toBeGreaterThan(10);
  await page.waitForTimeout(1500);
  expect(
    Number(await page.getByTestId('npc-rendered').textContent()),
  ).toBeLessThanOrEqual(STEPS[FIXED.low]!.npcCap);
  expect(errors).toEqual([]);
});

test('no WebGL: a clear message instead of a broken game', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      if (type === 'webgl' || type === 'webgl2') return null;
      return (original as (...a: unknown[]) => unknown).call(
        this,
        type,
        ...rest,
      );
    } as typeof original;
  });
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('23L-1234');
  await page.getByLabel('Department *').selectOption('cs');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(
    page.getByRole('alert', { name: 'WebGL unavailable' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back to title' }).click();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
});

test('the startup helpers still work with the loading screen', async ({
  page,
}) => {
  await startNewGame(page);
  await expect(page.getByTestId('loading')).toBeHidden({ timeout: 60_000 });
});
