// Writes the lines of the two cricket commentators for the voice tools:
//   node scripts/commentary-lines.mjs <folder>  ->  en.json and ur.json, [{ id, text }]
// The words are in src/minigames/cricket/commentary-lines.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  canSay,
  LINES,
  MOST_BALLS,
  MOST_RUNS,
} from '../src/minigames/cricket/commentary-lines.ts';

/** 1 to 24, for a voice that reads Devanagari. */
const URDU =
  'एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस'.split(
    ' ',
  );
const need = {
  en: (r, b) =>
    b === 1
      ? `${r} needed, off the last ball!`
      : `${r} needed, from ${b} balls.`,
  ur: (r, b) =>
    b === 1
      ? `आख़िरी गेंद पर ${URDU[r - 1]} रन चाहिए!`
      : `${URDU[b - 1]} गेंदों पर ${URDU[r - 1]} रन चाहिए।`,
};

const out = process.argv[2];
mkdirSync(out, { recursive: true });
for (const tongue of ['en', 'ur']) {
  const list = Object.entries(LINES[tongue]).flatMap(([slot, lines]) =>
    lines.map((line, i) => ({
      id: `${slot}-${i}`,
      // So that the English voice says the names right.
      text: (line.script ?? line.text)
        .replace('Zubair', 'Zoobair')
        .replace('Moiz', 'Mo-eez'),
    })),
  );
  for (let b = 1; b <= MOST_BALLS; b += 1)
    for (let r = 1; r <= MOST_RUNS; r += 1)
      if (canSay(r, b))
        list.push({ id: `need-${r}-${b}`, text: need[tongue](r, b) });
  writeFileSync(`${out}/${tongue}.json`, JSON.stringify(list, null, 1));
  console.log(tongue, list.length, 'lines');
}
