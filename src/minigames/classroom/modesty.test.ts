import { Group, Scene, Vector4 } from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { air, TORCH_FAR, TORCH_NEAR } from '../../realism/atmosphere';
import { Cloak } from './cloak';
import type { Fright } from './fright';
import { Gloom } from './gloom';
import { lightFace } from './scare';
import type { ClassStage } from './stage';
import type { TeacherActor } from './teacher';

// Owner's rule: the dark scenes never draw the shape of a woman's body.

const world = (x: number, y: number, z: number): [number, number, number] => [
  120 + 0.6 * x + 0.8 * z,
  4 + y,
  -260 - 0.8 * x + 0.6 * z,
];
/** The joint of the head: as high as the mouth. */
const NECK = 1.45;
const teacher = (body: 'male' | 'female') =>
  ({
    x: 1,
    z: 2,
    who: { body, shirt: '#8a4f6d' },
    body: {
      yaw: Math.PI,
      root: new Group(),
      solver: {
        joints: new Map([['head', { at: { x: 0, y: NECK, z: 0 } }]]),
      },
      world: (p: { y: number }, out: { set: (...a: number[]) => unknown }) =>
        out.set(1, p.y, 2),
    },
  }) as unknown as TeacherActor;

/** What atmosphere.ts works out for a place, without the angle of the surface. */
function light(x: number, y: number, z: number) {
  const [a, b, c] = world(x, y, z);
  const { uTorch: t, uTorchDir: d } = air;
  const dx = t.value.x - a,
    dy = t.value.y - b,
    dz = t.value.z - c;
  const r = Math.hypot(dx, dy, dz);
  const aim = -(dx * d.value.x + dy * d.value.y + dz * d.value.z) / r;
  const step = (e0: number, e1: number) => {
    const k = Math.min(1, Math.max(0, (aim - e0) / (e1 - e0)));
    return k * k * (3 - 2 * k);
  };
  const cone =
    step(d.value.w, d.value.w + 0.09) * 0.75 + step(0.955, 0.992) * 0.6;
  const p = new Vector4(a, b, c, 1).applyMatrix4(air.uTorchAt.value);
  if (p.w <= 0) return cone * t.value.w;
  expect(p.x / p.w).toBeCloseTo(0.5);
  expect(p.z / p.w).toBeLessThan(1);
  const depth = (TORCH_NEAR * TORCH_FAR) / TORCH_FAR;
  const seen = p.w * 0.985 - 0.03 <= depth;
  // The shader leaves the weak edge of a common torch out; not of this one.
  expect(air.uTorchShade.value).toBeGreaterThan(0.95);
  return cone * t.value.w * (seen ? 1 : 1 - air.uTorchShade.value);
}

afterEach(() => vi.unstubAllGlobals());

describe('modesty in the dark scenes', () => {
  test.each([false, true])('the light ends at the collar (low %s)', (low) => {
    vi.stubGlobal('document', {});
    const scene = new Scene(),
      group = new Group();
    scene.add(group);
    const stage = {
      ctx: { scene: group },
      own: <T>(o: T) => o,
      world,
    } as unknown as ClassStage;
    const gloom = new Gloom(stage);
    const before = air.uTorchAt.value.clone();
    // Seen from further back in the room.
    lightFace({ gloom } as Fright, teacher('female'), 1, 5, 1, low);
    const call = [{}, scene, {}] as unknown as Parameters<
      Scene['onBeforeRender']
    >;
    scene.onBeforeRender(...call);
    const eyes = NECK + 0.07;
    expect(light(1, eyes, 2.09)).toBeGreaterThan(0.5);
    expect(light(1, eyes + 0.08, 2.08)).toBeGreaterThan(0.4);
    // The chin and the scarf under it still belong to the face.
    expect(light(1, eyes - 0.13, 2.1)).toBeGreaterThan(0.2);
    for (let y = 0; y <= NECK - 0.17; y += 0.05)
      for (let x = 0.5; x <= 1.5; x += 0.1)
        for (const z of [1.8, 2, 2.1, 2.2])
          expect(light(x, y, z), `${x} ${y} ${z}`).toBeLessThan(0.005);
    // The board behind her would draw her outline. (The low light is for
    // somebody beside the chair, far from the board.)
    for (let y = low ? 9 : 0.8; y <= 2.2; y += 0.1)
      for (let x = -1; x <= 3; x += 0.25)
        for (const z of [1, 1.3, 1.5])
          expect(light(x, y, z), `board ${x} ${y} ${z}`).toBeLessThan(0.02);
    scene.onAfterRender(...call);
    expect(air.uTorchShade.value).toBe(0);
    expect(air.uTorchMap.value).toBeNull();
    expect(air.uTorchAt.value.equals(before)).toBe(true);
  });

  test('a woman wears a wide cloak there, from the neck to the floor', () => {
    const ends: (() => void)[] = [];
    const stage = {
      own: <T>(o: T) => o,
      onEnd: (f: () => void) => ends.push(f),
    } as unknown as ClassStage;
    const cloak = new Cloak(stage);
    cloak.on(teacher('male'));
    expect(cloak.mesh.visible).toBe(false);
    const she = teacher('female');
    cloak.on(she);
    expect(cloak.mesh.visible).toBe(true);
    expect(cloak.mesh.material.color.r).toBeLessThan(0.01);
    cloak.mesh.geometry.computeBoundingBox();
    const { min, max } = cloak.mesh.geometry.boundingBox!;
    expect(max.y * cloak.mesh.scale.y).toBeCloseTo(NECK - 0.11);
    expect(min.y * cloak.mesh.scale.y).toBeLessThan(0.12);
    expect(max.x - min.x).toBeGreaterThan(0.7);
    // It is wide at the hips and at the chest too, all the way round.
    const p = cloak.mesh.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) {
      const y = p.getY(i);
      if (y > 0.88) continue;
      const far = (p.getX(i) / 0.262) ** 2 + (p.getZ(i) / 0.172) ** 2;
      expect(far).toBeGreaterThan(0.99);
    }
    cloak.on(she, true);
    expect(cloak.mesh.material.color.r).toBeGreaterThan(0.1);
    ends.forEach((f) => f());
    expect(she.body.root.children).toHaveLength(0);
  });
});
