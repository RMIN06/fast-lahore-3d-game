import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GET } from '../../api/quran';

// The server function for the Quran app, with a pretended service. The
// pretended texts are plain words on purpose: no verse is written in a test.

const service = vi.fn<typeof fetch>();
const ask = (search: string) =>
  GET(new Request(`https://game.test/api/quran${search}`));
const says = (data: unknown) =>
  service.mockImplementation(async () =>
    Response.json({ success: true, data }),
  );
const surah = (n: number, count = 3) => ({
  surah: { number: n, verses_count: count },
  verses: [1, 2, 3].map((a) => ({
    verse_key: `${n}:${a}`,
    ayah: a,
    arabic: ` text ${a}  as it came `,
    translation: `words ${a}`,
    translation_source: 'urdu',
    audio: { ayah_audio: 'https://everyayah.com/x.mp3' },
  })),
});

beforeEach(() => {
  service.mockReset();
  vi.stubGlobal('fetch', service);
  vi.stubEnv('UMMAH_API_KEY', '');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('hands on a surah letter for letter, and lets it be kept for long', async () => {
  says(surah(103));
  const reply = await ask('?surah=103&translation=urdu');
  expect(reply.status).toBe(200);
  expect(await reply.json()).toEqual({
    verses: [1, 2, 3].map((a) => ({
      key: `103:${a}`,
      // Spaces too: nothing is trimmed or tidied.
      arabic: ` text ${a}  as it came `,
      translation: `words ${a}`,
    })),
  });
  expect(reply.headers.get('cache-control')).toContain('s-maxage=2592000');
  expect(String(service.mock.calls[0]![0])).toBe(
    'https://ummahapi.com/api/quran/surah/103?script=uthmani&translation=urdu',
  );
});

test.each([
  '',
  '?',
  '?surah=0&translation=urdu',
  '?surah=115&translation=urdu',
  '?surah=01&translation=urdu',
  '?surah=1.0&translation=urdu',
  '?surah=1e1&translation=urdu',
  '?surah=1',
  '?surah=1&translation=klingon',
  '?translation=urdu&surah=1',
  '?surah=1&translation=urdu&x=1',
  '?surah=1&surah=2&translation=urdu',
  '?surah=1/../../hadith/random&translation=urdu',
  '?surah=2&ayah=287&translation=urdu',
  '?juz=31&translation=urdu',
  '?list=hadith',
  '?list=constructor',
  '?list=surahs&',
  '?audio=1',
  '?audio=1&reciter=100',
  '?ramadan=1999',
])('a made-up address (%s) never reaches the service', async (search) => {
  expect((await ask(search)).status).toBe(404);
  expect(service).not.toHaveBeenCalled();
});

test('an answer with a gap is refused instead of shown', async () => {
  const short = surah(103);
  short.verses.pop();
  const other = surah(104),
    empty = surah(103),
    swapped = surah(103),
    language = surah(103);
  empty.verses[1]!.arabic = ' ';
  swapped.verses.reverse();
  language.verses[2]!.translation_source = 'turkish';
  for (const broken of [short, other, empty, swapped, language, {}, null]) {
    says(broken);
    const reply = await ask('?surah=103&translation=urdu');
    expect(await reply.json()).toEqual({ error: 'no answer' });
    // Not kept for long: the service may be well again in a minute.
    expect(reply.headers.get('cache-control')).toBe(
      'public, max-age=0, s-maxage=20',
    );
  }
});

test('the key goes along on the server and never into an answer', async () => {
  vi.stubEnv('UMMAH_API_KEY', 'test-key');
  service.mockImplementation(async () => {
    throw new Error('connect failed with test-key at 10.0.0.1');
  });
  const reply = await ask('?surah=103&translation=urdu');
  expect(await reply.text()).toBe('{"error":"no answer"}');
  const [address, options] = service.mock.calls[0]!;
  expect(String(address)).not.toContain('test-key');
  expect(options!.headers).toMatchObject({ 'x-api-key': 'test-key' });
  // Never along with a redirect to somewhere else.
  expect(options!.redirect).toBe('error');
});

test('works without a key, and when the key is no longer good', async () => {
  says(surah(103));
  await ask('?surah=103&translation=urdu');
  expect(service.mock.calls[0]![1]!.headers).not.toHaveProperty('x-api-key');

  vi.stubEnv('UMMAH_API_KEY', 'old-key');
  service.mockReset();
  service.mockImplementation(async (_, options) =>
    'x-api-key' in (options!.headers as object)
      ? new Response('', { status: 401 })
      : Response.json({ success: true, data: surah(103) }),
  );
  const reply = await ask('?surah=103&translation=urdu');
  expect(await reply.json()).toHaveProperty('verses');
});

test('nothing about the player is passed on', async () => {
  says(surah(103));
  await GET(
    new Request('https://game.test/api/quran?surah=103&translation=urdu', {
      headers: { cookie: 'a=b', 'x-forwarded-for': '10.1.2.3' },
    }),
  );
  expect(service.mock.calls[0]![1]!.headers).toEqual({
    accept: 'application/json',
  });
});

test('only duas with a named reference are handed on, with the note about them', async () => {
  const dua = {
    id: 1,
    category: 'food',
    title: 'A title',
    arabic: 'text',
    translation: 'words',
    reference: 'A book 12',
    authenticity_note: 'A note',
    repeat: 1,
  };
  says({
    categories: [{ id: 'food', name: 'Food' }],
    duas: [dua, { ...dua, id: 2, reference: null }],
  });
  const { duas } = (await (await ask('?list=duas')).json()) as {
    duas: { id: number; note: string }[];
  };
  expect(duas.map((d) => [d.id, d.note])).toEqual([[1, 'A note']]);
});

test('recordings are taken from the three known places only', async () => {
  const audio = (url: string) => ({
    surah: { number: 112 },
    reciter: { id: 1 },
    ayah_by_ayah: [{ ayah: 1, audio_url: url }],
  });
  says(audio('https://everyayah.com/data/a/112001.mp3'));
  expect(await (await ask('?audio=112&reciter=1')).json()).toEqual({
    ayahs: ['https://everyayah.com/data/a/112001.mp3'],
  });
  for (const url of [
    'http://everyayah.com/a.mp3',
    'https://everyayah.com.example.org/a.mp3',
    'javascript:alert(1)',
  ]) {
    says(audio(url));
    expect(await (await ask('?audio=112&reciter=1')).json()).toEqual({
      error: 'no answer',
    });
  }
});
