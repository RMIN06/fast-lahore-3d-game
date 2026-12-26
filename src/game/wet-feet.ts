import type { splash, waterAt } from '../fx/water';

/** One step to the next (m), walking and running. */
const STEP = 0.74,
  RUN_STEP = 1.25;
/** Other people splash only near the player (m), and only the first few of them. */
const NEAR = 13,
  OTHERS = 60;

interface Walker {
  x: number;
  z: number;
  /** Way since the last step (m). */
  way: number;
}

/** Every step in water throws some up: the player's and those of the people around. */
export class WetFeet {
  private readonly own: Walker = { x: 0, z: 0, way: 0 };
  private readonly others: Walker[] = [];
  private speed = 0;
  private high = 0;

  update(
    dt: number,
    feet: readonly [number, number, number],
    people: readonly (readonly [number, number, number])[],
    water: typeof waterAt,
    throwUp: typeof splash,
    /** The player sits in a vehicle: its wheels splash, no feet. */
    rides = false,
  ): void {
    const [x, y, z] = feet,
      { own } = this;
    const moved = Math.hypot(x - own.x, z - own.z);
    if (moved > 3 || rides) own.way = 0;
    else own.way += moved;
    own.x = x;
    own.z = z;
    // The place comes about ten times a second: smooth it.
    this.speed +=
      (Math.min(8, moved / Math.max(dt, 1e-3)) - this.speed) *
      Math.min(1, dt * 4);
    // Coming down from a jump is a step as well, and a big one.
    const landed = this.high > 0.25 && y < 0.2;
    this.high = Math.max(
      y < 0.2 ? 0 : y,
      landed ? 0 : this.high * (y < 0.2 ? 0 : 1),
    );
    if (landed || own.way > (this.speed > 3.4 ? RUN_STEP : STEP)) {
      own.way = 0;
      if (y < 0.24) {
        const here = water(x, z, y);
        if (here.puddle > 0.25)
          throwUp('foot', [x, y, z], {
            strength: landed ? 1.2 : 0.3 + Math.min(0.7, this.speed / 7),
          });
      }
    }
    const n = Math.min(OTHERS, people.length);
    for (let i = 0; i < n; i += 1) {
      const p = people[i]!;
      const w = (this.others[i] ??= { x: p[0], z: p[2], way: 0 });
      const d = Math.hypot(p[0] - w.x, p[2] - w.z);
      w.way = d > 1 ? 0 : w.way + d;
      w.x = p[0];
      w.z = p[2];
      if (w.way < STEP) continue;
      w.way = 0;
      if (p[1] > 0.24 || Math.hypot(p[0] - x, p[2] - z) > NEAR) continue;
      if (water(p[0], p[2], p[1]).puddle > 0.25)
        throwUp('foot', [p[0], p[1], p[2]], { strength: 0.3 });
    }
  }
}
