import type { Vec3 } from '../systems/npc';
import { Mover } from './mover';
import type { Ring } from './mover';
import type { Person } from './rules';

// A guard hears it and comes running: the nearest man on duty, or one from
// behind the next corner when all of them are far. He stands between the two,
// and goes back to his gate afterwards.

/** Further away than this the one at the gate does not hear it (m). */
export const HEARS = 40;
const RUNS = 4.5,
  WALKS = 1.6;
/** He stands between the two for so long (s). */
const STANDS = 4.5;
/** One from behind the corner begins no nearer than this (m), and no further. */
const CORNER = 16,
  CORNER_FAR = 42;

/** The nearest male guard on duty within hearing. */
export function nearestGuard(
  people: Iterable<Person>,
  x: number,
  z: number,
): Person | undefined {
  let best: Person | undefined,
    least = HEARS;
  for (const p of people) {
    if (p.archetype !== 'guard' || p.body !== 'male' || p.prays) continue;
    const d = Math.hypot(p.at[0] - x, p.at[2] - z);
    if (d <= least) [best, least] = [p, d];
  }
  return best;
}

/**
 * Where a guard can appear: on his way, `way`, that ends at the fight, at the
 * last place out of the picture that is not too near.
 */
export function behindCorner(
  way: readonly Vec3[],
  seen: (x: number, y: number, z: number) => boolean,
): Vec3 | undefined {
  let gone = 0;
  let last: Vec3 | undefined;
  for (let i = way.length - 1; i > 0; i -= 1) {
    const a = way[i]!,
      b = way[i - 1]!;
    const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (let s = 0; s < long; s += 1) {
      const at = gone + s;
      if (at < CORNER) continue;
      const k = s / long;
      const p: Vec3 = [
        a[0] + (b[0] - a[0]) * k,
        a[1] + (b[1] - a[1]) * k,
        a[2] + (b[2] - a[2]) * k,
      ];
      if (at > CORNER_FAR) return last;
      last = p;
      if (!seen(...p)) return p;
    }
    gone += long;
  }
  return last;
}

export class Guard extends Mover {
  phase: 'run' | 'between' | 'back' = 'run';
  /** Has no gate of his own on the plan: the fight draws him. */
  readonly extra: boolean;
  private t = 0;
  private readonly post: Vec3;

  constructor(
    id: string,
    at: Vec3 | readonly [number, number, number],
    yaw: number,
    ring: Ring,
    extra = false,
  ) {
    super(id, at[0], at[1], at[2], yaw, ring);
    this.post = [at[0], at[1], at[2]];
    this.extra = extra;
  }

  /** Nobody is there any more, or it is done. */
  giveUp(): void {
    if (this.phase === 'run') {
      this.phase = 'back';
      this.t = 0;
    }
  }

  /** `a` and `b`: the two he parts. True in the moment he stands between them. */
  update(
    dt: number,
    a: { x: number; y: number; z: number },
    b: { x: number; y: number; z: number } | undefined,
  ): boolean {
    this.begin();
    this.t += dt;
    if (this.phase === 'run') {
      const other = b && Math.hypot(b.x - a.x, b.z - a.z) < 5 ? b : undefined;
      let x: number, z: number;
      if (other) {
        x = (a.x + other.x) / 2;
        z = (a.z + other.z) / 2;
      } else {
        // In front of the player.
        const d = Math.hypot(this.x - a.x, this.z - a.z) || 1;
        x = a.x + ((this.x - a.x) / d) * 1.1;
        z = a.z + ((this.z - a.z) / d) * 1.1;
      }
      const there = this.travel([x, a.y, z], RUNS, dt);
      if (!there && Math.hypot(this.x - x, this.z - z) > 0.3) return false;
      this.phase = 'between';
      this.t = 0;
      this.face(a.x, a.z);
      this.show('fight.stop', 0);
      return true;
    }
    if (this.phase === 'between') {
      this.face(a.x, a.z);
      this.show('fight.stop', this.t);
      if (this.t > STANDS) {
        this.phase = 'back';
        this.t = 0;
      }
      return false;
    }
    if (this.extra) {
      if (this.travel(this.post, WALKS, dt)) this.home = true;
      // He is gone as soon as nobody sees him.
      if (
        Math.hypot(this.x - a.x, this.z - a.z) > 14 &&
        !this.ring.seen(this.x, this.y, this.z)
      )
        this.home = true;
    } else this.goHome(this.post, false, dt);
    return false;
  }
}
