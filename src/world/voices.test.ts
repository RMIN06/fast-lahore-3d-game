import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Archetype } from '../systems/npc';
import { voicesOf } from '../systems/greetings';
import { CUES, cutCue } from './voices';
import sheet from './voices-sheet.json';

const file = readFileSync(
  new URL(`../../public/${sheet.file}`, import.meta.url),
);

test('one small file of salams, with nothing written in it', () => {
  expect(file.length).toBeLessThan(130_000);
  // Bare MP3: no tags with names, dates or devices (LAME fills silence with its own name).
  expect(file[0]).toBe(0xff);
  const text = file.toString('latin1');
  for (const mark of ['ID3', 'Xing', 'Info', 'Lavc', 'Lavf', 'voice-', 'woman'])
    expect(text, mark).not.toContain(mark);
  expect(text.slice(-128, -125)).not.toBe('TAG');
});

test('the cues follow each other with silence between them', () => {
  const seconds = (file.length * 8) / 64_000;
  let end = 0;
  for (const cue of CUES) {
    expect(cue.at - end, cue.id).toBeGreaterThan(0.28);
    // Only the ones for passing by are very short.
    expect(cue.length).toBeGreaterThan(cue.passing || cue.hello ? 0.3 : 0.8);
    expect(cue.length).toBeLessThan(5);
    end = cue.at + cue.length;
  }
  expect(end).toBeLessThan(seconds);
  expect(new Set(CUES.map((c) => c.id)).size).toBe(CUES.length);
});

test('every man has a voice, whichever recording was heard last', () => {
  const work: Archetype[] = [
    'student',
    'faculty',
    'guard',
    'cafe_staff',
    'librarian',
    'medical',
    'shopkeeper',
  ];
  for (const archetype of work)
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const man = { id, body: 'male', archetype } as const;
      for (const kind of ['notice', 'friends'] as const)
        expect(voicesOf(man, CUES, kind)).toHaveLength(2);
      const talk = voicesOf(man, CUES, 'talk');
      expect(talk).toHaveLength(1);
      expect(talk[0]!.cue.passing).toBeUndefined();
    }
});

test('every woman has a voice of a woman, and says Hello only to a friend', () => {
  const work: Archetype[] = [
    'student',
    'faculty',
    'guard',
    'cafe_staff',
    'librarian',
    'medical',
    'shopkeeper',
  ];
  const said = new Set<string>();
  for (const archetype of work)
    for (let i = 0; i < 40; i += 1) {
      const her = { id: `w${i}`, body: 'female', archetype } as const;
      for (const kind of ['notice', 'talk', 'friends'] as const)
        for (const listener of ['male', 'female'] as const) {
          const voices = voicesOf(her, CUES, kind, listener);
          expect(voices.length).toBeGreaterThan(0);
          for (const { cue, rate } of voices) {
            expect(cue.body).toBe('female');
            expect(Math.abs(rate - 1)).toBeLessThanOrEqual(0.03);
            if (cue.hello)
              expect([kind, listener]).toEqual(['friends', 'female']);
            said.add(cue.id);
          }
        }
    }
  expect([...said].sort()).toEqual([
    'woman-full',
    'woman-hello',
    'woman-short',
  ]);
  const student = { id: 'w', body: 'female', archetype: 'student' } as const;
  expect(voicesOf(student, CUES, 'notice').map((v) => v.cue.id)).toEqual([
    'woman-short',
  ]);
});

test('a salam is cut at its own start, wherever the decoder puts it', () => {
  const rate = 1000;
  for (const late of [0, 25, 55]) {
    const data = new Float32Array(3000);
    // Two sounds with 0.3 s of silence round them.
    data.fill(0.5, 300 + late, 1300 + late);
    data.fill(0.8, 1600 + late, 2400 + late);
    const first = cutCue(data, rate, { at: 0.3, length: 1 });
    const second = cutCue(data, rate, { at: 1.6, length: 0.8 });
    expect(first).toHaveLength(1000);
    expect(second).toHaveLength(800);
    expect(Math.max(...first)).toBeCloseTo(0.5);
    expect(first[0]).toBe(0);
    expect(first.at(-1)).toBe(0);
  }
});
