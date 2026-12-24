import { ShaderChunk } from 'three';
import { expect, test } from 'vitest';
import { facingOnly, fewerReads, swap } from './shadow-reads';

// Fails after an update of three.js that changes the shader texts we build on.

test('soft shadows read level 0, so that a branch can skip them', () => {
  const s = fewerReads(ShaderChunk.shadowmap_pars_fragment);
  expect(s).toContain('textureLod( depths, uv, 0.0 )');
  expect(s).toContain('shadowIntensity > 0.0');
  const soft = s.slice(
    s.indexOf('SHADOWMAP_TYPE_PCF_SOFT'),
    s.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )'),
  );
  // Every texel of the 4 x 4 square once, as in three.js; leaves read only the middle four.
  const [few, all] = soft.slice(soft.indexOf('#ifdef')).split('#else');
  expect(few!.match(/SHADOW_READ\(/g)).toHaveLength(4);
  expect(all!.match(/SHADOW_READ\(/g)).toHaveLength(16);
  const at = [...all!.matchAll(/SHADOW_READ\( (-?\d\.0), (-?\d\.0) \)/g)].map(
    (m) => `${m[1]} ${m[2]}`,
  );
  expect(new Set(at).size).toBe(16);
  // The other kinds of shadow stay as they are.
  expect(s).toContain('shadow = VSMShadow(');
  expect(s.split('#if').length).toBe(s.split('#endif').length);
});

test('surfaces facing away from the sun do not ask the shadow map, leaves do', () => {
  const s = facingOnly(ShaderChunk.lights_fragment_begin);
  expect(s).toContain('dot( geometryNormal, directLight.direction ) > 0.0');
  expect(s).toContain('!defined( LIT_THROUGH )');
  // Spot lights keep their own line.
  expect(s).toContain('getShadow( spotShadowMap[ i ]');
});

test('a changed text is noticed', () => {
  expect(() => swap('abc', 'x', 'y')).toThrow(/three\.js changed/);
});
