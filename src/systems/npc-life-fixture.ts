import { Doors } from './npc-doors';
import type { InteriorLayout } from './interior';
import type { NpcSim, NpcState } from './npc-sim';
import type { Vec3 } from './npc';

// Tests only: watches the crowd round a player and counts what looks wrong.

export interface Watched {
  /** Seconds in which two drawn people stood in each other, per minute. */
  inside: number;
  /** The same, only where at least one of them walked. */
  through: number;
  /** Seconds in which somebody moved sideways or backwards, per minute. */
  slides: number;
  /** Seconds in which somebody spun round faster than a person can, per minute. */
  spins: number;
  /** Seconds somebody stood in a door, per minute. */
  inDoor: number;
  /** Mean number of people near, of those who walk and of those who run. */
  near: number;
  walk: number;
  run: number;
  /** Two or more who walk side by side, mean number of people. */
  together: number;
  /** Mean and worst time of one step (ms). */
  ms: number;
  worst: number;
  doors: Map<string, number>;
}

export function watchLife(
  sim: NpcSim,
  layouts: InteriorLayout[],
  scene: {
    player: Vec3 | ((seconds: number) => Vec3);
    day: number;
    minutes: number;
    seconds: number;
    minute?: number;
    within?: number;
    step?: number;
    each?: (seconds: number) => void;
  },
): Watched {
  const { day, minute = 60, within = 40, step = 1 / 20 } = scene;
  const doors = new Doors(layouts);
  const last = new Map<NpcState, { at: Vec3; heading: number }>();
  const out: Watched = {
    inside: 0,
    through: 0,
    slides: 0,
    spins: 0,
    inDoor: 0,
    near: 0,
    walk: 0,
    run: 0,
    together: 0,
    ms: 0,
    worst: 0,
    doors: new Map(),
  };
  sim.setMinute(minute);
  const steps = Math.round(scene.seconds / step);
  let counted = 0;
  for (let k = 0; k < steps; k += 1) {
    const t = k * step;
    const player =
      typeof scene.player === 'function' ? scene.player(t) : scene.player;
    const before = performance.now();
    sim.update(step, { day, minutes: scene.minutes + t / minute }, player);
    const took = performance.now() - before;
    scene.each?.(t);
    // The first step plans the day.
    if (k > 5) {
      out.ms += took;
      out.worst = Math.max(out.worst, took);
    }
    if (t < 10) continue;
    counted += 1;
    const near = sim.present.filter(
      (n) =>
        Math.abs(n.position[1] - player[1]) < 5 &&
        Math.hypot(n.position[0] - player[0], n.position[2] - player[2]) <
          within,
    );
    out.near += near.length;
    for (const [i, a] of near.entries()) {
      const was = last.get(a);
      const [x, y, z] = a.position;
      const moves = was ? Math.hypot(x - was.at[0], z - was.at[2]) / step : 0;
      if (a.speed > 2.4) out.run += 1;
      else if (a.speed > 0.25) out.walk += 1;
      if (was && moves > 0.35 && moves < 12) {
        const way = Math.atan2(-(x - was.at[0]), -(z - was.at[2]));
        if (Math.cos(way - a.heading) < 0.4) out.slides += step;
      }
      if (was) {
        const turn = Math.abs(
          Math.atan2(
            Math.sin(a.heading - was.heading),
            Math.cos(a.heading - was.heading),
          ),
        );
        if (moves > 0.25 && turn > 9 * step) out.spins += step;
      }
      const door = a.speed < 0.2 && doors.at(a.position, 0.8);
      if (door) {
        out.inDoor += step;
        const name = `${a.day.archetype}:${a.status}:${a.day.activities[a.index]?.label}`;
        out.doors.set(name, (out.doors.get(name) ?? 0) + step);
      }
      let beside = false;
      for (const [j, b] of near.entries()) {
        if (a === b || Math.abs(b.position[1] - y) > 1) continue;
        const d = Math.hypot(b.position[0] - x, b.position[2] - z);
        if (
          !beside &&
          d < 1.3 &&
          a.speed > 0.6 &&
          b.speed > 0.6 &&
          Math.cos(a.heading - b.heading) > 0.9
        ) {
          const bx = b.position[0] - x,
            bz = b.position[2] - z;
          const ahead = Math.abs(
            -Math.sin(a.heading) * bx - Math.cos(a.heading) * bz,
          );
          beside = ahead < 0.45;
        }
        if (j > i && d < 0.3) {
          out.inside += step;
          if (a.speed > 0.2 || b.speed > 0.2) out.through += step;
        }
      }
      if (beside) out.together += 1;
      last.set(a, { at: [x, y, z], heading: a.heading });
    }
  }
  const minutes = (counted * step) / 60;
  for (const k of ['inside', 'through', 'slides', 'spins', 'inDoor'] as const)
    out[k] = +(out[k] / minutes).toFixed(2);
  for (const k of ['near', 'walk', 'run', 'together'] as const)
    out[k] = +(out[k] / counted).toFixed(2);
  out.ms = +(out.ms / Math.max(1, steps - 6)).toFixed(3);
  out.worst = +out.worst.toFixed(1);
  return out;
}
