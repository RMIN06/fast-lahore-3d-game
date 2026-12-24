import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { groundFaces } from '../../scripts/read-ground';
import { rectPolygon } from '../systems/interior';
import { campusSchema } from '../world/campus-schema';
import type { Vec2 } from '../types/campus';
import { interiorLayouts } from '../world/interiors';

const campus = campusSchema.parse(
  JSON.parse(readFileSync('data/campus.json', 'utf8')),
);
const PARTS = ['north', 'courtyard', 'cafe', 'south', 'extras'];

const inside = (p: Vec2, t: Vec2[]) =>
  Math.abs(
    t.reduce((sum, a, i) => {
      const b = t[(i + 1) % t.length]!;
      return (
        sum +
        Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))
      );
    }, 0),
  ) === t.length;

test('no ground is drawn across stairs that go down to a basement', async () => {
  const faces = (
    await Promise.all(
      PARTS.map((part) =>
        groundFaces(
          new URL(`../../public/world/${part}.glb`, import.meta.url),
          -0.6,
          0.6,
        ),
      ),
    )
  ).flat();
  const down = new Set(
    campus.buildings
      .filter((b) => b.floors.some((f) => f.level < 0))
      .map((b) => b.id),
  );
  const across: string[] = [];
  let checked = 0;
  for (const layout of interiorLayouts(campus)) {
    if (!down.has(layout.buildingId)) continue;
    const { u0, u1, v0, v1 } = layout.shaft;
    for (let i = 0.05; i < 1; i += 0.1)
      for (let k = 0.05; k < 1; k += 0.1) {
        const u = u0 + (u1 - u0) * i,
          v = v0 + (v1 - v0) * k;
        const [p] = rectPolygon(layout.frame, { u0: u, u1: u, v0: v, v1: v });
        checked += 1;
        for (const f of faces)
          if (inside(p!, f.points))
            across.push(`${layout.buildingId} ${f.material} ${p!.join(' ')}`);
      }
  }
  expect(checked).toBeGreaterThan(300);
  expect(across.slice(0, 5)).toEqual([]);
});
