import * as THREE from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import outdoor from '../../data/details/outdoor.json';
import { lampsOut } from '../realism/lamps';
import { lifted } from '../realism/lift';
import { driveEvents } from './events';
import type { Crash } from './events';
import { driver } from './hook';
import type { DrivePart, DriveView } from './parts';
import { bentAt, LEANS, poles, polesOf, stageOf, weightOf } from './poles';

vi.mock('../fx/sound', () => ({ fxPlay: () => undefined }));

const campus = polesOf(
  outdoor.solids.map(([x, z, y, w, d, h], i) => ({
    id: `solid:${i}`,
    x: x!,
    y: y!,
    z: z!,
    w: w!,
    d: d!,
    h: h!,
  })),
);

describe('poles of the campus', () => {
  test('lamps, signposts and the volleyball net, no roofs and no gates', () => {
    expect(campus.length).toBeGreaterThan(60);
    expect(campus.filter((p) => p.ids.length === 2)).toHaveLength(1);
    expect(campus.some((p) => p.w === 0.2)).toBe(true);
    for (const p of campus) expect(p.w).toBeLessThan(0.37);
  });
  test('two or three hits, never one', () => {
    expect(stageOf(weightOf(8))).toBe(1);
    expect(stageOf(weightOf(8) * 2)).toBe(2);
    expect(stageOf(weightOf(8) * 3)).toBe(3);
    expect(stageOf(weightOf(20))).toBe(1);
    expect(stageOf(weightOf(20) * 2)).toBe(3);
    expect(weightOf(1.5)).toBe(0);
  });
  test('keeps its length when it bends, and lies down when it breaks', () => {
    const out = { up: 0, along: 0, turn: 0 };
    bentAt(3, 0, 0, out);
    expect(out).toMatchObject({ up: 3, along: 0, turn: 0 });
    bentAt(3, 0, LEANS[2], out);
    expect(Math.hypot(out.up, out.along)).toBeGreaterThan(2.8);
    expect(Math.hypot(out.up, out.along)).toBeLessThanOrEqual(3.001);
    expect(out.up).toBeGreaterThan(2);
    bentAt(3, 0, LEANS[3], out);
    expect(out.up).toBeLessThan(0.5);
    expect(out.along).toBeGreaterThan(2.6);
  });
});

describe('a car against a lamp', () => {
  let part: DrivePart | undefined;
  afterEach(() => {
    part?.dispose();
    part = undefined;
    driver.rig = undefined;
  });

  test('leans, bends, breaks; the car goes on and all comes back', () => {
    const scene = new THREE.Scene(),
      world = new THREE.Group(),
      group = new THREE.Group(),
      root = new THREE.Group();
    world.name = 'realistic-world';
    group.name = 'part:north';
    const material = new THREE.MeshBasicMaterial({ name: 'plain' });
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6, 8).translate(0, 1.6, 0),
      material,
    );
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(1, 3, 1).translate(3, 1.5, 0),
      material,
    );
    group.add(post, wall);
    world.add(group);
    scene.add(world, root);
    scene.updateMatrixWorld(true);
    const whole = Array.from(post.geometry.index!.array),
      stone = Array.from(wall.geometry.index!.array);
    let stands = true;
    driver.rig = {
      colliders: new Map([
        [
          'solid:0',
          {
            halfExtents: () => ({ x: 0.17, y: 1.6, z: 0.17 }),
            translation: () => ({ x: 0, y: 1.6, z: 0 }),
            setEnabled: (on: boolean) => (stands = on),
          },
        ],
      ]),
    } as unknown as typeof driver.rig;
    const motion = { vx: 0, vz: 0 };
    const view = {
      effects: { root },
      car: { motion },
    } as unknown as DriveView;
    part = poles(view);
    const crash = (more: Partial<Crash> = {}) => {
      driveEvents.crash({
        vehicle: 'a',
        driven: true,
        speed: 8,
        x: -0.17,
        y: 0,
        z: 0,
        nx: -1,
        nz: 0,
        what: 'thing',
        ...more,
      });
      for (let i = 0; i < 400; i += 1) part!.update(1 / 60, view);
    };
    const top = () => {
      const m = root.getObjectByName('poles')!.children[0] as THREE.Mesh;
      m.geometry.computeBoundingBox();
      return m.geometry.boundingBox!;
    };
    crash({ speed: 1 });
    crash({ what: 'wall' });
    expect(root.getObjectByName('poles')!.children).toHaveLength(0);

    crash();
    expect(top().max.x).toBeGreaterThan(0.2);
    expect(top().max.y).toBeGreaterThan(3);
    expect(Array.from(wall.geometry.index!.array)).toEqual(stone);
    expect(Array.from(post.geometry.index!.array)).not.toEqual(whole);
    expect(stands).toBe(true);
    crash();
    expect(top().max.x).toBeGreaterThan(1.2);
    expect(motion.vx).toBe(0);
    crash();
    expect(top().max.y).toBeLessThan(0.7);
    expect(top().max.x).toBeGreaterThan(2.7);
    expect(stands).toBe(false);
    expect(motion.vx).toBeGreaterThan(3);
    expect(lampsOut.size).toBe(1);

    // A cricket match that clears the ground, or a new start: whole again.
    for (const back of lifted) back();
    expect(Array.from(post.geometry.index!.array)).toEqual(whole);
    expect(root.getObjectByName('poles')!.children).toHaveLength(0);
    expect(stands).toBe(true);
    expect(lampsOut.size).toBe(0);
  });
});
