import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goToPlace, startNewGame } from './helpers';

// The HUD of the walk (src/ui/Hud.tsx, src/ui/hud/): walking about, only the small
// map is there; a part comes when it changes, stays a while and goes; holding Tab
// calls everything back; what E does never stands over the player.

test.use({ viewport: { width: 1280, height: 720 } });

/** Is it really to be seen: in the page, and not faded away? */
const seen = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const e = document.querySelector<HTMLElement>(s);
    if (!e) return false;
    return e.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
    });
  }, selector);

const run = <T>(page: Page, file: string, body: string, arg?: T) =>
  page.evaluate(
    async ([f, b, a]) => {
      const module = (await import(/* @vite-ignore */ f as string)) as unknown;
      // The body is a function of the module, written here as text.
      return (0, eval)(`(${b as string})`)(module, a) as unknown;
    },
    [file, body, arg] as const,
  );

test('only the map while one walks; parts come, stay and go; Tab calls all back', async ({
  page,
}) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  const map = page.getByTestId('mini-map');
  await expect(map).toBeVisible({ timeout: 30_000 });
  // In the lower left corner, a lying rectangle.
  const box = (await map.boundingBox())!;
  expect(box.x).toBeLessThan(40);
  expect(box.y + box.height).toBeGreaterThan(720 - 40);
  expect(box.width).toBeGreaterThan(box.height * 1.3);

  // The first look: once the campus and its people stand, everything is shown.
  await expect
    .poll(() => seen(page, '.hud-time'), { timeout: 60_000 })
    .toBe(true);
  // The first look is over: nothing but the map.
  const parts = [
    '.hud-time',
    '.hud-location',
    '.hud-task',
    '[data-testid=health]',
    '[data-testid=confidence]',
    '[data-testid=notices]',
  ];
  await expect
    .poll(
      async () => {
        const there = [];
        for (const p of parts) if (await seen(page, p)) there.push(p);
        return there;
      },
      { timeout: 25_000 },
    )
    .toEqual([]);

  // The key, held: everything. Let go: it stays a moment and goes.
  await page.keyboard.down('Tab');
  for (const p of parts) await expect.poll(() => seen(page, p), p).toBe(true);
  await expect(page.getByTestId('hud-clock')).toHaveText(/^\w{3} \d\d:\d\d$/);
  // A student of computer science begins before the CBD.
  await expect(page.getByTestId('hud-location')).toHaveText('CBD gardens');
  await page.screenshot({ path: 'test-results/hud-all.png' });
  await page.keyboard.up('Tab');
  await expect
    .poll(() => seen(page, '.hud-time'), { timeout: 8_000 })
    .toBe(false);

  // Health falls: its bar comes and stays while it is not full. The others stay away.
  await run(
    page,
    '/src/state/health-store.ts',
    '(m) => m.useHealthStore.setState({ health: 40 })',
  );
  await expect.poll(() => seen(page, '[data-testid=health]')).toBe(true);
  // Health comes back by itself after a rest: the bar says what is true now.
  await expect
    .poll(() =>
      run(
        page,
        '/src/state/health-store.ts',
        `(m) => {
          const shown = Number(document.querySelector('[data-testid=health]').getAttribute('aria-valuenow'));
          const { health } = m.useHealthStore.getState();
          return health >= 40 && health < 100 && Math.abs(shown - Math.ceil(health)) <= 1;
        }`,
      ),
    )
    .toBe(true);
  expect(await seen(page, '[data-testid=stamina]')).toBe(false);

  // News: the same line twice counts up and stands there once.
  await run(
    page,
    '/src/ui/hud/store.ts',
    '(m) => { m.tell("Quiet zone"); m.tell("Quiet zone"); m.tell("A friend came", "friend"); }',
  );
  const feed = page.getByTestId('task-notice');
  await expect(feed.locator('.feed__line')).toHaveCount(2);
  await expect(feed).toContainText('Quiet zone');
  await expect(feed.locator('.feed__count')).toHaveText(/×2/);
  await expect(feed.locator('.feed__line')).toHaveCount(0, { timeout: 9_000 });

  // A DC notice: the mark top right is filled when the stamp hits, with its reason.
  await run(
    page,
    '/src/state/conduct-store.ts',
    '(m) => m.dcNotice("Threw paper at the teacher")',
  );
  const notices = page.getByTestId('notices');
  await expect(notices).toHaveAttribute('data-notices', '1');
  await expect(notices.locator('li.is-given')).toHaveCount(1);
  await expect(notices.locator('.notices__reason')).toHaveCount(1);
  await expect.poll(() => seen(page, '[data-testid=notices]')).toBe(true);
  await expect(page.getByTestId('confidence')).toHaveAttribute(
    'aria-valuenow',
    '67',
  );
  await expect.poll(() => seen(page, '[data-testid=confidence]')).toBe(true);

  // Somebody is after the player: the map says so, and the next mark is an outline.
  await run(
    page,
    '/src/ui/hud/store.ts',
    '(m) => m.setHunt({ level: "hunted", area: { x: 10, z: 20, r: 20 } })',
  );
  await expect(map).toHaveAttribute('data-hunt', 'hunted');
  await expect(page.locator('.mini-map__search')).toBeVisible();
  await expect(notices.locator('li.is-seen')).toHaveCount(1);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'test-results/hud-hunt.png' });
  await run(page, '/src/ui/hud/store.ts', '(m) => m.setHunt(undefined)');
  await expect(map).not.toHaveAttribute('data-hunt', 'hunted');
  expect(errors).toEqual([]);
});

test('what E does stands beside the middle, never over the player', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await startNewGame(page);
  await goToPlace(page, 'space:F-G-CAFE');
  const prompt = page.getByTestId('interact-prompt');
  for (let i = 0; i < 14 && !(await prompt.count()); i += 1) {
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyW');
  }
  await expect(prompt).toBeVisible();
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [1024, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    const box = (await prompt.boundingBox())!;
    // The player stands in the middle of the picture: the words begin right of them.
    expect(box.x, `${width} wide`).toBeGreaterThan(width / 2 + width * 0.05);
    expect(box.x + box.width).toBeLessThan(width);
    expect(box.y).toBeGreaterThan(height / 2);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.screenshot({ path: 'test-results/hud-prompt.png' });
});

test('the way to a goal is a line on the map, with the metres', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await startNewGame(page);
  await expect(page.getByTestId('mini-map')).toBeVisible({ timeout: 30_000 });
  const far = page.locator('.mini-map__far');
  await expect(far).toBeHidden();
  await run(
    page,
    '/src/state/guide-store.ts',
    '(m) => m.useGuideStore.getState().showWay("futsal")',
  );
  await expect(far).toBeVisible({ timeout: 10_000 });
  await expect(far).toHaveText(/\d+ ?(m|km)/);
  const points = () =>
    page
      .locator('.mini-map__route polyline')
      .getAttribute('points')
      .then((p) => (p ?? '').trim().split(' ').filter(Boolean).length);
  await expect.poll(points, { timeout: 10_000 }).toBeGreaterThan(1);
  await page.screenshot({ path: 'test-results/hud-route.png' });
  await page.keyboard.press('KeyX');
  await expect(far).toBeHidden();
});
