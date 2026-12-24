import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  askAyah,
  askSurah,
  askSurahs,
  ayahOfDay,
  findSurahs,
  forgetAnswers,
  lahoreDate,
  partsOf,
  ramadanDay,
} from './quran';
import type { Surah } from './quran';

// Pretended texts are plain words on purpose: no verse is written in a test.

/** 114 pretended surahs that add up to 6236 ayahs. */
const surahs: Surah[] = Array.from({ length: 114 }, (_, i) => ({
  number: i + 1,
  name_arabic: `name ${i + 1}`,
  name_english: i === 0 ? 'Al-Fatihah' : i === 2 ? "Ali 'Imran" : `S${i + 1}`,
  name_translation: i === 1 ? 'The Cow' : 'Meaning',
  revelation_place: 'makkah',
  verses_count: i === 0 ? 6236 - 113 * 50 : 50,
  bismillah_pre: i !== 0 && i !== 8,
}));
const verses = (surah: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    key: `${surah}:${i + 1}`,
    arabic: ` text ${i + 1} `,
    translation: 'words',
  }));
const answers = vi.fn<(address: string) => unknown>();

beforeEach(() => {
  forgetAnswers();
  answers.mockReset();
  vi.stubGlobal('fetch', async (address: string) =>
    Response.json(answers(address)),
  );
});
afterEach(() => vi.unstubAllGlobals());

test('a surah arrives untouched and is asked for once', async () => {
  answers.mockReturnValue({ verses: verses(2, 50) });
  const text = await askSurah(surahs[1]!, 'urdu');
  expect(text).toEqual(verses(2, 50));
  await askSurah(surahs[1]!, 'urdu');
  expect(answers.mock.calls).toEqual([['/api/quran?surah=2&translation=urdu']]);
});

test('fewer ayahs than the surah list says is an error, never a short text', async () => {
  answers.mockReturnValue({ verses: verses(2, 49) });
  await expect(askSurah(surahs[1]!, 'urdu')).rejects.toThrow('not complete');
});

test('after a failure the next try asks again', async () => {
  answers.mockReturnValueOnce({ error: 'no answer' });
  await expect(askAyah('2:3', 'urdu')).rejects.toThrow();
  answers.mockReturnValue({ verses: [verses(2, 3)[2]] });
  expect((await askAyah('2:3', 'urdu')).arabic).toBe(' text 3 ');
});

test('another ayah than the one asked for is refused', async () => {
  answers.mockReturnValue({ verses: [verses(2, 3)[1]] });
  await expect(askAyah('2:3', 'urdu')).rejects.toThrow('Not ayah');
});

test('a surah list that does not add up to 6236 ayahs is refused', async () => {
  answers.mockReturnValue({
    surahs: surahs.map((s) =>
      s.number === 5 ? { ...s, verses_count: 49 } : s,
    ),
  });
  await expect(askSurahs()).rejects.toThrow('add up');
});

test('the ayah of the day: the same all day, and every ayah has its turn', () => {
  const seen = new Set<string>();
  for (let day = 20_000; day < 20_000 + 6236; day += 1) {
    const key = ayahOfDay(surahs, day);
    const [surah, ayah] = partsOf(key);
    expect(ayah).toBeGreaterThan(0);
    expect(ayah).toBeLessThanOrEqual(surahs[surah - 1]!.verses_count);
    seen.add(key);
  }
  expect(seen.size).toBe(6236);
});

test('the day changes at midnight in Lahore', () => {
  const before = lahoreDate(Date.UTC(2026, 11, 24, 18, 59)),
    after = lahoreDate(Date.UTC(2026, 11, 24, 19, 0));
  expect([before.date, after.date]).toEqual(['2026-12-24', '2026-12-25']);
  expect(after.day - before.day).toBe(1);
});

test('surahs are found by number, name and meaning', () => {
  const found = (q: string) => findSurahs(surahs, q).map((s) => s.number);
  expect(found('al fatiha')).toEqual([1]);
  expect(found('ali imran')).toEqual([3]);
  expect(found('cow')).toEqual([2]);
  expect(found('11')).toEqual([11]);
  expect(found(' ')).toHaveLength(114);
  expect(found('zzz')).toEqual([]);
});

test('Ramadan by the dates of the source', () => {
  const ramadan = {
    hijri_year: 1448,
    calendar: 'Umm al-Qura',
    start: '2027-02-08',
    end: '2027-03-08',
  };
  expect(ramadanDay(ramadan, '2027-02-07')).toBeUndefined();
  expect(ramadanDay(ramadan, '2027-02-08')).toBe(1);
  expect(ramadanDay(ramadan, '2027-03-08')).toBe(29);
  expect(ramadanDay(ramadan, '2027-03-09')).toBeUndefined();
});
