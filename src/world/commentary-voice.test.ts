import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { savedStyle, STYLE_KEY } from '../minigames/sports/commentary-setup';
import { readKept, writeKept } from '../systems/keep';
import { z } from 'zod';
import type * as Voice from './commentary-voice';

// Which recordings a game has, which file is fetched, and what happens when it
// does not come. The sheet here is made up; the real files: futsal/commentary.test.ts.

const asked: string[] = [];
/** Files that were given up. */
const stopped: string[] = [];
/** So many bytes of every file are here. */
let here = 100;
/** Every sound that was started: the bytes of its line. */
const heard: number[] = [];

// How a file arrives, is cut and goes on: voice-stream.test.ts.
vi.mock('./voice-stream', () => ({
  VoiceStream: class {
    readonly data = new Uint8Array(100);
    private on = false;
    constructor(private readonly file: string) {}
    has(end: number) {
      return here >= end;
    }
    start() {
      if (!this.on) asked.push(this.file);
      this.on = true;
    }
    stop() {
      if (this.on) stopped.push(this.file);
      this.on = false;
    }
  },
}));
vi.mock('./commentary-sheet.json', () => {
  const pack = (id: string, bytes: number) => ({
    file: `audio/commentary-${id}.bin`,
    cues: { 'goal-0': [0, bytes, 2], 'goal-1': [50, bytes, 3] },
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
const value = () => ({ value: 0, setTargetAtTime: () => undefined });
const node = () => ({
  gain: value(),
  frequency: value(),
  Q: value(),
  threshold: value(),
  knee: value(),
  ratio: value(),
  attack: value(),
  release: value(),
  delayTime: value(),
  connect: (to: unknown) => to,
  disconnect: () => undefined,
});
/** When the people beside the ground were asked to hush, and until when (s). */
const hushed: [number, number][] = [];
vi.mock('../state/audio-store', () => ({
  audioEngine: {
    running: true,
    port: () => ({}),
    speaking: (from: number, to: number) => hushed.push([from, to]),
    silent: () => undefined,
    ctx: {
      currentTime: 0,
      decodeAudioData: (data: ArrayBuffer) =>
        Promise.resolve(
          Object.assign(data, { getChannelData: () => new Float32Array(1) }),
        ),
      createGain: node,
      createBiquadFilter: node,
      createDynamicsCompressor: node,
      createDelay: node,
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
  asked.length = stopped.length = heard.length = hushed.length = 0;
  here = 100;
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

const file = (id: string) => `audio/commentary-${id}.bin`;

test('every style and language plays its own file, and only that is fetched', async () => {
  const v = new voice.CommentaryVoice('futsal', 'standard');
  v.want(['ur']);
  expect(asked).toEqual([file('futsal-standard-ur')]);
  expect(v.say('ur', ['goal-0'])).toBeGreaterThan(2);
  await soon();
  expect(heard).toEqual([2]);
  v.style = 'funky';
  v.want(['ur']);
  expect(v.say('ur', ['goal-0'])).toBeGreaterThan(2);
  await soon();
  expect(heard).toEqual([2, 4]);
  expect(asked).toEqual([file('futsal-standard-ur'), file('futsal-funky-ur')]);
});

test('what is not chosen any more is given up, and goes on when it is chosen again', () => {
  const v = new voice.CommentaryVoice('futsal', 'funky');
  v.want(['ur', 'en']);
  v.want(['en']);
  expect(stopped).toEqual([file('futsal-funky-ur')]);
  v.want([]);
  expect(stopped).toHaveLength(2);
  v.want(['en']);
  expect(asked).toEqual(
    ['futsal-funky-ur', 'futsal-funky-en', 'futsal-funky-en'].map(file),
  );
  // Another game: its voices, and nothing of the last one.
  new voice.CommentaryVoice('cricket', 'funky').want(['ur']);
  expect(stopped).toHaveLength(3);
  expect(asked.at(-1)).toBe(file('cricket-funky-ur'));
});

test('a line is spoken as soon as it has arrived; until then there are its words', async () => {
  here = 10;
  const v = new voice.CommentaryVoice('futsal', 'standard');
  v.want(['en']);
  expect(v.length('en', 'goal-0')).toBe(2);
  expect(v.length('en', 'goal-1')).toBeUndefined();
  expect(v.say('en', ['goal-1'])).toBeUndefined();
  expect(v.say('en', ['goal-0'])).toBeGreaterThan(2);
  here = 51;
  expect(v.say('en', ['goal-1'])).toBeGreaterThan(3);
  await soon();
  expect(heard).toEqual([1, 1]);
});

test('no sample of a voice comes over full scale before the limiter', () => {
  // Usual volume 0.8, desk 1.7. The highest peak in the recordings is 1.3.
  for (const peak of [0.2, 0.9, 1.05, 1.3, 2]) {
    const level = voice.levelFor(new Float32Array([0, -peak, 0.1]));
    expect(level).toBeLessThanOrEqual(0.65);
    expect(level * peak * 1.7 * 0.8).toBeLessThan(1);
  }
  // A usual line is not turned down any further.
  expect(voice.levelFor(new Float32Array([1]))).toBe(0.65);
});

test('a line still being unpacked is dropped when everybody is silenced', async () => {
  const v = new voice.CommentaryVoice('futsal', 'standard');
  v.want(['en']);
  v.say('en', ['goal-0']);
  v.hush();
  await soon();
  expect(heard).toEqual([]);
});

test('penalties after a draw have the voices of the match at once', () => {
  const match = new voice.CommentaryVoice('futsal', 'standard');
  match.want(['en']);
  const penalties = new voice.CommentaryVoice('futsal', 'standard');
  expect(penalties.length('en', 'goal-0')).toBe(2);
  penalties.want(['en']);
  expect(asked).toHaveLength(1);
  // The match is put away while they are being shot: that takes nothing from them.
  match.leave();
  expect(stopped).toEqual([]);
  penalties.leave();
  expect(stopped).toHaveLength(1);
});

test('the crowd hushes for a line, and no two pauses are alike', () => {
  const v = new voice.CommentaryVoice('futsal', 'standard');
  v.want(['en']);
  const long = [1, 2, 3, 4].map(() => v.say('en', ['goal-0'])!);
  expect(new Set(long).size).toBe(4);
  for (const seconds of long) {
    expect(seconds).toBeGreaterThan(2.05);
    expect(seconds).toBeLessThan(2.5);
  }
  expect(hushed).toHaveLength(4);
  expect(hushed[0]![1] - hushed[0]![0]).toBeCloseTo(2.04);
});
