import { describe, expect, test } from 'vitest';
import { hash, rng } from '../../systems/npc';
import { spotOf } from '../kit/places';
import { badTexts, playThrough } from '../kit/testing';
import { DETAILS, differences, newChain, suspects } from './chain';
import type { Teller, Version } from './chain';
import { rumoursData } from './data';
import { rumourOf, start } from './story';

const data = rumoursData();
const ids = data.people.map((p) => p.id);

describe('how a rumour travels', () => {
  test('600 rumours: exactly one person does not fit, and it is the beginner', () => {
    for (let k = 0; k < 600; k += 1) {
      const c = newChain(ids, rng(hash(`chain:${k}`)));
      expect(suspects(c.tellers)).toEqual([c.origin]);
      for (const t of c.tellers.filter((x) => x.id !== c.origin)) {
        const source = c.tellers.find((x) => x.id === t.source)!;
        expect(differences(t.version, source.version)).toBe(1);
        expect(source.told).toContain(t.id);
      }
      // Everybody can be found from the first one by the names people give.
      const seen = new Set([c.first]);
      for (const id of seen) {
        const t = c.tellers.find((x) => x.id === id)!;
        [t.source, ...t.told].forEach((x) => seen.add(x));
      }
      expect(seen.size).toBe(ids.length);
    }
  });

  test('every rumour has its day before one comes twice', () => {
    const n = data.rumours.length;
    const days = Array.from({ length: n }, (_, i) =>
      rumourOf(data, 20_500 + i),
    );
    expect(new Set(days.map((r) => r.id)).size).toBe(n);
  });

  test('all people stand at places of the campus', () => {
    for (const p of data.people)
      expect(() => spotOf(p.place), p.name).not.toThrow();
  });
});

describe('the story', () => {
  /** What the notebook would hold, read from the spoken lines. */
  const read = (texts: readonly string[]): Teller[] => {
    const out: Teller[] = [];
    for (const [i, line] of texts.entries()) {
      const p = data.people.find((x) => line.startsWith(`${x.name}: `));
      if (!p || out.some((t) => t.id === p.id)) continue;
      const r = data.rumours.find((x) =>
        DETAILS.every((d) =>
          x[d].some((v) => line.toLowerCase().includes(v.say.toLowerCase())),
        ),
      );
      if (!r) continue;
      const version = DETAILS.map((d) =>
        r[d].findIndex((v) => line.toLowerCase().includes(v.say.toLowerCase())),
      ) as unknown as Version;
      const from = texts[i + 2]!.slice(p.name.length + 2);
      const source = data.people
        .map((x) => ({ id: x.id, at: from.indexOf(x.name) }))
        .filter((x) => x.at >= 0)
        .sort((a, b) => a.at - b.at)[0]!.id;
      out.push({ id: p.id, version, source, told: [] });
    }
    return out;
  };

  test.each(['today', 'old'])(
    '%s: can be solved from the words alone',
    (mode) => {
      for (const seed of ['a', 'b', 'c']) {
        // Everybody first; then "I know who began it" stands alone.
        const said: string[] = [];
        const played = playThrough(
          start,
          mode,
          (_speaker, text, options) => {
            if (text !== data.texts.accuse) return 0;
            const [who] = suspects(read(said));
            return options.indexOf(data.people.find((p) => p.id === who)!.name);
          },
          seed,
          3600,
          said,
        );
        expect(played.score).toMatchObject({ found: 1, tries: 1, asked: 8 });
        expect(badTexts(played.texts)).toEqual([]);
        expect(played.left).toEqual({ bodies: 0, objects: 0 });
      }
    },
  );

  test('two wrong names end it kindly', () => {
    let turn = 0;
    const said: string[] = [];
    const played = playThrough(
      start,
      'today',
      (_speaker, text, options) => {
        if (text !== data.texts.accuse) return 0;
        const [who] = suspects(read(said));
        const right = options.indexOf(
          data.people.find((p) => p.id === who)!.name,
        );
        turn += 1;
        return (right + turn) % (options.length - 1);
      },
      'wrong',
      3600,
      said,
    );
    expect(played.score).toMatchObject({ found: 0, tries: 2 });
    expect(badTexts(played.texts)).toEqual([]);
  });
});
