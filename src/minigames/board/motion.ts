import * as THREE from 'three';

// Hand movements: something is lifted, carried in an arc and set down.

/** A thing on the table that can be moved by hand. */
export interface Movable {
  at: THREE.Vector3;
  /** Turn about the vertical, and lean (0 upright, PI/2 lying). */
  turn: number;
  lean: number;
}

export interface Carry {
  to?: THREE.Vector3;
  turn?: number;
  lean?: number;
  /** Highest point above the straight line (m). */
  lift?: number;
  time: number;
  delay?: number;
  /** Called when the hand lifts it, and when it stands again. */
  begin?: () => void;
  end?: () => void;
  ease?: (t: number) => number;
}

interface Running extends Carry {
  thing: Movable;
  t: number;
  from: Movable;
}

const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
/** Falls over: slow, then fast, with one small bounce. */
export const topple = (t: number) =>
  t < 0.72
    ? (t / 0.72) ** 3
    : 1 - 0.055 * Math.sin(((t - 0.72) / 0.28) * Math.PI);

export class Hands {
  private running: Running[] = [];

  get busy() {
    return this.running.length > 0;
  }

  carry(thing: Movable, c: Carry) {
    // A new movement replaces the old one from wherever the thing is now.
    this.running = this.running.filter((r) => r.thing !== thing);
    this.running.push({
      ...c,
      thing,
      t: -(c.delay ?? 0),
      from: { at: thing.at.clone(), turn: thing.turn, lean: thing.lean },
    });
  }

  /** Moves everything on; true while something moves. */
  update(dt: number): boolean {
    if (!this.running.length) return false;
    for (const r of [...this.running]) {
      const before = r.t;
      r.t += dt;
      if (r.t < 0) continue;
      if (before <= 0) {
        r.from = {
          at: r.thing.at.clone(),
          turn: r.thing.turn,
          lean: r.thing.lean,
        };
        r.begin?.();
      }
      const t = Math.min(1, r.t / r.time),
        k = (r.ease ?? smooth)(t);
      if (r.to) {
        r.thing.at.lerpVectors(r.from.at, r.to, k);
        // Up first, down last: the arc is flat at the top.
        if (r.lift)
          r.thing.at.y +=
            r.lift *
            Math.min(1, Math.sin(Math.PI * t) * 1.35) *
            Math.min(1, 4 * Math.sin(Math.PI * t));
      }
      if (r.turn !== undefined)
        r.thing.turn = r.from.turn + (r.turn - r.from.turn) * k;
      if (r.lean !== undefined)
        r.thing.lean = r.from.lean + (r.lean - r.from.lean) * k;
      if (t === 1) {
        this.running = this.running.filter((x) => x !== r);
        r.end?.();
      }
    }
    return true;
  }

  /** Finish every movement at once (new game, fast tests). */
  finish() {
    for (let i = 0; i < 20 && this.running.length; i += 1) this.update(60);
  }

  clear() {
    this.running = [];
  }
}
