import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Manifest } from './manifest';
import { PARTS } from './parts';

const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;
const part = (name: string) => json<Manifest>(`public/world/${name}.json`);

type P = [number, number];
type Lamp = { lamp: P };
type Plate = { text?: string; block?: string; to: P };
const details = json<{
  signposts: { list: { id: string; at: P; plates: Plate[] }[] };
  flags: { at: Lamp[] };
  banners: { at: (Lamp & { look: string })[]; looks: Record<string, unknown> };
  poles: { at: { campus: P }[] };
  building: { lights: number[][] };
}>('data/details/extras.json');
const { letters } = json<{ letters: Record<string, string> }>(
  'data/details/signs.json',
);
const campus = json<{
  buildings: { footprint?: P[] }[];
  areas: { id: string; polygon?: P[] | null }[];
  anchors: { id: string; position: [number, number, number] | null }[];
}>('data/campus.json');
const extras = part('extras');
const others = PARTS.filter((p) => p !== 'extras').map(part);

const corners = (x: number, z: number, w: number, d: number, r: number): P[] =>
  (
    [
      [w, d],
      [w, -d],
      [-w, -d],
      [-w, d],
    ] as P[]
  ).map(([a, b]) => [
    x + (a * Math.cos(r) + b * Math.sin(r)) / 2,
    z + (b * Math.cos(r) - a * Math.sin(r)) / 2,
  ]);
const boxes = extras.solids.map((s) => corners(s.x, s.z, s.w, s.d, s.r));
/** Do two convex outlines touch? */
const touch = (p: P[], q: P[]) =>
  [p, q].every((poly) =>
    poly.every((a, i) => {
      const b = poly[(i + 1) % poly.length]!;
      const span = (s: P[]) =>
        s.map((c) => c[0] * (b[1] - a[1]) + c[1] * (a[0] - b[0]));
      const u = span(p),
        v = span(q);
      return (
        Math.max(...u) >= Math.min(...v) && Math.max(...v) >= Math.min(...u)
      );
    }),
  );
const inside = ([x, z]: P, poly: P[]) =>
  poly.reduce((hit, a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    return a[1] > z !== b[1] > z &&
      x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
      ? !hit
      : hit;
  }, false);
const hits = (outline: P[], what: string) =>
  boxes.flatMap((b, i) =>
    touch(b, outline)
      ? [`${extras.solids[i]!.x},${extras.solids[i]!.z} / ${what}`]
      : [],
  );

describe('things beside the roads', () => {
  test('nothing stands in a wall, post, bench or car of another part', () => {
    expect(
      others.flatMap((m) =>
        m.solids.flatMap((s) =>
          hits(corners(s.x, s.z, s.w, s.d, s.r), `${m.part} ${s.x},${s.z}`),
        ),
      ),
    ).toEqual([]);
  });

  test('nothing stands in a trunk or a bush', () => {
    expect(
      others.flatMap((m) =>
        m.plants.flatMap((p) =>
          hits(corners(p.x, p.z, 0.5, 0.5, 0), `${p.kind} ${p.x},${p.z}`),
        ),
      ),
    ).toEqual([]);
  });

  test('blocks, the main road and the starting places stay free', () => {
    const road = campus.areas.find((a) => a.id === 'highway')!.polygon!;
    for (const s of extras.solids) {
      expect(inside([s.x, s.z], road), `${s.x},${s.z} on the road`).toBe(false);
      for (const b of campus.buildings)
        if (b.footprint)
          expect(inside([s.x, s.z], b.footprint), `${s.x},${s.z}`).toBe(false);
    }
    for (const a of campus.anchors)
      if (a.position)
        expect(
          hits(corners(a.position[0], a.position[2], 1.2, 1.2, 0), a.id),
        ).toEqual([]);
  });

  test('signs name blocks by their real letter and use plain words', () => {
    const words = ['LIBRARY', 'CAFE', 'PARKING', 'GATE 2', 'GATE 3', 'GATE 5'];
    for (const post of details.signposts.list) {
      expect(
        extras.solids.some((s) => s.x === post.at[0] && s.z === post.at[1]),
        post.id,
      ).toBe(true);
      for (const p of post.plates)
        if (p.block) expect(letters[p.block]).toMatch(/^[A-F]$/);
        else expect(words).toContain(p.text);
    }
  });

  test('the lamp pole and the low building give light at night', () => {
    const { poles, building } = details;
    // One more over the door of the faculty gym.
    expect(extras.lamps).toHaveLength(
      poles.at.length + building.lights.length + 1,
    );
    for (const { campus: p } of poles.at)
      expect(
        Math.min(
          ...extras.lamps.map((l) => Math.hypot(l[0] - p[0], l[2] - p[1])),
        ),
      ).toBeLessThan(1);
  });

  test('every flag and banner still has its lamp', () => {
    const lamps = [part('north'), part('courtyard')].flatMap((m) => m.lamps);
    for (const e of [...details.flags.at, ...details.banners.at])
      expect(
        Math.min(
          ...lamps.map((l) => Math.hypot(l[0] - e.lamp[0], l[2] - e.lamp[1])),
        ),
        `${e.lamp}`,
      ).toBeLessThan(0.6);
    for (const b of details.banners.at)
      expect(details.banners.looks).toHaveProperty(b.look);
  });
});
