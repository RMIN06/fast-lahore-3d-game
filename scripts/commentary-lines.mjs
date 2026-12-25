// Writes the lines of the two cricket commentators for the voice tools:
//   node scripts/commentary-lines.mjs <folder>  ->  en.json and ur.json, [{ id, text, speed }]
// The words are in src/minigames/cricket/commentary-lines.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  LINES,
  MOST_BALLS,
  MOST_RUNS,
} from '../src/minigames/cricket/commentary-lines.ts';

const URDU =
  'ایک دو تین چار پانچ چھ سات آٹھ نو دس گیارہ بارہ تیرہ چودہ پندرہ سولہ سترہ اٹھارہ انیس بیس اکیس بائیس تئیس چوبیس پچیس چھبیس ستائیس اٹھائیس انتیس تیس اکتیس بتیس تینتیس چونتیس پینتیس چھتیس'.split(
    ' ',
  );
/** Said fast, because the ball is still on its way. */
const QUICK = /^(drive|cut|pull|sweep|glance|block|high|edge|beaten)-/;

const out = process.argv[2];
mkdirSync(out, { recursive: true });
for (const tongue of ['en', 'ur']) {
  const list = Object.entries(LINES[tongue]).flatMap(([slot, lines]) =>
    lines.map((line, i) => ({
      id: `${slot}-${i}`,
      // So that the English voice says the name right.
      text: (line.script ?? line.text).replace('Zubair', 'Zoobair'),
    })),
  );
  for (let n = 1; n <= MOST_RUNS; n += 1)
    list.push({
      id: `runs-${n}`,
      text:
        tongue === 'en'
          ? `${n} run${n === 1 ? '' : 's'} needed,`
          : `${URDU[n - 1]} رن درکار۔`,
    });
  for (let n = 1; n <= MOST_BALLS; n += 1)
    list.push({
      id: `balls-${n}`,
      text:
        tongue === 'en'
          ? `from ${n} ball${n === 1 ? '' : 's'}.`
          : `${URDU[n - 1]} ${n === 1 ? 'گیند' : 'گیندوں'} پر،`,
    });
  for (const line of list) line.speed = QUICK.test(line.id) ? 1.15 : 1.05;
  writeFileSync(`${out}/${tongue}.json`, JSON.stringify(list, null, 1));
  console.log(tongue, list.length, 'lines');
}
