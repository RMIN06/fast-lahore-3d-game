import { expect, test, vi } from 'vitest';
import { photoPlace, seekPhotoPlace } from './place';

test('the place of the photo is found in small pieces, and is the same as at once', async () => {
  const pauses = vi.spyOn(globalThis, 'setTimeout');
  const place = await seekPhotoPlace();
  expect(place).toBeDefined();
  expect(pauses.mock.calls.length).toBeGreaterThan(1);
  pauses.mockRestore();
  vi.resetModules();
  const fresh = await import('./place');
  expect(fresh.photoPlace()).toEqual(place);
  expect(photoPlace()).toBe(place);
});
