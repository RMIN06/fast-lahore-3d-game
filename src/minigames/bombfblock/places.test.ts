import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { importNavMesh, init } from 'recast-navigation';
import type { NavMeshQuery } from 'recast-navigation';
import campusJson from '../../../data/campus.json';
import { pointInPolygon } from '../../systems/campus-geometry';
import { loadCampus } from '../../world/campus-loader';
import { createNpcSim } from '../../world/npc-world';
import { walk, wayLength } from '../world/routes';
import { bombData } from './data';
import { placesOf } from './places';
import type { Places } from './places';

// Every place of the game on the real walking map: no box that nobody can reach.

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
let query: NavMeshQuery, p: Places;
beforeAll(async () => {
  await init();
  const bytes = readFileSync(
    new URL('../../../public/navmesh/campus.bin', import.meta.url),
  );
  const { navMesh } = importNavMesh(new Uint8Array(bytes));
  query = createNpcSim(navMesh, campus).query;
  p = placesOf(campus, query);
});
const holy = campus.areas.filter((a) => /masjid|prayer/.test(a.kind));

describe('Bomb F Block: places', () => {
  test('all boxes can be reached on foot, twice as many as one needs', () => {
    expect(p.hides.length).toBeGreaterThanOrEqual(8);
    const wrong: string[] = [];
    for (const h of p.hides) {
      const way = walk(query, p.start, h.at);
      if (!way) wrong.push(`${h.id}: no way to ${h.at}`);
      if (
        holy.some(
          (a) => a.polygon && pointInPolygon([h.at[0], h.at[2]], a.polygon),
        )
      )
        wrong.push(`${h.id}: place of prayer`);
      for (const o of p.hides)
        if (o !== h && Math.hypot(o.at[0] - h.at[0], o.at[2] - h.at[2]) < 12)
          wrong.push(`${h.id} lies beside ${o.id}`);
    }
    expect(wrong).toEqual([]);
  });
  test('four corners, each beside the block and reachable', () => {
    const [x0, x1, z0, z1] = p.block.plan.room;
    expect(x1 - x0).toBeGreaterThan(20);
    expect(z1 - z0).toBeGreaterThan(20);
    for (const c of p.corners) {
      expect(walk(query, p.start, c.at), c.name).toBeTruthy();
      expect(
        p.corners.filter(
          (o) => Math.hypot(o.at[0] - c.at[0], o.at[2] - c.at[2]) < 15,
        ),
        c.name,
      ).toHaveLength(1);
    }
  });
  test('the guard walks all round the block and passes every corner', () => {
    expect(wayLength(p.round)).toBeGreaterThan(150);
    for (const c of p.corners) {
      const near = Math.min(
        ...p.round.map((q) => Math.hypot(q[0] - c.at[0], q[2] - c.at[2])),
      );
      expect(near, c.name).toBeLessThan(16);
      // He is not always there: the round is much longer than his torch reaches.
      expect(bombData.guard.sees * 4).toBeLessThan(wayLength(p.round));
    }
  });
  test('the safe line is far enough away and can be reached from every door', () => {
    const d = Math.hypot(p.line[0] - p.middle[0], p.line[2] - p.middle[2]);
    expect(d).toBeGreaterThan(65);
    expect(p.outs.length).toBeGreaterThan(0);
    expect(walk(query, p.gate, p.line)).toBeTruthy();
    for (const c of p.corners) expect(walk(query, c.at, p.line)).toBeTruthy();
  });
});
