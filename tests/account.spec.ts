import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { PROTOCOL } from '../src/multiplayer/protocol';
import { toMenu, waitForGame } from './helpers';
import { ROOMS, startRooms } from './multiplayer-helpers';

// Progress under the roll number, with the real account server and its database on this
// computer. Only Google is played: a key of our own signs its word.
//   VITE_PLAYERS_URL=http://127.0.0.1:8789 VITE_GOOGLE_CLIENT_ID=test npm run dev

const SERVER = 'src/account/server';
const WRANGLER =
  process.env.WRANGLER ??
  '../tools/wrangler/node_modules/wrangler/bin/wrangler.js';
const URL_ = process.env.VITE_PLAYERS_URL ?? '';
const CLIENT = process.env.VITE_GOOGLE_CLIENT_ID ?? '';
test.skip(!URL_ || !CLIENT, 'needs VITE_PLAYERS_URL and VITE_GOOGLE_CLIENT_ID');

const rsa = {
  name: 'RSASSA-PKCS1-v1_5',
  hash: 'SHA-256',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
};
const b64 = (data: string | Uint8Array) =>
  Buffer.from(data).toString('base64url');
let keys: CryptoKeyPair;
let google: Server;
let child: ReturnType<typeof spawn>;
let folder: string;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  keys = await crypto.subtle.generateKey(rsa, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
  google = createServer((_, reply) => {
    reply.setHeader('Content-Type', 'application/json');
    reply.end(JSON.stringify({ keys: [{ ...jwk, kid: 'k1' }] }));
  });
  await new Promise<void>((done) => google.listen(0, '127.0.0.1', done));
  const { port } = google.address() as { port: number };

  folder = mkdtempSync(join(tmpdir(), 'players-'));
  const config = join(folder, 'wrangler.jsonc');
  writeFileSync(
    config,
    readFileSync(`${SERVER}/wrangler.jsonc`, 'utf8')
      .replace('"worker.ts"', JSON.stringify(resolve(SERVER, 'worker.ts')))
      .replace(
        /"GOOGLE_CLIENT_ID": "[^"]*"/,
        `"GOOGLE_CLIENT_ID": "${CLIENT}", "TEST_KEYS": "http://127.0.0.1:${port}/"`,
      ),
  );
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
  const made = spawnSync(
    process.execPath,
    [
      WRANGLER,
      ...['d1', 'execute', 'fast-lahore-players', '--local'],
      ...['--config', config, '--file', resolve(SERVER, 'schema.sql')],
    ],
    { env, encoding: 'utf8' },
  );
  expect(made.status, made.stderr).toBe(0);
  child = spawn(
    process.execPath,
    [
      WRANGLER,
      ...['dev', '--config', config, '--local'],
      ...['--port', new URL(URL_).port],
      ...['--show-interactive-dev-session', 'false'],
    ],
    { env, stdio: 'ignore' },
  );
  await expect
    .poll(
      () =>
        fetch(URL_)
          .then((r) => r.ok)
          .catch(() => false),
      {
        timeout: 60_000,
      },
    )
    .toBe(true);
});
test.afterAll(() => {
  google?.close();
  if (child?.pid)
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
    else child.kill();
  try {
    if (folder) rmSync(folder, { recursive: true, force: true });
  } catch {
    // Windows holds the database for a while; it is in the temporary folder.
  }
});

/** What Google says of an address. */
async function word(email: string, aud: string | null, nonce: string | null) {
  const words = [
    { alg: 'RS256', kid: 'k1' },
    {
      iss: 'https://accounts.google.com',
      sub: email,
      aud,
      nonce,
      exp: Date.now() / 1000 + 3600,
      hd: email.split('@')[1],
      email,
      email_verified: true,
    },
  ]
    .map((part) => b64(JSON.stringify(part)))
    .join('.');
  const sign = await crypto.subtle.sign(
    rsa,
    keys.privateKey,
    Buffer.from(words),
  );
  return `${words}.${b64(new Uint8Array(sign))}`;
}

/** A computer of its own, on which Google knows this address. */
async function computer(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext();
  await context.route('https://accounts.google.com/**', async (route) => {
    const asked = new URL(route.request().url()).searchParams;
    expect(asked.get('scope')).toBe('openid email');
    const token = await word(email, asked.get('client_id'), asked.get('nonce'));
    const back = `${asked.get('redirect_uri')}#state=${asked.get('state')}&id_token=${token}`;
    await route.fulfill({
      contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(back)})</script>`,
    });
  });
  const page = await context.newPage();
  await page.goto('/');
  await toMenu(page);
  return page;
}
const line = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const signIn = (page: Page) => line(page, 'Sign in with Google').click();
/** Other progress is here: the page is loaded anew. */
async function loadsAgain(page: Page, does: () => Promise<void>) {
  const loaded = page.waitForEvent('load', { timeout: 60_000 });
  await does();
  await loaded;
  await toMenu(page);
}
/** Wins points in the game and goes back to the title. */
async function win(page: Page, points: number) {
  const sent = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.ok(),
  );
  await page.evaluate(async (n) => {
    const conduct = '/src/state/conduct-store.ts',
      app = '/src/state/app-store.ts';
    const { reward } = await import(/* @vite-ignore */ conduct);
    const { useAppStore } = await import(/* @vite-ignore */ app);
    reward({ points: n, text: 'Won' });
    useAppStore.getState().exitToTitle();
  }, points);
  await sent;
  await toMenu(page);
}
const points = (page: Page) =>
  page.evaluate(
    () =>
      (
        JSON.parse(
          localStorage.getItem('fast-lahore.keep.progress.v1') ?? '{}',
        ) as { points?: number }
      ).points,
  );

test('what one plays on one computer goes on on the other', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const mine = 'l000000@lhr.nu.edu.pk';
  const one = await computer(browser, mine);
  // No way into the game before the login.
  for (const name of ['New game', 'Play with friends', 'Continue'])
    await expect(line(one, name)).toBeHidden();
  await one.screenshot({ path: '.superpowers/shots/account-first.png' });
  await signIn(one);
  await expect(line(one, 'Log out')).toBeVisible();
  await line(one, 'New game').click();
  const card = one.getByLabel('Roll number *');
  await expect(card).toHaveValue('00L-0000');
  await expect(card).toHaveJSProperty('readOnly', true);
  await one.keyboard.press('Escape');
  await startNewGameSigned(one);
  await win(one, 30);

  const two = await computer(browser, mine);
  await expect(line(two, 'Continue')).toBeHidden();
  await loadsAgain(two, () => signIn(two));
  await expect(line(two, 'Continue')).toBeVisible();
  expect(await points(two)).toBe(30);
  await line(two, 'Continue').click();
  await expect(two.getByTestId('load-ms')).toBeAttached({ timeout: 60_000 });
  await win(two, 12);

  // Back at the first computer: nothing to press.
  await one.reload();
  // The page loads itself once more with it.
  await expect
    .poll(() => points(one).catch(() => undefined), { timeout: 60_000 })
    .toBe(42);
  await one.waitForLoadState('load');
  await toMenu(one);
  await one.screenshot({ path: '.superpowers/shots/account-signed-in.png' });

  // Nothing is left for the next one at this computer.
  await loadsAgain(one, () => line(one, 'Log out').click());
  await expect(line(one, 'Sign in with Google')).toBeVisible();
  await expect(line(one, 'Continue')).toBeHidden();
  expect(await points(one)).toBeUndefined();
  await one.context().close();
  await two.context().close();
});

test('who has played before the login is asked once, and a stranger stays out', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const page = await computer(browser, 'l000000@lhr.nu.edu.pk');
  // A game from the time before the login.
  const store = (does: 'register' | 'title') =>
    page.evaluate(async (screen) => {
      const app = '/src/state/app-store.ts';
      const { useAppStore } = await import(/* @vite-ignore */ app);
      if (screen === 'title') useAppStore.getState().exitToTitle();
      else useAppStore.getState().setScreen(screen);
    }, does);
  await store('register');
  await page.getByLabel('Roll number *').fill('00L-0009');
  await page.getByLabel('Department *').selectOption('cs');
  await page.getByRole('button', { name: 'Start' }).click();
  await waitForGame(page);
  await store('title');
  await toMenu(page);
  await expect(line(page, 'Continue')).toBeHidden();
  await expect(line(page, 'Watch the intro')).toBeHidden();
  await page.screenshot({ path: '.superpowers/shots/account-locked.png' });
  await signIn(page);
  await expect(line(page, 'Progress of my account')).toBeVisible({
    timeout: 30_000,
  });
  await page.screenshot({ path: '.superpowers/shots/account-ask.png' });
  await loadsAgain(page, () => line(page, 'Progress of my account').click());
  await expect(line(page, 'Log out')).toBeVisible();
  await expect.poll(() => points(page)).toBe(42);
  await page.context().close();

  const other = await computer(browser, 'l000000@example.com');
  await other.screenshot({ path: '.superpowers/shots/account-out.png' });
  await signIn(other);
  await expect(other.getByText('This is no student account')).toBeVisible();
  await expect(line(other, 'Log out')).toBeHidden();
  await other.context().close();
});

/** As startNewGame, but the card has its number already. */
async function startNewGameSigned(page: Page) {
  await toMenu(page);
  await line(page, 'New game').click();
  await page.getByLabel('Department *').selectOption('cs');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByTestId('load-ms')).toBeAttached({ timeout: 60_000 });
  // Out of the opening, where nothing is saved.
  await page.evaluate(async () => {
    const opening = '/src/opening/store.ts';
    const { useOpeningStore } = await import(/* @vite-ignore */ opening);
    useOpeningStore.getState().end();
  });
}

const LOOK = {
  body: 'male',
  skinTone: '#d9a47c',
  hair: 'short',
  outfitColor: '#3a6ea5',
};
/** Somebody in a room without a page of the game. */
async function player(email: string, first: object, guest = false) {
  const login = await fetch(`${URL_}/login`, {
    method: 'POST',
    headers: { Origin: 'http://localhost:5180' },
    body: JSON.stringify({
      token: await word(email, CLIENT, 'n'),
      nonce: 'n',
      guest,
    }),
  });
  const { session, roll } = (await login.json()) as Record<string, string>;
  const { code } = first as { code?: string };
  const socket = new WebSocket(`${ROOMS}/${code ? `room/${code}` : 'new'}`, [
    'fast-lahore',
    session!,
  ]);
  const heard: Record<string, unknown>[] = [];
  socket.onmessage = (e) => {
    if (typeof e.data === 'string')
      heard.push(JSON.parse(e.data) as Record<string, unknown>);
  };
  const says = (m: object) => socket.send(JSON.stringify(m));
  socket.onopen = () =>
    says({ t: code ? 'join' : 'create', v: PROTOCOL, look: LOOK, ...first });
  const hears = async (t: string) => {
    await expect.poll(() => heard.some((m) => m.t === t)).toBe(true);
    return heard.find((m) => m.t === t)!;
  };
  /** The number of somebody in the room. */
  const numberOf = (name: string) =>
    (
      [...heard]
        .reverse()
        .find(
          (m) => m.t === 'peer' && (m.peer as { name: string }).name === name,
        )?.peer as { id: string } | undefined
    )?.id;
  return { roll, says, hears, numberOf, close: () => socket.close() };
}
const student = (n: number) => `l0000${n}@lhr.nu.edu.pk`;

test('a guest agrees to the rules, has an ID, joins only, and three students ban him', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const stop = await startRooms();
  try {
    const page = await computer(browser, 'somebody@example.com');
    await line(page, 'Play as guest').click();
    await expect(page.getByText('Rules for guests')).toBeVisible();
    await page.screenshot({ path: '.superpowers/shots/account-rules.png' });
    await line(page, 'I agree, sign in with Google').click();
    await expect(line(page, 'Log out')).toBeVisible();
    await line(page, 'New game').click();
    const name = page.getByLabel('Display name (optional)');
    await expect(name).toHaveValue(/^Guest-\d{5}$/);
    await expect(name).toHaveJSProperty('readOnly', true);
    const id = await name.inputValue();
    await page.getByLabel('Department *').selectOption('cs');
    await page.screenshot({ path: '.superpowers/shots/account-card.png' });
    await page.getByRole('button', { name: 'Start' }).click();
    await waitForGame(page);

    const leader = await player(student(21), { name: 'Leader', size: 8 });
    const { code } = (await leader.hears('welcome')) as { code: string };
    const two = await player(student(22), { name: 'Two', code });
    const three = await player(student(23), { name: 'Three', code });
    await three.hears('welcome');
    await page.keyboard.press('o');
    const panel = page.getByTestId('friends-panel');
    await expect(panel).toBeVisible({ timeout: 30_000 });
    await expect(panel.getByText('Make a room')).toBeHidden();
    await page.screenshot({ path: '.superpowers/shots/account-join.png' });
    await panel.getByLabel('Room code').fill(code);
    await panel.getByRole('button', { name: 'Join' }).click();
    await expect(panel.getByTestId('friend')).toHaveCount(3);
    const guest = three.numberOf(id);
    expect(guest).toBeDefined();
    for (const p of [leader, leader, two]) p.says({ t: 'report', id: guest });
    await page.waitForTimeout(1500);
    await expect(panel.getByTestId('friend')).toHaveCount(3);
    three.says({ t: 'report', id: guest });
    await expect(panel.getByRole('alert')).toContainText('You are banned');
    await page.reload();
    await toMenu(page);
    await expect(line(page, 'New game')).toBeHidden();
    await expect(page.getByText('This guest is banned')).toBeVisible();
    await page.screenshot({ path: '.superpowers/shots/account-banned.png' });
    await page.context().close();

    // A student sees the button, and only beside a guest.
    const mine = await computer(browser, student(24));
    await signIn(mine);
    await expect(line(mine, 'Log out')).toBeVisible();
    await startNewGameSigned(mine);
    const other = await player('other@example.com', { name: 'Me', code }, true);
    await other.hears('welcome');
    expect(other.roll).not.toBe(id);
    await mine.keyboard.press('o');
    const room = mine.getByTestId('friends-panel');
    await room.getByLabel('Your name in the room').fill('Ali');
    await room.getByLabel('Room code').fill(code);
    await room.getByRole('button', { name: 'Join' }).click();
    const report = room.getByRole('button', { name: /Report/ });
    await expect(report).toHaveCount(1);
    await expect(report).toHaveAccessibleName(`Report, ${other.roll}`);
    await report.click();
    await room.screenshot({ path: '.superpowers/shots/account-report.png' });
    await report.click();
    await expect(room.getByText('Reported')).toBeVisible();
    const { you } = (await other.hears('welcome')) as { you: string };
    for (const p of [leader, two]) p.says({ t: 'report', id: you });
    expect(await other.hears('refused')).toMatchObject({ why: 'banned' });
    for (const p of [leader, two, three, other]) p.close();
    await mine.context().close();
  } finally {
    await stop();
  }
});
