import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// M12 acceptance: audio changes with location and time; the Jummah cue fires
// at the configured time (when the Masjid-side gate opens); footsteps follow
// the surface. All sounds but the footsteps are synthesised.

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
  await panel.getByRole('combobox', { name: 'Day' }).selectOption(day);
  await panel.getByLabel('Time', { exact: true }).fill(time);
  await panel.getByRole('button', { name: 'Set time' }).click();
  if (speed) await panel.getByRole('button', { name: speed }).click();
  await page.keyboard.press('KeyT');
  await expect(panel).toBeHidden();
}

interface Report {
  loops: string[];
  recent: string[];
  voices: number;
  dropped: number;
  megabytes: number;
  echo: string;
}

/** What the engine really plays (dev builds only). */
const playing = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { campusSound: () => Report }).campusSound(),
  );

test('ambience follows place and time; footsteps by surface; the Jummah notice', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.8, clock: 'fast' }),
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

  // Footsteps: walking produces steps. Backwards, because ahead stands furniture
  // and sliding along it is not walking.
  const before = Number(await text(page, 'audio-steps'));
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyS');
  await expect
    .poll(async () => Number(await text(page, 'audio-steps')))
    .toBeGreaterThan(before);

  // Jummah: on Friday at 12:45 (campus data) the Masjid-side gate opens;
  // the game says so without a sound.
  await goTo(page, 'gate:G-MASJID');
  // The notice stays for a few seconds only, so watch for it from the start.
  await Promise.all([
    expect(page.getByTestId('task-notice')).toContainText('Jummah', {
      timeout: 60_000,
    }),
    setTime(page, 'Fri', '12:43', '×4'),
  ]);
  await expect(page.getByTestId('gates-open')).toHaveText('G-MASJID');

  // The mixer is in Settings.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Ambience volume')).toBeVisible();
  await expect(page.getByLabel('Effects volume')).toBeVisible();
  await expect(page.getByLabel('Interface volume')).toBeVisible();
  expect(errors).toEqual([]);
});

test('each place really plays its own sounds, with steps, clicks and echo', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.mouse.click(400, 260);
  await expect(page.getByTestId('audio-state')).toHaveText('running');
  const loops = async () => (await playing(page)).loops.join(' ');
  const slow = { timeout: 30_000 };

  // The garden in the morning: air, birds, and a step on grass.
  await setTime(page, 'Mon', '08:00');
  await goTo(page, 'area:lawns-central');
  await expect.poll(loops, slow).toMatch(/air/);
  await expect
    .poll(async () => (await playing(page)).recent.join(' '), slow)
    .toMatch(/sparrow|myna|crow|bulbul|dove|kite|parakeet/);
  expect((await playing(page)).echo).toBe('garden');
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await playing(page)).recent.join(' '), slow)
    .toMatch(/(step|foot)-/);
  await page.keyboard.up('KeyW');

  // Night: crickets take over.
  await setTime(page, 'Mon', '22:30');
  await expect.poll(loops, slow).toMatch(/crickets/);

  // Lunch in the F-Block cafe: talk, plates, and a room echo.
  await setTime(page, 'Mon', '13:00');
  await goTo(page, 'space:F-G-CAFE');
  await expect.poll(loops, slow).toMatch(/murmur/);
  await expect
    .poll(async () => (await playing(page)).recent.join(' '), slow)
    .toMatch(/cup|spoon|plates/);
  // They fade out for a few seconds after the jump from night to noon.
  await expect.poll(loops, slow).not.toMatch(/cricket/);
  expect((await playing(page)).echo).not.toBe('garden');

  // The library: only the hush.
  await goTo(page, 'space:E-G-LIBRARY');
  await expect.poll(loops, slow).toMatch(/hush/);
  await expect.poll(loops, slow).not.toMatch(/murmur/);

  // Buttons click, and silence means silence.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect
    .poll(async () => (await playing(page)).recent.join(' '))
    .toMatch(/ui-/);

  const end = await playing(page);
  expect(end.dropped).toBe(0);
  expect(end.voices).toBeLessThanOrEqual(30);
  // Every group once, never more: 122 since the birds have more recordings (27 December).
  expect(end.megabytes).toBeLessThan(130);
  expect(errors).toEqual([]);
});
