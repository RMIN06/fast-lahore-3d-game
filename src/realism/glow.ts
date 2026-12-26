import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * One pixel without a valid colour (a root or power of a negative number in some
 * shader) is a speck nobody sees, but the glow blurs it into a black box over half
 * the screen. So the glow only takes colours that are numbers, up to a sane light.
 */
const READ = 'vec4 texel = texture2D( tDiffuse, vUv );';
const SAFE = /* glsl */ `${READ}
			texel = vec4( texel.r >= 0.0 ? min( texel.r, 256.0 ) : 0.0, texel.g >= 0.0 ? min( texel.g, 256.0 ) : 0.0, texel.b >= 0.0 ? min( texel.b, 256.0 ) : 0.0, 1.0 );`;

export function onlyValidColours(glow: UnrealBloomPass): void {
  const pass = glow.materialHighPassFilter;
  if (!pass.fragmentShader.includes(READ))
    throw new Error('The glow of three.js reads its picture in a new way');
  pass.fragmentShader = pass.fragmentShader.replace(READ, SAFE);
}
