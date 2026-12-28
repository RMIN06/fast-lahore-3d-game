import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { PoseState } from '../src/multiplayer/protocol';
import { OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import { startNewGame, teleport } from './helpers';

// How friends look in everything they can do. One page is enough: the friends
// are invented here and their news comes in where the room server's would.

type Vec3 = [number, number, number];
interface Move {
  /** Goes to and fro between these; the same place twice stands still. */
  from: Vec3;
  to: Vec3;
  yaw: number;
  state: PoseState;
  /** Does it for a moment, and again (kick, swing, jump). */
  once?: number;
}
declare global {
  interface Window {
    __moves: Record<string, Move>;
  }
}

const SHOTS = '.superpowers/shots';
test.use({ viewport: { width: 960, height: 540 } });

/** A room without a server; you are p5. */
const room = (page: Page) =>
  page.evaluate(async () => {
    const at = (file: string) => import(/* @vite-ignore */ file);
    const { gameClock } = await at('/src/state/clock-store.ts');
    const since = Date.now();
    // A Sunday morning: daylight and hardly anybody else.
    gameClock.now = () => Date.UTC(2026, 2, 15, 5) + Date.now() - since;
    await at('/src/multiplayer/store.ts');
    const { POSE_STATES, SAMPLE_MS } = await at('/src/multiplayer/protocol.ts');
    const { store, wire } = window.__room!;
    window.__moves = {};
    wire.onMoves = (hear) => {
      const start = performance.now();
      const timer = setInterval(() => {
        const t = Math.floor(performance.now() - start);
        for (const [id, m] of Object.entries(window.__moves)) {
          const way = Math.hypot(...m.from.map((v, i) => m.to[i]! - v));
          // At walking pace, and back again.
          const round = way ? ((t / 1000) * 1.3) / way : 0;
          const k = 1 - Math.abs(1 - (round % 2));
          const beat = t % 1800;
          const on = !m.once || beat < m.once;
          const up =
            m.state === 'jump' && on
              ? 0.6 * Math.sin((Math.PI * beat) / m.once!)
              : 0;
          const p = m.from.map((v, i) => v + (m.to[i]! - v) * k);
          const yaw = m.yaw + (way && round % 2 > 1 ? Math.PI : 0);
          hear(id, [
            [
              t,
              p[0]!,
              p[1]! + up,
              p[2]!,
              Math.atan2(Math.sin(yaw), Math.cos(yaw)),
              POSE_STATES.indexOf(on ? m.state : 'idle'),
            ],
          ]);
        }
      }, SAMPLE_MS);
      return () => clearInterval(timer);
    };
    store.setState({ status: 'in', you: 'p5', leader: 'p5', size: 8 });
    const { useFriendsStore } = await at('/src/multiplayer/open.ts');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
  });

const show = (page: Page, moves: Record<string, Move>, away: string[] = []) =>
  page.evaluate(
    ([all, gone, skin, cloth]) => {
      window.__moves = all;
      window.__room!.store.setState({
        peers: Object.keys(all).map((id, i) => ({
          id,
          name: `Friend ${id.slice(1)}`,
          look: {
            body: i % 2 ? ('female' as const) : ('male' as const),
            skinTone: skin[i % skin.length]!,
            hair: i % 2 ? ('covered' as const) : ('short' as const),
            outfitColor: cloth[i % cloth.length]!,
          },
          away: gone.includes(id),
        })),
      });
    },
    [moves, away, SKIN_TONES, OUTFIT_COLORS] as const,
  );

const seen = async (page: Page, id: string) =>
  (await page.evaluate(() => window.__friends!())).find((f) => f.id === id);

const own = (page: Page) =>
  page.evaluate(async () => {
    const player = '/src/state/player-store.ts',
      task = '/src/state/task-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const { useTaskStore } = await import(/* @vite-ignore */ task);
    const { position, yaw } = usePlayerStore.getState();
    const { seated, notice } = useTaskStore.getState();
    return {
      position: position as Vec3,
      yaw: yaw as number,
      seated: seated?.id as string | undefined,
      notice: notice?.text as string | undefined,
    };
  });

const put = (page: Page, position: Vec3, yaw: number) =>
  page.evaluate(
    async ([at, to]) => {
      const store = '/src/state/player-store.ts';
      const { usePlayerStore } = await import(/* @vite-ignore */ store);
      usePlayerStore.getState().requestTeleport({ position: at, yaw: to });
    },
    [position, yaw] as const,
  );

test('friends pray, jump, kick, climb stairs and share no chair', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await startNewGame(page);
  await room(page);
  await teleport(page, 'gate:origin');
  const me = await own(page);
  const spot = (ahead: number, right: number): Vec3 => [
    me.position[0] - Math.sin(me.yaw) * ahead + Math.cos(me.yaw) * right,
    me.position[1],
    me.position[2] - Math.cos(me.yaw) * ahead - Math.sin(me.yaw) * right,
  ];
  const still = (right: number, state: PoseState, once?: number): Move => ({
    from: spot(5, right),
    to: spot(5, right),
    yaw: me.yaw + Math.PI - 0.6,
    state,
    ...(once ? { once } : {}),
  });
  await show(
    page,
    {
      p1: still(-3.4, 'pray'),
      p2: still(-2.3, 'jump', 700),
      p3: still(-1.1, 'kick', 700),
      p4: still(0.1, 'swing', 800),
      p6: still(1.3, 'idle'),
    },
    ['p6'],
  );
  await page.evaluate(async () => {
    const voice = '/src/multiplayer/voice/store.ts';
    const { useVoiceStore } = await import(/* @vite-ignore */ voice);
    useVoiceStore.setState({ speaking: { p4: true } });
  });
  const clips = { p1: 'Pray', p2: 'JumpAir', p3: 'Kick', p4: 'Swing' };
  for (const [id, clip] of Object.entries(clips))
    await expect
      .poll(async () => (await seen(page, id))?.clip, {
        timeout: 30_000,
        intervals: [80],
      })
      .toBe(clip);
  expect((await seen(page, 'p6'))?.sign).toMatchObject({ away: true });
  expect((await seen(page, 'p4'))?.sign).toMatchObject({ speaking: true });
  await page.waitForTimeout(1500);
  for (const id of ['p3', 'p4'] as const) {
    // The picture is taken in the middle of the movement.
    await page.waitForFunction(
      ([who, clip]) =>
        window.__friends!().find((f) => f.id === who)?.clip === clip,
      [id, clips[id]] as const,
      { polling: 'raf' },
    );
    await page.screenshot({ path: `${SHOTS}/bodies-${clips[id]}.png` });
  }

  // A shared match draws its own bodies.
  const hide = (on: boolean) =>
    page.evaluate(async (now) => {
      const file = '/src/multiplayer/scene/hidden.ts';
      const { hiddenFriends } = await import(/* @vite-ignore */ file);
      if (now) hiddenFriends.add('p3');
      else hiddenFriends.delete('p3');
    }, on);
  await hide(true);
  await expect.poll(async () => (await seen(page, 'p3'))?.visible).toBe(false);
  expect((await seen(page, 'p3'))?.sign).toBeUndefined();
  expect((await seen(page, 'p2'))?.visible).toBe(true);
  await hide(false);
  await expect.poll(async () => (await seen(page, 'p3'))?.visible).toBe(true);
  expect((await seen(page, 'p3'))?.sign).toBeDefined();

  // On the stairs: the feet follow the slope that carries the player as well.
  const stairs = await page.evaluate(async () => {
    const world = '/src/world/interiors.ts',
      data = '/src/world/campus.ts';
    const { campusPhysics } = await import(/* @vite-ignore */ world);
    const { loadedCampus } = await import(/* @vite-ignore */ data);
    const ramp = (
      campusPhysics(loadedCampus.campus).colliders as {
        id: string;
        center: Vec3;
        halfExtents: Vec3;
        rotationY: number;
        tiltZ: number;
      }[]
    ).find((c) => c.id.includes(':ramp:') && c.center[1] > 1)!;
    const { center, halfExtents, rotationY: a, tiltZ: tilt } = ramp;
    const at = (along: number): Vec3 => {
      const level = along * Math.cos(tilt) - halfExtents[1] * Math.sin(tilt);
      return [
        center[0] + Math.cos(a) * level,
        center[1] + along * Math.sin(tilt) + halfExtents[1] * Math.cos(tilt),
        center[2] - Math.sin(a) * level,
      ];
    };
    const half = halfExtents[0];
    return {
      low: at(-half),
      a: at(-half * 0.6),
      b: at(half * 0.4),
      mid: at(0),
    };
  });
  const up = Math.atan2(
    -(stairs.b[0] - stairs.a[0]),
    -(stairs.b[2] - stairs.a[2]),
  );
  // Where the game itself puts the feet on these stairs.
  await put(page, [stairs.mid[0], stairs.mid[1] + 0.1, stairs.mid[2]], up);
  await page.waitForTimeout(2500);
  const mine = await own(page);
  const rise =
    (stairs.b[1] - stairs.a[1]) /
    Math.hypot(stairs.b[0] - stairs.a[0], stairs.b[2] - stairs.a[2]);
  const height = ([x, , z]: readonly number[]) =>
    stairs.mid[1] -
    ((x! - stairs.mid[0]) * Math.sin(up) +
      (z! - stairs.mid[2]) * Math.cos(up)) *
      rise;
  expect(Math.abs(mine.position[1] - height(mine.position))).toBeLessThan(0.1);
  await put(
    page,
    [
      stairs.low[0] + Math.sin(up) * 1.6,
      stairs.low[1] + 0.05,
      stairs.low[2] + Math.cos(up) * 1.6,
    ],
    up,
  );
  await show(page, {
    p1: { from: stairs.a, to: stairs.b, yaw: up, state: 'walk' },
    p2: { from: stairs.mid, to: stairs.mid, yaw: up + 2.4, state: 'idle' },
  });
  await expect.poll(async () => (await seen(page, 'p1'))?.state).toBe('walk');
  await page.waitForTimeout(3000);
  for (let i = 0; i < 5; i += 1) {
    const f = (await seen(page, 'p1'))!;
    expect(Math.abs(f.position[1]! - height(f.position))).toBeLessThan(0.05);
    await page.waitForTimeout(200);
  }
  await page.screenshot({ path: `${SHOTS}/bodies-stairs.png` });

  // Both sat down on one chair at the same moment: the higher number gets up.
  const chair = await page.evaluate(async () => {
    const task = '/src/state/task-store.ts',
      player = '/src/state/player-store.ts';
    const { taskData, useTaskStore } = await import(/* @vite-ignore */ task);
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const seat = taskData().fixtures.find(
      (f: { label: string }) => f.label === 'Cafe table',
    );
    window.__room!.store.setState({ peers: [] });
    usePlayerStore
      .getState()
      .requestTeleport({ position: seat.position, yaw: seat.yaw });
    await new Promise((done) => setTimeout(done, 1000));
    useTaskStore.getState().setSeated(seat);
    return {
      id: seat.id as string,
      position: seat.position as Vec3,
      yaw: seat.yaw as number,
    };
  });
  const sits: Move = {
    from: chair.position,
    to: chair.position,
    yaw: chair.yaw,
    state: 'sit',
  };
  await show(page, { p9: sits });
  await expect.poll(async () => (await seen(page, 'p9'))?.state).toBe('sit');
  await page.waitForTimeout(500);
  expect((await own(page)).seated).toBe(chair.id);
  await show(page, { p1: sits });
  await expect.poll(async () => (await own(page)).seated).toBeUndefined();
  await page.waitForTimeout(500);
  const stood = await own(page);
  expect(stood.notice).toContain('Friend 1 sits here too');
  // Chairs do not block anybody, so the game leaves you beside your friend.
  expect(Math.abs(stood.position[1] - chair.position[1])).toBeLessThan(0.1);
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyS');
  await page.waitForTimeout(300);
  const gone = await own(page);
  expect(
    Math.hypot(
      gone.position[0] - chair.position[0],
      gone.position[2] - chair.position[2],
    ),
  ).toBeGreaterThan(0.4);
});

test('after a game with its own camera one looks as before, not up from the shoes', async ({
  page,
}) => {
  test.setTimeout(200_000);
  await startNewGame(page);
  await room(page);
  const view = () =>
    page.evaluate(async () => {
      const at = (file: string) => import(/* @vite-ignore */ file);
      const { driver } = await at('/src/driving/hook.ts');
      const { useMiniGameStore } = await at('/src/state/minigame-store.ts');
      const { active } = useMiniGameStore.getState();
      return {
        pitch: driver.rig.look().pitch as number,
        owns: Boolean(active?.ownsCamera),
        plays: Boolean(active),
      };
    });
  await page.evaluate(async () => {
    const at = (file: string) => import(/* @vite-ignore */ file);
    const { useGuideStore } = await at('/src/state/guide-store.ts');
    useGuideStore.getState().goNow('kites');
  });
  await page.waitForTimeout(2500);
  const before = (await view()).pitch;
  // The room would offer it to all: here it is the game for one.
  await page.evaluate(async () => {
    const at = (file: string) => import(/* @vite-ignore */ file);
    const { friendsFirst, useMiniGameStore } = await at(
      '/src/state/minigame-store.ts',
    );
    friendsFirst.current = undefined;
    useMiniGameStore.getState().start('kites', 'day');
  });
  await expect
    .poll(async () => (await view()).owns, { timeout: 60_000 })
    .toBe(true);
  // A minute of play: the mouse goes up and up.
  await page.evaluate(async () => {
    const path = '/src/driving/hook.ts';
    const { driver } = await import(/* @vite-ignore */ path);
    driver.rig.look().pitch = 1.4;
  });
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const path = '/src/state/minigame-store.ts';
    const { useMiniGameStore } = await import(/* @vite-ignore */ path);
    useMiniGameStore.getState().exit();
  });
  await expect.poll(async () => (await view()).plays).toBe(false);
  await expect.poll(async () => (await view()).pitch).toBeCloseTo(before, 1);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-a-game.png` });
});
