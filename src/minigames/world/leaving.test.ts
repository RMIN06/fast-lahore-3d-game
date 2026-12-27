import { readFileSync } from 'node:fs';
import { Fog, Group, PerspectiveCamera, Scene } from 'three';
import type { Object3D } from 'three';
import { importNavMesh, init } from 'recast-navigation';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import campusJson from '../../../data/campus.json';
import { useConductStore } from '../../state/conduct-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { walkMap } from '../../state/npc-store';
import { initRapier } from '../../systems/physics';
import type { Rapier } from '../../systems/physics';
import { loadedCampus } from '../../world/campus';
import { loadCampus } from '../../world/campus-loader';
import { createNpcSim } from '../../world/npc-world';
import { bareContext } from '../board/testing';
import { BombGame } from '../bombfblock/game';
import { BIG } from '../bombfblock/wreck/fall';
import type { MiniGameContext, Session, Vec3 } from '../types';
import * as fog from './fog/game';
import * as night from './night/game';
import * as rain from './rain/game';

// Leaving a game in the middle: nobody stands somewhere else afterwards, and
// nothing is lost that was not used.

/** The fall is worked out in a worker of the browser; here it is simply there. */
const fall = vi.hoisted(() => ({ failed: false, ready: true, share: 1 }));
vi.mock('../bombfblock/wreck/show', () => ({
  Show: class {
    root = new Group();
    film = { hits: [] };
    constructor(parent: Object3D) {
      parent.add(this.root);
    }
    get failed() {
      return fall.failed;
    }
    get ready() {
      return fall.ready;
    }
    get share() {
      return fall.share;
    }
    begin() {}
    set() {}
    dispose() {}
  },
}));

const before = { query: walkMap.query, campus: loadedCampus.campus };
let R: Rapier;
beforeAll(async () => {
  R = await initRapier();
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  walkMap.query = createNpcSim(navMesh, campus).query;
  loadedCampus.campus = campus;
});
afterAll(() => {
  walkMap.query = before.query;
  loadedCampus.campus = before.campus;
});

const HOME: Vec3 = [3, 0, -7],
  YAW = 1.25;
function walker() {
  const ctx = bareContext();
  const scene = new Scene();
  scene.fog = new Fog(0xffffff);
  scene.add(ctx.scene);
  let feet: Vec3 = [...HOME],
    yaw = YAW;
  return {
    ...ctx,
    R,
    world: new R.World({ x: 0, y: -9.81, z: 0 }),
    player: {
      ...ctx.player,
      feet: () => feet,
      yaw: () => yaw,
      teleport: (to: Vec3) => void (feet = [...to]),
      setYaw: (to: number) => void (yaw = to),
    },
  };
}
const far = (a: Vec3) => Math.hypot(a[0] - HOME[0], a[2] - HOME[2]);

describe('leaving before the end', () => {
  type Start = (ctx: MiniGameContext) => Session;
  const games: [string, Start][] = [
    ['Bomb F Block', (ctx) => new BombGame(ctx)],
    ['Rain dash', (ctx) => rain.start(ctx, '')],
    ['After dark', (ctx) => night.start(ctx)],
  ];
  test.each(games)('%s: one stands again where one was', (_, start) => {
    const ctx = walker();
    const game = start(ctx);
    expect(far(ctx.player.feet())).toBeGreaterThan(5);
    game.dispose();
    expect(ctx.player.feet()).toEqual(HOME);
    expect(ctx.player.yaw()).toBe(YAW);
  });
});

test('Esc: out at once while one reads, the menu in the play', () => {
  const ctx = walker();
  const game = fog.start(ctx);
  expect(game.escape()).toBe(false);
  ctx.input.down('KeyE');
  game.update(0.1);
  ctx.input.up('KeyE');
  expect(game.escape()).toBe(true);
  expect(useMiniGameStore.getState().menu).toBe(true);
  useMiniGameStore.getState().closeMenu();
  game.dispose();
});

describe('Bomb F Block: the four bombs', () => {
  const bombs = () => useConductStore.getState().progress;
  const DT = 1 / 20;
  /** To the button and, with E, into the countdown. */
  function pressed() {
    useConductStore.setState({
      won: undefined,
      progress: { missions: [], points: 0, bombs: 5 },
    });
    const ctx = walker();
    const game = new BombGame(ctx);
    game.jump('dark');
    const until = (step: string) => {
      for (let t = 0; t < 120 && game.step !== step; t += DT) {
        if (game.step === 'out' && game.freeMovement)
          ctx.player.teleport(game['at'].line);
        game.update(DT);
      }
      expect(game.step).toBe(step);
    };
    until('button');
    ctx.input.down('KeyE');
    game.update(DT);
    ctx.input.up('KeyE');
    expect(game.step).toBe('count');
    return { ctx, game, until };
  }
  test('who leaves in the countdown keeps them', () => {
    const { ctx, game } = pressed();
    for (let t = 0; t < 5; t += DT) game.update(DT);
    game.dispose();
    expect(bombs()).toEqual({ missions: [], points: 0, bombs: 5 });
    expect(ctx.player.feet()).toEqual(HOME);
  });
  test('at the big blast they go and the reward comes; the sign waits', () => {
    const { game, until } = pressed();
    until('show');
    for (let t = 0; t < BIG - 0.2; t += DT) game.update(DT);
    expect(bombs().bombs).toBe(5);
    for (let t = 0; t < 0.5; t += DT) game.update(DT);
    const won = { missions: ['bombfblock'], points: 50, bombs: 1 };
    expect(bombs()).toEqual(won);
    expect(useConductStore.getState().won).toBeUndefined();
    game.dispose();
    expect(useConductStore.getState().won?.text).toMatch(/50 points/);
    expect(bombs()).toEqual(won);
  });
  test('paid once when it is played to the ruins', () => {
    const { game, until } = pressed();
    until('again');
    expect(useConductStore.getState().won?.text).toMatch(/50 points/);
    expect(bombs().points).toBe(50);
    expect(bombs().bombs).toBe(1);
    game.dispose();
    expect(bombs().points).toBe(50);
  });
});

describe('Bomb F Block: the fall cannot be worked out', () => {
  test('said at once, not after four boxes', () => {
    const game = new BombGame(walker());
    game.update(0.1);
    expect(game.result()).toBeUndefined();
    fall.failed = true;
    game.update(0.1);
    fall.failed = false;
    expect(game.result()?.summary).toMatch(/try once more/);
    game.dispose();
  });
  test('it waits while there is news, and not for ever', () => {
    Object.assign(fall, { ready: false, share: 0 });
    const game = new BombGame(walker());
    game.jump('dark');
    for (let t = 0; t < 100; t += 0.25) {
      fall.share = t / 200;
      game.update(0.25);
    }
    expect(game.result()).toBeUndefined();
    for (let t = 0; t < 62; t += 0.25) game.update(0.25);
    expect(game.result()?.summary).toMatch(/try once more/);
    game.dispose();
    Object.assign(fall, { ready: true, share: 1 });
  });
});

test('Bomb F Block: after a film one has the lens of the own eyes again', () => {
  const ctx = walker();
  const camera = ctx.camera as PerspectiveCamera;
  camera.fov = 65; // It was started in the third person.
  const game = new BombGame(ctx);
  game['film'](true);
  camera.fov = 44;
  game['film'](false);
  expect(camera.fov).toBe(75);
  game.dispose();
});
