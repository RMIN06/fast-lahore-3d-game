import * as THREE from 'three';
import { expect, test } from 'vitest';
import { StillShadows } from './still-shadows';

test('a still picture that is being drawn is never the one in use', () => {
  const sun = new THREE.DirectionalLight(),
    world = new THREE.Group(),
    camera = new THREE.PerspectiveCamera();
  sun.castShadow = true;
  sun.position.set(0, 50, 0);
  sun.updateMatrixWorld();
  for (let i = 0; i < 8; i += 1) {
    const m = new THREE.Mesh(new THREE.BoxGeometry());
    m.castShadow = true;
    m.position.x = i / 4;
    world.add(m);
  }
  world.updateMatrixWorld(true);
  type Picture = { width: number; dispose: () => void };
  const picture = (): Picture => ({ width: 512, dispose: () => {} });
  let painted: Picture | undefined;
  const copied: unknown[] = [],
    drawing: unknown[] = [];
  const gl = {
    clear: () => {},
    shadowMap: {
      needsUpdate: false,
      render: ([light]: { shadow: { map: Picture | null } }[]) => {
        painted = light!.shadow.map ??= picture();
      },
    },
    // Stands for the framebuffer: the picture itself.
    properties: { get: (of: unknown) => ({ __webglFramebuffer: of }) },
    getContext: () => ({
      READ_FRAMEBUFFER: 1,
      bindFramebuffer: (_: number, of: unknown) => {
        if (of !== sun.shadow.map) copied.push(of);
      },
      blitFramebuffer: () => {},
    }),
  } as unknown as THREE.WebGLRenderer;
  sun.shadow.map = picture() as unknown as typeof sun.shadow.map;
  const still = new StillShadows(gl, sun, world, new Set(), camera);
  let shared = 0;
  for (let i = 0; i < 40; i += 1) {
    if (i % 9 === 5) still.stirred = true;
    const before = still.seen.parts;
    painted = undefined;
    still.step(0.016);
    sun.shadow.updateMatrices(sun);
    sun.shadow.getFrustum();
    const between = (still as unknown as { part: number }).part > 0;
    if (between && still.seen.parts > before) {
      drawing.push(painted);
      if (copied.at(-1) === painted) shared += 1;
    }
  }
  expect(drawing.length).toBeGreaterThan(5);
  expect(copied.length).toBeGreaterThan(30);
  expect(shared).toBe(0);
  still.dispose();
});
