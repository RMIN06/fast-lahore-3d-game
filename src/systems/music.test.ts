import { expect, test } from 'vitest';
import { BARS, compose, lengthOf, TRACKS } from './lofi';
import {
  DUCKED,
  duckMusic,
  heldBy,
  holdMusic,
  musicLevel,
  onMusicLevel,
  onStopMusic,
  stopMusic,
} from './music-control';

test('every piece is whole: inside its length, in range, always the same', () => {
  for (const t of TRACKS) {
    for (const line of [t.kick, t.snare, t.hat]) expect(line).toHaveLength(16);
    expect(BARS % t.chords.length).toBe(0);
    const notes = compose(t);
    expect(notes).toEqual(compose(t));
    expect(notes.length).toBeGreaterThan(120);
    const long = lengthOf(t);
    expect(long).toBeGreaterThan(40);
    for (const n of notes) {
      expect(n.at).toBeGreaterThanOrEqual(0);
      expect(n.at).toBeLessThan(long);
      expect(n.force).toBeGreaterThan(0);
      expect(n.force).toBeLessThanOrEqual(1);
      if (n.voice === 'lead') expect(n.pitch).toBeLessThan(97);
      if (n.voice === 'bass') expect(n.pitch).toBeGreaterThan(23);
    }
    expect(notes.some((n) => n.voice === 'lead')).toBe(true);
  }
});

test('softer for a talk, silent when held, and back again', () => {
  let changes = 0;
  const off = onMusicLevel(() => (changes += 1));
  const talk = duckMusic('dialogue');
  expect(musicLevel()).toBe(DUCKED);
  const quran = holdMusic('quran'),
    again = holdMusic('quran');
  expect(musicLevel()).toBe(0);
  expect(heldBy()).toBe('quran');
  quran();
  quran(); // releasing twice counts once
  expect(musicLevel()).toBe(0);
  again();
  expect(musicLevel()).toBe(DUCKED);
  talk();
  expect(musicLevel()).toBe(1);
  expect(changes).toBe(6);
  off();
});

test('stop reaches the player', () => {
  let stopped = 0;
  const off = onStopMusic(() => (stopped += 1));
  stopMusic();
  off();
  stopMusic();
  expect(stopped).toBe(1);
});
