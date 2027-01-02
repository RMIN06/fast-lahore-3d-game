import { FogExp2 } from 'three';

// Wet walls, puddles and their mirror images are more than half of what the graphics driver has
// to build for every surface of the campus, and most days are dry. So the campus opens without
// them on a dry day. As soon as rain is on its way they are built beside the game, a few at a
// time, and take over when all of them are there (RealWorld.tsx). Once there, they stay.

/** How dense the haze is, for every shader that draws it. */
export const density = { value: 0.004 };

/**
 * Haze whose kind tells three.js which of its two shaders a surface gets: FOG_EXP2 is defined
 * only with the look of rain (wet.ts).
 */
class Haze extends FogExp2 {
  constructor(rain: boolean) {
    super('#ccc4b8', density.value);
    Object.assign(this, { isFogExp2: rain });
    Object.defineProperty(this, 'density', {
      get: () => density.value,
      set: (to: number) => void (density.value = to),
    });
  }
}
export const dryHaze = new Haze(false),
  wetHaze = new Haze(true);
// Whoever changes the haze changes both.
wetHaze.color = dryHaze.color;

export const rainLook = {
  /** Rain is on its way, or a game put water on the ground. */
  wanted: false,
  /** The shaders with rain are built: they are used from now on. */
  ready: false,
};
