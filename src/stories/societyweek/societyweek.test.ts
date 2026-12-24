import { describe, expect, test } from 'vitest';
import { gameClock } from '../../state/clock-store';
import { AFTER_MAGHRIB, prayerTimes } from '../../systems/prayer-times';
import { openPlace } from '../kit/ground';
import { fixturesAt, spotOf } from '../kit/places';
import { badTexts, playThrough } from '../kit/testing';
import type { Answer } from '../kit/testing';
import { societyData } from './data';
import { guestsOf, MOST_GUESTS, newWeek, pointsOf } from './rules';
import { start } from './story';

const data = societyData();
const { options: wares } = data.wednesday.money;

describe('society week', () => {
  test('no two purchases are the only right ones', () => {
    const worth = wares
      .flatMap((a, i) => wares.slice(i + 1).map((b) => [a, b] as const))
      .map(([a, b]) => a.guests + b.guests + a.cheer + b.cheer);
    const best = Math.max(...worth);
    expect(worth.filter((w) => w === best).length).toBeGreaterThan(1);
  });

  test('the fullest event fits, and every ending can be reached', () => {
    const full = {
      members: 6,
      signs: 3,
      guests: 6,
      cheer: 1,
      permission: 2,
      moments: 4,
    };
    expect(guestsOf(full)).toBeLessThanOrEqual(MOST_GUESTS);
    expect(pointsOf(full)).toBeGreaterThanOrEqual(data.endings[0]!.from);
    const empty = { ...newWeek(), signs: 3, guests: 2, cheer: 2 };
    expect(pointsOf(empty)).toBeLessThan(data.endings[1]!.from);
  });

  test('there is room for every event', () => {
    for (const x of data.societies) {
      if (x.show === 'planes') {
        expect(fixturesAt({ ...x.place, kind: 'lectern' })).not.toEqual([]);
        expect(fixturesAt({ ...x.place, kind: 'seat' }).length).toBeGreaterThan(
          MOST_GUESTS * 2,
        );
      } else expect(openPlace(spotOf(x.place).position, 5), x.id).toBeDefined();
    }
  });

  const player =
    (good: boolean): Answer =>
    (_speaker, _text, options) => {
      const pitches = data.students.flatMap((x) => x.pitches);
      const scored = [
        ...data.wednesday.permission.options,
        ...data.societies.flatMap((x) =>
          x.event.moments.flatMap((m) => m.options),
        ),
      ];
      const marks = options.map((o) => {
        const p = pitches.find(
          (x) =>
            x.text === o ||
            (x.text.includes('{pitch}') && o.startsWith('"The purpose')),
        );
        if (p) return p.joins ? 1 : 0;
        return scored.find((x) => x.text === o)?.score ?? 0;
      });
      return marks.indexOf((good ? Math.max : Math.min)(...marks));
    };

  test('the poems begin when Maghrib has been prayed, and the invitation says so', () => {
    const poems = data.societies.find((x) => x.id === 'poems')!;
    expect(poems.event.text).toContain('Maghrib');
    let begins = 0;
    playThrough(start, 'poems', (_speaker, text) => {
      if (text === poems.event.moments[0]!.text) begins = gameClock.minutes;
      return 0;
    });
    expect(begins).toBeGreaterThanOrEqual(
      prayerTimes().maghrib + AFTER_MAGHRIB,
    );
  });

  test.each(data.societies.map((x) => x.id))(
    '%s: from the table to the event',
    (mode) => {
      const best = playThrough(start, mode, player(true), `good:${mode}`);
      expect(best.score.members).toBe(data.talks);
      expect(best.summary).toContain('waiting list');
      expect(best.left).toEqual({ bodies: 0, objects: 0 });
      expect(badTexts(best.texts)).toEqual([]);
      const worst = playThrough(start, mode, player(false), `bad:${mode}`);
      expect(worst.score.members).toBe(0);
      expect(worst.summary).toContain('two turns');
      expect(badTexts(worst.texts)).toEqual([]);
    },
  );
});
