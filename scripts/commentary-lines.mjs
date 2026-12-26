// The lines of the two commentators, from scripts/commentary/en.json and ur.json
// (cricket), futsal-en.json and futsal-ur.json: { slot: [{ text, beats: [{ s, t }] }] }. `s` is what the voice reads
// (Urdu in Devanagari), `t` how it is said: low, calm, rise, hold, burst, fall, fast.
//   node scripts/commentary-lines.mjs            the words for both games
//   node scripts/commentary-lines.mjs <folder>   and the lists for the voices of cricket
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const read = (name) =>
  JSON.parse(
    readFileSync(new URL(`./commentary/${name}.json`, import.meta.url)),
  );

/** The words of one game in both languages, the slots in the order of the English file. */
const write = (sport, lines) => {
  const words = Object.fromEntries(
    Object.entries(lines).map(([tongue, slots]) => [
      tongue,
      Object.fromEntries(
        Object.keys(lines.en).map((slot) => [
          slot,
          slots[slot].map((l) => l.text),
        ]),
      ),
    ]),
  );
  writeFileSync(
    new URL(`../src/minigames/${sport}/commentary-words.json`, import.meta.url),
    JSON.stringify(words, null, 2) + '\n',
  );
};
const lines = { en: read('en'), ur: read('ur') };
write('cricket', lines);
write('futsal', { en: read('futsal-en'), ur: read('futsal-ur') });

const out = process.argv[2];
if (out) {
  const { canSay, MOST_BALLS, MOST_RUNS, needText } =
    await import('../src/minigames/cricket/commentary-need.ts');
  const EN =
    'one two three four five six seven eight nine ten eleven twelve'.split(' ');
  const UR = 'एक दो तीन चार पाँच छे सात आठ नौ दस ग्यारह बारह'.split(' ');
  const need = {
    en: (r, b) =>
      b === 1
        ? [`${EN[r - 1]} needed`, 'off the last ball!']
        : [`${EN[r - 1]} needed`, `from ${EN[b - 1]} balls.`],
    ur: (r, b) =>
      b === 1
        ? ['आख़िरी गेंद पर', `${UR[r - 1]} रन चाहिए!`]
        : [`${UR[b - 1]} गेंदों पर`, `${UR[r - 1]} रन चाहिए।`],
  };
  for (const tongue of ['en', 'ur']) {
    const all = structuredClone(lines[tongue]);
    for (let b = 1; b <= MOST_BALLS; b += 1)
      for (let r = 1; r <= MOST_RUNS; r += 1)
        if (canSay(r, b)) {
          const [first, last] = need[tongue](r, b);
          all[`need-${r}`] ??= [];
          all[`need-${r}`][b] = {
            text: needText[tongue](r, b),
            beats: [
              { s: first, t: 'low' },
              { s: last, t: b === 1 ? 'burst' : 'rise' },
            ],
          };
        }
    mkdirSync(out, { recursive: true });
    writeFileSync(`${out}/${tongue}.json`, JSON.stringify(all, null, 1));
    const n = Object.values(all).flat().filter(Boolean).length;
    console.log(tongue, n, 'lines');
  }
}
