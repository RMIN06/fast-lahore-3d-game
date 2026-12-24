import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import {
  AFTER_MAGHRIB,
  atJummah,
  clearOfMaghrib,
  congregationTimes,
  JUMMAH_BEGINS,
  nextPrayer,
  prayerBegan,
  prayerNow,
  prayerTimes,
  qiblaBearing,
  togetherAt,
  waitText,
} from './prayer-times';
import { parseTime } from './time';

/** UmmahAPI for the campus (31.482, 74.303), method Karachi, madhab Hanafi; read on 24 December 2026. */
const PUBLISHED = {
  '2026-03-20': '04:46 06:07 12:11 16:31 18:14 19:35',
  '2026-06-21': '03:19 04:58 12:06 17:01 19:11 20:50',
  '2026-09-15': '04:25 05:47 11:59 16:24 18:09 19:31',
  '2026-11-05': '04:59 06:22 11:47 15:33 17:11 18:33',
  '2026-12-24': '05:32 06:59 12:03 15:28 17:05 18:32',
  '2027-02-10': '05:27 06:49 12:18 16:08 17:45 19:07',
};
const dayOfYear = (date: string) =>
  1 + (Date.parse(date) - Date.parse(`${date.slice(0, 4)}-01-01`)) / 86_400_000;

test.each(Object.entries(PUBLISHED))(
  'times of %s agree with the published ones to the minute or the next',
  (date, times) => {
    const t = prayerTimes(dayOfYear(date));
    const mine = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha];
    times.split(' ').forEach((text, i) => {
      expect(Math.abs(mine[i]! - parseTime(text)), text).toBeLessThanOrEqual(1);
    });
  },
);

test('times are in order on every day of the year', () => {
  for (let day = 1; day <= 366; day += 1) {
    const t = prayerTimes(day);
    const list = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha];
    expect(list.every(Number.isInteger)).toBe(true);
    expect([...list].sort((a, b) => a - b)).toEqual(list);
  }
});

test('people on the campus pray together after the time has begun, and before the next', () => {
  for (let day = 1; day <= 366; day += 1) {
    const t = prayerTimes(day),
      { Zuhr, Asr, Maghrib } = congregationTimes(day);
    // With the eight minutes the groups may begin later.
    for (const [together, begins, ends] of [
      [Zuhr, t.dhuhr, t.asr],
      [JUMMAH_BEGINS, t.dhuhr, t.asr],
      [Asr, t.asr, t.maghrib],
      [Maghrib, t.maghrib, t.isha],
    ] as const) {
      expect(together).toBeGreaterThan(begins);
      expect(together + 8).toBeLessThan(ends);
    }
  }
});

test('the app names the hours the students keep', () => {
  const { Zuhr, Asr, Maghrib } = congregationTimes(358);
  expect(togetherAt('dhuhr', false, 358)).toBe(Zuhr);
  expect(togetherAt('dhuhr', true, 358)).toBe(JUMMAH_BEGINS);
  expect(togetherAt('asr', true, 358)).toBe(Asr);
  expect(togetherAt('maghrib', false, 358)).toBe(Maghrib);
  expect(togetherAt('fajr', false, 358)).toBeUndefined();
  expect(togetherAt('isha', false, 358)).toBeUndefined();
});

test('Jummah is while the gate to the Masjid is open, on Fridays only', () => {
  const { opens } = campusJson.gates.find((g) => g.id === 'G-MASJID')!;
  const from = parseTime(opens!.fromTime),
    to = parseTime(opens!.toTime);
  for (const [minutes, is] of [
    [from - 1, false],
    [from, true],
    [JUMMAH_BEGINS, true],
    [to - 1, true],
    [to, false],
  ] as const)
    expect(atJummah(4, minutes)).toBe(is);
  expect(atJummah(3, JUMMAH_BEGINS)).toBe(false);
});

test('an evening scene leaves room for Maghrib at every time of the year', () => {
  for (let day = 1; day <= 366; day += 1) {
    const { maghrib } = prayerTimes(day);
    for (let m = 16 * 60; m < 21 * 60; m += 15) {
      const at = clearOfMaghrib(m, day);
      expect(at === m || at === maghrib + AFTER_MAGHRIB).toBe(true);
      expect(at <= maghrib - 5 || at >= maghrib + AFTER_MAGHRIB).toBe(true);
    }
  }
});

test('the next prayer, also after Isha', () => {
  const t = prayerTimes(358);
  expect(nextPrayer(t.dhuhr - 10.5, 358)).toEqual({
    prayer: 'dhuhr',
    at: t.dhuhr,
    wait: 11,
    tomorrow: false,
  });
  // The minute it begins, the next one is meant.
  expect(nextPrayer(t.dhuhr, 358).prayer).toBe('asr');
  const late = nextPrayer(23 * 60, 358);
  expect(late).toMatchObject({ prayer: 'fajr', tomorrow: true });
  expect(late.wait).toBe(60 + prayerTimes(359).fajr);
});

test('whose time it is', () => {
  const t = prayerTimes(358);
  expect(prayerNow(60, 358)).toBe('isha');
  expect(prayerNow(t.fajr, 358)).toBe('fajr');
  expect(prayerNow(t.sunrise, 358)).toBeUndefined();
  expect(prayerNow(t.asr + 1, 358)).toBe('asr');
  expect(prayerNow(23 * 60, 358)).toBe('isha');
});

test('a prayer begins once, and never by changing the clock', () => {
  const { asr } = prayerTimes(358);
  expect(prayerBegan(asr - 1, asr, 358)).toBe('asr');
  expect(prayerBegan(asr, asr + 1, 358)).toBeUndefined();
  expect(prayerBegan(asr - 60, asr + 1, 358)).toBeUndefined();
  expect(prayerBegan(asr + 1, asr - 1, 358)).toBeUndefined();
});

test('the qibla from Lahore, as UmmahAPI gives it', () => {
  expect(qiblaBearing()).toBeCloseTo(260.38, 1);
});

test('waiting time in words', () => {
  expect(waitText(5)).toBe('in 5 min');
  expect(waitText(65)).toBe('in 1 h 05 min');
});
