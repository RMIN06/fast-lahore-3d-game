import { beforeEach, expect, test, vi } from 'vitest';
import type { FxVoice } from '../../fx/sound';
import { callData, recordings } from './calls';
import { Caller, WAITS } from './voice';

const sound = vi.hoisted(() => ({
  come: (() => undefined) as (v: unknown) => void,
  loops: [] as string[],
}));
vi.mock('../../fx/sound', () => ({
  fxFetch: () => Promise.resolve(undefined),
  fxLoop: (name: string) => {
    sound.loops.push(name);
    return { set: () => undefined, stop: () => undefined };
  },
  fxVoice: () =>
    new Promise((done) => {
      sound.come = done;
    }),
}));
beforeEach(() => {
  sound.loops = [];
});

const call = callData().find((c) => recordings()[c.id]?.lines['1'])!;
const take = () => {
  const stop = vi.fn();
  return { seconds: 9, now: () => 0, over: false, stop } satisfies FxVoice;
};
const run = (caller: Caller, seconds: number) => {
  for (let i = 0; i < seconds * 20; i += 1) caller.update(1 / 20);
};

test('the line waits for its recording and does not jump back', async () => {
  const caller = new Caller(call.voice);
  caller.begin(call, '1');
  run(caller, 1.5);
  const { t } = caller;
  expect(t).toBeLessThan(0.1);
  sound.come(take());
  await Promise.resolve();
  expect(caller.t).toBe(t);
});

test('a recording that comes too late is not played; the line goes on', async () => {
  const caller = new Caller(call.voice);
  caller.begin(call, '1');
  run(caller, WAITS + 1);
  const { t } = caller;
  expect(t).toBeGreaterThan(0.8);
  expect(sound.loops).toContain(`fx-radio-${call.voice}`);
  const late = take();
  sound.come(late);
  await Promise.resolve();
  expect(late.stop).toHaveBeenCalled();
  expect(caller.t).toBe(t);
});
