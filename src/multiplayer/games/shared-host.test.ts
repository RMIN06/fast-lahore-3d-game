import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { physicsRef, useMiniGameStore } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { bestOf, noteBest } from '../../minigames/world/best';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { SharedContext } from '../contract';
import type { Match } from '../protocol';
import { ears, firstSettings, useSideStore } from '../side';
import { useRoomStore } from '../store';
import { Host } from './SharedGameHost';

// What runs on this computer when matches come, end, and are watched. The game
// itself is an empty one.

const started: SharedContext[] = [];
vi.mock('./index', () => ({
  titleOf: () => 'Cricket',
  SHARED_GAMES: [
    {
      id: 'cricket',
      modes: ['match'],
      sides: 'two',
      alone: true,
      start: (ctx: SharedContext) => {
        started.push(ctx);
        return {
          freeMovement: false,
          ownsCamera: true,
          update: () => undefined,
          hud: () => ({}),
          result: () => undefined,
          dispose: () => undefined,
        };
      },
    },
  ],
}));
/** A ground of 20 m; two places beside it. */
const places = vi.hoisted(() => [
  { position: [12, 0, 0], yaw: 1 },
  { position: [12, 0, 1], yaw: 1 },
]);
vi.mock('./beside', () => ({
  ground: () => ({
    venue: { id: 'ground' },
    places,
    on: ([x]: number[]) => Math.abs(x!) < 10,
  }),
  placeBeside: (_: unknown, i: number) => places[i],
}));
vi.mock('../../state/minigame-store', async (load) => ({
  ...(await load<object>()),
  venueHere: () => ({ venue: { id: 'ground' }, why: '' }),
  gameSpotsHere: () => [],
}));
vi.mock('../../state/task-store', async (load) => ({
  ...(await load<object>()),
  taskData: () => ({ fixtures: [] }),
}));

const peer = (id: string) => ({
  id,
  name: id,
  look: DEFAULT_AVATAR,
  away: false,
});
const match = (id: number, a: string, b: string): Match => ({
  id,
  game: 'cricket',
  mode: 'match',
  sides: 'two',
  seed: 1,
  teams: [[{ id: a }], [{ id: b }]],
  captains: [a, b],
  host: a,
});
const settings = (id: number) =>
  useSideStore.setState({ settings: { id, s: firstSettings('cricket') } });
let host: Host;
const frames = () => {
  for (let i = 0; i < 3; i += 1) host.frame(0.016);
};
/** As MiniGameHost answers Esc. */
const esc = () => {
  useMiniGameStore.setState({ active: undefined, hud: undefined });
  frames();
};
/** Where this player stands; a game that has started may say so, too. */
let feet: number[] = [12, 0, 0];
/** Until the picture is light again. */
const later = (ms = 700) => {
  vi.advanceTimersByTime(ms);
  const { teleport } = usePlayerStore.getState();
  if (teleport) feet = teleport.position;
  usePlayerStore.setState({ teleport: undefined });
};
const plays = () => Boolean(useMiniGameStore.getState().active);

beforeEach(async () => {
  started.length = 0;
  feet = [12, 0, 0];
  physicsRef.current = {
    R: undefined as never,
    world: undefined as never,
    player: { feet: () => feet, yaw: () => 0 } as never,
  };
  useRoomStore.setState({
    status: 'in',
    you: 'p1',
    leader: 'p2',
    peers: [peer('p2'), peer('p3'), peer('p4')],
  });
  host = new Host(new PerspectiveCamera(), undefined as never);
  await import('./beside');
});
afterEach(() => {
  vi.useRealTimers();
  host.dispose();
  useRoomStore.getState().leave();
  useMiniGameStore.setState({ active: undefined, last: undefined });
  physicsRef.current = undefined as never;
});

it('whoever leaves a match can watch it, stop, and watch it again', () => {
  settings(1);
  useRoomStore.setState({ match: match(1, 'p1', 'p2') });
  frames();
  expect(plays()).toBe(true);
  esc();
  expect(plays()).toBe(false);
  // The server has let him go, the others play on.
  useRoomStore.setState({ match: match(1, 'p3', 'p2') });
  frames();
  expect(plays()).toBe(false);

  for (const time of [2, 3]) {
    useSideStore.getState().watch('room');
    frames();
    expect(plays()).toBe(true);
    expect(started).toHaveLength(time);
    expect(started.at(-1)!.watching).toBe(true);
    esc();
    expect(useSideStore.getState().watching).toBeUndefined();
    expect(plays()).toBe(false);
  }
});

it('a match that was left does not begin again before the server has heard it', () => {
  settings(1);
  useRoomStore.setState({ match: match(1, 'p1', 'p2') });
  frames();
  esc();
  frames();
  expect(started).toHaveLength(1);
});

it('the first match of the next room begins, although it has the same number', () => {
  settings(1);
  useRoomStore.setState({ match: match(1, 'p1', 'p2') });
  frames();
  esc();
  useRoomStore.getState().leave();
  frames();
  useRoomStore.setState({ status: 'in', you: 'p1', peers: [peer('p2')] });
  settings(1);
  useRoomStore.setState({ match: match(1, 'p1', 'p2') });
  frames();
  expect(started).toHaveLength(2);
  expect(plays()).toBe(true);
});

describe('beside the ground', () => {
  beforeEach(() => void vi.useFakeTimers());

  it('whoever watches is brought to the bench first, and the game does not move him', () => {
    feet = [0, 0, 0];
    settings(1);
    useRoomStore.setState({ match: match(1, 'p3', 'p2') });
    useSideStore.getState().watch('room');
    frames();
    expect(plays()).toBe(false);
    later();
    // p1 and p4 do not play: he is the first of them.
    expect(feet).toEqual([12, 0, 0]);
    frames();
    expect(plays()).toBe(true);
    const { player } = started.at(-1)!;
    player.teleport([1, 0, 1]);
    player.setYaw(2);
    expect(player.feet()).toEqual([1, 0, 1]);
    expect(player.yaw()).toBe(2);
    expect(feet).toEqual([12, 0, 0]);
    // Afterwards he stays where he is.
    esc();
    later();
    expect(feet).toEqual([12, 0, 0]);
  });

  it('whoever stands on the ground when a match begins, or walks onto it, is put beside it', () => {
    feet = [3, 0, 0];
    frames();
    later();
    expect(feet).toEqual([3, 0, 0]);
    useRoomStore.setState({ match: match(1, 'p3', 'p2') });
    frames();
    later();
    expect(feet).toEqual([12, 0, 0]);
    expect(plays()).toBe(false);
    feet = [-5, 0, 0];
    frames();
    later();
    expect(feet).toEqual([12, 0, 0]);
  });

  it('nobody moves those who play', () => {
    feet = [3, 0, 0];
    settings(1);
    useRoomStore.setState({ match: match(1, 'p1', 'p2') });
    frames();
    later();
    frames();
    expect(feet).toEqual([3, 0, 0]);
  });
});

it('two who watch do not stand in one another, nor in a player', async () => {
  const numbers = [];
  for (const you of ['p3', 'p4']) {
    const h = new Host(new PerspectiveCamera(), undefined as never);
    await import('./beside');
    useMiniGameStore.setState({ active: undefined });
    useRoomStore.setState({
      you,
      peers: ['p1', 'p2', 'p3', 'p4'].filter((p) => p !== you).map(peer),
      match: match(1, 'p1', 'p2'),
    });
    settings(1);
    useSideStore.getState().watch('room');
    h.frame(0.016);
    h.frame(0.016);
    const { place } = h as unknown as { place: number };
    h.dispose();
    numbers.push(place);
  }
  expect(numbers).toEqual([2, 3]);
});

it('an event of a watched game is only believed from the one who shows it', () => {
  const heard: unknown[] = [];
  const play = (from: string, m: number, e: unknown) =>
    host.hearNote(from, { k: 'play', m, from: 'p2', e });
  settings(1);
  useRoomStore.setState({ match: match(1, 'p2', 'p3') });
  useSideStore.getState().watch('room');
  frames();
  started.at(-1)!.onEvent((from, e) => heard.push([from, e]));
  play('p4', 1, 'false');
  play('p3', 1, 'false');
  play('p2', 1, 'true');
  expect(heard).toEqual([['p2', 'true']]);
  useSideStore.getState().stopWatching();
  frames();

  heard.length = 0;
  useRoomStore.setState({ match: undefined });
  const solo = {
    match: match(-5, 'p2', 'p2'),
    settings: firstSettings('cricket'),
    heard: Date.now(),
  };
  useSideStore.setState({ solos: { p2: solo } });
  useSideStore.getState().watch('p2');
  frames();
  started.at(-1)!.onEvent((from, e) => heard.push([from, e]));
  play('p3', -5, 'false');
  play('p2', -5, 'true');
  expect(heard).toEqual([['p2', 'true']]);
});

it('the names of the teams are the plain ones when their writer is muted', () => {
  const s = { rows: {}, names: ['Rude', 'L231234'] as [string, string] };
  useRoomStore.setState({ match: match(1, 'p2', 'p1') });
  host.hear('p2', { k: '~set', s });
  frames();
  expect(started.at(-1)!.teamNames).toEqual(['Rude', 'Team B']);
  ears.muted = (id) => id === 'p2';
  expect(started.at(-1)!.teamNames).toEqual(['Team A', 'Team B']);
  ears.muted = () => false;
});

it('says why a game ended when the room is gone, and when it was ended for all', () => {
  const told = () => useMiniGameStore.getState().last?.summary;
  useSideStore.getState().playSolo('cricket', 'match');
  frames();
  expect(plays()).toBe(true);
  useRoomStore.getState().leave();
  frames();
  expect(plays()).toBe(false);
  expect(told()).toBe('You are no longer in the room, so the game ended.');

  useRoomStore.setState({ status: 'in', you: 'p1', peers: [peer('p2')] });
  settings(1);
  useRoomStore.setState({ match: match(1, 'p1', 'p2') });
  frames();
  useRoomStore.setState({ match: undefined });
  frames();
  expect(told()).toBe('The game is over for everybody.');
});

it('best results of a match with friends are not kept, and the own ones are back after it', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  try {
    noteBest('kites:day', 100);
    settings(1);
    useRoomStore.setState({ match: match(1, 'p1', 'p2') });
    frames();
    expect(plays()).toBe(true);
    expect(bestOf('kites:day')).toBeUndefined();
    noteBest('kites:day', 900);
    esc();
    expect(bestOf('kites:day')).toBe(100);
  } finally {
    vi.unstubAllGlobals();
  }
});
