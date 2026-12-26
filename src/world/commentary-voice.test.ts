import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { savedStyle, STYLE_KEY } from '../minigames/sports/commentary-setup';
import { readKept, writeKept } from '../systems/keep';
import { z } from 'zod';
import type * as Voice from './commentary-voice';

// Which recordings a game has, which file is fetched, and what happens when it
// does not come. The sheet here is made up; the real files: futsal/commentary.test.ts.

const asked: string[] = [];
let broken = false;
/** Every sound that was started: the bytes of its line. */
const heard: number[] = [];

vi.mock('./packed', () => ({
  loadFile: (file: string) => {
    asked.push(file);
    return broken
      ? Promise.reject(new Error('no line'))
      : Promise.resolve(new ArrayBuffer(100));
  },
}));
vi.mock('./commentary-sheet.json', () => {
  const pack = (id: string, bytes: number) => ({
    file: `audio/commentary-${id}.bin`,
    cues: { 'goal-0': [0, bytes, 2] },
  });
  return {
    default: {
      'futsal-standard-en': pack('futsal-standard-en', 1),
      'futsal-standard-ur': pack('futsal-standard-ur', 2),
      'futsal-funky-en': pack('futsal-funky-en', 3),
      'futsal-funky-ur': pack('futsal-funky-ur', 4),
      // Only one language is ready.
      'cricket-standard-ur': pack('cricket-standard-ur', 5),
      'cricket-funky-en': pack('cricket-funky-en', 6),
      'cricket-funky-ur': pack('cricket-funky-ur', 7),
    },
  };
});
const node = () => ({
  gain: { value: 0, setTargetAtTime: () => undefined },
  connect: (to: unknown) => to,
  disconnect: () => undefined,
});
vi.mock('../state/audio-store', () => ({
  audioEngine: {
    running: true,
    port: () => ({}),
    ctx: {
      currentTime: 0,
      decodeAudioData: (data: ArrayBuffer) => Promise.resolve(data),
      createGain: node,
      createBufferSource: () => {
        const source = {
          ...node(),
          buffer: undefined as ArrayBuffer | undefined,
          start: () => heard.push(source.buffer!.byteLength),
          stop: () => undefined,
        };
        return source;
      },
    },
  },
}));

/** A new visit: nothing has been downloaded yet. */
let voice: typeof Voice;
const soon = () => new Promise((done) => setTimeout(done));
beforeEach(async () => {
  asked.length = heard.length = 0;
  broken = false;
  vi.resetModules();
  voice = await import('./commentary-voice');
});
afterEach(() => vi.unstubAllGlobals());

test('a style is offered only when the game has it in both languages', () => {
  expect(voice.stylesOf('futsal')).toEqual(['standard', 'funky']);
  expect(voice.stylesOf('cricket')).toEqual(['funky']);
});

test('what was chosen at one game waits there while another does not have it', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  // Nobody has chosen: the voices the players know.
  expect(savedStyle(['standard', 'funky'])).toBe('funky');
  writeKept(STYLE_KEY, 'standard');
  expect(savedStyle(['standard', 'funky'])).toBe('standard');
  expect(savedStyle(['funky'])).toBe('funky');
  expect(readKept(STYLE_KEY, z.string(), '')).toBe('standard');
  // An unknown one from an old version.
  writeKept(STYLE_KEY, 'calm');
  expect(savedStyle(['standard', 'funky'])).toBe('funky');
});

test('every style and language plays its own file, and only that is fetched', async () => {
  const v = new voice.CommentaryVoice('futsal', 'standard');
  await v.load('ur');
  expect(asked).toEqual(['audio/commentary-futsal-standard-ur.bin']);
  expect(v.say('ur', ['goal-0'])).toBeGreaterThan(2);
  await soon();
  expect(heard).toEqual([2]);
  // The other voices have not arrived: words only, never the wrong man.
  v.style = 'funky';
  expect(v.say('ur', ['goal-0'])).toBeUndefined();
  await soon();
  expect(heard).toEqual([2]);
  expect(v.say('ur', ['goal-0'])).toBeGreaterThan(2);
  await soon();
  expect(heard).toEqual([2, 4]);
});

test('a line still being unpacked is dropped when everybody is silenced', async () => {
  const v = new voice.CommentaryVoice('futsal', 'standard');
  await v.load('en');
  v.say('en', ['goal-0']);
  v.hush();
  await soon();
  expect(heard).toEqual([]);
});

test('voices that did not arrive are asked for again at the next line', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  broken = true;
  const v = new voice.CommentaryVoice('futsal', 'standard');
  await v.load('en');
  expect(warn).toHaveBeenCalledOnce();
  broken = false;
  expect(v.say('en', ['goal-0'])).toBeUndefined();
  await soon();
  expect(asked).toHaveLength(2);
  expect(v.say('en', ['goal-0'])).toBeGreaterThan(2);
  warn.mockRestore();
});

test('penalties after a draw have the voices of the match at once', async () => {
  await new voice.CommentaryVoice('futsal', 'standard').load('en');
  const penalties = new voice.CommentaryVoice('futsal', 'standard');
  expect(penalties.length('en', 'goal-0')).toBe(2);
  await penalties.load('en');
  expect(asked).toHaveLength(1);
});
