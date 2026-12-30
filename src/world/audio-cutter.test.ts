import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ready } from './audio-cut';
import type { CutDone, CutOrder } from './audio-cutter';

// Cutting recordings once took seconds of the loading time: it belongs beside the page.

const RATE = 8000;
const sound = () =>
  [Float32Array.from({ length: RATE }, (_, i) => Math.sin(i / 3) * 0.3)] as [
    Float32Array<ArrayBuffer>,
  ];
let posted: CutOrder[];
let workers: Fake[];
class Fake {
  onmessage?: (e: { data: CutDone }) => void;
  onerror?: () => void;
  terminate = vi.fn();
  constructor() {
    workers.push(this);
  }
  postMessage(order: CutOrder) {
    posted.push(order);
  }
}

beforeEach(() => {
  posted = [];
  workers = [];
  vi.resetModules();
});
afterEach(() => vi.unstubAllGlobals());

test('a worker cuts, and each answer goes to the one who asked', async () => {
  vi.stubGlobal('Worker', Fake);
  const { cut } = await import('./audio-cutter');
  const a = cut(sound(), RATE, {}, -20, -20),
    b = cut(sound(), RATE, {}, -20, -30);
  expect(workers).toHaveLength(1);
  expect(posted).toHaveLength(2);
  const one = new Float32Array([1]),
    two = new Float32Array([2]);
  workers[0]!.onmessage!({ data: { id: posted[1]!.id, channels: [two] } });
  workers[0]!.onmessage!({ data: { id: posted[0]!.id, channels: [one] } });
  expect(await a).toEqual([one]);
  expect(await b).toEqual([two]);
});

test('no sound is lost when the worker breaks', async () => {
  vi.stubGlobal('Worker', Fake);
  const { cut } = await import('./audio-cutter');
  const waiting = cut(sound(), RATE, {}, -20, -20);
  workers[0]!.onerror!();
  const right = ready(sound(), RATE, {}, -20, -20);
  expect(await waiting).toEqual(right);
  expect(await cut(sound(), RATE, {}, -20, -20)).toEqual(right);
  expect(posted).toHaveLength(1);
});
