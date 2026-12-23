import { describe, expect, it } from 'vitest';
import { birds, makeBirds } from './birds';

describe('birds', () => {
  it('fly above every roof and stay few', () => {
    const list = birds();
    expect(list.length).toBeLessThan(30);
    for (const b of list) {
      expect(b.y - 4).toBeGreaterThan(16);
      expect(b.r).toBeGreaterThan(20);
    }
  });
  it('are one draw call of a few triangles', () => {
    const mesh = makeBirds();
    expect(mesh.geometry.getAttribute('position').count / 3).toBeLessThan(12);
    expect(mesh.geometry.getAttribute('ring').count).toBe(birds().length);
  });
});
