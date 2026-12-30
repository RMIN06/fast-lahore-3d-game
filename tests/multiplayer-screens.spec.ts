import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { startNewGame, toMenu } from './helpers';
import { openFriends, startRooms, startTeams } from './multiplayer-helpers';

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
    // Alone in the room there is nobody to play with yet, so no list of games.
    await expect(panel(a)).toContainText(
      'You choose the games here as soon as a friend is in the room.',
    );
    await expect(panel(a).getByTestId('shared-cricket')).toHaveCount(0);

    // The link starts the game normally, then the panel has the code.
    const b = await newPage(browser, link);
    b.on('pageerror', (e) => errors.push(e.message));
    // Past the first picture: else the page is loaded again without the link.
    await toMenu(b);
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

    // Typed talk: no letter of it plays, and nothing in it is a link.
    const line = (page: Page) => page.getByTestId('chat-line');
    await b.keyboard.press('i');
    await expect(line(b)).toBeFocused();
    const stood = await b.getByTestId('player-z').textContent();
    await b.keyboard.type('two more overs? www.example.com', { delay: 15 });
    await b.keyboard.press('Enter');
    await expect(a.getByTestId('friends-said')).toContainText(
      'Bilal K: two more overs? www.example.com',
    );
    await expect(a.getByTestId('friends-said').locator('a')).toHaveCount(0);
    expect(await b.getByTestId('player-z').textContent()).toBe(stood);
    await b.screenshot({ path: `${SHOTS}/screens-talk.png` });
    await b.keyboard.press('Escape');
    await expect(line(b)).toHaveCount(0);
    await expect(b.getByLabel('Pause menu')).toHaveCount(0);

    // A game: the leader has the start screen, the friend a small line.
    const lobby = (page: Page) => page.getByTestId('friends-lobby');
    const edge = (page: Page) => page.getByTestId('friends-offer');
    const offer = async () => {
      await openPanel(a);
      await panel(a).locator('summary').click();
      await panel(a)
        .getByTestId('shared-cricket')
        .getByRole('button', { name: 'Start with friends' })
        .click();
      await expect(lobby(a)).toBeVisible();
    };
    await offer();
    await expect(edge(b)).toContainText('Ayesha starts Cricket');
    await expect(lobby(b)).toHaveCount(0);
    await b.screenshot({ path: `${SHOTS}/screens-line.png` });
    // Nobody is ready yet, so there is nothing to start.
    await expect(a.getByTestId('lobby-go')).toBeDisabled();
    await expect(a.getByTestId('lobby-note')).toContainText('Bilal K');
    // Enter is the big button, never "Call it off" beside it.
    await a.keyboard.press('Enter');
    await a.waitForTimeout(500);
    await expect(lobby(a)).toBeVisible();
    await expect(edge(b)).toBeVisible();
    // The leader calls it off with N.
    await a.keyboard.press('n');
    await expect(edge(b)).toHaveCount(0);
    await expect(lobby(a)).toHaveCount(0);

    await offer();
    await expect(edge(b)).toBeVisible();
    await b.keyboard.press('n');
    await expect(edge(b)).toHaveCount(0);
    // The only friend does not come: no game against the computer instead.
    await expect(lobby(a)).toHaveCount(0);
    await expect(a.getByText('Nobody joined').first()).toBeVisible();

    await offer();
    await expect(edge(b)).toBeVisible();
    await b.keyboard.press('y');
    await expect(lobby(b)).toBeVisible();
    const does = (page: Page, name: string) =>
      page.getByTestId('lobby-friend').filter({ hasText: name });
    await expect(does(a, 'Bilal K')).toContainText('Choosing');
    // Who looks at the tutorial is waited for.
    // The panel of the developers lies over the buttons; players never have it.
    for (const page of [a, b])
      await page.addStyleTag({
        content: '.dev-overlay{pointer-events:none}',
      });
    await b.getByTestId('ground-keys').getByRole('button').click();
    await expect(does(a, 'Bilal K')).toContainText('Watching the tutorial');
    await expect(b.getByTestId('tutorial')).toBeVisible({ timeout: 20_000 });
    await b.keyboard.press('Escape');
    await expect(does(a, 'Bilal K')).toContainText('Choosing');
    await b.keyboard.press('Enter');
    await expect(does(a, 'Bilal K')).toContainText('Ready');
    await expect(a.getByTestId('team-board')).toContainText('Bilal K');
    // The leader names a team, the friend sees it.
    await a.getByLabel('Name of team A').fill('Womp XI');
    await expect(b.getByTestId('team-a')).toContainText('Womp XI');
    await a.getByRole('button', { name: 'Team B is EE' }).click();
    await expect(b.getByTestId('team-b')).toContainText('EE');
    // Esc goes for a walk, Y comes back.
    await b.keyboard.press('Escape');
    await expect(edge(b)).toContainText('Ayesha starts it');
    await b.keyboard.press('y');
    await a.screenshot({ path: `${SHOTS}/screens-lobby-leader.png` });
    await b.screenshot({ path: `${SHOTS}/screens-lobby-friend.png` });
    // The last click was on a team: Enter starts all the same.
    await a.keyboard.press('Enter');
    await expect(a.getByTestId('friends-teams')).toContainText('Bilal K');
    await expect(b.getByTestId('friends-teams')).toContainText('Womp XI: ');
    await a.evaluate(() => window.__room!.store.getState().endMatch());
    await expect(b.getByTestId('friends-teams')).toHaveCount(0);

    // The result stands there for both until it is closed; before that O does nothing.
    for (const page of [a, b]) {
      await expect(
        page.getByText('The game is over for everybody.'),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Close', exact: true }).click();
    }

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

/** Boxes on the screen that must not lie on each other. */
const overlaps = (page: Page) =>
  page.evaluate(() => {
    const all = [
      '.friends-play',
      '.friends-turn',
      '.friends-side > .friends-line',
      '.friends-row .friends-line',
      '.friends-side > .talk .talk__lines',
      '.friends-side > .talk .talk__type',
      '.minigame-hud',
      '.tv > :not(.tv-big, .tv-talk)',
      '.tv-talk',
      '.keys-bar',
      '.board-panel',
      '.conduct',
      '.hud-time',
      '.world-brief',
      '.world-plate',
    ].flatMap((where) =>
      [...document.querySelectorAll<HTMLElement>(where)].flatMap((el) => {
        const r = el.getBoundingClientRect();
        return el.checkVisibility({ visibilityProperty: true }) &&
          r.width * r.height > 0
          ? [{ where, r }]
          : [];
      }),
    );
    const found: string[] = [];
    for (const [i, a] of all.entries()) {
      if (
        a.r.left < -1 ||
        a.r.top < -1 ||
        a.r.right > innerWidth + 1 ||
        a.r.bottom > innerHeight + 1
      )
        found.push(`${a.where} is not whole on the screen`);
      for (const b of all.slice(i + 1)) {
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        const mine = /^.friends/;
        if (w > 1 && h > 1 && (mine.test(a.where) || mine.test(b.where)))
          found.push(`${a.where} on ${b.where}`);
      }
    }
    // An answer of the start screen that is cut off at the side.
    for (const el of document.querySelectorAll('.lobby .ground__row button')) {
      const room = el.closest('.ground__rows')!.getBoundingClientRect();
      if (el.getBoundingClientRect().right > room.right + 1)
        found.push(`the answer "${el.textContent}" is cut off`);
    }
    return found;
  });
const SIZES = [
  { width: 1280, height: 720 },
  { width: 960, height: 540 },
] as const;

/** Pictures at both sizes, and what lies on what there. */
function looker(pages: Page[]) {
  const folder = process.env.SHOTS ?? SHOTS;
  return async (name: string, look = pages) => {
    const found: string[] = [];
    for (const page of look) {
      page.setDefaultTimeout(15_000);
      await page.addStyleTag({ content: '.dev-overlay{display:none}' });
      const who = 'ab'[pages.indexOf(page)];
      for (const size of SIZES) {
        await page.setViewportSize(size);
        await page.waitForTimeout(400);
        const file = `${folder}/${name}-${who}-${size.width}.png`;
        await page.screenshot({ path: file });
        for (const o of await overlaps(page))
          found.push(`${name} ${who} ${size.width}: ${o}`);
      }
    }
    // Said at once: a run that is cut off has told it already.
    if (found.length) console.log(found.join('\n'));
    expect.soft(found).toEqual([]);
  };
}
/** What friends see is fetched when the player opens it for the first time. */
async function openDoor(page: Page) {
  await page.evaluate(async () => {
    const open = '/src/multiplayer/open.ts';
    const { useFriendsStore } = (await import(
      /* @vite-ignore */ open
    )) as typeof import('../src/multiplayer/open');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
  });
  await expect(page.getByTestId('friends-side')).toBeAttached({
    timeout: 30_000,
  });
}

test('start screen at both sizes, nothing on anything', async ({ browser }) => {
  const stop = await startRooms();
  try {
    const { pages, close } = await openFriends(browser, 2);
    const [a, b] = pages as [Page, Page];
    const both = looker(pages);
    for (const page of pages)
      await page.evaluate(async () => {
        const open = '/src/multiplayer/open.ts',
          games = '/src/multiplayer/games/index.ts';
        const { SHARED_GAMES } = (await import(
          /* @vite-ignore */ games
        )) as typeof import('../src/multiplayer/games');
        // Example rows: the test does not depend on those of the real game.
        SHARED_GAMES.find((g) => g.id === 'cricket')!.setup = [
          { id: 'overs', label: 'Overs', options: ['1', '2', '5'], first: 1 },
          {
            id: 'ground',
            label: 'Ground',
            options: ['Main ground', 'Street'],
            first: 0,
          },
          {
            id: 'voice',
            label: 'Commentary',
            options: ['Funky', 'Standard', 'Off'],
            first: 0,
            mine: true,
          },
        ];
        const { useFriendsStore } = (await import(
          /* @vite-ignore */ open
        )) as typeof import('../src/multiplayer/open');
        await useFriendsStore.getState().open();
        useFriendsStore.getState().close();
      });
    const offer = (game: string, mode: string, sides: 'two' | 'each') =>
      a.evaluate(
        ([game, mode, sides]) =>
          window
            .__room!.store.getState()
            .offerGame(game as 'cricket', mode, sides as 'two', 8),
        [game, mode, sides] as const,
      );
    const lobby = (page: Page) => page.getByTestId('friends-lobby');

    await offer('cricket', 'match', 'two');
    await expect(lobby(a)).toBeVisible();
    await expect(b.getByTestId('friends-offer')).toBeVisible();
    await both('line', [b]);
    await b.keyboard.press('y');
    await expect(lobby(b)).toBeVisible();
    // The leader sets, the friend sees it and cannot change it.
    await a.getByTestId('set-overs-2').click();
    await expect(b.getByTestId('set-overs-2')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await b.getByTestId('set-overs-0').click({ force: true });
    await expect(b.getByTestId('set-overs-2')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await b.getByTestId('set-voice-1').click();
    await expect(b.getByTestId('set-voice-1')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(a.getByTestId('set-voice-0')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await b.keyboard.press('Enter');
    await b.keyboard.press('i');
    await b.keyboard.type('I bat first');
    await b.keyboard.press('Enter');
    await b.keyboard.press('Escape');
    await both('lobby');
    await close();
  } finally {
    await stop();
  }
});

test('a match of cricket at both sizes, nothing on anything', async ({
  browser,
}) => {
  const stop = await startRooms();
  try {
    const { pages, close } = await openFriends(browser, 2);
    const [a, b] = pages as [Page, Page];
    const both = looker(pages);
    for (const page of pages) await openDoor(page);
    await a.evaluate(() =>
      window.__room!.store.getState().offerGame('cricket', 'match', 'two', 8),
    );
    await b.waitForFunction(() => window.__room!.store.getState().offer);
    await b.evaluate(() => window.__room!.store.getState().answer(true));
    await expect(a.getByTestId('lobby-note')).toHaveText('Everybody is ready.');
    await a.keyboard.press('Enter');
    await expect(a.getByTestId('friends-teams')).toContainText('Friend 2');
    for (const page of pages)
      await expect(page.getByTestId('minigame-hud')).toBeVisible({
        timeout: 60_000,
      });
    await both('match-start');
    await a.waitForTimeout(5000);
    await a.keyboard.press('i');
    await a.keyboard.type('Good ball, one more like that');
    await a.keyboard.press('Enter');
    await both('match-talk');
    await a.keyboard.press('Escape');
    await a.keyboard.press('o');
    await expect(panel(a)).toBeVisible();
    await both('panel', [a]);
    await a.keyboard.press('Escape');
    await expect(panel(a)).toHaveCount(0);
    await expect(a.getByTestId('minigame-hud')).toBeVisible();
    await a.evaluate(() => window.__room!.store.getState().endMatch());
    for (const page of pages)
      await expect(page.getByTestId('minigame-hud')).toHaveCount(0, {
        timeout: 30_000,
      });
    await close();
  } finally {
    await stop();
  }
});

// Each kind of game has its own signs: a table, a sheet of questions, a run.
const KINDS = (
  process.env.GAMES ??
  'futsal quick two,chess medium two,quiz surprise each,ghostrace gate5-f each'
).split(',');
test('nothing on anything in the other kinds of games', async ({ browser }) => {
  // Four games one after the other.
  test.setTimeout(420_000);
  const stop = await startRooms();
  try {
    const { pages, close } = await openFriends(browser, 2);
    const [a, b] = pages as [Page, Page];
    const both = looker(pages);
    for (const page of pages) await openDoor(page);
    for (const kind of KINDS) {
      const [game, mode, sides] = kind.split(' ') as [string, string, 'two'];
      await a.evaluate(
        ([game, mode, sides]) =>
          window
            .__room!.store.getState()
            .offerGame(game as 'cricket', mode, sides, 4),
        [game, mode, sides] as const,
      );
      await b.waitForFunction(() => window.__room!.store.getState().offer);
      await both(`${game}-start`, [a]);
      await b.evaluate(() => window.__room!.store.getState().answer(true));
      if (sides === 'two') await startTeams(a, 2);
      for (const page of pages)
        await expect(page.getByTestId('friends-play')).toBeVisible({
          timeout: 60_000,
        });
      await a.waitForTimeout(7000);
      await b.evaluate(() => window.__room!.store.getState().say('yes'));
      await a.keyboard.press('i');
      await a.keyboard.type('One more after this?');
      await a.keyboard.press('Enter');
      await both(`${game}-play`);
      await a.keyboard.press('Escape');
      // The worst moment: a long line has just been said and the keys have their words.
      for (const page of pages) {
        await page.evaluate(async () => {
          const side = '/src/multiplayer/side.ts';
          const { useSideStore } = (await import(
            /* @vite-ignore */ side
          )) as typeof import('../src/multiplayer/side');
          useSideStore.setState(({ chat }) => ({
            chat: chat.map((l) => ({
              ...l,
              text: 'Well played, now I must think about it for a while',
              // Not over while the pictures are taken on a slow computer.
              at: performance.now() + 60_000,
            })),
          }));
        });
        if (await page.locator('.keys-bar.is-slim').count())
          await page.keyboard.press('Slash');
        await both(`${game}-said`, [page]);
      }
      await a.evaluate(() => window.__room!.store.getState().endMatch());
      for (const page of pages)
        await expect(page.getByTestId('friends-play')).toHaveCount(0, {
          timeout: 30_000,
        });
    }
    await close();
  } finally {
    await stop();
  }
});

test('a friend plays alone and the other one watches', async ({ browser }) => {
  const stop = await startRooms();
  try {
    const { pages, close } = await openFriends(browser, 2);
    const [a, b] = pages as [Page, Page];
    const both = looker(pages);
    for (const page of pages) await openDoor(page);
    // As if he had started the game at its place.
    await b.evaluate(async () => {
      const store = '/src/state/minigame-store.ts';
      const { friendsFirst } = (await import(
        /* @vite-ignore */ store
      )) as typeof import('../src/state/minigame-store');
      friendsFirst.current!('cricket', 'match');
    });
    const start = b.getByTestId('friends-start');
    await expect(start.getByRole('button')).toContainText([
      'Ask Friend 1 to start it for all',
      'Play alone, friends can watch',
      'Practise alone',
      'Not now',
    ]);
    await both('solo-card', [b]);
    await b.keyboard.press('2');
    await expect(b.getByTestId('friends-lobby')).toContainText(
      'You against the computer',
    );
    await both('solo-start', [b]);
    await b.keyboard.press('Enter');
    await expect(b.getByTestId('minigame-hud')).toBeVisible({
      timeout: 60_000,
    });
    await expect(a.getByTestId('friends-watch')).toContainText(
      'Watch Friend 2’s cricket game',
    );
    await both('watch-line', [a]);
    await a.keyboard.press('j');
    await expect(a.getByTestId('friends-watching')).toContainText(
      'You are watching Friend 2',
    );
    await expect(b.getByTestId('friends-viewers')).toHaveText(
      '1 friend watches',
    );
    await expect(a.getByTestId('minigame-hud')).toBeVisible({
      timeout: 60_000,
    });
    await a.waitForTimeout(6000);
    await expect(a.getByTestId('friends-turn')).toHaveCount(0);
    await both('watch');
    // Who stops watching stops nothing else.
    await a.keyboard.press('Escape');
    await expect(a.getByTestId('friends-watching')).toHaveCount(0);
    await expect(a.getByTestId('friends-watch')).toBeVisible();
    // He is forgotten when nothing is heard of him for nine seconds.
    await expect(b.getByTestId('friends-viewers')).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(b.getByTestId('minigame-hud')).toBeVisible();
    await b.evaluate(async () => {
      const store = '/src/state/minigame-store.ts';
      const { useMiniGameStore } = (await import(
        /* @vite-ignore */ store
      )) as typeof import('../src/state/minigame-store');
      useMiniGameStore.getState().exit();
    });
    await expect(a.getByTestId('friends-watch')).toHaveCount(0);
    await close();
  } finally {
    await stop();
  }
});
