import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { canvasOnly, goToPlace, startNewGame, teleport } from './helpers';

const minutesOf = async (page: Page) => {
  const text = (await page.getByTestId('hud-clock').textContent()) ?? '';
  const [, hh, mm] = /(\d\d):(\d\d)/.exec(text) ?? [];
  return Number(hh) * 60 + Number(mm);
};

/** Mean luminance (0..1) and share of bright pixels of a canvas screenshot. */
const brightness = async (page: Page, canvas: Locator) => {
  const png = (await canvas.screenshot(canvasOnly)).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = document.createElement('canvas');
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0,
      bright = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const l =
        (0.2126 * pixels[i]! +
          0.7152 * pixels[i + 1]! +
          0.0722 * pixels[i + 2]!) /
        255;
      sum += l;
      if (l > 0.6) bright += 1;
    }
    const n = pixels.length / 4;
    return { mean: sum / n, bright: bright / n };
  }, png);
};

test('time panel, day/night lighting, weekday gate schedule and budget', async ({
  page,
}) => {
  // Loading the realistic campus takes a good part of the default 90 s.
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await startNewGame(page);
  // Outdoors, away from streamed interiors: this test is about outdoor light.
  await teleport(page, 'gate:origin');
  await expect(page.getByTestId('hud-clock')).toHaveText(/^Mon 08:3\d$/);

  // ×1: one game minute per real second (a full day = 24 real minutes).
  const t0 = await minutesOf(page);
  await page.waitForTimeout(6000);
  const elapsed = (await minutesOf(page)) - t0;
  expect(elapsed).toBeGreaterThanOrEqual(4);
  expect(elapsed).toBeLessThanOrEqual(8);

  // T opens the panel; movement keys are inactive while it is open.
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await expect(panel).toBeVisible();
  const before = await page.getByTestId('player-z').textContent();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyW');
  await expect(page.getByTestId('player-z')).toHaveText(before!);

  // Pause stops the clock.
  await panel.getByRole('button', { name: 'Pause' }).click();
  const paused = await minutesOf(page);
  await page.waitForTimeout(3000);
  expect(await minutesOf(page)).toBe(paused);
  // The panel has the clock in its own title, in place of the one behind it.
  await expect(panel.getByRole('heading')).toContainText(/Mon \d\d:\d\d/);

  // ×4 runs four game minutes per real second.
  await panel.getByRole('button', { name: '×4' }).click();
  const fast0 = await minutesOf(page);
  await page.waitForTimeout(4000);
  expect((await minutesOf(page)) - fast0).toBeGreaterThanOrEqual(10);
  await panel.getByRole('button', { name: '×1' }).click();

  // Set time and day: the Masjid-side gate opens only for Friday Jummah.
  const setTime = async (day: string, time: string) => {
    await panel.getByRole('combobox', { name: 'Day' }).selectOption(day);
    await panel.getByLabel('Time', { exact: true }).fill(time);
    await panel.getByRole('button', { name: 'Set time' }).click();
  };
  await setTime('Fri', '13:10');
  await expect(page.getByTestId('hud-clock')).toHaveText(/^Fri 13:1\d$/);
  await expect(page.getByTestId('gates-open')).toHaveText('G-MASJID');
  await setTime('Thu', '13:10');
  await expect(page.getByTestId('gates-open')).toHaveText('none');

  // Overview at noon (sun shadows on) vs night (lamps, windows, moonlight).
  await page.keyboard.press('KeyT');
  await expect(panel).toBeHidden();
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.getByRole('checkbox', { name: 'Free camera (orbit)' }).check();
  await page.keyboard.press('KeyT');
  await setTime('Mon', '12:00');
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(1500);
  const canvas = page.locator('canvas[data-engine]');
  const noon = await brightness(page, canvas);
  const calls = Number(await page.getByTestId('draw-calls').textContent());
  expect(calls).toBeGreaterThan(10);
  expect(calls).toBeLessThanOrEqual(400);
  expect(
    Number(await page.getByTestId('triangles').textContent()),
  ).toBeLessThanOrEqual(1_500_000);
  await page.screenshot({ path: 'test-results/m5-noon.png' });

  await page.keyboard.press('KeyT');
  await setTime('Mon', '21:30');
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(1500);
  const night = await brightness(page, canvas);
  expect(night.mean).toBeLessThan(noon.mean); // it really is night
  // Lamps and windows are too small in the overview: stand in the courtyard.
  await page.getByRole('checkbox', { name: 'Free camera (orbit)' }).uncheck();
  await goToPlace(page, 'area:lawns-central');
  await page.waitForTimeout(1500);
  const court = await brightness(page, canvas);
  await page.screenshot({ path: 'test-results/m5-night.png' });
  expect(court.mean).toBeGreaterThan(0.04); // not black: readable
  expect(court.bright).toBeGreaterThan(0.0005); // lit windows and lamps

  console.log('M5 brightness', { noon, night, court, calls });
  expect(errors).toEqual([]);
});

test.describe('for a player in another country', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('the campus shows the real time in Lahore until a fast day is chosen', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    // Launch day, 11:15 in Lahore and 01:15 in New York.
    await page.clock.setFixedTime('2026-12-25T06:15:00Z');
    // The weather address of the site, with an answer as the service gives it.
    await page.route('**/api/weather', (route) =>
      route.fulfill({
        json: {
          time: Date.UTC(2026, 11, 25, 6, 0) / 1000,
          interval: 900,
          temperature_2m: 9.2,
          weather_code: 45,
          cloud_cover: 70,
          visibility: 260,
          precipitation: 0,
          wind_speed_10m: 0.8,
          wind_direction_10m: 300,
        },
      }),
    );
    await startNewGame(page, { clock: 'lahore' });
    const clock = page.getByTestId('hud-clock');
    await expect(clock).toHaveText('Fri 11:15');
    await expect(page.locator('.hud-day')).toContainText('Lahore time');
    await page.clock.setFixedTime('2026-12-25T06:47:30Z');
    await expect(clock).toHaveText('Fri 11:47');

    await page.keyboard.press('KeyT');
    const panel = page.getByRole('dialog', { name: 'Time panel' });
    await expect(
      panel.getByRole('radio', { name: 'Real Lahore time' }),
    ).toBeChecked();
    await expect(panel.getByRole('button', { name: 'Set time' })).toBeHidden();
    // Real weather, with the credit its licence asks for next to it.
    await expect(panel.getByTestId('weather')).toContainText(
      'Fog, 9 °C in Lahore',
    );
    await expect(
      panel.getByRole('link', { name: 'Weather data by Open-Meteo.com' }),
    ).toHaveAttribute('href', 'https://open-meteo.com/');
    await page.screenshot({ path: 'test-results/lahore-time.png' });
    await panel.getByRole('radio', { name: 'Fast day' }).check();
    await panel.getByLabel('Time', { exact: true }).fill('14:00');
    await panel.getByRole('button', { name: 'Set time' }).click();
    await expect(clock).toHaveText(/^Fri 14:0\d$/);
    // On the fast day the weather is the player's choice too.
    await panel.getByRole('combobox', { name: 'Weather' }).selectOption('Rain');
    await page.screenshot({ path: 'test-results/fast-day.png' });
    // Back to real time at once.
    await panel.getByRole('radio', { name: 'Real Lahore time' }).check();
    await expect(clock).toHaveText('Fri 11:47');
    expect(errors).toEqual([]);
  });
});
