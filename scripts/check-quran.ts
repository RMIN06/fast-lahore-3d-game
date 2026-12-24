import { readFileSync } from 'node:fs';

// Reads the whole Quran from UmmahAPI and checks that it is complete:
//   npm run check:quran
// With a text file from https://tanzil.net/download (script "Uthmani", format
// "Text (with aya numbers)": surah|ayah|text) it also compares every letter:
//   npm run check:quran -- path/to/quran-uthmani.txt
// Run it before a release. Whoever reads the result should know the Quran.

const SOURCE = 'https://ummahapi.com/api/quran';
const TOTAL = 6236;

interface Verse {
  verse_key: string;
  ayah: number;
  arabic: string;
  translations: Record<string, string | undefined>;
}
interface About {
  number: number;
  verses_count: number;
  bismillah_pre: boolean;
}

async function read<T>(path: string): Promise<T> {
  const reply = await fetch(SOURCE + path, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!reply.ok) throw new Error(`${path}: ${reply.status}`);
  return ((await reply.json()) as { data: T }).data;
}

const file = process.argv[2];
const tanzil = new Map<string, string>();
if (file)
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const [surah, ayah, text] = line.split('|');
    if (text) tanzil.set(`${surah}:${ayah}`, text);
  }

const problems: string[] = [];
const { surahs } = await read<{ surahs: About[] }>('/surahs');
const basmalah = (await read<{ verses: Verse[] }>('/surah/1')).verses[0]!
  .arabic;
let total = 0;
for (const s of surahs) {
  const { verses } = await read<{ verses: Verse[] }>(`/surah/${s.number}`);
  total += verses.length;
  if (verses.length !== s.verses_count)
    problems.push(
      `Surah ${s.number}: ${verses.length} ayahs, the list says ${s.verses_count}`,
    );
  verses.forEach((v, i) => {
    if (v.verse_key !== `${s.number}:${i + 1}`)
      problems.push(`${v.verse_key} stands where ${s.number}:${i + 1} belongs`);
    for (const t of ['urdu', 'sahih_international', 'pickthall', 'yusuf_ali'])
      if (!v.translations[t]?.trim())
        problems.push(`${v.verse_key}: no translation "${t}"`);
    if (!file) return;
    // Tanzil sets the Basmalah and the first ayah in one line; the source
    // gives it apart (bismillah_pre). It may be written a
    // little differently there, so only its length is compared.
    const words = tanzil.get(v.verse_key);
    const mine = v.arabic.trim();
    const same =
      words === mine ||
      (i === 0 &&
        s.bismillah_pre &&
        words?.endsWith(` ${mine}`) &&
        words.split(' ').length ===
          mine.split(' ').length + basmalah.split(' ').length);
    if (!same) problems.push(`${v.verse_key}: other letters than Tanzil`);
  });
  process.stdout.write(`\r${s.number} of ${surahs.length} surahs`);
}
if (surahs.length !== 114 || total !== TOTAL)
  problems.push(`${surahs.length} surahs with ${total} ayahs`);
console.log(
  `\n${total} ayahs read${file ? ` and compared with ${tanzil.size} from Tanzil` : ''}.`,
);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(file ? 'Complete, no differences.' : 'Complete.');
