import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// Classroom games: each one starts from a chair or the phone, plays to a
// result, and leaves nothing behind, whether it is finished or left with Esc.

test.use({ viewport: { width: 800, height: 450 } });
const ROOM = 'C-1-CS1';

async function setup(page: Page) {
  // Files saved while a test runs must not reload its page.
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() => {
    // Every listener on the page, added minus removed.
    const w = window as unknown as { __listeners: number };
    w.__listeners = 0;
    const { addEventListener: add, removeEventListener: remove } =
      EventTarget.prototype;
    const seen = new WeakMap<object, Set<string>>();
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      // React hears the loading of every picture and lets it go with it.
      if (fn && !(this instanceof HTMLImageElement)) {
        const set = seen.get(fn) ?? new Set<string>();
        if (!set.has(type)) w.__listeners += 1;
        seen.set(fn, set.add(type));
      }
      return add.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      if (fn && seen.get(fn)?.delete(type)) w.__listeners -= 1;
      return remove.call(this, type, fn, opts);
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  return errors;
}

async function goTo(page: Page, target: string) {
  await page.getByLabel('Task target').fill(target);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(700);
}

/** What stands in the game's own state line; empty when no game runs. */
const state = (page: Page) =>
  page.evaluate(() =>
    (
      document
        .querySelector('[data-testid=minigame-hud]')
        ?.getAttribute('data-state') ?? ''
    ).split('|'),
  );
/** Everything a game borrows: listeners, page marks, place of the player. */
const world = (page: Page) =>
  page.evaluate(() => ({
    listeners: (window as unknown as { __listeners: number }).__listeners,
    marks: document.documentElement.classList.contains('playing-class'),
  }));

/** Games with a start card: nothing runs before Start. */
const CARDS = ['sneakphone', 'paperthrow'];
async function start(page: Page) {
  await expect(page.getByTestId('card-start')).toBeVisible();
  await page.keyboard.press('KeyE');
  // The card stands in front of the panel of the game until then.
  await expect
    .poll(async () => (await state(page))[0])
    .toMatch(/^(class|play)$/);
}
/** Such a game ends by itself; the card then offers another round. */
async function over(
  page: Page,
  act: (s: string[]) => Promise<void>,
  id: string,
) {
  const last = page.getByTestId('mg-last');
  const end = Date.now() + 240_000;
  while (Date.now() < end) {
    if ((await last.textContent()) === `${id}:finished`) return;
    const s = await state(page);
    if (s[0]) await act(s);
    await page.waitForTimeout(40);
  }
  throw new Error(`${id} did not end`);
}

/** Closes the result (the card offers another round), out of the game. */
async function leave(page: Page, before: Awaited<ReturnType<typeof world>>) {
  await page
    .getByTestId('mg-result')
    .getByRole('button', { name: 'Close' })
    .click();
  await expect(page.getByTestId('minigame-hud')).toBeHidden();
  await expect.poll(() => world(page)).toEqual(before);
}

async function play(page: Page, id: string, mode: string) {
  const before = await world(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await page.waitForTimeout(300);
  await phone.getByTestId(`play-${id}-${mode}`).click();
  await expect(phone).toBeHidden();
  if (CARDS.includes(id)) await start(page);
  else await expect.poll(async () => (await state(page))[0]).toBe('intro');
  return before;
}

async function expectClean(
  page: Page,
  id: string,
  how: 'finished' | 'exited',
  before: Awaited<ReturnType<typeof world>>,
) {
  await expect(page.getByTestId('mg-last')).toHaveText(`${id}:${how}`);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await expect(page.getByTestId('minigame-hud')).toBeHidden();
  await expect.poll(() => world(page)).toEqual(before);
}

/** Plays with `act` until the last card shows, then leaves with it. */
async function finish(
  page: Page,
  act: (s: string[]) => Promise<void>,
  go = 'Space',
) {
  const end = Date.now() + 200_000;
  while (Date.now() < end) {
    const s = await state(page);
    if (s[0] === 'end' || !s[0]) break;
    if (s[0] === 'intro' || s[0] === 'report') await page.keyboard.press(go);
    else await act(s);
    await page.waitForTimeout(30);
  }
  await expect.poll(async () => (await state(page))[0]).toBe('end');
  await expect(page.getByTestId('mg-act-again')).toBeVisible();
  await page.getByTestId('mg-act-leave').click();
}

test('sit down, choose a game with a number, Esc leaves every one cleanly', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await goTo(page, `fixture:seat:${ROOM}:20`);
  await page.keyboard.press('KeyE');
  const menu = page.getByTestId('seat-menu');
  await expect(menu).toBeVisible();
  const before = await world(page);
  for (const [i, id] of [
    'sneakphone',
    'paperthrow',
    'quiz',
    'presentation',
    'attendance',
  ].entries()) {
    await page.keyboard.press(`Digit${i + 1}`);
    await expect(page.getByTestId('mg-id')).toContainText(id);
    if (CARDS.includes(id)) {
      await start(page);
      await expect(menu).toBeHidden();
      await page.waitForTimeout(1200);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('esc-leave')).toBeVisible();
      await page.keyboard.press('Digit3');
    } else {
      await expect.poll(async () => (await state(page))[0]).toBe('intro');
      await expect(menu).toBeHidden();
      // Into the game, not only its first card.
      await page.waitForTimeout(700);
      await page.keyboard.press(id === 'attendance' ? 'Digit1' : 'Space');
      await expect.poll(async () => (await state(page))[0]).not.toBe('intro');
      await page.waitForTimeout(1200);
      await page.keyboard.press('Escape');
    }
    // The player sits in the same chair again.
    await expect(menu).toBeVisible();
    await expectClean(page, id, 'exited', before);
  }
  await page.keyboard.press('KeyE');
  await expect(menu).toBeHidden();
  expect(errors).toEqual([]);
});

test("don't get caught: three times is the end of the class", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  const before = await play(page, 'sneakphone', 'achanak');
  // The phone is never hidden: warned twice, then sent out.
  await page.keyboard.down('Space');
  const seen = new Set<string>();
  await over(
    page,
    async ([phase, , , , , , caught]) => {
      seen.add(`${phase}${caught}`);
    },
    'sneakphone',
  );
  await page.keyboard.up('Space');
  expect([...seen]).toEqual(
    expect.arrayContaining(['class0', 'caught1', 'caught2', 'caught3']),
  );
  await expect(page.getByTestId('mg-result')).toContainText('Sent out');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await leave(page, before);
  expect(errors).toEqual([]);
});

test('paper throw: real throws until the paper is gone', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  const before = await play(page, 'paperthrow', 'round');
  let threw = 0;
  await over(
    page,
    async ([phase, , doing]) => {
      if (phase !== 'play' || doing !== 'write') return;
      await page.keyboard.down('Space');
      await page.waitForTimeout(200);
      await page.keyboard.up('Space');
      threw += 1;
      await page.waitForTimeout(450);
    },
    'paperthrow',
  );
  expect(threw).toBeGreaterThan(0);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await leave(page, before);
  expect(errors).toEqual([]);
});

test('surprise quiz: whispers, and eight right answers', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  const before = await play(page, 'quiz', 'surprise');
  let heard = 0,
    last = '';
  await finish(page, async ([phase, , index, , answer]) => {
    if (phase !== 'ask' || index === last) return;
    if (index === '0') {
      await page.keyboard.down('KeyA');
      await expect(page.locator('.class-hud__talk.is-left li')).toBeVisible();
      await page.keyboard.up('KeyA');
      heard += 1;
    }
    last = index!;
    await page.keyboard.press(`Digit${Number(answer) + 1}`);
  });
  expect(heard).toBe(1);
  await expectClean(page, 'quiz', 'finished', before);
  await expect(page.getByTestId('mg-result')).toContainText('8 of 8');
  expect(errors).toEqual([]);
});

test('presentation day: slides, the hung projector and the question', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  const before = await play(page, 'presentation', 'talk');
  const seen = new Set<string>();
  await finish(page, async ([phase, , , mark, at]) => {
    seen.add(phase!);
    if (phase === 'turn') await page.keyboard.press('KeyE');
    else if (phase === 'hang' || phase === 'question')
      await page.keyboard.press('Digit1');
    else if (phase === 'talk' && Number(mark) > Number(at) - 0.1)
      await page.keyboard.press('Space');
  });
  expect([...seen]).toEqual(
    expect.arrayContaining(['talk', 'turn', 'hang', 'question']),
  );
  await expectClean(page, 'presentation', 'finished', before);
  expect(errors).toEqual([]);
});

test('attendance rush: names are read until the player is in the room', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await goTo(page, `space:${ROOM}`);
  // The walking map comes a little later than the rooms.
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 60_000,
  });
  const before = await play(page, 'attendance', 'arrows');
  await finish(
    page,
    async ([phase, room, read]) => {
      if (phase !== 'run' || Number(read) < 3) return;
      await expect(page.locator('.class-hud__talk.is-top li')).toBeVisible();
      await goTo(page, `space:${room}`);
    },
    'Digit1',
  );
  await expectClean(page, 'attendance', 'finished', before);
  await expect(page.getByTestId('mg-result')).toContainText('Present');
  expect(errors).toEqual([]);
});
