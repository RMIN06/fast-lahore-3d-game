import { expect, test } from 'vitest';
import type { FutsalEvent, Who } from '../minigames/futsal/events';
import type { SoundId } from '../systems/audio-events';
import { Stands } from './audio-stands';

const heard: [SoundId, number][] = [];
const stands = (loud = 1) => {
  heard.length = 0;
  return new Stands(
    () => loud,
    (id, o) => heard.push([id, o.strength]),
  );
};
const who = (team: 0 | 1): Who => ({
  name: '',
  team,
  you: false,
  keeper: false,
});
const goal = (team: 0 | 1): FutsalEvent => ({
  type: 'goal',
  team,
  own: false,
  score: [1, 0],
});
const of = (id: SoundId) => heard.find(([n]) => n === id)?.[1] ?? 0;

test('they shout for a goal of the home side, and groan at one of the others', () => {
  stands().hear(goal(0));
  const ours = of('crowd-roar');
  expect(of('crowd-ooh')).toBe(0);
  stands().hear(goal(1));
  expect(of('crowd-ooh')).toBeGreaterThan(of('crowd-roar'));
  expect(of('crowd-roar')).toBeLessThan(ours);
});

test('the post is worse than a ball that goes wide', () => {
  stands().hear({ type: 'miss', by: who(0), way: 'post' });
  const post = of('crowd-ooh');
  stands().hear({ type: 'miss', by: who(0), way: 'wide' });
  expect(of('crowd-ooh')).toBeLessThan(post);
  stands().hear({ type: 'save', by: who(1), how: 'catch' });
  expect(of('crowd-ooh')).toBe(0);
});

test('they talk all the time, louder after a chance, and calm down again', () => {
  const s = stands();
  for (let t = 0; t < 20; t += 0.1) s.update(0.1, true);
  expect(heard.length).toBeGreaterThanOrEqual(5);
  const calm = heard.at(-1)![1];
  s.hear({ type: 'miss', by: who(0), way: 'post' });
  s.hear(goal(0));
  heard.length = 0;
  for (let t = 0; t < 4; t += 0.1) s.update(0.1, true);
  expect(of('crowd-hum')).toBeGreaterThan(calm);
  for (let t = 0; t < 30; t += 0.1) s.update(0.1, true);
  expect(heard.at(-1)![1]).toBeCloseTo(calm);
});

test('nothing is louder than they may be', () => {
  const s = stands(0.3);
  s.hear(goal(0));
  s.update(1, true);
  for (const [, strength] of heard) expect(strength).toBeLessThanOrEqual(0.3);
});
