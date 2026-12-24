import { expect, test } from 'vitest';
import { develop } from '../group-photo/develop';
import {
  choicesOf,
  cleanLine,
  DEFAULT_CHOICES,
  LINE_LENGTH,
} from './photo-choices';
import type { PhotoChoices } from './photo-choices';
import { DEFAULT_AVATAR, parseSave } from './save';

const mine: PhotoChoices = {
  pose: 'own',
  poses: { burhan: 'thumbs', player: 'heart' },
  away: ['zohaib'],
  spot: 'left',
  look: 'old',
  frame: 'blue',
  line: 'Batch 23 – last week',
  date: false,
};
const save = (groupPhoto?: unknown) =>
  JSON.stringify({
    version: 2,
    profile: {
      rollNumber: '00L-0000',
      departmentId: 'cs',
      avatar: DEFAULT_AVATAR,
    },
    position: { x: 0, y: 0, z: 0, yaw: 0 },
    time: { day: 1, minutes: 600 },
    settings: { graphics: 'low', volume: 0.4, groupPhoto },
    savedAt: '2026-12-20T10:00:00.000Z',
  });
const loaded = (text: string) => {
  const result = parseSave(text);
  if (!result.ok) throw new Error(result.error);
  return result.save.settings.groupPhoto;
};

test('choices are kept with a save; saves without them or with broken ones load', () => {
  expect(loaded(save({ ...mine, line: 'Batch 23' }))).toEqual({
    ...mine,
    line: 'Batch 23',
  });
  expect(loaded(save())).toBeUndefined();
  expect(loaded(save({ pose: 'backflip' }))).toBeUndefined();
  expect(loaded(save('nothing'))).toBeUndefined();
});

test('what cannot be read becomes the usual', () => {
  expect(choicesOf(undefined)).toEqual(DEFAULT_CHOICES);
  expect(choicesOf({ ...mine, look: 'cartoon' })).toEqual(DEFAULT_CHOICES);
  expect(choicesOf({ ...mine, line: '<b>x</b>' }).line).toBe('bxb');
});

test('the own line: letters of every language, short, nothing that hides or breaks', () => {
  expect(cleanLine('Batch 23, FAST Lahore!')).toBe('Batch 23, FAST Lahore!');
  expect(cleanLine('میرے دوست')).toBe('میرے دوست');
  expect(cleanLine('<script>"a";{}\\/</script>')).toBe('scriptascript');
  expect(cleanLine('a\u202eb\u200bc\u0000\n😀')).toBe('abc');
  expect(cleanLine('  two   spaces ')).toBe('two spaces ');
  expect([...cleanLine('x'.repeat(200))]).toHaveLength(LINE_LENGTH);
});

test('a look colours every point alike and leaves shapes alone', () => {
  const picture = () =>
    new Uint8ClampedArray([200, 120, 80, 255, 200, 120, 80, 255]);
  const after = (look: PhotoChoices['look']) => {
    const data = picture();
    develop(data, 2, 1, look);
    return [...data];
  };
  expect(after('natural')).toEqual([...picture()]);
  for (const look of ['warm', 'mono', 'old'] as const) {
    const [r, g, b, a, ...next] = after(look);
    expect(a).toBe(255);
    expect(next).toEqual([r, g, b, a]);
    expect(r! >= g! && g! >= b!).toBe(true);
  }
  const [r, g, b] = after('mono');
  expect([g, b]).toEqual([r, r]);
});
