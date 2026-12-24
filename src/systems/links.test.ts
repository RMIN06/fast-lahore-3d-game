import { beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import {
  linkViews,
  roomGates,
  seesFar,
  seesThrough,
} from '../realism/rooms-links';
import { planFloor } from '../realism/rooms-plan';
import type { Campus } from '../types/campus';
import { loadCampus } from '../world/campus-loader';
import {
  campusPhysics,
  INTERIOR_BLOCKS,
  interiorLayouts,
} from '../world/interiors';
import {
  floorAt,
  insideInterior,
  interiorColliders,
  roomAt,
  toWorld,
} from './interior';
import type { InteriorLayout, LinkEnd, Rect } from './interior';
import { linkCuts } from './links';
import { createPhysicsWorld, initRapier } from './physics';
import type { Rapier } from './physics';
import { FixedStepper, PlayerController } from './player-controller';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const block = (id: string) => layouts.find((l) => l.buildingId === id)!;
/** Every passage: the end that builds it and the other one. */
const passages = layouts.flatMap((l) =>
  l.links
    .filter((x) => x.legs)
    .map((near) => {
      const far = block(near.leads.buildingId);
      return { l, near, far, back: far.links.find((x) => x.id === near.id)! };
    }),
);
const middle = (r: Rect): [number, number] => [
  (r.u0 + r.u1) / 2,
  (r.v0 + r.v1) / 2,
];
const baseOf = (l: InteriorLayout, id: string) =>
  l.floors.find((f) => f.floorId === id)!.base;
/** Spot on the corridor behind an end, `d` m into the block and `aside` along its wall. */
function spot(l: InteriorLayout, x: LinkEnd, d: number, aside = 0) {
  const mid = (x.from + x.to) / 2 + aside,
    into = x.side.endsWith('0') ? 1 : -1,
    deep = x.way
      ? x.side.startsWith('v')
        ? x.way.v1 - x.way.v0
        : x.way.u1 - x.way.u0
      : 0,
    at = l.interior[x.side] + into * (deep + d);
  return x.side.startsWith('v')
    ? toWorld(l.frame, mid, at)
    : toWorld(l.frame, at, mid);
}
/** The way from one block into the other, corner by corner, `aside` of the middle line. */
function routeOf(p: (typeof passages)[number], aside = 0) {
  const legs = p.near.legs!;
  const corners = legs.slice(0, -1).map((leg, i) => {
    const a = leg.rect,
      b = legs[i + 1]!.rect;
    // The square where two legs meet.
    const alongU = a.u1 - a.u0 > a.v1 - a.v0;
    const [au, av] = middle(a),
      [bu, bv] = middle(b);
    return alongU ? toWorld(p.l.frame, bu, av) : toWorld(p.l.frame, au, bv);
  });
  return [
    spot(p.l, p.near, 1.2, aside),
    ...corners,
    spot(p.far, p.back, 4, aside),
  ];
}

describe('passages between blocks', () => {
  test('Block C leads into Block D over a low step', () => {
    expect(passages.map((p) => p.near.id)).toContain('c-d-1');
    for (const { l, near, far, back } of passages) {
      expect(back.leads).toEqual({
        buildingId: l.buildingId,
        floorId: near.floorId,
      });
      let y = baseOf(l, near.floorId);
      for (const leg of near.legs!) {
        const top = baseOf(l, near.floorId) + leg.rise;
        expect(Math.abs(top - y), near.id).toBeLessThan(0.17);
        y = top;
      }
      expect(Math.abs(baseOf(far, near.leads.floorId) - y)).toBeLessThan(0.17);
    }
  });

  test('the floor runs from wall to wall and nothing but the passage changes the other block', () => {
    for (const { l, near, far, back } of passages) {
      // The last leg ends exactly at the wall that the other block opens.
      const { rect } = near.legs!.at(-1)!,
        { side } = near.mouth!;
      const across = (near.from + near.to) / 2;
      const end =
        near.legs!.length === 1
          ? side.startsWith('v')
            ? toWorld(l.frame, across, rect[side])
            : toWorld(l.frame, rect[side], across)
          : toWorld(
              l.frame,
              ...((side.startsWith('v')
                ? [middle(rect)[0], rect[side]]
                : [rect[side], middle(rect)[1]]) as [number, number]),
            );
      expect(
        Math.hypot(end[0] - back.position[0], end[1] - back.position[2]),
        near.id,
      ).toBeLessThan(0.05);
      for (const leg of near.legs!)
        expect(insideInterior(l, toWorld(l.frame, ...middle(leg.rect)))).toBe(
          true,
        );
      expect(insideInterior(far, [back.position[0], back.position[2]])).toBe(
        true,
      );
    }
  });

  test('no room lies in the way, and the rooms beside it stay useful', () => {
    for (const { l, near } of passages) {
      if (!near.way) continue;
      const { way } = near,
        floor = l.floors.find((f) => f.floorId === near.floorId)!;
      for (const { rect: r, spaceId } of floor.rooms) {
        expect(
          Math.min(r.u1, way.u1) - Math.max(r.u0, way.u0) > 0.01 &&
            Math.min(r.v1, way.v1) - Math.max(r.v0, way.v0) > 0.01,
          spaceId,
        ).toBe(false);
        expect(r.u1 - r.u0, spaceId).toBeGreaterThan(4);
      }
      expect(
        roomAt(l, toWorld(l.frame, ...middle(way)), near.floorId),
      ).toBeUndefined();
    }
  });

  test('every piece is drawn, with walls at its sides and open ends', () => {
    for (const { l, near, far, back } of passages) {
      const cells = planFloor(
        l,
        l.floors.find((f) => f.floorId === near.floorId)!,
      );
      near.legs!.forEach((leg, i) => {
        const cell = cells.find((c) => c.id === `${near.id}:leg${i}`)!;
        expect(cell.y0).toBeCloseTo(baseOf(l, near.floorId) + leg.rise, 5);
      });
      const there = planFloor(
        far,
        far.floors.find((f) => f.floorId === back.floorId)!,
      ).filter((c) =>
        c.kind === 'corridor' || c.kind === 'hall'
          ? Math.abs(c.sides[back.side].at - far.interior[back.side]) < 0.12
          : false,
      );
      expect(
        there.some(
          ({ sides }) =>
            sides[back.side].open ||
            sides[back.side].openings.some(
              (o) => o.kind === 'open' && o.a < back.to && o.b > back.from,
            ),
        ),
        near.id,
      ).toBe(true);
    }
  });

  test('a passage that leads nowhere, needs stairs or cannot run straight is refused', () => {
    const changed = (edit: (c: Campus) => void) => {
      const copy = structuredClone(campus);
      copy.buildings.find((b) => b.id === 'C')!.links = [
        structuredClone(
          campus.buildings
            .find((b) => b.id === 'C')!
            .links!.find((x) => x.id === 'c-d-1')!,
        ),
      ];
      copy.buildings.find((b) => b.id === 'A')!.links = [];
      edit(copy);
      return () => linkCuts(copy, layouts);
    };
    const link = (c: Campus) =>
      c.buildings.find((b) => b.id === 'C')!.links![0]!;
    expect(changed(() => undefined)).not.toThrow();
    expect(changed((c) => (link(c).to = 'X'))).toThrow('leads nowhere');
    expect(changed((c) => (link(c).toFloor = '2'))).toThrow('need stairs');
    expect(changed((c) => (link(c).toFloor = 'G'))).toThrow('plain corridor');
  });
});

describe('walking through', () => {
  let R: Rapier;
  beforeAll(async () => {
    R = await initRapier();
  });
  const physics = campusPhysics(campus);

  /** Walks a route frame by frame, like PlayerRig does, and returns where it ended. */
  function walk(
    route: [number, number][],
    y: number,
    frames: number,
    sprint: boolean,
  ) {
    const world = createPhysicsWorld(R, physics.colliders, {
      groundCenter: [0, 60],
      groundHalfSize: 250,
      groundHoles: physics.groundHoles,
    });
    const [x0, z0] = route[0]!;
    const player = new PlayerController(R, world, [x0, y + 0.05, z0]),
      stepper = new FixedStepper();
    let lowest = Infinity,
      highest = -Infinity,
      next = 1,
      time = 0;
    while (next < route.length && time < 40) {
      const [x, , z] = player.feet(),
        [tx, tz] = route[next]!;
      if (Math.hypot(tx - x, tz - z) < 0.35) {
        next += 1;
        continue;
      }
      const yaw = Math.atan2(-(tx - x), -(tz - z));
      time += 1 / frames;
      for (let n = stepper.advance(1 / frames); n > 0; n -= 1)
        player.step(1 / 60, { forward: 1, right: 0, sprint, jump: false, yaw });
      const feet = player.feet()[1];
      lowest = Math.min(lowest, feet);
      highest = Math.max(highest, feet);
    }
    const feet = player.feet();
    world.free();
    return { feet, lowest, highest, arrived: next === route.length };
  }

  for (const p of passages)
    for (const frames of [20, 60])
      test(
        `${p.near.id}: both ways at ${frames} pictures a second, in the middle and along the walls`,
        { timeout: 120_000 },
        () => {
          const from = baseOf(p.l, p.near.floorId),
            to = baseOf(p.far, p.back.floorId);
          for (const aside of [0, 0.7, -0.7])
            for (const sprint of [false, true]) {
              const route = routeOf(p, aside);
              for (const [way, start, end] of [
                [route, from, to],
                [[...route].reverse(), to, from],
              ] as const) {
                const r = walk([...way], start, frames, sprint);
                const what = `${aside} ${sprint} ${start}`;
                expect(r.arrived, what).toBe(true);
                expect(r.feet[1], what).toBeCloseTo(end, 1);
                expect(r.lowest, what).toBeGreaterThan(
                  Math.min(from, to) - 0.05,
                );
                expect(r.highest, what).toBeLessThan(Math.max(from, to) + 0.12);
              }
            }
        },
      );
});

describe('what a passage shows', () => {
  const views = linkViews(layouts);
  const looks = (id: string, x: number, y: number, z: number, link: string) => {
    const view = views.find(
      (v) => v.buildingId === id && v.gates.length && links(v) === link,
    )!;
    const l = block(id);
    return seesFar(view, l, roomGates(l), { x, y, z });
  };
  const links = (v: (typeof views)[number]) => {
    const l = block(v.buildingId);
    return l.links.find(
      (x) =>
        x.floorId === v.floorId &&
        x.leads.buildingId === v.far.buildingId &&
        x.leads.floorId === v.far.floorId,
    )!.id;
  };

  test('the next block is drawn from the passage and before it, and not from far away', () => {
    const c = block('C'),
      d = block('D');
    const near = c.links.find((x) => x.id === 'c-d-1')!,
      back = d.links.find((x) => x.id === 'c-d-1')!;
    const y = baseOf(c, '1') + 1.6;
    const at = (d0: number, aside = 0): [number, number, number] => {
      const [x, z] = spot(c, near, d0, aside);
      return [x, y, z];
    };
    expect(looks('C', ...at(-6), 'c-d-1')).toBe(true);
    expect(looks('C', ...at(1.2), 'c-d-1')).toBe(true);
    // Four metres further along the corridor the passage is only a slanted slot.
    expect(looks('C', ...at(1.2, 5), 'c-d-1')).toBe(false);
    // On the floor above and below nothing of it can be seen.
    const [x, , z] = at(1.2);
    expect(looks('C', x, y + 3.6, z, 'c-d-1')).toBe(false);
    // From D the passage lies at the end of the corridor.
    const there = spot(d, back, 15);
    expect(looks('D', there[0], baseOf(d, '1') + 1.6, there[1], 'c-d-1')).toBe(
      true,
    );
    // Not from the room furthest from it.
    const last = d.floors
      .find((f) => f.floorId === '1')!
      .rooms.reduce((a, b) => (b.rect.u0 > a.rect.u0 ? b : a));
    const [rx, rz] = toWorld(d.frame, ...middle(last.rect));
    expect(looks('D', rx, baseOf(d, '1') + 1.6, rz, 'c-d-1')).toBe(false);
  });

  test('openings behind the eye or out of line hide what is behind them', () => {
    const near = [-1, 2, 1, 2] as const,
      far = [-1, 10, 1, 10] as const;
    expect(seesThrough(0, 0, [near, far])).toBe(true);
    expect(seesThrough(0, 4, [near, far])).toBe(false);
    expect(seesThrough(0, 4, [near, far], 1)).toBe(true);
    expect(seesThrough(8, 0, [near, far])).toBe(false);
  });
});

test('blocks without a passage are built exactly as before', () => {
  for (const id of INTERIOR_BLOCKS) {
    const l = block(id);
    if (l.links.length) continue;
    expect(interiorColliders(l).length).toBeGreaterThan(0);
    expect(floorAt(l, l.ground).level).toBe(0);
  }
});
