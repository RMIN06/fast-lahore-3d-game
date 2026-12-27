import { CRICKET } from '../../../minigames/sports/courts';
import type { Court } from '../../../minigames/sports/courts';
import type { Ground } from './play';

/** The ground as the logic sees it: along and across the pitch, wherever it lies. */
export function groundOf(court: Court): Ground {
  const { center, u, v } = court;
  const half = court.length / 2;
  return {
    half,
    crease: half - CRICKET.crease.popping,
    edge: court.edge.map(([x, z]) => {
      const dx = x - center[0],
        dz = z - center[1];
      return [dx * u[0] + dz * u[1], dx * v[0] + dz * v[1]] as const;
    }),
  };
}
