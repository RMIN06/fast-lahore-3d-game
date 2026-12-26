import { expect, test } from 'vitest';
import { usePlayerStore } from '../../state/player-store';
import { testContext } from '../kit/testing';
import { start as farewell } from '../farewell/story';
import { start as rumours } from '../rumours/story';
import { LiveSession } from './session';

test('left on the start card, the player stands where they stood before', () => {
  const { ctx } = testContext('back');
  const feet = ctx.player.feet();
  ctx.player.setYaw(1.2);
  usePlayerStore.getState().setMode('third');
  const session = new LiveSession(ctx, function* (s) {
    s.put([feet[0] + 40, 0, feet[2] + 40]);
    ctx.player.setYaw(0);
    usePlayerStore.getState().setMode('first');
    yield;
    return { summary: '', score: {} };
  });
  expect(ctx.player.feet()).not.toEqual(feet);
  session.dispose();
  expect(ctx.player.feet()).toEqual(feet);
  expect(ctx.player.yaw()).toBe(1.2);
  expect(usePlayerStore.getState().mode).toBe('third');
});

test.each([
  ['farewell', farewell],
  ['rumours', rumours],
] as const)('%s: left in the middle, the player is put back', (_, start) => {
  const { ctx } = testContext('back');
  const feet = ctx.player.feet();
  const session = start(ctx, 'walk');
  for (let i = 0; i < 100; i += 1) session.update(0.05);
  expect(ctx.player.feet()).not.toEqual(feet);
  session.dispose();
  expect(ctx.player.feet()).toEqual(feet);
});
