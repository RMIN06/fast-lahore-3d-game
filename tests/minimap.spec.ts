import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Fleet } from '../src/driving/fleet';
import type { Around } from '../src/driving/around';
import { goToPlace, startNewGame } from './helpers';

// The small map in the lower left corner: it is there while one walks or drives, it
// goes where a panel has the corner, and no two parts of the screen lie on each other.

const SIZES = [
  [1280, 720],
  [1366, 768],
  [1920, 1080],
  [1180, 700],
  [1024, 640],
] as const;

/** Everything that may stand over the picture while the map is there. */
const PARTS = [
  '.mini-map',
  '.conduct',
  '.meter',
  '.notices',
  '.feed__line',
  '.guide-card',
  '.interact-prompt',
  '.controls-hint',
  '.hud-time',
  '.hud-heading',
  '.hud-compass',
  '.place-sign',
  '.goal-line',
  '.hud-task',
  '.won',
  '.invite',
  '.keys-bar__sign',
  '.drive-dial',
  '.minigame-hud',
  '.world-plate',
  '.board-panel',
  '.story__card',
];

/** Pairs that lie on each other by more than two pixels, and what leaves the screen. */
const clashes = (page: Page) =>
  page.evaluate((parts) => {
    const boxes = parts.flatMap((name) =>
      [...document.querySelectorAll<HTMLElement>(name)]
        .filter((e) =>
          e.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }),
        )
        .map((e) => ({ name, e, r: e.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 1 && r.height > 1),
    );
    const out: string[] = [];
    const map = boxes.find((b) => b.name === '.mini-map');
    if (
      map &&
      (map.r.left < 0 ||
        map.r.bottom > innerHeight ||
        map.r.right > innerWidth ||
        map.r.top < 0)
    )
      out.push('map off the screen');
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        // What the map brings into the picture is meant; older neighbours have tests of their own.
        const near = [a.name, b.name];
        if (
          !near.includes('.mini-map') &&
          !near.includes('.conduct') &&
          !near.includes('.won') &&
          !near.includes('.invite')
        )
          continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left),
          h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 2 && h > 2) out.push(`${a.name} on ${b.name}`);
      }
    });
    return out;
  }, PARTS);

async function atEverySize(page: Page, name: string, map = true) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    if (map) await expect(page.getByTestId('mini-map')).toBeVisible();
    else await expect(page.getByTestId('mini-map')).toBeHidden();
    expect(await clashes(page), `${name} at ${width} x ${height}`).toEqual([]);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/minimap-${name}.png` });
}

/** A module of the running game: the very one it uses itself. */
const store = <T>(page: Page, path: string, name: string, change: T) =>
  page.evaluate(
    async ([file, key, value]) => {
      const module = (await import(
        /* @vite-ignore */ file as string
      )) as Record<string, { setState(v: unknown): void }>;
      module[key as string]!.setState(value);
    },
    [path, name, change] as const,
  );

async function startGame(page: Page, id: string, mode: string) {
  const why = await page.evaluate(
    async ([game, how]) => {
      const path = '/src/state/minigame-store.ts';
      const { useMiniGameStore } = (await import(
        /* @vite-ignore */ path
      )) as typeof import('../src/state/minigame-store');
      return useMiniGameStore.getState().start(game as 'chess', how);
    },
    [id, mode] as const,
  );
  expect(why).toBeUndefined();
}

const leaveGame = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/state/minigame-store.ts';
    const { useMiniGameStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/minigame-store');
    useMiniGameStore.getState().exit();
  });

test('on foot, with a sign and an offer, and in the settings', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  const map = page.getByTestId('mini-map');
  await expect(map).toBeVisible({ timeout: 30_000 });
  await atEverySize(page, 'foot');

  // It turns with the player.
  const sheet = page.locator('.mini-map__sheet');
  const before = await sheet.getAttribute('style');
  await page.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/player-store');
    const { position, yaw } = usePlayerStore.getState();
    usePlayerStore.getState().requestTeleport({ position, yaw: yaw + 1.2 });
  });
  await expect.poll(() => sheet.getAttribute('style')).not.toBe(before);

  await store(page, '/src/state/conduct-store.ts', 'useConductStore', {
    won: { id: 991, text: 'A mission is done' },
  });
  await expect(page.locator('.won')).toBeVisible();
  await page.waitForTimeout(900);
  expect(await clashes(page), 'won').toEqual([]);
  await page.screenshot({ path: 'test-results/minimap-won.png' });
  await expect(page.locator('.won')).toBeHidden({ timeout: 15_000 });

  await store(page, '/src/state/invite-store.ts', 'useInviteStore', {
    invite: { id: 'test', title: 'A game nearby', text: 'Somebody waits.' },
  });
  await expect(page.getByTestId('invite')).toBeVisible();
  await atEverySize(page, 'invite');

  // Any menu takes the map away, the switch does so for good.
  await page.keyboard.press('m');
  await expect(map).toBeHidden();
  await page.keyboard.press('m');
  await expect(map).toBeVisible();
  await page.evaluate(async () => {
    const path = '/src/state/app-store.ts';
    const { useAppStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/app-store');
    useAppStore.getState().setOverlay('settings');
  });
  await page.getByTestId('set-minimap').uncheck();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(async () => {
    const path = '/src/state/app-store.ts';
    const { useAppStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/app-store');
    useAppStore.getState().setOverlay(null);
  });
  await expect(map).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/has-map/);
  expect(errors).toEqual([]);
});

test('inside a block it shows the floor', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  await goToPlace(page, 'space:C-1-CS1');
  await expect(page.locator('.mini-map.is-inside')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('.mini-map__storey')).toHaveText('1');
  await atEverySize(page, 'inside');
});

test('in a car it reaches further, and afterwards a dot marks the car', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  type Handle = Window & {
    __drive?: { fleet: Fleet; around: Around; look(): { phase: string } };
  };
  await page.waitForFunction(
    () => ((window as Handle).__drive?.fleet.parked.length ?? 0) > 0,
    undefined,
    { timeout: 60_000 },
  );
  await page.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/player-store');
    const { fleet, around } = (window as Handle).__drive!;
    for (const p of fleet.parked) {
      if (p.kind !== 'sedan' || p.gone || p.y < -1) continue;
      for (const r of [1.4, 1.7, 2, 2.4])
        for (let k = 0; k < 16; k += 1) {
          const x = p.x + Math.cos((k * Math.PI) / 8) * r,
            z = p.z + Math.sin((k * Math.PI) / 8) * r;
          if (!around.free(x, p.y, z)) continue;
          usePlayerStore.getState().requestTeleport({
            position: [x, p.y, z],
            yaw: Math.atan2(x - p.x, z - p.z),
          });
          return;
        }
    }
    throw new Error('no car with a free place beside it');
  });
  await expect(page.getByTestId('interact-prompt')).toContainText('Drive');
  const scale = () =>
    page
      .locator('.mini-map__sheet')
      .getAttribute('style')
      .then((s) => Number(/scale\(([\d.]+)\)/.exec(s ?? '')?.[1]));
  const walking = await scale();
  const phase = () =>
    page.evaluate(() => (window as Handle).__drive!.look().phase);
  await page.keyboard.press('e');
  await expect.poll(phase, { timeout: 30_000 }).toBe('drive');
  await expect.poll(scale, { timeout: 15_000 }).toBeLessThan(walking * 0.6);
  await atEverySize(page, 'car');
  await page.keyboard.press('e');
  await expect.poll(phase, { timeout: 30_000 }).toBe('on foot');
  await expect(page.locator('.mini-map__car')).toBeVisible();
});

test('it stays in Bomb F Block and goes at a table and in a story', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  const map = page.getByTestId('mini-map');

  await startGame(page, 'bombfblock', 'boom');
  await page.getByTestId('card-start').click({ timeout: 30_000 });
  await expect(page.getByTestId('goal-line')).toContainText('Find 4 more', {
    timeout: 30_000,
  });
  await atEverySize(page, 'bomb');
  await leaveGame(page);
  await expect(map).toBeVisible({ timeout: 20_000 });

  await startGame(page, 'rumours', 'today');
  await expect(page.getByTestId('start-card')).toBeVisible({ timeout: 30_000 });
  await expect(map).toBeHidden();
  await page.getByTestId('card-start').click();
  await page.waitForTimeout(1500);
  await atEverySize(page, 'story', false);
  await leaveGame(page);
  await expect(map).toBeVisible({ timeout: 20_000 });

  await goToPlace(page, 'space:A-G-STUDENTCENTRE');
  await startGame(page, 'chess', 'easy');
  await page.getByTestId('card-start').click({ timeout: 30_000 });
  await expect(page.locator('.board-panel')).toBeVisible({ timeout: 30_000 });
  await atEverySize(page, 'chess', false);
});
