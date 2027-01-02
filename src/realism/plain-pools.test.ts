import { Mesh } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { addPool, waterAt } from '../fx/water';
import { density, dryHaze, wetHaze } from '../state/rain-look';
import { PlainPools, poolEdge } from './plain-pools';

describe('before the look of rain is built', () => {
  const pool = { x: 0, z: 0, r: 3, full: 1 };
  let away = () => {};
  afterEach(() => away());

  it('shows the pools of a game where they are deep, and only until then', () => {
    const plain = new PlainPools();
    plain.update(true);
    expect(plain.group.children).toHaveLength(0);
    away = addPool(pool);
    plain.update(true);
    const mesh = plain.group.children[0] as Mesh;
    expect(mesh.geometry.getAttribute('normal').getY(0)).toBeCloseTo(1);
    for (const [x, z] of poolEdge(pool)) {
      expect(waterAt(x * 0.8, z * 0.8).puddle).toBeGreaterThan(0.4);
      expect(waterAt(x * 1.25, z * 1.25).puddle).toBeLessThan(0.5);
    }
    plain.update(false);
    expect(plain.group.children).toHaveLength(0);
  });

  it('keeps both kinds of haze the same', () => {
    const before = density.value;
    dryHaze.density = 0.01;
    dryHaze.color.set('#123456');
    expect(wetHaze.density).toBe(0.01);
    expect(wetHaze.color.getHexString()).toBe('123456');
    expect([dryHaze.isFogExp2, wetHaze.isFogExp2]).toEqual([false, true]);
    dryHaze.density = before;
  });
});
