/** Every Blender part of the campus, in loading order (public/world/<part>.glb and .json).
 * `green` has no model: only plants, made by scripts/build-green.ts. */
export const PARTS = [
  'courtyard',
  'cafe',
  'north',
  'south',
  'extras',
  'green',
  'block-A',
  'block-B',
  'block-C',
  'block-D',
  'block-E',
  'block-F',
] as const;
