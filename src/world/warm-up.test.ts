import { afterEach, expect, test, vi } from 'vitest';
import { mayStartEarly, warmUp } from './warm-up';

afterEach(() => vi.unstubAllGlobals());

test('leaves the data of people with data saver alone', async () => {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    return new Response('x');
  });
  vi.stubGlobal('navigator', { connection: { saveData: true } });
  warmUp(['world/1.glb'], ['world/people/2.glb'])();
  expect(asked).toEqual([]);
  vi.stubGlobal('navigator', {});
  warmUp(['world/1.glb'], ['world/people/2.glb'])();
  expect(asked).toEqual(['/world/1.glb', '/world/people/2.glb']);
});

test('the campus gets ready early on computers only, and not with data saver', () => {
  const device = (touch: boolean, saveData: boolean) => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: touch }) });
    vi.stubGlobal('navigator', { connection: { saveData } });
    return mayStartEarly();
  };
  expect(device(false, false)).toBe(true);
  expect(device(true, false)).toBe(false);
  expect(device(false, true)).toBe(false);
});
