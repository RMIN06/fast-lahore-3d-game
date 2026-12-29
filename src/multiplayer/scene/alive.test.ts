import { expect, it } from 'vitest';
import { actOf, looksAt } from './alive';
import { liveState } from './sample';

it('waves with a salam, wide from far away, and only for a moment', () => {
  expect(actOf('salam', 100, 3)).toBe('social.waveNear');
  expect(actOf('salam', 100, 20)).toBe('social.waveFar');
  expect(actOf('salam', 5000, 3)).toBeUndefined();
  expect(actOf('yes', 100, 3)).toBe('social.nod');
  expect(actOf('library', 100, 3)).toBeUndefined();
});

it('looks at whoever talks, then at you, and never while he runs or prays', () => {
  const one = { state: 'idle', talks: false, toYou: 2, toTalker: 4 } as const;
  expect(looksAt(one)).toBe('talker');
  expect(looksAt({ ...one, talks: true })).toBe('you');
  expect(looksAt({ ...one, toTalker: Infinity })).toBe('you');
  expect(looksAt({ ...one, toTalker: Infinity, toYou: 5 })).toBeUndefined();
  for (const state of ['run', 'pray', 'jump', 'sedan'] as const)
    expect(looksAt({ ...one, state })).toBeUndefined();
});

it('knows a kick and a start before they are told', () => {
  expect(liveState('idle', 'Kick', 0)).toBe('kick');
  expect(liveState('walk', 'JumpAir', 1.6)).toBe('jump');
  expect(liveState('idle', 'Idle', 4.8)).toBe('run');
  expect(liveState('run', 'Walk', 0)).toBe('idle');
  expect(liveState('sit', 'Walk', 1.6)).toBe('sit');
});
