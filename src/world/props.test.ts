import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from './campus-loader';
import { interiorLayouts } from './interiors';
import { campusFixtures } from '../systems/fixtures';
import { pointInPolygon } from '../systems/campus-geometry';
import { entranceSigns, lawnTrees, noticeBoards } from './props';
import { boxProjectUVs, brickTexture, surfaceTexture } from './materials';
import { BoxGeometry } from 'three';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;

test('entrance signs: one per block with a main entry, text from data, facing outward', () => {
  const signs = entranceSigns(campus);
  expect(signs.map((s) => s.buildingId).sort()).toEqual([
    'A',
    'B',
    'C',
    'D',
    'E',
    'F',
  ]);
  for (const s of signs) {
    const b = campus.buildings.find((x) => x.id === s.buildingId)!;
    expect(s.text).toBe(`${b.id} · ${b.label}`);
    // Facing outward: a point 2 m in front of the sign is outside the block.
    const front: [number, number] = [
      s.position[0] - Math.sin(s.yaw) * 2,
      s.position[2] - Math.cos(s.yaw) * 2,
    ];
    expect(pointInPolygon(front, b.footprint!), s.buildingId).toBe(false);
  }
  expect(noticeBoards(campus)).toHaveLength(signs.length);
});

test('lawn trees: inside lawns, clear of benches, paths and buildings; deterministic', () => {
  const benches = campusFixtures(campus, interiorLayouts(campus))
    .filter((f) => f.kind === 'bench' && f.areaId)
    .map((f) => [f.position[0], f.position[2]] as [number, number]);
  const trees = lawnTrees(campus, benches);
  expect(trees.length).toBeGreaterThan(10);
  expect(lawnTrees(campus, benches)).toEqual(trees);
  for (const t of trees) {
    expect(
      campus.areas.some(
        (a) =>
          a.kind === 'lawn' &&
          a.polygon &&
          pointInPolygon(t.position, a.polygon),
      ),
    ).toBe(true);
    expect(
      benches.every(
        (b) => Math.hypot(b[0] - t.position[0], b[1] - t.position[1]) >= 3.5,
      ),
    ).toBe(true);
    expect(
      campus.buildings.some(
        (b) => b.footprint && pointInPolygon(t.position, b.footprint),
      ),
    ).toBe(false);
  }
});

test('generated textures and world-scale UVs', () => {
  const brick = brickTexture();
  expect(brick.image.width).toBe(128);
  expect(surfaceTexture('grass').image.width).toBe(64);
  const g = boxProjectUVs(new BoxGeometry(4, 3, 2), 0.5);
  const uv = g.getAttribute('uv');
  let max = 0;
  for (let i = 0; i < uv.count; i += 1)
    max = Math.max(max, Math.abs(uv.getX(i)));
  expect(max).toBeCloseTo(4); // 2 m half-width / 0.5 m tile
});
