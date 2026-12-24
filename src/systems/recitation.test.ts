import { beforeEach, expect, test } from 'vitest';
import { Recitation, RECITATION_ON } from './recitation';
import type { Heard, Sound } from './recitation';

class FakeSound implements Sound {
  src = '';
  volume = 1;
  preload = '';
  currentTime = 0;
  playing = false;
  private listeners: Partial<Record<string, () => void>> = {};
  play = async () => {
    this.playing = true;
  };
  pause = () => {
    this.playing = false;
  };
  addEventListener = (type: string, listener: () => void) => {
    this.listeners[type] = listener;
  };
  removeAttribute = () => {
    this.src = '';
  };
  load = () => undefined;
  tell(type: 'ended' | 'error') {
    this.playing = false;
    this.listeners[type]?.();
  }
}
let sounds: FakeSound[], heard: Heard | undefined, player: Recitation;
const playing = () => sounds.filter((s) => s.playing).map((s) => s.src);

beforeEach(() => {
  sounds = [];
  heard = undefined;
  player = new Recitation(
    () => {
      const sound = new FakeSound();
      sounds.push(sound);
      return sound;
    },
    (h) => (heard = h),
  );
});

test('the player stays off until the permission is there', () => {
  // Change this together with the note in recitation.ts, once a yes is written down.
  expect(RECITATION_ON).toBe(false);
});

test('ayah after ayah, the next one loaded ahead, then silence', () => {
  player.start(103, ['a', 'b', 'c']);
  expect(playing()).toEqual(['a']);
  expect(sounds.map((s) => s.src)).toEqual(['a', 'b']);
  sounds[0]!.tell('ended');
  expect(playing()).toEqual(['b']);
  expect(heard).toMatchObject({ surah: 103, ayah: 2, on: true });
  sounds[1]!.tell('ended');
  expect(playing()).toEqual(['c']);
  sounds[0]!.tell('ended');
  expect(playing()).toEqual([]);
  expect(heard).toBeUndefined();
});

test('waits in a game and a washroom and goes on by itself after both', () => {
  player.start(103, ['a', 'b']);
  player.hold('game', true);
  player.hold('washroom', true);
  expect(playing()).toEqual([]);
  expect(heard).toMatchObject({ on: true, held: true });
  player.hold('game', false);
  expect(playing()).toEqual([]);
  player.hold('washroom', false);
  expect(playing()).toEqual(['a']);
});

test('what was paused by hand stays paused after a game', () => {
  player.start(103, ['a']);
  player.toggle();
  player.hold('game', true);
  player.hold('game', false);
  expect(playing()).toEqual([]);
  player.toggle();
  expect(playing()).toEqual(['a']);
});

test('started inside a washroom it waits', () => {
  player.hold('washroom', true);
  player.start(103, ['a']);
  expect(playing()).toEqual([]);
});

test('a broken recording says so and can be tried again', () => {
  player.start(103, ['a', 'b'], 2);
  expect(playing()).toEqual(['b']);
  const broken = sounds.find((s) => s.src === 'b')!;
  broken.tell('error');
  expect(heard).toMatchObject({ on: false, failed: true, ayah: 2 });
  player.toggle();
  expect(playing()).toEqual(['b']);
  expect(heard).toMatchObject({ on: true, failed: false });
});
