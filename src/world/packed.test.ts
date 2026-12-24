import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { afterEach, expect, test, vi } from 'vitest';
import {
  download,
  fileUrl,
  loadFile,
  PACKED,
  servedName,
  unpack,
} from './packed';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const buffer = (bytes: Uint8Array) => new Uint8Array(bytes).buffer;

test('packed files open to what they were; other files stay as they are', async () => {
  const file = Uint8Array.from({ length: 5000 }, (_, i) => i % 97);
  const packed = buffer(gzipSync(file));
  expect(packed.byteLength).toBeLessThan(1000);
  expect(new Uint8Array(await unpack(packed))).toEqual(file);
  expect(new Uint8Array(await unpack(buffer(file)))).toEqual(file);
  expect((await unpack(new ArrayBuffer(0))).byteLength).toBe(0);
});

test('the online game asks for packed copies, unless the browser cannot open them', () => {
  expect(servedName('world/north.glb')).toBe('world/north.glb'); // while developing
  vi.stubEnv('PROD', true);
  expect(servedName('world/north.glb')).toBe('world/north.glb.gz');
  expect(servedName('world/people/student_f1.glb')).toBe(
    'world/people/student_f1.glb',
  );
  vi.stubGlobal('DecompressionStream', undefined);
  expect(servedName('world/north.glb')).toBe('world/north.glb');
  expect(PACKED.test('world/block-A-far.glb')).toBe(false);
  for (const name of ['cat', 'extras'])
    expect(PACKED.test(`world/${name}.glb`)).toBe(true);
});

test('online every address carries the mark of its content, so old and new files never mix', () => {
  const marks = { 'world/north.glb': 'aa11', 'world/north.json': 'bb22' };
  const north = (name: string) => fileUrl(`world/north.${name}`, marks);
  expect(north('glb')).toBe('/world/north.glb'); // while developing
  vi.stubEnv('PROD', true);
  expect(north('glb')).toBe('/world/north.glb.gz?v=aa11');
  expect(north('json')).toBe('/world/north.json?v=bb22');
  expect(fileUrl('draco/draco_decoder.wasm', marks)).toBe(
    '/draco/draco_decoder.wasm',
  );
});

test('no code writes the address of a campus file by itself', () => {
  const root = new URL('../', import.meta.url);
  const address = /(\/|\$\{[\w.]+\})(world|navmesh)\/.*\.(glb|json|webp|bin)/;
  const found = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    // Tests and their `-fixture` helpers read the files from the disk.
    .filter((file) => /(?<!\.test|-fixture)\.tsx?$/.test(file))
    .flatMap((file) =>
      readFileSync(new URL(file, root), 'utf8')
        .split('\n')
        .filter((l) => address.test(l) && !/^\s*(\*|\/[/*])/.test(l))
        .map((l) => `${file}: ${l.trim()}`),
    );
  expect(found).toEqual([]);
});

test('a missing file is an error, not an empty campus', async () => {
  vi.stubGlobal('fetch', async () => new Response('no', { status: 404 }));
  await expect(loadFile('world/north.glb')).rejects.toThrow('404');
});

test('a dropped line is tried once more; a wrong answer is not', async () => {
  let calls = 0;
  const answers = (first: () => Promise<Response>) => async () =>
    ++calls === 1 ? first() : new Response('fine');
  const text = (r: Response) => r.text();
  vi.stubGlobal(
    'fetch',
    answers(() => Promise.reject(new TypeError('Failed to fetch'))),
  );
  expect(await download('/x', text, 1)).toBe('fine');
  expect(calls).toBe(2);
  calls = 0;
  vi.stubGlobal(
    'fetch',
    answers(async () => new Response('a page')),
  );
  await expect(
    download('/x', () => Promise.reject(new Error('not built yet')), 1),
  ).rejects.toThrow('not built');
  expect(calls).toBe(1);
});
