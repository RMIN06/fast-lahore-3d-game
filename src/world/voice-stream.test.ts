import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { VoiceStream } from './voice-stream';

// A file that is used while it arrives, on lines that are cut, silent or not there.

vi.mock('./packed', () => ({ fileUrl: (file: string) => `/${file}` }));

const FILE = Uint8Array.from({ length: 100 }, (_, i) => i);
interface Asked {
  range: string | undefined;
  signal: AbortSignal;
  /** The next bytes arrive. */
  send: (bytes: number) => void;
  cut: () => void;
  end: () => void;
}
let asked: Asked[] = [];
let answer: (range?: string) => { status: number; headers?: HeadersInit };
const parts = (range?: string) => {
  const from = Number(/\d+/.exec(range ?? '')?.[0] ?? 0);
  return range
    ? {
        status: 206,
        headers: { 'content-range': `bytes ${from}-99/100` },
      }
    : { status: 200 };
};

beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  answer = parts;
  vi.stubGlobal(
    'fetch',
    (_: string, init: { signal: AbortSignal; headers?: { Range: string } }) => {
      const range = init.headers?.Range;
      const { status, headers } = answer(range);
      let at = status === 206 ? Number(/\d+/.exec(range!)![0]) : 0;
      let line!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start: (c) => (line = c) });
      init.signal.addEventListener('abort', () => {
        try {
          line.error(new DOMException('given up', 'AbortError'));
        } catch {
          // It was over already.
        }
      });
      asked.push({
        range,
        signal: init.signal,
        send: (n) => line.enqueue(FILE.slice(at, (at += n))),
        cut: () => line.error(new TypeError('network error')),
        end: () => line.close(),
      });
      return Promise.resolve(new Response(body, { status, headers }));
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const soon = () => vi.advanceTimersByTimeAsync(1);

test('what has arrived is there before the rest', async () => {
  const s = new VoiceStream('a.bin', 100);
  s.start();
  s.start();
  await soon();
  expect(asked).toHaveLength(1);
  expect(s.has(1)).toBe(false);
  asked[0]!.send(30);
  await soon();
  expect([s.has(30), s.has(31)]).toEqual([true, false]);
  expect([...s.data.slice(0, 30)]).toEqual([...FILE.slice(0, 30)]);
  asked[0]!.send(70);
  asked[0]!.end();
  await soon();
  expect(s.has(100)).toBe(true);
  s.start();
  await soon();
  expect(asked).toHaveLength(1);
});

test('a cut connection goes on by itself where it stopped, without a word', async () => {
  const warn = vi.spyOn(console, 'warn');
  const s = new VoiceStream('a.bin', 100);
  s.start();
  await soon();
  asked[0]!.send(40);
  await soon();
  asked[0]!.cut();
  await vi.advanceTimersByTimeAsync(1100);
  expect(asked[1]!.range).toBe('bytes=40-');
  asked[1]!.send(60);
  asked[1]!.end();
  await soon();
  expect([...s.data]).toEqual([...FILE]);
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test('a server that knows no parts sends everything again; nothing is lost meanwhile', async () => {
  answer = () => ({ status: 200 });
  const s = new VoiceStream('a.bin', 100);
  s.start();
  await soon();
  asked[0]!.send(40);
  await soon();
  asked[0]!.cut();
  await vi.advanceTimersByTimeAsync(1100);
  asked[1]!.send(20);
  await soon();
  expect(s.has(40)).toBe(true);
  asked[1]!.send(80);
  asked[1]!.end();
  await soon();
  expect([...s.data]).toEqual([...FILE]);
});

test('a silent connection is asked again; one that is only slow is left alone', async () => {
  const s = new VoiceStream('a.bin', 100);
  s.start();
  for (let i = 0; i < 3; i += 1) {
    await vi.advanceTimersByTimeAsync(10_000);
    asked[0]!.send(10);
  }
  await soon();
  expect(asked).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(14_000);
  expect(asked[0]!.signal.aborted).toBe(true);
  expect(asked[1]!.range).toBe('bytes=30-');
  s.stop();
});

test('given up: the connection is closed; later it goes on from there', async () => {
  const s = new VoiceStream('a.bin', 100);
  s.start();
  await soon();
  asked[0]!.send(25);
  await soon();
  s.stop();
  expect(asked[0]!.signal.aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(asked).toHaveLength(1);
  // Wanted, not wanted and wanted again at once: one connection is left.
  s.start();
  s.stop();
  s.start();
  await soon();
  expect(asked.filter((a) => !a.signal.aborted)).toHaveLength(1);
  asked.at(-1)!.send(75);
  asked.at(-1)!.end();
  await soon();
  expect([...s.data]).toEqual([...FILE]);
});

test('a wrong answer is not asked for again until somebody chooses these voices anew', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  answer = () => ({ status: 404 });
  const s = new VoiceStream('a.bin', 100);
  s.start();
  await vi.advanceTimersByTimeAsync(60_000);
  s.start();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(asked).toHaveLength(1);
  expect(warn).toHaveBeenCalledOnce();
  answer = () => ({ status: 200, headers: { 'content-type': 'text/html' } });
  s.start(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(asked).toHaveLength(2);
  expect(s.has(1)).toBe(false);
  // A server that is busy is asked again.
  answer = () => ({ status: 503 });
  s.start(true);
  await vi.advanceTimersByTimeAsync(5000);
  expect(asked.length).toBeGreaterThan(3);
  s.stop();
  warn.mockRestore();
});

test('without a network it waits for it, and then goes on at once', async () => {
  const net = Object.assign(new EventTarget(), { onLine: false });
  vi.stubGlobal('navigator', net);
  vi.stubGlobal('addEventListener', net.addEventListener.bind(net));
  vi.stubGlobal('removeEventListener', net.removeEventListener.bind(net));
  const s = new VoiceStream('a.bin', 100);
  s.start();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(asked).toHaveLength(0);
  net.onLine = true;
  net.dispatchEvent(new Event('online'));
  await soon();
  expect(asked).toHaveLength(1);
  s.stop();
});

test('a page that stood still does not take that for a silent connection', async () => {
  const s = new VoiceStream('a.bin', 100);
  s.start();
  await vi.advanceTimersByTimeAsync(2000);
  // Seventeen seconds in which nothing of the page runs, no timer either.
  const now = performance.now.bind(performance);
  const clock = vi
    .spyOn(performance, 'now')
    .mockImplementation(() => now() + 17_000);
  await vi.advanceTimersByTimeAsync(5000);
  expect(asked).toHaveLength(1);
  expect(asked[0]!.signal.aborted).toBe(false);
  // Really silent from then on: asked again.
  await vi.advanceTimersByTimeAsync(13_000);
  expect(asked).toHaveLength(2);
  s.stop();
  clock.mockRestore();
});
