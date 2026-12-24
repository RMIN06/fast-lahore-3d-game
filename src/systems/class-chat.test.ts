import { expect, test } from 'vitest';
import {
  CLASSMATES,
  pickTalk,
  TALKS,
  typingTime,
  withArticle,
} from './class-chat';
import type { Moment } from './class-chat';

const moment = (o: Partial<Moment> = {}): Moment => ({
  day: 1,
  minutes: 11 * 60,
  next: undefined,
  classesToday: 3,
  rain: false,
  fog: false,
  heat: undefined,
  place: 'Main road',
  ...o,
});
const none = new Set<string>();
const next = { course: 'Calculus', room: 'B-204', starts: 9, lab: false };

test('a class about to start is what they write about, with its room', () => {
  for (let i = 0; i < 12; i += 1) {
    const talk = pickTalk(moment({ next }), none, () => i / 12)!;
    expect(talk.weight).toBeGreaterThanOrEqual(6);
  }
  const talk = pickTalk(moment({ next }), none, () => 0)!;
  expect(talk.lines[0]![1]).toContain('Calculus in 9 minutes, room B-204');
});

test('rain, a place and the hour each bring their own talk', () => {
  expect(pickTalk(moment({ rain: true }), none, () => 0)!.id).toBe('rain');
  expect(
    pickTalk(moment({ place: 'Central Library' }), none, () => 0)!.id,
  ).toBe('seen-library');
  expect(
    pickTalk(moment({ minutes: 23 * 60, classesToday: 0 }), none, () => 0)!.id,
  ).toBe('night-owl');
});

test('nobody asks for lunch at the time of Jummah', () => {
  const lunch = TALKS.find((t) => t.id === 'lunch-plan')!;
  const at = (day: number) => lunch.when(moment({ day, minutes: 13 * 60 }));
  expect(at(3)).toBe(true);
  expect(at(4)).toBe(false);
});

test('nothing is said twice, and at some point there is nothing left', () => {
  const said = new Set<string>();
  for (let i = 0; i < TALKS.length + 1; i += 1) {
    const talk = pickTalk(moment(), said);
    if (!talk) break;
    expect(said.has(talk.id)).toBe(false);
    said.add(talk.id);
  }
  expect(pickTalk(moment(), said)).toBeUndefined();
});

test('places are named as one says them', () => {
  expect(withArticle('Basketball court')).toBe('the Basketball court');
  expect(withArticle('the corridor')).toBe('the corridor');
  expect(withArticle('CS LAB-6')).toBe('CS LAB-6');
  expect(withArticle('Love Garden')).toBe('Love Garden');
});

test('every talk is complete: known people, short lines, no open blanks', () => {
  const ids = new Set(TALKS.map((t) => t.id));
  expect(ids.size).toBe(TALKS.length);
  const all: Moment = moment({ next, heat: 40, place: 'the garden' });
  for (const t of TALKS) {
    const talk = pickTalk(all, new Set([...ids].filter((id) => id !== t.id)));
    const lines = [
      ...(talk ?? t).lines,
      ...((talk ?? t).replies ?? []).flatMap((r) => [...(r.then ?? [])]),
    ];
    for (const [who, text] of lines) {
      expect(CLASSMATES[who]).toBeDefined();
      expect(text.length).toBeLessThan(110);
      if (talk) expect(text).not.toMatch(/[{}]/);
      expect(typingTime(text)).toBeLessThanOrEqual(3.6);
    }
  }
});
