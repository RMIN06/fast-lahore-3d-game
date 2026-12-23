import { expect, test } from 'vitest';
import { addPage, keptSchema, soundProgress } from './kept';

test('one diary page a day; a later pat keeps the photo', () => {
  let diary = addPage([], 5, 'log', 'data:a');
  diary = addPage(diary, 5, 'log');
  expect(diary).toEqual([{ day: 5, place: 'log', photo: 'data:a' }]);
  diary = addPage(diary, 6, 'gate');
  expect(diary.map((p) => p.day)).toEqual([5, 6]);
});

test('only the newest thirty photos are kept, all words stay', () => {
  let diary: ReturnType<typeof addPage> = [];
  for (let day = 0; day < 50; day += 1)
    diary = addPage(diary, day, 'log', `photo ${day}`);
  expect(diary).toHaveLength(50);
  expect(diary.filter((p) => p.photo)).toHaveLength(30);
  expect(diary.at(-1)!.photo).toBe('photo 49');
});

test('progress of a hunt that no longer exists is dropped', () => {
  const p = { id: 'old', step: 1, seconds: 3, hints: 0, used: 0, total: 9 };
  expect(soundProgress(p, () => false)).toBeUndefined();
  expect(soundProgress(p, () => true)).toBe(p);
  expect(soundProgress(undefined, () => true)).toBeUndefined();
});

test('damaged records are refused', () => {
  expect(keptSchema.safeParse({ told: 'yes' }).success).toBe(false);
});
