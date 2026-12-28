import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PROTOCOL, serverMessage } from '../src/multiplayer/protocol';
import type { ClientMessage } from '../src/multiplayer/protocol';
import type { Fleet } from '../src/driving/fleet';
import { ROOMS, openFriends, startRooms } from './multiplayer-helpers';

// An evening of five: two real pages, and three who say yes and then only
// watch (the computer plays for them). SHOTS=<folder> keeps the pictures.

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

/** Says yes to every offer. */
function guest(code: string, name: string) {
  const socket = new WebSocket(`${ROOMS}/room/${code}`);
  const send = (m: ClientMessage) => socket.send(JSON.stringify(m));
  let you = '';
  socket.onopen = () =>
    send({
      t: 'join',
      v: PROTOCOL,
      code,
      name,
      look: {
        body: 'male',
        skinTone: '#d9a47c',
        hair: 'short',
        outfitColor: '#3a6ea5',
      } as Extract<ClientMessage, { t: 'join' }>['look'],
    });
  socket.onmessage = (e: MessageEvent<unknown>) => {
    if (typeof e.data !== 'string') return;
    const m = serverMessage.parse(JSON.parse(e.data));
    if (m.t === 'welcome') you = m.you;
    if (m.t === 'offer' && m.offer && !m.offer.joined.includes(you))
      send({ t: 'answer', offer: m.offer.id, yes: true });
  };
  const life = setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) send({ t: 'here' });
  }, 4000);
  socket.onclose = () => clearInterval(life);
  return socket;
}

async function shot(pages: Page[], name: string) {
  const folder = process.env.SHOTS;
  if (!folder) return;
  for (const [i, page] of pages.entries())
    await page.screenshot({ path: `${folder}/five-${name}-${'ab'[i]}.png` });
}

test('five friends: a car, badminton with a second court, cricket with a captain', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const friends = await openFriends(browser, 2, { size: 5 });
  const [a, b] = friends.pages as [Page, Page];
  const errors: string[] = [];
  for (const page of [a, b]) {
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 720 });
    // The room of the helpers is made behind the back of the menu.
    await page.evaluate(async () => {
      const path = '/src/multiplayer/open.ts';
      const { useFriendsStore } = (await import(
        /* @vite-ignore */ path
      )) as typeof import('../src/multiplayer/open');
      useFriendsStore.setState({ on: true });
    });
  }
  const others = ['Bilal', 'Hamza', 'Omar'].map((n) => guest(friends.code, n));
  await a.waitForFunction(
    () => window.__room!.store.getState().peers.length === 4,
  );

  // A friend in a car is seen in the car.
  type Drive = Window & {
    __drive?: { fleet: Fleet; around: { free(...at: number[]): boolean } };
  };
  await b.waitForFunction(
    () => ((window as Drive).__drive?.fleet.parked.length ?? 0) > 0,
  );
  await b.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/player-store');
    const { fleet, around } = (window as Drive).__drive!;
    for (const p of fleet.parked) {
      if (p.kind !== 'sedan' || p.gone || p.y < -1) continue;
      for (let k = 0; k < 16; k += 1) {
        const x = p.x + Math.cos((k * Math.PI) / 8) * 1.7,
          z = p.z + Math.sin((k * Math.PI) / 8) * 1.7;
        if (!around.free(x, p.y, z)) continue;
        usePlayerStore.getState().requestTeleport({
          position: [x, p.y, z],
          yaw: Math.atan2(x - p.x, z - p.z),
        });
        return;
      }
    }
    throw new Error('no car');
  });
  await expect(b.getByTestId('interact-prompt')).toContainText('Drive');
  await b.keyboard.press('e');
  await expect(b.getByTestId('drive-hud')).toBeVisible({ timeout: 30_000 });
  await b.keyboard.press('s', { delay: 2500 });
  await b.waitForTimeout(1500);
  const at = await b.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/player-store');
    return usePlayerStore.getState().position;
  });
  await a.evaluate(async ([x, y, z]) => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/player-store');
    usePlayerStore.getState().requestTeleport({
      position: [x + 2, y, z + 8],
      yaw: Math.atan2(2, 8),
    });
  }, at);
  await a.waitForTimeout(5000);
  await shot([a, b], 'car');
  await b.keyboard.press('e');
  await expect(b.getByTestId('drive-hud')).toHaveCount(0, { timeout: 30_000 });

  const offer = async (game: 'badminton' | 'cricket', mode: string) => {
    await a.evaluate(
      ([game, mode]) =>
        window
          .__room!.store.getState()
          .offerGame(game, mode, 'two', game === 'badminton' ? 2 : 8),
      [game, mode] as const,
    );
    await b.waitForFunction(() => window.__room!.store.getState().offer);
    await expect(b.getByTestId('friends-offer')).toBeVisible();
    await b.keyboard.press('y');
    await expect(b.getByTestId('friends-lobby')).toBeVisible();
    await b.keyboard.press('Enter');
    await a.waitForFunction(
      () => window.__room!.store.getState().offer?.joined.length === 5,
      undefined,
      { timeout: 20_000 },
    );
    await a.waitForTimeout(700);
    await shot([a, b], `${game}-teams`);
    await a.getByTestId('lobby-go').click();
    await expect(a.getByTestId('minigame-hud')).toBeVisible({
      timeout: 60_000,
    });
    await expect(b.getByTestId('minigame-hud')).toBeVisible({
      timeout: 60_000,
    });
  };
  const leave = async () => {
    await a.evaluate(() => window.__room!.store.getState().endMatch());
    for (const page of [a, b])
      await expect(page.getByTestId('minigame-hud')).toHaveCount(0, {
        timeout: 30_000,
      });
  };

  await offer('badminton', 'quick');
  await a.waitForTimeout(4000);
  await shot([a, b], 'badminton-start');
  await a.waitForTimeout(14_000);
  await shot([a, b], 'badminton-play');
  await leave();

  await offer('cricket', 'match');
  await expect(a.getByTestId('friends-turn')).toContainText('Now');
  await expect(a.getByTestId('friends-turn')).toContainText('Captain');
  await a.waitForTimeout(3000);
  await shot([a, b], 'cricket-start');
  await a.keyboard.press('b');
  await expect
    .poll(
      () =>
        a.evaluate(
          () => window.__room!.store.getState().match?.picks?.length ?? 0,
        ),
      { timeout: 40_000 },
    )
    .toBeGreaterThan(0);
  await a.waitForTimeout(9000);
  await shot([a, b], 'cricket-play');
  await leave();

  expect(errors).toEqual([]);
  others.forEach((s) => s.close());
  await friends.close();
});
