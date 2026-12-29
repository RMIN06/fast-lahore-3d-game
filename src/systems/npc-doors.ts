import { toWorld } from './interior';
import type { InteriorLayout } from './interior';
import type { Vec3 } from './npc';

// Every place one walks through: the doors of the rooms and of the blocks. Nobody
// chooses to stand there. All of it comes from the plan of the inside.

/** Nobody stands still nearer to the middle of a door than this (m). */
export const DOOR_ROOM = 1.15;

const CELL = 4;
const key = (x: number, z: number) =>
  `${Math.floor(x / CELL)}|${Math.floor(z / CELL)}`;

export class Doors {
  private readonly cells = new Map<string, Vec3[]>();
  readonly all: Vec3[] = [];

  constructor(layouts: readonly InteriorLayout[]) {
    for (const { frame, floors, doors } of layouts) {
      for (const { rooms } of floors)
        for (const { door, anchor, kind } of rooms) {
          // Nothing hangs between a car park or an open sitting place and its hall.
          if (kind === 'parking' || kind === 'open_seating') continue;
          const [x, z] = toWorld(frame, door.u, door.v);
          this.add([x, anchor[1], z]);
        }
      const [ground] = floors;
      const y = ground?.rooms[0]?.anchor[1] ?? 0;
      for (const { position } of doors) this.add([position[0], y, position[1]]);
    }
  }

  private add(at: Vec3): void {
    this.all.push(at);
    const k = key(at[0], at[2]);
    const cell = this.cells.get(k);
    if (cell) cell.push(at);
    else this.cells.set(k, [at]);
  }

  /** The door somebody at this place stands in. */
  at([x, y, z]: Vec3, room = DOOR_ROOM): Vec3 | undefined {
    for (let i = -1; i <= 1; i += 1)
      for (let j = -1; j <= 1; j += 1)
        for (const d of this.cells.get(key(x + i * CELL, z + j * CELL)) ?? [])
          if (Math.abs(d[1] - y) < 1.5 && Math.hypot(d[0] - x, d[2] - z) < room)
            return d;
    return undefined;
  }
}
