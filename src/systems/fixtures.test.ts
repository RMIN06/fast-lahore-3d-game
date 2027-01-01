import { describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import cafeJson from '../../data/details/cafe.json';
import courtyardJson from '../../data/details/courtyard.json';
import northJson from '../../data/details/north.json';
import outdoorJson from '../../data/details/outdoor.json';
import seatsJson from '../../data/details/seats.json';
import southJson from '../../data/details/south.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import {
  campusFixtures,
  campusFurniture,
  gamesTables,
  seatColumns,
  seatRows,
} from './fixtures';
import type { FixtureKind } from './fixtures';
import { pointInPolygon } from './campus-geometry';
import { SOLID } from './furniture-colliders';
import { HALLS } from './halls';
import { hasDoorLeaf, toLocal, toWorld } from './interior';
import type { InteriorLayout, Rect } from './interior';
import { picturesOn, planFloor } from '../realism/rooms-plan';
import { SIGN_SIZE } from '../realism/rooms-signs';
import { ROOM_STYLES } from '../realism/rooms-style';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const fixtures = campusFixtures(campus, layouts);
const rooms = layouts.flatMap((l) => l.floors.flatMap((f) => f.rooms));
const of = (kind: FixtureKind, where: { spaceId?: string; areaId?: string }) =>
  fixtures.filter(
    (f) =>
      f.kind === kind &&
      (!where.spaceId || f.spaceId === where.spaceId) &&
      (!where.areaId || f.areaId === where.areaId),
  );

describe('generated fixtures', () => {
  test('ids are unique and generation is deterministic', () => {
    expect(new Set(fixtures.map((f) => f.id)).size).toBe(fixtures.length);
    expect(campusFixtures(campus, layouts)).toBe(fixtures);
  });
  test('labs 13 to 18 have 25 computers on each side of a walkway to the board', () => {
    for (const layout of layouts)
      for (const room of layout.floors.flatMap((f) => f.rooms)) {
        if (!/^F-3-CSLAB/.test(room.spaceId)) continue;
        const alongU = Math.abs(room.doorFacing.u) > 0.5;
        const across = fixtures
          .filter((f) => f.kind === 'pc' && f.spaceId === room.spaceId)
          .map(({ position: [x, , z] }) => {
            const [u, v] = toLocal(layout.frame, [x, z]);
            return alongU ? v - room.door.v : u - room.door.u;
          });
        expect(
          across.filter((a) => a < 0),
          room.spaceId,
        ).toHaveLength(25);
        expect(
          across.filter((a) => a > 0),
          room.spaceId,
        ).toHaveLength(25);
        // Half a desk is 0.39 m: 1.2 m stay free between the two sides.
        expect(Math.min(...across.map(Math.abs))).toBeGreaterThan(0.98);
      }
  });

  test('classrooms, labs and halls have seats or PCs and a lectern', () => {
    for (const room of rooms) {
      const want: FixtureKind | undefined =
        room.kind === 'lab' && room.seating !== 'machines'
          ? 'pc'
          : ['classroom', 'lab', 'auditorium', 'seminar_hall'].includes(
                room.kind,
              )
            ? 'seat'
            : undefined;
      if (!want) continue;
      expect(
        of(want, { spaceId: room.spaceId }).length,
        room.spaceId,
      ).toBeGreaterThan(0);
      expect(
        of('lectern', { spaceId: room.spaceId }),
        room.spaceId,
      ).toHaveLength(1);
    }
  });
  test('library: issue desk, 36 coded shelves, study seats; cafe and offices have counters', () => {
    const shelves = of('shelf', { spaceId: 'E-G-LIBRARY' });
    expect(shelves).toHaveLength(36);
    expect(new Set(shelves.map((s) => s.code)).size).toBe(36);
    expect(of('counter', { spaceId: 'E-G-LIBRARY' })).toHaveLength(1);
    expect(of('seat', { spaceId: 'E-G-LIBRARY' }).length).toBeGreaterThan(0);
    for (const id of [
      'F-G-CAFE',
      'F-1-ACADEMICOFFICE',
      'F-1-FACULTYOFFICES',
      'C-G-MEDICAL',
    ])
      expect(of('counter', { spaceId: id }), id).toHaveLength(1);
    expect(
      of('desk', { spaceId: 'F-1-FACULTYOFFICES' }).length,
    ).toBeGreaterThan(0);
  });
  test('fixtures in rooms lie inside their room and building', () => {
    for (const f of fixtures.filter((x) => x.spaceId && x.kind !== 'door')) {
      const room = rooms.find((r) => r.spaceId === f.spaceId)!;
      expect(
        pointInPolygon([f.position[0], f.position[2]], room.polygon),
        f.id,
      ).toBe(true);
      expect(f.position[1]).toBe(room.anchor[1]);
    }
  });
  test('outdoor areas: lawn benches, cafe/shop counters, prayer spaces, parking', () => {
    for (const area of campus.areas.filter((a) => a.polygon)) {
      const inArea = fixtures.filter((f) => f.areaId === area.id);
      // Real benches and chairs stand where they are drawn, some beside their area.
      const drawn = seatsJson.spots.some((s) => s.area === area.id);
      for (const f of drawn ? [] : inArea)
        expect(
          pointInPolygon([f.position[0], f.position[2]], area.polygon!),
          f.id,
        ).toBe(true);
      if (area.kind === 'lawn')
        expect(
          of('bench', { areaId: area.id }).length,
          area.id,
        ).toBeGreaterThan(0);
      if (area.kind === 'cafe' || area.kind === 'shop')
        expect(of('counter', { areaId: area.id }), area.id).toHaveLength(
          area.id === 'new-cafe' ? 4 : 1,
        );
      if (area.kind === 'masjid')
        expect(of('prayer', { areaId: area.id }).length).toBeGreaterThan(0);
      if (area.kind === 'prayer') {
        // One row, everybody facing west.
        const row = of('prayer', { areaId: area.id });
        expect(row.length).toBeGreaterThanOrEqual(6);
        for (const f of row) expect(Math.sin(f.yaw)).toBeGreaterThan(0.95);
      }
    }
  });
  test('outdoor seats and counters are the drawn ones (run art/seats.py after moving them)', () => {
    const benches = seatsJson.spots.filter((s) => s.kind === 'bench');
    const data =
      cafeJson.benches.length +
      courtyardJson.benches.length +
      northJson.furniture.benches.length +
      northJson.shortcut.benches.length +
      northJson.walkways.benches.length +
      southJson.furniture.benches.length +
      2; // stone benches
    // Up to three stand with a hedge at the knees.
    expect(data - benches.length).toBeGreaterThanOrEqual(0);
    expect(data - benches.length).toBeLessThanOrEqual(3);
    // Every bench lies on its collision box, looking square out of it.
    for (const b of benches) {
      const box = outdoorJson.solids.find(
        ([x, z, , w, , , turn]) =>
          Math.hypot(x! - b.x, z! - b.z) < 0.22 &&
          w! < 2 &&
          Math.abs(Math.sin(b.yaw - turn!)) < 0.02,
      );
      expect(box, `${b.area} ${b.x} ${b.z}`).toBeDefined();
    }
    // Four chairs round each cafe table, looking roughly at it.
    const [ux, uz] = cafeJson.frame.axis as [number, number];
    const chairs = of('seat', { areaId: 'new-cafe' });
    expect(chairs).toHaveLength(cafeJson.tables.length * 4);
    for (const [a, b] of cafeJson.tables as [number, number, number][]) {
      const x = ux * a - uz * b,
        z = uz * a + ux * b;
      const round = chairs.filter(
        (c) => Math.hypot(c.position[0] - x, c.position[2] - z) < 0.9,
      );
      expect(round).toHaveLength(4);
      for (const c of round) {
        const dx = x - c.position[0],
          dz = z - c.position[2];
        const ahead = -Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz;
        expect(ahead / Math.hypot(dx, dz), c.id).toBeGreaterThan(0.85);
      }
    }
    // Nothing of ours is drawn on top of them.
    const items = campusFurniture(campus, layouts);
    expect(
      items.filter(
        (i) =>
          !i.buildingId &&
          (i.model === 'bench_park' || i.model === 'counter_cafe'),
      ),
    ).toEqual([]);
  });
  test('there is room to stand in front of every shelf and indoor counter', () => {
    for (const f of fixtures) {
      if (!f.spaceId || (f.kind !== 'shelf' && f.kind !== 'counter')) continue;
      const room = rooms.find((r) => r.spaceId === f.spaceId)!;
      // The task teleport and players stand one metre in front.
      const x = f.position[0] - Math.sin(f.yaw),
        z = f.position[2] - Math.cos(f.yaw);
      expect(pointInPolygon([x, z], room.polygon), f.id).toBe(true);
    }
  });
  test('every room with a doorway has one door', () => {
    const doors = fixtures.filter((f) => f.kind === 'door');
    expect(doors.length).toBeGreaterThan(90);
    expect(new Set(doors.map((d) => d.spaceId)).size).toBe(doors.length);
  });
});

describe('drawn furniture', () => {
  const items = campusFurniture(campus, layouts);
  /** Flat on a wall or hanging from the ceiling, so never in the way. */
  const flat = new Set([
    'notice_board',
    'wall_clock',
    'whiteboard',
    'screen_pull',
    'projector',
    'fan_ceiling',
    'mirror',
    'extinguisher',
    'bay_lines',
  ]);
  const standing = items.filter((i) => i.buildingId && !flat.has(i.model));

  test('is deterministic and stays inside its room', () => {
    expect(campusFurniture(campus, layouts)).toBe(items);
    const polygons = new Map(rooms.map((r) => [r.spaceId, r.polygon]));
    const outside = items.filter(
      (i) =>
        i.spaceId &&
        !pointInPolygon(
          [i.position[0], i.position[2]],
          polygons.get(i.spaceId)!,
        ),
    );
    expect(outside.map((i) => `${i.spaceId} ${i.model}`)).toEqual([]);
  });

  test('every doorway is clear for 1.1 m on both sides', () => {
    const blocked: string[] = [];
    for (const l of layouts)
      for (const floor of l.floors) {
        const here = standing.filter(
          (i) => i.buildingId === l.buildingId && i.floorId === floor.floorId,
        );
        for (const r of floor.rooms.filter(hasDoorLeaf)) {
          const [x, z] = toWorld(l.frame, r.door.u, r.door.v);
          for (const i of here)
            if (Math.hypot(i.position[0] - x, i.position[2] - z) < 1.1)
              blocked.push(`${r.spaceId} ${i.model}`);
        }
      }
    expect(blocked).toEqual([]);
  });

  test('boards never hang over a window or doorway', () => {
    const over: string[] = [];
    let boards = 0;
    for (const l of layouts)
      for (const floor of l.floors) {
        const sides = planFloor(l, floor).flatMap((c) =>
          Object.values(c.sides),
        );
        for (const i of items) {
          if (i.model !== 'notice_board' || i.buildingId !== l.buildingId)
            continue;
          if (i.floorId !== floor.floorId) continue;
          boards += 1;
          const [u, v] = toLocal(l.frame, [i.position[0], i.position[2]]);
          for (const s of sides) {
            const [at, t] = s.name[0] === 'v' ? [v, u] : [u, v];
            if (Math.abs(s.at - at) > 0.08) continue;
            if (
              s.openings.some(
                (o) =>
                  o.a < t + 0.75 && o.b > t - 0.75 && o.y0 < 2 && o.y1 > 1.1,
              )
            )
              over.push(`${i.spaceId ?? i.floorId} ${s.name}`);
          }
        }
      }
    expect(boards).toBeGreaterThan(50);
    expect(over).toEqual([]);
  });

  test('classrooms keep a way from the door to the front', () => {
    for (const l of layouts)
      for (const r of l.floors.flatMap((f) => f.rooms)) {
        if (r.kind !== 'classroom') continue;
        const seats = of('seat', { spaceId: r.spaceId });
        const width =
          Math.abs(r.doorFacing.u) > 0.5
            ? r.rect.v1 - r.rect.v0
            : r.rect.u1 - r.rect.u0;
        if (width < 7.6) continue; // one block with side aisles instead
        if (r.seating === 'long_desks') {
          // The door is beside the boards: the whole strip before them stays free.
          for (const s of seats)
            expect(
              Math.abs(
                toLocal(l.frame, [s.position[0], s.position[2]])[1] - r.door.v,
              ),
              s.id,
            ).toBeGreaterThan(3.5);
          continue;
        }
        const [x, z] = toWorld(l.frame, r.door.u, r.door.v);
        const f = l.frame,
          d = r.doorFacing;
        // Distance of each seat from the line through the middle of the room.
        const ax = f.u[0] * d.v - f.v[0] * d.u,
          az = f.u[1] * d.v - f.v[1] * d.u;
        const mid = (r.anchor[0] - x) * ax + (r.anchor[2] - z) * az;
        for (const s of seats)
          expect(
            Math.abs((s.position[0] - x) * ax + (s.position[2] - z) * az - mid),
            s.id,
          ).toBeGreaterThan(0.9);
      }
  });

  test('basement bays hold cars and bikes, never on a bay you can use', () => {
    const vehicles = items.filter(
      (i) => i.model.startsWith('car_') || i.model === 'bike',
    );
    for (const id of ['F-B1-FACULTYPARK', 'F-B2-STUDENTPARK']) {
      const here = vehicles.filter((v) => v.spaceId === id);
      const cars = here.filter((v) => v.model !== 'bike');
      expect(cars.length, id).toBeGreaterThan(20);
      expect(here.length, id).toBeGreaterThan(cars.length);
      const free = of('bay', { spaceId: id });
      expect(free, id).toHaveLength(4);
      for (const v of here) {
        for (const b of free)
          expect(
            Math.hypot(
              v.position[0] - b.position[0],
              v.position[2] - b.position[2],
            ),
            id,
          ).toBeGreaterThan(1.9);
        for (const w of cars)
          if (v !== w)
            expect(
              Math.hypot(
                v.position[0] - w.position[0],
                v.position[2] - w.position[2],
              ),
              id,
            ).toBeGreaterThan(1.7);
      }
    }
    expect(vehicles.every((v) => v.spaceId?.endsWith('PARK'))).toBe(true);
  });

  test('games tables are empty, have facing seats and unique ids', () => {
    const tables = gamesTables(campus, layouts);
    expect(tables.length).toBeGreaterThan(0);
    expect(new Set(tables.map((t) => t.id)).size).toBe(tables.length);
    for (const t of tables) {
      expect([2, 4]).toContain(t.seats.length);
      for (const s of t.seats) {
        // One step ahead of the seat is the middle of the table.
        const reach = Math.hypot(
          s.position[0] - t.position[0],
          s.position[2] - t.position[2],
        );
        expect(reach).toBeCloseTo(0.68, 5);
        expect(s.position[0] - Math.sin(s.yaw) * reach).toBeCloseTo(
          t.position[0],
          5,
        );
        expect(s.position[2] - Math.cos(s.yaw) * reach).toBeCloseTo(
          t.position[2],
          5,
        );
      }
    }
  });
});

describe('room for everything', () => {
  /** Things without a collision box: half width, front, back (m), measured from furniture.glb. */
  const LOOSE: Record<string, readonly [number, number, number]> = {
    chair_shell: [0.23, -0.25, 0.28],
    chair_tablet: [0.23, -0.25, 0.28],
    chair_swivel: [0.3, -0.31, 0.33],
    chair_office: [0.32, -0.31, 0.37],
    chair_bent: [0.27, -0.29, 0.34],
    chair_cafe: [0.25, -0.26, 0.3],
    stool_low: [0.17, -0.17, 0.17],
    stool_lab: [0.2, -0.2, 0.2],
    bin_blue: [0.255, -0.29, 0.3],
    bin_small: [0.15, -0.15, 0.15],
    // Pots only: leaves may touch things.
    plant_palm_pot: [0.24, -0.24, 0.24],
    plant_palm_drum: [0.24, -0.24, 0.24],
    plant_palm_box: [0.25, -0.25, 0.25],
    plant_pothos_pot: [0.24, -0.24, 0.24],
    plant_pothos_drum: [0.22, -0.24, 0.24],
    aud_seat: [0.29, -0.27, 0.34],
    seat_class: [0.28, -0.24, 0.27],
    whiteboard: [1.52, -0.1, 0],
    notice_board: [0.77, -0.035, 0],
    mirror: [0.42, -0.025, 0],
    extinguisher: [0.1, -0.19, 0],
  };
  /** Bottom and top of hanging things; everything else stands on the floor. */
  const HANGS: Record<string, readonly [number, number]> = {
    whiteboard: [0.88, 2.11],
    notice_board: [1.04, 2.06],
    mirror: [1.07, 1.97],
    extinguisher: [0.62, 1.53],
  };
  interface Box {
    x: number;
    z: number;
    /** Half sizes along the two axes. */
    a: number;
    b: number;
    cos: number;
    sin: number;
    low: number;
    high: number;
    name: string;
  }
  const items = campusFurniture(campus, layouts).flatMap((i) => {
    const big = SOLID[i.model],
      [half, front, back] = LOOSE[i.model] ??
        (big && [big[0] / 2, big[1], big[2]]) ?? [0, 0, 0];
    // Parked bikes stand handlebar to handlebar.
    if (!half || !i.buildingId || i.model === 'bike') return [];
    const cos = Math.cos(i.yaw),
      sin = Math.sin(i.yaw),
      ahead = (front + back) / 2,
      [low, high] = HANGS[i.model] ?? [0, big?.[3] ?? 0.85];
    const box: Box = {
      x: i.position[0] + sin * ahead,
      z: i.position[2] + cos * ahead,
      a: half,
      b: (back - front) / 2,
      cos,
      sin,
      low,
      high,
      name: i.model,
    };
    return [{ ...i, box }];
  });
  /** How deep two turned boxes are in each other (m); 0 = apart. */
  const overlap = (p: Box, q: Box) => {
    if (p.low >= q.high || q.low >= p.high) return 0;
    const dx = q.x - p.x,
      dz = q.z - p.z;
    if (Math.hypot(dx, dz) > Math.hypot(p.a, p.b) + Math.hypot(q.a, q.b))
      return 0;
    const reach = (o: Box, x: number, z: number) =>
      o.a * Math.abs(o.cos * x - o.sin * z) +
      o.b * Math.abs(o.sin * x + o.cos * z);
    let least = Infinity;
    for (const [x, z] of [
      [p.cos, -p.sin],
      [p.sin, p.cos],
      [q.cos, -q.sin],
      [q.sin, q.cos],
    ] as const)
      least = Math.min(
        least,
        reach(p, x, z) + reach(q, x, z) - Math.abs(dx * x + dz * z),
      );
    return Math.max(0, least);
  };
  const boxOf = (l: InteriorLayout, r: Rect, name: string): Box => {
    const [x, z] = toWorld(l.frame, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
    const [cos, down] = l.frame.u;
    return {
      x,
      z,
      a: (r.u1 - r.u0) / 2,
      b: (r.v1 - r.v0) / 2,
      cos,
      sin: -down,
      low: 0,
      high: 2.1,
      name,
    };
  };
  const onFloor = (building: string, floor: string) =>
    items.filter((i) => i.buildingId === building && i.floorId === floor);
  const floors = layouts.flatMap((l) => l.floors.map((f) => [l, f] as const));

  test('130 places on benches in the Seminar Hall, wooden chairs in the old auditorium', () => {
    const models = (id: string, model: string) =>
      items.filter((i) => i.spaceId === id && i.model === model).length;
    // Three people on a bench; the last one is not full.
    expect(models('C-2-SEMINARHALL', 'bench_wood')).toBe(Math.ceil(130 / 3));
    expect(models('C-2-SEMINARHALL', 'aud_seat')).toBe(0);
    expect(models('D-G-OLDHALL', 'chair_bent')).toBeGreaterThan(25);
    expect(models('D-G-OLDHALL', 'aud_seat')).toBe(0);
  });

  test('no two pieces of furniture stand in each other', () => {
    // Chairs are pushed a little under their table.
    const under = (p: string, q: string) =>
      p.startsWith('chair') &&
      /^(desk|table|lab_bench|lab_desk|carrel)/.test(q);
    const bad: string[] = [];
    for (const [l, f] of floors) {
      const here = onFloor(l.buildingId, f.floorId);
      here.forEach((p, k) => {
        for (const q of here.slice(k + 1)) {
          if (p.spaceId !== q.spaceId) continue;
          const [m, n] = [p.model, q.model];
          const most = under(m, n) || under(n, m) ? 0.2 : 0.06;
          const deep = overlap(p.box, q.box);
          if (deep > most)
            bad.push(
              `${p.spaceId ?? f.label}: ${m} in ${n}, ${deep.toFixed(2)}`,
            );
        }
      });
    }
    expect(bad).toEqual([]);
  });

  test('nothing stands in a wall, a column, the stairs or an opening in the floor', () => {
    const bad: string[] = [];
    for (const [l, f] of floors) {
      const wall = (w: InteriorLayout['walls'][number]): Rect => {
        const alongU = Math.abs(w.a[1] - w.b[1]) < 0.01,
          t = w.thickness / 2;
        return {
          u0: Math.min(w.a[0], w.b[0]) - (alongU ? 0 : t),
          u1: Math.max(w.a[0], w.b[0]) + (alongU ? 0 : t),
          v0: Math.min(w.a[1], w.b[1]) - (alongU ? t : 0),
          v1: Math.max(w.a[1], w.b[1]) + (alongU ? t : 0),
        };
      };
      const mine = (x: { floorId: string }) => x.floorId === f.floorId;
      const solid = [
        ...l.walls
          .filter((w) => w.y0 < f.base + 0.5 && w.y1 > f.base + 0.5)
          .map((w) => boxOf(l, wall(w), 'wall')),
        ...l.screens.filter(mine).map((w) => boxOf(l, wall(w), 'glass')),
        ...l.columns.filter(mine).map((c) => boxOf(l, c.rect, 'column')),
        ...l.voids.filter(mine).map((o) => boxOf(l, o.rect, 'opening')),
        ...(l.ramps.length ? [boxOf(l, l.shaft, 'stairs')] : []),
      ];
      for (const i of onFloor(l.buildingId, f.floorId))
        for (const s of solid)
          if (overlap(i.box, s) > 0.04)
            bad.push(`${i.spaceId ?? f.label}: ${i.model} in ${s.name}`);
    }
    expect(bad).toEqual([]);
  });

  test('doors open freely and the way in is clear', () => {
    const bad: string[] = [];
    for (const [l, f] of floors) {
      const here = onFloor(l.buildingId, f.floorId);
      for (const r of f.rooms.filter(hasDoorLeaf)) {
        const { u, v } = r.door,
          side = r.doorFacing;
        // 1.2 m in the corridor; in the room the open leaves (0.7 m) and one step more.
        for (const [half, out, into] of [
          [0.76, 1.2, 0.75],
          [0.6, 0, 1.3],
        ] as const) {
          const along = (at: number, dir: number): [number, number] => {
            const ends = [at + dir * out, at - dir * into];
            return dir
              ? [Math.min(...ends), Math.max(...ends)]
              : [at - half, at + half];
          };
          const [u0, u1] = along(u, side.u),
            [v0, v1] = along(v, side.v);
          const free = boxOf(l, { u0, u1, v0, v1 }, 'door');
          for (const i of here)
            if (overlap(i.box, free) > 0.03)
              bad.push(`${r.spaceId}: ${i.model} at the door`);
        }
      }
      if (f.level === 0)
        for (const d of l.doors) {
          const way = boxOf(l, d.vestibule, 'entrance');
          for (const i of here)
            if (overlap(i.box, way) > 0.03)
              bad.push(`${l.buildingId} ${d.id}: ${i.model} in the entrance`);
        }
    }
    expect(bad).toEqual([]);
  });
});

describe('halls', () => {
  const at = (l: InteriorLayout, i: { position: readonly number[] }) =>
    toLocal(l.frame, [i.position[0]!, i.position[2]!]);
  test('nothing stands where people walk through a big hall', () => {
    for (const hall of HALLS) {
      const l = layouts.find((x) => x.buildingId === hall.building)!;
      const here = campusFurniture(campus, layouts).filter(
        (i) =>
          i.buildingId === hall.building &&
          i.floorId === hall.floor &&
          i.spaceId === hall.room,
      );
      for (const [[u0, v0], [u1, v1]] of hall.ways)
        for (const i of here) {
          const [u, v] = at(l, i),
            [du, dv] = [u1 - u0, v1 - v0];
          const t = Math.min(
            1,
            Math.max(0, ((u - u0) * du + (v - v0) * dv) / (du * du + dv * dv)),
          );
          const gap = Math.hypot(u - u0 - t * du, v - v0 - t * dv);
          const [w, front, back] = SOLID[i.model] ?? [0.5, -0.25, 0.25];
          if (/board|clock|extinguisher/.test(i.model)) continue;
          expect(
            gap,
            `${hall.building}: ${i.model} at ${u.toFixed(1)}, ${v.toFixed(1)}`,
          ).toBeGreaterThan(0.4 + Math.min(w, back - front) / 2);
        }
    }
  });
  test('the hall of the library is a reading hall, with places to sit', () => {
    const items = campusFurniture(campus, layouts).filter(
      (i) => i.buildingId === 'E' && !i.spaceId,
    );
    const count = (model: string) =>
      items.filter((i) => i.model === model).length;
    expect(count('table_library')).toBe(8);
    expect(count('bookshelf')).toBe(8);
    expect(count('counter_library')).toBe(2);
    expect(count('table_reading')).toBe(6);
    expect(count('notice_board')).toBeGreaterThan(0);
    const seats = fixtures.filter((f) => f.id.startsWith('seat:hall-E-G:'));
    expect(seats).toHaveLength(72);
  });
});

describe('rooms open to the hall', () => {
  const items = campusFurniture(campus, layouts);

  test('wall things and doors always have a wall or a glass front', () => {
    const wall = new Set([
      'notice_board',
      'wall_clock',
      'whiteboard',
      'extinguisher',
      'mirror',
    ]);
    const bad: string[] = [];
    for (const layout of layouts)
      for (const floor of layout.floors) {
        const sides = planFloor(layout, floor).flatMap((c) =>
          Object.values(c.sides).filter((s) => !s.open),
        );
        const backed = ([x, , z]: readonly number[]) => {
          const [u, v] = toLocal(layout.frame, [x!, z!]);
          return sides.some((s) => {
            const [at, t] = s.name[0] === 'u' ? [u, v] : [v, u];
            return Math.abs(at - s.at) < 0.3 && t > s.from && t < s.to;
          });
        };
        const here = (f: { buildingId?: string; floorId?: string }) =>
          f.buildingId === layout.buildingId && f.floorId === floor.floorId;
        for (const i of items)
          if (wall.has(i.model) && here(i) && !backed(i.position))
            bad.push(`${i.spaceId ?? floor.label}: ${i.model}`);
        for (const f of fixtures)
          if (f.kind === 'door' && here(f) && !backed(f.position))
            // The door of the cafe stands in its glass front.
            if (!layout.screens.some((w) => w.floorId === floor.floorId))
              bad.push(f.id);
      }
    expect(bad).toEqual([]);
  });

  test('their furniture is marked, so it is drawn for people in the hall', () => {
    // The shop is seen through its window.
    const open = rooms
      .filter((r) => r.open || r.kind === 'shop')
      .map((r) => r.spaceId);
    expect(open).toEqual(
      expect.arrayContaining([
        'F-B2-STUDENTPARK',
        'D-G-BENCHES',
        'E-G-LIBRARY',
        'F-G-BOOKSHOP',
      ]),
    );
    for (const i of items)
      expect(Boolean(i.open)).toBe(open.includes(i.spaceId ?? ''));
  });
});

describe('receptions', () => {
  test('a hall has one reception at most: the panelled front or a desk', () => {
    const desks = campusFurniture(campus, layouts).filter(
      (i) => i.model === 'reception' && !i.spaceId,
    );
    expect(desks.length).toBeGreaterThan(0);
    for (const l of layouts)
      for (const { floorId } of l.floors) {
        const own = desks.filter(
          (i) => i.buildingId === l.buildingId && i.floorId === floorId,
        ).length;
        const front = ROOM_STYLES.receptions[l.buildingId]?.floor === floorId;
        expect(
          own + (front ? 1 : 0),
          `${l.buildingId} ${floorId}`,
        ).toBeLessThanOrEqual(1);
      }
  });
  test('the hanging sign and the water cooler stand clear of panels, pictures and openings', () => {
    for (const [id, front] of Object.entries(ROOM_STYLES.receptions)) {
      const layout = layouts.find((l) => l.buildingId === id)!,
        floor = layout.floors.find((f) => f.floorId === front.floor)!,
        hall = planFloor(layout, floor).find((c) => c.kind === 'hall')!,
        side = hall.sides[front.side];
      const free = (mid: number, half: number, taken: [number, number][]) =>
        taken.every(([a, b]) => mid + half <= a || mid - half >= b);
      const panel = side.from + front.panel[0];
      const sign = side.from + front.sign,
        cooler = side.from + front.cooler;
      expect(
        free(
          sign,
          SIGN_SIZE.offices[0] / 2,
          picturesOn(id, front.floor, hall, front.side).map((p) => [p.a, p.b]),
        ),
        id,
      ).toBe(true);
      expect(
        free(cooler, SOLID.water_cooler![0] / 2, [
          [panel, panel + front.panel[1]],
          ...side.openings.map((o): [number, number] => [o.a, o.b]),
        ]),
        id,
      ).toBe(true);
      expect(cooler + SOLID.water_cooler![0] / 2).toBeLessThan(side.to);
    }
  });
});

describe('bins', () => {
  test('a corridor has one bin at most', () => {
    const bins = campusFurniture(campus, layouts).filter(
      (i) => i.model === 'bin_blue' && !i.spaceId,
    );
    for (const l of layouts)
      for (const f of l.floors)
        for (const c of f.corridors ?? []) {
          const inside = bins.filter((b) => {
            const [u, v] = toLocal(l.frame, [b.position[0], b.position[2]]);
            return (
              b.buildingId === l.buildingId &&
              b.floorId === f.floorId &&
              (u < l.hall.u0 || u > l.hall.u1) &&
              u > c.u0 &&
              u < c.u1 &&
              v > c.v0 &&
              v < c.v1
            );
          });
          expect(
            inside.length,
            `${l.buildingId} ${f.floorId}`,
          ).toBeLessThanOrEqual(1);
        }
  });
});

describe('wall pictures', () => {
  const furniture = campusFurniture(campus, layouts);
  test('hang on free wall, clear of doors, the reception front and hung furniture', () => {
    const { pictures, prints } = ROOM_STYLES;
    for (const id of new Set([
      ...Object.keys(pictures),
      ...Object.keys(prints),
    ])) {
      const layout = layouts.find((l) => l.buildingId === id)!;
      let hung = 0;
      for (const floor of layout.floors)
        for (const cell of planFloor(layout, floor))
          for (const name of ['u0', 'u1', 'v0', 'v1'] as const) {
            const side = cell.sides[name];
            const front = ROOM_STYLES.receptions[id];
            for (const p of picturesOn(id, floor.floorId, cell, name)) {
              hung += 1;
              const where = `${id} ${p.show} at ${p.s}`;
              const meets = (a: number, b: number, y0: number, y1: number) =>
                a < p.b && b > p.a && y0 < p.y1 && y1 > p.y0;
              expect(
                side.openings.filter((o) => meets(o.a, o.b, o.y0, o.y1)),
                where,
              ).toEqual([]);
              if (cell.kind === 'hall' && front?.side === name) {
                const from = side.from + front.panel[0];
                expect(
                  meets(from, from + front.panel[1], 0, front.height + 0.07),
                  where,
                ).toBe(false);
              }
              for (const item of furniture) {
                const half = { notice_board: 0.8, extinguisher: 0.16 }[
                  item.model as string
                ];
                if (!half || item.buildingId !== id) continue;
                if (item.floorId !== floor.floorId || item.spaceId) continue;
                const [u, v] = toLocal(layout.frame, [
                  item.position[0],
                  item.position[2],
                ]);
                const [at, t] = name[0] === 'u' ? [u, v] : [v, u];
                if (Math.abs(at - side.at) < 0.2)
                  expect(meets(t - half, t + half, 0.6, 2.06), where).toBe(
                    false,
                  );
              }
            }
          }
      const single = (pictures[id] ?? []).reduce((n, p) => n + p.at.length, 0);
      if (prints[id]) expect(hung, id).toBeGreaterThan(single + 100);
      else expect(hung, id).toBe(single);
    }
  });
});

describe('seat grids', () => {
  test('columns are symmetrical and leave the middle aisle free', () => {
    const columns = seatColumns(10, 0.78, 5);
    expect(columns).toEqual([...columns].map((w) => -w).reverse());
    expect(Math.min(...columns.map(Math.abs))).toBeGreaterThan(0.7);
    expect(Math.max(...columns)).toBeLessThan(5);
  });
  test('rows keep their distance and stay clear of the front', () => {
    const rows = seatRows(10, 1.05, 1.7, 3.1, 11);
    expect(rows[0]).toBeGreaterThanOrEqual(1.7);
    expect(rows.at(-1)).toBeCloseTo(6.9, 5);
    expect(seatRows(3, 1, 1.7, 3, 5)).toHaveLength(1);
  });
});
