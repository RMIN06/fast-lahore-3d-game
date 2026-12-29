import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { raze } from '../../state/razed';
import { CampusCull } from './campus-cull';

const outline = [
  [-20, -12],
  [20, -12],
  [20, -10],
  [-20, -10],
] as const;

function setup() {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 200),
    world = new THREE.Group(),
    people = new THREE.Group();
  camera.position.set(0, 1.7, 0);
  camera.updateMatrixWorld();
  people.name = 'npcs';
  scene.add(world, people);
  const thing = (x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    m.position.set(x, 1, z);
    world.add(m);
    return m;
  };
  const person = (x: number, z: number) => {
    const g = new THREE.Group();
    g.name = 'npc:one';
    g.position.set(x, 0, z);
    people.add(g);
    return g;
  };
  let collected: THREE.Object3D[] = [];
  const all = [thing(0, -5), thing(0, -30), thing(0, 30), person(1, -25)];
  const gl = {
    shadowMap: {
      render: () => {
        // By now everything has to be back.
        expect(all.every((o) => o.visible)).toBe(true);
      },
    },
  } as unknown as THREE.WebGLRenderer;
  let inside: string | undefined;
  const asked: unknown[] = [];
  const cull = new CampusCull(
    gl,
    scene,
    camera,
    [{ choose: (line) => asked.push(line) }],
    () => [inside, undefined],
  );
  cull.add(world);
  cull.wall('A', outline, [
    { of: 'A', ax: -20, az: -11, bx: 20, bz: -11, top: 9 },
  ]);
  /** Which of the four a picture of this camera shows. */
  const shown = (eye: THREE.Camera = camera) => {
    scene.updateMatrixWorld(true);
    scene.onBeforeRender(
      gl,
      scene,
      eye,
      ...([] as unknown as [never, never, never]),
    );
    collected = all.filter((o) => o.visible);
    gl.shadowMap.render([], scene, eye);
    return all.map((o) => collected.includes(o));
  };
  return {
    cull,
    shown,
    scene,
    asked,
    enter: (id?: string) => (inside = id),
  };
}

describe('what is left out of the picture', () => {
  test('things behind the viewer and behind a house, for the own camera only', () => {
    const { shown, asked } = setup();
    expect(shown()).toEqual([true, false, false, false]);
    expect(asked.at(-1)).toBeDefined();
    expect(shown(new THREE.PerspectiveCamera())).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });
  test('not behind a house that is open, gone, or switched off', () => {
    const { shown, enter, cull } = setup();
    enter('A');
    expect(shown()).toEqual([true, true, false, true]);
    enter();
    expect(shown()).toEqual([true, false, false, false]);
    const back = raze('A', []);
    expect(shown()).toEqual([true, true, false, true]);
    back();
    expect(shown()).toEqual([true, false, false, false]);
    cull.on = false;
    expect(shown()).toEqual([true, true, true, true]);
  });
  test('afterwards everything is as before', () => {
    const { cull, shown, scene } = setup();
    cull.dispose();
    expect(shown()).toEqual([true, true, true, true]);
    expect(Object.hasOwn(scene, 'onBeforeRender')).toBe(true);
  });
});
