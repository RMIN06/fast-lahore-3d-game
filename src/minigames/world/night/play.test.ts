import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import campusJson from '../../../../data/campus.json';
import { stopPretending } from '../../../state/pretend';
import { walkMap } from '../../../state/npc-store';
import { air } from '../../../realism/atmosphere';
import { useAppStore } from '../../../state/app-store';
import { loadedCampus } from '../../../world/campus';
import { loadCampus } from '../../../world/campus-loader';
import { createNpcSim } from '../../../world/npc-world';
import { bareContext } from '../../board/testing';
import type { MiniGameContext, Vec3 } from '../../types';
import { start } from './game';
import type { Cabinet } from './box';

// The whole night on the real walking map, without a picture: from the first
// lamp that goes out to the tea, also for somebody who does everything wrong.

const STEP = 1 / 30;
beforeAll(async () => {
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  loadedCampus.campus = campus;
  await init();
  const bytes = readFileSync(
    new URL('../../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  walkMap.query = createNpcSim(navMesh, campus).query;
});

interface Inside {
  todo: string;
  done: number;
  picked: number;
  wrongs: number;
  cinema: boolean;
  boxes: Cabinet[];
  open: Cabinet | undefined;
  pointer: { set(x: number, y: number): void };
  step(by: number): void;
  bin: { group: { position: { x: number; y: number; z: number } } };
  board: { position: { x: number; y: number; z: number } };
}

function context(seed: number) {
  let feet: Vec3 = [0, 0, 0],
    yaw = 0,
    solids = 0;
  const desc = { setTranslation: () => desc, setRotation: () => desc };
  const ctx: MiniGameContext = {
    ...bareContext(seed),
    R: { ColliderDesc: { cuboid: () => desc } } as never,
    world: {
      createCollider: () => (solids += 1),
      removeCollider: () => (solids -= 1),
    } as never,
  };
  ctx.player = {
    ...ctx.player,
    feet: () => feet,
    teleport: ([x, y, z]) => (feet = [x, y, z]),
    yaw: () => yaw,
    setYaw: (y) => (yaw = y),
  };
  return { ctx, solids: () => solids, go: (to: Vec3) => (feet = to) };
}

function playNight(seed: number, clumsy: boolean, keys = false) {
  const { ctx, solids, go } = context(seed);
  const s = start(ctx),
    g = s as unknown as Inside;
  const seen = new Set<string>();
  const key = (down: boolean) =>
    down ? ctx.input.down('KeyE') : ctx.input.up('KeyE');
  let t = 0,
    visited = 0;
  for (; t < 900 && !s.result(); t += STEP) {
    seen.add(g.todo.split(' ')[0]!);
    const b = g.boxes[g.done];
    key(false);
    if (g.todo === 'walk' && b && !g.cinema) {
      // Past the bin and the cardboard teacher, then to the box.
      visited += STEP;
      const p =
        g.done === 1 && visited % 24 < 8
          ? g.bin.group.position
          : g.done === 1 && visited % 24 < 16
            ? g.board.position
            : b.world(0, 0, -1.2);
      go([p.x, b.at[1], p.z]);
    } else if (g.todo === 'open') key(true);
    else if (g.todo.startsWith('do ')) {
      if (keys) {
        // See first what the last press has changed.
        s.update(STEP);
        if (!g.todo.startsWith('do ')) continue;
      }
      const spots = g.open!.targets();
      const right = Number(g.todo.slice(3));
      const n =
        clumsy && ctx.random() < 0.5
          ? Math.floor(ctx.random() * spots.length)
          : right;
      const spot = spots[n];
      // A and D alone reach everything too.
      if (keys) {
        for (let i = 0; i < spots.length && g.picked !== n; i += 1) {
          g.step(1);
          s.update(STEP);
        }
        expect(g.picked).toBe(n);
      } else if (spot) g.pointer.set(-spot.x, spot.y);
      s.update(STEP);
      // What to do next may have changed with the last press.
      if (clumsy || g.todo === `do ${n}`) key(true);
    } else if (g.todo === 'lever' && (!clumsy || t % 6 < 4)) key(true);
    else if (g.todo === 'cord' && t % 1.2 < 0.6) key(true);
    s.update(STEP);
    expect(s.hud().goal, g.todo).toBeTruthy();
  }
  const out = {
    result: s.result(),
    t,
    wrongs: g.wrongs,
    seen,
    state: s.hud().world!.state,
  };
  s.dispose();
  stopPretending();
  expect(solids()).toBe(0);
  expect(ctx.scene.children).toHaveLength(0);
  expect(air.uTorchShade.value).toBe(0);
  expect(air.uTorchMap.value).toBeNull();
  return out;
}

describe('campus after dark', () => {
  it('goes from the first dark lamp to the tea', () => {
    const { result, t, wrongs, seen, state } = playNight(3, false);
    expect(result?.summary, state).toContain('shines again');
    expect(wrongs).toBe(0);
    expect(t).toBeLessThan(240);
    expect([...seen].sort()).toEqual(
      ['cord', 'do', 'lever', 'open', 'walk', 'watch'].sort(),
    );
  });
  it('the hand reaches every cable and fuse with D alone', () => {
    for (const seed of [1, 2, 3]) {
      const { result, wrongs, state } = playNight(seed, false, true);
      expect(result?.summary, state).toContain('shines again');
      expect(wrongs).toBe(0);
    }
  });
  it('wrong cables and a weak arm never end it', () => {
    for (const seed of [1, 2, 5]) {
      const { result, wrongs, state } = playNight(seed, true);
      expect(result?.summary, state).toContain('shines again');
      expect(wrongs).toBeGreaterThan(0);
    }
  });
  it('without scary scenes it is the same night', () => {
    const { settings } = useAppStore.getState();
    useAppStore.setState({ settings: { ...settings, scary: false } });
    expect(playNight(4, false).result?.summary).toContain('shines again');
    useAppStore.setState({ settings });
  });
});
