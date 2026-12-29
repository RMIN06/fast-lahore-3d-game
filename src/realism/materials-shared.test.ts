import { beforeAll, expect, test, vi } from 'vitest';
import type { MeshStandardMaterial, WebGLRenderer } from 'three';
import { ShaderLib } from 'three';
import { worldMaterial } from './materials';

beforeAll(() => {
  vi.stubGlobal('ImageData', class {});
  vi.stubGlobal('fetch', () => new Promise(() => undefined));
});

/** What decides about the shader, its text, and how strong the stains are. */
const shaderOf = (m: MeshStandardMaterial) => {
  const s = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader,
  };
  m.onBeforeCompile(s as never, undefined as unknown as WebGLRenderer);
  return {
    key: `${m.customProgramCacheKey()} ${Object.keys(m.defines ?? {}).join()}`,
    text: s.vertexShader + s.fragmentShader,
    stains: s.uniforms.uStains?.value,
  };
};

test('surfaces that share a shader have the same text, and stains of their own', () => {
  const names = 'brick brick_dark marble bark cement zigzag zigzag_red clay stone deadwood soil grass concrete old_wall'; // prettier-ignore
  const all = names.split(' ').map((name) => shaderOf(worldMaterial(name, 1)));
  const texts = new Map<string, string>();
  for (const { key, text } of all) {
    expect(texts.get(key) ?? text).toBe(text);
    texts.set(key, text);
  }
  // Ground with fallen leaves on it is one of its own.
  expect(texts.size).toBe(7);
  expect(all.slice(0, 5).map((s) => s.stains)).toEqual([
    0.45, 0.45, 0.15, 0.3, 0.5,
  ]);
});
