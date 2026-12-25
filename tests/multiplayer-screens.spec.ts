import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { startNewGame } from './helpers';
import { startRooms } from './multiplayer-helpers';

// Every button and key of "Play with friends", with a real room on this computer.

test.setTimeout(240_000);
const SHOTS = '.superpowers/shots';

const panel = (page: Page) => page.getByTestId('friends-panel');
const press = (page: Page, name: string | RegExp) =>
  panel(page).getByRole('button', { name }).click();
/** The panel of the friends, whatever was open before. */
async function openPanel(page: Page) {
  if (!(await panel(page).isVisible())) {
    // Shown exactly when O works: a game that just ended is still there for a frame.
    await expect(page.getByTestId('friends-button')).toBeVisible();
    await page.keyboard.press('o');
  }
  await expect(panel(page)).toBeVisible({ timeout: 20_000 });
}
const typeName = (page: Page, name: string) =>
  panel(page).getByLabel('Your name in the room').fill(name);

async function newPage(browser: Browser, address = '/') {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  // Before the first page, because the link is opened before "New game".
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', clock: 'fast', volume: 0 }),
    ),
  );
  // Two campuses can be too much for the graphics memory of a small laptop. The
  // screens still work then, but the pictures of this test show no world.
  page.on('console', (m) => {
    if (m.text().includes('Context Lost'))
      console.log(`No 3D picture any more (graphics memory): ${address}`);
  });
  await page.goto(address);
  return page;
}

test('alone nothing of it is fetched, and without a server the game goes on', async ({
  browser,
}) => {
  const page = await newPage(browser);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const asked: string[] = [];
  page.on('request', (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.startsWith('/src/multiplayer/')) asked.push(pathname);
  });
  await startNewGame(page, { name: '23L-1234' });
  await page.waitForTimeout(3000);
  expect(new Set(asked)).toEqual(new Set(['/src/multiplayer/open.ts']));

  await page.getByTestId('friends-button').click();
  await expect(panel(page)).toBeVisible({ timeout: 20_000 });
  const name = panel(page).getByLabel('Your name in the room');
  // A roll number is no name for the room.
  await expect(name).toHaveValue('');
  await press(page, 'Make a room');
  await expect(panel(page).getByRole('alert')).toContainText('Write a name');

  // Typing neither walks nor opens the phone, the map or the clock.
  const before = await page.getByTestId('player-z').textContent();
  await name.pressSequentially('Womp tale', { delay: 40 });
  await expect(name).toHaveValue('Womp tale');
  expect(await page.getByTestId('player-z').textContent()).toBe(before);
  await expect(page.locator('.phone, .time-panel, .map-overlay')).toHaveCount(
    0,
  );

  await press(page, 'Make a room');
  await expect(panel(page).getByRole('alert')).toBeVisible({
    timeout: 60_000,
  });
  console.log(
    'server off:',
    await panel(page).getByRole('alert').textContent(),
  );
  await page.screenshot({ path: `${SHOTS}/screens-server-off.png` });

  // Esc closes the panel and nothing else; then the game is as always.
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByLabel('Pause menu')).toHaveCount(0);
  await page.keyboard.down('w');
  await expect
    .poll(() => page.getByTestId('player-z').textContent())
    .not.toBe(before);
  await page.keyboard.up('w');

  // From the pause menu too, and O closes it.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Play with friends' }).click();
  await expect(panel(page)).toBeVisible();
  await expect(page.getByLabel('Pause menu')).toHaveCount(0);
  await panel(page).focus();
  await page.keyboard.press('o');
  await expect(panel(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.context().close();
});

test('two friends press every button', async ({ browser }) => {
  const stop = await startRooms();
  try {
    const a = await newPage(browser);
    const errors: string[] = [];
    a.on('pageerror', (e) => errors.push(e.message));
    await startNewGame(a, { name: 'Ayesha' });
    await openPanel(a);
    await a.screenshot({ path: `${SHOTS}/screens-door.png` });

    // Wrong codes: too short, and one that nobody has.
    await panel(a).getByLabel('Room code').fill('ab');
    await press(a, 'Join');
    await expect(panel(a).getByRole('alert')).toContainText('5 letters');
    await panel(a).getByLabel('Room code').fill('zzzzz');
    await press(a, 'Join');
    await expect(panel(a).getByRole('alert')).toContainText('no room', {
      timeout: 20_000,
    });

    await expect(panel(a).getByLabel('Your name in the room')).toHaveValue(
      'Ayesha',
    );
    await panel(a).getByLabel('Up to 8').check();
    await press(a, 'Make a room');
    await expect(panel(a)).toContainText('1 of 8', { timeout: 20_000 });
    const code = await panel(a).getByTestId('room-code').textContent();
    await press(a, 'Copy invite link');
    await expect(panel(a)).toContainText('Copied');
    const link = await a.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).search).toBe(`?room=${code}`);

    // Pictures while there is only one campus to draw.
    await a.screenshot({ path: `${SHOTS}/screens-room.png` });
    await a.keyboard.press('Escape');
    await a.keyboard.press('c');
    await expect(a.getByTestId('friends-phrases')).toBeVisible();
    await a.screenshot({ path: `${SHOTS}/screens-phrases.png` });
    await a.keyboard.press('2');
    await expect(a.getByTestId('friends-said')).toContainText('You:');
    await openPanel(a);
    const go = panel(a).getByTestId('shared-cricket');
    await go.getByRole('button', { name: 'Show the way' }).click();
    await expect(a.getByTestId('guide')).toBeVisible();
    await openPanel(a);
    await go.getByRole('button', { name: 'Take me there' }).click();
    await expect(a.getByTestId('hud-location')).toContainText('F-Block');
    await openPanel(a);
    await a.waitForTimeout(1000);
    await a.screenshot({ path: `${SHOTS}/screens-together.png` });
    // Alone in the room the computer is the other team.
    await go
      .getByRole('button', { name: /^Offer/ })
      .first()
      .click();
    await expect(a.getByTestId('friends-teams')).toContainText(
      'Computer player',
    );
    await a.screenshot({ path: `${SHOTS}/screens-teams.png` });
    await a.evaluate(() => window.__room!.store.getState().endMatch());
    await expect(a.getByTestId('friends-teams')).toHaveCount(0);
    await openPanel(a);

    // The link starts the game normally, then the panel has the code.
    const b = await newPage(browser, link);
    b.on('pageerror', (e) => errors.push(e.message));
    await startNewGame(b, { name: 'Bilal' });
    await expect(panel(b)).toBeVisible({ timeout: 20_000 });
    await expect(panel(b).getByLabel('Room code')).toHaveValue(code!);
    expect(new URL(b.url()).search).toBe('');
    await typeName(b, 'Bilal K');
    await press(b, 'Join');
    await expect(panel(b)).toContainText('2 of 8', { timeout: 20_000 });
    await expect(panel(a).getByTestId('friend')).toContainText('Bilal K');
    await expect(panel(b).getByTestId('friend')).toContainText('leader');

    // Mute, and the voice buttons.
    await press(a, 'Mute Bilal K');
    await expect(
      panel(a).getByRole('button', { name: 'Mute Bilal K' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await press(a, 'Mute Bilal K');
    await press(a, 'Turn microphone on');
    // Without a microphone here the panel must say so.
    await expect(
      panel(a)
        .getByRole('alert')
        .or(panel(a).getByRole('button', { name: 'Turn microphone off' })),
    ).toBeVisible({ timeout: 20_000 });

    // Phrases by key and by click.
    await openPanel(a);
    await a.keyboard.press('Escape');
    await b.keyboard.press('Escape');
    await expect(b.getByTestId('friends-button')).toContainText('2');
    await b.keyboard.press('c');
    await expect(b.getByTestId('friends-phrases')).toBeVisible();
    await b.keyboard.press('1');
    await expect(b.getByTestId('friends-phrases')).toHaveCount(0);
    await expect(a.getByTestId('friends-said')).toContainText(
      'Bilal K: Assalam o Alaikum',
    );
    await a.keyboard.press('c');
    await a.getByRole('button', { name: 'Wa Alaikum Assalam' }).click();
    await expect(b.getByTestId('friends-said')).toContainText(
      'Ayesha: Wa Alaikum Assalam',
    );
    await expect(b.getByTestId('friends-said')).toBeEmpty({ timeout: 10_000 });
    // Esc closes the phrases and not more.
    await a.keyboard.press('c');
    await a.keyboard.press('Escape');
    await expect(a.getByTestId('friends-phrases')).toHaveCount(0);
    await expect(a.getByLabel('Pause menu')).toHaveCount(0);

    // A game: the leader goes there and offers, the friend goes there and joins.
    await openPanel(a);
    const cricket = panel(a).getByTestId('shared-cricket');
    const offer = () =>
      cricket
        .getByRole('button', { name: /^Offer/ })
        .first()
        .click();
    await offer();
    const card = (page: Page) => page.getByTestId('friends-offer');
    await expect(card(b)).toContainText('Joined: Ayesha');
    await b.screenshot({ path: `${SHOTS}/screens-offer.png` });
    // The leader takes it back with N.
    await a.keyboard.press('n');
    await expect(card(b)).toHaveCount(0);

    await openPanel(a);
    await offer();
    await card(b).getByRole('button', { name: 'Show the way' }).click();
    await expect(b.getByTestId('guide')).toBeVisible();
    await b.keyboard.press('n');
    await expect(card(b)).toHaveCount(0);
    await expect(a.getByTestId('friends-teams')).toContainText(
      'Computer player',
    );
    await a.evaluate(() => window.__room!.store.getState().endMatch());
    await expect(a.getByTestId('friends-teams')).toHaveCount(0);

    await openPanel(a);
    await offer();
    await expect(card(b)).toBeVisible();
    await b.keyboard.press('y');
    await expect(a.getByTestId('friends-teams')).toContainText('Bilal K');
    await expect(b.getByTestId('friends-teams')).toContainText('Ayesha');
    await a.evaluate(() => window.__room!.store.getState().endMatch());
    await expect(b.getByTestId('friends-teams')).toHaveCount(0);

    // Leading goes over with a second press; the new leader takes the old one out.
    await openPanel(a);
    await press(a, 'Make leader, Bilal K');
    await press(a, 'Really: Make leader, Bilal K');
    await openPanel(b);
    await press(b, 'Remove, Ayesha');
    await press(b, 'Really: Remove, Ayesha');
    await expect(panel(a).getByRole('alert')).toContainText('taken you out', {
      timeout: 20_000,
    });
    await expect(panel(b)).toContainText('1 of 8');

    // The server falls away: a quiet line, and the game goes on.
    await stop();
    await b.keyboard.press('Escape');
    await expect(b.getByTestId('friends-side')).toContainText(
      'Connection lost, trying again',
      { timeout: 20_000 },
    );
    await b.screenshot({ path: `${SHOTS}/screens-lost.png` });
    await openPanel(b);
    await press(b, 'Leave the room');
    await expect(panel(b).getByLabel('Room code')).toBeVisible();
    expect(errors).toEqual([]);
    await a.context().close();
    await b.context().close();
  } finally {
    await stop();
  }
});
