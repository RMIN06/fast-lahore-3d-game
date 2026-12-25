import { expect, test } from 'vitest';
import { Commentary } from './commentary';
import type { Mouth } from './commentary';
import { LiveCall } from './live';
import type { News } from './play';

/** Every recording lasts one second. */
const setup = () => {
  const said: string[] = [];
  const mouth: Mouth = {
    say: (_, ids) => (said.push(ids[0]!.replace(/-\d+$/, '')), 1),
    length: () => 1,
    hush: () => undefined,
  };
  const talk = new Commentary('ur', mouth, () => 0);
  const live = new LiveCall(talk);
  /** The ball for some seconds; `left` runs down. */
  const watch = (news: News, seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) {
      live.follow({ ...news, left: news.left - t });
      talk.update(0.05);
    }
  };
  return { said, talk, live, watch };
};

test('up it goes, will he get there, and then the answer', () => {
  const { said, talk, live, watch } = setup();
  talk.say('high', { now: true });
  talk.update(0.05);
  watch({ kind: 'catch', left: 2.6 }, 2.6);
  expect(said).toEqual(['high', 'under']);
  talk.say('caught', { now: true });
  watch({ kind: 'catch', left: -1 }, 0.5);
  expect(said).toEqual(['high', 'under', 'caught']);
  live.landed();
});

test('they hope under a ball that goes over them, each line once', () => {
  const { said, watch } = setup();
  watch({ kind: 'over', left: 5, near: true }, 5);
  expect(said).toEqual(['under', 'air']);
});

test('nothing begins that the answer would cut off', () => {
  const { said, live, watch } = setup();
  watch({ kind: 'over', left: 0.6 }, 0.6);
  watch({ kind: 'throw', left: 0.5 }, 0.5);
  expect(said).toEqual([]);
  expect(live.close).toBe(true);
});

test('it falls where nobody is: only after a word of hope', () => {
  const { said, talk, live, watch } = setup();
  live.landed();
  watch({ kind: 'up', left: 2 }, 1.5);
  live.landed();
  live.landed();
  for (let i = 0; i < 40; i += 1) talk.update(0.05);
  expect(said).toEqual(['air', 'safe']);
});
