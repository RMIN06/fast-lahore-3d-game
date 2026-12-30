import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Downloads = typeof import('./downloads');
let d: Downloads;
const settle = () => new Promise((done) => setTimeout(done, 5));

/** A line whose files arrive when `answer` is called. */
function slowLine() {
  const asked: string[] = [],
    open: ((r: Response | Error) => void)[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url.slice(1));
    return new Promise<Response>((done, failed) =>
      open.push((r) => (r instanceof Error ? failed(r) : done(r))),
    );
  });
  const answer = async (n = 1, text = 'data') => {
    open.splice(0, n).forEach((go) => go(new Response(text)));
    await settle();
  };
  return { asked, open, answer };
}

beforeEach(async () => {
  vi.resetModules();
  d = await import('./downloads');
});
afterEach(() => vi.unstubAllGlobals());

test('the most needed file goes first, twelve at a time, each once', async () => {
  const { asked, answer } = slowLine();
  const people = Array.from({ length: 12 }, (_, i) => `world/people/${i}.glb`);
  d.fetchAhead(people);
  d.fetchAhead(['world/tex/lawn-n.webp', 'world/tex/lawn-c.webp']);
  void d.fetched('world/north.glb');
  void d.fetched('world/courtyard.glb');
  void d.fetched('world/courtyard.glb');
  expect(asked).toEqual(people);
  await answer(4);
  // The sharp pictures can wait: they take nothing of the line from the campus.
  expect(asked.slice(12)).toEqual(['world/courtyard.glb', 'world/north.glb']);
  await answer(9);
  expect(asked).toHaveLength(14);
  await answer();
  expect(asked.slice(14)).toEqual([
    'world/tex/lawn-c.webp',
    'world/tex/lawn-n.webp',
  ]);
});

test('everybody who asks gets the same data, also when it came ahead of time', async () => {
  const { asked, answer } = slowLine();
  d.fetchAhead(['world/north.glb']);
  await answer(1, 'north');
  const text = async (data: Promise<ArrayBuffer>) =>
    new TextDecoder().decode(await data);
  expect(await text(d.loadFile('world/north.glb'))).toBe('north');
  expect(asked).toHaveLength(1);
  const both = [d.fetched('world/south.glb'), d.fetched('world/south.glb')];
  await answer(1, 'south');
  expect(await Promise.all(both.map(text))).toEqual(['south', 'south']);
  expect(asked).toHaveLength(2);
});

test('gives up what waits, but nothing that somebody asked for', async () => {
  const { asked, answer } = slowLine();
  const people = Array.from({ length: 15 }, (_, i) => `world/people/${i}.glb`);
  const stop = d.fetchAhead(people);
  void d.fetched(people[14]!);
  stop();
  await answer(12);
  await answer(12);
  expect(asked).toEqual([...people.slice(0, 12), people[14]]);
});

test('a failed file is an error for those who asked, and can be asked for again', async () => {
  const { asked, open, answer } = slowLine();
  const lost = d.loadFile('world/cat.glb');
  open.pop()!(new Response('no', { status: 404 }));
  await expect(lost).rejects.toThrow('404');
  await settle();
  const again = d.loadFile('world/cat.glb');
  await answer(1, 'cat');
  expect((await again).byteLength).toBe(3);
  expect(asked).toHaveLength(2);
});

test('the figure on the registration page goes before the campus', async () => {
  const { asked, answer } = slowLine();
  d.fetchAhead(Array.from({ length: 14 }, (_, i) => `world/part${i}.json`));
  expect(asked).toHaveLength(12);
  // At once, though the line is full, and before anybody asked for the body itself.
  const figure = ['world/people/clips.glb', 'world/people/student_m1.glb'];
  const stop = d.favour(figure);
  expect(asked.slice(12)).toEqual(figure);
  // Another look: its body goes first now, and nothing of the campus begins beside it.
  const next = d.favour([figure[0]!, 'world/people/student_m2.glb']);
  stop(); // the page tidies up the old wish after the new one
  await answer(12);
  expect(asked.slice(14)).toEqual(['world/people/student_m2.glb']);
  await answer(3);
  expect(asked.slice(15)).toEqual(['world/part12.json', 'world/part13.json']);
  next();
});

test('the figure is kept until it is drawn, and fetched once', async () => {
  const { asked, answer } = slowLine();
  const stop = d.favour(['world/people/clips.glb']);
  await answer();
  expect((await d.fetched('world/people/clips.glb')).byteLength).toBe(4);
  expect(asked).toHaveLength(1);
  stop();
});

test('the bar counts what play needs, and the time left follows the line', async () => {
  const { answer } = slowLine();
  const sizes = {
    'world/courtyard.glb': 6,
    'world/north.glb': 2,
    'world/cat.glb': 9,
  };
  expect(d.shareArrived({})).toBeUndefined();
  expect(d.shareArrived(sizes)).toBe(0);
  expect(d.secondsLeft(['world/cat.glb'], sizes)).toBe(60); // nothing measured yet
  void d.fetched('world/courtyard.glb');
  await answer(1, '123456');
  expect(d.shareArrived(sizes)).toBe(0.75);
  expect(d.hasArrived('world/courtyard.glb')).toBe(true);
  expect(d.secondsLeft(['world/courtyard.glb'], sizes)).toBe(0);
  const left = d.secondsLeft(['world/cat.glb'], sizes);
  expect(left).toBeGreaterThan(0);
  expect(left).toBeLessThan(1);
  // What shares the line with it makes it later; what has arrived stays arrived.
  void d.fetched('world/people/guard.glb');
  const big = { ...sizes, 'world/people/guard.glb': 1000 };
  expect(d.secondsLeft(['world/cat.glb'], big)).toBeGreaterThan(20 * left);
  expect(d.secondsLeft(['world/courtyard.glb'], big)).toBe(0);
});

test('a silent line is asked again, a slow one is left alone', async () => {
  vi.useFakeTimers();
  try {
    const asked: string[] = [];
    let drip: ReadableStreamDefaultController<Uint8Array> | undefined;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      asked.push(url.slice(1));
      if (asked.length === 3) return Promise.resolve(new Response('data'));
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          drip = controller;
          init.signal!.addEventListener('abort', () =>
            controller.error(new DOMException('stopped', 'AbortError')),
          );
        },
      });
      return Promise.resolve(new Response(body));
    });
    const data = d.fetched('world/north.glb');
    // A little every ten seconds is slow, but it comes.
    for (let i = 0; i < 6; i += 1) {
      await vi.advanceTimersByTimeAsync(10_000);
      drip!.enqueue(new Uint8Array(1));
    }
    expect(asked).toHaveLength(1);
    // Now nothing at all: asked again, and once more after a longer wait.
    await vi.advanceTimersByTimeAsync(14_000);
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(asked).toHaveLength(3);
    // The bytes of the first tries are not in the file.
    expect(new TextDecoder().decode(await data)).toBe('data');
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test('the rest of the program comes after what play needs and before what can wait', async () => {
  vi.resetModules();
  vi.stubGlobal('__GAME_BYTES__', {
    'world/north.glb': 9,
    'world/tex/lawn-c.webp': 9,
  });
  d = await import('./downloads');
  const { asked, answer } = slowLine();
  let ask = 0,
    fail!: (error: Error) => void;
  d.fetchBetween(() => {
    ask += 1;
    return new Promise((_, failed) => (fail = failed));
  });
  d.fetchAhead(['world/north.glb', 'world/tex/lawn-c.webp']);
  await settle();
  expect([ask, asked]).toEqual([0, ['world/north.glb']]);
  await answer();
  expect([ask, asked.length]).toEqual([1, 1]);
  fail(new Error('the line dropped')); // GameScreen asks again when it needs it
  await settle();
  expect(asked.slice(1)).toEqual(['world/tex/lawn-c.webp']);
  await answer();
  expect(ask).toBe(1);
});
