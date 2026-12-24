import { z } from 'zod';

// The Quran app's side of api/quran.ts: which addresses it asks, and what a
// complete answer looks like. Texts pass through here letter for letter. An
// answer with a gap is refused, so nobody ever reads half a surah unawares.

export const TRANSLATIONS = [
  { id: 'urdu', name: 'Urdu', lang: 'ur' },
  {
    id: 'sahih_international',
    name: 'English, Sahih International',
    lang: 'en',
  },
  { id: 'pickthall', name: 'English, Pickthall', lang: 'en' },
  { id: 'yusuf_ali', name: 'English, Yusuf Ali', lang: 'en' },
] as const;
export type TranslationId = (typeof TRANSLATIONS)[number]['id'];
export const translationOf = (id: TranslationId) =>
  TRANSLATIONS.find((t) => t.id === id)!;

const TOTAL_AYAHS = 6236;

const surahInfo = z.object({
  number: z.number().int(),
  name_arabic: z.string().min(1),
  name_english: z.string().min(1),
  name_translation: z.string().min(1),
  revelation_place: z.string(),
  verses_count: z.number().int().positive(),
  bismillah_pre: z.boolean(),
});
export type Surah = z.infer<typeof surahInfo>;
const surahsSchema = z.object({
  surahs: z
    .array(surahInfo)
    .length(114)
    .refine(
      (list) =>
        list.reduce((sum, s) => sum + s.verses_count, 0) === TOTAL_AYAHS,
      'The surah list does not add up',
    ),
});

const ayah = z.object({
  /** "2:255" */
  key: z.string().regex(/^\d+:\d+$/),
  arabic: z.string().min(1),
  translation: z.string().min(1),
});
export type Ayah = z.infer<typeof ayah>;
const ayahsSchema = z.object({ verses: z.array(ayah).min(1) });

const duasSchema = z.object({
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
  duas: z.array(
    z.object({
      id: z.number(),
      category: z.string(),
      title: z.string(),
      arabic: z.string().min(1),
      translation: z.string().min(1),
      reference: z.string().min(1),
      note: z.string().nullable(),
      repeat: z.number(),
    }),
  ),
});
export type Duas = z.infer<typeof duasSchema>;

const recitersSchema = z.object({
  reciters: z.array(
    z.object({ id: z.number(), name: z.string(), style: z.string() }),
  ),
});
export type Reciter = z.infer<typeof recitersSchema>['reciters'][number];
const audioSchema = z.object({ ayahs: z.array(z.url()).min(1) });

const date = z.iso.date();
const ramadanSchema = z.object({
  hijri_year: z.number(),
  calendar: z.string(),
  start: date,
  end: date,
});
export type Ramadan = z.infer<typeof ramadanSchema>;

const ADDRESS = '/api/quran';
const WAIT_MS = 15_000;
/** Answers of this visit, so going back and forth asks nothing again. */
const known = new Map<string, Promise<unknown>>();

function ask<T>(search: string, schema: z.ZodType<T>): Promise<T> {
  let answer = known.get(search) as Promise<T> | undefined;
  if (!answer) {
    answer = fetch(ADDRESS + search, { signal: AbortSignal.timeout(WAIT_MS) })
      .then((reply) => {
        if (!reply.ok) throw new Error(String(reply.status));
        return reply.json() as Promise<unknown>;
      })
      .then((body) => schema.parse(body));
    known.set(search, answer);
    // The next try asks again.
    answer.catch(() => known.delete(search));
  }
  return answer;
}
/** For tests. */
export const forgetAnswers = () => known.clear();

export const askSurahs = () =>
  ask('?list=surahs', surahsSchema).then((a) => a.surahs);

/** A whole surah, checked against the number of ayahs in the surah list. */
export async function askSurah(
  surah: Surah,
  translation: TranslationId,
): Promise<Ayah[]> {
  const { verses } = await ask(
    `?surah=${surah.number}&translation=${translation}`,
    ayahsSchema,
  );
  const whole =
    verses.length === surah.verses_count &&
    verses.every((v, i) => v.key === `${surah.number}:${i + 1}`);
  if (!whole) throw new Error(`Surah ${surah.number} is not complete`);
  return verses;
}

export const askJuz = (
  juz: number,
  translation: TranslationId,
): Promise<Ayah[]> =>
  ask(`?juz=${juz}&translation=${translation}`, ayahsSchema).then(
    (a) => a.verses,
  );

export async function askAyah(
  key: string,
  translation: TranslationId,
): Promise<Ayah> {
  const [surah, number] = partsOf(key);
  const { verses } = await ask(
    `?surah=${surah}&ayah=${number}&translation=${translation}`,
    ayahsSchema,
  );
  if (verses[0]!.key !== key) throw new Error(`Not ayah ${key}`);
  return verses[0]!;
}

/** The Basmalah over a surah: the source gives its words once, as 1:1, and says for each surah whether it stands before it. */
export const askBasmalah = () =>
  askAyah('1:1', 'urdu').then((ayah) => ayah.arabic);

export const askDuas = () => ask('?list=duas', duasSchema);
export const askReciters = () =>
  ask('?list=reciters', recitersSchema).then((a) => a.reciters);
export const askAudio = (surah: number, reciter: number) =>
  ask(`?audio=${surah}&reciter=${reciter}`, audioSchema).then((a) => a.ayahs);
export const askRamadan = (year: number) =>
  ask(`?ramadan=${year}`, ramadanSchema);

/** "2:255" to [2, 255]. */
export const partsOf = (key: string) =>
  key.split(':').map(Number) as [number, number];

/** Coprime to the number of ayahs, so every ayah has its day before one returns. */
const STEP = 2741;

/**
 * The ayah of a day, counted through the source's own surah list: the same for
 * everybody, another one tomorrow.
 *
 * @param day - whole days since 1970 in Lahore
 */
export function ayahOfDay(surahs: readonly Surah[], day: number): string {
  let index = (day * STEP) % TOTAL_AYAHS;
  for (const s of surahs) {
    if (index < s.verses_count) return `${s.number}:${index + 1}`;
    index -= s.verses_count;
  }
  throw new Error('The surah list does not add up');
}

/** Letters and digits only, so "al fatiha" finds "Al-Fatihah". */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Surahs by number, name or meaning. */
export function findSurahs(surahs: readonly Surah[], query: string): Surah[] {
  const q = plain(query);
  if (!q) return [...surahs];
  if (/^\d+$/.test(q)) return surahs.filter((s) => String(s.number) === q);
  return surahs.filter((s) =>
    [s.name_english, s.name_translation, s.name_arabic].some((name) =>
      plain(name).includes(q),
    ),
  );
}

/** Is it Ramadan on this date ("2027-02-10") by the source's calendar, and which day? */
export function ramadanDay(
  ramadan: Ramadan,
  today: string,
): number | undefined {
  if (today < ramadan.start || today > ramadan.end) return undefined;
  return (Date.parse(today) - Date.parse(ramadan.start)) / 86_400_000 + 1;
}

/** Today's date in Lahore, "2026-12-24", and as whole days since 1970. */
export function lahoreDate(now: number): { date: string; day: number } {
  const local = now + 5 * 3600_000;
  return {
    date: new Date(local).toISOString().slice(0, 10),
    day: Math.floor(local / 86_400_000),
  };
}
