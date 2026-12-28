import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import { FogExp2, Scene } from 'three';
import { beforeAll, expect, test } from 'vitest';
import campusJson from '../../../data/campus.json';
import type { Vec3 } from '../../minigames/types';
import { walkMap } from '../../state/npc-store';
import { loadedCampus } from '../../world/campus';
import { loadCampus } from '../../world/campus-loader';
import { createNpcSim } from '../../world/npc-world';
import { startFog } from './fogfriend';
import type { SharedFog } from './fogfriend';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';

// One search party on the real walking map, without a picture.

beforeAll(async () => {
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  loadedCampus.campus = campus;
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  walkMap.query = createNpcSim(navMesh, campus).query;
});

test('three friends: what one finds, all have found', () => {
  const feet = new Map<string, Vec3>();
  const r = friendsRoom<SharedFog>(
    3,
    { id: 'fogfriend', mode: 'rounds' },
    (ctx) => {
      const { you } = ctx;
      const scene = new Scene();
      scene.fog = new FogExp2(0xffffff, 0.004);
      scene.add(ctx.scene);
      feet.set(you, [3, 0, -7]);
      Object.assign(ctx, {
        player: {
          ...ctx.player,
          feet: () => feet.get(you)!,
          teleport: (p: Vec3) => void feet.set(you, [...p]),
          yaw: () => 0,
          setYaw: () => undefined,
        },
      });
      return startFog(ctx) as SharedFog;
    },
  );
  const press = (f: Friend<SharedFog>) => {
    f.ctx.input.down('KeyE');
    f.ctx.input.up('KeyE');
  };
  const places = new Map<string, Map<number, string>>();
  const quiet = new Set<string>();
  const [a, b, c] = r.list as [
    Friend<SharedFog>,
    Friend<SharedFog>,
    Friend<SharedFog>,
  ];
  r.run(
    500,
    (f) => {
      const g = f.game;
      if (g['film']?.kind === 'opening') return press(f);
      const { round, used, callers } = {
        round: g['round'],
        used: g['used'],
        callers: g['callers'],
      };
      if (round < 0 || g['pause'] > 0) return;
      const mine = places.get(f.id) ?? new Map<number, string>();
      places.set(f.id, mine);
      if (!mine.has(round))
        mine.set(
          round,
          JSON.stringify([
            callers.map((x) => x.who.at.map(Math.round)),
            g['signs'].list.map((x) => x.at.map(Math.round)),
          ]),
        );
      // The third asks a stranger, the second finds a thing, the first Zain.
      if (f === c && round === 1 && used > 5 && !callers[1]!.known) {
        feet.set(f.id, [...callers[1]!.who.at]);
        press(f);
      }
      if (f === a && callers[1]?.known) quiet.add(`round ${round}`);
      if (f === b && round === 0 && used > 5)
        feet.set(f.id, [...g['signs'].list[0]!.at] as Vec3);
      const finder = round === 2 ? b : a;
      if (f === finder && used > 25) {
        feet.set(f.id, [...callers[0]!.who.at]);
        press(f);
      }
    },
    () => r.list.every((f) => f.game.result()),
  );
  const ends = r.list.map((f) => f.game.result());
  if (process.env.TELL) console.log(r.now(), ends[0], r.traffic);
  expect(places.get('p1')!.size).toBe(3);
  for (const id of ['p2', 'p3'])
    expect(places.get(id), id).toEqual(places.get('p1'));
  expect([...quiet]).toEqual(['round 1']);
  expect(ends[0]!.score.found).toBe(3);
  expect(ends[0]!.details!.join()).toContain('1 wrong person');
  for (const end of ends) {
    expect(end!.score).toEqual(ends[0]!.score);
    expect(end!.details!.join()).toContain('1 wrong person');
  }
  expect(r.traffic.most).toBeLessThan(500);
  r.list.forEach((f) => f.game.dispose());
}, 200_000);
