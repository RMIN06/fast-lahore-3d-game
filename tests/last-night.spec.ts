import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { toMenu } from './helpers';

// The opening of the game for somebody who has never been here: nothing is stored in
// this browser, so these tests do not use `startNewGame`.

test.describe.configure({ timeout: 240_000 });

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};

async function register(page: Page, body: 'Male' | 'Female') {
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('23L-1234');
  await page.getByLabel('Department *').selectOption({ index: 1 });
  await page.getByRole('radio', { name: body, exact: true }).check();
  await page.getByRole('button', { name: 'Start' }).click();
}

const stage = (page: Page, name: string, timeout = 60_000) =>
  expect(page.locator(`[data-testid=opening][data-stage=${name}]`)).toBeVisible(
    { timeout },
  );

/** Where the player is, and what of the night is left. */
const now = (page: Page) =>
  page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { physicsRef } = await at('/src/state/minigame-store.ts');
    const { useAppStore } = await at('/src/state/app-store.ts');
    const { pretend } = await at('/src/state/pretend.ts');
    const { gameClock } = await at('/src/state/clock-store.ts');
    const { air } = await at('/src/realism/atmosphere.ts');
    const feet = physicsRef.current.player.feet() as number[];
    const { position } = useAppStore.getState().spawn;
    return {
      fromSpawn: Math.hypot(feet[0]! - position[0], feet[2]! - position[2]),
      night: Boolean(
        pretend.minutes ?? pretend.weather ?? (pretend.hold || pretend.empty),
      ),
      hour: gameClock.minutes / 60,
      torch: air.uTorch.value.w as number,
      film: document.documentElement.className,
      overlay: useAppStore.getState().overlay as string | null,
      saved: JSON.parse(
        Object.entries(localStorage).find(([k]) => k.includes('save'))![1],
      ).position,
      spawn: position,
    };
  });

test('the last night is a film: nothing to press, from the phone to the first day', async ({
  page,
}) => {
  const errors = watch(page);
  // Every scene and every line that was shown, in their order.
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    setInterval(() => {
      const film = document.querySelector('[data-testid=opening]');
      const texts = [
        film?.getAttribute('data-stage'),
        film?.querySelector('[data-testid=opening-phone] ol')?.textContent,
        film?.querySelector('[data-testid=opening-line]')?.textContent,
        film?.querySelector('[data-testid=opening-title]')?.textContent,
      ];
      for (const text of texts)
        if (text && !seen.includes(text)) seen.push(text);
    }, 40);
  });
  await register(page, 'Male');
  await stage(page, 'sky', 90_000);
  await expect(page.getByTestId('opening')).toHaveCount(0, {
    timeout: 140_000,
  });
  const seen = await page.evaluate(
    () => (window as unknown as { seen: string[] }).seen,
  );
  const scenes =
    'load sky light feet runner side rise hide plant boxes chase table black morning talk leave';
  expect(seen.filter((s) => scenes.split(' ').includes(s)).join(' ')).toBe(
    scenes,
  );
  const words = seen.join('\n');
  for (const part of [
    'KAHAN HO??',
    'F Block nahi bachega',
    'The last night',
    'Kaun hai udhar',
    'billi hogi',
    'Yaqeen hai?',
    'Four years earlier',
    'Mera bhi pehla din hai',
    'Remember me.',
    'And have a good time at FAST!',
  ])
    expect(words).toContain(part);
  // The day goes on where one stands, with everything the campus shows.
  await expect(page.getByTestId('controls-hint')).toBeVisible();
  await expect(page.getByTestId('minigame-result')).toHaveCount(0);
  const day = await now(page);
  expect(day.fromSpawn).toBeLessThan(1);
  expect(day.night).toBe(false);
  expect(day.torch).toBeLessThanOrEqual(0);
  expect(day.hour).toBeLessThan(13);
  expect(day.film).not.toMatch(/playing-|has-opening/);
  expect(errors).toEqual([]);
});

test('Space skips nothing, and Esc only goes on to the next part', async ({
  page,
}) => {
  const errors = watch(page);
  await register(page, 'Female');
  // Esc in the messages: the friend calls, and the film comes all the same.
  await expect(page.getByTestId('opening-phone')).toContainText('KAHAN HO??', {
    timeout: 60_000,
  });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('opening-phone')).not.toContainText('KAHAN');
  await stage(page, 'sky', 90_000);
  await page.keyboard.down('Space');
  await stage(page, 'light');
  await page.keyboard.up('Space');
  // Once is a question; it is forgotten after three seconds.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('opening-next')).toContainText('again');
  await expect(page.getByTestId('opening-next')).toContainText('twice', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('opening')).not.toHaveAttribute(
    'data-stage',
    /black|morning|talk/,
  );
  // Twice: four years earlier, not past the whole story.
  const twice = async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('opening-next')).toContainText('again');
    await page.keyboard.press('Escape');
  };
  await twice();
  await stage(page, 'black');
  await expect(page.getByTestId('opening-title')).toContainText(
    'Four years earlier',
  );
  await stage(page, 'talk');
  await expect(page.getByTestId('opening-line')).toContainText('A girl');
  await twice();
  await expect(page.getByTestId('opening')).toHaveCount(0, { timeout: 15_000 });
  const day = await now(page);
  expect(day.fromSpawn).toBeLessThan(1);
  expect(day.night).toBe(false);
  expect(day.overlay).toBeNull();
  // The place in the night was never written into the save.
  expect(Math.abs(day.saved.x - day.spawn[0])).toBeLessThan(1);
  expect(Math.abs(day.saved.z - day.spawn[2])).toBeLessThan(1);
  // And it does not come again.
  await page.reload();
  await toMenu(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByTestId('load-ms')).toBeAttached({ timeout: 90_000 });
  await expect(page.getByTestId('opening')).toHaveCount(0);
  expect(errors).toEqual([]);
});
