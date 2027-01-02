import { ROOM_STYLES } from '../realism/rooms-style';
import { beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import {
  groundLevel,
  INTERIOR_BLOCKS,
  interiorLayouts,
  grandStairOf,
} from '../world/interiors';
import type { Vec2 } from '../types/campus';
import {
  edgeOutward,
  pointInPolygon,
  staticColliders,
} from './campus-geometry';
import {
  BOARD,
  campusPhysicsInput,
  floorAt,
  generateInterior,
  insideInterior,
  interiorColliders,
  roomAt,
  toLocal,
  toWorld,
} from './interior';
import type { InteriorLayout, Rect, RoomLayout } from './interior';
import { createPhysicsWorld, initRapier, prismSides } from './physics';
import type { Rapier } from './physics';
import { PlayerController } from './player-controller';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = Object.fromEntries(
  interiorLayouts(campus).map((l) => [l.buildingId, l]),
) as Record<string, InteriorLayout>;
const overlaps = (a: Rect, b: Rect) =>
  Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0) > 0.05 &&
  Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0) > 0.05;

describe('generated interiors (all blocks)', () => {
  for (const building of campus.buildings) {
    test(`${building.id}: every room in the data exists with its code and floor`, () => {
      const layout = layouts[building.id]!;
      expect(layout.floors.map((f) => f.floorId)).toEqual(
        [...building.floors].sort((a, b) => a.level - b.level).map((f) => f.id),
      );
      for (const floor of building.floors) {
        const generated = layout.floors.find((f) => f.floorId === floor.id)!;
        expect(generated.rooms.map((r) => r.spaceId).sort()).toEqual(
          floor.spaces.map((s) => s.id).sort(),
        );
        for (const room of generated.rooms) {
          const space = floor.spaces.find((s) => s.id === room.spaceId)!;
          expect(room.code).toBe(space.code);
          expect(room.name).toBe(space.name);
          expect(room.level).toBe(floor.level);
          // Inside the footprint, inside the interior, clear of hall and shaft.
          for (const p of room.polygon)
            expect(pointInPolygon(p, building.footprint!)).toBe(true);
          expect(overlaps(room.rect, layout.shaft)).toBe(false);
          // Located back from its anchor on the right floor.
          const found = roomAt(
            layout,
            [room.anchor[0], room.anchor[2]],
            floor.id,
          );
          expect(found?.spaceId).toBe(room.spaceId);
        }
        // Rooms on a floor never overlap each other.
        generated.rooms.forEach((a, i) =>
          generated.rooms
            .slice(i + 1)
            .forEach((b) => expect(overlaps(a.rect, b.rect)).toBe(false)),
        );
      }
    });
  }

  test('a stair ramp links every pair of adjacent floors (≤ 32°)', () => {
    for (const layout of Object.values(layouts)) {
      // A big hall stair links the floors instead (grand-stair.test.ts).
      if (layout.grand) continue;
      // The second stairs of a block come on top of these (exit-stairs.test.ts).
      const ramps = layout.ramps.filter((r) => r !== layout.exit);
      expect(ramps.length).toBe(layout.floors.length - 1);
      ramps.forEach((r, i) => {
        expect(r.fromFloor).toBe(layout.floors[i]!.floorId);
        expect(r.toFloor).toBe(layout.floors[i + 1]!.floorId);
        const slope =
          (Math.atan2(r.y1 - r.y0, r.rect.u1 - r.rect.u0) * 180) / Math.PI;
        expect(slope).toBeLessThan(32);
      });
    }
  });

  test('door sits on the entrance facade; vestibule reaches the interior', () => {
    for (const building of campus.buildings) {
      const layout = layouts[building.id]!;
      const entry = building.entries.find((e) => e.id === 'main')!.position!;
      expect(
        Math.hypot(
          layout.door.position[0] - entry[0],
          layout.door.position[1] - entry[1],
        ),
      ).toBeLessThan(15);
      const [u, v] = toLocal(layout.frame, layout.door.position);
      const near =
        Math.abs(u - layout.vestibule.u0) < 0.01 ||
        Math.abs(u - layout.vestibule.u1) < 0.01 ||
        Math.abs(v - layout.vestibule.v0) < 0.01 ||
        Math.abs(v - layout.vestibule.v1) < 0.01;
      expect(near).toBe(true);
      expect(insideInterior(layout, layout.door.position)).toBe(true);
    }
  });

  test('floor lookup by height', () => {
    const f = layouts.F!;
    expect(floorAt(f, f.ground - 6.8).floorId).toBe('B2');
    expect(floorAt(f, f.ground).floorId).toBe('G');
    expect(floorAt(f, f.ground + 7.3).floorId).toBe('2');
    // D's ground floor is raised: the same height is still its basement stair.
    const d = layouts.D!;
    expect(floorAt(d, 0.45).floorId).toBe('G');
    expect(floorAt(d, -0.3).floorId).toBe('B1');
  });

  test('Block A has two portals with one clear hall between them, and three more exits', () => {
    const a = layouts.A!;
    expect(a.doors.map((d) => d.id)).toEqual([
      'main',
      'gate-side',
      'left-side',
      'washroom-side',
      'right-side',
    ]);
    expect(a.doors[0]!.position).toEqual(a.door.position);
    const entries = campus.buildings.find((b) => b.id === 'A')!.entries;
    for (const d of a.doors) {
      const at = entries.find((e) => e.id === d.id)!.position!;
      expect(
        Math.hypot(d.position[0] - at[0], d.position[1] - at[1]),
      ).toBeLessThan(0.2);
      expect(insideInterior(a, d.position)).toBe(true);
      const { v0, v1 } = a.floors[0]!.corridors![0]!;
      if (d.id === 'washroom-side') {
        // A passage past the washrooms, from the corridor to the garden.
        expect(d.through).toBe(true);
        expect(d.vestibule.v1).toBeCloseTo(v0, 6);
        expect(d.vestibule.v0).toBeLessThan(a.interior.v0);
        const next = a.floors[0]!.rooms.filter(
          (r) => Math.abs(r.rect.u0 - d.vestibule.u1) < 0.01 && r.rect.v1 <= v0,
        );
        expect(next.map((r) => r.kind)).toEqual(['washroom']);
        for (const r of a.floors[0]!.rooms)
          expect(
            r.rect.u0 < d.vestibule.u1 - 0.01 &&
              r.rect.v0 < d.vestibule.v1 - 0.01,
          ).toBe(false);
        continue;
      }
      if (d.id !== 'main' && d.id !== 'gate-side') {
        // The exits at both ends continue the corridor.
        if (d.id === 'left-side')
          expect(d.vestibule.u1).toBeCloseTo(a.interior.u0, 6);
        else expect(d.vestibule.u0).toBeCloseTo(a.interior.u1, 6);
        expect(d.vestibule.v0).toBeLessThan(v1 - 1.5);
        expect(d.vestibule.v1).toBeGreaterThan(v0 + 1.5);
        continue;
      }
      // The passage ends in the hall.
      expect(d.vestibule.u0).toBeGreaterThanOrEqual(a.hall.u0);
      expect(d.vestibule.u1).toBeLessThanOrEqual(a.hall.u1);
    }
    // Opposite sides, and no wall or rail stands on the hall floor between them;
    // the stair leaves a way past on both sides (grand-stair.test.ts).
    const [p, q] = a.doors.map((d) => d.vestibule) as [Rect, Rect];
    expect(Math.min(p.v1, q.v1)).toBeCloseTo(a.hall.v0, 6);
    expect(Math.max(p.v0, q.v0)).toBeCloseTo(a.hall.v1, 6);
    for (const w of a.walls) {
      if (w.y0 > a.ground + 2) continue;
      const u = (w.a[0] + w.b[0]) / 2,
        v = (w.a[1] + w.b[1]) / 2;
      const inHall =
        u > a.hall.u0 + 0.2 &&
        u < a.hall.u1 - 0.2 &&
        v > a.hall.v0 + 0.2 &&
        v < a.hall.v1 - 0.2;
      expect(inHall).toBe(false);
    }
  });

  test('Block signed B: LAB-05 left and LAB-03 right at the badminton door, the Student Centre beside it', () => {
    const { floors, hall, doors } = layouts.A!;
    const rooms = floors.find((f) => f.floorId === 'G')!.rooms;
    const door = doors.find((d) => d.id === 'right-side')!.vestibule;
    const first = (facing: number) =>
      rooms
        // The open lobby at the end has no door.
        .filter((r) => r.doorFacing.v === facing && !r.doorless)
        .sort((a, b) => door.u0 - a.door.u - (door.u0 - b.door.u))[0]!;
    // Walking in along -u, the side with the higher v is on the left.
    expect(first(-1).code).toBe('LAB-05');
    expect(first(1).plate).toBe('LAB-03');
    const centre = rooms.find((r) => r.spaceId === 'A-G-STUDENTCENTRE')!;
    expect(centre.rect.u0).toBeCloseTo(hall.u1);
    expect(centre.doorFacing.v).toBe(1);
  });

  test('Blocks C and D: open bay, ends of the building, corner rooms beside a way out', () => {
    const roomsOf = (b: string, f: string) =>
      layouts[b]!.floors.find((x) => x.floorId === f)!.rooms;
    const room = (b: string, f: string, id: string) =>
      roomsOf(b, f).find((r) => r.spaceId === id)!;
    const bay = room('C', 'B1', 'C-B1-TABLETENNIS');
    expect(bay.open && bay.doorless).toBe(true);
    // half: rooms stay at their end of the building.
    const { hall } = layouts.D!;
    expect(room('D', '2', 'D-2-CSLAB10').rect.u1).toBeLessThanOrEqual(hall.u0);
    expect(room('D', '2', 'D-2-EXECUTIVE').rect.u0).toBeGreaterThanOrEqual(
      hall.u1,
    );
    // depth: two corner rooms with a way between them; doorAt puts a door on the open hall.
    const old = room('D', 'G', 'D-G-OLDHALL'),
      office = room('D', 'G', 'D-G-EEOFFICE');
    const [way] = layouts.D!.floors.find((f) => f.floorId === 'G')!.ways!;
    expect(way!.v0).toBeCloseTo(old.rect.v1);
    expect(way!.v1).toBeCloseTo(office.rect.v0);
    expect(way!.v1 - way!.v0).toBeGreaterThan(2);
    expect(office.doorFacing.v).toBe(-1);
    expect(old.doorFacing).toEqual({ u: -1, v: 0 });
    expect(old.door.u).toBeCloseTo(old.rect.u0);
    // Upstairs in C the teacher's office comes first on the left, then the Seminar Hall.
    const left = roomsOf('C', '2')
      .filter((r) => r.doorFacing.v === 1)
      .sort((p, q) => p.rect.u0 - q.rect.u0);
    expect(left.slice(0, 2).map((r) => r.spaceId)).toEqual([
      'C-2-FACULTYOFFICE',
      'C-2-SEMINARHALL',
    ]);
  });

  test('the block signed A has five doors, block D also one to the Highway', () => {
    const b = layouts.B!,
      d = layouts.D!;
    expect(b.doors.map((x) => x.id)).toEqual([
      'main',
      'gate-side',
      'library-side',
      'highway-side',
      'porch-side',
    ]);
    // The door under the curved stair opens into the passage behind the Highway door: nothing stands between them.
    const [passage, porch] = b.doors.slice(3).map((x) => x.vestibule);
    const gap = (porch!.v0 + porch!.v1) / 2;
    expect(porch!.u1).toBeCloseTo(passage!.u0);
    expect(
      b.walls.filter(
        (w) =>
          Math.abs(w.a[0] - passage!.u0) < 0.01 &&
          Math.abs(w.b[0] - passage!.u0) < 0.01 &&
          w.y0 < b.ground + 1 &&
          w.y1 > b.ground + 0.1 &&
          Math.min(w.a[1], w.b[1]) < gap &&
          Math.max(w.a[1], w.b[1]) > gap,
      ),
    ).toEqual([]);
    expect(d.doors.map((x) => x.id)).toEqual(['main', 'highway']);
    const { v0, v1 } = b.floors.find((f) => f.level === 0)!.corridors![0]!;
    // A door at the end of a corridor is no wider than the corridor: no gap into the rooms beside it.
    for (const u of [b.interior.u0, b.interior.u1]) {
      const wall = b.walls
        .filter(
          (w) =>
            w.y0 === b.ground &&
            w.y1 - w.y0 > 2 &&
            Math.abs(w.a[0] - u) < 0.01 &&
            Math.abs(w.b[0] - u) < 0.01,
        )
        .flatMap((w) => [w.a[1], w.b[1]])
        .filter((v) => v > b.interior.v0 + 0.1 && v < b.interior.v1 - 0.1)
        // The door under the curved stair has a gap of its own beside that passage.
        .filter((v) => v < porch!.v0 - 0.01 || v > porch!.v1 + 0.01);
      expect(Math.min(...wall)).toBeGreaterThanOrEqual(v0 - 0.01);
      expect(Math.max(...wall)).toBeLessThanOrEqual(v1 + 0.01);
      expect(Math.max(...wall) - Math.min(...wall)).toBeGreaterThan(2);
    }
    // The way between the corner rooms of D leads straight to its new door.
    const door = d.doors[1]!.vestibule,
      [way] = d.floors.find((f) => f.level === 0)!.ways!;
    expect(door.u0).toBeCloseTo(d.interior.u1, 6);
    expect(door.v0).toBeGreaterThan(way!.v0 + 0.2);
    expect(door.v1).toBeLessThan(way!.v1 - 0.2);
  });

  test('the brick portal of block F leads straight into the big open cafe', () => {
    const f = layouts.F!,
      ground = f.floors.find((x) => x.level === 0)!,
      cafe = ground.rooms.find((r) => r.open)!;
    expect(f.doors.map((d) => d.id)).toEqual(['main', 'west', 'terrace']);
    const west = f.doors[1]!,
      entry = campus.buildings
        .find((b) => b.id === 'F')!
        .entries.find((e) => e.id === 'west')!.position!;
    expect(west.room).toBe(cafe.spaceId);
    expect(
      Math.hypot(west.position[0] - entry[0], west.position[1] - entry[1]),
    ).toBeLessThan(0.1);
    const { u0, u1, v0, v1 } = west.vestibule;
    expect(v1).toBeCloseTo(f.interior.v0, 6);
    expect(u0).toBeGreaterThan(cafe.rect.u0);
    expect(u1).toBeLessThan(cafe.rect.u1);
    // A gap in the outside wall as wide as the door, and four clear metres behind it.
    const wall = f.walls.filter(
      (w) =>
        w.y0 === ground.base &&
        w.y1 - w.y0 > 2 &&
        Math.abs(w.a[1] - f.interior.v0) < 0.01 &&
        Math.abs(w.b[1] - f.interior.v0) < 0.01,
    );
    expect(wall.some((w) => w.a[0] < u1 - 0.01 && w.b[0] > u0 + 0.01)).toBe(
      false,
    );
    const way = { u0, u1, v0, v1: v1 + 4 };
    for (const c of f.columns) expect(overlaps(c.rect, way)).toBe(false);
    // The walled rooms behind the cafe still get no door of their own.
    const back = ground.rooms.find((r) => r.closed)!;
    const building = structuredClone(
      campus.buildings.find((b) => b.id === 'F')!,
    );
    building.entries.push({
      id: 'extra',
      position: toWorld(
        f.frame,
        (back.rect.u0 + back.rect.u1) / 2,
        f.interior.v0 - 0.6,
      ),
      floor: 'G',
      kind: 'side',
    });
    expect(() => generateInterior(building, campus.meta.defaults)).toThrow(
      /F: entry extra .*a room/,
    );
  });

  test('a door that would open into a room or the stairs is refused by name', () => {
    const f = structuredClone(campus.buildings.find((b) => b.id === 'C')!);
    const c = layouts.C!;
    const add = (u: number, v: number) => {
      const building = structuredClone(f);
      building.entries.push({
        id: 'extra',
        position: toWorld(c.frame, u, v),
        floor: 'G',
        kind: 'side',
      });
      return () => generateInterior(building, campus.meta.defaults);
    };
    const room = c.floors.find((x) => x.level === 0)!.rooms[0]!;
    const low = (room.rect.u0 + room.rect.u1) / 2;
    expect(add(low, c.interior.v0 - 1.5)).toThrow(/C: entry extra .*a room/);
    const stairs = (c.shaft.u0 + c.shaft.u1) / 2;
    expect(add(stairs, c.interior.v1 + 0.7)).toThrow(
      /C: entry extra .*the stairs/,
    );
  });

  test('ground levels follow data/details/levels.json', () => {
    for (const building of campus.buildings) {
      const layout = layouts[building.id]!;
      const ground = layout.floors.find((f) => f.level === 0)!;
      expect(layout.ground).toBe(groundLevel(building.id));
      expect(ground.base).toBe(groundLevel(building.id));
      for (const floor of layout.floors)
        for (const room of floor.rooms) expect(room.anchor[1]).toBe(floor.base);
    }
    expect(() => groundLevel('nowhere')).toThrow(/levels\.json/);
  });

  test('a ground level lifts every height of a building, basements too', () => {
    const lift = 0.45;
    for (const building of campus.buildings) {
      const make = (ground: number) =>
        generateInterior(
          building,
          campus.meta.defaults,
          ground,
          undefined,
          undefined,
          grandStairOf(building.id),
        );
      const flat = make(0),
        raised = make(lift);
      const heights = (l: InteriorLayout) => [
        ...l.floors.flatMap((f) => [f.base, f.top]),
        ...l.floors.flatMap((f) => f.rooms.map((r) => r.anchor[1])),
        ...l.walls.flatMap((w) => [w.y0, w.y1]),
        ...l.slabs.map((s) => s.top),
        ...l.ramps.flatMap((r) => [r.y0, r.y1]),
        ...interiorColliders({ ...l, steps: [] }).map((c) =>
          c.kind === 'box' ? c.center[1] : NaN,
        ),
      ];
      const before = heights(flat);
      const after = heights(raised);
      expect(after.length).toBe(before.length);
      after.forEach((y, i) => expect(y - before[i]!).toBeCloseTo(lift, 9));
      // Plan positions do not move.
      expect(raised.walls.map((w) => [w.a, w.b])).toEqual(
        flat.walls.map((w) => [w.a, w.b]),
      );
      expect(raised.door).toEqual(flat.door);
    }
  });

  test('raised doors get climbable outdoor steps; level doors get none', () => {
    for (const layout of Object.values(layouts)) {
      if (!layout.ground) {
        expect(layout.steps).toEqual([]);
        continue;
      }
      // From the threshold down to the site ground, no rise above 0.17 m.
      const each = layout.steps.length / layout.doors.length;
      layout.doors.forEach((_, d) => {
        const mine = layout.steps.slice(d * each, (d + 1) * each);
        const tops = [layout.ground, ...mine.map((s) => s.top), 0];
        tops
          .slice(1)
          .forEach((y, i) => expect(tops[i]! - y).toBeLessThanOrEqual(0.1701));
      });
      for (const s of layout.steps) {
        const centre = toWorld(
          layout.frame,
          (s.rect.u0 + s.rect.u1) / 2,
          (s.rect.v0 + s.rect.v1) / 2,
        );
        expect(insideInterior(layout, centre)).toBe(false);
        const nearest = Math.min(
          ...layout.doors.map((d) =>
            Math.hypot(centre[0] - d.position[0], centre[1] - d.position[1]),
          ),
        );
        // One tread for every 0.17 m of height (block F: under its terrace).
        expect(nearest).toBeLessThan(0.7 + (layout.ground / 0.17) * 0.32);
      }
    }
  });

  test('atriums: a railed hole in the floor, clear of stairs, corridor and rooms', () => {
    const f = layouts.F!;
    expect(f.voids.map((v) => v.floorId)).toEqual(['1', '1']);
    const floor = f.floors.find((x) => x.floorId === '1')!;
    for (const { rect } of f.voids) {
      for (const other of [
        f.shaft,
        ...floor.corridors!,
        ...floor.rooms.map((r) => r.rect),
      ])
        expect(overlaps(rect, other)).toBe(false);
      // No slab of that floor reaches into the opening.
      for (const slab of f.slabs.filter((s) => s.top === floor.base))
        expect(overlaps(rect, slab.rect)).toBe(false);
      // Every open edge has a rail.
      const rails = f.walls.filter(
        (w) => w.y0 === floor.base && w.y1 - w.y0 < 1.2,
      );
      const railed = (a: [number, number], b: [number, number]) =>
        rails.some(
          (w) =>
            Math.hypot(w.a[0] - a[0], w.a[1] - a[1]) < 0.01 &&
            Math.hypot(w.b[0] - b[0], w.b[1] - b[1]) < 0.01,
        );
      // Only the curved stair comes through one of them, and it fills the gap.
      const c = f.curve!,
        arrives = c.rect.v0 < rect.v1 && c.rect.v1 > rect.v0;
      const from = arrives ? c.arrive : rect.v0;
      if (arrives) {
        expect(c.arrive - rect.v0).toBeCloseTo(c.spec.gap + c.spec.width);
        expect(c.spec.gap).toBeLessThan(0.2);
      }
      expect(railed([rect.u0, from], [rect.u0, rect.v1])).toBe(true);
    }
    // Without atriums the layout is the plain one.
    const building = campus.buildings.find((b) => b.id === 'F')!;
    const plain = generateInterior(
      building,
      campus.meta.defaults,
      groundLevel('F'),
      [],
      // Same glass front: it carries the door of the cafe.
      ROOM_STYLES.structures['F'],
    );
    expect(plain.voids).toEqual([]);
    expect(plain.floors).toEqual(f.floors);
  });

  test('two corridors: every room opens to one of them, and they join at the far end', () => {
    const f = layouts.F!;
    for (const floor of f.floors.filter((x) => x.level > 0)) {
      const [low, high, cross] = floor.corridors!;
      expect(floor.corridors).toHaveLength(3 + (floor.wells?.length ?? 0));
      for (const room of floor.rooms.filter((r) => !r.corner)) {
        const at: [number, number] = [
          room.door.u,
          room.door.v + room.doorFacing.v * 0.5,
        ];
        expect(
          [low!, high!].some(
            (c) => at[0] > c.u0 && at[0] < c.u1 && at[1] > c.v0 && at[1] < c.v1,
          ),
          room.spaceId,
        ).toBe(true);
        for (const c of floor.corridors!)
          expect(overlaps(room.rect, c), room.spaceId).toBe(false);
        // No more tunnels: a room is at most twice as deep as wide.
        const [w, d] = [
          room.rect.u1 - room.rect.u0,
          room.rect.v1 - room.rect.v0,
        ];
        expect(d / w, room.spaceId).toBeLessThan(2);
      }
      expect(cross!.v0).toBeCloseTo(low!.v1, 9);
      expect(cross!.v1).toBeCloseTo(high!.v0, 9);
    }
    // Owner, 23 December 2026.
    const names = (id: string) =>
      f.floors.find((x) => x.floorId === id)!.rooms.map((r) => r.name);
    const count = (n: number) =>
      Array.from({ length: 10 }, (_, i) => `F${n * 100 + i + 1}`);
    expect(names('2')).toEqual(expect.arrayContaining(count(2)));
    expect(names('3')).toEqual(
      expect.arrayContaining([
        ...count(3),
        ...[13, 14, 15, 16, 17, 18].map((n) => `CS LAB-${n}`),
      ]),
    );
    expect(names('1')).toContain('CS Department Office');
    for (const id of ['1', '2', '3'])
      expect(names(id)).toEqual(
        expect.arrayContaining(['Boys Washroom', 'Girls Washroom']),
      );
  });

  test("the girls' prayer area of block F is a corner of the hall behind boards, not a room", () => {
    const f = layouts.F!,
      floor = f.floors.find((x) => x.floorId === '2')!,
      corner = floor.rooms.find((r) => r.corner)!;
    expect(corner.spaceId).toBe('F-2-GIRLSPRAYER');
    expect(
      Object.values(layouts).flatMap((l) =>
        l.floors.flatMap((x) => x.rooms.filter((r) => r.corner)),
      ),
    ).toHaveLength(1);
    // In the corner of the two outside walls, inside the hall.
    const { u0, u1, v0, v1 } = corner.rect;
    expect(u1).toBeCloseTo(f.interior.u1, 6);
    expect(v0).toBeCloseTo(f.interior.v0, 6);
    expect(u0 - f.hall.u0).toBeGreaterThan(3);
    // Nobody can shut it: no wall and no door, only loose boards on the two inner sides.
    expect(corner.open && corner.doorless).toBe(true);
    expect(f.boards).toHaveLength(2);
    const long = f.boards.map((w) =>
      Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]),
    );
    expect(long[0]).toBeCloseTo(u1 - u0 - BOARD[0], 6); // the way in
    expect(long[1]).toBeCloseTo(v1 - v0, 6);
    for (const w of f.boards) {
      expect(w.floorId).toBe('2');
      expect(w.y1 - w.y0).toBeCloseTo(BOARD[1], 6);
      expect(w.y1).toBeLessThan(floor.top - 1);
    }
    const solid = interiorColliders(f).length;
    expect(interiorColliders({ ...f, boards: [] })).toHaveLength(solid - 2);
    // Its old place between F208 and the washrooms is open floor round a railed opening, so those did not move.
    const at = (id: string) => floor.rooms.find((r) => r.spaceId === id)!.rect;
    expect(floor.wells).toHaveLength(1);
    expect(floor.wells![0]!.u0).toBeCloseTo(at('F-2-NB208').u1, 6);
    expect(floor.wells![0]!.u1).toBeCloseTo(at('F-2-BOYSWASH').u0, 6);
    for (const x of f.floors.filter((x) => x !== floor))
      expect(x.wells).toBeUndefined();
  });

  test('the facade opening of a raised door starts at its threshold', () => {
    const { colliders } = campusPhysicsInput(
      campus,
      Object.values(layouts),
      staticColliders,
    );
    for (const layout of Object.values(layouts)) {
      const prism = colliders.find(
        (c) => c.id === `building:${layout.buildingId}`,
      )!;
      if (prism.kind !== 'prism') throw new Error('expected a prism');
      // Heights of the facade panels right at the door.
      const { vertices, indices } = prismSides(prism);
      // Terraces and passages to other blocks are cut higher up in the same outline.
      expect(prism.openings!.length).toBeGreaterThanOrEqual(
        layout.doors.length + layout.terraces.length,
      );
      expect(prism.openings!.slice(0, layout.doors.length)).toMatchObject(
        layout.doors.map(({ edge, width }) => ({ edge, width })),
      );
      for (const door of layout.doors) {
        const [x, z] = door.position;
        const spans: [number, number][] = [];
        for (let i = 0; i < indices.length; i += 6) {
          const p = [0, 1, 2].map((k) => {
            const j = indices[i + k]! * 3;
            return [vertices[j]!, vertices[j + 1]!, vertices[j + 2]!] as const;
          });
          const [a, b, c] = [p[0]!, p[1]!, p[2]!];
          const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
          const away =
            Math.hypot(x - a[0], z - a[2]) + Math.hypot(x - b[0], z - b[2]);
          if (away - length < 0.03) spans.push([a[1], c[1]]);
        }
        spans.sort((p, q) => p[0] - q[0]);
        const lintel = spans.at(-1)!;
        expect(lintel[0]).toBeCloseTo(layout.ground + door.height, 4);
        if (layout.ground) {
          expect(spans[0]![0]).toBeCloseTo(0, 4);
          expect(spans[0]![1]).toBeCloseTo(layout.ground, 4);
        } else expect(spans).toHaveLength(1);
      }
    }
  });
});

// ---- Physics: walk from outside the door to every room (enabled blocks) ----

const DT = 1 / 60;
let R: Rapier;
beforeAll(async () => {
  R = await initRapier();
});

/** The same for a block with a big hall stair: up the flight, along the gallery. */
function grandRoute(
  L: InteriorLayout,
  room: RoomLayout,
  door: InteriorLayout['doors'][number],
): [number, number][] {
  const g = L.grand!,
    [foot, top] = [g.flights[0].from, g.flights[0].to],
    corridor = L.floors[0]!.corridors![0]!;
  const way = (corridor.v0 + corridor.v1) / 2,
    back = L.interior[g.side] + g.inward * 0.9,
    gallery = 4.4;
  const mid = (v: { u0: number; u1: number; v0: number; v1: number }) =>
    [(v.u0 + v.u1) / 2, (v.v0 + v.v1) / 2] as [number, number];
  const [du, dv] = toLocal(L.frame, door.position),
    vc = mid(door.vestibule);
  const pts: [number, number][] = [
    [du + (vc[0] - du) * 0.2, dv + (vc[1] - dv) * 0.2],
    vc,
  ];
  const west = room.rect.u1 <= L.hall.u0 + 0.01 ? -1 : 1;
  const edge = west < 0 ? L.hall.u0 - 0.6 : L.hall.u1 + 0.6;
  const front: [number, number] = [foot[0], foot[1] + g.inward * 1.3];
  const upstairs = room.floorId !== L.floors[0]!.floorId;
  const side = vc[0] < L.hall.u0;
  if (side) pts.push([Math.max(vc[0], L.interior.u0 + 1), way]);
  // Behind the stair the way out runs below the landing.
  if (!side && Math.abs(vc[1] - L.interior[g.side]) < 3)
    pts.push([foot[0], back], [foot[0] + west * 2.6, back]);
  if (!side || west > 0 || upstairs) {
    if (side) pts.push([L.hall.u0 + 0.8, front[1]]);
    if (upstairs)
      pts.push(
        ...(side ? [] : [[foot[0] + west * 2.6, front[1]] as [number, number]]),
        front,
        [top[0], back],
        [foot[0] + west * gallery, back],
        [foot[0] + west * gallery, way],
      );
    else if (side) pts.push(front);
    if (!upstairs) pts.push([foot[0] + west * gallery, front[1]]);
    pts.push([edge, way]);
  }
  pts.push(
    [room.door.u, way],
    [
      room.door.u - room.doorFacing.u * 1.2,
      room.door.v - room.doorFacing.v * 1.2,
    ],
    mid(room.rect),
  );
  return pts;
}

/** Waypoints (local u, v, expected floor index) from outside to a room. */
function route(
  layout: InteriorLayout,
  room: RoomLayout,
  door = layout.doors[0]!,
): [number, number][] {
  const L = layout;
  if (L.grand) return grandRoute(L, room, door);
  const s = L.shaft;
  const sv = (s.v0 + s.v1) / 2;
  const ground = L.floors.findIndex((f) => f.level === 0);
  const target = L.floors.findIndex((f) => f.floorId === room.floorId);
  const [du, dv] = toLocal(L.frame, door.position);
  const vc = {
    u: (door.vestibule.u0 + door.vestibule.u1) / 2,
    v: (door.vestibule.v0 + door.vestibule.v1) / 2,
  };
  const pts: [number, number][] = [];
  // From the door through the vestibule to the near landing of the stairs.
  const inward: [number, number] = [vc.u - du, vc.v - dv];
  const len = Math.hypot(...inward);
  pts.push([du + (inward[0] / len) * 0.5, dv + (inward[1] / len) * 0.5]);
  pts.push([vc.u, vc.v]);
  const innerU = Math.min(Math.max(vc.u, L.interior.u0 + 1), L.interior.u1 - 1);
  const innerV = Math.min(Math.max(vc.v, L.interior.v0 + 1), L.interior.v1 - 1);
  pts.push([innerU, innerV]);
  if (door.room) {
    // Past the tables along the outside wall and through the first gap of the glass front.
    const [a, b] = L.screens
        .filter((x) => x.floorId === L.floors[ground]!.floorId)
        .sort((p, q) => p.a[1] - q.a[1]),
      gap = (a!.b[1] + b!.a[1]) / 2,
      aisle = L.interior.v0 + 3.3,
      across = (L.hall.u0 + L.hall.u1) / 2;
    pts.push(
      [vc.u, aisle],
      [L.hall.u0 - 1.8, aisle],
      [L.hall.u0 - 1.8, gap],
      [across, gap],
      [across, L.lane - 1.6],
    );
  }
  /** Along a corridor: in the middle, or beside the openings in it. */
  const along = (c: Rect, side = -1) => {
    const mid = (c.v0 + c.v1) / 2;
    return L.middle && c.v1 - c.v0 > 5
      ? mid + side * ((c.v1 - c.v0) / 2 - 1.1)
      : mid;
  };
  const way = L.floors[ground]!.corridors?.[0];
  // Past the curved stair first.
  if (L.curve?.spec.turned && way) pts.push([innerU, along(way)]);
  if (way && (vc.u < L.hall.u0 || vc.u > L.hall.u1)) {
    // From an end of the block along the corridor into the hall.
    const v = along(way);
    pts.push(
      [innerU, v],
      [vc.u < L.hall.u0 ? L.hall.u0 + 0.6 : L.hall.u1 - 0.6, v],
    );
  }
  const between = L.floors[ground]!.ways?.find(
    (w) => innerU > w.u0 && innerU < w.u1 && innerV > w.v0 && innerV < w.v1,
  );
  if (between) {
    // Past the opening of the stairs that come up there.
    const v = L.exit ? (L.exit.rect.v1 + between.v1) / 2 : innerV;
    if (L.exit) pts.push([(L.exit.rect.u1 + between.u1) / 2, v]);
    // Out from between the two corner rooms first.
    pts.push([innerU < L.hall.u0 ? between.u1 + 1 : between.u0 - 1, v]);
  }
  // Round the end of the opening in the hall.
  if (L.middle && way) pts.push([s.u0 - 1, along(way)]);
  const nearLanding: [number, number] = [s.u0 - 1, L.lane];
  const farLanding: [number, number] = [s.u1 + 1, L.lane];
  pts.push(nearLanding);
  for (let k = ground; k < target; k += 1) {
    // Up: in at the near end, out at the far end, back round the lane.
    pts.push([s.u0 - 0.6, sv], [s.u1 + 1, sv], farLanding, nearLanding);
  }
  for (let k = ground; k > target; k -= 1) {
    // Down: round to the far end, enter the top of the lower ramp, descend.
    pts.push(farLanding, [s.u1 + 0.6, sv], [s.u0 - 1, sv], nearLanding);
  }
  // Across the hall to the room's door, then inside.
  const floor = L.floors[target]!;
  // Along the corridor the door opens to.
  const corridor = floor.corridors?.find(
    (c) =>
      c.u1 - c.u0 > 3 &&
      room.door.v + room.doorFacing.v * 1.2 > c.v0 - 0.3 &&
      room.door.v + room.doorFacing.v * 1.2 < c.v1 + 0.3,
  );
  const corridorV = corridor
    ? along(corridor, room.doorFacing.v > 0 ? -1 : 1)
    : room.door.v;
  const hallEdge =
    room.rect.u1 <= L.hall.u0 + 0.01 ? L.hall.u0 + 0.6 : L.hall.u1 - 0.6;
  // Round an opening with slanting sides, not straight at one of them.
  if (hallEdge > s.u1 && L.voids.some((o) => o.rect.corner))
    pts.push(farLanding);
  pts.push([hallEdge, corridor ? corridorV : (L.hall.v0 + L.hall.v1) / 2]);
  if (corridor) pts.push([room.door.u, corridorV]);
  pts.push([
    room.door.u + room.doorFacing.u * 1,
    room.door.v + room.doorFacing.v * 1,
  ]);
  pts.push([
    room.door.u - room.doorFacing.u * 1.2,
    room.door.v - room.doorFacing.v * 1.2,
  ]);
  pts.push([
    (room.rect.u0 + room.rect.u1) / 2,
    (room.rect.v0 + room.rect.v1) / 2,
  ]);
  return pts;
}

test('nobody walks or jumps through the rail beside the stairs', () => {
  const fallen: string[] = [];
  for (const layout of Object.values(layouts)) {
    if (!layout.ramps.length) continue;
    const { shaft, interior, frame } = layout,
      side = Math.abs(shaft.v1 - interior.v1) < 0.01 ? -1 : 1,
      edge = side < 0 ? shaft.v0 : shaft.v1;
    const physics = campusPhysicsInput(campus, [layout], staticColliders);
    for (const ramp of layout.ramps.filter((r) => r !== layout.exit))
      for (const part of [0.1, 0.25, 0.35, 0.45, 0.6, 0.8])
        for (const jump of [false, true]) {
          const u = shaft.u0 + (shaft.u1 - shaft.u0) * part,
            y = ramp.y0 + (ramp.y1 - ramp.y0) * part;
          const [x, z] = toWorld(frame, u, edge - side * 0.6),
            [tx, tz] = toWorld(frame, u, edge + side);
          const world = createPhysicsWorld(R, physics.colliders, {
            groundCenter: [x, z],
            groundHalfSize: 400,
            groundHoles: physics.groundHoles,
          });
          const player = new PlayerController(R, world, [x, y + 0.2, z]);
          for (let t = 0; t < 1; t += DT)
            player.step(DT, {
              forward: 1,
              right: 0,
              sprint: jump,
              jump: jump && t > 0.2,
              yaw: Math.atan2(x - tx, z - tz),
            });
          const [fx, , fz] = player.feet();
          if ((toLocal(frame, [fx, fz])[1] - edge) * side > 0)
            fallen.push(
              `${layout.buildingId} ${ramp.fromFloor} at ${part}${jump ? ', jumping' : ''}`,
            );
          world.free();
        }
  }
  expect(fallen).toEqual([]);
}, 120_000);

describe(
  'walk from outside the main door to every room (enabled blocks)',
  { timeout: 300_000 },
  () => {
    for (const id of INTERIOR_BLOCKS)
      layouts[id]!.doors.forEach((door) => {
        test(`${id}: every floor and room is reachable on foot from door ${door.id} via the stairs`, () => {
          const layout = layouts[id]!;
          const physics = campusPhysicsInput(campus, [layout], staticColliders);
          const building = campus.buildings.find((b) => b.id === id)!;
          const outward = edgeOutward(building.footprint!, door.edge);
          const before = (m: number): Vec2 => [
            door.position[0] + outward[0] * m,
            door.position[1] + outward[1] * m,
          ];
          // The way between two blocks may be narrower than that.
          const start = campus.buildings.some(
            (b) => b.footprint && pointInPolygon(before(2.8), b.footprint),
          )
            ? before(1.3)
            : before(2.5);
          // The walk starts outdoors at y = 0, below a raised ground floor.
          const lowest = Math.min(0, layout.floors[0]!.base);
          const failures: string[] = [];
          for (const floor of layout.floors)
            // Past the big open room the way is that of the main door: one room a floor is enough.
            for (const room of door.room && floor.level !== 0
              ? floor.rooms.slice(0, 1)
              : floor.rooms) {
              const world = createPhysicsWorld(R, physics.colliders, {
                groundCenter: start,
                groundHalfSize: 400,
                groundHoles: physics.groundHoles,
              });
              const player = new PlayerController(R, world, [
                start[0],
                0,
                start[1],
              ]);
              const path = route(layout, room, door).map(([u, v]) =>
                toWorld(layout.frame, u, v),
              );
              let i = 0;
              for (let t = 0; t < 180 && i < path.length; t += DT) {
                const [x, y, z] = player.feet();
                if (y < lowest - 0.5) break;
                const p = path[i]!;
                const dx = p[0] - x,
                  dz = p[1] - z;
                if (Math.hypot(dx, dz) < 0.45) {
                  i += 1;
                  continue;
                }
                player.step(DT, {
                  forward: 1,
                  right: 0,
                  sprint: false,
                  jump: false,
                  yaw: Math.atan2(-dx, -dz),
                });
              }
              const [x, y, z] = player.feet();
              const ok =
                Math.hypot(x - room.anchor[0], z - room.anchor[2]) < 1.2 &&
                Math.abs(y - room.anchor[1]) < 0.4;
              if (!ok)
                failures.push(
                  `${room.spaceId}: ended at waypoint ${i}/${path.length} (${x.toFixed(1)}, ${y.toFixed(2)}, ${z.toFixed(1)}) vs anchor (${room.anchor.map((n) => n.toFixed(1)).join(', ')})`,
                );
              world.free();
            }
          expect(failures).toEqual([]);
        });
      });
  },
);
