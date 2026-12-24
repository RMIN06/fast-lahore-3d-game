import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// Footsteps: recordings replace the computed steps after the start, every
// surface has its own, they fall only while the player really walks, in both
// views, and they have their own volume.

test.use({ viewport: { width: 800, height: 450 }, actionTimeout: 20_000 });

const recent = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { campusSound: () => { recent: string[] } })
      .campusSound()
      .recent.join(' '),
  );
const steps = async (page: Page) => {
  await page.waitForTimeout(400); // the readout follows four times a second
  return Number(await page.getByTestId('audio-steps').textContent());
};
async function walk(page: Page, ms: number, keys = ['KeyW']) {
  const before = await steps(page);
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  for (const k of keys) await page.keyboard.up(k);
  return (await steps(page)) - before;
}
async function goTo(page: Page, target: string) {
  await page.getByLabel('Task target').fill(target);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(900);
}

test('recorded steps on every ground, only while walking, with their own volume', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Settings saved before there was a footsteps volume must still load.
  await page.addInitScript(() => {
    const key = 'fast-lahore.settings.v1';
    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({
          graphics: 'low',
          volume: 0.7,
          clock: 'fast',
          audio: { ambience: 0.6, effects: 0.7, ui: 0.5 },
        }),
      );
  });
  await startNewGame(page);
  await page.mouse.click(400, 260);
  await expect(page.getByTestId('audio-state')).toHaveText('running');
  // A menu gives the mouse back; while the game holds it no button can be clicked.
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await page.keyboard.press('KeyT');
  await expect(panel).toBeVisible();
  await page.keyboard.press('KeyT');
  await expect(panel).toBeHidden();

  // The recording arrives after the start and is used from then on.
  await goTo(page, 'area:lawns-central');
  await expect
    .poll(
      async () => {
        await walk(page, 700);
        return recent(page);
      },
      { timeout: 40_000 },
    )
    .toMatch(/foot-/);

  // About two steps a second while walking; none while standing.
  const walked = await walk(page, 3000, ['KeyS']);
  expect(walked).toBeGreaterThanOrEqual(3);
  expect(walked).toBeLessThanOrEqual(8);
  const still = await steps(page);
  await page.waitForTimeout(1500);
  expect(await steps(page)).toBe(still);

  // Seen from behind, the drawn feet give the beat.
  await page.keyboard.press('KeyV');
  await expect(page.getByTestId('player-mode')).toHaveText('third');
  const seen = await walk(page, 3000);
  expect(seen).toBeGreaterThanOrEqual(3);
  expect(seen).toBeLessThanOrEqual(8);
  await page.keyboard.press('KeyV');

  // Another floor, another sound.
  await goTo(page, 'space:E-G-LIBRARY');
  await expect(page.getByTestId('audio-surface')).toHaveText('carpet');
  // Ahead stands furniture: sliding along it is not walking.
  expect(await walk(page, 2500)).toBeLessThanOrEqual(1);
  expect(await walk(page, 2500, ['KeyS'])).toBeGreaterThanOrEqual(3);
  // The picture shows tiles there; the sound follows what is seen.
  expect(await recent(page)).toMatch(/foot-(tile|carpet)/);

  // The slider: present, low by default, kept with the other settings.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  const slider = page.getByLabel('Footsteps volume');
  await expect(slider).toHaveValue('50');
  await expect(page.getByLabel('Ambience volume')).toHaveValue('60');
  await slider.fill('20');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            JSON.parse(
              localStorage.getItem('fast-lahore.settings.v1') ?? '{}',
            ) as { audio?: { footsteps?: number } }
          ).audio?.footsteps,
      ),
    )
    .toBe(0.2);
  expect(errors).toEqual([]);
});
