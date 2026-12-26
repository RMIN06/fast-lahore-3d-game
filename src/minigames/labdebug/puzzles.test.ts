import { describe, expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import { runPython } from './mini-python';
import { COUNT, Puzzle, SETS, debugSets, good, run, withLine } from './puzzles';

const all = debugSets().flatMap((s) => s.programs);

test('six sets of five, no task twice', () => {
  expect(debugSets().length).toBe(SETS);
  expect(new Set(all.map((p) => p.task)).size).toBe(SETS * COUNT);
});

describe.each(all)('$task', (p) => {
  test('is wrong now, runs with the right repair and with no other', () => {
    expect(good(p, run(p))).toBe(false);
    const [right, ...wrong] = p.fixes;
    expect(run(p, withLine(p, right!))).toEqual({ out: p.want });
    for (const w of wrong)
      expect(good(p, run(p, withLine(p, w))), w).toBe(false);
    expect(new Set([p.code[p.line - 1], ...p.fixes]).size).toBe(4);
  });
});

test('no other line could be meant: an error names the line, or a later one', () => {
  for (const p of all) {
    const { error, line } = run(p);
    if (error) expect(line, p.task).toBeGreaterThanOrEqual(p.line);
  }
});

describe('the small Python', () => {
  const out = (code: string) => runPython(code.split('\n'));
  test('numbers, text and lists as in the real one', () => {
    expect(out('print(7 / 2, 6 / 2, 7 // 2, -7 // 2, -7 % 3)').out).toEqual([
      '3.5 3.0 3 -4 2',
    ]);
    expect(out('print(2 + 3 * 4 ** 2, -2 ** 2)').out).toEqual(['50 -4']);
    expect(out("print([1, 'a', True, None], 'a' * 3)").out).toEqual([
      "[1, 'a', True, None] aaa",
    ]);
    expect(out('print("a", end="-")\nprint("b")').out).toEqual(['a-b']);
    expect(out('print(1 < 2 and not 3 == 4)').out).toEqual(['True']);
  });
  test('functions have their own names', () => {
    expect(
      out('x = 1\ndef f(x):\n    x = x + 1\n    return x\nprint(f(5), x)').out,
    ).toEqual(['6 1']);
  });
  test('errors read like the real ones and stop the program', () => {
    expect(out('print(1)\nprint(x)')).toEqual({
      out: ['1'],
      error: "NameError: name 'x' is not defined",
      line: 2,
    });
    // Nothing runs when a line cannot be read.
    expect(out('print(1)\nif 1 = 1:\n    print(2)')).toEqual({
      out: [],
      error: "SyntaxError: invalid syntax. Maybe you meant '=='?",
      line: 2,
    });
    expect(out('a = [1]\nprint(a[1])').error).toBe(
      'IndexError: list index out of range',
    );
    expect(out('print("a" + 1)').error).toBe(
      'TypeError: can only concatenate str (not "int") to str',
    );
    expect(out('while True:\n    print(1)').endless).toBe(true);
    expect(out('for i in range(2):\nprint(i)').error).toContain(
      'IndentationError',
    );
  });
});

test('find the line, choose, run', () => {
  const p = new Puzzle(all[0]!, rng(4));
  expect(p.go()).toBeUndefined();
  expect(p.pick(0)).toBe(false);
  expect(p.touch(2)).toBe('fine');
  expect(p.touch(2)).toBeUndefined();
  expect(p.touch(1)).toBe('found');
  const wrong = (p.right + 1) % 3;
  expect(p.pick(wrong)).toBe(true);
  // One may think again before it runs.
  expect(p.pick(p.right)).toBe(true);
  expect(p.go()).toMatchObject({ good: true, out: all[0]!.want });
  expect(p.state).toBe('fixed');
  expect(p.go()).toBeUndefined();
});
