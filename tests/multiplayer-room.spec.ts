import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { Bundler } from '../src/multiplayer/net/bundle';
import {
  PROTOCOL,
  SAMPLE_MS,
  serverMessage,
} from '../src/multiplayer/protocol';
import type {
  ClientMessage,
  GroupSize,
  Sample,
  ServerMessage,
} from '../src/multiplayer/protocol';
import { toMenu, waitForGame } from './helpers';
import {
  CLOUDFLARE,
  ROOMS,
  enterRoom,
  openFriends,
  startRooms,
  startTeams,
} from './multiplayer-helpers';

// Players without a picture against the real room server on this computer.

const LOOK = {
  body: 'male',
  skinTone: '#d9a47c',
  hair: 'short',
  outfitColor: '#3a6ea5',
} as const;

type Heard<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

class Player {
  readonly heard: ServerMessage[] = [];
  readonly sounds: Uint8Array[] = [];
  sent = 0;
  closed = false;
  welcome!: Heard<'welcome'>;
  private read = 0;

  private constructor(private readonly socket: WebSocket) {}

  static async open(first: ClientMessage, path: string): Promise<Player> {
    const socket = new WebSocket(`${ROOMS}/${path}`);
    socket.binaryType = 'arraybuffer';
    const player = new Player(socket);
    socket.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
      if (typeof e.data !== 'string')
        player.sounds.push(new Uint8Array(e.data));
      else player.heard.push(serverMessage.parse(JSON.parse(e.data)));
    };
    socket.onclose = () => (player.closed = true);
    await new Promise<void>((done, fail) => {
      socket.onopen = () => done();
      socket.onerror = () => fail(new Error(`no line to ${path}`));
    });
    player.send(first);
    return player;
  }
  static async create(size: GroupSize, name = 'Leader') {
    const me = { v: PROTOCOL, name, look: LOOK } as const;
    const p = await Player.open({ t: 'create', size, ...me }, 'new');
    p.welcome = await p.next('welcome');
    return p;
  }
  static join(code: string, name: string, token?: string) {
    const me = { v: PROTOCOL, name, look: LOOK } as const;
    return Player.open({ t: 'join', code, ...me, token }, `room/${code}`);
  }
  static async in(code: string, name: string, token?: string) {
    const p = await Player.join(code, name, token);
    p.welcome = await p.next('welcome');
    return p;
  }

  get id() {
    return this.welcome.you;
  }
  send(m: ClientMessage) {
    this.sent += 1;
    this.socket.send(JSON.stringify(m));
  }
  sendSound = (sound: Uint8Array<ArrayBuffer>) => this.socket.send(sound);
  cut = () => this.socket.close();

  /** The next message of this kind that was not read yet. */
  async next<T extends ServerMessage['t']>(
    t: T,
    fits: (m: Heard<T>) => boolean = () => true,
  ): Promise<Heard<T>> {
    const until = Date.now() + 8000;
    for (;;) {
      const at = this.heard.findIndex(
        (m, i) => i >= this.read && m.t === t && fits(m as Heard<T>),
      );
      if (at >= 0) {
        this.read = at + 1;
        return this.heard[at] as Heard<T>;
      }
      if (Date.now() > until)
        throw new Error(
          `no ${t}; heard ${JSON.stringify(this.heard.slice(this.read))}`,
        );
      await new Promise((r) => setTimeout(r, 10));
    }
  }
}

const group = async (n: number, size: GroupSize = 8) => {
  const leader = await Player.create(size);
  const all = [leader];
  for (let i = 1; i < n; i += 1)
    all.push(await Player.in(leader.welcome.code, `Friend ${i}`));
  return all;
};
const offer = { t: 'offer', game: 'cricket', mode: 'quick' } as const;

test.describe.configure({ mode: 'serial' });
let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

test('eight players: join, full, moves, phrase, voice, remove', async () => {
  const all = await group(8);
  const [a, b, c] = all as [Player, Player, Player];
  const { code } = a.welcome;
  expect(all.at(-1)!.welcome.peers).toHaveLength(7);

  const ninth = await Player.join(code, 'Ninth');
  expect((await ninth.next('refused')).why).toBe('full');
  await expect.poll(() => ninth.closed).toBe(true);
  const nowhere = await Player.join('ZZZZZ', 'Lost');
  expect((await nowhere.next('refused')).why).toBe('no-room');

  const s: Sample[] = [[100, 1, 0, 2, 0.5, 1]];
  a.send({ t: 'move', s });
  for (const p of all.slice(1))
    expect(await p.next('moved')).toEqual({ t: 'moved', id: a.id, s });

  b.send({ t: 'say', phrase: 'salam' });
  for (const p of all)
    expect(await p.next('said')).toMatchObject({ id: b.id, phrase: 'salam' });

  c.sendSound(new Uint8Array([7, 8, 9]));
  await expect.poll(() => a.sounds.length).toBe(1);
  expect([...a.sounds[0]!]).toEqual([Number(c.id.slice(1)), 7, 8, 9]);
  expect(c.sounds).toHaveLength(0);

  b.send({ t: 'remove', id: c.id }); // not the leader: nothing happens
  a.send({ t: 'remove', id: b.id });
  expect((await b.next('refused')).why).toBe('removed');
  expect(await c.next('gone')).toMatchObject({ id: b.id, why: 'removed' });
  const back = await Player.join(code, 'Friend 1', b.welcome.token);
  expect((await back.next('refused')).why).toBe('removed');
  for (const p of all) p.cut();
});

test('a lost player comes back to his place, and the host changes', async () => {
  const [a, b, c] = (await group(3)) as [Player, Player, Player];
  const { code, token } = a.welcome;
  a.send({ ...offer, sides: 'two', most: 8 });
  const { offer: open } = await b.next('offer');
  b.send({ t: 'answer', offer: open!.id, yes: true });
  c.send({ t: 'answer', offer: open!.id, yes: true });
  await b.next('offer', (m) => m.offer?.joined.length === 3);
  a.send({ t: 'begin', offer: open!.id });
  const { match } = await b.next('match');
  expect(match!.host).toBe(a.id);

  a.cut();
  expect(await b.next('peer')).toMatchObject({
    peer: { id: a.id, away: true },
  });
  expect((await b.next('match')).match).toMatchObject({
    id: match!.id,
    host: b.id,
    teams: match!.teams,
  });
  const again = await Player.in(code, 'Leader', token);
  expect(again.id).toBe(a.id);
  expect(again.welcome).toMatchObject({ leader: a.id, match: { host: b.id } });
  expect(await b.next('peer')).toMatchObject({
    peer: { id: a.id, away: false },
  });

  again.send({ t: 'play', match: match!.id, e: { ball: 1 } });
  expect(await c.next('play')).toMatchObject({ from: a.id, e: { ball: 1 } });
  b.send({ t: 'quit', match: match!.id });
  const after = (await c.next('match', (m) => m.match?.host !== b.id)).match!;
  expect(JSON.stringify(after.teams)).not.toContain(`"${b.id}"`);
  const host = [again, c].find((p) => p.id === after.host)!;
  host.send({ t: 'done', match: match!.id });
  await b.next('match', (m) => !m.match);
  for (const p of [again, b, c]) p.cut();
});

for (const [n, sizes] of [
  [2, [1, 1]],
  [3, [2, 2]],
  [5, [3, 3]],
  [8, [4, 4]],
] as const)
  test(`${n} players make fair teams, the same for everybody`, async () => {
    const all = await group(n);
    all[0]!.send({ ...offer, sides: 'two', most: 8 });
    for (const p of all.slice(1)) {
      const { offer: open } = await p.next('offer');
      p.send({ t: 'answer', offer: open!.id, yes: true });
    }
    const { offer: full } = await all[0]!.next(
      'offer',
      (m) => m.offer?.joined.length === n,
    );
    all[0]!.send({ t: 'begin', offer: full!.id });
    const seen = [];
    for (const p of all)
      seen.push((await p.next('match', (m) => !!m.match)).match);
    for (const match of seen) expect(match).toEqual(seen[0]);
    const { teams } = seen[0]!;
    expect(teams.map((t) => t.length)).toEqual(sizes);
    expect(teams.flat().filter((m) => 'bot' in m)).toHaveLength(n % 2);
    for (const p of all) p.cut();
  });

test('only pages of the game, and only rooms', async () => {
  test.skip(!CLOUDFLARE, 'worker.ts keeps other pages out: needs wrangler');
  const get = (path: string, origin: string) =>
    fetch(`${ROOMS.replace('ws', 'http')}/${path}`, {
      headers: { Origin: origin },
    }).then((r) => r.status);
  expect(await get('new', 'https://example.com')).toBe(403);
  expect(await get('new', 'http://localhost:5173')).toBe(426);
  expect(await get('', 'https://example.com')).toBe(200);
  expect(await get('room/abc', 'http://localhost:5173')).toBe(404);
});

test('a room goes on after a long silence', async () => {
  const [a, b] = (await group(2)) as [Player, Player];
  // The server may put a silent room to sleep after ten seconds.
  await new Promise((r) => setTimeout(r, 15_000));
  a.send({ t: 'say', phrase: 'wait' });
  expect(await b.next('said')).toMatchObject({ id: a.id });
  for (const p of [a, b]) p.cut();
});

test('messages for each player and minute', async () => {
  test.setTimeout(60_000);
  const SECONDS = 10;
  const all = await group(8);
  const measure = async (walking: boolean) => {
    const sent = all.map((p) => p.sent);
    const heard = all.map((p) => p.heard.length);
    const bundles = all.map(() => new Bundler());
    const start = Date.now();
    for (let i = 0; i < (SECONDS * 1000) / SAMPLE_MS; i += 1) {
      all.forEach((p, n) => {
        const x = walking ? i * 0.14 : 0;
        const s = bundles[n]!.add([i * SAMPLE_MS, x, 0, n, 0, walking ? 1 : 0]);
        if (s) p.send({ t: 'move', s });
      });
      const wait = start + (i + 1) * SAMPLE_MS - Date.now();
      await new Promise((r) => setTimeout(r, Math.max(0, wait)));
    }
    await new Promise((r) => setTimeout(r, 300));
    const each = (now: number[], then: number[]) =>
      (now.reduce((sum, v, i) => sum + v - then[i]!, 0) / 8) * (60 / SECONDS);
    return {
      out: each(
        all.map((p) => p.sent),
        sent,
      ),
      in: each(
        all.map((p) => p.heard.length),
        heard,
      ),
    };
  };
  const walk = await measure(true);
  const stand = await measure(false);
  console.log('messages for each of 8 players a minute', { walk, stand });
  expect(walk.out).toBeLessThanOrEqual(250);
  expect(walk.in).toBe(walk.out * 7);
  expect(stand.out).toBeLessThanOrEqual(6);
  for (const p of all) p.cut();
});

test('two games in one room, a way back after a loss, and no server', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const { pages, ids, code, close } = await openFriends(browser, 2);
  const [a, b] = pages as [Page, Page];
  const status = () => b.evaluate(() => window.__room!.store.getState().status);

  const you = () => b.evaluate(() => window.__room!.store.getState().you);

  await b.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    window.__room!.wire.onMoves((id) => seen.push(id));
  });
  await a.evaluate(() =>
    window.__room!.wire.sendMoves([[1000, 1, 0, 1, 0, 0]]),
  );
  await expect
    .poll(
      () => b.evaluate(() => (window as unknown as { seen: string[] }).seen),
      { timeout: 30_000 },
    )
    .toContain(ids[0]);

  // The keys of a game stay with the game, also while there is an offer.
  for (const page of [a, b])
    await page.evaluate(async () => {
      const address = '/src/multiplayer/open.ts';
      const { useFriendsStore } = (await import(
        /* @vite-ignore */ address
      )) as typeof import('../src/multiplayer/open');
      await useFriendsStore.getState().open();
      if (
        window.__room!.store.getState().leader !==
        window.__room!.store.getState().you
      )
        useFriendsStore.getState().close();
    });
  const inGame = (on: boolean) =>
    b.evaluate(async (active) => {
      const address = '/src/state/minigame-store.ts';
      const { useMiniGameStore } = (await import(
        /* @vite-ignore */ address
      )) as typeof import('../src/state/minigame-store');
      useMiniGameStore.setState({
        active: active
          ? {
              id: 'parkingpuzzle',
              title: 'Parking puzzle',
              mode: 'first',
              freeMovement: false,
              ownsCamera: false,
              venue: { id: '', label: '', center: [0, 0], y: 0 } as never,
              card: false,
            }
          : undefined,
      });
    }, on);
  const offerOf = () => b.evaluate(() => window.__room!.store.getState().offer);
  await inGame(true);
  await a.evaluate(() =>
    window.__room!.store.getState().offerGame('cricket', 'match', 'two', 8),
  );
  await expect(b.getByTestId('friends-offer')).toBeVisible({ timeout: 30_000 });
  await b.keyboard.press('n');
  await b.waitForTimeout(1000);
  expect(await offerOf()).toMatchObject({ declined: [] });
  await expect(b.getByTestId('friends-offer')).toBeVisible();

  // The leader ends a match that he has left.
  await inGame(false);
  await b.evaluate(() => window.__room!.store.getState().answer(true));
  await startTeams(a, 2);
  const matchOf = (page: Page) => () =>
    page.evaluate(() => window.__room!.store.getState().match?.id);
  await expect.poll(matchOf(b), { timeout: 30_000 }).toBeDefined();
  await expect.poll(matchOf(a), { timeout: 30_000 }).toBeDefined();
  await a.evaluate(async () => {
    window.__room!.store.getState().quitMatch();
    const address = '/src/multiplayer/open.ts';
    const { useFriendsStore } = (await import(
      /* @vite-ignore */ address
    )) as typeof import('../src/multiplayer/open');
    useFriendsStore.setState({ view: 'panel' });
  });
  const end = a.getByTestId('friends-panel');
  await end.getByRole('button', { name: /^End the game/ }).click();
  await end.getByRole('button', { name: /^Really: End the game/ }).click();
  await expect.poll(matchOf(b), { timeout: 30_000 }).toBeUndefined();

  await b.context().setOffline(true);
  await expect.poll(status, { timeout: 30_000 }).toBe('lost');
  await b.context().setOffline(false);
  await expect.poll(status, { timeout: 30_000 }).toBe('in');
  expect(await you()).toBe(ids[1]);

  // The own place also after loading the page again.
  await b.reload();
  await toMenu(b);
  await b.getByRole('button', { name: 'Continue' }).click();
  await waitForGame(b);
  await enterRoom(b, 'Friend 2', code);
  expect(await you()).toBe(ids[1]);

  await stop!();
  stop = undefined;
  await expect.poll(status, { timeout: 30_000 }).toBe('lost');
  await a.evaluate(() => {
    window.__room!.store.getState().leave();
    window.__room!.store.getState().create(5, 'Friend 1');
  });
  await expect
    .poll(() => a.evaluate(() => window.__room!.store.getState().problem), {
      timeout: 30_000,
    })
    .toBe('The rooms cannot be reached. Try again later.');
  await close();
});
