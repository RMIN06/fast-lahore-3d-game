import type { BufferGeometry } from 'three';

/** '<pack>.<name>', for example 'cafe.cup'. */
export type HeldName<P extends string = string> = `${P}.${string}`;

/**
 * Makes the shape of a thing in the hand: metres, y up, vertex colours (`color`,
 * linear), the place where the hand closes at 0, 0, 0. A few hundred triangles.
 */
export type HeldMaker = () => BufferGeometry;

export type HeldRecord<P extends string = string> = Readonly<
  Record<HeldName<P>, HeldMaker>
>;
