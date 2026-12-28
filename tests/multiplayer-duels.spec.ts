import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { SharedArm } from '../src/multiplayer/games/armwrestling';
import type { SharedRally } from '../src/multiplayer/games/rally';
import { OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import { startNewGame, waitForGame } from './helpers';
import {
  enterRoom,
  openFriends,
  startRooms,
  startTeams,
} from './multiplayer-helpers';

// What two friends see of each other in arm wrestling, badminton and table
// tennis, and what a friend sees who only watches. The first test has one
// campus and draws the screens of all three one after the other, over a made-up
// line of 80 to 150 ms. Two real campuses need more than 2 GB of free memory:
// only with TWO_CAMPUSES=1. The pictures go to SHOTS.

const SHOTS = process.env.SHOTS ?? '.superpowers/shots';

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

/** By day, with the parts for friends, and a hand that clicks at the right moment. */
async function prepare(page: Page) {
  await page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { gameClock } = await at('/src/state/clock-store.ts');
    const since = Date.now();
    gameClock.now = () => Date.UTC(2026, 2, 15, 5) + Date.now() - since;
    const { useFriendsStore } = await at('/src/multiplayer/open.ts');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const { useSideStore } = await at('/src/multiplayer/side.ts');
    // On the picture, as a hand does it: arm wrestling hears a click only there.
    const press = (type: string, button = 0) =>
      document
        .querySelector('canvas')!
        .dispatchEvent(new MouseEvent(type, { button, bubbles: true }));
    let done = '',
      held = false,
      beat: object | undefined,
      was = 0;
    const w = window as unknown as Record<string, unknown>;
    w.__duel = () => sessionRef.current?.inner;
    w.__side = useSideStore;
    const tick = () => {
      requestAnimationFrame(tick);
      const g = sessionRef.current?.inner as
        SharedRally | SharedArm | undefined;
      if (!g || g.room?.watching) return;
      if ('flight' in g) {
        const key = `${g.at}:${g.stroke}`;
        const meet = g['meet'];
        const ready =
          g.phase === 'serve-you'
            ? g['t'] > 1 && g['placed']
            : g.phase === 'to-you' &&
              meet &&
              g['t'] > meet.time - g.sport.ahead - 0.02;
        if (!ready || done === key) return;
        done = key;
        press('mousedown');
        press('mouseup');
      } else if (g.round) {
        const now = g.round.beat;
        const step = now === beat ? now.t - was : 0;
        [beat, was] = [now, now.t];
        const holds = now.kind === 'hold' && now.t > 0.3;
        // The right button holds, the left one pushes.
        if (holds !== held) press(holds ? 'mousedown' : 'mouseup', 2);
        held = holds;
        // With 4 pictures a second the one after the ring is too late.
        if (now.kind !== 'push' || now.hit || now.t + step / 2 < now.at) return;
        press('mousedown');
        press('mouseup');
      }
    };
    tick();
  });
}

/**
 * What the game on this page shows, in a few words. Who watches arm wrestling
 * has no ring of his own: the number of pushes that were seen tells it.
 */
const stateOf = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as { __duel: () => unknown }).__duel() as
      SharedRally | SharedArm | undefined;
    if (!g) return '';
    return 'flight' in g
      ? `${g.phase} ${g.at}:${g.stroke}`
      : `${g.phase} ${g.round.beat.kind} ${g['poses'][0].seen + g['poses'][1].seen}`;
  });

/** Pictures of both screens, side by side in time. */
async function film(pages: Page[], name: string, n: number, gap: number) {
  for (let i = 0; i < n; i += 1) {
    const all = await Promise.all(
      pages.map(async (page, k) => {
        await page.screenshot({
          path: `${SHOTS}/${name}-${i}-${k ? 'two' : 'one'}.jpg`,
          type: 'jpeg',
          quality: 75,
        });
        return stateOf(page);
      }),
    );
    console.log(name, i, all.join(' | '));
    await pages[0]!.waitForTimeout(gap);
  }
}

const GAMES = [
  ['armwrestling', 'medium', 5, 500],
  ['badminton', 'quick', 7, 250],
  ['tabletennis', 'quick', 7, 250],
] as const;

for (const [id, mode, n, gap] of GAMES)
  test(`${id}: both see each other play, and a friend watches`, async ({
    browser,
  }) => {
    test.skip(
      !process.env.TWO_CAMPUSES,
      'needs more than 2 GB for the second campus',
    );
    test.setTimeout(235_000);
    const friends = await openFriends(browser, 2, {
      games: [
        { body: 'Male', graphics: 'low' },
        { body: 'Male', roll: '23L-4321', graphics: 'low' },
      ],
    });
    const [host, guest] = friends.pages as [Page, Page];
    const errors: string[] = [];
    for (const page of friends.pages) {
      page.on('pageerror', (e) => errors.push(e.message));
      await prepare(page);
    }
    await host.evaluate(
      ([game, mode]) =>
        window.__room!.store.getState().offerGame(game, mode, 'two', 2),
      [id, mode] as const,
    );
    await guest.waitForFunction(() => window.__room!.store.getState().offer);
    await guest.evaluate(() => window.__room!.store.getState().answer(true));
    await startTeams(host, 2);
    const playing = id === 'armwrestling' ? /^play \w+ [1-9]/ : /:[2-9]/;
    for (const page of friends.pages)
      await expect
        .poll(() => stateOf(page), { timeout: 60_000 })
        .toMatch(playing);
    await film(friends.pages, `${id}-friends`, n, gap);

    // The match is given up; then one plays alone and the other one watches.
    await host.evaluate(() => window.__room!.store.getState().endMatch());
    for (const page of friends.pages)
      await expect.poll(() => stateOf(page), { timeout: 20_000 }).toBe('');
    type Side = {
      __side: typeof import('../src/multiplayer/side').useSideStore;
    };
    await host.evaluate(
      ([game, mode]) =>
        (window as unknown as Side).__side.getState().playSolo(game, mode),
      [id, mode] as const,
    );
    await guest.waitForFunction(
      (whom) =>
        (window as unknown as Side).__side.getState().solos[whom] !== undefined,
      friends.ids[0]!,
    );
    await guest.evaluate(
      (whom) => (window as unknown as Side).__side.getState().watch(whom),
      friends.ids[0]!,
    );
    for (const page of friends.pages)
      await expect
        .poll(() => stateOf(page), { timeout: 60_000 })
        .toMatch(playing);
    await film(friends.pages, `${id}-watch`, n, gap);
    // The shortest game is seen to its end; the other two take minutes.
    if (id === 'armwrestling') {
      for (const page of friends.pages)
        await expect(page.getByTestId('mg-last')).toHaveText(`${id}:finished`, {
          timeout: 90_000,
        });
      // Who pushes at the right moment and holds has the better arm.
      const end = /won 1–0 against Computer player/;
      const [mine, his] = await Promise.all(
        friends.pages.map((p) => p.getByTestId('mg-result').textContent()),
      );
      expect(mine).toMatch(end);
      expect(his).toMatch(end);
    }
    expect(errors).toEqual([]);
    await friends.close();
  });

const LOOKS = [0, 3].map((i) => ({
  body: 'male',
  skinTone: SKIN_TONES[i ? 1 : 2],
  hair: 'short',
  outfitColor: OUTFIT_COLORS[i],
}));

/** One friend's screen, as `watchRoom` gives it. */
type Seen = { id: string; game: SharedRally | SharedArm };

test('one campus: the screens of two friends and of one who watches', async ({
  browser,
}) => {
  test.setTimeout(235_000);
  mkdirSync(SHOTS, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 960, height: 540 },
  });
  const page = await context.newPage();
  // On a busy computer the campus needs longer than the usual minute.
  const inside = startNewGame(page, { body: 'Male', graphics: 'low' }).catch(
    () => undefined,
  );
  await expect(page.getByTestId('load-ms')).toBeAttached({ timeout: 150_000 });
  await inside;
  await waitForGame(page);
  await enterRoom(page, 'Friend 1', 5);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await prepare(page);
  type Side = { __side: typeof import('../src/multiplayer/side').useSideStore };
  // On a slow computer one game at a time: DUEL=badminton.
  for (const [id, mode] of GAMES.filter(
    ([id]) => !process.env.DUEL || process.env.DUEL.includes(id),
  )) {
    // A real game against the computer brings the place, the light and the camera.
    await page.evaluate(
      ([game, mode]) =>
        (window as unknown as Side).__side.getState().playSolo(game, mode),
      [id, mode] as const,
    );
    await expect
      .poll(() => stateOf(page), { timeout: 45_000 })
      .toMatch(id === 'armwrestling' ? /push|hold/ : /:[1-9]/);
    await page.screenshot({
      path: `${SHOTS}/${id}-solo.jpg`,
      type: 'jpeg',
      quality: 75,
    });
    await page.evaluate(
      async ([id, mode, looks]) => {
        const at = (path: string) => import(/* @vite-ignore */ path);
        const w = window as unknown as Record<string, unknown>;
        const { watchRoom } = await at('/src/multiplayer/games/watch-room.ts');
        const start =
          id === 'armwrestling'
            ? (await at('/src/multiplayer/games/armwrestling.ts'))
                .startArmwrestling
            : (await at('/src/multiplayer/games/rally.ts')).startRally(id);
        const real = (w.__duel as () => SharedRally | SharedArm)().room;
        const groups: Record<string, typeof real.scene> = {};
        const cameras: Record<string, typeof real.camera> = {};
        const room = watchRoom(
          {
            id,
            mode,
            seed: 5,
            ...(id === 'armwrestling' ? { live: ['do'] } : {}),
            ctx: (who: string) => {
              const group = (groups[who] = real.scene.clone(false));
              group.clear();
              group.visible = false;
              real.scene.parent!.add(group);
              return {
                R: real.R,
                world: real.world,
                venue: real.venue,
                spot: real.spot,
                renderer: real.renderer,
                scene: group,
                camera: (cameras[who] = real.camera.clone()),
                lookOf: (m: { id?: string }) =>
                  m.id ? looks[m.id === 'p1' ? 0 : 1] : undefined,
              };
            },
          },
          start,
        );
        const eye = room.watch();
        w.__trio = { room, eye, groups, cameras, real, done: new Map() };
      },
      [id, mode, LOOKS] as const,
    );
    // The figures and their clothes come over the line.
    await page.waitForTimeout(4000);
    const sheet = await page.evaluate(async (id) => {
      const trio = (window as unknown as Record<string, unknown>).__trio as {
        room: {
          list: Seen[];
          now: () => number;
          run: (
            s: number,
            play: (s: Seen) => void,
            seen?: () => boolean,
          ) => void;
        };
        eye: Seen;
        groups: Record<string, { visible: boolean }>;
        cameras: Record<string, SharedRally['room']['camera']>;
        real: SharedRally['room'];
        done: Map<string, string>;
      };
      const { room, eye, groups, cameras, real, done } = trio;
      const play = ({ id: who, game: g }: Seen) => {
        if ('flight' in g) {
          const { input } = g.ctx;
          input.up('Mouse0');
          const ball = `${g.at}:${g.stroke}`;
          const ready =
            g.phase === 'serve-you'
              ? g['t'] > 0.8 && g['placed']
              : g.phase === 'to-you' &&
                g['t'] > (g['meet']?.time ?? Infinity) - g.sport.ahead;
          if (ready && done.get(who) !== ball) {
            done.set(who, ball);
            input.down('Mouse0');
          }
          input.frame(0, 1 / 60, { yaw: 0, pitch: 0 });
          return;
        }
        const { beat } = g.round;
        g['held'].mouse = beat.kind === 'hold' && beat.t > 0.3;
        if (beat.kind === 'push' && !beat.hit && beat.t >= beat.at) g.push();
      };
      const ids = ['p1', 'p2', 'watcher'];
      const [W, H] = [480, 270];
      const sheet = document.createElement('canvas');
      const rows = 9;
      sheet.width = W * 3;
      sheet.height = H * rows;
      const pen = sheet.getContext('2d')!;
      const { renderer, camera } = real;
      let root = real.scene as unknown as Parameters<
        NonNullable<typeof renderer>['render']
      >[0];
      while (root.parent) root = root.parent;
      const words: string[] = [];
      let row = 0,
        wait = 0;
      const [first] = room.list;
      const shoot = () => {
        const g = first!.game;
        const on =
          row > 0 ||
          ('flight' in g ? g.stroke >= 2 : g.phase === 'play' && g['t'] > 2);
        wait -= 1;
        if (!on || wait > 0) return false;
        wait = 'flight' in g ? 9 : 14;
        real.scene.visible = false;
        ids.forEach((who, k) => {
          for (const x of ids) groups[x]!.visible = x === who;
          const mine = cameras[who]!;
          mine.updateMatrixWorld();
          camera.position.copy(mine.position);
          camera.quaternion.copy(mine.quaternion);
          const [lens, from] = [camera, mine] as unknown as {
            fov: number;
            updateProjectionMatrix: () => void;
          }[];
          lens!.fov = from!.fov;
          lens!.updateProjectionMatrix();
          renderer!.render(root, camera);
          pen.drawImage(renderer!.domElement, k * W, row * H, W, H);
        });
        for (const x of ids) groups[x]!.visible = false;
        real.scene.visible = true;
        words.push(
          `${room.now().toFixed(2)} ${'flight' in g ? `${g.phase} ${g.at}:${g.stroke}` : `${g.phase} ${g.round.beat.kind}`}`,
        );
        row += 1;
        return row >= rows;
      };
      // In small pieces: figures and clothes can only arrive in between.
      while (row < rows && room.now() < 90) {
        room.run(0.5, play, shoot);
        await new Promise((go) => setTimeout(go, row ? 0 : 60));
      }
      const huds = [...room.list, eye]
        .map((s) => s.game.hud())
        .map((h) => JSON.stringify(h).slice(0, 700));
      const { info } = renderer!;
      return {
        url: sheet.toDataURL('image/jpeg', 0.8),
        words,
        huds,
        draws: info.render.calls,
        id,
      };
    }, id);
    writeFileSync(
      `${SHOTS}/${id}-screens.jpg`,
      Buffer.from(sheet.url.split(',')[1]!, 'base64'),
    );
    console.log(
      id,
      sheet.draws,
      sheet.words.join(' | '),
      '\n',
      sheet.huds.join('\n'),
    );
    expect(sheet.words.length).toBe(9);
    await page.evaluate(() => {
      const w = window as unknown as Record<string, unknown> & Side;
      const trio = w.__trio as {
        room: { list: Seen[] };
        groups: Record<string, { removeFromParent: () => void }>;
      };
      for (const s of trio.room.list) s.game.dispose();
      for (const g of Object.values(trio.groups)) g.removeFromParent();
      w.__side.getState().endSolo();
    });
    await expect.poll(() => stateOf(page), { timeout: 20_000 }).toBe('');
  }
  expect(errors).toEqual([]);
  await context.close();
});
