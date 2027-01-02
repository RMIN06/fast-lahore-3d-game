import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { campusFurniture } from '../systems/fixtures';
import {
  DOOR_WIDTH,
  generateInterior,
  inRect,
  interiorColliders,
  toLocal,
} from '../systems/interior';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { lightCentres, planFloor } from './rooms-plan';
import type { Cell } from './rooms-plan';
import { glassDoors } from './rooms-doors';
import { beamLines, FRONT, piersOf } from './rooms-structure';
import { ROOM_STYLES } from './rooms-style';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const f = layouts.find((l) => l.buildingId === 'F')!,
  ground = f.floors.find((x) => x.level === 0)!;

test('only halls named in the data get columns; they are solid from floor to slab', () => {
  for (const l of layouts)
    expect(l.columns.length > 0, l.buildingId).toBe(
      l.buildingId in ROOM_STYLES.structures,
    );
  expect(f.columns.length).toBeGreaterThan(20);
  const solid = interiorColliders(f).filter((c) => /column/.test(c.id ?? ''));
  expect(solid).toHaveLength(f.columns.length);
  for (const c of f.columns) {
    expect(c.top - c.thickness).toBeCloseTo(ground.base, 6);
    expect(c.top).toBeGreaterThan(ground.base + 3);
  }
});

test('columns stand about 7 to 10 m apart', () => {
  const at = f.columns.map(
    ({ rect: r }) => [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2] as const,
  );
  for (const [u, v] of at) {
    const near = Math.min(
      ...at
        .filter(([a, b]) => a !== u || b !== v)
        .map(([a, b]) => Math.hypot(a - u, b - v)),
    );
    expect(near).toBeGreaterThan(6);
    expect(near).toBeLessThan(10);
  }
});

test('columns and glass keep clear of furniture, stairs, atrium and the way in', () => {
  const items = campusFurniture(campus, layouts).filter(
    (i) => i.buildingId === 'F' && i.floorId === 'G',
  );
  expect(items.length).toBeGreaterThan(300);
  for (const i of items) {
    const [u, v] = toLocal(f.frame, [i.position[0], i.position[2]]);
    // A chair or table is up to 0.45 m around its middle; plants and bins stand at walls.
    const pad = i.model.startsWith('table') ? 0.45 : 0.3;
    for (const c of f.columns)
      expect(
        inRect(c.rect, u, v, pad),
        `${i.model} at ${u.toFixed(2)}, ${v.toFixed(2)}`,
      ).toBe(false);
    for (const s of f.screens)
      expect(
        Math.abs(u - s.a[0]) < pad + 0.05 &&
          v > s.a[1] - pad &&
          v < s.b[1] + pad,
        `${i.model} in the glass front`,
      ).toBe(false);
  }
  const voids = f.voids.map((o) => o.rect);
  for (const { rect: r } of f.columns) {
    const u = (r.u0 + r.u1) / 2,
      v = (r.v0 + r.v1) / 2;
    for (const keep of [f.shaft, ...voids])
      expect(inRect(keep, u, v, 0.3)).toBe(false);
    for (const d of f.doors)
      expect(v > d.vestibule.v0 - 0.3 && v < d.vestibule.v1 + 0.3).toBe(false);
  }
  // The glass front opens in line with every door of the hall and with the counter.
  for (const d of f.doors.filter((x) => !x.room)) {
    const v = (d.vestibule.v0 + d.vestibule.v1) / 2;
    for (const s of f.screens)
      expect(v > s.a[1] - 1 && v < s.b[1] + 1).toBe(false);
  }
  // The cafe's own door hangs in an opening of exactly its width.
  const door = ground.rooms[0]!.door.v,
    edges = f.screens.flatMap((s) => [s.a[1], s.b[1]]);
  for (const side of [-1, 1])
    expect(
      edges.some((e) => Math.abs(e - door - (side * DOOR_WIDTH) / 2) < 0.001),
    ).toBe(true);
});

test('piers of the glass front leave room for the open leaves beside every way through', () => {
  const { v0: low, v1: high } = f.interior;
  expect(f.screens.length).toBeGreaterThan(2);
  let piers = 0;
  for (const s of f.screens) {
    const [from, to] = [s.a[1], s.b[1]].sort((p, q) => p - q) as [
      number,
      number,
    ];
    const ways = [from > low + 0.2, to < high - 0.2] as const,
      list = piersOf(from, to, ways);
    piers += list.length;
    let cursor = from;
    for (const [a, b] of [...list, [to, to] as const]) {
      const beside = (cursor === from && ways[0]) || (a === to && ways[1]);
      expect(a - cursor, `glass from ${cursor}`).toBeGreaterThan(
        beside ? FRONT.leaf + 0.2 : 0.9,
      );
      expect(a - cursor).toBeLessThan(FRONT.bay + 0.001);
      cursor = b;
    }
  }
  expect(piers).toBeGreaterThan(5);
  // Nobody gets closer to the glass than half a body, about 0.3 m.
  expect(FRONT.deep).toBeLessThan(0.2);
});

test('doors in the glass fronts of the cafe and the book shop are clear, at the offices of F and C frosted', () => {
  const doors = glassDoors(layouts);
  const like = (look: string) =>
    [...doors].filter(([, l]) => l === look).map(([id]) => id);
  expect(like('clear')).toEqual(['door:F-G-CAFE', 'door:F-G-BOOKSHOP']);
  expect(like('frosted').length).toBeGreaterThan(8);
  expect(like('frosted').every((id) => /^door:(F-1|C-2|C-G)-/.test(id))).toBe(
    true,
  );
});

/** Middles of the ceiling lights of a space, along u and along v. */
const lampsOf = ({ box, light: l }: Cell) => ({
  u: lightCentres(box.u1 - box.u0, l.pitch[0], l.half[0], l.offset[0]).map(
    (u) => u + box.u0,
  ),
  v: lightCentres(box.v1 - box.v0, l.pitch[1], l.half[1], l.offset[1]).map(
    (v) => v + box.v0,
  ),
});

test('lamps in the hall hang between its beams, those of the cafe between the columns', () => {
  const cells = planFloor(f, ground),
    cafe = cells.find((c) => c.kind === 'cafe')!,
    hall = cells.find((c) => c.kind === 'hall')!,
    look = ROOM_STYLES.structures.F!;
  const lines = beamLines(f.columns);
  // The widest moulding of a beam, or a column.
  const wide = { hall: look.beam[0] / 2 + 0.24, cafe: look.size / 2 };
  const dots = lampsOf(hall),
    rows = lampsOf(cafe);
  for (const u of dots.u.filter((x) => x > hall.rect.u0))
    for (const b of lines.u)
      expect(Math.abs(u - b), `u ${u}`).toBeGreaterThan(
        wide.hall + hall.light.half[0],
      );
  for (const v of dots.v)
    for (const b of lines.v)
      expect(Math.abs(v - b), `v ${v}`).toBeGreaterThan(
        wide.hall + hall.light.half[1],
      );
  for (const v of rows.v)
    for (const b of lines.v)
      expect(Math.abs(v - b), `v ${v}`).toBeGreaterThan(
        wide.cafe + cafe.light.half[1],
      );
});

test('light panels of the tiled cafe ceiling fill whole tiles', () => {
  const { light: l, style } = planFloor(f, ground).find(
    (c) => c.kind === 'cafe',
  )!;
  expect(style.ceiling).toBe('tiles');
  // The tile grid starts in the middle of the room, see the ceiling shader.
  for (const i of [0, 1] as const)
    for (const edge of [
      l.offset[i] - l.half[i],
      l.offset[i] + l.half[i],
      l.pitch[i],
    ])
      expect(Math.abs(edge / 0.6 - Math.round(edge / 0.6))).toBeLessThan(1e-6);
});

test('menu board and round lamps over the cafe counter hang clear of the light panels', () => {
  const cafe = planFloor(f, ground).find((c) => c.kind === 'cafe')!,
    look = ROOM_STYLES.structures.F!,
    menu = look.menu!,
    counter = (cafe.rect.u0 + cafe.rect.u1) / 2 + look.shift;
  for (const u of lampsOf(cafe).u)
    for (const at of [menu.lamps, menu.out])
      expect(Math.abs(u - counter - at)).toBeGreaterThan(
        cafe.light.half[0] + 0.09,
      );
  // Nobody touches it: over head height, and under the ceiling.
  expect(menu.height).toBeGreaterThan(2.1);
  expect(ground.base + menu.height + 0.53).toBeLessThan(cafe.y1);
});

test('a structure on a floor with a corridor is refused by name', () => {
  const b = campus.buildings.find((x) => x.id === 'F')!;
  expect(() =>
    generateInterior(b, campus.meta.defaults, 0, [], {
      floors: ['2'],
      size: 0.6,
      u: [0],
      v: [0],
    }),
  ).toThrow(/2 is not an open floor/);
});
