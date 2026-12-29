import { readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import type { Vec3 } from '../systems/npc';
import { loadCampus } from './campus-loader';
import { outdoorGroundAt } from './interiors';
import { createNpcSim } from './npc-world';

// On the real walking map: whoever stands among friends outside stands on the ground
// that is drawn there, also on the terraces of the Central lawns.

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });

test(
  'nobody stands in the ground of the lawns',
  { timeout: 180_000 },
  async () => {
    await init();
    const { navMesh } = importNavMesh(
      new Uint8Array(readFileSync('public/navmesh/campus.bin')),
    );
    const { sim } = createNpcSim(navMesh, campus);
    sim.setMinute(60);
    const player: Vec3 = [32, 0, 94];
    let seen = 0;
    for (const minutes of [11 * 60 + 25, 12 * 60 + 50]) {
      for (let t = 0; t < 40; t += 0.05)
        sim.update(0.05, { day: 0, minutes: minutes + t / 60 }, player);
      for (const { position, day, status, index } of sim.present) {
        const [x, y, z] = position;
        if (status !== 'dwell' || Math.hypot(x - 32, z - 94) > 30) continue;
        // A teacher in a room of the basement is not on the lawns.
        if (day.activities[index]?.spaceId) continue;
        const ground = outdoorGroundAt(x, z);
        if (ground === undefined || y > 2) continue;
        seen += 1;
        expect(ground - y, `${day.id} at ${x}, ${z}`).toBeLessThan(0.12);
      }
    }
    expect(seen).toBeGreaterThan(10);
  },
);
