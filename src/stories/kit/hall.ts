import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import { toWorld } from '../../systems/interior';
import type { Vec3 } from '../../minigames/types';
import { isClear } from './ground';

/** A free patch of floor: its middle, and where its front looks (yaw). */
export interface Patch {
  at: Vec3;
  yaw: number;
}

/**
 * A row of equal free patches in a room, nearest to its door: places for
 * exhibition tables. Undefined when the room has no such row.
 */
export function freeRow(
  spaceId: string,
  count: number,
  width: number,
  depth: number,
  gap = 0.4,
): Patch[] | undefined {
  const layouts = interiorLayouts(loadedCampus.campus);
  for (const l of layouts)
    for (const f of l.floors)
      for (const room of f.rooms) {
        if (room.spaceId !== spaceId) continue;
        const { rect, door } = room;
        const clear = (u: number, v: number) => {
          const [x, z] = toWorld(l.frame, u, v);
          return isClear([x, f.base, z], 0.3);
        };
        let best:
          { far: number; row: [number, number][]; alongU: boolean } | undefined;
        for (const alongU of [true, false]) {
          const [w, d] = alongU ? [width, depth] : [depth, width];
          const step = width + gap;
          const long = step * count - gap;
          const uLen = alongU ? long : depth,
            vLen = alongU ? depth : long;
          for (let u = rect.u0 + 0.3; u + uLen < rect.u1 - 0.3; u += 0.5)
            for (let v = rect.v0 + 0.3; v + vLen < rect.v1 - 0.3; v += 0.5) {
              const far = Math.hypot(
                u + uLen / 2 - door.u,
                v + vLen / 2 - door.v,
              );
              if (best && far >= best.far) continue;
              let ok = true;
              for (let a = 0; ok && a <= uLen + 0.01; a += 0.4)
                for (let b = 0; ok && b <= vLen + 0.01; b += 0.4)
                  ok = clear(u + a, v + b);
              if (!ok) continue;
              const row = Array.from(
                { length: count },
                (_, i): [number, number] => [
                  u + w / 2 + (alongU ? i * step : 0),
                  v + d / 2 + (alongU ? 0 : i * step),
                ],
              );
              best = { far, row, alongU };
            }
        }
        if (!best) return undefined;
        // The front looks to the side with more of the room.
        const [u0, v0] = best.row[0]!;
        const plus = best.alongU
          ? rect.v1 - v0 > v0 - rect.v0
          : rect.u1 - u0 > u0 - rect.u0;
        const s = plus ? 1 : -1;
        const dir = best.alongU ? l.frame.v : l.frame.u;
        const yaw = Math.atan2(-dir[0] * s, -dir[1] * s);
        return best.row.map(([u, v]) => {
          const [x, z] = toWorld(l.frame, u, v);
          return { at: [x, f.base, z], yaw };
        });
      }
  return undefined;
}
