import { ShaderChunk } from 'three';
import { expect, it } from 'vitest';
import { graded } from './grade';

it('finds the film curve of this version of three.js, and only that one changes', () => {
  const before = ShaderChunk.tonemapping_pars_fragment,
    after = graded(before)!;
  expect(after).toContain('return gradeColour( saturate( color ) );');
  expect(after.split('return saturate( color );').length).toBe(
    before.split('return saturate( color );').length - 1,
  );
});
