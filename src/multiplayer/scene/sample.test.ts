import { expect, test } from 'vitest';
import { ANIMATIONS } from '../../systems/character';
import type { Fixture } from '../../systems/fixtures';
import { feetOnMat } from '../../systems/npc-prayer';
import { POSE_STATES, sampleSchema } from '../protocol';
import { ownSample } from './sample';

const seat = (kind: Fixture['kind']) =>
  ({ id: 's', kind, position: [10, 4, -20], yaw: 1.5 }) as unknown as Fixture;
const at = { x: 1.23456, y: 0.1, z: -7 };
const state = (s: ReturnType<typeof ownSample>) => POSE_STATES[s[5]];

test('every movement of the player has its number', () => {
  for (const a of ANIMATIONS) expect(state(ownSample(5, at, 0, a))).toBe(a);
});

test('a body that has turned round many times still fits', () => {
  const s = ownSample(12.7, at, 20 * Math.PI + 1, 'walk');
  expect(sampleSchema.parse(s)).toEqual(s);
  expect(s[0]).toBe(12);
  expect(s[1]).toBeCloseTo(at.x, 2);
  expect(s[4]).toBeCloseTo(1, 2);
});

test('sitting is the place and direction of the chair', () => {
  const s = ownSample(0, at, 0, 'idle', seat('seat'));
  expect(s.slice(1, 5)).toEqual([10, 4, -20, 1.5]);
  expect(state(s)).toBe('sit');
});

test('on a mat it is prayer, with the feet where the game puts them', () => {
  const mat = seat('prayer');
  const s = ownSample(0, at, 0, 'idle', mat);
  expect(state(s)).toBe('pray');
  feetOnMat(mat).forEach((v, i) => expect(s[i + 1]).toBeCloseTo(v, 2));
});
