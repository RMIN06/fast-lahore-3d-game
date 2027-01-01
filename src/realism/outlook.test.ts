import { describe, expect, test } from 'vitest';
import { Frustum, Matrix4, PerspectiveCamera } from 'three';
import campusJson from '../../data/campus.json';
import { rng } from '../systems/npc';
import { inRect, toLocal, toWorld } from '../systems/interior';
import type { InteriorLayout, Rect } from '../systems/interior';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { passageRoutes } from '../dev/passage-route';
import { outlooksOf } from './outlook';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const outlooks = outlooksOf(interiorLayouts(campus));

type P = [u: number, y: number, v: number];

/** The same place in the frame of another block. */
function moved(from: InteriorLayout, to: InteriorLayout, [u, y, v]: P): P {
  const [a, b] = toLocal(to.frame, toWorld(from.frame, u, v));
  return [a, y, b];
}

/** Does a straight line from p to q meet a wall or a floor? Passages lead on into other blocks. */
const blocked = (l: InteriorLayout, p: P, q: P): boolean =>
  blockedBy(l, p, q) ||
  (l.links.length > 0 &&
    outlooks.some(
      ({ layout: x }) =>
        x !== l &&
        x.links.length > 0 &&
        blockedBy(x, moved(l, x, p), moved(l, x, q)),
    ));

function blockedBy(l: InteriorLayout, p: P, q: P): boolean {
  const at = (t: number): P => [
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
    p[2] + (q[2] - p[2]) * t,
  ];
  // Both faces count: a slanting look past a corner meets the thickness of the wall.
  for (const [w, face] of l.walls.flatMap((x) =>
    (x.thickness > 0.15 ? [0, -0.09, 0.09] : [0]).map((d) => [x, d] as const),
  )) {
    const upright = Math.abs(w.a[0] - w.b[0]) < 1e-6,
      line = (upright ? w.a[0] : w.a[1]) + face,
      [from, to] = upright ? [p[0], q[0]] : [p[2], q[2]];
    if (from < line === to < line) continue;
    const x = at((line - from) / (to - from)),
      s = upright ? x[2] : x[0],
      [a, b] = upright ? [w.a[1], w.b[1]] : [w.a[0], w.b[0]];
    // The floor of a passage may lie a step below the foot of its walls.
    const foot = w.y0 - 0.11;
    if (s > Math.min(a, b) && s < Math.max(a, b) && x[1] > foot && x[1] < w.y1)
      return true;
  }
  // The outer wall is whole from floor to floor, also over the doors and where an
  // opening in a floor reaches it: only a door, a terrace or a passage leads through.
  const { interior: i } = l,
    ways = [
      ...l.doors.map((d) => ({ r: d.vestibule, y: l.ground, h: d.height })),
      ...l.terraces.map((t) => ({
        r: t.passage,
        y: t.base,
        h: l.doors[0]!.height,
      })),
      // Passages to the next block, as wide as the wall is open there.
      ...l.links.map(({ side, from, to, floorId }) => {
        const at = i[side],
          { base, top } = l.floors.find((f) => f.floorId === floorId)!;
        return {
          r: side.startsWith('u')
            ? { u0: at, u1: at, v0: from, v1: to }
            : { u0: from, u1: to, v0: at, v1: at },
          y: base - 0.11,
          h: top - base,
        };
      }),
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
  // A floor is solid, its edges too: they close the gap over the wall below.
  for (const { rect: r, top, thickness } of l.slabs) {
    let from = 0,
      to = 1;
    for (const [k, low, high] of [
      [0, r.u0, r.u1],
      [1, top - thickness, top],
      [2, r.v0, r.v1],
    ] as const) {
      const way = q[k] - p[k];
      if (Math.abs(way) < 1e-9) {
        if (p[k] <= low || p[k] >= high) to = -1;
        continue;
      }
      const [t0, t1] = [(low - p[k]) / way, (high - p[k]) / way];
      from = Math.max(from, Math.min(t0, t1));
      to = Math.min(to, Math.max(t0, t1));
    }
    if (from < to) return true;
  }
  return false;
}

describe('what shows from inside a block', () => {
  test('every opening leads to a room, a hall or an entrance', () => {
    for (const { layout, spaces } of outlooks) {
      const out = spaces.filter((s) => s.ways.some((w) => w.to < 0));
      // The open walkway looks out through its arches.
      const open = layout.links.flatMap((l) =>
        (l.legs ?? []).flatMap((g, i) =>
          g.windows?.style === 'arcade' ? [`${l.id}:leg${i}`] : [],
        ),
      );
      for (const id of open) expect(out.map((s) => s.id)).toContain(id);
      // A gap that leads nowhere known would switch the hiding off for its neighbours.
      expect(
        out.filter((s) => s.kind !== 'vestibule').map((s) => s.id),
      ).toEqual(open);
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

  test('the eight-sided openings and both staircases of D show the floor above and below', () => {
    const o = outlooks.find((x) => x.layout.buildingId === 'D')!,
      { layout: l } = o,
      base = (id: string) => l.floors.find((f) => f.floorId === id)!.base;
    expect(l.exit).toBeDefined();
    const eight = l.voids.filter((v) => v.rect.corner);
    expect(eight.length).toBeGreaterThan(0);
    const middle = (r: Rect) =>
      toWorld(l.frame, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
    const holes = [
      ...eight.map(({ floorId, rect }) => ({
        rect,
        high: base(floorId),
        low: l.floors[l.floors.findIndex((f) => f.floorId === floorId) - 1]!
          .base,
      })),
      ...l.ramps.map((r) => ({
        rect: r === l.exit ? r.rect : l.shaft,
        high: base(r.toFloor),
        low: base(r.fromFloor),
      })),
    ];
    for (const { rect, low, high } of holes) {
      const [x, z] = middle(rect);
      o.look({ x, y: low + 1.6, z });
      expect(o.sees(x, high + 1, z)).toBe(true);
      o.look({ x, y: high + 1.6, z });
      expect(o.sees(x, low + 1, z)).toBe(true);
    }
    // All the way up the second stairs one is inside.
    const { rect: r, y0, y1 } = l.exit!;
    for (let t = 0; t <= 1; t += 0.02) {
      const [x, z] = toWorld(
        l.frame,
        r.u0 + (r.u1 - r.u0) * t,
        (r.v0 + r.v1) / 2,
      );
      o.look({ x, y: y0 + (y1 - y0) * t + 1.6, z });
      expect(o.inside, String(t)).toBe(true);
    }
  });

  test('a passage shows the next block, not the campus outside', () => {
    const layouts = interiorLayouts(campus);
    const routes = passageRoutes(layouts);
    expect(routes.length).toBeGreaterThan(2);
    for (const { id, points } of routes) {
      const ends = [points[0]!, points.at(-1)!];
      const homes = ends.map(([x, y, z]) =>
        outlooks.find((o) => {
          o.look({ x, y: y + 1.6, z });
          return o.inside;
        }),
      );
      expect(homes[0], id).toBeDefined();
      expect(homes[1], id).toBeDefined();
      expect(homes[0], id).not.toBe(homes[1]);
      // Standing anywhere on the way, one is in one of the two blocks, and in the
      // opening itself both show.
      let both = 0;
      for (let i = 1; i < points.length; i += 1)
        for (let t = 0; t <= 1; t += 0.05) {
          const [a, b] = [points[i - 1]!, points[i]!];
          const eye = {
            x: a[0] + (b[0] - a[0]) * t,
            y: a[1] + (b[1] - a[1]) * t + 1.6,
            z: a[2] + (b[2] - a[2]) * t,
          };
          let at = 0;
          for (const [k, o] of homes.entries()) {
            o!.look(eye);
            if (!o!.inside) continue;
            at += 1;
            if (o!.showsBlock(homes[1 - k]!.layout.buildingId)) both += 1;
          }
          expect(at, `${id} ${JSON.stringify(eye)}`).toBeGreaterThan(0);
        }
      expect(both, id).toBeGreaterThan(5);
    }
  });

  test('whoever a straight line reaches through a passage is seen', () => {
    const random = rng(11);
    let clear = 0,
      hidden = 0;
    const within = ({ rect: r, y0 }: (typeof outlooks)[0]['spaces'][0]): P => [
      r.u0 + (r.u1 - r.u0) * random(),
      y0 + 0.3 + random() * 1.8,
      r.v0 + (r.v1 - r.v0) * random(),
    ];
    for (const o of outlooks)
      for (const other of outlooks) {
        const l = o.layout,
          x = other.layout;
        const ids = l.links
          .filter((k) => k.leads.buildingId === x.buildingId)
          .map((k) => k.id);
        if (!ids.length) continue;
        // The passages themselves and the halls next to them.
        const beside = (all: typeof o.spaces) =>
          all.filter(
            (s) =>
              s.kind === 'corridor' ||
              ids.some((id) => s.id.startsWith(`${id}:`)),
          );
        const [here, there] = [beside(o.spaces), beside(other.spaces)];
        for (let i = 0; i < 1500; i += 1) {
          const eye = within(here[Math.floor(random() * here.length)]!),
            [ex, ez] = toWorld(l.frame, eye[0], eye[2]);
          o.look({ x: ex, y: eye[1], z: ez });
          for (let k = 0; k < 20; k += 1) {
            const to = within(there[Math.floor(random() * there.length)]!);
            const own = moved(x, l, to);
            if (Math.abs(own[1] - eye[1]) > 2.5) continue;
            if (blocked(l, eye, own)) {
              hidden += 1;
              continue;
            }
            clear += 1;
            const [tx, tz] = toWorld(x.frame, to[0], to[2]);
            const why = `${l.buildingId} ${eye.join()} -> ${x.buildingId} ${to.join()}`;
            expect(o.sees(tx, to[1], tz), why).toBe(true);
            expect(o.showsBlock(x.buildingId), why).toBe(true);
          }
        }
      }
    expect(clear).toBeGreaterThan(200);
    expect(hidden).toBeGreaterThan(200);
  });

  test('from outside nothing is left out', () => {
    const o = outlooks[0]!;
    o.look({ x: 5000, y: 1.6, z: 5000 });
    expect(o.outside).toBe(true);
    expect(o.sees(0, 0, 0)).toBe(true);
    expect(o.outThere(0, 0, 1, 1)).toBe(true);
  });
});
