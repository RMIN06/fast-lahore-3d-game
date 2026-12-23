import { expect, test } from 'vitest';
import { loadOnce } from './load-once';

/** A download that fails the first `failures` times. */
function download(failures: number) {
  const state = { tries: 0 };
  const load = loadOnce(() => {
    state.tries += 1;
    return state.tries <= failures
      ? Promise.reject(new Error(`try ${state.tries}`))
      : Promise.resolve(state.tries);
  }, 1);
  return { state, load };
}

test('everyone shares one successful download', async () => {
  const { state, load } = download(0);
  expect(await Promise.all([load(), load()])).toEqual([1, 1]);
  expect(await load()).toBe(1);
  expect(state.tries).toBe(1);
});

test('one failure is repaired by the second try', async () => {
  const { state, load } = download(1);
  expect(await Promise.all([load(), load()])).toEqual([2, 2]);
  expect(state.tries).toBe(2);
});

test('after two failures the caller hears of it and the next call starts again', async () => {
  const { state, load } = download(2);
  await expect(load()).rejects.toThrow('try 2');
  expect(await load()).toBe(3);
  expect(state.tries).toBe(3);
});
