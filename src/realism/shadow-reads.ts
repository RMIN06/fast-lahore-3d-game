import { ShaderChunk } from 'three';

// three.js looks up its soft shadows with sixteen reads for every pixel drawn, wherever the
// pixel lies. On a small graphics chip that is a good part of the picture's cost. Here
// the reads are left out where they cannot change anything.

/** Turns a shader text of three.js into ours; says so when an update of three.js has changed it. */
export function swap(source: string, from: string, to: string): string {
  if (source.split(from).length !== 2)
    throw new Error(`three.js changed its shaders: ${from.slice(0, 60)}`);
  return source.replace(from, () => to);
}

/** The part of `source` between two texts, which stay. */
function swapBetween(
  source: string,
  start: string,
  end: string,
  to: string,
): string {
  const a = source.indexOf(start),
    b = source.indexOf(end, a);
  if (a < 0 || b < 0)
    throw new Error(`three.js changed its shaders: ${start.slice(0, 60)}`);
  return source.slice(0, a + start.length) + to + source.slice(b);
}

/** Shadows are looked up as if their map had at most this many texels a side. */
const SOFT_GRID = '1700.0';

/**
 * Same weights as three.js: a square of 4 x 4 texels. The middle and the corners come first; where all
 * eight agree (most pixels lie well inside light or shade) the other eight are not read. Only a slanted
 * line one texel wide (5 to 11 cm) can lie between them; its soft fringe is a little harder then.
 * Materials with FEW_SHADOW_READS make do with the middle.
 */
const SOFT = /* glsl */ `
			// Hazy air blurs a shadow over about a quarter of a metre, on fine and coarse maps alike.
			vec2 grid = min( shadowMapSize, vec2( ${SOFT_GRID} ) );
			vec2 texelSize = vec2( 1.0 ) / grid;
			vec2 f = fract( shadowCoord.xy * grid + 0.5 );
			vec2 uv = shadowCoord.xy - f * texelSize;
			#define SHADOW_READ( x, y ) texture2DCompare( shadowMap, uv + vec2( x, y ) * texelSize, shadowCoord.z )
			#ifdef FEW_SHADOW_READS
			// On plants, their trunks and pots nobody sees that an edge is a little less soft.
			shadow = mix( mix( SHADOW_READ( 0.0, 0.0 ), SHADOW_READ( 1.0, 0.0 ), f.x ), mix( SHADOW_READ( 0.0, 1.0 ), SHADOW_READ( 1.0, 1.0 ), f.x ), f.y );
			#else
			// The weak shadows of the moon (Environment.tsx) make do with that as well.
			vec4 inner = vec4( SHADOW_READ( 0.0, 0.0 ), SHADOW_READ( 1.0, 0.0 ), SHADOW_READ( 0.0, 1.0 ), SHADOW_READ( 1.0, 1.0 ) );
			if ( shadowIntensity < 0.72 ) shadow = mix( mix( inner.x, inner.y, f.x ), mix( inner.z, inner.w, f.x ), f.y );
			else {
			float middle = dot( inner, vec4( 1.0 ) );
			vec4 corner = vec4( SHADOW_READ( -1.0, -1.0 ), SHADOW_READ( 2.0, -1.0 ), SHADOW_READ( -1.0, 2.0 ), SHADOW_READ( 2.0, 2.0 ) );
			float lit = middle + dot( corner, vec4( 1.0 ) );
			shadow = step( 4.0, lit );
			if ( lit > 0.5 && lit < 7.5 ) shadow = (
				middle +
				mix( SHADOW_READ( -1.0, 0.0 ), SHADOW_READ( 2.0, 0.0 ), f.x ) +
				mix( SHADOW_READ( -1.0, 1.0 ), SHADOW_READ( 2.0, 1.0 ), f.x ) +
				mix( SHADOW_READ( 0.0, -1.0 ), SHADOW_READ( 0.0, 2.0 ), f.y ) +
				mix( SHADOW_READ( 1.0, -1.0 ), SHADOW_READ( 1.0, 2.0 ), f.y ) +
				mix( mix( corner.x, corner.y, f.x ), mix( corner.z, corner.w, f.x ), f.y )
			) * ( 1.0 / 9.0 );
			}
			#endif
`;

/** `shadowmap_pars_fragment` with reads that a branch really skips. */
export function fewerReads(chunk: string): string {
  // Shadow maps have no smaller copies, so level 0 is the same picture. A plain texture2D compares
  // neighbouring pixels and is therefore done on both sides of an `if`, even where nothing needs it.
  let s = swap(
    chunk,
    'unpackRGBAToDepth( texture2D( depths, uv ) )',
    'unpackRGBAToDepth( textureLod( depths, uv, 0.0 ) )',
  );
  s = swap(
    s,
    'bool frustumTest = inFrustum && shadowCoord.z <= 1.0;',
    'bool frustumTest = inFrustum && shadowCoord.z <= 1.0 && shadowIntensity > 0.0;',
  );
  return swapBetween(
    s,
    '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )\n',
    '\n		#elif defined( SHADOWMAP_TYPE_VSM )',
    SOFT,
  );
}

/**
 * `lights_fragment_begin`: what faces away from the sun is dark without asking the shadow map.
 * Leaves (LIT_THROUGH) let light through from behind and still ask.
 */
export function facingOnly(chunk: string): string {
  return swap(
    chunk,
    'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;',
    `{
		bool shadowMatters = directLight.visible && receiveShadow;
		#if !defined( LIT_THROUGH ) && !defined( USE_CLEARCOAT )
		shadowMatters = shadowMatters && dot( geometryNormal, directLight.direction ) > 0.0;
		#endif
		if ( shadowMatters ) directLight.color *= getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] );
		}`,
  );
}

/** Call once, before any material is compiled. */
export function installShadowReads(): void {
  try {
    const reads = fewerReads(ShaderChunk.shadowmap_pars_fragment),
      begin = facingOnly(ShaderChunk.lights_fragment_begin);
    ShaderChunk.shadowmap_pars_fragment = reads;
    ShaderChunk.lights_fragment_begin = begin;
  } catch (e) {
    // The game looks the same without it, only slower. The unit test fails in this case.
    console.warn('Shadows are looked up the slow way:', e);
  }
}
