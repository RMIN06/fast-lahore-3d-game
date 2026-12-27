import { beforeEach, expect, test, vi } from 'vitest';
import type { SaveStorage } from '../systems/save';

// Who is a new student is decided when the page opens, so every case loads the
// stores again with what the browser has kept.

const PROFILE = {
  rollNumber: '23L-1234',
  departmentId: 'cs',
  avatar: {
    body: 'male',
    skinTone: '#d9a47c',
    hair: 'short',
    outfitColor: '#3a6ea5',
  },
} as const;
const SETTINGS = 'fast-lahore.settings.v1',
  SAVE = 'fast-lahore.save.v2',
  KEPT = 'fast-lahore.keep.first-steps.v1';
const saved = (clock?: string) =>
  JSON.stringify({
    version: 2,
    profile: PROFILE,
    position: { x: 0, y: 0, z: 0, yaw: 0 },
    time: { day: 2, minutes: 900 },
    settings: { graphics: 'low', volume: 0.5, ...(clock ? { clock } : {}) },
    savedAt: '2026-12-20T10:00:00.000Z',
  });

async function visit(kept: Record<string, string> = {}) {
  const map = new Map(Object.entries(kept));
  const storage: SaveStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
  vi.stubGlobal('window', { localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  const { useAppStore } = await import('./app-store');
  const { useFirstStepsStore } = await import('./first-steps-store');
  const { gameClock } = await import('./clock-store');
  const { departmentSpawn } = await import('../systems/campus-geometry');
  const { loadedCampus } = await import('./../world/campus');
  return {
    map,
    app: useAppStore.getState,
    steps: useFirstStepsStore.getState,
    gameClock,
    door: departmentSpawn(loadedCampus.campus, 'cs').yaw,
  };
}
beforeEach(() => vi.unstubAllGlobals());

test('a new student begins by day, looks at the people and has a goal', async () => {
  const { app, steps, gameClock, door, map } = await visit();
  expect(app().settings.clock).toBe('fast');
  app().expectGame();
  expect(gameClock.label()).toContain('11:04');
  app().startNewGame({ ...PROFILE });
  expect(steps().step).toBe('walk');
  expect(gameClock.live).toBe(false);
  expect(gameClock.label()).toContain('11:04');
  expect(app().spawn!.yaw).toBeCloseTo(door + Math.PI);
  steps().see({ phone: true });
  expect(steps().step).toBe('done');
  expect(map.get(KEPT)).toBe('{"done":true}');
  // It comes once: the next game is like every game before.
  app().startNewGame({ ...PROFILE });
  expect(steps().step).toBe('done');
  expect(gameClock.label()).toContain('08:30');
  expect(app().spawn!.yaw).toBeCloseTo(door);
});

test('a new student who wants Lahore time gets it', async () => {
  const { app, steps, gameClock } = await visit();
  app().setSettings({ clock: 'lahore' });
  app().startNewGame({ ...PROFILE });
  expect(gameClock.live).toBe(true);
  expect(steps().step).toBe('walk');
});

test('stored settings: nothing is new, and no clock still means Lahore time', async () => {
  const { app, steps, gameClock, door } = await visit({
    [SETTINGS]: JSON.stringify({ graphics: 'low', volume: 0.5 }),
  });
  expect(app().settings.clock).toBe('lahore');
  app().setSettings({ clock: 'fast' });
  app().startNewGame({ ...PROFILE });
  expect(steps().step).toBe('done');
  expect(steps().ran).toBe(false);
  expect(gameClock.label()).toContain('08:30');
  expect(app().spawn!.yaw).toBeCloseTo(door);
});

test.each([
  [undefined, true],
  ['lahore', true],
  ['fast', false],
])('a save with the clock %s goes on as it was', async (clock, live) => {
  const { app, steps, gameClock } = await visit({ [SAVE]: saved(clock) });
  expect(app().settings.clock).toBe(clock ?? 'lahore');
  expect(app().continueGame()).toBe(true);
  expect(steps().step).toBe('done');
  expect(gameClock.live).toBe(live);
  if (!live) expect(gameClock.label()).toContain('Wed 15:00');
});

test('Continue in the middle of the first steps shows nothing of them', async () => {
  const { app, steps } = await visit();
  app().startNewGame({ ...PROFILE });
  app().exitToTitle();
  expect(app().continueGame()).toBe(true);
  expect(steps().step).toBe('done');
});
