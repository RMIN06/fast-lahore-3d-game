import { expect as strict, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import {
  goToPlace,
  hasCard,
  isRally,
  leaveCricket,
  playerPosition,
  startBasketball,
  startCard,
  startCricket,
  hasPause,
  startFutsal,
  startRally,
  startNewGame,
  teleport,
  toMenu,
} from './helpers';

// Arrow keys: walking and running beside W A S D, turning (a setting), the
// phone and the menus, and everything that keeps its own arrows.

// Low on purpose: the page is taller than the window, so it could scroll.
test.use({ viewport: { width: 900, height: 460 } });

// One run shows everything that is wrong, not only the first thing.
const expect = strict.configure({ soft: true });

const distance = (a: number[], b: number[]) =>
  Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
const heading = async (page: Page) =>
  Number(
    /(\d+)°/.exec((await page.getByTestId('hud-compass').textContent())!)![1],
  );
/** How far the compass went round, to the right positive. */
const turned = (from: number, to: number) => ((to - from + 540) % 360) - 180;
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el === document.body
      ? ''
      : (el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '');
  });
const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};
/** The page behind the game has not moved. */
const pageStill = async (page: Page, when: string) =>
  expect(await page.evaluate(() => window.scrollY), when).toBe(0);
/** Presses an arrow until something has the focus; how often it took. */
async function reach(page: Page, key: string, goal: Locator, most = 30) {
  for (let n = 0; n <= most; n += 1) {
    if (await goal.evaluate((el) => el === document.activeElement)) return n;
    await page.keyboard.press(key);
  }
  throw new Error(`${key} did not reach ${String(goal)}`);
}
/** Walks for a while; how far it went. */
async function walk(page: Page, keys: string[], ms = 900) {
  const from = await playerPosition(page);
  for (const key of keys) await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  for (const key of keys) await page.keyboard.up(key);
  await page.waitForTimeout(350);
  return distance(from, await playerPosition(page));
}
const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};

test('registration: fields keep their arrows, buttons and choices use them', async ({
  page,
}) => {
  const errors = watch(page);
  await page.goto('/');
  await toMenu(page);
  // It has the focus from the start (tests/menus.spec.ts looks at every menu).
  await expect(page.getByRole('button', { name: 'New game' })).toBeFocused();
  await press(page, 'ArrowDown');
  // The middle one of the three below the wide button.
  expect(await focused(page)).toBe('Controls');
  await press(page, 'ArrowRight');
  expect(await focused(page)).toBe('Credits');
  await press(page, 'ArrowUp', 'Enter');
  await expect(page.getByRole('heading', { name: 'Register' })).toBeVisible();

  const roll = page.getByLabel('Roll number *');
  await roll.fill('3L-1234');
  await press(page, 'ArrowUp'); // to the start of the text, not to a button
  await roll.press('ArrowRight');
  await roll.press('ArrowLeft');
  await roll.pressSequentially('2');
  await expect(roll).toHaveValue('23L-1234');
  await expect(roll).toBeFocused();

  const department = page.getByLabel('Department *');
  await department.focus();
  // The list opens, the arrows go through it, and Esc closes only the list.
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown', 'Enter');
  await expect(department).not.toHaveValue('');
  await expect(department).toBeFocused();
  await press(page, 'ArrowDown', 'Escape');
  await expect(department).toBeFocused();

  await page.getByRole('radio', { name: 'Male', exact: true }).focus();
  await press(page, 'ArrowRight');
  await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();

  await page.getByRole('tab', { name: 'Skin' }).click();
  await page.getByRole('radio', { name: 'Skin tone 1' }).focus();
  await press(page, 'ArrowRight', 'ArrowRight', 'Enter');
  await expect(page.getByRole('radio', { name: 'Skin tone 3' })).toBeChecked();
  // Enter on a choice chooses it; it does not send the form.
  await page.getByRole('radio', { name: 'Fast day' }).focus();
  await press(page, 'Enter');
  await expect(page.getByRole('heading', { name: 'Register' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('walking, turning, menus, the phone and talks', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watch(page);
  await startNewGame(page);
  // Shown for the first seconds only, so look before anything else.
  await expect(page.getByTestId('controls-hint')).toContainText(
    'or arrows to walk',
    // It waits for the people, who come after the campus.
    { timeout: 30_000 },
  );
  await teleport(page, 'gate:origin');

  await test.step('walk and run, alone and mixed with W A S D', async () => {
    // The numbers of the overlay follow the jump a moment later.
    let at = await playerPosition(page);
    await expect
      .poll(
        async () => {
          const before = at;
          at = await playerPosition(page);
          return distance(before, at);
        },
        { intervals: [600] },
      )
      .toBeLessThan(0.02);
    const start = await heading(page);
    const walked = await walk(page, ['ArrowUp'], 1200);
    expect(walked).toBeGreaterThan(0.9);
    expect(await walk(page, ['ShiftLeft', 'ArrowUp'], 1200)).toBeGreaterThan(
      walked * 1.8,
    );
    expect(await walk(page, ['ArrowDown'])).toBeGreaterThan(0.6);
    expect(await walk(page, ['ArrowRight'])).toBeGreaterThan(0.5);
    expect(await walk(page, ['ArrowLeft'])).toBeGreaterThan(0.5);
    expect(await heading(page)).toBe(start);
    // Up and W together: letting W go keeps walking.
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(200);
    await page.keyboard.up('KeyW');
    expect(await walk(page, [], 600)).toBeGreaterThan(0.4);
    // The window loses the focus: the key counts as let go.
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForTimeout(400);
    expect(await walk(page, [], 500)).toBeLessThan(0.05);
    await page.keyboard.up('ArrowUp');
    await press(page, 'Space');
    await pageStill(page, 'after walking and Space');
  });

  await test.step('pause menu and settings', async () => {
    await press(page, 'Escape');
    const menu = page.getByRole('dialog', { name: 'Pause menu' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Resume' })).toBeFocused();
    // A wall of tiles over a row of buttons: right to the last, up into the tiles.
    await press(page, 'ArrowRight', 'ArrowRight', 'ArrowRight');
    expect(await focused(page)).toBe('Exit to title');
    await page.screenshot({ path: 'test-results/controls-pause.png' });
    const tile = menu.getByRole('button', { name: 'Settings' });
    await press(page, 'ArrowUp');
    await reach(page, 'ArrowLeft', tile, 4);
    await press(page, 'Enter');
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await expect(settings).toBeVisible();
    const turn = settings.getByRole('checkbox', { name: 'Arrow keys turn' });
    await reach(page, 'ArrowDown', turn);
    await expect(turn).toBeFocused();
    // In sight, not behind "Back", which stays at the lower edge.
    const back = settings.getByRole('button', { name: 'Back' });
    await expect
      .poll(async () => {
        const at = (await turn.boundingBox())!;
        return (await back.boundingBox())!.y - at.y - at.height;
      })
      .toBeGreaterThan(0);
    await press(page, 'Enter');
    await expect(turn).toBeChecked();
    await pageStill(page, 'after the arrows in the menus');
    const volume = settings.getByRole('slider', {
      name: 'Volume',
      exact: true,
    });
    // As a click does; the browser's own focus() would scroll the page.
    await volume.evaluate((el) => el.focus({ preventScroll: true }));
    // Left and Right change it, Up and Down go on to the next row.
    await press(page, 'ArrowRight');
    await expect(volume).toHaveValue('81');
    await press(page, 'ArrowDown', 'ArrowUp');
    await expect(volume).toHaveValue('81');
    await expect(volume).toBeFocused();
    await pageStill(page, 'after the slider');
    await press(page, 'Escape');
    await expect(settings).toBeHidden();
    // One step back is the pause menu, the next one the game.
    await expect(menu).toBeVisible();
    await press(page, 'Escape');
    await expect(menu).toBeHidden();
  });

  await test.step('arrow keys turn, in first and third person', async () => {
    for (const view of ['first', 'third']) {
      await expect(page.getByTestId('player-mode')).toHaveText(view);
      const from = await heading(page);
      expect(await walk(page, ['ArrowRight'], 500)).toBeLessThan(0.05);
      const to = await heading(page);
      expect(turned(from, to)).toBeGreaterThan(30);
      expect(turned(from, to)).toBeLessThan(110);
      expect(await walk(page, ['KeyA'])).toBeGreaterThan(0.4);
      expect(Math.abs(turned(to, await heading(page)))).toBeLessThan(2);
      await walk(page, ['ArrowLeft'], 500);
      expect(turned(to, await heading(page))).toBeLessThan(-30);
      if (view === 'third')
        await page.screenshot({ path: 'test-results/controls-third.png' });
      await press(page, 'KeyV');
    }
  });

  await pageStill(page, 'after turning');

  await test.step('phone', async () => {
    // Two apps for this test only; they never finish opening.
    await page.evaluate(async () => {
      const { PHONE_APPS } = (await import(
        // @ts-expect-error served by Vite, not known to the compiler
        '/src/ui/phone/apps.ts'
      )) as { PHONE_APPS: object[] };
      for (const id of ['one', 'two'])
        PHONE_APPS.push({
          id,
          title: `App ${id}`,
          about: 'Only for this test',
          icon: 'M4 4h16v16H4z',
          color: '#1f9dab',
          load: () => new Promise(() => {}),
        });
    });
    await press(page, 'KeyP');
    const phone = page.getByRole('dialog', { name: 'Phone' });
    const tab = (name: string) => phone.getByRole('tab', { name });
    await expect(phone).toBeVisible();
    await press(page, 'ArrowDown');
    await expect(phone.locator('.home__apps .tile').first()).toBeFocused();
    await page.waitForTimeout(600); // the phone comes up
    await page.screenshot({ path: 'test-results/controls-phone.png' });
    // Down past all apps to the dock, then along it.
    await reach(page, 'ArrowDown', tab('Map'), 8);
    await reach(page, 'ArrowRight', tab('Tasks'), 4);
    await press(page, 'Enter');
    await expect(phone.getByTestId('app-tasks')).toBeVisible();
    // Into the list, down it, and the focused button is always in sight.
    await press(page, 'ArrowDown');
    const start = phone.locator('.task-list button:focus');
    await expect(start).toBeInViewport();
    const list = phone.locator('.phone__app');
    const before = await list.evaluate((el) => el.scrollTop);
    expect(before).toBeLessThan(700); // near the top, not at the end
    await press(page, 'ArrowDown', 'ArrowDown', 'ArrowDown');
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
    await page.screenshot({ path: 'test-results/controls-tasks.png' });
    await pageStill(page, 'after the arrows in the phone');
    await press(page, 'Home');
    await phone.getByTestId('open-one').focus();
    await press(page, 'ArrowRight');
    await expect(phone.getByTestId('open-two')).toBeFocused();
    await press(page, 'ArrowLeft');
    await expect(phone.getByTestId('open-one')).toBeFocused();
    await page.screenshot({ path: 'test-results/controls-apps.png' });
    await press(page, 'Enter');
    await expect(phone.getByTestId('app-one')).toBeVisible();
    await press(page, 'ArrowDown'); // the tile has gone: begin in the app
    await expect(
      phone.getByRole('button', { name: 'Back to the home screen' }),
    ).toBeFocused();

    await pageStill(page, 'after opening an app');

    // A game in the phone keeps the arrows.
    await phone.locator('.phone-app').evaluate((el) => {
      el.insertAdjacentHTML(
        'beforeend',
        '<div data-arrows="own"><button>Game</button></div>',
      );
      const w = window as unknown as { __kept: number };
      w.__kept = 0;
      window.addEventListener('keydown', (e) => {
        if (e.code.startsWith('Arrow') && !e.defaultPrevented) w.__kept += 1;
      });
    });
    await phone
      .getByRole('button', { name: 'Game', exact: true })
      .evaluate((el) => el.focus({ preventScroll: true }));
    await press(page, 'ArrowDown', 'ArrowUp', 'ArrowLeft');
    expect(await focused(page)).toBe('Game');
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    await press(page, 'ArrowDown');
    expect(await focused(page)).toBe('');
    expect(
      await page.evaluate(
        () => (window as unknown as { __kept: number }).__kept,
      ),
    ).toBe(4);
    await press(page, 'KeyP');
    await expect(phone).toBeHidden();
  });

  await pageStill(page, 'after the phone');

  await test.step('a conversation', async () => {
    await page.evaluate(async () => {
      const { useTaskStore } = (await import(
        // @ts-expect-error served by Vite, not known to the compiler
        '/src/state/task-store.ts'
      )) as {
        useTaskStore: {
          getState(): {
            openDialogue(
              id: string,
              name: string,
              params: object,
              own: boolean,
            ): void;
          };
        };
      };
      useTaskStore.getState().openDialogue('order', 'Test', {}, false);
    });
    const box = page.getByTestId('dialogue');
    await expect(box).toBeVisible();
    const line = await page.getByTestId('dialogue-text').textContent();
    await expect(page.getByTestId('dialogue-option-1')).toBeFocused();
    await press(page, 'ArrowDown');
    await expect(page.getByTestId('dialogue-option-2')).toBeFocused();
    await page.screenshot({ path: 'test-results/controls-talk.png' });
    await press(page, 'Enter');
    await expect
      .poll(async () =>
        (await box.isVisible())
          ? page.getByTestId('dialogue-text').textContent()
          : '',
      )
      .not.toBe(line);
    if (await box.isVisible()) await press(page, 'Escape');
    await expect(box).toBeHidden();
  });
  await pageStill(page, 'at the end');
  expect(errors).toEqual([]);
});

test('sports and chess: arrows play the game', async ({ page }) => {
  test.setTimeout(400_000);
  const errors = watch(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({
        graphics: 'low',
        clock: 'fast',
        volume: 0.8,
        arrowKeysTurn: true,
      }),
    ),
  );
  await startNewGame(page);
  const play = async (place: string, id: string, mode: string) => {
    await goToPlace(page, place);
    await press(page, 'KeyP');
    const phone = page.getByRole('dialog', { name: 'Phone' });
    await phone.getByRole('tab', { name: 'Games' }).click();
    await phone.getByTestId(`play-${id}-${mode}`).click();
    await expect(page.getByTestId('mg-id')).toHaveText(`${id}:${mode}`);
    if (id === 'cricket') await startCricket(page);
    if (id === 'futsal') await startFutsal(page);
    if (id === 'basketball') await startBasketball(page);
    if (isRally(id)) await startRally(page);
    if (hasCard(id)) await startCard(page);
    await expect(page.getByTestId('mg-status')).not.toHaveText('Starting…');
    await page.waitForTimeout(500);
  };
  const leave = async (id = '') => {
    await press(page, 'Escape');
    if (hasPause(id)) await leaveCricket(page);
    if (hasCard(id)) await page.getByTestId('esc-leave').click();
    await expect(page.getByTestId('mg-id')).not.toContainText(':');
  };

  for (const [place, id, mode, free] of [
    ['area:futsal', 'futsal', 'quick', false],
    ['area:futsal', 'futsal', 'penalties', false],
    ['area:cricket-ground', 'cricket', 'batting', false],
    ['area:basketball', 'basketball', 'freethrows', false],
    ['area:badminton', 'badminton', 'quick', false],
    ['space:C-B1-TABLETENNIS', 'tabletennis', 'quick', false],
    ['space:E-G-LIBRARY', 'bookhunt', 'timed', true],
  ] as const)
    await test.step(`${id} ${mode}`, async () => {
      await play(place, id, mode);
      const from = await heading(page);
      if (free) {
        await walk(page, ['ArrowRight'], 400);
        expect(turned(from, await heading(page))).toBeGreaterThan(20);
        expect(
          Math.max(
            await walk(page, ['ArrowUp'], 700),
            await walk(page, ['ArrowDown'], 700),
          ),
        ).toBeGreaterThan(0.4);
      } else {
        // Up walks nowhere, Left and Right aim: the view stays.
        await walk(page, ['ArrowLeft'], 300);
        expect(await heading(page)).toBe(from);
        if (mode === 'batting' || mode === 'freethrows')
          expect(await walk(page, ['ArrowUp'], 400)).toBeLessThan(0.05);
      }
      await leave(id);
    });

  await test.step('chess', async () => {
    await play('space:A-G-STUDENTCENTRE', 'chess', 'easy');
    // The development overlay lies over the panel in this small window.
    await page.addStyleTag({
      content: '.dev-overlay { pointer-events: none; opacity: 0; }',
    });
    await page.getByTestId('mg-option-1').click(); // White
    await page.waitForTimeout(1500);
    const say = page.locator('.board-panel [aria-live]');
    const at = await playerPosition(page);
    const from = await heading(page);
    await press(page, 'ArrowUp'); // shows the cursor on e2
    await expect(say).toContainText('e2');
    await press(page, 'ArrowUp');
    await expect(say).toContainText('e3');
    await press(page, 'ArrowRight');
    await expect(say).toContainText('f3');
    await press(page, 'ArrowLeft', 'ArrowDown');
    await expect(say).toContainText('e2');
    expect(distance(at, await playerPosition(page))).toBeLessThan(0.02);
    expect(await heading(page)).toBe(from);
    await leave('chess');
  });
  await pageStill(page, 'at the end');
  expect(errors).toEqual([]);
});
