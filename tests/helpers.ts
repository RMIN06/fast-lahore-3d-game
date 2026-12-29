import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { ActsHandle } from '../src/dev/acts';

export interface NewGame {
  roll?: string;
  department?: string;
  name?: string;
  body?: 'Male' | 'Female';
  /** Picture quality; tests use the light one so they stay quick. */
  graphics?: 'auto' | 'low' | 'medium' | 'high';
  /** Tests set the hour themselves, so they play on the fast day. */
  clock?: 'lahore' | 'fast';
}

/**
 * Screenshot style that leaves only the 3D view: the clock, compass, key hints
 * and dev overlay change by themselves and would count as a changed picture.
 */
export const canvasOnly = {
  style:
    'body * { visibility: hidden !important; } body canvas { visibility: visible !important; }',
};

/** Wait until the campus is loaded and the player stands in it. */
export async function waitForGame(page: Page) {
  // The realistic campus has to arrive first.
  await expect(page.getByTestId('load-ms')).toBeAttached({ timeout: 60_000 });
  // Somebody who has never been here sees the opening first: Esc goes on to its next part.
  const opening = page.getByTestId('opening');
  if (await opening.count()) {
    await expect
      .poll(
        async () => {
          const left = await opening.count();
          if (left) await page.keyboard.press('Escape');
          return left;
        },
        { timeout: 90_000, intervals: [400] },
      )
      .toBe(0);
    // The last Esc may have come a moment after the film.
    await page.evaluate(async () => {
      const at = '/src/state/app-store.ts';
      const { useAppStore } = await import(/* @vite-ignore */ at);
      if (useAppStore.getState().overlay === 'pause')
        useAppStore.getState().setOverlay(null);
    });
  }
  // Software WebGL can delay the lazy dev overlay on a cold start.
  await expect(page.getByTestId('player-mode')).toHaveText('first', {
    timeout: 30_000,
  });
  // While the first pictures are drawn, one answer alone can take five seconds.
  await expect
    .poll(async () => page.getByTestId('player-grounded').textContent(), {
      timeout: 30_000,
    })
    .toBe('true');
}

/** From the first picture into the menu; already there it does nothing. */
export async function toMenu(page: Page) {
  const first = page.getByTestId('first-picture');
  const list = page.getByRole('navigation', { name: 'Main menu' });
  await expect(first.or(list).first()).toBeVisible({ timeout: 60_000 });
  if (await first.isVisible()) await page.keyboard.press('Space');
  await expect(list).toBeVisible();
}

/** Title → New game → Register → in game (fresh browser storage per test). */
export async function startNewGame(page: Page, options: NewGame = {}) {
  await page.addInitScript(
    (settings) => {
      const key = 'fast-lahore.settings.v1';
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ ...settings, volume: 0.8 }));
    },
    { graphics: options.graphics ?? 'low', clock: options.clock ?? 'fast' },
  );
  if (!(await page.getByRole('button', { name: 'New game' }).isVisible()))
    await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill(options.roll ?? '23L-1234');
  if (options.name)
    await page.getByLabel('Display name (optional)').fill(options.name);
  await page
    .getByLabel('Department *')
    .selectOption(options.department ?? 'cs');
  if (options.body)
    await page.getByRole('radio', { name: options.body, exact: true }).check();
  await page.getByRole('button', { name: 'Start' }).click();
  await waitForGame(page);
}

/** Dev overlay teleport (e.g. 'gate:origin' or a spawn anchor id). */
export async function teleport(page: Page, target: string) {
  await page.getByLabel('Teleport target').selectOption(target);
  await page.getByRole('button', { name: 'Teleport' }).click();
  // Keep keyboard input away from the focused button.
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(400);
}

/** Dev overlay task target, e.g. 'area:new-cafe' or 'space:F-G-CAFE'. */
export async function goToPlace(page: Page, target: string) {
  await page.getByLabel('Task target').fill(target);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(500);
}

export const playerPosition = async (page: Page) =>
  Promise.all(
    ['x', 'y', 'z'].map(async (axis) =>
      Number(await page.getByTestId(`player-${axis}`).textContent()),
    ),
  );

type Wish = Parameters<ActsHandle['force']>[1];

/**
 * Makes the drawn NPC who is nearest to the player, in this state, perform an act,
 * and waits until it is seen. Returns the NPC's id.
 * @example await forceAct(page, { act: 'cafe.sip' }, 'sit');
 */
export async function forceAct(
  page: Page,
  wish: Wish,
  state: 'idle' | 'sit' = 'idle',
): Promise<string> {
  const found = await page.waitForFunction(
    (wanted) => window.__acts?.nearest(wanted)?.id,
    state,
    { timeout: 20_000 },
  );
  const id = (await found.jsonValue())!;
  await page.evaluate(([who, what]) => window.__acts!.force(who, what), [
    id,
    wish,
  ] as const);
  if (wish.act)
    await page.waitForFunction(
      ([who, act]) =>
        window.__acts!.people().find((p) => p.id === who)?.act === act,
      [id, wish.act] as const,
      { timeout: 20_000 },
    );
  return id;
}

/** Cricket opens with one screen; a click then skips the walk of the teams. */
export async function startCricket(page: Page): Promise<void> {
  await page.getByTestId('set-level-0').click();
  await page.getByTestId('set-overs-0').click();
  await page.getByTestId('set-go').click();
  await expect(page.getByTestId('cricket-big-word')).toContainText('runs');
  await page.waitForTimeout(500);
  await page.mouse.click(400, 260);
  await expect(page.getByTestId('mg-status')).toContainText('Over');
}
/**
 * Futsal opens with one screen; a click then skips the walk of the teams. The
 * penalties begin at once: there the same click would already be a kick.
 */
export async function startFutsal(page: Page): Promise<void> {
  await page.getByTestId('set-go').click();
  await page.waitForTimeout(900);
  const penalties = await page.getByTestId('mg-id').textContent();
  if (!penalties?.endsWith(':penalties')) await page.mouse.click(400, 260);
  await expect(page.getByTestId('futsal-board')).toBeVisible();
}
/** Basketball begins with a setup screen: on with what is chosen there. */
export async function startBasketball(page: Page): Promise<void> {
  await page.getByTestId('set-go').click();
  await expect(page.getByTestId('basketball-setup')).toBeHidden();
  await page.waitForTimeout(300);
}
/** Badminton and table tennis: Play on the setup screen; a click then skips the walk in. */
export async function startRally(page: Page): Promise<void> {
  await page.getByTestId('set-go').click();
  await page.waitForTimeout(900);
  await page.mouse.click(400, 260);
  await expect(page.getByTestId('mg-status')).toContainText('serve');
}
export const isRally = (id: string) =>
  id === 'badminton' || id === 'tabletennis';
/** Board and table games that open with a start card, and Esc with a menu. */
export const hasCard = (id: string) =>
  /^(armwrestling|bookhunt|carrom|chairush|chess|parkingpuzzle|streetcricket)$/.test(
    id,
  );
/** Start on the start card: the game begins only then. */
export async function startCard(page: Page): Promise<void> {
  await expect(page.getByTestId('start-card')).toBeVisible();
  await page.getByTestId('card-start').click();
  await expect(page.getByTestId('start-card')).toBeHidden();
}
/** Esc in a game with a start card, then "Leave". */
export async function leaveByMenu(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByTestId('esc-leave').click();
}
/** Games that Esc pauses first. */
export const hasPause = (id: string) =>
  /^(badminton|basketball|cricket|futsal|tabletennis)$/.test(id);
/** Esc pauses a match; leaving is a choice of its own. */
export async function leaveCricket(page: Page): Promise<void> {
  await expect(page.getByTestId('mg-question')).toBeVisible();
  await page.getByRole('button', { name: 'Leave match' }).click();
}

/** Puts the card of the last game away; the line of one that was left goes by itself. */
export async function putAway(page: Page) {
  const card = page.getByTestId('mg-result');
  await card
    .getByRole('button', { name: 'Close' })
    .click({ timeout: 4000 })
    .catch(() => undefined);
  await expect(card).toBeHidden();
}
