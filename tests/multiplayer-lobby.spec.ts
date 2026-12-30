import { spawn } from 'node:child_process';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { startNewGame, waitForGame } from './helpers';
import { startRooms } from './multiplayer-helpers';

// Who is online (docs/LOBBY.md). The game must have been started with
// VITE_LOBBY_URL=ws://127.0.0.1:8788, and this test needs the same variable;
// without it there is no lobby, and nothing to test.
const ADDRESS = process.env.VITE_LOBBY_URL;
const SHOTS = process.env.SHOTS ?? '.superpowers/shots';
test.skip(!ADDRESS, 'the lobby is off without VITE_LOBBY_URL');

async function player(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await startNewGame(page).catch(() => waitForGame(page));
  await page.addStyleTag({ content: '.dev-overlay{display:none}' });
  return page;
}
async function enter(page: Page, name: string) {
  await page.evaluate(() => document.exitPointerLock());
  await page.getByTestId('lobby-door').click();
  await page.getByTestId('lobby-name').fill(name);
  await page.getByRole('button', { name: 'I agree, let me in' }).click();
  await expect(page.getByTestId('lobby-chat')).toBeVisible();
}

test('two strangers meet, talk, and play in one room', async ({ browser }) => {
  test.setTimeout(280_000);
  const stopRooms = await startRooms();
  const lobby = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/lobby-local.ts', new URL(ADDRESS!).port],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  await new Promise((r) => lobby.stdout.once('data', r));
  try {
    const a = await player(browser);
    await expect(a.getByTestId('lobby-door')).toContainText('Online 1', {
      timeout: 30_000,
    });
    const b = await player(browser);
    await expect(b.getByTestId('lobby-door')).toContainText('Online 2', {
      timeout: 30_000,
    });
    await b.screenshot({ path: `${SHOTS}/lobby-door.png` });
    await a.evaluate(() => document.exitPointerLock());
    await a.getByTestId('lobby-door').click();
    await a.screenshot({ path: `${SHOTS}/lobby-rules.png` });
    await a.keyboard.press('Escape');
    await expect(a.getByTestId('lobby')).toHaveCount(0);

    await enter(a, 'Womp');
    await enter(b, 'Dot');
    await b.waitForTimeout(4500);
    // Letters of the line move nobody.
    const z = await b.getByTestId('player-z').textContent();
    await b.getByTestId('lobby-say').pressSequentially('Koi wasd futsal?');
    await b.keyboard.press('Enter');
    expect(await b.getByTestId('player-z').textContent()).toBe(z);
    await expect(a.getByTestId('lobby-chat')).toContainText('Koi wasd futsal?');
    await b.getByTestId('lobby-say').fill('see www.example.com');
    await b.keyboard.press('Enter');
    await expect(b.getByTestId('lobby').getByRole('alert')).toContainText(
      'No links',
    );
    await a.screenshot({ path: `${SHOTS}/lobby-chat.png` });

    // Dot looks for players: the sign is in the list, and the invitation names the game.
    await b.getByTestId('lobby-game').selectOption('futsal');
    await b.getByTestId('lobby-look').click();
    await expect(a.getByTestId('lobby-person')).toContainText(
      'Looks for players: Futsal',
    );
    await a.screenshot({ path: `${SHOTS}/lobby-looks.png` });
    await a.getByRole('button', { name: 'Invite Dot to play' }).click();
    await expect(b.getByTestId('lobby-invitation')).toContainText(
      /Womp invites you to play Futsal/,
      { timeout: 30_000 },
    );
    // The room is there, with its link.
    await expect(a.getByTestId('room-code')).toBeVisible();
    await b.screenshot({ path: `${SHOTS}/lobby-invitation.png` });
    await b.keyboard.press('Escape');
    await b.keyboard.press('y');
    await expect(b.getByTestId('room-code')).toHaveText(
      (await a.getByTestId('room-code').textContent())!,
      { timeout: 30_000 },
    );
    await expect(a.getByTestId('friend')).toContainText('Dot');
    // Somebody has come: the sign is down again.
    await expect
      .poll(() =>
        b.evaluate(async () => {
          const address = '/src/multiplayer/lobby/store.ts';
          const { useLobbyStore } = (await import(
            /* @vite-ignore */ address
          )) as typeof import('../src/multiplayer/lobby/store');
          const { people, you } = useLobbyStore.getState();
          return people.find((p) => p.id === you)?.looks;
        }),
      )
      .toBeUndefined();
    await a.screenshot({ path: `${SHOTS}/lobby-room.png` });
    for (const page of [a, b]) await page.context().close();
  } finally {
    lobby.kill();
    await stopRooms();
  }
});
