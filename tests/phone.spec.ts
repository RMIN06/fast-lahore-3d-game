import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { leaveCricket, startNewGame } from './helpers';

// The phone: home screen and apps, the Games app with the way to a game, the
// games on the phone, camera and album, class group, duff.

test.use({ viewport: { width: 1280, height: 720 } });

async function setup(page: Page) {
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.5, clock: 'fast' }),
    ),
  );
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.mouse.move(400, 260);
  return errors;
}
const phoneOf = (page: Page) => page.getByRole('dialog', { name: 'Phone' });
async function openPhone(page: Page) {
  await page.keyboard.press('KeyP');
  const phone = phoneOf(page);
  await expect(phone).toBeVisible();
  return phone;
}
/** Keys are read once per picture: wait until this one has worked. */
async function closePhone(page: Page) {
  await page.keyboard.press('KeyP');
  await expect(phoneOf(page)).toBeHidden();
}
async function openApp(page: Page, id: string) {
  const phone = await openPhone(page);
  await phone.getByTestId(`open-${id}`).click();
  await expect(phone.getByTestId(`app-${id}`)).toBeVisible();
  return phone;
}
async function openGame(page: Page, id: string) {
  const phone = await openApp(page, 'games');
  await startGame(page, phone, id);
  return phone;
}
/** From the Games app: opens the game and reads "How to play". */
async function startGame(page: Page, phone: Locator, id: string) {
  await phone.getByTestId(`open-${id}`).click();
  await expect(phone.getByTestId(`game-on-${id}`)).toBeVisible();
  await expect(phone.getByTestId('pg-how')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(phone.getByTestId('pg-how')).toBeHidden();
}

test('home screen: tiles, time, and the way back', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await setup(page);
  const phone = await openPhone(page);
  for (const name of [
    'Map',
    'Timetable',
    'Messages',
    'Tasks',
    'Games',
    'Settings',
    'Camera',
    'Class group',
    'Duff',
    'Quran',
    'Prayer',
    'Duas',
    'Tasbeeh',
  ])
    await expect(phone.getByRole('tab', { name })).toBeVisible();
  await expect(phone.getByTestId('phone-time')).toHaveText(/\d\d:\d\d/);

  await phone.getByRole('tab', { name: 'Map' }).click();
  await expect(phone.getByTestId('map-player')).toBeVisible();
  await phone.getByTestId('phone-home').click();
  await phone.getByRole('tab', { name: 'Timetable' }).click();
  await expect(phone.getByRole('table')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(phone.getByRole('tab', { name: 'Timetable' })).toBeVisible();
  // Closed inside Tasks, it begins at the home screen the next time.
  await phone.getByRole('tab', { name: 'Tasks' }).click();
  await page.keyboard.press('KeyP');
  await expect(phone).toBeHidden();
  await openPhone(page);
  // The app of the last time has the focus, and 1 to 4 open the lower row.
  await expect(phone.getByRole('tab', { name: 'Tasks' })).toBeFocused();
  await page.keyboard.press('Digit4');
  await expect(phone.getByTestId('app-games')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(phone.getByRole('tab', { name: 'Games' })).toBeVisible();

  // Out of the pause menu, Esc leads back into it.
  await closePhone(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('tile-photos').click();
  await expect(phone.getByTestId('app-camera')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Pause menu' })).toBeVisible();
  await expect(page.getByTestId('tile-photos')).toBeFocused();
  await page.keyboard.press('Escape');
  await openPhone(page);
  await page.keyboard.press('Home');

  // A low window: every tile can still be reached.
  await page.setViewportSize({ width: 800, height: 450 });
  await phone.getByRole('tab', { name: 'Settings' }).click();
  await expect(phone.getByLabel('Duff')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Games app: show the way, go now, and E to play', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  let phone = await openApp(page, 'games');
  for (const id of ['snake', '2048', 'jaali', 'tapeball'])
    await expect(phone.getByTestId(`open-${id}`)).toBeVisible();
  for (const name of ['At a place', 'In class'])
    await expect(phone.getByRole('region', { name })).toBeVisible();
  // The buttons at the top go to a part of the long list.
  await phone.getByTestId('jump-class').click();
  await expect(
    phone.getByRole('heading', { name: 'In class' }),
  ).toBeInViewport();

  // Show the way: a card with the distance that gets shorter as one walks.
  await phone.getByTestId('way-futsal').click();
  await expect(phone).toBeHidden();
  const guide = page.getByTestId('guide');
  await expect(guide).toContainText('Futsal');
  await expect
    .poll(async () => Number(await guide.getAttribute('data-metres')), {
      timeout: 20_000,
    })
    .toBeGreaterThan(20);
  await page.keyboard.press('KeyX');
  await expect(guide).toBeHidden();

  // Go now: there after a short fade, and E starts it.
  phone = await openApp(page, 'games');
  await phone.getByTestId('now-futsal').click();
  const prompt = page.getByTestId('play-prompt');
  await expect(prompt).toContainText('Futsal', { timeout: 15_000 });
  await page.keyboard.press('KeyE');
  const chooser = page.getByTestId('game-chooser');
  await expect(chooser).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chooser).toBeHidden();
  phone = await openApp(page, 'games');
  await expect(phone.getByTestId('play-futsal-quick')).toBeEnabled();
  await closePhone(page);
  await expect(prompt).toBeVisible();
  await page.keyboard.press('KeyE');
  await chooser.getByTestId('choose-futsal-quick').click();
  await expect(chooser).toBeHidden();
  await expect(prompt).toBeHidden();
  await expect(page.getByTestId('futsal-setup')).toBeVisible();
  await page.keyboard.press('Escape');
  await leaveCricket(page);
  // Left without a result: one line that goes by itself.
  const result = page.getByTestId('mg-result');
  await expect(result).toContainText('You left the game.');
  await expect(result).toBeHidden();

  // A room inside a building.
  phone = await openApp(page, 'games');
  await phone.getByTestId('now-tabletennis').click();
  await expect(prompt).toContainText('Table tennis', { timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('games on the phone play, pause and wait in the pocket', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);

  // 2048: arrows move the tiles, not the page; the score is still there later.
  let phone = await openGame(page, '2048');
  const tiles = phone.getByTestId('2048-board');
  for (let i = 0; i < 12; i += 1)
    await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowDown');
  const moves = Number(await tiles.getAttribute('data-moves'));
  expect(moves).toBeGreaterThan(3);
  await page.keyboard.press('KeyP');
  await expect(phone).toBeHidden();
  phone = await openPhone(page);
  await expect(tiles).toHaveAttribute('data-moves', String(moves));
  await page.keyboard.press('Backspace');

  // Jaali: lay pieces with the keys.
  await startGame(page, phone, 'jaali');
  const lattice = phone.getByTestId('jaali-board');
  await expect(lattice).toHaveAttribute('data-laid', '0');
  await page.keyboard.press('Space');
  await expect(lattice).toHaveAttribute('data-laid', '1');
  await page.keyboard.press('Backspace');

  // Snake runs into the wall in the end; then a new one can start.
  await startGame(page, phone, 'snake');
  const field = phone.getByTestId('snake-board');
  await page.keyboard.press('ArrowUp');
  await expect(field).toHaveAttribute('data-phase', 'on');
  await closePhone(page);
  await openPhone(page);
  await expect(phone.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(field).toHaveAttribute('data-phase', 'over', {
    timeout: 15_000,
  });
  await page.keyboard.press('Space');
  await expect(field).toHaveAttribute('data-phase', 'ready');
  await page.keyboard.press('Backspace');

  // Tape-ball: the rule of the over, then the first ball.
  await startGame(page, phone, 'tapeball');
  await expect(phone.getByText('House rule', { exact: true })).toBeVisible();
  const street = phone.getByTestId('tapeball-board');
  await page.keyboard.press('Space');
  await expect(street).toHaveAttribute('data-state', 'on');
  await expect(phone.getByRole('status')).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(phone).toBeHidden();
  expect(errors).toEqual([]);
});

test('camera: a picture goes into the album and can be deleted', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors = await setup(page);
  let phone = await openApp(page, 'camera');
  await phone.getByTestId('camera-open').click();
  const view = page.getByTestId('camera-view');
  await expect(view).toBeVisible();
  await expect(page.getByTestId('hud-clock')).toBeHidden();
  await page.keyboard.press('Equal');
  await expect(page.getByTestId('camera-zoom')).toHaveText('1.3×');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  await page.keyboard.press('KeyP');
  await expect(view).toBeHidden();
  phone = phoneOf(page);
  const photo = phone.getByTestId('album-photo');
  await expect(photo).toHaveCount(1);
  await photo.click();
  const picture = phone.getByRole('img');
  // A real picture, not a black or empty one.
  const spread = await picture.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const pen = c.getContext('2d')!;
    pen.drawImage(img, 0, 0, 32, 32);
    const { data } = pen.getImageData(0, 0, 32, 32);
    const green = [...data].filter((_, i) => i % 4 === 1);
    return Math.max(...green) - Math.min(...green);
  });
  expect(spread).toBeGreaterThan(40);
  const download = page.waitForEvent('download');
  await phone.getByTestId('photo-save').click();
  expect((await download).suggestedFilename()).toMatch(/^campus-.*\.jpg$/);
  await phone.getByTestId('photo-delete').click();
  await phone.getByTestId('photo-delete').click();
  await expect(photo).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the class group writes and answers; the duff plays on', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = await setup(page);
  let phone = await openApp(page, 'duff');
  await phone.getByTestId('rhythm-lamps-on').click();
  await expect(phone.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(phone.getByTestId('duff-state')).toHaveText(/very quiet/, {
    timeout: 30_000,
  });
  // It is heard, not only shown: its time goes on; the next rhythm as well.
  const time = phone.getByTestId('duff-time');
  await expect(time).toHaveText(/^0:0[2-9]/, { timeout: 30_000 });
  await phone.getByRole('button', { name: 'Next rhythm' }).click();
  await expect(phone.getByRole('heading', { name: 'Friends' })).toBeVisible();
  await expect(time).toHaveText(/^0:0[2-9]/, { timeout: 30_000 });
  // With the Quran open it is silent, and afterwards it goes on where it was.
  const seconds = async () => Number((await time.textContent())!.slice(2, 4));
  const before = await seconds();
  await page.keyboard.press('Home');
  await phone.getByTestId('open-quran').click();
  await expect(phone.getByTestId('app-quran')).toBeVisible();
  await page.waitForTimeout(10_000);
  await page.keyboard.press('Home');
  await phone.getByTestId('open-duff').click();
  expect((await seconds()) - before).toBeLessThan(8);
  await expect(phone.getByRole('button', { name: 'Pause' })).toBeVisible();
  await closePhone(page);

  await expect(page.getByTestId('chat-buzz')).toBeVisible({ timeout: 90_000 });
  phone = await openPhone(page);
  await page.keyboard.press('Home');
  await phone.getByTestId('open-chat').click();
  const answer = phone.getByTestId('chat-reply-0');
  await expect(answer).toBeVisible({ timeout: 30_000 });
  const words = (await answer.textContent())!.replace(/^1\s*/, '');
  await page.keyboard.press('Digit1');
  await expect(phone.getByTestId('chat-log')).toContainText(words);
  await expect(answer).toBeHidden();
  // The duff was not disturbed.
  await page.keyboard.press('Home');
  await phone.getByTestId('open-duff').click();
  await expect(phone.getByRole('button', { name: 'Pause' })).toBeVisible();
  expect(errors).toEqual([]);
});
