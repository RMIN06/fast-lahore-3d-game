import { describe, expect, test } from 'vitest';
import campusJson from '../../../data/campus.json';
import { campusFurniture } from '../../systems/fixtures';
import { toWorld } from '../../systems/interior';
import { atOnce } from '../../systems/slices';
import { loadCampus } from '../../world/campus-loader';
import { interiorLayouts } from '../../world/interiors';
import { outlooksOf } from '../outlook';
import { buildFloor } from '../rooms-build';
import { leaves } from '../rooms-doors';
import { planFloor } from '../rooms-plan';
import type { SignSheet } from '../rooms-signs';
import { Around } from './around';
import { roomsOf } from './places';
import { CellRanges } from './ranges';

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const layouts = interiorLayouts(campus);
const D = layouts.find((l) => l.buildingId === 'D')!;
const middle = (floorId: string, id: string) => {
  const floor = D.floors.find((f) => f.floorId === floorId)!,
    cells = planFloor(D, floor),
    at = cells.findIndex((c) => c.id === id),
    { rect: r, y0 } = cells[at]!;
  const [x, z] = toWorld(D.frame, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
  return { at, x, y: y0 + 1.6, z, cells };
};
const classroom = D.floors.find((f) => f.floorId === '2')!.rooms[0]!.spaceId;

describe('ranges of a joined mesh', () => {
  const ranges = () => {
    const r = new CellRanges();
    r.add(4, 0, 30);
    r.add(2, 30, 60);
    r.add(2, 60, 90);
    r.add(7, 90, 120);
    return r;
  };
  test('one stretch from the first to the last room that shows', () => {
    const r = ranges().close(120);
    expect(r.pick((c) => c === 2)).toBe(true);
    expect([r.from, r.count]).toEqual([30, 60]);
    expect(r.pick((c) => c === 4 || c === 7)).toBe(true);
    expect([r.from, r.count]).toEqual([0, 120]);
    expect(r.pick(() => false)).toBe(false);
  });
  test('what belongs to no room always shows', () => {
    const r = ranges().close(150);
    expect(r.pick(() => false)).toBe(true);
    expect([r.from, r.count]).toEqual([120, 30]);
    r.pick((c) => c === 7);
    expect([r.from, r.count]).toEqual([90, 60]);
  });
});

/** Texts and pictures need a browser; where they stand on the sheet does not matter here. */
const sheet = {
  places: { get: () => ({ u0: 0, u1: 1, v0: 0, v1: 1 }) },
} as unknown as SignSheet;

test('every triangle behind the doors belongs to the room it lies in', () => {
  for (const l of layouts)
    for (const floor of l.floors.slice(0, 3)) {
      const cells = planFloor(l, floor),
        model = atOnce(buildFloor(l, floor, sheet));
      expect(model.cells).toBe(cells.length);
      for (const { part, geometry, ranges } of model.pieces) {
        if (part !== 'rooms') continue;
        const index = geometry.index!,
          p = geometry.getAttribute('position');
        let sum = 0;
        cells.forEach(({ rect: r }, i) => {
          if (!ranges.pick((c) => c === i)) return;
          sum += ranges.count;
          for (let k = ranges.from; k < ranges.from + ranges.count; k += 37) {
            const u = p.getX(index.getX(k)),
              v = p.getZ(index.getX(k));
            expect(u, `${l.buildingId} ${floor.floorId}`).toBeGreaterThan(
              r.u0 - 0.5,
            );
            expect(u).toBeLessThan(r.u1 + 0.5);
            expect(v).toBeGreaterThan(r.v0 - 0.5);
            expect(v).toBeLessThan(r.v1 + 0.5);
          }
        });
        // Rooms lie one after the other and nothing is left over.
        expect(sum).toBe(index.count);
      }
      model.dispose();
    }
});

describe('what somebody could see who turns round', () => {
  const around = new Around(outlooksOf(layouts));
  test('in a classroom: that room, and what the open door shows, but not the floor above', () => {
    const here = middle('2', classroom);
    expect(around.look(here)).toBe(true);
    expect(around.shows('D', '2', here.at)).toBe(true);
    expect(around.floorShows('D', '1')).toBe(false);
    const seen = here.cells.filter((_, i) => around.shows('D', '2', i));
    expect(seen.length).toBeLessThan(here.cells.length / 2);
    // Turning the head or standing still changes nothing.
    expect(around.look(here)).toBe(false);
  });

  test('a shut door closes the room, a door that begins to open shows it at once', () => {
    const here = middle('2', classroom);
    around.look(here);
    const corridor = here.cells.findIndex(
      (c, i) => c.kind === 'corridor' && around.shows('D', '2', i),
    );
    expect(corridor).toBeGreaterThanOrEqual(0);
    leaves.shut = (id) => id === `door:${classroom}`;
    expect(around.look(here)).toBe(true);
    expect(around.shows('D', '2', corridor)).toBe(false);
    expect(around.shows('D', '2', here.at)).toBe(true);
    // Only what hangs high behind it shows through the pane.
    expect(around.shows('D', '2', corridor, true)).toBe(true);
    // Over the leaf there is a pane: from higher up it shows what stands behind.
    around.look({ ...here, y: here.y + 0.7 });
    expect(around.shows('D', '2', corridor)).toBe(true);
    around.look(here);
    leaves.shut = () => false;
    expect(around.look(here)).toBe(true);
    expect(around.shows('D', '2', corridor)).toBe(true);
  });

  test('between two floors the last answer counts; outside nothing does', () => {
    const here = middle('2', classroom);
    around.look(here);
    expect(around.look({ x: 9999, y: 0, z: 9999 })).toBe(false);
    expect(around.shows('D', '2', here.at)).toBe(true);
    around.leave();
    expect(around.shows('D', '2', here.at)).toBe(false);
  });
});

test('furniture knows its room, and it is brighter by the window than far from it', () => {
  const items = campusFurniture(campus, layouts).filter((i) => i.buildingId),
    rooms = roomsOf(layouts);
  const lost = items.filter((i) => rooms.cellOf(i) < 0);
  expect(lost.length / items.length).toBeLessThan(0.02);
  const out = new Float32Array(items.length * 2);
  items.forEach((item, i) => {
    const cell = rooms.cellOf(item);
    if (cell >= 0) rooms.lightAt(item, cell, out, i * 2);
  });
  const own: number[] = [];
  items.forEach((item, i) => {
    if (item.spaceId === classroom) own.push(out[i * 2 + 1]!);
  });
  expect(Math.max(...own)).toBeGreaterThan(Math.min(...own) * 2);
});
