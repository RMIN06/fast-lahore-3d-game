import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { SharedBomb } from '../src/multiplayer/games/bombfblock';
import { PROTOCOL, serverMessage } from '../src/multiplayer/protocol';
import type { ClientMessage, Match } from '../src/multiplayer/protocol';
import { OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import { ROOMS, openFriends, startRooms } from './multiplayer-helpers';

// Bomb F Block for friends: one real page, and a friend without a campus who
// speaks the same words on the same line.

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

/** Says yes to everything and says what `me` holds, five times a second. */
function plain(code: string) {
  const me = {
    k: 'me',
    at: [0, 0, 0],
    f: [] as string[],
    c: [] as number[],
    ...{ line: false, button: false, cup: false, end: false },
    ...{ talk: -1, works: -1, caught: 0, by: 0 },
  };
  let match: Match | undefined;
  const socket = new WebSocket(`${ROOMS}/room/${code}`);
  const send = (m: ClientMessage) => socket.send(JSON.stringify(m));
  socket.onopen = () =>
    send({
      t: 'join',
      v: PROTOCOL,
      code,
      name: 'Friend 2',
      look: {
        body: 'male',
        skinTone: SKIN_TONES[1],
        hair: 'short',
        outfitColor: OUTFIT_COLORS[1],
      },
    });
  let you = '';
  socket.onmessage = (e: MessageEvent<unknown>) => {
    if (typeof e.data !== 'string') return;
    const m = serverMessage.parse(JSON.parse(e.data));
    if (m.t === 'welcome') you = m.you;
    if (m.t === 'offer' && m.offer && !m.offer.joined.includes(you))
      send({ t: 'answer', offer: m.offer.id, yes: true });
    if (m.t === 'match') match = m.match ?? undefined;
  };
  const also: { word?: Record<string, unknown> | undefined } = {};
  const timer = setInterval(() => {
    if (!match) return;
    send({ t: 'play', match: match.id, e: me });
    if (also.word) send({ t: 'play', match: match.id, e: also.word });
  }, 200);
  return {
    me,
    also,
    you: () => you,
    close() {
      clearInterval(timer);
      socket.close();
    },
  };
}

const game = <T>(page: Page, body: string) =>
  page.evaluate(async (code) => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { live } = await at('/src/minigames/bombfblock/game.ts');
    return new Function('g', code)(live.game as SharedBomb) as T;
  }, body);

test('Bomb F Block: a friend finds boxes for you, and talks while you put the last one', async ({
  browser,
}) => {
  test.setTimeout(400_000);
  const friends = await openFriends(browser, 1, {
    games: [{ graphics: 'low' }],
  });
  const page = friends.pages[0]!;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // The parts for friends, as the key O opens them.
  await page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { useFriendsStore } = await at('/src/multiplayer/open.ts');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
  });
  const friend = plain(friends.code);
  await page.waitForFunction(
    () => window.__room!.store.getState().peers.length === 1,
  );
  await page.evaluate(() =>
    window.__room!.store.getState().offerGame('bombfblock', 'boom', 'each', 8),
  );
  const step = () => game<string>(page, 'return g ? g.step : "none"');
  await expect.poll(step, { timeout: 60_000 }).toBe('find');
  await expect(page.getByTestId('goal-line')).toContainText('together');

  // One box by hand, three by the friend.
  await game(
    page,
    'const h = g.hidden[0].hide.stand; g.ctx.player.teleport([h[0], h[1] + 0.1, h[2]]);',
  );
  await page.waitForTimeout(600);
  await page.keyboard.press('KeyE');
  await expect.poll(() => game<number>(page, 'return g.have')).toBe(1);
  // Now the guard looks for them, too. His light finds the friend: he runs after
  // him, and the others are free until he has him.
  await expect
    .poll(() => game<boolean>(page, 'return Boolean(g.seeker)'))
    .toBe(true);
  const guard = await game<[number, number, number]>(
    page,
    'return g.seeker.at',
  );
  const [gx, gy, gz] = guard;
  friend.me.at = [gx + 5, gy, gz];
  friend.also.word = { k: 'thief', at: friend.me.at, sure: 1, rides: false };
  await expect
    .poll(() => game<string>(page, 'return g.seeker.who'))
    .toBe(friend.you());
  await expect(page.getByText('Now look for the boxes!')).toBeVisible();
  await page.screenshot({ path: '.superpowers/shots/bomb-seeker.png' });
  friend.also.word = undefined;
  friend.me.caught = 1;
  await expect
    .poll(() => game<boolean>(page, 'return g.seeker.hunts'))
    .toBe(false);
  friend.me.f = await game<string[]>(
    page,
    'return g.hidden.map((h) => h.hide.id)',
  );
  await expect.poll(step, { timeout: 15_000 }).toBe('plant');
  expect(await game<number>(page, 'return g.guards.length')).toBe(3);

  // The friend has done three corners; a guard stands at the last one.
  friend.me.c = [0, 1, 2];
  await expect
    .poll(() => game<number>(page, 'return g.placed.filter(Boolean).length'))
    .toBe(3);
  await game(
    page,
    'const p = g.guards[2].post; g.guards[2].body.put(p.at); g.guards.slice(0, 2).forEach((o) => (o.watch = () => {})); const [x, y, z] = p.at; g.ctx.player.teleport([x + Math.sin(p.yaw) * 4, y + 0.1, z + Math.cos(p.yaw) * 4]); g.ctx.player.setYaw(p.yaw);',
  );
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('goal-line')).toContainText('talks to him');
  await page.screenshot({ path: '.superpowers/shots/bomb-post.png' });
  // You could talk yourself …
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('goal-line')).toContainText('Keep him talking');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: '.superpowers/shots/bomb-talk.png' });
  await page.keyboard.press('KeyE');
  // … but now the friend does it.
  await game(page, 'g.guards[2].tired = 0; g.lines = [];');
  friend.me.at = await game<number[]>(
    page,
    'const { at } = g.guards[2]; const p = g.guards[2].post; return [at[0] + Math.sin(p.yaw) * 2, at[1], at[2] + Math.cos(p.yaw) * 2];',
  );
  friend.me.talk = 2;
  await expect(page.getByTestId('goal-line')).toContainText('Now!');
  await game(
    page,
    'const c = g.at.corners[3].at; g.ctx.player.teleport([c[0], c[1] + 0.1, c[2]]);',
  );
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyE');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: '.superpowers/shots/bomb-plant.png' });
  await expect.poll(step, { timeout: 25_000 }).toBe('dark');
  await page.keyboard.up('KeyE');

  // The next day: at the line together; the friend presses, the block falls.
  await expect.poll(step, { timeout: 150_000 }).toBe('out');
  await page.waitForTimeout(6000);
  await game(
    page,
    'const l = g.at.line; g.ctx.player.teleport([l[0], l[1] + 0.1, l[2]]);',
  );
  await page.waitForTimeout(12_000);
  expect(await step()).toBe('out');
  friend.me.line = true;
  await expect.poll(step, { timeout: 60_000 }).toBe('button');
  friend.me.button = true;
  await expect.poll(step, { timeout: 10_000 }).toBe('count');
  await expect.poll(step, { timeout: 120_000 }).toBe('ruins');
  friend.me.cup = friend.me.end = true;
  await expect(page.getByTestId('mg-result')).toContainText('did it together', {
    timeout: 60_000,
  });
  expect(errors).toEqual([]);
  friend.close();
  await friends.close();
});
