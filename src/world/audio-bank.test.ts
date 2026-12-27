import { afterEach, expect, test, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { SoundBank } from './audio-bank';
import { GROUPS } from './audio-library';

// A topic that is not there is silent. It once stopped every sound of the page.

afterEach(() => void vi.useRealTimers());

test('a topic nobody has made counts as arrived and breaks nothing', () => {
  vi.useFakeTimers();
  // No Worker in a test: the sounds are computed on the page.
  const bank = new SoundBank(8000);
  expect(() => bank.want('fx-nobody-made-this', true)).not.toThrow();
  vi.advanceTimersByTime(200);
  expect(bank.has('fx-nobody-made-this')).toBe(true);
  bank.dispose();
});

test('every topic that the code asks for has a file', () => {
  const asked = new Set<string>();
  for (const f of readdirSync('src', { recursive: true, encoding: 'utf8' }))
    if (/\.tsx?$/.test(f) && !f.includes('.test.'))
      for (const [, list] of readFileSync(`src/${f}`, 'utf8').matchAll(
        /\bfxWant\(([^)]*)\)/g,
      ))
        for (const [, topic] of list!.matchAll(/'([\w-]+)'/g))
          asked.add(`fx-${topic}`);
  expect(asked.size).toBeGreaterThan(20);
  expect([...asked].filter((g) => !GROUPS.includes(g as never))).toEqual([]);
});
