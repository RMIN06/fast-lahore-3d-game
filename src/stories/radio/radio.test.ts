import { afterEach, describe, expect, test, vi } from 'vitest';
import { badTexts, playThrough } from '../kit/testing';
import type { Answer } from '../kit/testing';
import { freeRow } from '../kit/hall';
import { radioData } from './data';
import { barsOf, beatsOf, PIECES, score, secondsOf } from './pieces';
import { radio } from './player';
import { MOST, start } from './story';

const data = radioData();
afterEach(() => vi.useRealTimers());

describe('the pieces', () => {
  test.each(PIECES)('$title: in tune, in range and never empty', (p) => {
    const notes = score(p);
    expect(notes).toEqual(score(p)); // always the same piece
    expect(secondsOf(p)).toBeGreaterThan(30);
    expect(secondsOf(p)).toBeLessThan(160);
    const steps = new Set(p.scale.map((s) => (s + p.key) % 12));
    for (const n of notes) {
      expect(n.at).toBeGreaterThanOrEqual(0);
      expect(n.at).toBeLessThan(beatsOf(p));
      expect(n.beats).toBeGreaterThan(0);
      if (n.voice === 'tick' || n.voice === 'thump') continue;
      expect(steps.has(n.pitch % 12), `${n.voice} ${n.pitch}`).toBe(true);
      const [low, high] = n.voice === 'bass' ? [22, 60] : [44, 96];
      expect(n.pitch).toBeGreaterThanOrEqual(low);
      expect(n.pitch).toBeLessThanOrEqual(high);
    }
    const tune = notes.filter((n) => n.voice === 'lead');
    expect(tune.length).toBeGreaterThan(barsOf(p).length);
    // No more than two bars without the tune.
    for (let i = 1; i < tune.length; i += 1)
      expect(tune[i]!.at - tune[i - 1]!.at).toBeLessThanOrEqual(p.meter * 2);
  });

  test('five different tunes', () => {
    const shapes = PIECES.map((p) =>
      score(p)
        .filter((n) => n.voice === 'lead')
        .slice(0, 12)
        .map((n) => n.pitch - p.key)
        .join(),
    );
    expect(new Set(shapes).size).toBe(PIECES.length);
  });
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
        return PIECES.findIndex((p) =>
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
