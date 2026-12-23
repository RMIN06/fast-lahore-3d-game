import { expect, test, vi } from 'vitest';
import {
  Group,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  Texture,
} from 'three';
import type { Camera, Scene, WebGLRenderer } from 'three';
import { prepare, texturesOf } from './prepare';

test('finds every picture once, in plain and shader materials', () => {
  const [map, normalMap, water] = [new Texture(), new Texture(), new Texture()];
  const brick = new MeshStandardMaterial({ map, normalMap });
  const pool = new ShaderMaterial({ uniforms: { tMap: { value: water } } });
  const inner = new Group().add(new Mesh(undefined, [brick, pool]));
  const root = new Group().add(new Mesh(undefined, brick), inner);
  expect(texturesOf(root)).toEqual(new Set([map, normalMap, water]));
});

test('a driver that never reports its shaders cannot hold up the game', async () => {
  vi.useFakeTimers();
  const gl = {
    getRenderTarget: () => null,
    setRenderTarget: () => undefined,
    compileAsync: () => new Promise(() => undefined),
  } as unknown as WebGLRenderer;
  let done = false;
  void prepare(gl, {} as Scene, {} as Camera, new Group(), false).then(() => {
    done = true;
  });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(done).toBe(false);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(done).toBe(true);
  vi.useRealTimers();
});
