import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { DrawnPerson } from '../src/state/acts-store';
import { goToPlace, startNewGame } from './helpers';

// Greetings, laughter and livelier talk among the people of the crowd
// (docs/ACTS.md, pack `social`). The pictures go to test-results/.

test.use({ viewport: { width: 1000, height: 560 } });

/** Modules of the running game (development server). */
const MODULES = {
  acts: '/src/state/acts-store.ts',
  camera: '/src/dev/room-start.ts',
  player: '/src/state/player-store.ts',
  tasks: '/src/state/task-store.ts',
  clock: '/src/state/clock-store.ts',
};
const picture = (name: string) => `test-results/social-${name}.png`;
const everybody = (page: Page) => page.evaluate(() => window.__acts!.people());

async function setTime(page: Page, time: string) {
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption('Mon');
  await panel.getByLabel('Time', { exact: true }).fill(time);
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
}

/** Two who stand an arm's length apart, of the same sex. */
async function findPair(page: Page): Promise<[DrawnPerson, DrawnPerson]> {
  let pair: [DrawnPerson, DrawnPerson] | undefined;
  await expect
    .poll(
      async () => {
        const all = (await everybody(page)).filter((p) => p.state === 'idle');
        for (const a of all)
          for (const b of all) {
            const [dx, dz] = [
              b.position[0] - a.position[0],
              b.position[2] - a.position[2],
            ];
            const d = Math.hypot(dx, dz);
            if (a !== b && a.body === b.body && d > 0.7 && d < 1.2)
              pair ??= [a, b];
          }
        return pair !== undefined;
      },
      { timeout: 40_000 },
    )
    .toBe(true);
  return pair!;
}

/** Look at a place from here; the player stands behind the camera. */
const lookFrom = (page: Page, eye: number[], look: number[], fov: number) =>
  page.evaluate(
    async ([url, playerUrl, shot]) => {
      const { useRoomShot } = await import(/* @vite-ignore */ url);
      const { usePlayerStore } = await import(/* @vite-ignore */ playerUrl);
      useRoomShot.setState({ shot });
      const [x, y, z] = shot.eye as [number, number, number];
      usePlayerStore
        .getState()
        .requestTeleport({ position: [x, y - 1.6, z], yaw: 0 });
    },
    [MODULES.camera, MODULES.player, { eye, look, fov, solo: false }] as const,
  );

test('Social: people greet, laugh and talk; the one spoken to answers the salam', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page, { graphics: 'medium' });
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 30_000,
  });
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await setTime(page, '12:40');
  await goToPlace(page, 'area:new-cafe');
  const [a, b] = await findPair(page);
  // Nobody goes home while the pictures are taken.
  await page.evaluate(async (url) => {
    const { gameClock } = await import(/* @vite-ignore */ url);
    gameClock.paused = true;
  }, MODULES.clock);

  const mid = [0, 1, 2].map((i) => (a.position[i]! + b.position[i]!) / 2);
  const [dx, dz] = [
    b.position[0] - a.position[0],
    b.position[2] - a.position[2],
  ];
  const long = Math.hypot(dx, dz);
  const away = 2.6;
  // From whichever side nobody else stands in the way.
  const others = (await everybody(page)).filter(
    (p) => p.id !== a.id && p.id !== b.id,
  );
  const eyes = [1, -1].map((s) => [
    mid[0]! + (s * dz * away) / long,
    mid[1]! + 1.5,
    mid[2]! - (s * dx * away) / long,
  ]);
  const room = (eye: number[]) =>
    Math.min(
      ...others.map((p) =>
        Math.min(
          Math.hypot(p.position[0] - eye[0]!, p.position[2] - eye[2]!),
          2 *
            Math.hypot(
              p.position[0] - (eye[0]! + mid[0]!) / 2,
              p.position[2] - (eye[2]! + mid[2]!) / 2,
            ),
        ),
      ),
    );
  eyes.sort((p, q) => room(q) - room(p));
  await lookFrom(page, eyes[0]!, [mid[0]!, mid[1]! + 1, mid[2]!], 45);
  await page.addStyleTag({
    content:
      'main > :not(:first-child):not(canvas), .hud, .dev-overlay { opacity: 0 !important }',
  });

  /** Both do this; the picture shows the given second of it. */
  const together = async (name: string, at: number, other = name) => {
    await page.evaluate(
      ([one, two, first, second]) => {
        const yaw = (p: readonly number[], q: readonly number[]) =>
          Math.atan2(p[0]! - q[0]!, p[2]! - q[2]!);
        window.__acts!.force(one.id, {
          act: first,
          with: two.id,
          yaw: yaw(one.position, two.position),
          in: 1.2,
        });
        window.__acts!.force(two.id, {
          act: second,
          with: one.id,
          yaw: yaw(two.position, one.position),
          in: 1.2,
        });
      },
      [a, b, `social.${name}`, `social.${other}`] as const,
    );
    await page.waitForFunction(
      ([id, act]) =>
        window.__acts!.people().find((p) => p.id === id)?.act === act,
      [a.id, `social.${name}`] as const,
      { timeout: 20_000 },
    );
    await page.waitForTimeout(at * 1000);
    await page.screenshot({ path: picture(name) });
  };
  await together('waveNear', 0.9);
  await together('waveFar', 1.2);
  await together('heart', 1.1);
  await together('nod', 0.5);
  await together('shake', 1.3);
  await together('shakeWarm', 1.8);
  await together('clap', 1.6);
  await together('giggle', 0.8);
  await together('laughHand', 1.2);
  await together('belly', 1.5, 'giggle');
  await together('slap', 1.1, 'belly');
  await together('explain', 2.5, 'listen');
  await together('explainOne', 2.5, 'folded');
  await together('point', 1.6, 'listen');
  await page.evaluate(() => window.__acts!.release());

  // Left to themselves they do something of it, and no man shakes hands with a woman.
  await page.evaluate(async (url) => {
    const { useRoomShot } = await import(/* @vite-ignore */ url);
    useRoomShot.setState({ shot: undefined });
  }, MODULES.camera);
  const seen = new Map<string, Set<string>>();
  for (let i = 0; i < 60; i += 1) {
    const all = await everybody(page);
    for (const p of all) {
      if (!p.act?.startsWith('social.')) continue;
      seen.set(p.act, (seen.get(p.act) ?? new Set()).add(p.id));
      if (!/shake|clap/.test(p.act)) continue;
      const near = all.filter(
        (q) =>
          q.id !== p.id &&
          q.act === p.act &&
          Math.hypot(
            q.position[0] - p.position[0],
            q.position[2] - p.position[2],
          ) < 1.35,
      );
      expect(near.some((q) => q.body === p.body) || !near.length).toBe(true);
    }
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: picture('crowd') });
  const counts = [...seen].map(([act, who]) => `${act} ${who.size}`).join(', ');
  test
    .info()
    .annotations.push({ type: 'left alone, 30 s', description: counts });
  console.log(`left alone, 30 s: ${counts}`);
  console.log(`fps ${await page.getByTestId('fps').textContent()}`);
  expect(seen.size).toBeGreaterThan(1);

  // At the counter of the cafe the one behind it answers the salam.
  const counter = await page.evaluate(async (url) => {
    const { taskData } = await import(/* @vite-ignore */ url);
    return (
      taskData().fixtures as { id: string; kind: string; spaceId?: string }[]
    ).find((f) => f.kind === 'counter' && f.spaceId === 'F-G-CAFE')!.id;
  }, MODULES.tasks);
  await goToPlace(page, `fixture:${counter}`);
  await page.waitForTimeout(1500);
  const near = (await everybody(page)).filter((p) => p.distance < 2.8);
  await page.evaluate(
    async ([url, id]) => {
      const { useTaskStore } = await import(/* @vite-ignore */ url);
      useTaskStore.getState().openDialogue('order', id, {}, false);
    },
    [MODULES.tasks, 'Cafe counter'] as const,
  );
  console.log(
    `at the counter: ${near.map((p) => `${p.id} ${p.state} ${p.distance.toFixed(1)}`).join(', ')}`,
  );
  // Not a customer who waits in the queue.
  if (near.some((p) => p.id.startsWith('cafe-') && p.state === 'idle'))
    await page.waitForFunction(
      () =>
        window
          .__acts!.people()
          .some(
            (p) =>
              p.id.startsWith('cafe-') &&
              (p.act === 'social.heart' || p.act === 'social.nod'),
          ),
      null,
      { timeout: 10_000 },
    );
  await page.waitForTimeout(700);
  await page.screenshot({ path: picture('answer') });
  expect(errors).toEqual([]);
});
