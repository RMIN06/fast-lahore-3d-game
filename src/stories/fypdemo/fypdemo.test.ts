import { describe, expect, test } from 'vitest';
import { heldTime } from '../../state/clock-store';
import { badTexts, playThrough } from '../kit/testing';
import type { Answer } from '../kit/testing';
import { freeRow } from '../kit/hall';
import { fypData } from './data';
import { look, PARTS, shuffledCode, total } from './demos';
import { start } from './story';

const data = fypData();
const modes = data.projects.map((p) => p.id);

/** Knows the faulty lines and good answers of every project. */
const expert =
  (skill: 'best' | 'worst'): Answer =>
  (speaker, _text, options) => {
    const all = [
      ...data.projects.flatMap((p) => [
        ...p.openings,
        ...p.questions.flatMap((q) => q.options),
      ]),
      ...data.show.options,
    ];
    const known = options.map((o) => all.find((a) => a.text === o)?.score);
    if (known.every((k) => k !== undefined)) {
      const want = (skill === 'best' ? Math.max : Math.min)(...known);
      return known.indexOf(want);
    }
    const parts = Object.values(PARTS).flat();
    const part = parts.find((p) => p.title === speaker);
    if (part)
      return skill === 'best' ? options.indexOf(part.code[part.fault]!) : 0;
    if (options.at(-1)?.startsWith('Step back')) {
      if (skill === 'worst') return options.length - 1;
      tries = (tries + 1) % 4;
      return tries;
    }
    return 0;
  };
let tries = 0;

describe('final-year project demo', () => {
  test('three tables fit into the hall', () => {
    expect(freeRow(data.hall, 3, 3.6, 4.6)).toHaveLength(3);
  });

  test('every part is right without its fault and strange with it', () => {
    for (const id of modes)
      for (const p of PARTS[id]) {
        expect(p.code[p.fault]).not.toBe(p.fixed);
        const times = [0.5, 2, 4, 5.5, 8, 11];
        expect(
          times.some(
            (t) => look(id, p.id, true, t).big !== look(id, p.id, false, t).big,
          ),
          `${id}.${p.id}`,
        ).toBe(true);
      }
  });

  test('the faulty line is followed when a comment moves it', () => {
    for (let k = 0; k < 10; k += 1)
      for (const p of Object.values(PARTS).flat()) {
        const { lines, fault } = shuffledCode(p, () => k / 10);
        expect(lines[fault]).toBe(p.code[p.fault]);
      }
  });

  test('every number of points has an ending', () => {
    const most = total({
      fixed: 3,
      opening: 2,
      live: 4,
      questions: 6,
      kind: 1,
    });
    expect(most).toBe(19);
    expect(data.endings.tiers.at(-1)!.from).toBe(0);
  });

  test.each(modes)(
    '%s: a good player wins, a bad one still ends well',
    (mode) => {
      const best = playThrough(start, mode, expert('best'), `a:${mode}`);
      expect(best.score.fixed).toBe(3);
      expect(best.summary).toContain('Best project of the day');
      expect(best.left).toEqual({ bodies: 0, objects: 0 });
      expect(badTexts(best.texts)).toEqual([]);
      const worst = playThrough(start, mode, expert('worst'), `b:${mode}`);
      expect(worst.score.points).toBeLessThan(7);
      expect(badTexts(worst.texts)).toEqual([]);
      expect(heldTime.current).toBeUndefined();
    },
  );
});
