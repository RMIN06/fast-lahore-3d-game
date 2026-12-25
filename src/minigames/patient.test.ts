import { expect, test, vi } from 'vitest';
import { patient } from './ahead';

test('a game is asked for again when the line was gone', async () => {
  const load = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new Error('gone'))
    .mockRejectedValueOnce(new Error('gone'))
    .mockResolvedValue('game');
  await expect(patient(load, 0)).resolves.toBe('game');
  expect(load).toHaveBeenCalledTimes(3);
});
test('but not for ever', async () => {
  const load = vi.fn(() => Promise.reject(new Error('gone')));
  await expect(patient(load, 0)).rejects.toThrow('gone');
  expect(load).toHaveBeenCalledTimes(4);
});
