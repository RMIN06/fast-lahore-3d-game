import { Vector4, type Vector3 } from 'three';

export type LampPoint = readonly [x: number, y: number, z: number];

/** Two globes of one post count as one light in the shader. */
export function mergeLamps(
  points: readonly LampPoint[],
  reach = 1.3,
): LampPoint[] {
  const out: [number, number, number, number][] = [];
  for (const [x, y, z] of points) {
    const near = out.find(
      (l) =>
        Math.hypot(l[0] / l[3] - x, l[2] / l[3] - z) < reach &&
        Math.abs(l[1] / l[3] - y) < 0.6,
    );
    if (near) {
      near[0] += x;
      near[1] += y;
      near[2] += z;
      near[3] += 1;
    } else out.push([x, y, z, 1]);
  }
  return out.map(([x, y, z, n]) => [x / n, y / n, z / n]);
}

const FADE_FROM = 38,
  FADE_TO = 55;

/**
 * For lamp-glow.ts: brightness of the lamps, and the distances between which the light of the
 * shader slots fades out.
 */
export const lampLight = { value: new Vector4(0, FADE_FROM, FADE_TO, 0) };

/** The lamps of the campus are this much stronger than a lamp of brightness 1 in the shaders. */
export const OUTDOORS = 1.8;

/** Lamps that lie on the ground (driving/poles.ts): no light within `r` of there. */
export interface LampOut {
  x: number;
  z: number;
  r: number;
}
export const lampsOut = new Set<LampOut>();
const isOut = (l: LampPoint): boolean => {
  for (const o of lampsOut)
    if (Math.hypot(l[0] - o.x, l[2] - o.z) < o.r) return true;
  return false;
};

/** Writes the lamps nearest to `eye` into the shader slots, `power` times as bright; far ones fade out. */
export function nearestLamps(
  lamps: readonly LampPoint[],
  eye: Vector3,
  brightness: number,
  slots: Vector4[],
  power = 1,
): void {
  let used = 0;
  lampLight.value.x = brightness;
  if (brightness > 0.01) {
    const near = lamps
      .map((l) => ({ l, d: Math.hypot(l[0] - eye.x, l[2] - eye.z) }))
      .filter((e) => e.d < FADE_TO && !(lampsOut.size && isOut(e.l)))
      .sort((a, b) => a.d - b.d)
      .slice(0, slots.length + 1);
    // The first lamp left out sets where the last slot has fully faded.
    const edge = near.length > slots.length ? near[slots.length]!.d : FADE_TO;
    const start = Math.min(FADE_FROM, edge * 0.75);
    lampLight.value.set(brightness, start, edge, 0);
    for (const { l, d } of near.slice(0, slots.length)) {
      const fade = Math.max(
        0,
        Math.min(1, (edge - d) / Math.max(edge - start, 0.01)),
      );
      slots[used++]!.set(l[0], l[1], l[2], brightness * power * fade);
    }
  }
  for (; used < slots.length; used += 1) slots[used]!.set(0, -1000, 0, 0);
}
