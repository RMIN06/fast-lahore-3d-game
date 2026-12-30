import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame, toMenu, waitForGame } from './helpers';
import { enterRoom, startRooms } from './multiplayer-helpers';

// The way to friends: a room with one press, the link in the clipboard, the list of
// friends, going to one of them, and an invitation that one key accepts.

test.setTimeout(240_000);
const SHOTS = process.env.SHOTS ?? '.superpowers/shots';
const panel = (page: Page) => page.getByTestId('friends-panel');
const place = (page: Page) =>
  page.evaluate(async () => {
    const address = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(
      /* @vite-ignore */ address
    )) as typeof import('../src/state/player-store');
    return usePlayerStore.getState().position;
  });

test('three presses to a room, one key to a game', async ({ browser }) => {
  const stop = await startRooms();
  try {
    const player = async (address: string, name: string) => {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      const page = await context.newPage();
      page.on('pageerror', (e) => console.log('page error:', e.message));
      await page.goto(address);
      // Else startNewGame would load the page again, without the link.
      await toMenu(page);
      await startNewGame(page, { name }).catch(() => waitForGame(page));
      await page.addStyleTag({ content: '.dev-overlay{display:none}' });
      return page;
    };
    const a = await player('/', 'Womp');
    // From the pause menu: Esc, the tile of the friends, Enter.
    await a.keyboard.press('Escape');
    await a.getByTestId('tile-friends').click();
    await expect(panel(a)).toBeVisible({ timeout: 20_000 });
    await a.screenshot({ path: `${SHOTS}/ways-door.png` });
    await a.keyboard.press('Enter');
    const code = panel(a).getByTestId('room-code');
    await expect(code).toHaveText(/^[A-Z]{5}$/, { timeout: 20_000 });
    await expect(panel(a)).toContainText('Copied');
    const link = await a.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).search).toBe(`?room=${await code.textContent()}`);

    // The link: one press joins.
    const b = await player(link, 'Dot');
    await expect(panel(b)).toBeVisible({ timeout: 20_000 });
    await b.screenshot({ path: `${SHOTS}/ways-invited.png` });
    await b.keyboard.press('Enter');
    await expect(panel(b).getByTestId('friend')).toContainText('Womp', {
      timeout: 20_000,
    });
    await expect(a.getByTestId('task-notice')).toContainText('Dot is here');
    await b.keyboard.press('Escape');

    // The list comes with the key that shows the HUD, and says where he is.
    await b.keyboard.down('Tab');
    const row = b.getByTestId('friends-list').getByRole('listitem');
    await expect(row).toContainText('Womp');
    await expect(row).toContainText(/\d+ m/);
    await b.screenshot({ path: `${SHOTS}/ways-list.png` });
    await b.keyboard.up('Tab');
    // It goes by itself: only a change or the key brings it back.
    await expect(b.getByTestId('friends-list')).toHaveCount(0, {
      timeout: 10_000,
    });

    // Dot walks off, then goes back to him.
    await b.evaluate(async () => {
      const address = '/src/state/player-store.ts';
      const { usePlayerStore } = (await import(
        /* @vite-ignore */ address
      )) as typeof import('../src/state/player-store');
      const [x, y, z] = usePlayerStore.getState().position;
      usePlayerStore
        .getState()
        .requestTeleport({ position: [x, y, z + 25], yaw: 0 });
    });
    const apart = async () => {
      const [p, q] = [await place(a), await place(b)];
      return Math.hypot(p[0] - q[0], p[2] - q[2]);
    };
    await expect.poll(apart, { timeout: 15_000 }).toBeGreaterThan(8);
    await b.keyboard.press('o');
    await b.screenshot({ path: `${SHOTS}/ways-room.png` });
    await panel(b).getByRole('button', { name: 'Go to Womp' }).click();
    await expect(panel(b)).toHaveCount(0);
    await expect.poll(apart, { timeout: 15_000 }).toBeLessThan(3.5);
    expect(await apart()).toBeGreaterThan(0.6);
    await b.waitForTimeout(900);
    await b.screenshot({ path: `${SHOTS}/ways-there.png` });

    // Dot asks for a game; one key of the leader offers it to all, one accepts.
    await b.keyboard.press('o');
    await panel(b).getByRole('button', { name: 'Chess: ask Womp' }).click();
    await a.keyboard.press('Escape');
    await expect(a.getByTestId('friends-wish')).toContainText('Dot');
    await a.screenshot({ path: `${SHOTS}/ways-wish.png` });
    await a.keyboard.press('y');
    await expect(b.getByTestId('friends-offer')).toContainText('Chess');
    await b.screenshot({ path: `${SHOTS}/ways-invitation.png` });
    await b.keyboard.press('y');
    await expect(b.getByTestId('friends-lobby')).toBeVisible();
    await a.keyboard.press('n');
    await expect(b.getByTestId('friends-lobby')).toHaveCount(0);

    // Quick call and typed words.
    await a.keyboard.press('c');
    await a.screenshot({ path: `${SHOTS}/ways-calls.png` });
    await a.keyboard.press('1');
    await b.keyboard.press('i');
    await b.keyboard.type('coming');
    await b.keyboard.press('Enter');
    await b.keyboard.press('Escape');
    await expect(a.getByTestId('friends-said')).toContainText('Dot: coming');
    await a.screenshot({ path: `${SHOTS}/ways-talk.png` });

    // The line goes: quiet words, then the way back is one press.
    await stop();
    await expect(b.getByTestId('friends-side')).toContainText(
      'Connection lost',
      { timeout: 20_000 },
    );
    await b.screenshot({ path: `${SHOTS}/ways-lost.png` });
    for (const page of [a, b]) await page.context().close();
  } finally {
    await stop();
  }
});

test('after a room was lost for good its code still stands there', async ({
  page,
}) => {
  const stop = await startRooms();
  try {
    await startNewGame(page, { name: 'Womp' });
    await page.getByTestId('friends-button').click();
    await expect(panel(page)).toBeVisible({ timeout: 20_000 });
    await enterRoom(page, 'Womp', 5);
    const code = (await panel(page).getByTestId('room-code').textContent())!;
    await page.keyboard.press('Escape');
    await stop();
    // Forty-five seconds the place is kept, then the room is over here.
    await expect(page.getByTestId('friends-button')).not.toContainText('1', {
      timeout: 90_000,
    });
    await page.keyboard.press('o');
    await expect(panel(page)).toContainText('Back to your friends');
    await expect(panel(page).getByLabel('Room code')).toHaveValue(code);
  } finally {
    await stop();
  }
});
