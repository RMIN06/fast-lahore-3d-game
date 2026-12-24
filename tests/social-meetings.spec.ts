import { expect, test } from '@playwright/test';
import { startNewGame } from './helpers';

// In the break friends shake hands near the player without being asked to: Monday
// 09:48 on Lahore time, on the central lawns. The picture goes to test-results/.

test.use({ viewport: { width: 1000, height: 560 } });

const MODULES = {
  camera: '/src/dev/room-start.ts',
  player: '/src/state/player-store.ts',
  clock: '/src/state/clock-store.ts',
};
/** Monday 21 December 2026, 09:46 in Lahore. */
const BREAK = Date.UTC(2026, 11, 21, 4, 46);
const LAWNS = [32, 0, 94] as const;

test('Social: a handshake that nobody forced, within some minutes of a break', async ({
  page,
}) => {
  test.setTimeout(420_000);
  await startNewGame(page, { graphics: 'medium' });
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 60_000,
  });
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.evaluate(
    async ([clockUrl, playerUrl, start, [x, y, z]]) => {
      const clock = await import(/* @vite-ignore */ clockUrl);
      const { usePlayerStore } = await import(/* @vite-ignore */ playerUrl);
      const begun = Date.now();
      clock.gameClock.now = () => start + Date.now() - begun;
      clock.useClockStore.getState().setLive(true);
      usePlayerStore
        .getState()
        .requestTeleport({ position: [x, y, z], yaw: 0 });
    },
    [MODULES.clock, MODULES.player, BREAK, LAWNS] as const,
  );
  await page.addStyleTag({
    content:
      'main > :not(:first-child):not(canvas), .hud, .dev-overlay { opacity: 0 !important }',
  });
  // Those who stand there when the time is set greet at once: wait that out.
  await page.waitForTimeout(25_000);
  const waited = Date.now();
  const seen = await page.evaluate(
    async ([cameraUrl]) => {
      const { useRoomShot } = await import(/* @vite-ignore */ cameraUrl);
      const HANDS = /^social\.(shake|shakeWarm|clap)$/;
      for (let k = 0; k < 2400; k += 1) {
        const all = window.__acts!.people();
        const pair = all.filter(
          (p) => HANDS.test(p.act ?? '') && p.distance < 25,
        );
        for (const a of pair) {
          const b = pair.find(
            (p) =>
              p !== a &&
              Math.hypot(
                p.position[0] - a.position[0],
                p.position[2] - a.position[2],
              ) < 1.4,
          );
          if (!b) continue;
          const mid = [0, 1, 2].map(
            (i) => (a.position[i]! + b.position[i]!) / 2,
          );
          const dx = b.position[0] - a.position[0];
          const dz = b.position[2] - a.position[2];
          const long = Math.hypot(dx, dz);
          // From the side where nobody stands in the way.
          const eyes = [1, -1].map((s) => [
            mid[0]! + (s * dz * 2.6) / long,
            mid[1]! + 1.5,
            mid[2]! - (s * dx * 2.6) / long,
          ]);
          const room = (eye: number[]) =>
            Math.min(
              ...all
                .filter((p) => p !== a && p !== b)
                .map((p) =>
                  Math.hypot(
                    p.position[0] - (eye[0]! + mid[0]!) / 2,
                    p.position[2] - (eye[2]! + mid[2]!) / 2,
                  ),
                ),
            );
          eyes.sort((p, q) => room(q) - room(p));
          useRoomShot.setState({
            shot: {
              eye: eyes[0],
              look: [mid[0], mid[1]! + 1.05, mid[2]],
              fov: 45,
              solo: false,
            },
          });
          return { act: a.act, a: a.body, b: b.body, far: a.distance };
        }
        await new Promise((done) => setTimeout(done, 100));
      }
      return undefined;
    },
    [MODULES.camera] as const,
  );
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/social-unforced-handshake.png' });
  console.log(
    `after ${Math.round((Date.now() - waited) / 1000)} s`,
    JSON.stringify(seen),
  );
  expect(seen).toBeDefined();
  expect(seen!.a).toBe(seen!.b);
});
