import { pointInPolygon } from '../systems/campus-geometry';
import type { Vec2 } from '../types/campus';

// Buildings that a game has taken away for a while (Bomb F Block): the campus
// draws neither the block nor its rooms, doors and balcony plants. The game puts
// its own pieces there and gives the block back at its end.

const gone = new Map<string, readonly Vec2[]>();

/** Takes a building (its id in campus.json) out of the picture; the result brings it back. */
export function raze(id: string, footprint: readonly Vec2[]): () => void {
  gone.set(id, footprint);
  return () => void gone.delete(id);
}
export const razed = {
  /** Rises and falls with every change: something has to be drawn anew. */
  get count() {
    return gone.size;
  },
  has: (id: string): boolean => gone.has(id),
  /** Plants on balconies hang in the air without their house. */
  plant(x: number, y: number, z: number): boolean {
    if (!gone.size || y < 1) return false;
    for (const ground of gone.values())
      for (let k = 0; k < 5; k += 1)
        if (
          pointInPolygon(
            [
              x + (k === 1 ? 2 : k === 2 ? -2 : 0),
              z + (k === 3 ? 2 : k === 4 ? -2 : 0),
            ],
            ground as Vec2[],
          )
        )
          return true;
    return false;
  },
};
