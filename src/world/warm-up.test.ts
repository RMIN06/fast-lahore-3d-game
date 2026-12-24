import { afterEach, expect, test, vi } from 'vitest';
import { mayStartEarly, warmUp } from './warm-up';

afterEach(() => vi.unstubAllGlobals());

const files = Array.from({ length: 12 }, (_, i) => `world/${i}.glb`);
const settle = () => new Promise((done) => setTimeout(done, 30));

/** A fetch whose answers arrive when `answer` is called. */
function slowFetch() {
  const asked: string[] = [];
  const open: (() => void)[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return new Promise((done) =>
      open.push(() => done({ arrayBuffer: async () => new ArrayBuffer(0) })),
    );
  });
  return { asked, answer: () => open.splice(0).forEach((go) => go()) };
}

test('asks for every file once, a few at a time', async () => {
  const { asked, answer } = slowFetch();
  warmUp(files, 0);
  await settle();
  expect(asked).toHaveLength(6);
  for (let i = 0; i < 3; i += 1) {
    answer();
    await settle();
  }
  expect(asked).toEqual(files.map((f) => `/${f}`));
});

test('stops when the game starts', async () => {
  const { asked, answer } = slowFetch();
  const stop = warmUp(files, 0);
  await settle();
  stop();
  answer();
  await settle();
  expect(asked).toHaveLength(6);
});

test('leaves the data of people with data saver alone', async () => {
  const { asked } = slowFetch();
  vi.stubGlobal('navigator', { connection: { saveData: true } });
  warmUp(files, 0);
  await settle();
  expect(asked).toEqual([]);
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
