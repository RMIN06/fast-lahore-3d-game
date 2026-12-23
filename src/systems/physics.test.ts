import { expect, test, vi } from 'vitest';

test('after a failed download of the physics file the next start tries again', async () => {
  const init = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValue(undefined);
  vi.doMock('@dimforge/rapier3d-compat', () => ({ default: { init } }));
  const { initRapier } = await import('./physics');
  await expect(initRapier()).rejects.toThrow('Failed to fetch');
  await expect(initRapier()).resolves.toBeDefined();
  await initRapier();
  expect(init).toHaveBeenCalledTimes(2);
});
