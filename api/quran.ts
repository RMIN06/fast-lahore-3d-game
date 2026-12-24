// Quran text, translations and duas for the phone (docs/DECISIONS.md, "The
// Quran on the phone"). They come from UmmahAPI (https://ummahapi.com) and are
// handed on letter for letter: this file only leaves out what the game does not
// show, and refuses an answer that is not complete. The game asks here, so the
// service never sees a player, and its key never leaves the server.
//
// The addresses below are the only ones; any other spelling is "not found":
//   ?list=surahs | duas | reciters
//   ?surah=2&translation=urdu          a whole surah
//   ?surah=2&ayah=255&translation=urdu one ayah
//   ?juz=30&translation=urdu
//   ?audio=36&reciter=1                where the recordings are
//   ?ramadan=2027                      the days of Ramadan

const SOURCE = 'https://ummahapi.com/api';
/** The campus, always the same: nobody's own position is ever used. */
const CAMPUS =
  'lat=31.482&lng=74.303&method=Karachi&madhab=Hanafi&timezone=Asia/Karachi';
const TRANSLATIONS = ['urdu', 'sahih_international', 'pickthall', 'yusuf_ali'];
/** Longest surah, for the check of an ayah's number. */
const MOST_AYAHS = 286;

/** Reciters without a recording for each ayah, which the game needs. */
const WHOLE_ONLY = [12, 13];

const DAY = 86_400;
/** Text that does not change: a week in the browser, a month at Vercel (a new release clears it). */
const TEXT = `public, max-age=${7 * DAY}, s-maxage=${30 * DAY}, stale-while-revalidate=${7 * DAY}`;
const WAIT_MS = 9000;

type Json = Record<string, unknown>;

const answer = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': cache },
  });

/** Stops an answer that is not what was asked for. */
function must(ok: unknown): asserts ok {
  if (!ok) throw new Error('unexpected answer');
}
const object = (v: unknown): Json => {
  must(typeof v === 'object' && v !== null && !Array.isArray(v));
  return v as Json;
};
const list = (v: unknown): Json[] => {
  must(Array.isArray(v) && v.length);
  return v.map(object);
};
const text = (v: unknown): string => {
  must(typeof v === 'string' && v.trim());
  return v as string;
};
const whole = (v: unknown): number => {
  must(typeof v === 'number' && Number.isInteger(v) && v > 0);
  return v as number;
};
/** Recordings are played from these places only. */
const recording = (v: unknown): string => {
  const { protocol, hostname } = new URL(text(v));
  must(
    protocol === 'https:' &&
      /(^|\.)(quranicaudio\.com|everyayah\.com|mp3quran\.net)$/.test(hostname),
  );
  return v as string;
};

interface Order {
  /** Path at the service. */
  path: string;
  /** Checks the answer and keeps what the game shows. */
  keep: (data: Json) => unknown;
}

/** A number written the usual way ("7", not "07" or "7.0") and in range. */
const number = (value: string | null, from: number, to: number) => {
  const n = Number(value);
  return value && String(n) === value && n >= from && n <= to && n % 1 === 0
    ? n
    : undefined;
};

const surahList = (data: Json) => {
  const surahs = list(data.surahs).map((s) => ({
    number: whole(s.number),
    name_arabic: text(s.name_arabic),
    name_english: text(s.name_english),
    name_translation: text(s.name_translation),
    revelation_place: text(s.revelation_place),
    verses_count: whole(s.verses_count),
    bismillah_pre: s.bismillah_pre === true,
  }));
  must(surahs.length === 114 && surahs.every((s, i) => s.number === i + 1));
  return { surahs };
};

const surah = (n: number, translation: string) => (data: Json) => {
  const about = object(data.surah);
  const verses = list(data.verses).map((v, i) => {
    must(v.ayah === i + 1 && v.verse_key === `${n}:${i + 1}`);
    must(v.translation_source === translation);
    return {
      key: v.verse_key as string,
      arabic: text(v.arabic),
      translation: text(v.translation),
    };
  });
  must(about.number === n && about.verses_count === verses.length);
  return { verses };
};

/** An answer that holds all translations: the asked one is picked out. */
const picked = (v: Json, translation: string) => ({
  key: text(v.verse_key),
  arabic: text(v.arabic),
  translation: text(object(v.translations)[translation]),
});

const juz = (n: number, translation: string) => (data: Json) => {
  const verses = list(data.verses).map((v) => picked(v, translation));
  must(data.juz_number === n && data.total_verses === verses.length);
  return { verses };
};

const ayah = (key: string, translation: string) => (data: Json) => {
  const verse = picked(object(data.verse), translation);
  must(verse.key === key);
  return { verses: [verse] };
};

const duas = (data: Json) => ({
  categories: list(data.categories).map((c) => ({
    id: text(c.id),
    name: text(c.name),
  })),
  // Only those whose place in the books of hadith or the Quran is named.
  duas: list(data.duas)
    .filter((d) => typeof d.reference === 'string' && d.reference.trim())
    .map((d) => ({
      id: whole(d.id),
      category: text(d.category),
      title: text(d.title),
      arabic: text(d.arabic),
      translation: text(d.translation),
      reference: text(d.reference),
      note: d.authenticity_note ? text(d.authenticity_note) : null,
      repeat: whole(d.repeat),
    })),
});

const reciters = (data: Json) => ({
  reciters: list(data.reciters)
    .filter((r) => !WHOLE_ONLY.includes(r.id as number))
    .map((r) => ({
      id: whole(r.id),
      name: text(r.name),
      style: text(r.style),
    })),
});

const audio = (n: number, reciter: number) => (data: Json) => {
  must(object(data.surah).number === n && object(data.reciter).id === reciter);
  return {
    ayahs: list(data.ayah_by_ayah).map((a, i) => {
      must(a.ayah === i + 1);
      return recording(a.audio_url);
    }),
  };
};

const ramadan = (data: Json) => ({
  hijri_year: whole(data.hijri_year),
  calendar: text(data.calendar),
  start: text(data.ramadan_start),
  end: text(data.ramadan_end),
});

/** What an address asks for, or nothing when it is not one of ours. */
function orderOf(search: string): Order | undefined {
  const q = new URLSearchParams(search);
  const lists: Record<string, Order> = {
    surahs: { path: '/quran/surahs', keep: surahList },
    duas: { path: '/duas', keep: duas },
    reciters: { path: '/quran/reciters', keep: reciters },
  };
  const name = q.get('list') ?? '';
  if (Object.hasOwn(lists, name) && search === `?list=${name}`)
    return lists[name];

  const t = q.get('translation') ?? '';
  const known = TRANSLATIONS.includes(t);
  const s = number(q.get('surah'), 1, 114),
    a = number(q.get('ayah'), 1, MOST_AYAHS),
    j = number(q.get('juz'), 1, 30);
  if (known && s && search === `?surah=${s}&translation=${t}`)
    return {
      path: `/quran/surah/${s}?script=uthmani&translation=${t}`,
      keep: surah(s, t),
    };
  if (known && s && a && search === `?surah=${s}&ayah=${a}&translation=${t}`)
    return {
      path: `/quran/surah/${s}/ayah/${a}?script=uthmani`,
      keep: ayah(`${s}:${a}`, t),
    };
  if (known && j && search === `?juz=${j}&translation=${t}`)
    return { path: `/quran/juz/${j}`, keep: juz(j, t) };

  const of = number(q.get('audio'), 1, 114),
    r = number(q.get('reciter'), 1, 99);
  if (of && r && search === `?audio=${of}&reciter=${r}`)
    return { path: `/quran/audio/${of}?reciter=${r}`, keep: audio(of, r) };

  const y = number(q.get('ramadan'), 2024, 2077);
  if (y && search === `?ramadan=${y}`)
    return { path: `/ramadan/${y}?${CAMPUS}`, keep: ramadan };
  return undefined;
}

async function ask(path: string): Promise<Json> {
  const key = process.env.UMMAH_API_KEY;
  const get = (headers: Record<string, string>) =>
    fetch(`${SOURCE}${path}`, {
      headers: { accept: 'application/json', ...headers },
      // The key goes to this service only, never to where it might send us.
      redirect: 'error',
      signal: AbortSignal.timeout(WAIT_MS),
    });
  let reply = await get(key ? { 'x-api-key': key } : {});
  // The service also answers without a key; one that has run out must not matter.
  if (key && (reply.status === 401 || reply.status === 403))
    reply = await get({});
  must(reply.ok);
  const body = object(await reply.json());
  must(body.success === true);
  return object(body.data);
}

export async function GET(request: Request): Promise<Response> {
  const { search } = new URL(request.url, 'https://campus.invalid');
  const order = orderOf(search);
  if (!order)
    return answer(
      { error: 'not found' },
      404,
      `public, max-age=0, s-maxage=${DAY}`,
    );
  try {
    return answer(order.keep(await ask(order.path)), 200, TEXT);
  } catch {
    // Said without details. Not a 503: Vercel does not keep those, so every
    // player would ask the silent service again.
    return answer(
      { error: 'no answer' },
      200,
      'public, max-age=0, s-maxage=20',
    );
  }
}
