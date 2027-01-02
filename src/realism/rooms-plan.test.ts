import { describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import table from '../../data/details/interiors.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import {
  cellAt,
  lightCentres,
  picturesOn,
  planFloor,
  SIDES,
  wallGaps,
  windowCentres,
  windowWidth,
} from './rooms-plan';
import { cellStyleOf, parseRoomStyles, ROOM_STYLES } from './rooms-style';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const floors = layouts.flatMap((layout) =>
  layout.floors.map((floor) => ({
    layout,
    floor,
    cells: planFloor(layout, floor),
  })),
);

describe('room styles', () => {
  test('every kind of room in the campus data has a finish in every block', () => {
    for (const b of campus.buildings)
      for (const kind of new Set(
        b.floors.flatMap((f) => f.spaces.map((s) => s.kind)),
      ))
        expect(cellStyleOf(b.id, kind).height).toBeLessThan(3.4);
  });
  test("a block's own finish replaces the general one field by field", () => {
    expect(cellStyleOf('F', 'classroom').floor).toBe('cream_room');
    expect(cellStyleOf('F', 'classroom').board).toBe(
      ROOM_STYLES.kinds.classroom!.board,
    );
    expect(cellStyleOf('B', 'classroom').floor).toBe('terrazzo_plain');
  });
  test('unknown style names are refused with their path', () => {
    const bad = structuredClone(table) as unknown as {
      kinds: { lab: { floor: string } };
    };
    bad.kinds.lab.floor = 'lava';
    expect(() => parseRoomStyles(bad)).toThrow(/kinds\.lab\.floor.*lava/);
  });
});

describe('cells', () => {
  test('no opening reaches past the corner of its room, where one would look out beside the frame', () => {
    const past = floors.flatMap((f) =>
      f.cells.flatMap((c) =>
        SIDES.flatMap((n) => {
          const { from, to, openings } = c.sides[n];
          return openings
            .filter((o) => o.kind === 'open')
            .filter((o) => o.a < from - 0.001 || o.b > to + 0.001)
            .map((o) => `${c.id} ${n} ${o.a - from} ${to - o.b}`);
        }),
      ),
    );
    expect(past).toEqual([]);
  });

  test('all 155 rooms with walls, one hall per floor and one entrance per door or terrace', () => {
    const all = floors.flatMap((f) => f.cells);
    // One of them is only a corner of a hall behind boards.
    expect(all.filter((c) => c.room)).toHaveLength(155);
    expect(all.filter((c) => c.kind === 'hall')).toHaveLength(
      floors.length - 1, // the hall of the block signed B reaches through both floors
    );
    expect(all.filter((c) => c.kind === 'vestibule')).toHaveLength(
      layouts.flatMap((l) => [...l.doors, ...l.terraces]).length,
    );
  });
  test('each room with a door has exactly one door opening, where the layout says', () => {
    for (const { cells } of floors)
      for (const c of cells.filter(
        (x) => x.room && x.zone === 'rooms' && !x.room.doorless,
      )) {
        const doors = SIDES.flatMap((s) =>
          c.sides[s].openings
            .filter((o) => o.kind === 'door')
            .map((o) => ({ s, o })),
        );
        expect(doors, c.id).toHaveLength(1);
        const { s, o } = doors[0]!;
        const along = s[0] === 'v' ? c.room!.door.u : c.room!.door.v;
        expect((o.a + o.b) / 2).toBeCloseTo(along, 3);
        expect(o.b - o.a).toBeCloseTo(1.4, 3);
      }
  });
  test('the corridor (or open hall) sees the same doors as the rooms do', () => {
    for (const { cells } of floors) {
      const rooms = cells
        .filter((c) => c.zone === 'rooms' && !c.room?.doorless)
        .map((c) => c.id)
        .sort();
      const seen = cells
        .filter((c) => c.zone === 'core')
        .flatMap((c) =>
          SIDES.flatMap((s) =>
            c.sides[s].openings
              .filter((o) => o.kind === 'door')
              .map((o) => o.room!.spaceId)
              .filter((id) => id !== c.id),
          ),
        );
      expect(seen.sort()).toEqual(rooms);
    }
  });
  test('openings stay inside their wall and never overlap', () => {
    for (const { cells } of floors)
      for (const c of cells)
        for (const s of SIDES) {
          const side = c.sides[s];
          side.openings.forEach((o, i) => {
            expect(o.b).toBeGreaterThan(o.a);
            expect(o.a, `${c.id} ${s}`).toBeGreaterThanOrEqual(
              side.from - 0.11,
            );
            expect(o.b, `${c.id} ${s}`).toBeLessThanOrEqual(side.to + 0.11);
            // Ways off a gallery lie above the ones on the floor.
            const next = side.openings
              .slice(i + 1)
              .find((x) => x.y0 < o.y1 && x.y1 > o.y0);
            if (next) expect(next.a, `${c.id} ${s}`).toBeGreaterThan(o.b);
          });
        }
  });
  test('windows only on outside walls above ground', () => {
    for (const { cells } of floors)
      for (const c of cells)
        for (const s of SIDES)
          if (c.sides[s].openings.some((o) => o.kind === 'window')) {
            expect(c.sides[s].exterior).toBe(true);
            expect(c.level).toBeGreaterThanOrEqual(0);
          }
    const classrooms = floors
      .flatMap((f) => f.cells)
      .filter((c) => c.kind === 'classroom' && c.level >= 0);
    const bright = classrooms.filter((c) =>
      SIDES.some((s) => c.sides[s].openings.some((o) => o.kind === 'window')),
    );
    // The rooms between the two corridors of F have none.
    const inner = classrooms.filter((c) => !bright.includes(c));
    expect(inner.map((c) => c.room!.name).sort()).toEqual([
      'F207',
      'F208',
      'F307',
      'F308',
    ]);
  });
  test('wall gaps are the parts without a full-height wall (rails do not count)', () => {
    const f = layouts.find((l) => l.buildingId === 'F')!;
    const first = f.floors.find((x) => x.floorId === '1')!;
    const gaps = wallGaps(f, first.base, 'u0', f.hall.u0, f.hall.v0, f.hall.v1);
    expect(gaps).toHaveLength(2);
    gaps.forEach((gap, i) => {
      expect(gap[0]).toBeCloseTo(first.corridors![i]!.v0, 3);
      expect(gap[1]).toBeCloseTo(first.corridors![i]!.v1, 3);
    });
  });
});

test('rows of prints fill the free corridor walls and leave room for door plates', () => {
  const row = ROOM_STYLES.prints.F!;
  for (const floorId of row.floors) {
    const { layout, floor, cells } = floors.find(
      (f) => f.layout.buildingId === 'F' && f.floor.floorId === floorId,
    )!;
    const corridors = cells.filter((c) => c.kind === 'corridor');
    let count = 0;
    for (const c of corridors)
      for (const name of SIDES) {
        const hung = picturesOn(layout.buildingId, floor.floorId, c, name);
        count += hung.length;
        if (!row.sides.includes(name) || c.sides[name].open)
          expect(hung).toEqual([]);
        hung.forEach((p, i) => {
          if (i) expect(p.a, `${c.id} ${name}`).toBeGreaterThan(hung[i - 1]!.b);
          for (const o of c.sides[name].openings)
            expect(
              o.kind === 'glazing' || o.kind === 'window'
                ? o.a > p.b || o.b < p.a
                : o.a > p.b + 1.2 || o.b < p.a - 1.2,
              `${c.id} ${name} at ${p.s}`,
            ).toBe(true);
        });
      }
    expect(count, floorId).toBeGreaterThan(5);
  }
});

test('an inlay line or strip that is not wanted has zeros, and the others fit the corridor', () => {
  for (const [name, f] of Object.entries(ROOM_STYLES.floors)) {
    // Distance and width come together; the first line switches all of them on.
    if (!f.lines[1])
      expect([...f.lines, ...f.strip], name).toEqual([0, 0, 0, 0, 0, 0]);
    if (!f.lines[3]) expect(f.lines[2], name).toBe(0);
    if (!f.strip[1]) expect(f.strip[0], name).toBe(0);
  }
  const { lines, strip } =
    ROOM_STYLES.floors[cellStyleOf('F', 'corridor').floor]!;
  expect(lines[3]).toBe(0);
  expect(strip[1]).toBe(0);
  expect(lines[0] + lines[1]).toBeLessThan(
    campus.meta.defaults.corridorWidth / 4,
  );
});

test('window and light rows are symmetric and keep clear of the board', () => {
  const w = ROOM_STYLES.windows.sliding!;
  const centres = windowCentres(10.8, 4.4, w);
  expect(centres.length).toBeGreaterThan(0);
  centres.forEach((c, i) => {
    expect(c + centres[centres.length - 1 - i]!).toBeCloseTo(10.8, 6);
    expect(Math.abs(c - 5.4) - w.width / 2).toBeGreaterThan(2.2 - 1e-6);
  });
  // A narrow room keeps a slim window each side of the board.
  expect(windowWidth(6.8, 4.2, ROOM_STYLES.windows.wide!)).toBeCloseTo(0.9, 6);
  expect(windowCentres(6.8, 4.2, ROOM_STYLES.windows.wide!)).toHaveLength(2);
  const lights = lightCentres(9, 2.4, 0.6, 0);
  lights.forEach((c, i) =>
    expect(c + lights[lights.length - 1 - i]!).toBeCloseTo(9, 6),
  );
  expect(Math.min(...lights)).toBeGreaterThan(0.6);
});

test('every sign with words hangs inside its block, under the ceiling', () => {
  for (const [id, signs] of Object.entries(ROOM_STYLES.signs))
    for (const s of signs) {
      const found = floors.find(
          (x) => x.layout.buildingId === id && x.floor.floorId === s.floor,
        ),
        cell = found && cellAt(found.cells, ...s.at);
      expect(cell, `${id} ${s.text}`).toBeDefined();
      expect(s.height + 0.2, s.text).toBeLessThan(cell!.y1 - cell!.y0);
      expect(cell!.sides[s.side].open && !s.hang, s.text).toBe(false);
    }
});
