import { afterEach, expect, test } from 'vitest';
import { bareContext } from '../minigames/board/testing';
import { Pause } from '../minigames/sports/pause';
import { AudioEngine } from '../world/audio-engine';
import { PAUSING, useAppStore } from './app-store';
import type { Overlay } from './app-store';
import { gameWaits } from './game-waits';
import { useMiniGameStore } from './minigame-store';

const HUD = { score: '', status: '', help: '' };
afterEach(() => {
  useAppStore.setState({ overlay: null });
  useMiniGameStore.setState({ menu: false, hud: HUD });
});

test('a game stands still behind the pause menu and every page of it', () => {
  for (const page of [
    'pause',
    'settings',
    'controls',
    'wasted',
    'accident',
  ] as const) {
    expect(PAUSING).toContain(page);
    useAppStore.setState({ overlay: page });
    expect(gameWaits(), page).toBe(true);
  }
  const goesOn: Overlay[] = [null, 'phone', 'map', 'time', 'dialogue'];
  for (const overlay of goesOn) {
    useAppStore.setState({ overlay });
    expect(gameWaits(), String(overlay)).toBe(false);
  }
});

test('the Esc menu of a game and the pause of a match count too', () => {
  useMiniGameStore.setState({ menu: true });
  expect(gameWaits()).toBe(true);
  useMiniGameStore.setState({ menu: false });
  expect(gameWaits()).toBe(false);
  const pause = new Pause(bareContext());
  pause.show();
  useMiniGameStore.setState({ hud: pause.hud('1 : 0', '')! });
  expect(gameWaits()).toBe(true);
  // A question in the middle of a game is no pause.
  useMiniGameStore.setState({
    hud: { ...HUD, question: { text: '', options: [], menu: 'It runs!' } },
  });
  expect(gameWaits()).toBe(false);
});

/** Counts nothing and plays nothing: every node is a volume that can be read. */
function desk() {
  const node = (): object => {
    const params = new Map<string, unknown>();
    const self: object = new Proxy(
      {},
      {
        get: (_, key: string) => {
          if (key === 'connect') return (next: object) => next;
          if (!params.has(key)) {
            const p = {
              value: 0,
              setTargetAtTime: (v: number) => void (p.value = v),
            };
            params.set(key, p);
          }
          return params.get(key);
        },
        set: () => true,
      },
    );
    return self;
  };
  return new Proxy(
    { currentTime: 0, sampleRate: 48000 },
    { get: (o, key) => (key in o ? o[key as 'currentTime'] : node) },
  ) as unknown as BaseAudioContext;
}

test('held: effects and voices are silent, the rest is as before', () => {
  const engine = new AudioEngine();
  engine.attach(desk(), { want: () => {}, dispose: () => {} } as never);
  const level = (bus: 'ambience' | 'effects' | 'steps' | 'ui') => {
    const { volume, send } = engine['buses']![bus];
    return [volume.gain.value, send.gain.value];
  };
  const volumes = { master: 1, ambience: 1, effects: 0.5, steps: 1, ui: 1 };
  // Before the volumes are known nothing is set to a wrong one.
  engine.setHeld(true);
  engine.setHeld(false);
  engine.setVolumes(volumes);
  const open = level('effects'),
    others = [level('ambience'), level('steps'), level('ui')];
  expect(open[0]).toBeGreaterThan(0);
  engine.setHeld(true);
  expect(level('effects')).toEqual([0, 0]);
  expect([level('ambience'), level('steps'), level('ui')]).toEqual(others);
  // The slider in the settings, moved meanwhile, counts afterwards.
  engine.setVolumes({ ...volumes, effects: 1 });
  expect(level('effects')).toEqual([0, 0]);
  engine.setHeld(false);
  expect(level('effects')[0]).toBeCloseTo(open[0]! * 2);
});
