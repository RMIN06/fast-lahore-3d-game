// The skin of the head under the hair. It is painted dark in the picture, but
// not quite: a little skin shows, and where the hair of a coarse body is thin
// that looked like bald spots. Here the vertices of the scalp are marked, and
// the shader of people.ts takes the skin colour out of them.
import type { BufferGeometry } from 'three';

/** Hair cards, and skin that hair grows on, by roughness (art/people.py), out of 255. */
const HAIR = 0.68 * 255,
  GROWN = 0.8 * 255;
/** Skin has 255 in the second number of `mask`; the scalp gets this: still more than half. */
export const SCALP = 150;
/** Hair this near (m) makes the skin a scalp and not a beard. */
const NEAR = 0.025;

const cell = (x: number, y: number, z: number) =>
  Math.round(x / NEAR) * 73856093 +
  Math.round(y / NEAR) * 19349663 +
  Math.round(z / NEAR) * 83492791;

/** Marks the scalp of all levels in the `mask`; tells how many vertices it found. */
export function markScalp(geometry: BufferGeometry): number {
  const p = geometry.getAttribute('position').array;
  const mask = geometry.getAttribute('mask').array;
  const hair = new Set<number>();
  const n = p.length / 3;
  for (let v = 0; v < n; v += 1)
    if (
      Math.abs(mask[v * 4]! - HAIR) < 3 &&
      mask[v * 4 + 1] === 0 &&
      mask[v * 4 + 2] === 0
    )
      hair.add(cell(p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!));
  let found = 0;
  for (let v = 0; v < n; v += 1) {
    if (mask[v * 4]! < GROWN || mask[v * 4 + 1]! < 200) continue;
    let near = false;
    for (let k = 0; k < 27 && !near; k += 1)
      near = hair.has(
        cell(
          p[v * 3]! + ((k % 3) - 1) * NEAR,
          p[v * 3 + 1]! + ((((k / 3) | 0) % 3) - 1) * NEAR,
          p[v * 3 + 2]! + (((k / 9) | 0) - 1) * NEAR,
        ),
      );
    if (!near) continue;
    mask[v * 4 + 1] = SCALP;
    found += 1;
  }
  return found;
}
