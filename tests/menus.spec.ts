import { expect as strict, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { goToPlace, startNewGame, waitForGame, toMenu } from './helpers';

// Every menu can be used with the keys alone from the moment it opens: its
// first button has the focus and a ring, the arrows move, Enter and Space
// press. No mouse in this file, except where a test says why.

test.use({ viewport: { width: 1100, height: 620 } });
// One run shows every menu that is wrong, not only the first.
const expect = strict.configure({ soft: true });

/** The focused element: its words, its ring in px, and whether it is in sight. */
const focus = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { name: '', ring: 0, seen: false };
    const box = el.getBoundingClientRect();
    const ringOf = (e: Element | null) =>
      e && getComputedStyle(e).outlineStyle !== 'none'
        ? parseFloat(getComputedStyle(e).outlineWidth)
        : 0;
    // The start screen shows the choice in its own way: a bar beside the large word,
    // a thick red line under what one writes on the card.
    const markOf = (e: HTMLElement) =>
      e.matches('.title-line.is-on')
        ? parseFloat(getComputedStyle(e, '::before').width)
        : e.matches('.card__lines :is(input, select)') &&
            getComputedStyle(e).boxShadow !== 'none'
          ? parseFloat(getComputedStyle(e).borderBottomWidth)
          : // The cards of the games fill the chosen button, or put a bar beside it.
            e.matches('.cards-page .choice__way.is-on') ||
              (e.closest('.cards-page') &&
                getComputedStyle(e).backgroundColor === 'rgb(255, 178, 36)')
            ? 3
            : 0;
    // The pause menu has one frame for all buttons: it counts where it really lies.
    const frame = el
      .closest('[role=dialog]')
      ?.querySelector('.glide.is-on')
      ?.getBoundingClientRect();
    const framed =
      frame &&
      el.matches('[data-glide]') &&
      (['left', 'top', 'width', 'height'] as const).every(
        (side) => Math.abs(frame[side] - box[side]) < 2,
      );
    return {
      name: (
        el.getAttribute('aria-label') ??
        (el instanceof HTMLInputElement
          ? el.labels?.[0]?.textContent
          : el.innerText) ??
        ''
      )
        .replace(/\s+/g, ' ')
        .trim(),
      ring: Math.max(
        ringOf(el),
        ringOf(el.closest('label')),
        markOf(el),
        framed ? 3 : 0,
      ),
      seen: box.top >= -1 && box.bottom <= innerHeight + 1 && box.height > 0,
    };
  });

/** The menu has just opened: this has the focus, and one can see it. */
async function opens(page: Page, name: string | RegExp, shot?: string) {
  await strict.poll(async () => (await focus(page)).name).toMatch(name);
  // The menus slide in.
  await page.waitForTimeout(450);
  const now = await focus(page);
  expect(now.name).toMatch(name);
  expect(now.ring, `ring on ${now.name}`).toBeGreaterThanOrEqual(3);
  expect(now.seen, `${now.name} is in sight`).toBe(true);
  if (shot) await page.screenshot({ path: `test-results/menus-${shot}.png` });
}
const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};
const at = async (page: Page, name: string | RegExp) =>
  expect((await focus(page)).name).toMatch(name);
/** Presses a key until something has the focus. */
async function reach(page: Page, key: string, goal: Locator, most = 12) {
  for (let n = 0; n <= most; n += 1) {
    if (await goal.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`${key} did not reach ${String(goal)}`);
}
/** A key that stays down, as the keyboard repeats it. */
async function hold(page: Page, key: string, times = 5) {
  for (let i = 0; i < times; i += 1) {
    await page.keyboard.down(key);
    await page.waitForTimeout(40);
  }
}
const store = (page: Page, path: string, name: string, state: object) =>
  page.evaluate(
    async ([file, hook, next]) => {
      const m = (await import(/* @vite-ignore */ file)) as Record<
        string,
        { setState(s: object): void }
      >;
      m[hook]!.setState(next);
    },
    [path, name, state] as const,
  );
const GAMES = ['/src/state/minigame-store.ts', 'useMiniGameStore'] as const;

async function setup(page: Page) {
  // Files saved while a test runs must not reload its page.
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  // The development panel lies over the menus in a small window.
  await page.addStyleTag({ content: '.dev-overlay { opacity: 0; }' });
  return errors;
}
/** Starts a game where the player stands, and its card with Enter. */
async function start(page: Page, id: string, mode: string) {
  const why = await page.evaluate(
    async ([game, how]) => {
      const m = (await import(
        // @ts-expect-error served by Vite, not known to the compiler
        '/src/state/minigame-store.ts'
      )) as {
        useMiniGameStore: {
          getState(): { start(id: string, mode: string): string | undefined };
        };
      };
      return m.useMiniGameStore.getState().start(game, how);
    },
    [id, mode] as const,
  );
  strict(why).toBeUndefined();
  await strict(page.getByTestId('mg-id')).toHaveText(`${id}:${mode}`);
}
/** Down to "Leave" in the Esc menu of a game. */
async function leaveMenu(page: Page) {
  await reach(page, 'ArrowDown', page.getByTestId('esc-leave'), 4);
  await press(page, 'Enter');
}
const running = (page: Page) => page.getByTestId('mg-id');

test('title pages, from the first picture into the game', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', clock: 'fast', volume: 0 }),
    ),
  );
  await page.goto('/');
  await toMenu(page);
  // The very first picture may take long; the focus comes with it.
  await strict(page.getByRole('button', { name: 'New game' })).toBeFocused({
    timeout: 60_000,
  });
  await opens(page, 'New game', 'title');
  await press(page, 'ArrowDown');
  await at(page, 'Play with friends');
  await press(page, 'ArrowDown', 'ArrowDown');
  await at(page, 'Controls');
  await press(page, 'Enter');
  await opens(page, 'On campus', 'title-controls');
  // The parts at the left lead through the long list.
  const list = page.getByRole('dialog', { name: 'Controls' });
  await press(page, 'ArrowDown', 'Enter');
  await at(page, 'Driving');
  expect(
    await list.locator('.page__list').evaluate((el) => el.scrollTop),
  ).toBeGreaterThan(60);
  // Any key lights up in it, and says what it does.
  await page.keyboard.down('KeyH');
  await expect(list.getByRole('status')).toHaveText('Horn');
  await expect(list.locator('tr.is-down')).toHaveCount(1);
  await page.keyboard.up('KeyH');
  await reach(page, 'ArrowDown', list.getByRole('button', { name: 'Back' }));
  await press(page, 'Space');
  await expect(list).toBeHidden();
  // Back on the button that opened it.
  await opens(page, 'Controls');
  await press(page, 'ArrowUp', 'Enter');
  await opens(page, /Low/, 'title-settings');
  await press(page, 'Escape');
  await opens(page, 'Settings');
  await press(page, 'ArrowUp', 'ArrowUp', 'Enter');
  await opens(page, /Display name/, 'register');
  await press(page, 'Tab');
  await page.keyboard.type('23L-1234');
  await press(page, 'Tab');
  // By its first letters: on a Mac the arrows only open the list.
  await page.keyboard.type('Comp');
  await strict(page.getByLabel('Department')).toHaveValue('cs');
  await press(page, 'Tab');
  await reach(page, 'Tab', page.getByRole('button', { name: 'Start' }), 60);
  await press(page, 'Space');
  await waitForGame(page);
  strict((await focus(page)).name).toBe('');
});

test('pause, settings, time, controls and a talk', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goToPlace(page, 'area:futsal');
  await test.step('a held key does not run through the menu', async () => {
    await hold(page, 'ArrowUp');
    await press(page, 'Escape');
    await strict(
      page.getByRole('dialog', { name: 'Pause menu' }),
    ).toBeVisible();
    await hold(page, 'ArrowUp', 8);
    await opens(page, 'Resume', 'pause');
    await page.keyboard.up('ArrowUp');
  });
  const pause = page.getByRole('dialog', { name: 'Pause menu' });
  await test.step('a key for every tile, and Esc is one step back', async () => {
    // The picture is changed with three keys: Esc, S, Right.
    await press(page, 'KeyS');
    await opens(page, /Low/, 'settings');
    await press(page, 'ArrowRight');
    await at(page, 'Medium');
    await press(page, 'ArrowLeft', 'Escape');
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();
    // On the tile one came from.
    await opens(page, 'Settings');
    await press(page, 'KeyT');
    await opens(page, 'Set time', 'time');
    await reach(page, 'ArrowDown', page.getByRole('button', { name: 'Back' }));
    await press(page, 'Enter');
    await opens(page, 'Time controls');
    await press(page, 'ArrowRight', 'ArrowRight');
    await at(page, 'Controls');
    await press(page, 'Enter');
    await opens(page, 'On campus', 'controls');
    const back = page.getByRole('button', { name: 'Back' });
    await reach(page, 'ArrowDown', back);
    // Enter that stays down goes back once, and not on through the menu.
    await hold(page, 'Enter', 6);
    await page.keyboard.up('Enter');
    await opens(page, 'Controls');
  });

  await test.step('settings: a slider lets go, a group is put back', async () => {
    await press(page, 'KeyS');
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('button', { name: 'On screen' }).click();
    await at(page, 'Size of the display');
    await press(page, 'ArrowRight');
    const size = settings.getByRole('slider', { name: 'Size of the display' });
    await expect(size).toHaveValue('105');
    const always = settings.getByTestId('set-hud-always');
    await always.check();
    await settings.getByRole('button', { name: 'Reset On screen' }).click();
    await expect(size).toHaveValue('100');
    await expect(always).not.toBeChecked();
    await settings.getByRole('button', { name: 'Sound', exact: true }).click();
    await at(page, 'Volume');
    await press(page, 'ArrowRight', 'ArrowRight');
    const volume = settings.getByRole('slider', {
      name: 'Volume',
      exact: true,
    });
    await expect(volume).toHaveValue('82');
    await press(page, 'ArrowDown');
    await at(page, 'Ambience volume');
    await expect(volume).toHaveValue('82');
    await press(page, 'ArrowUp');
    await at(page, 'Volume');
    await settings.getByRole('button', { name: 'Reset Sound' }).click();
    await expect(volume).toHaveValue('80');
    // Only this group: the picture is still the chosen one.
    await expect(settings.getByRole('radio', { name: 'Low' })).toBeChecked();
    await expect(
      settings.getByRole('button', { name: 'Reset Sound' }),
    ).toHaveCount(0);
    await press(page, 'Escape');
    await opens(page, 'Settings');
    // It opens again where it was.
    await press(page, 'KeyS');
    await opens(page, 'Volume');
    await press(page, 'Escape');
  });

  await test.step('games: the way there with Esc, G, Enter', async () => {
    await strict(pause).toBeVisible();
    await press(page, 'KeyG');
    // One stands at the futsal court: that game comes first.
    await opens(page, 'Futsal', 'games');
    const games = page.getByRole('dialog', { name: 'Games' });
    await games.getByRole('button', { name: 'In class' }).click();
    await press(page, 'Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('guide')).toBeVisible();
    await press(page, 'KeyX');
    await expect(page.getByTestId('guide')).toBeHidden();
  });

  await test.step('map: a waypoint with M and Enter', async () => {
    await press(page, 'KeyM');
    const map = page.getByRole('dialog', { name: 'Campus map overlay' });
    await opens(page, /Buildings/, 'map');
    await expect(map.getByTestId('kind-block')).toContainText('6');
    const place = map.getByTestId('map-place');
    const name = await place.getByRole('heading').textContent();
    await press(page, 'ArrowRight');
    await expect(place.getByRole('heading')).not.toHaveText(name!);
    await press(page, 'ArrowDown');
    await at(page, /Food/);
    const food = (await place.getByRole('heading').textContent())!;
    await press(page, 'Enter');
    await expect(place.getByRole('status')).toContainText('Waypoint set');
    await expect(map.locator('.map-way')).toHaveCount(1);
    await press(page, 'KeyM');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('guide')).toContainText(food);
    await press(page, 'KeyX');
    // The mouse: anywhere on the ground is a mark of one's own.
    await press(page, 'KeyM');
    await strict(map).toBeVisible();
    await page.waitForTimeout(400);
    const you = (await map.getByTestId('map-player').boundingBox())!;
    await page.mouse.click(you.x + you.width / 2 + 46, you.y + you.height / 2);
    await expect(place).toContainText(/Your mark|on foot/);
    await press(page, 'Escape');
    await store(page, '/src/state/guide-store.ts', 'useGuideStore', {
      goal: undefined,
    });
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  await test.step('which game: E at a pitch', async () => {
    await strict(page.getByTestId('play-prompt')).toBeVisible();
    // The keys belong to the walk again a few frames after the menu has gone.
    await page.waitForTimeout(500);
    await press(page, 'KeyE');
    await opens(page, /1 /, 'chooser');
    await press(page, 'ArrowDown');
    await at(page, /2 /);
    await reach(
      page,
      'ArrowDown',
      page.getByRole('button', { name: 'Not now' }),
    );
    await press(page, 'Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  await test.step('walking again: nothing has the focus', async () => {
    strict((await focus(page)).name).toBe('');
    await press(page, 'ArrowUp', 'Space');
    strict((await focus(page)).name).toBe('');
  });

  await test.step('the card with the result', async () => {
    const last = {
      id: 'futsal',
      mode: 'penalties',
      title: 'Futsal',
      summary: 'You won 4 : 3.',
      finished: true,
      details: ['A test.'],
    };
    await store(page, ...GAMES, { last });
    await opens(page, /^Play again/i, 'result');
    await press(page, 'ArrowRight');
    await at(page, 'Another game');
    await press(page, 'ArrowRight');
    await at(page, 'Close');
    await press(page, 'Enter');
    await expect(page.getByTestId('mg-result')).toBeHidden();
    // Who walks on is not held up by it.
    await store(page, ...GAMES, { last });
    await opens(page, /^Play again/i);
    await press(page, 'KeyW');
    await at(page, /^$/);
    await press(page, 'ArrowRight', 'Space');
    await at(page, /^$/);
    await expect(page.getByTestId('mg-result')).toBeVisible();
    await store(page, ...GAMES, { last: undefined });
    await store(page, ...GAMES, { last });
    await opens(page, /^Play again/i);
    await press(page, 'Enter');
    await strict(running(page)).toHaveText('futsal:penalties');
  });
  expect(errors).toEqual([]);
});

for (const [id, mode, place] of [
  ['cricket', 'match', 'area:cricket-ground'],
  ['futsal', 'match', 'area:futsal'],
  ['futsal', 'penalties', 'area:futsal'],
  ['basketball', 'freethrows', 'area:basketball'],
  ['badminton', 'quick', 'area:badminton'],
  ['tabletennis', 'quick', 'space:C-B1-TABLETENNIS'],
] as const)
  test(`${id} ${mode}: setup and pause`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors = await setup(page);
    await goToPlace(page, place);
    await start(page, id, mode);
    const go = page.getByTestId('set-go');
    await strict(go).toBeVisible({ timeout: 30_000 });
    // The first row: its value has the focus, and the arrows change it.
    const rows = page.locator('.ground [role=radiogroup]');
    const chosen = rows.first().locator('[aria-checked=true]');
    await strict(chosen).toBeFocused();
    await opens(page, /./, `${id}-${mode}-setup`);
    if ((await rows.count()) > 1) {
      await press(page, 'ArrowDown');
      await expect(rows.nth(1).locator('[aria-checked=true]')).toBeFocused();
    }
    await press(page, 'Enter');
    await strict(go).toBeHidden();
    await page.waitForTimeout(1200);

    // Running when Esc comes: the menu stays on "Resume".
    await hold(page, 'ArrowDown');
    await press(page, 'Escape');
    await strict(page.locator('.ground__list')).toBeVisible();
    await hold(page, 'ArrowDown', 6);
    await opens(page, /^Resume/, `${id}-${mode}-pause`);
    await page.keyboard.up('ArrowDown');
    await press(page, 'ArrowDown');
    expect((await focus(page)).name).not.toMatch(/^Resume/);
    await press(page, 'ArrowUp');
    await at(page, /^Resume/);
    await press(page, 'Space');
    await strict(page.locator('.ground__list')).toBeHidden();
    await at(page, /^$/);
    await page.waitForTimeout(1200);
    await press(page, 'Escape');
    await opens(page, /^Resume/);
    const leave = page.getByRole('button', { name: 'Leave match' });
    await reach(page, 'ArrowDown', leave, 6);
    await press(page, 'Enter');
    await strict(running(page)).not.toContainText(':');
    // A game that was given up: one line, which takes no key and goes by itself.
    await at(page, /^$/);
    await expect(page.getByTestId('mg-result')).toBeHidden();
    expect(errors).toEqual([]);
  });

test('table games and bike repair: which way, questions, Esc menu', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  const close = async () => {
    await strict(running(page)).not.toContainText(':');
    await expect(page.getByTestId('mg-result')).toBeHidden();
  };
  await goToPlace(page, 'space:A-G-STUDENTCENTRE');
  await start(page, 'chess', 'easy');
  await opens(page, /^Start/, 'chess-card');
  await press(page, 'Enter');
  await opens(page, /White/, 'chess-side');
  await press(page, 'ArrowDown');
  await at(page, /Black/);
  await press(page, 'ArrowUp', 'Enter');
  await page.waitForTimeout(1500);
  await at(page, /^$/);
  // Now the arrows move on the board.
  const say = page.locator('.board-panel [aria-live]');
  await press(page, 'ArrowUp', 'ArrowUp');
  await expect(say).toContainText('e3');
  await press(page, 'KeyR');
  await opens(page, /Yes, resign/);
  await press(page, 'ArrowDown', 'Space');
  await expect(page.getByTestId('mg-question')).toBeHidden();
  await at(page, /^$/);
  await press(page, 'ArrowUp');
  await expect(say).toContainText('e4');
  await press(page, 'Escape');
  await opens(page, /Go on/, 'chess-esc');
  await leaveMenu(page);
  await close();

  // Started with E at the table: the way to play is a question.
  await start(page, 'carrom', 'ask');
  await opens(page, /Easy/, 'carrom-ask');
  await press(page, 'ArrowDown');
  await at(page, /Medium/);
  await press(page, 'Enter');
  await expect(page.getByTestId('start-card')).toBeHidden();
  await strict(page.locator('.board-panel')).toBeVisible({ timeout: 20_000 });
  await at(page, /^$/);
  await press(page, 'Escape');
  await opens(page, /Go on/);
  await leaveMenu(page);
  await close();

  await goToPlace(page, 'area:bike-parking');
  await start(page, 'bikerepair', 'friends');
  await opens(page, /^Start/, 'bike-card');
  await reach(page, 'ArrowRight', page.getByTestId('card-leave'));
  await reach(page, 'ArrowLeft', page.getByTestId('card-start'));
  await press(page, 'Enter');
  await expect(page.getByTestId('start-card')).toBeHidden();
  await page.waitForTimeout(2500);
  await press(page, 'Escape');
  await opens(page, /Go on/, 'bike-esc');
  await press(page, 'Space');
  await expect(page.getByTestId('game-esc')).toBeHidden();
  await page.waitForTimeout(300);
  await press(page, 'Escape');
  await opens(page, /Go on/);
  // The film has keys of its own; after it the focus is where it was.
  await reach(page, 'ArrowUp', page.getByTestId('watch-tutorial'));
  await press(page, 'Enter');
  await strict(page.getByTestId('tutorial')).toBeVisible();
  await page.waitForTimeout(600);
  await press(page, 'Space');
  await expect(page.getByTestId('tutorial')).toHaveAttribute(
    'data-paused',
    'true',
  );
  await press(page, 'Escape');
  await strict(page.getByTestId('tutorial')).toBeHidden();
  await opens(page, /Watch tutorial/);
  await leaveMenu(page);
  await close();
  expect(errors).toEqual([]);
});

test('classroom, a story, a talk and WASTED', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goToPlace(page, 'fixture:seat:C-1-CS1:20');
  await press(page, 'KeyE');
  await opens(page, /Don.t get caught|1 /, 'seat');
  await press(page, 'ArrowDown', 'ArrowDown');
  await at(page, /^3 /);
  await press(page, 'Enter');
  await strict(running(page)).toContainText('quiz');
  await opens(page, /^Start/);
  await press(page, 'Space');
  await expect(page.getByTestId('start-card')).toBeHidden();
  await page.waitForTimeout(1500);
  await press(page, 'Escape');
  await opens(page, /Go on/, 'quiz-esc');
  await leaveMenu(page);
  await strict(running(page)).not.toContainText(':');
  // The menu of the chair again.
  await opens(page, /^1 /);
  await press(page, 'KeyE');
  await expect(page.getByTestId('seat-menu')).toBeHidden();

  await start(page, 'fypdemo', 'bus');
  await opens(page, /^Start/);
  await press(page, 'Enter');
  await strict(page.getByTestId('minigame-hud')).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForTimeout(2500);
  await press(page, 'Escape');
  await opens(page, /Go on/, 'story-esc');
  await leaveMenu(page);
  await strict(running(page)).not.toContainText(':');
  await press(page, 'KeyW');

  await page.evaluate(async () => {
    const { useTaskStore } = (await import(
      // @ts-expect-error served by Vite, not known to the compiler
      '/src/state/task-store.ts'
    )) as {
      useTaskStore: {
        getState(): {
          openDialogue(id: string, who: string, p: object, own: boolean): void;
        };
      };
    };
    useTaskStore.getState().openDialogue('order', 'Test', {}, false);
  });
  await opens(page, /^1 /, 'talk');
  await press(page, 'ArrowDown');
  await at(page, /^2 /);
  await press(page, 'Escape');
  await expect(page.getByTestId('dialogue')).toBeHidden();

  await store(page, '/src/state/conduct-store.ts', 'useConductStore', {
    wasted: true,
  });
  await strict(page.getByTestId('wasted')).toBeVisible({ timeout: 20_000 });
  await opens(page, /Start again/, 'wasted');
  await press(page, 'Enter');
  await expect(page.getByTestId('wasted')).toBeHidden({ timeout: 20_000 });
  expect(errors).toEqual([]);
});
