import { expect, it } from 'vitest';
import { rowsOf } from '../../../ui/keys-parse';
import { fogKeys } from './keys';

const at = { near: false, ready: true, pause: false, captions: false };
const names = (now: Partial<typeof at> = {}) =>
  rowsOf(fogKeys({ ...at, ...now })).map((r) => {
    expect(r.caps.length, r.id).toBeGreaterThan(0);
    return r.id;
  });

it('shows asking only beside somebody, and shouting only with breath', () => {
  expect(names()).toEqual(['Click', 'Mouse', 'WASD', 'Shift', '1']);
  expect(names({ near: true })[0]).toBe('E');
  expect(names({ near: true })).toHaveLength(6);
  expect(names({ ready: false })).not.toContain('Click');
  expect(names({ near: true, pause: true })).not.toContain('E');
  expect(rowsOf(fogKeys({ ...at, film: true })).map((r) => r.id)).toEqual([
    'E',
  ]);
});
