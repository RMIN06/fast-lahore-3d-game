import type { Vector3 } from 'three';

// What counts on farewell day, without a picture.

/** Splashes until a friend is full of colour, and eggs that must land. */
export const FULL = 3,
  EGGS = 6;
/** After so many hits the friends begin to miss: a newcomer who stands still is not buried. */
export const MERCY = 3;
/** A chapter that somebody cannot finish goes on by itself after so long (s). */
export const PATIENCE = 100;

export const GRAVITY = 9.81;
/** Speed of a throw (m/s) for a held click of 0..1. */
export const speedOf = (power: number): number => 6.5 + 9.5 * power;

/** Where a thrown thing is after t seconds. */
export function flown(
  from: Vector3,
  v: Vector3,
  t: number,
  out: Vector3,
): Vector3 {
  return out.set(
    from.x + v.x * t,
    from.y + v.y * t - (GRAVITY / 2) * t * t,
    from.z + v.z * t,
  );
}

/**
 * The speed that takes a thing from a to b in a throw of this quickness:
 * the flat way if there is one, else as far as it goes (45 degrees).
 */
export function lob(
  a: Vector3,
  b: Vector3,
  speed: number,
  out: Vector3,
): Vector3 {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    dy = b.y - a.y;
  const far = Math.max(0.01, Math.hypot(dx, dz));
  const s2 = speed * speed;
  const root = s2 * s2 - GRAVITY * (GRAVITY * far * far + 2 * dy * s2);
  const tan = root > 0 ? (s2 - Math.sqrt(root)) / (GRAVITY * far) : 1;
  const cos = 1 / Math.sqrt(1 + tan * tan);
  return out.set(
    (dx / far) * speed * cos,
    speed * cos * tan,
    (dz / far) * speed * cos,
  );
}

/** Who is how colourful; the chapter ends when everybody is full. */
export class Tally {
  private readonly hits = new Map<string, number>();
  got = 0;
  add(id: string): number {
    const n = (this.hits.get(id) ?? 0) + 1;
    this.hits.set(id, n);
    return n;
  }
  of(id: string): number {
    return this.hits.get(id) ?? 0;
  }
  get total(): number {
    let n = 0;
    for (const h of this.hits.values()) n += h;
    return n;
  }
  full(ids: readonly string[], each = FULL): number {
    return ids.filter((id) => this.of(id) >= each).length;
  }
}

/** The one with the cake looks round, then is busy with the speech again. */
export const looksAt = (t: number): boolean => {
  const at = t % 6.4;
  return at > 3.7 && at < 5.6;
};
/** A moment before looking round one can see it coming. */
export const stirs = (t: number): boolean => {
  const at = t % 6.4;
  return at > 3.1 && at <= 3.7;
};

/** How high somebody is in the photo (m) → what the friends say. */
export const photoWord = (hop: number, inside: boolean): 'good' | 'late' =>
  inside && hop > 0.12 ? 'good' : 'late';
