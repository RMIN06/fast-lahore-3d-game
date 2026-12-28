import { describe, expect, it } from 'vitest';
import { chatOf, clockLeft, clockText, linesOf, soft } from './script';

describe('the words of the last night', () => {
  it('has English under every line, for a man and for a woman', () => {
    for (const body of ['male', 'female'] as const)
      for (const line of [
        ...Object.values(linesOf(body, 'C')),
        ...chatOf(body),
      ]) {
        expect(line.ur.length).toBeGreaterThan(1);
        expect(line.en.length).toBeGreaterThan(1);
      }
  });
  it('a woman plays it with Hira and speaks as a woman', () => {
    const she = linesOf('female', 'C'),
      he = linesOf('male', 'C');
    expect(she.name.who).toBe('Hira');
    expect(he.name.who).toBe('Ali');
    expect(JSON.stringify([she, chatOf('female')])).not.toMatch(
      /\bBhai\b|raha/,
    );
    expect(chatOf('female').some((m) => m.ur.includes('rahi'))).toBe(true);
  });
  it('asks for the block of the campus data', () => {
    expect(linesOf('male', 'D').where.ur).toContain('Block D');
  });
});

describe('time in the opening', () => {
  it('the clock never runs out on a slow player', () => {
    expect(clockLeft(105, 0)).toBe(105);
    expect(clockLeft(105, 60.5)).toBe(45);
    expect(clockLeft(105, 900)).toBe(5);
    expect(clockText(105)).toBe('1:45');
    expect(clockText(5)).toBe('0:05');
  });
  it('a shot starts and ends softly', () => {
    expect([soft(-1), soft(0), soft(0.5), soft(1), soft(3)]).toEqual([
      0, 0, 0.5, 1, 1,
    ]);
    expect(soft(0.1)).toBeLessThan(0.1);
  });
});
