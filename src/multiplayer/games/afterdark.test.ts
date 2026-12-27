import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import { beforeAll, expect, test } from 'vitest';
import campusJson from '../../../data/campus.json';
import type { Cabinet } from '../../minigames/world/night/box';
import { walkMap } from '../../state/npc-store';
import { stopPretending } from '../../state/pretend';
import type { Vec3 } from '../../minigames/types';
import { loadedCampus } from '../../world/campus';
import { loadCampus } from '../../world/campus-loader';
import { createNpcSim } from '../../world/npc-world';
import type { SharedNight } from './afterdark';
import { startNight } from './afterdark';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';

// The whole night with several friends on the real walking map, without a picture.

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

interface Inside {
  todo: string;
  goal: string;
  target: number;
  wrongs: number;
  pulls: number;
  ownsCamera: boolean;
  boxes: Cabinet[];
  open: Cabinet | undefined;
  pointer: { set(x: number, y: number): void };
}
const inside = (f: Friend<SharedNight>) => f.game as unknown as Inside;

function night(n: number) {
  const feet = new Map<string, Vec3>(),
    yaws = new Map<string, number>(),
    worked = new Map<string, Set<number>>();
  const desc = { setTranslation: () => desc, setRotation: () => desc };
  const r = friendsRoom<SharedNight>(
    n,
    { id: 'afterdark', mode: 'night' },
    (ctx) => {
      const { you } = ctx;
      worked.set(you, new Set());
      Object.assign(ctx, {
        R: { ColliderDesc: { cuboid: () => desc } },
        world: { createCollider: () => ({}), removeCollider: () => undefined },
        player: {
          ...ctx.player,
          feet: () => feet.get(you) ?? [0, 0, 0],
          teleport: (p: Vec3) => feet.set(you, p),
          yaw: () => yaws.get(you) ?? 0,
          setYaw: (y: number) => yaws.set(you, y),
        },
      });
      return startNight(ctx) as SharedNight;
    },
  );
  const speed = new Map<string, number>();
  const idle = new Set<string>();
  let last = 0;
  const play = (f: Friend<SharedNight>) => {
    const g = inside(f);
    const { input } = f.ctx;
    const now = r.now();
    input.up('KeyE');
    if (idle.has(f.id)) return;
    const box = g.boxes[g.target]!;
    if (g.todo === 'walk' && !g.ownsCamera) {
      // At the pace of somebody who runs.
      const [x, , z] = feet.get(f.id)!;
      const to = box.world(0, 0, -1.2);
      const dx = to.x - x,
        dz = to.z - z,
        d = Math.hypot(dx, dz) || 1,
        step = Math.min(d, (speed.get(f.id) ?? 6) * f.frame);
      feet.set(f.id, [x + (dx / d) * step, box.at[1], z + (dz / d) * step]);
    } else if (g.todo === 'open') input.down('KeyE');
    else if (g.todo.startsWith('do ')) {
      worked.get(f.id)!.add(g.boxes.indexOf(g.open!));
      const spot = g.open!.targets()[Number(g.todo.slice(3))];
      if (spot) g.pointer.set(-spot.x, spot.y);
      // Not faster than a hand.
      if (Math.floor(now * 1.5) !== Math.floor((now - f.frame) * 1.5))
        input.down('KeyE');
    } else if (g.todo === 'lever') input.down('KeyE');
    else if (g.todo === 'cord' && now % 1.2 < 0.6) input.down('KeyE');
    last = now;
  };
  const end = () => {
    r.list.forEach((f) => f.game.dispose());
    stopPretending();
    expect(r.list.every((f) => f.ctx.scene.children.length === 0)).toBe(true);
  };
  return { ...r, play, worked, speed, idle, end, last: () => last };
}

test.each([1, 2, 5])(
  '%i friends repair one campus',
  (n) => {
    const r = night(n);
    const doneAt: number[] = [];
    r.run(900, r.play, () => {
      for (const f of r.list)
        if (f.game.result() && !doneAt[r.list.indexOf(f)])
          doneAt[r.list.indexOf(f)] = r.now();
      return r.list.every((f) => f.game.result());
    });
    for (const f of r.list)
      expect(
        f.game.result()?.summary,
        `${f.id} ${f.game.hud().world?.state} ${inside(f).goal}`,
      ).toContain('shines again');
    const pulls = r.list.map((f) => inside(f).pulls);
    if (process.env.TELL)
      console.log(
        n,
        doneAt,
        pulls,
        [...r.worked].map(([, w]) => [...w].join()),
      );
    expect(r.traffic.most).toBeLessThan(400);
    if (n > 1) {
      // Not everybody has done everything, and the generator had several hands.
      expect([...r.worked.values()].some((w) => w.size < 3)).toBe(true);
      expect(pulls.filter((p) => p > 0).length).toBeGreaterThan(1);
      expect(Math.max(...doneAt) - Math.min(...doneAt)).toBeLessThan(15);
    }
    r.end();
  },
  200_000,
);

test('two at one box, and one who leaves or stands still stops nobody', () => {
  const r = night(4);
  // The second one runs to the box of the first.
  Object.assign(r.list[1]!.game, { first: 0 });
  r.idle.add('p4');
  r.run(45, r.play);
  r.leave('p3');
  r.run(900, r.play, () => r.list.slice(0, 2).every((f) => f.game.result()));
  for (const f of r.list.slice(0, 2))
    expect(f.game.result(), f.game.hud().world?.state).toBeDefined();
  r.end();
}, 200_000);
