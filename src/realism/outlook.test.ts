import { describe, expect, test } from 'vitest';
import { Frustum, Matrix4, PerspectiveCamera } from 'three';
import campusJson from '../../data/campus.json';
import { rng } from '../systems/npc';
import { inRect, toLocal, toWorld } from '../systems/interior';
import type { InteriorLayout } from '../systems/interior';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { Outlook } from './outlook';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const outlooks = interiorLayouts(campus).map((l) => new Outlook(l));

type P = [u: number, y: number, v: number];

/** Does a straight line from p to q meet a wall or a floor of the block? */
function blocked(l: InteriorLayout, p: P, q: P): boolean {
  const at = (t: number): P => [
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
    p[2] + (q[2] - p[2]) * t,
  ];
  for (const w of l.walls) {
    const upright = Math.abs(w.a[0] - w.b[0]) < 1e-6,
      line = upright ? w.a[0] : w.a[1],
      [from, to] = upright ? [p[0], q[0]] : [p[2], q[2]];
    if (from < line === to < line) continue;
    const x = at((line - from) / (to - from)),
      s = upright ? x[2] : x[0],
      [a, b] = upright ? [w.a[1], w.b[1]] : [w.a[0], w.b[0]];
    if (s > Math.min(a, b) && s < Math.max(a, b) && x[1] > w.y0 && x[1] < w.y1)
      return true;
  }
  // The outer wall is whole from floor to floor, also over the doors and where an
  // opening in a floor reaches it: only a door or a way to a terrace leads through.
  const { interior: i } = l,
    ways = [
      ...l.doors.map((d) => ({ r: d.vestibule, y: l.ground, h: d.height })),
      ...l.terraces.map((t) => ({
        r: t.passage,
        y: t.base,
        h: l.doors[0]!.height,
      })),
    ];
  for (const [n, line, a, b] of [
    [0, i.u0, i.v0, i.v1],
    [0, i.u1, i.v0, i.v1],
    [2, i.v0, i.u0, i.u1],
    [2, i.v1, i.u0, i.u1],
  ] as const) {
    if (p[n] < line === q[n] < line) continue;
    const [u, y, v] = at((line - p[n]) / (q[n] - p[n])),
      s = n ? u : v;
    if (
      s > a &&
      s < b &&
      !ways.some((w) => inRect(w.r, u, v, 0.01) && y > w.y && y < w.y + w.h)
    )
      return true;
  }
  // Both faces of a floor: its edge closes the gap over the wall below.
  for (const { rect: r, top, thickness } of l.slabs)
    for (const y of [top, top - thickness]) {
      if (p[1] < y === q[1] < y) continue;
      const x = at((y - p[1]) / (q[1] - p[1]));
      if (x[0] > r.u0 && x[0] < r.u1 && x[2] > r.v0 && x[2] < r.v1) return true;
    }
  return false;
}

describe('what shows from inside a block', () => {
  test('every opening leads to a room, a hall or an entrance', () => {
    for (const { layout, spaces } of outlooks) {
      const out = spaces.filter((s) => s.ways.some((w) => w.to < 0));
      // A gap that leads nowhere known would switch the hiding off for its neighbours.
      expect(
        out.filter((s) => s.kind !== 'vestibule').map((s) => s.id),
      ).toEqual([]);
      for (const d of layout.doors)
        expect(out.map((s) => s.id)).toContain(`entrance:${d.id}`);
      for (const t of layout.terraces)
        expect(out.map((s) => s.id)).toContain(`terrace:${t.floorId}`);
    }
  });

  test('nothing is called hidden that a straight line reaches', () => {
    const random = rng(7);
    let clear = 0,
      hidden = 0,
      shut = 0,
      through = 0,
      narrowed = 0;
    /** A square metre 30 m from the eye, on the side away from the main door. */
    const ground = (
      e: { x: number; z: number },
      l: InteriorLayout,
    ): [number, number, number, number] => {
      const [x, z] = l.doors[0]!.position,
        d = Math.hypot(e.x - x, e.z - z) || 1,
        a = e.x + ((e.x - x) / d) * 30,
        b = e.z + ((e.z - z) / d) * 30;
      return [a - 0.5, b - 0.5, a + 0.5, b + 0.5];
    };
    for (const o of outlooks) {
      const { layout: l, spaces } = o;
      const place = (): P => {
        const { rect: r, y0 } = spaces[Math.floor(random() * spaces.length)]!;
        return [
          r.u0 + (r.u1 - r.u0) * random(),
          y0 + 0.3 + random() * 1.8,
          r.v0 + (r.v1 - r.v0) * random(),
        ];
      };
      const world = ([u, y, v]: P) => {
        const [x, z] = toWorld(l.frame, u, v);
        return { x, y, z };
      };
      // Points just outside each entrance, and out on each terrace.
      const street = [
        ...l.doors.map((d) => ({ ...d, way: d.vestibule, base: l.ground })),
        ...l.terraces.map((t) => ({ ...t, way: t.passage })),
      ].map(({ way: { u0, u1, v0, v1 }, position, base }) => {
        const [u, v] = toLocal(l.frame, position),
          cu = u - (u0 + u1) / 2,
          cv = v - (v0 + v1) / 2,
          k = 1 + 0.6 / Math.hypot(cu, cv);
        return [(u0 + u1) / 2 + cu * k, (v0 + v1) / 2 + cv * k, base] as const;
      });
      for (let i = 0; i < 1500; i += 1) {
        const eye = place();
        o.look(world(eye));
        expect(o.inside).toBe(true);
        if (!o.outside) shut += 1;
        for (const [u, v, base] of street)
          for (const y of [0.3, 1.2, 2.4])
            if (!blocked(l, eye, [u, base + y, v])) {
              expect(o.outside, `${l.buildingId} ${eye.join()}`).toBe(true);
              // Something on the same line further away shows too.
              const e = world(eye);
              for (const far of [1, 4, 40]) {
                const [x, z] = toWorld(
                  l.frame,
                  eye[0] + (u - eye[0]) * far,
                  eye[2] + (v - eye[2]) * far,
                );
                expect(
                  o.outThere(x - 0.1, z - 0.1, x + 0.1, z + 0.1),
                  `${l.buildingId} ${eye.join()} -> ${x},${z} from ${e.x},${e.z}`,
                ).toBe(true);
                // A long building that this point belongs to.
                expect(o.outThere(x - 90, z - 0.1, x + 0.1, z + 60)).toBe(true);
              }
              through += 1;
            } else if (o.outside && !o.outThere(...ground(world(eye), l)))
              narrowed += 1;
        for (let k = 0; k < 25; k += 1) {
          const to = place(),
            t = world(to);
          if (blocked(l, eye, to)) hidden += 1;
          else {
            clear += 1;
            expect(
              o.sees(t.x, t.y, t.z),
              `${l.buildingId} ${eye.join()} -> ${to.join()}`,
            ).toBe(true);
          }
        }
      }
    }
    // The test looked at enough of both kinds, and most rooms have no view out.
    expect(clear).toBeGreaterThan(3000);
    expect(hidden).toBeGreaterThan(3000);
    expect(shut).toBeGreaterThan(4500);
    expect(through).toBeGreaterThan(500);
    expect(narrowed).toBeGreaterThan(500);
  });

  test('a view turned away from the door does not show the outside', () => {
    const o = outlooks.find((x) => x.layout.buildingId === 'D')!,
      { layout: l } = o;
    const { u0, u1, v0, v1 } = l.doors[0]!.vestibule,
      [x, z] = toWorld(l.frame, (u0 + u1) / 2, (v0 + v1) / 2),
      door = l.doors[0]!.position,
      // Two and a half metres behind the door.
      k = 2.5 / Math.hypot(x - door[0], z - door[1]),
      ex = door[0] + (x - door[0]) * k,
      ez = door[1] + (z - door[1]) * k;
    const see = (sign: number) => {
      const camera = new PerspectiveCamera(68, 16 / 9, 0.1, 500);
      camera.position.set(ex, l.ground + 1.6, ez);
      camera.lookAt(
        ex + (door[0] - ex) * sign,
        l.ground + 1.6,
        ez + (door[1] - ez) * sign,
      );
      camera.updateMatrixWorld();
      o.look(
        camera.position,
        new Frustum().setFromProjectionMatrix(
          new Matrix4().multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse,
          ),
        ),
      );
      return o.outside;
    };
    expect(see(1)).toBe(true);
    expect(see(-1)).toBe(false);
  });

  test('the hall of F shows the outside through its terrace door', () => {
    const o = outlooks.find((x) => x.layout.buildingId === 'F')!,
      { layout: l } = o;
    expect(l.terraces).toHaveLength(2);
    for (const { passage: p, position, base } of l.terraces) {
      const [x, z] = toWorld(l.frame, p.u0 - 4, (p.v0 + p.v1) / 2);
      o.look({ x, y: base + 1.6, z });
      expect(o.outside).toBe(true);
      // Far out in front of the terrace, and the same distance behind the viewer.
      for (const [way, shows] of [
        [30, true],
        [-30, false],
      ] as const) {
        const a = x + (position[0] - x) * way,
          b = z + (position[1] - z) * way;
        expect(o.outThere(a - 1, b - 1, a + 1, b + 1)).toBe(shows);
      }
    }
  });

  test('the hall and the gallery of F see each other through the opening of the curved stair', () => {
    const o = outlooks.find((x) => x.layout.buildingId === 'F')!,
      { layout: l } = o,
      { rect: r, y0: base } = l.curve!,
      [x, z] = toWorld(l.frame, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2),
      up = l.floors.find((f) => f.floorId === l.curve!.toFloor)!.base;
    o.look({ x, y: base + 1.6, z });
    expect(o.sees(x, up + 1, z)).toBe(true);
    o.look({ x, y: up + 1.6, z });
    expect(o.sees(x, base + 1, z)).toBe(true);
  });

  test('from outside nothing is left out', () => {
    const o = outlooks[0]!;
    o.look({ x: 5000, y: 1.6, z: 5000 });
    expect(o.outside).toBe(true);
    expect(o.sees(0, 0, 0)).toBe(true);
    expect(o.outThere(0, 0, 1, 1)).toBe(true);
  });
});
