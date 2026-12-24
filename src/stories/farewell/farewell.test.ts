import { describe, expect, test } from 'vitest';
import { gameClock, heldTime } from '../../state/clock-store';
import { heldWeather } from '../../state/weather-store';
import { AFTER_MAGHRIB, prayerTimes } from '../../systems/prayer-times';
import { season } from '../../systems/time';
import { spotOf } from '../kit/places';
import { badTexts, playThrough } from '../kit/testing';
import { farewellData } from './data';
import { start } from './story';

const data = farewellData();

describe('the last day', () => {
  test('every place exists, and only friends speak', () => {
    const known = [...data.friends, data.guard].map((p) => p.id);
    for (const s of [...data.stops, data.end]) {
      expect(() => spotOf(s.place), s.place.label).not.toThrow();
      expect(known).toContain(s.ask.who);
      for (const o of s.ask.options) expect(known).toContain(o.reply[0]);
    }
    const speakers = [
      ...data.begin,
      ...data.end.guard,
      ...data.stops.flatMap((s) => s.lines),
    ].map(([who]) => who);
    for (const who of speakers) expect(known).toContain(who);
  });

  test('evening comes on the way: every stop is later than the one before', () => {
    const before = data.stops.map((s) => s.before);
    expect([...before].sort((a, b) => b - a)).toEqual(before);
  });

  test.each([0, 1, 2])(
    'answer %i: what was said comes back at the end',
    (n) => {
      const played = playThrough(start, 'walk', (_s, _t, o) => n % o.length);
      const end = played.texts.slice(-3).join(' ');
      for (const s of [...data.stops, data.end])
        expect(end).toContain(s.ask.options[n]!.keep);
      expect(badTexts(played.texts)).toEqual([]);
      expect(played.left).toEqual({ bodies: 0, objects: 0 });
      expect(heldTime.current).toBeUndefined();
      expect(heldWeather.current).toBeUndefined();
    },
  );

  test.each([172, 358])(
    'day %i of the year: nothing goes on while it is time for Maghrib',
    (day) => {
      const today = season.day;
      season.day = day;
      try {
        const { maghrib } = prayerTimes();
        const hours: number[] = [];
        const { texts } = playThrough(start, 'walk', () => {
          hours.push(gameClock.minutes);
          return 0;
        });
        expect(hours.some((m) => m < maghrib)).toBe(true);
        expect(hours.some((m) => m > maghrib)).toBe(true);
        for (const m of hours)
          expect(m < maghrib || m >= maghrib + AFTER_MAGHRIB, `${m}`).toBe(
            true,
          );
        expect(texts).toContain(`${data.maghrib.title}: ${data.maghrib.text}`);
      } finally {
        season.day = today;
      }
    },
  );

  test('a slow reader needs about eight minutes', () => {
    const words = [
      data.intro.text,
      ...data.begin.map((l) => l[1]),
      ...[...data.stops, data.end].flatMap((s) => [
        s.ask.text,
        ...s.ask.options.map((o) => o.text),
        s.ask.options[0]!.reply[1],
        s.ask.options[0]!.keep,
      ]),
      ...data.stops.flatMap((s) => s.lines.map((l) => l[1])),
      ...data.end.guard.map((l) => l[1]),
    ]
      .join(' ')
      .split(' ').length;
    // 190 words a minute, and about half a minute from place to place.
    const minutes = words / 190 + 6 * 0.5;
    expect(minutes).toBeGreaterThan(5.5);
    expect(minutes).toBeLessThan(10);
  });
});
