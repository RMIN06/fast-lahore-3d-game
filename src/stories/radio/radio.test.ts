import { afterEach, describe, expect, test, vi } from 'vitest';
import { badTexts, playThrough } from '../kit/testing';
import type { Answer } from '../kit/testing';
import { freeRow } from '../kit/hall';
import { radioData } from './data';
import { isLoop, SOUND_NAMES } from '../../world/audio-library';
import { BREAKS } from './breaks';
import { radio } from './player';
import { MOST, start } from './story';

const data = radioData();
afterEach(() => vi.useRealTimers());

test('every break has its words, and its sounds are in the library', () => {
  expect(data.breaks.map((b) => b.id).sort()).toEqual(
    BREAKS.map((b) => b.id).sort(),
  );
  for (const b of BREAKS) {
    expect(isLoop(b.loop), b.loop).toBe(true);
    for (const name of b.singles?.names ?? []) {
      expect(SOUND_NAMES, name).toContain(name);
      expect(isLoop(name), name).toBe(false);
    }
  }
});

describe('the show', () => {
  test('there is room for the table', () => {
    expect(freeRow(data.studio.space!, 1, 3.4, 4.6)).toHaveLength(1);
  });

  const host =
    (good: boolean): Answer =>
    (speaker, text, options) => {
      const letter = data.requests.find((r) => r.text === text);
      if (letter)
        return BREAKS.findIndex((p) =>
          good
            ? letter.love.includes(p.id as never)
            : ![...letter.love, ...letter.like].includes(p.id as never),
        );
      const all = [
        ...data.hello.options,
        ...data.bye.options,
        ...data.trouble.flatMap((t) => t.options),
        ...data.cards.flatMap((c) => c.options),
      ];
      const marks = options.map(
        (o) => all.find((a) => a.text === o)?.score ?? 0,
      );
      void speaker;
      return marks.indexOf((good ? Math.max : Math.min)(...marks));
    };

  test('a good host is asked for one more, a wild one still ends kindly', () => {
    const best = playThrough(start, 'show', host(true), 'air');
    expect(best.score.points).toBe(MOST);
    expect(best.summary).toContain('one more');
    expect(best.left).toEqual({ bodies: 0, objects: 0 });
    expect(badTexts(best.texts)).toEqual([]);
    expect(radio.playing).toBeUndefined();
    const worst = playThrough(start, 'show', host(false), 'wild');
    expect(worst.score.points).toBeLessThan(data.endings[1]!.from);
    expect(badTexts(worst.texts)).toEqual([]);
    expect(worst.score.listeners).toBeLessThan(best.score.listeners!);
  });
});
