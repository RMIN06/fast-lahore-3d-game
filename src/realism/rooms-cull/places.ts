import type { FurnitureItem } from '../../systems/fixtures';
import { inRect, toLocal } from '../../systems/interior';
import type { InteriorLayout } from '../../systems/interior';
import type { RoomsOf } from '../furniture';
import { lightAt, lightGroups } from '../rooms-light';
import type { RoomLight } from '../rooms-light';
import { planFloor } from '../rooms-plan';
import type { Cell } from '../rooms-plan';

/**
 * In which room each piece of furniture stands and how bright it is there: the same lamps and
 * windows that light walls and floors. Every floor is planned when it is asked for first, and
 * lit when it is drawn first. Plain maths.
 *
 * @example
 * const field = new FurnitureField(items, doors, indoor, outdoor, roomsOf(layouts));
 */
export function roomsOf(layouts: readonly InteriorLayout[]): RoomsOf {
  interface Floor {
    layout: InteriorLayout;
    cells: Cell[];
    lights?: Map<Cell, RoomLight>;
  }
  const floors = new Map<string, Floor | undefined>();
  const floorOf = ({ buildingId, floorId }: FurnitureItem) => {
    const key = `${buildingId}:${floorId}`;
    if (!floors.has(key)) {
      const layout = layouts.find((l) => l.buildingId === buildingId),
        floor = layout?.floors.find((f) => f.floorId === floorId);
      floors.set(
        key,
        layout && floor && { layout, cells: planFloor(layout, floor) },
      );
    }
    return floors.get(key);
  };
  const out: [number, number] = [0, 0];
  return {
    cellOf(item) {
      const floor = floorOf(item);
      if (!floor) return -1;
      const { cells, layout } = floor;
      const named = item.spaceId
        ? cells.findIndex((c) => c.id === item.spaceId)
        : -1;
      if (named >= 0) return named;
      const [u, v] = toLocal(layout.frame, [
        item.position[0],
        item.position[2],
      ]);
      // A little beside the room counts too: things on a wall stand in its thickness.
      for (const spare of [0, 0.3]) {
        const at = cells.findIndex((c) => inRect(c.rect, u, v, spare));
        if (at >= 0) return at;
      }
      return -1;
    },
    lightAt(item, cell, to, at) {
      const floor = floorOf(item)!;
      floor.lights ??= lightGroups(floor.cells);
      const c = floor.cells[cell]!,
        light = floor.lights.get(c)!;
      const [u, v] = toLocal(floor.layout.frame, [
        item.position[0],
        item.position[2],
      ]);
      // At the height of a table top, from above and from all sides together.
      const h = Math.min(Math.max(item.position[1], c.y0) + 0.7, c.y1 - 0.4);
      let lamp = 0,
        day = 0;
      for (let i = 0; i < AROUND.length; i += 1) {
        const [x, y, z, share] = AROUND[i]!;
        lightAt(light, u, h, v, x, y, z, out);
        lamp += out[0] * share;
        day += out[1] * share;
      }
      to[at] = lamp;
      to[at + 1] = day;
    },
  };
}
const AROUND = [
  [0, 1, 0, 0.5],
  [1, 0, 0, 0.125],
  [-1, 0, 0, 0.125],
  [0, 0, 1, 0.125],
  [0, 0, -1, 0.125],
] as const;
