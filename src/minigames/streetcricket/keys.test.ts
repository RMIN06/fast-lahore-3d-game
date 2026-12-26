import { expect, it } from 'vitest';
import { rowsOf } from '../../ui/keys-parse';
import { streetKeys } from './keys';

const codes = (...of: Parameters<typeof streetKeys>) =>
  rowsOf(streetKeys(...of)).map((r) => r.caps.flatMap((c) => c.cap.codes));

it('offers the bat only while a ball can still be hit', () => {
  const aim = ['Move', 'KeyA', 'KeyD'];
  const all = [aim, ['Mouse0', 'Space'], ['Mouse2']];
  for (const phase of ['ready', 'runup', 'flight'] as const)
    expect(codes(phase, false)).toEqual(all);
  for (const phase of ['flight', 'hit', 'called'] as const)
    expect(codes(phase, true)).toEqual([aim]);
  // The menu before a round shows its own keys.
  expect(codes('round', false)).toEqual([]);
});
