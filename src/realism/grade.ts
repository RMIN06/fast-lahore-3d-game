import { ShaderChunk } from 'three';

/**
 * The film curve of three.js turns bright colours pale. After it, weak colours get some of
 * their strength back (strong ones stay as they are), and shade gets a little depth.
 */
const GRADE_GLSL = /* glsl */ `
vec3 gradeColour( vec3 c ) {
	float most = max( c.r, max( c.g, c.b ) ), least = min( c.r, min( c.g, c.b ) );
	float grey = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	float weak = 1.0 - ( most - least ) / max( most, 1e-3 );
	c = mix( vec3( grey ), c, 1.0 + 0.3 * weak );
	return saturate( c * mix( 0.86, 1.03, smoothstep( 0.0, 0.3, grey ) ) );
}
`;
const START = 'vec3 ACESFilmicToneMapping( vec3 color ) {',
  END = 'return saturate( color );';

/** The film curve in three.js' shader text with the grade behind it; undefined when three.js has changed. */
export function graded(chunk: string): string | undefined {
  const a = chunk.indexOf(START),
    b = chunk.indexOf(END, a);
  if (a < 0 || b < 0) return undefined;
  return (
    chunk.slice(0, a) +
    GRADE_GLSL +
    chunk.slice(a, b) +
    'return gradeColour( saturate( color ) );' +
    chunk.slice(b + END.length)
  );
}

/** Call once, before any material is compiled. */
export function gradeColours(): void {
  const mine = graded(ShaderChunk.tonemapping_pars_fragment);
  if (mine) ShaderChunk.tonemapping_pars_fragment = mine;
  else console.warn('Another film curve in three.js: colours stay as they are');
}
