import { expect, it } from 'vitest';
import { rng } from '../../systems/npc';
import { Powder } from './powder';

it('a striker leaves a clean trail in the powder, the rest stays', () => {
  const p = new Powder();
  p.dust(rng(3));
  expect(Math.min(...p.grid)).toBeGreaterThan(30);
  const beside = p.at(0, 0.2),
    before = p.at(0, 0);
  // In many small steps, as the physics moves it.
  for (let i = 0; i < 60; i += 1)
    p.wipe(-0.3 + i * 0.01, 0, -0.29 + i * 0.01, 0, 0.02, 0.2);
  expect(p.at(0, 0)).toBeLessThan(before * 0.6);
  expect(p.at(0, 0.2)).toBe(beside);
  // Nothing moved: nothing is wiped.
  p.wipe(0, 0.2, 0, 0.2, 0.02, 0);
  expect(p.at(0, 0.2)).toBe(beside);
  p.texture.dispose();
});
