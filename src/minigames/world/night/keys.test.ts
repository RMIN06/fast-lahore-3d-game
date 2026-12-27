import { expect, it } from 'vitest';
import { rowsOf } from '../../../ui/keys-parse';
import { Cables, Fuses } from './jobs';
import { nightKeys } from './keys';

const at = {
  hands: 'work' as 'work' | 'lever' | 'cord' | 'walk' | 'empty',
  cinema: true,
  near: false,
  picked: -1,
  pulls: true,
  out: false,
};
/** What the first key does now. */
const first = (
  now: Partial<typeof at> & { cables?: Cables; fuses?: Fuses } = {},
) => rowsOf(nightKeys({ ...at, ...now }))[0]?.does;

it('says what E does with a cable', () => {
  const cables = new Cables(3, () => 0.5);
  expect(first({ cables })).toBe('move your hand');
  expect(first({ cables, picked: 0 })).toBe('take the cable');
  cables.take(0);
  expect(first({ cables, picked: 1 })).toBe('put it in');
  expect(first({ cables })).toBe('let it drop');
});
it('says what E does with a fuse, and never points at a good one', () => {
  const fuses = new Fuses(() => 0.5),
    tray = fuses.holders.length,
    burnt = fuses.holders.indexOf('burnt'),
    good = fuses.holders.indexOf('good');
  expect(first({ fuses, picked: good })).toBe('move your hand');
  expect(first({ fuses, picked: burnt })).toBe('pull it out');
  fuses.touch(burnt);
  expect(first({ fuses, picked: tray })).toBe('throw it away');
  fuses.reach();
  expect(first({ fuses, picked: tray })).toBe('take a new fuse');
  fuses.reach();
  expect(first({ fuses, picked: burnt })).toBe('put it in');
});
it('shows the pulls, the way and nothing while one can only look', () => {
  expect(first({ hands: 'lever' })).toBe('pull the lever down');
  expect(first({ hands: 'cord' })).toBe('pull the cord out');
  expect(first({ hands: 'cord', out: true })).toBe('and pull again');
  expect(first({ hands: 'lever', pulls: false })).toBeUndefined();
  expect(first({ hands: 'walk', cinema: false })).toBe('walk');
  expect(first({ hands: 'walk', cinema: false, near: true })).toBe(
    'open the box',
  );
  expect(first({ hands: 'empty' })).toBeUndefined();
});
