import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import type { Camera, Object3D, WebGLRenderer } from 'three';
import { expect, test } from 'vitest';
import { Fresh, LONGEST_AWAY } from './fresh';

function driver() {
  const programs = new Map<object, { done: boolean; isReady(): boolean }>();
  const asked: object[] = [];
  const gl = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    compile: (o: Object3D) =>
      o.children.forEach((c) => {
        const m = (c as Mesh).material as object;
        asked.push(m);
        if (!programs.has(m))
          programs.set(m, {
            done: false,
            isReady() {
              return this.done;
            },
          });
      }),
    properties: { get: (m: object) => ({ currentProgram: programs.get(m) }) },
  } as unknown as WebGLRenderer;
  return { gl, asked, finish: () => programs.forEach((p) => (p.done = true)) };
}

test('a new thing comes into the picture when its shader is there, a known one at once', () => {
  const { gl, asked, finish } = driver();
  let now = 0;
  const fresh = new Fresh(gl, new Scene(), {} as Camera, () => now);
  const root = new Group(),
    box = new BoxGeometry(),
    kit = new MeshStandardMaterial();
  const a = new Mesh(box, kit),
    b = new Mesh(box, kit);
  b.layers.set(3);
  const was = b.layers.mask;
  root.add(a, b);
  fresh.look(root, false);
  expect(asked).toEqual([kit]);
  expect([a.layers.mask, b.layers.mask]).toEqual([0, 0]);
  expect(a.parent).toBe(root);
  finish();
  fresh.look(root, false);
  expect([a.layers.mask, b.layers.mask]).toEqual([1, was]);
  const c = new Mesh(box, kit);
  root.add(c);
  fresh.look(root, false);
  expect(c.layers.mask).toBe(1);
  // Another material on a known thing counts as new, and one that never comes is not waited for.
  c.material = new MeshStandardMaterial();
  fresh.look(root, false);
  expect(c.layers.mask).toBe(0);
  root.remove(c);
  now = LONGEST_AWAY + 1;
  fresh.look(root, false);
  expect(c.layers.mask).toBe(1);
  expect(asked).toHaveLength(2);
});
