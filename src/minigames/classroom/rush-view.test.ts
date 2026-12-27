import { readdirSync, readFileSync } from 'node:fs';
import { importNavMesh, init } from 'recast-navigation';
import { beforeAll, describe, expect, test } from 'vitest';
import type { Manifest } from '../../realism/manifest';
import { PLANT_KINDS } from '../../realism/manifest';
import { Mesher } from '../../realism/plants-build';
import { SPECIES } from '../../realism/plants-kinds';
import { createNpcSim } from '../../world/npc-world';
import type { Vec3 } from '../types';
import { pointAlong, walk, wayLength } from '../world/routes';
import { insideBuilding } from '../world/rain/van';
import {
  LEAVES,
  LeafLens,
  LeafMap,
  SHORTEST,
  freeOf,
  inLeaves,
} from './rush-view';
import type { Leaf } from './rush-view';
import { campus } from './testing';

const plants = readdirSync('public/world')
  .filter((f) => f.endsWith('.json'))
  .flatMap(
    (f) =>
      (JSON.parse(readFileSync(`public/world/${f}`, 'utf8')) as Manifest)
        .plants ?? [],
  );
const bush = (x: number, z: number, more: Partial<Leaf> = {}): Leaf => ({
  x,
  z,
  r: 0.6,
  low: 0,
  high: 1.4,
  ...more,
});

test('the list of leaves fits the models', () => {
  const wrong: string[] = [];
  for (const kind of PLANT_KINDS) {
    const l = LEAVES[kind];
    const s = SPECIES[kind];
    let all = 0,
      outside = 0,
      wide = 0;
    for (let v = 0; v < s.variants; v += 1) {
      const m = new Mesher(PLANT_KINDS.indexOf(kind) * 31 + v * 7 + 11);
      s.build(m, 0, v);
      const p = m.build().getAttribute('position');
      for (let i = 0; i < p.count; i += 1) {
        const y = p.getY(i),
          r = Math.hypot(p.getX(i), p.getZ(i));
        // Between the chest and the highest lens.
        if (y < 1 || y > 2.6) continue;
        all += 1;
        if (r > 0.4) wide += 1;
        if (l && (r > l.r * 1.25 || y < l.low - 0.6 || y > l.high + 0.35))
          outside += 1;
      }
    }
    if (l && outside > all * 0.1) wrong.push(`${kind}: ${outside} of ${all}`);
    if (!l && kind !== 'ivyarch' && wide > 60) wrong.push(`${kind}: missing`);
  }
  expect(wrong).toEqual([]);
});

describe('one bush', () => {
  test('the way ends where the leaves begin', () => {
    expect(freeOf(bush(0, 2), 0, 1.2, 0, 0, 0, 4)).toBeCloseTo(0.35);
    expect(freeOf(bush(1, 2), 0, 1.2, 0, 0, 0, 4)).toBe(1);
    // Over it, and with the bush round the runner.
    expect(freeOf(bush(0, 2), 0, 1.6, 0, 0, 0.2, 4)).toBe(1);
    expect(freeOf(bush(0, 0), 0, 1.2, 0, 0, 0, 4)).toBe(1);
  });
  const lens = (leaves: Leaf[]) =>
    new LeafLens({
      between: (
        _a: number,
        _b: number,
        _c: number,
        _d: number,
        out: Leaf[],
      ) => {
        out.splice(0, out.length, ...leaves);
        return out;
      },
    } as unknown as LeafMap);
  const from: Vec3 = [0, 1.3, 0];
  test('far behind: closer; right behind: over it; high and near: to the side', () => {
    const far = lens([bush(0, 2.4)]);
    const eye: Vec3 = [0, 1.35, 2.75];
    far.move(1 / 60, from, eye, true, true);
    expect(eye[2]).toBeCloseTo(1.65, 1);
    expect([far.lift, far.side]).toEqual([0, 0]);
    const near = lens([bush(0, 1.2)]);
    const up: Vec3 = [0, 1.35, 2.75];
    near.move(1 / 60, from, up, true, true);
    expect(Math.hypot(up[0], up[2])).toBeCloseTo(SHORTEST, 1);
    expect(up[1]).toBeGreaterThan(1.6);
    const tall = lens([bush(-0.25, 1.35, { r: 0.35, high: 3 })]);
    const by: Vec3 = [0, 1.35, 2.75];
    tall.move(1 / 60, from, by, true, true);
    expect(by[0]).toBeGreaterThan(0.2);
  });
  test('quick to come in, slow to go back, nothing in a building', () => {
    const l = lens([bush(0, 2.2)]);
    const at = () => {
      const eye: Vec3 = [0, 1.35, 2.75];
      return eye;
    };
    let t = 0;
    for (; t < 1 && l.cut < 1.2; t += 1 / 120)
      l.move(1 / 120, from, at(), true);
    expect(t).toBeLessThanOrEqual(0.13);
    for (t = 0; t < 2 && l.cut > 0; t += 1 / 120)
      l.move(1 / 120, from, at(), false);
    expect(t).toBeGreaterThan(0.6);
    expect(t).toBeLessThan(0.9);
    const inside = at();
    lens([bush(0, 2.2)]).move(1 / 60, from, inside, false, true);
    expect(inside).toEqual(at());
  });
});

describe('on the real campus', () => {
  const map = new LeafMap(plants);
  const ways: Vec3[][] = [];
  beforeAll(async () => {
    await init();
    const bytes = readFileSync(
      new URL('../../../public/navmesh/campus.bin', import.meta.url),
    );
    const { query } = createNpcSim(
      importNavMesh(new Uint8Array(bytes)).navMesh,
      campus,
    );
    // From one outdoor place to the next.
    const places = campus.areas.flatMap((a) =>
      a.polygon && /gate|lawn|parking|court|cafe|plaza/.test(a.kind)
        ? [
            a.polygon.reduce<Vec3>(
              (s, q) => [
                s[0] + q[0] / a.polygon!.length,
                0,
                s[2] + q[1] / a.polygon!.length,
              ],
              [0, 0, 0],
            ),
          ]
        : [],
    );
    for (let i = 0; i < places.length; i += 1)
      for (let k = 1; k < 4; k += 1) {
        const way = walk(query, places[i]!, places[(i + k) % places.length]!);
        if (way && wayLength(way) > 40) ways.push(way);
      }
  });

  test('the chest is free or the lens is as close as it goes, and it never jumps', () => {
    expect(ways.length).toBeGreaterThanOrEqual(5);
    let points = 0,
      hidden = 0,
      helped = 0,
      close = 0,
      worst = 0;
    const near: Leaf[] = [];
    const blocked = (a: Vec3, e: Vec3) =>
      map
        .between(a[0], a[2], e[0], e[2], near)
        .some(
          (l) =>
            freeOf(l, a[0], a[1], a[2], e[0] - a[0], e[1] - a[1], e[2] - a[2]) <
            0.999,
        );
    for (const way of ways) {
      const lens = new LeafLens(map);
      const long = wayLength(way);
      let was: Vec3 | undefined, wasPlain: Vec3 | undefined;
      let yaw = pointAlong(way, 0).yaw,
        since = 0;
      for (let d = 0; d < long; d += 5.4 / 60) {
        const { at, yaw: to } = pointAlong(way, d);
        // The view turns with the way, not all at once.
        const turn = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
        yaw += Math.max(-0.05, Math.min(0.05, turn));
        // Who runs also looks round: that is when a bush comes in between.
        const look = yaw + 1.1 * Math.sin(d * 0.35);
        const aim: Vec3 = [
          at[0] + Math.cos(look) * 0.34,
          at[1] + 1.2,
          at[2] - Math.sin(look) * 0.34,
        ];
        const plain: Vec3 = [
          aim[0] + Math.sin(look) * 2.4,
          aim[1] + 0.05,
          aim[2] + Math.cos(look) * 2.4,
        ];
        const eye: Vec3 = [...plain];
        const open = !insideBuilding(campus, aim[0], aim[2]);
        lens.move(1 / 60, aim, eye, open, !was);
        if (was && wasPlain) {
          // What the plants add to the way of the lens in one picture.
          const step = Math.hypot(
            eye[0] - was[0] - (plain[0] - wasPlain[0]),
            eye[1] - was[1] - (plain[1] - wasPlain[1]),
            eye[2] - was[2] - (plain[2] - wasPlain[2]),
          );
          worst = Math.max(worst, step);
        }
        was = eye;
        wasPlain = plain;
        if (!open) continue;
        points += 1;
        const before = blocked(aim, plain);
        if (before) hidden += 1;
        since = blocked(aim, eye) ? since + 1 / 60 : 0;
        if (before && !since) helped += 1;
        if (since) {
          // Along the view: the swing to the side comes on top.
          const arm = Math.sqrt(
            (eye[0] - aim[0]) ** 2 + (eye[2] - aim[2]) ** 2 - lens.side ** 2,
          );
          // On its way in for a moment (another bush may follow), else at its shortest.
          if (since > 0.2) {
            expect(arm).toBeLessThan(SHORTEST + 0.1);
            close += 1;
          }
        }
      }
    }
    console.log({ ways: ways.length, points, hidden, helped, close, worst });
    expect(points).toBeGreaterThan(500);
    expect(hidden).toBeGreaterThan(20);
    expect(close).toBeLessThan(hidden * 0.25);
    expect(worst).toBeLessThan(0.25);
  });
  test('the map finds what stands there', () => {
    const p = plants.find((q) => q.kind === 'ball')!;
    const near = map.between(p.x, p.z, p.x + 1, p.z, []);
    expect(near.some((l) => inLeaves(l, p.x, (p.y ?? 0) + 0.7, p.z))).toBe(
      true,
    );
  });
});
