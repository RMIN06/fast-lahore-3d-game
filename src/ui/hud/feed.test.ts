import { describe, expect, test } from 'vitest';
import {
  GO_MS,
  going,
  MOST_LINES,
  nextLook,
  STAY_MS,
  swept,
  told,
} from './feed';

describe('the news feed', () => {
  test('a new line stays for a while and then goes', () => {
    const lines = told([], 'Task complete', 'good', 1000, 1);
    expect(lines).toHaveLength(1);
    expect(going(lines[0]!, 1000 + STAY_MS - 1)).toBe(false);
    expect(going(lines[0]!, 1000 + STAY_MS)).toBe(true);
    expect(swept(lines, 1000 + STAY_MS + GO_MS - 1)).toHaveLength(1);
    expect(swept(lines, 1000 + STAY_MS + GO_MS)).toHaveLength(0);
  });

  test('the same line again counts up and does not stack', () => {
    let lines = told([], 'Quiet zone', 'note', 0, 1);
    lines = told(lines, 'Quiet zone', 'note', 2000, 2);
    lines = told(lines, 'Quiet zone', 'note', 2500, 3);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ id: 1, count: 3, until: 2500 + STAY_MS });
  });

  test('a line that is leaving does not take the count: it comes anew', () => {
    let lines = told([], 'Quiet zone', 'note', 0, 1);
    lines = told(lines, 'Quiet zone', 'note', STAY_MS + 10, 2);
    expect(lines.map((l) => l.count)).toEqual([1, 1]);
  });

  test('never more than the number: the oldest leaves early', () => {
    let lines = told([], 'a', 'note', 0, 1);
    for (let i = 0; i < MOST_LINES; i += 1)
      lines = told(lines, `b${i}`, 'note', 10 + i, 2 + i);
    const live = lines.filter((l) => !going(l, 20));
    expect(live).toHaveLength(MOST_LINES);
    expect(live.map((l) => l.text)).not.toContain('a');
  });

  test('it says when to look again', () => {
    expect(nextLook([], 0)).toBeUndefined();
    const lines = told([], 'a', 'note', 0, 1);
    expect(nextLook(lines, 100)).toBe(STAY_MS - 100);
    expect(nextLook(lines, STAY_MS + 100)).toBe(GO_MS - 100);
  });
});
