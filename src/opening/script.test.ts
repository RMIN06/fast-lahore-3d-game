import { describe, expect, it } from 'vitest';
import {
  chatOf,
  linesOf,
  otherBlock,
  rounded,
  soft,
  spring,
  vertigo,
  VOW,
  WAITING,
} from './script';

describe('the words of the last night', () => {
  it('has English under every line, for a man and for a woman', () => {
    for (const body of ['male', 'female'] as const)
      for (const line of [
        ...Object.values(linesOf(body, 'E')),
        ...chatOf(body),
        VOW,
        ...WAITING,
      ]) {
        expect(line.ur.length).toBeGreaterThan(1);
        expect(line.en.length).toBeGreaterThan(1);
      }
  });
  it('a woman plays it with Hira and speaks as a woman', () => {
    const she = linesOf('female', 'E'),
      he = linesOf('male', 'E');
    expect(she.name.who).toBe('Hira');
    expect(he.name.who).toBe('Ali');
    expect(JSON.stringify([she, chatOf('female')])).not.toMatch(
      /\bBhai\b|raha/,
    );
    expect(chatOf('female').some((m) => m.ur.includes('rahi'))).toBe(true);
  });
  it('the friend asks to be remembered, and nobody walks to a block', () => {
    expect(linesOf('male', 'E').remember.en).toBe('Remember me.');
    expect(linesOf('male', 'E').enjoy.en).toBe('And have a good time at FAST!');
  });
});

describe('the block they talk about', () => {
  const blocks = [
    { id: 'C', at: [0, 0] },
    { id: 'E', at: [40, 0] },
    { id: 'A', at: [90, 0] },
  ] as const;
  it('is E, and never the one they stand at', () => {
    expect(otherBlock(blocks, [2, 0])).toBe('E');
    expect(otherBlock(blocks, [41, 0])).toBe('A');
    expect(linesOf('male', 'E').where.ur).toContain('E Block');
  });
});

describe('how the film moves', () => {
  it('the camera has a weight: it starts slowly, never swings over and arrives', () => {
    let at = 1,
      speed = 0;
    const way = [at];
    for (let i = 0; i < 90; i += 1) {
      [at, speed] = spring(at, speed, 5, 1 / 60);
      way.push(at);
    }
    expect(way[0]! - way[1]!).toBeLessThan(way[5]! - way[6]!);
    expect(Math.min(...way)).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(0.01);
  });
  it('a runner turns a corner in small steps', () => {
    const way = rounded([
      [0, 0, 0],
      [10, 0, 0],
      [10, 0, 10],
    ]);
    expect(way[0]).toEqual([0, 0, 0]);
    expect(way.at(-1)).toEqual([10, 0, 10]);
    const turns = way.slice(1, -1).map((b, i) => {
      const a = way[i]!,
        c = way[i + 2]!;
      return Math.abs(
        Math.atan2(c[2] - b[2], c[0] - b[0]) -
          Math.atan2(b[2] - a[2], b[0] - a[0]),
      );
    });
    expect(Math.max(...turns)).toBeLessThan(0.4);
  });
  it('a face stays equally big while the camera goes away', () => {
    const wide = (far: number) =>
      2 * far * Math.tan((vertigo(0.66, far) * Math.PI) / 360);
    expect(wide(1)).toBeCloseTo(0.66);
    expect(wide(3)).toBeCloseTo(0.66);
    expect(vertigo(0.66, 3)).toBeLessThan(vertigo(0.66, 1));
  });
  it('a shot starts and ends softly', () => {
    expect([soft(-1), soft(0), soft(0.5), soft(1), soft(3)]).toEqual([
      0, 0, 0.5, 1, 1,
    ]);
    expect(soft(0.1)).toBeLessThan(0.1);
  });
});
