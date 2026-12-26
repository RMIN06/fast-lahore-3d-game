import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goToPlace, startNewGame } from './helpers';

// The campus stories: each starts from the phone's Games list, puts the hour
// back when it is left, and leaves nothing behind. One is played to its end.

test.use({ viewport: { width: 800, height: 450 } });

// Where each happens: the rooms near the player come and go with their walls,
// so the count of what is left behind only holds at the place itself.
const STORIES = [
  ['rumours', 'today', 'area:lawns-central'],
  ['farewell', 'walk', 'area:lawns-central'],
] as const;
/** These have a start card and no scene cards. */
const BY_HAND = new Set<string>(['rumours', 'farewell']);

/** Remade stories: a start card first, then a world of their own. */
const FILMED = [
  ['fypdemo', 'bus', 'space:D-G-BENCHES', /^work:0:on/],
  ['examweek', 'new', 'space:E-G-LIBRARY', /^day1:night:read/],
] as const;

async function setup(page: Page) {
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  return errors;
}

async function play(page: Page, id: string, mode: string) {
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId(`play-${id}-${mode}`).click();
  await expect(phone).toBeHidden();
  await expect(page.getByTestId('mg-id')).toHaveText(`${id}:${mode}`);
}

async function expectClean(page: Page, id: string, how: string) {
  await expect(page.getByTestId('mg-last')).toHaveText(`${id}:${how}`, {
    timeout: 15_000,
  });
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await expect(page.getByTestId('story-veil')).toBeHidden();
  await page
    .getByTestId('mg-result')
    .getByRole('button', { name: 'Close' })
    .click();
}

/** Minutes of the day on the game's clock. */
const minutes = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/state/clock-store.ts';
    const { gameClock } = (await import(/* @vite-ignore */ path)) as {
      gameClock: { day: number; minutes: number };
    };
    return gameClock.day * 1440 + gameClock.minutes;
  });

test('every story starts from the phone, and Esc puts everything back', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors = await setup(page);
  for (const [id, mode, place] of STORIES) {
    await goToPlace(page, place);
    await page.waitForTimeout(2500);
    const before = await minutes(page);
    await play(page, id, mode);
    if (BY_HAND.has(id)) {
      // Played by hand: a start card first, then straight into the picture.
      await page.getByTestId('card-start').click({ timeout: 20_000 });
      await page.waitForTimeout(2500);
      await expect(page.getByTestId('minigame-hud')).toBeVisible();
      await page.keyboard.press('Escape');
      await page.getByTestId('esc-leave').click();
    } else {
      // The first scene card arrives, and goes at the press of a key.
      await expect(page.getByTestId('story-veil')).toBeVisible({
        timeout: 20_000,
      });
      await page.waitForTimeout(2500);
      await page.keyboard.press('KeyE');
      await page.waitForTimeout(1500);
      await expect(page.getByTestId('minigame-hud')).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await expectClean(page, id, 'exited');
    await expect(page.getByRole('dialog', { name: 'Pause menu' })).toBeHidden();
    // A fast day passes a minute in a second; nothing of the story's own hour.
    const passed = (await minutes(page)) - before;
    expect(passed, id).toBeGreaterThanOrEqual(0);
    expect(passed, id).toBeLessThan(30);
  }

  // A story also offers itself where it belongs.
  await goToPlace(page, 'space:E-G-LIBRARY');
  const offer = page.getByTestId('invite');
  await expect(offer).toContainText('Exam week', { timeout: 60_000 });
  await page.keyboard.press('KeyY');
  await expect(page.getByTestId('mg-id')).toHaveText('examweek:go');
  // On the start card Esc leaves at once.
  await expect(page.getByTestId('start-card')).toBeVisible();
  await page.keyboard.press('Escape');
  await expectClean(page, 'examweek', 'exited');
  expect(errors).toEqual([]);
});

test('exam week and project demo: card, keys, Esc menu, nothing left behind', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  for (const [id, mode, place, state] of FILMED) {
    await goToPlace(page, place);
    await page.waitForTimeout(2500);
    await play(page, id, mode);
    const card = page.getByTestId('start-card');
    await expect(card).toBeVisible();
    await page.waitForTimeout(2000);
    await page.getByTestId('card-start').click();
    await expect(card).toBeHidden();
    await expect(page.getByTestId('minigame-hud')).toHaveAttribute(
      'data-state',
      state,
      { timeout: 20_000 },
    );
    await expect(page.getByTestId('goal-line')).not.toBeEmpty();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('game-esc')).toBeVisible();
    await page.keyboard.press('Digit1');
    await expect(page.getByTestId('game-esc')).toBeHidden();
    await page.waitForTimeout(700);
    await page.keyboard.press('Escape');
    await page.getByTestId('esc-leave').click();
    await expectClean(page, id, 'exited');
  }
  expect(errors).toEqual([]);
});

/** Past the start card of a game that is played by hand. */
async function begin(page: Page) {
  const card = page.getByTestId('start-card');
  await expect(card).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.getByTestId('card-start').click();
  await expect(card).toBeHidden();
}
async function leave(page: Page, id: string) {
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-esc')).toBeVisible();
  await page.getByTestId('esc-leave').click();
  await expectClean(page, id, 'exited');
}

test('society week: every game begins behind its card and leaves nothing', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  for (const [mode, place, state] of [
    ['planes', 'area:cricket-ground', /^fold 0 /],
    ['poems', 'space:C-G-AUDITORIUM', /^stage 0 /],
    ['puddles', 'area:car-parking', /^race /],
  ] as const) {
    await goToPlace(page, place);
    await page.waitForTimeout(2500);
    await play(page, 'societyweek', mode);
    await begin(page);
    await expect(page.getByTestId('minigame-hud')).toHaveAttribute(
      'data-state',
      state,
      { timeout: 20_000 },
    );
    await expect(page.getByTestId('goal-line')).not.toBeEmpty();
    // The Esc menu holds the game, and lets it go on.
    await page.keyboard.press('Escape');
    await page.getByTestId('esc-on').click();
    await expect(page.getByTestId('game-esc')).toBeHidden();
    await page.waitForTimeout(700);
    await leave(page, 'societyweek');
  }
  expect(errors).toEqual([]);
});

test('campus radio: from the phone app on air, a call, an answer, a button', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  await goToPlace(page, 'area:lawns-south');
  await page.waitForTimeout(2500);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByTestId('open-radio').click();
  const piece = phone.getByTestId('radio-canteen');
  await piece.click();
  await expect(piece).toHaveAttribute('aria-pressed', 'true');
  await piece.click();
  await expect(piece).toHaveAttribute('aria-pressed', 'false');
  await phone.getByTestId('radio-air').click();
  await expect(phone).toBeHidden();
  await expect(page.getByTestId('mg-id')).toHaveText('radio:show');
  await begin(page);

  await expect(page.getByTestId('air-calls')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('air-call-1').click();
  await expect(page.getByTestId('air-line')).not.toBeEmpty();
  const cue = page.getByTestId('air-cue');
  await expect(cue).toBeVisible({ timeout: 45_000 });
  await page.keyboard.press(`Key${(await cue.innerText()).trim()[0]}`);
  await expect(cue).toBeHidden();
  await expect(page.getByTestId('air-answer-1')).toBeVisible({
    timeout: 45_000,
  });
  await page.keyboard.press('Digit1');
  await expect(page.getByTestId('air-listeners')).toContainText('listening');
  await leave(page, 'radio');
  expect(errors).toEqual([]);
});
