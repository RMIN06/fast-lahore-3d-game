import { expect, test } from 'vitest';
import {
  firstGame,
  isLearning,
  chooseGuide,
  HINTS,
  nameOf,
  nextStep,
  STEPS,
} from './first-steps';
import type { Seen, Step } from './first-steps';

const NOTHING: Seen = {
  walked: 0,
  turned: 0,
  talked: false,
  played: false,
  phone: false,
};
const seen = (part: Partial<Seen>): Seen => ({ ...NOTHING, ...part });

test('one step after the other', () => {
  expect(nextStep('walk', NOTHING)).toBe('walk');
  expect(nextStep('walk', seen({ walked: 4 }))).toBe('walk');
  expect(nextStep('walk', seen({ turned: 1 }))).toBe('walk');
  expect(nextStep('walk', seen({ walked: 4, turned: 1 }))).toBe('meet');
  // The first student may stand straight ahead.
  expect(nextStep('walk', seen({ walked: 9 }))).toBe('meet');
  expect(nextStep('meet', seen({ walked: 90, turned: 9 }))).toBe('meet');
  expect(nextStep('meet', seen({ talked: true }))).toBe('play');
  expect(nextStep('play', seen({ talked: true }))).toBe('play');
  expect(nextStep('play', seen({ talked: true, played: true }))).toBe('phone');
  expect(nextStep('phone', seen({ talked: true, played: true }))).toBe('phone');
  expect(nextStep('phone', seen({ played: true, phone: true }))).toBe('done');
});

test('somebody who meets the student at once skips the walking lesson', () => {
  expect(nextStep('walk', seen({ talked: true }))).toBe('play');
});

test('another game or the phone takes the goal away, whatever the step', () => {
  for (const step of STEPS) {
    expect(nextStep(step, seen({ phone: true }))).toBe('done');
    expect(nextStep(step, seen({ phone: true, played: true }))).toBe('done');
  }
  for (const step of ['walk', 'meet', 'play', 'phone'] as const)
    expect(nextStep(step, seen({ played: true }))).toBe('phone');
});

test('a returning player is done, and stays so', () => {
  const all = seen({ walked: 50, turned: 9, talked: true, played: true });
  expect(nextStep('done', all)).toBe('done');
  expect(nextStep('done', NOTHING)).toBe('done');
});

const person = (
  id: string,
  x: number,
  { woman = false, standing = true, z = 0 } = {},
) => ({ id, x, z, woman, standing });
const ME = { x: 0, z: 0 };

test('the guide: the nearest of the same gender, who stands, 4 to 30 m away', () => {
  const people = [
    person('too near', 3),
    person('walks', 5, { standing: false }),
    person('woman', 6, { woman: true }),
    person('far', 20),
    person('stands', 9),
    person('too far', 31),
  ];
  expect(chooseGuide(people, ME, false)).toBe('stands');
  expect(chooseGuide(people, ME, true)).toBe('woman');
});

test('nobody stands: the nearest who walks; and somebody else when they are gone', () => {
  const people = [
    person('b', 12, { standing: false }),
    person('a', 8, { standing: false }),
    person('w', 5, { woman: true }),
  ];
  expect(chooseGuide(people, ME, false)).toBe('a');
  expect(chooseGuide(people.slice(0, 1), ME, false)).toBe('b');
  expect(chooseGuide(people.slice(2), ME, false)).toBeUndefined();
  expect(chooseGuide([], ME, true)).toBeUndefined();
});

test('each hint has few keys, and no fight among them', () => {
  const keys = (step: Step) => HINTS[step].map(([k]) => k).join(' ');
  expect(keys('walk')).toBe('W A S D Mouse Shift');
  expect(keys('meet')).toBe('E');
  expect(keys('play')).toBe('Y');
  expect(keys('phone')).toBe('P M Esc');
  expect(HINTS.done).toEqual([]);
});

test('the same student always has the same name', () => {
  expect(nameOf('student-7', false)).toBe(nameOf('student-7', false));
  expect(nameOf('student-7', true)).not.toBe(nameOf('student-7', false));
});

test('men are asked to a game of men, women to one against a woman', () => {
  expect(firstGame(false).id).toBe('streetcricket');
  expect(firstGame(true).id).toBe('armwrestling');
});

test('others greet and ask again once the first game is behind the player', () => {
  expect(STEPS.filter(isLearning)).toEqual(['walk', 'meet', 'play']);
});
