import { expect, test } from '@playwright/test';
import { canvasOnly, startNewGame, teleport } from './helpers';

test('realistic campus and the data view behind it stay within budget without browser errors', async ({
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
  // Outdoors, away from any streamed interior (this test is the M3 overview).
  await teleport(page, 'gate:origin');
  await expect(page.getByTestId('hud-clock')).toBeVisible();
  await expect(page.getByTestId('hud-location')).toHaveText('Gate-5');
  const canvas = page.locator('canvas[data-engine]');
  await expect(canvas).toBeVisible();
  // The M3 overview is the free debug camera from M4 onwards.
  await expect(page.getByTestId('player-mode')).toHaveText('first');
  await page.getByRole('checkbox', { name: 'Free camera (orbit)' }).check();
  await expect(page.getByTestId('player-mode')).toHaveText('free');
  await expect(
    page.getByRole('complementary', { name: 'Development overlay' }),
  ).toBeVisible();
  await expect
    .poll(async () => Number(await page.getByTestId('fps').textContent()))
    .toBeGreaterThan(0);

  // Performance budget (ARCHITECTURE.md §7, outdoors).
  await expect
    .poll(async () =>
      Number(await page.getByTestId('draw-calls').textContent()),
    )
    .toBeGreaterThan(10);
  expect(
    Number(await page.getByTestId('draw-calls').textContent()),
  ).toBeLessThanOrEqual(400);
  expect(
    Number(await page.getByTestId('triangles').textContent()),
  ).toBeLessThanOrEqual(1_500_000);

  // The data view: plain blocks coloured by how sure each measurement is.
  await page.getByRole('checkbox', { name: 'Confidence colors' }).check();
  await page.getByRole('checkbox', { name: 'Labels' }).check();
  // M3 acceptance: floor counts per block, unknown counts flagged as placeholder.
  const floors = {
    A: '2 above ground · floors unknown (placeholder)',
    B: '3 above ground + 1 basement',
    C: '3 above ground + 1 basement',
    D: '3 above ground + 1 basement',
    E: '1 above ground · floors unknown (placeholder)',
    F: '4 above ground + 2 basements',
  };
  for (const [id, text] of Object.entries(floors))
    await expect(page.getByTestId(`floors-${id}`)).toHaveText(text);
  await expect(
    page.locator('.world-label--gate').filter({ hasText: /^Gate-5$/ }),
  ).toBeVisible();
  await page.screenshot({ path: 'test-results/m3-greybox.png' });

  // Debug toggles change the rendered image; labels can be hidden.
  const coloured = await canvas.screenshot(canvasOnly);
  await page.getByRole('checkbox', { name: 'Confidence colors' }).uncheck();
  await expect
    .poll(async () => (await canvas.screenshot(canvasOnly)).equals(coloured), {
      // Software WebGL on a busy machine can drop to 2–3 FPS.
      timeout: 20_000,
    })
    .toBe(false);
  const neutral = await canvas.screenshot(canvasOnly);
  await page.getByRole('checkbox', { name: 'Collision shapes' }).check();
  await expect
    .poll(async () => (await canvas.screenshot(canvasOnly)).equals(neutral))
    .toBe(false);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await expect(page.getByTestId('floors-A')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/m3-neutral-colliders.png' });

  // Orbit camera responds to dragging.
  const before = await canvas.screenshot(canvasOnly);
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect
    .poll(async () => (await canvas.screenshot(canvasOnly)).equals(before))
    .toBe(false);

  await page
    .getByRole('checkbox', { name: 'Campus data', exact: true })
    .check();
  await expect(page.getByTestId('campus-validation-status')).toHaveText(
    /Site plan loaded · 6 blocks · 4 gates · 20 areas · \d+ warnings/,
  );
  console.log(
    'M3 renderer metrics:',
    await page.getByRole('complementary').innerText(),
  );
  expect(errors).toEqual([]);
});
