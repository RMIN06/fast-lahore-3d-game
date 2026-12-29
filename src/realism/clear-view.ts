import { Vector2 } from 'three';

// Leaves never fill the picture when the camera hangs behind the player: what is nearer to it than
// `reach` metres dissolves (plants-material.ts). Behind a vehicle that is nearly the whole way to it,
// on foot only the last metre. Trunks, hedges and flowers stay, and so do all shadows.

/** On foot, behind the own back (m). */
const WALK = 1;
/** Share of the way to the vehicle that is kept free. */
const WAY = 0.95;
/** Wood up to this far above the vehicle's height is trunk and stays (m); branches above it go on this share of the way. */
const TRUNK = 0.8,
  BRANCH = 0.7;
/** Quick when leaves come, slower when they come back, so that nothing flickers under a row of trees. */
const OPEN = 9,
  CLOSE = 2.5;

/** For the shader: how far leaves dissolve (m, 0: not at all), and how high a leaf must hang for more than the last metre. */
export const clearView = { uClear: { value: new Vector2(0, 0) } };

/** What the camera of a ride asked for in this picture (m), 0: nothing. */
let asked = 0;

/** In every picture behind a vehicle: metres to it, and the height above which leaves are in the way. */
export function clearTo(metres: number, height: number): void {
  asked = Math.max(0, metres);
  clearView.uClear.value.y = height;
}

/** How far leaves should dissolve. `behind`: the camera hangs behind the player, `ride`: metres to the vehicle. */
export const wantedReach = (behind: boolean, ride: number): number =>
  behind ? Math.max(WALK, ride * WAY) : 0;

/** Once a picture. */
export function stepClear(dt: number, behind: boolean): void {
  const reach = clearView.uClear.value,
    want = wantedReach(behind, asked);
  asked = 0;
  // Own eyes, free camera: at once, nothing is ever missing there.
  if (want === 0) reach.x = 0;
  else
    reach.x +=
      (want - reach.x) * (1 - Math.exp(-dt * (want > reach.x ? OPEN : CLOSE)));
}

/**
 * First thing in `main` of a plant pixel: most of a crown before the car is dropped before it reads
 * a picture. Needs `vViewPosition`; `part` 0 is wood that does not move: trunks and thick branches.
 */
export const CLEAR_VIEW = /* glsl */ `
  if (uClear.x > 0.0) {
    float near = dot(vViewPosition, vViewPosition);
    if (near < uClear.x * uClear.x) {
      float up = cameraPosition.y - dot(vViewPosition, viewMatrix[1].xyz);
      float reach = up > uClear.y ? uClear.x : min(uClear.x, ${WALK.toFixed(1)});
      // Thick branches go as well where they would hang bare before the eye; the trunk below them stays.
      if (vPart.y < 0.1) reach = up > uClear.y + ${TRUNK.toFixed(1)} ? reach * ${BRANCH.toFixed(1)} : 0.001;
      // A fixed pattern of points: no blending, no sorting.
      if (smoothstep(0.72, 1.0, sqrt(near) / reach) <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
    }
  }`;
