/**
 * How high everything is around the player, seen from above: the picture that
 * keeps rain out from under roofs and trees (src/realism/rain.ts), read back so
 * that rules can ask where it is dry. Pure; the picture is plain bytes.
 */
export interface RoofMap {
  /** Middle of the picture (x, z), its side in metres and in pixels. */
  at: readonly [number, number];
  side: number;
  pixels: number;
  /** Height of the camera, and how far down it sees. */
  top: number;
  depth: number;
  /** RGBA-packed depth, first row in the south. */
  data: Uint8Array;
}

/** Filled while a game asks for it (`want`). */
export const roof: { want: boolean; map?: RoofMap | undefined } = {
  want: false,
};

/** Height of the highest thing at (x, z); undefined outside the picture. */
export function roofHeight(
  map: RoofMap,
  x: number,
  z: number,
): number | undefined {
  const u = Math.floor(((x - map.at[0]) / map.side + 0.5) * map.pixels),
    v = Math.floor((0.5 - (z - map.at[1]) / map.side) * map.pixels);
  if (u < 0 || v < 0 || u >= map.pixels || v >= map.pixels) return undefined;
  const i = (v * map.pixels + u) * 4,
    d = map.data;
  // three.js packs depth in four bytes, the first one counting most.
  const depth =
    d[i]! / 256 +
    d[i + 1]! / 65536 +
    d[i + 2]! / 16777216 +
    d[i + 3]! / 4278190080;
  return map.top - map.depth * depth;
}

const TAPS: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.42, 0],
  [-0.42, 0],
  [0, 0.42],
  [0, -0.42],
  [0.3, 0.3],
  [-0.3, 0.3],
  [0.3, -0.3],
  [-0.3, -0.3],
];
/**
 * 0 open sky .. 1 dry, for somebody who stands at height y. A thin tree lets
 * a part of the rain through. Undefined where the picture ends.
 *
 * @example
 * coverAt(map, 4, 10, 0); // 0.55 under the edge of a tree
 */
export function coverAt(
  map: RoofMap,
  x: number,
  z: number,
  y: number,
): number | undefined {
  let over = 0;
  for (const [dx, dz] of TAPS) {
    const h = roofHeight(map, x + dx, z + dz);
    if (h === undefined) return undefined;
    if (h > y + 1.75) over += 1;
  }
  return over / TAPS.length;
}
