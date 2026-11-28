import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// M12 acceptance: audio changes with location and time; the Jummah cue fires
// at the configured time (when the Masjid-side gate opens); footsteps follow
// the surface. Sounds are synthesised (no audio files ship).

test.use({ viewport: { width: 800, height: 450 } });

const text = async (page: Page, id: string) =>
  ((await page.getByTestId(id).textContent()) ?? '').trim();

async function goTo(page: Page, target: string) {
  await page.getByLabel('Task target').fill(target);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(900);
}

async function setTime(page: Page, day: string, time: string, speed?: string) {
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByLabel('Day').selectOption(day);
  await panel.getByLabel('Time', { exact: true }).fill(time);
  await panel.getByRole('button', { name: 'Set time' }).click();
  if (speed) await panel.getByRole('button', { name: speed }).click();
  await page.keyboard.press('KeyT');
  await expect(panel).toBeHidden();
}

test('ambience follows place and time; footsteps by surface; the Jummah cue', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.8 }),
    ),
  );
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  // Audio starts with the first user gesture (browser autoplay rules).
  await page.mouse.click(400, 260);
  await expect(page.getByTestId('audio-state')).toHaveText('running');

  // Daytime on the lawn: birds, no crickets.
  await setTime(page, 'Mon', '11:00');
  await goTo(page, 'area:lawns-central');
  await expect.poll(() => text(page, 'audio-mix')).toMatch(/^birds/);
  expect(await text(page, 'audio-mix')).not.toMatch(/crickets/);
  await expect(page.getByTestId('audio-surface')).toHaveText('grass');

  // Night: crickets, no birds.
  await setTime(page, 'Mon', '22:30');
  await expect.poll(() => text(page, 'audio-mix')).toMatch(/crickets/);
  expect(await text(page, 'audio-mix')).not.toMatch(/birds/);

  // Indoors: cafe chatter at lunch; the library hush (and carpet).
  await setTime(page, 'Mon', '12:30');
  await goTo(page, 'space:F-G-CAFE');
  await expect.poll(() => text(page, 'audio-mix')).toMatch(/^chatter/);
  await expect(page.getByTestId('audio-surface')).toHaveText('tile');
  await goTo(page, 'space:E-G-LIBRARY');
  await expect.poll(() => text(page, 'audio-mix')).toMatch(/^hush/);
  await expect(page.getByTestId('audio-surface')).toHaveText('carpet');

  // Footsteps: walking produces steps.
  const before = Number(await text(page, 'audio-steps'));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyW');
  await expect
    .poll(async () => Number(await text(page, 'audio-steps')))
    .toBeGreaterThan(before);

  // Jummah: on Friday at 12:45 (campus data) the Masjid-side gate opens and
  // the cue plays.
  await goTo(page, 'gate:G-MASJID');
  await setTime(page, 'Fri', '12:43', '×4');
  await expect(page.getByTestId('audio-cue')).toHaveText('jummah', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('gates-open')).toHaveText('G-MASJID');
  await expect(page.getByTestId('task-notice')).toContainText('Jummah');

  // The mixer is in Settings.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Ambience volume')).toBeVisible();
  await expect(page.getByLabel('Effects volume')).toBeVisible();
  await expect(page.getByLabel('Interface volume')).toBeVisible();
  expect(errors).toEqual([]);
});
