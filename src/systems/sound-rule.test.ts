import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { SOUND_NAMES } from '../world/audio-library';
import { DEFAULT_AVATAR as AVATAR, parseSave } from './save';
import { SOUNDS } from './audio-events';

// The owner's rule (24 December 2026, docs/DECISIONS.md): no instrumental music
// in the game. Allowed are sounds of real things, single short clicks and
// knocks, voices and claps, and one plain duff. Whoever adds a sound writes it
// down here under what it is; a tune has no place in the list on purpose.

const ALLOWED: Record<string, RegExp> = {
  'steps and clothes': /^(step|run)-\w+$|^(cloth|jump|sit|stand|follow-step)$/,
  'doors, furniture, things':
    /^door-(open|close)$|^(page|book|keys|creak|chair|keyring|bin|rattle|breaker|sparks|shutter|reel|tray|cup|spoon|plates)$|^map-(open|close)$|^line-(rub|cut)$|^kite-flutter$|^power-(up|down)$/,
  'bells and whistles of real things': /^bell$|^whistle(-long)?$/,
  'the cue at the Masjid-side gate, which stays as it is': /^jummah$/,
  'weather, water, air':
    /^(air|leaves|rain|room-rain|thunder|fountain|jets|puddle)$/,
  'rooms and machines': /^(room|corridor|hush|fans|ceiling-fan|ac|sizzle)$/,
  'the street': /^(traffic|car|bike|rickshaw|horn)$|^moto-\w+$/,
  animals:
    /^(sparrow|myna|crow|bulbul|dove|kite|parakeet|flutter|crickets|cricket-near|meow|owl)$/,
  'people: voices, claps, coughs':
    /^(murmur|applause|whisper)$|^cough-(low|high)$|^call-(friend|deep|seller|high|you)$|^clap-(friend|other)$/,
  'games: balls, bats, wood, paper':
    /^bounce-\w+-\w+$|^ball-(kick|catch|bounce)$|^cricket-(bat|edge|stumps)$|^goal-(post|net)$|^basket-(rim|board|net)$|^(swing|racket-hit|shuttle-land|paddle-hit)$|^piece-(place|lift|slide|capture|topple)$|^token-(step|home)$|^dice-(shake|roll)$|^carrom-(flick|hit|cushion|pocket)$|^marker-(write|cap)$|^paper-(wet|crumple|hit|bin)$|^desk-slap$/,
  'the tea counter': /^tea-(pour|boil|flame|fry|bottle|coins|till)$/,
  'clicks and knocks':
    /^ui-(click|toggle|confirm|back|error)$|^phone-(open|close|message|tap|sizzle|miss|buzz)$|^talk-(open|next|close)$|^(notice|your-turn|go-tick)$/,
  'the duff':
    /^duff-win$|^(well-done|too-bad|checkpoint|go-start)$|^rhythm-(courtyard|long-way|lamps-on|at-the-gate)$/,
};

test('every sound is a real thing, a click or the duff', () => {
  const names = new Set([...SOUND_NAMES, ...Object.keys(SOUNDS)]);
  for (const name of names)
    expect(
      Object.values(ALLOWED).filter((r) => r.test(name)),
      `"${name}" is not in the list of allowed sounds. No music (see the top of this file).`,
    ).toHaveLength(1);
});

const filesIn = (dir: string, end: RegExp): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? filesIn(join(dir, e.name), end)
      : end.test(e.name)
        ? [join(dir, e.name).replaceAll('\\', '/')]
        : [],
  );
const code = filesIn('src', /\.tsx?$/).filter((f) => !/\.test\.ts$/.test(f));

describe('nothing in the game plays or offers music', () => {
  const WORDS =
    /\b(musi[ck]\w*|songs?|sings?|singing|melod\w+|chords?|lo-?fi|playlists?|jingles?|dhols?|dholak|tablas?|guitars?|pianos?|flutes?|violins?|sitars?|harmoniums?|qawwali\w*|concerts?|orchestra\w*|drum ?kits?|drummers?|midi|arpeggio\w*|♪)\b|[♪♫🎵🎶🎸🎹🥁🎤]/iu;
  /** Birds pay with songs, and a fridge knows none. */
  const FINE = [
    'My tenants pay with songs.',
    'I hum all day and I do not know a single song.',
  ];
  test('no text or name speaks of it', () => {
    const texts = [
      ...code,
      ...filesIn('src', /\.css$/),
      ...filesIn('data', /\.json$/),
      'index.html',
    ];
    const found = texts.flatMap((f) => {
      let text = readFileSync(f, 'utf8');
      for (const fine of FINE) text = text.replaceAll(fine, '');
      return text
        .split('\n')
        .filter((line) => line.length < 2000 && WORDS.test(line))
        .map((line) => `${f}: ${line.trim().slice(0, 120)}`);
    });
    expect(found).toEqual([]);
  });

  test('no notes are worked out, and tones are made in two known files only', () => {
    // 2 ** (n / 12) and 440 Hz are how notes of a scale are written.
    const NOTES =
      /(2\s*\*\*\s*\(|Math\.pow\(\s*2\s*,)[^;]{0,80}\/\s*12\b|\b440\s*\*/;
    const own = 'src/ui/phone/sound.ts src/mystery/sounds.ts'.split(' ');
    for (const f of code) {
      const text = readFileSync(f, 'utf8');
      expect(NOTES.test(text), `${f} works out notes`).toBe(false);
      expect(
        text.includes('createOscillator') && !own.includes(f),
        `${f} makes tones of its own`,
      ).toBe(false);
    }
  });

  test('only recordings of steps and voices are shipped', () => {
    const recordings = filesIn(
      'public',
      /\.(mp3|ogg|oga|opus|wav|m4a|aac|flac|mid|midi|webm|mp4)$/i,
    );
    for (const f of recordings)
      expect(f).toMatch(/^public\/audio\/(footsteps|voices)/);
  });
});

test('a save with music settings of another time still loads; they fall away', () => {
  const mix = { ambience: 0.5, effects: 0.6, ui: 0.7, footsteps: 0.8 };
  const save = {
    version: 2,
    profile: { rollNumber: '00L-0000', departmentId: 'cs', avatar: AVATAR },
    position: { x: 0, y: 0, z: 0, yaw: 0 },
    time: { day: 1, minutes: 600 },
    settings: { graphics: 'low', volume: 0.4, audio: mix },
    savedAt: '2026-12-20T10:00:00.000Z',
  };
  const old = {
    ...save.settings,
    music: 0.4,
    track: 'chai-at-four',
    audio: { ...mix, music: 0.3 },
  };
  expect(parseSave(JSON.stringify({ ...save, settings: old }))).toEqual({
    ok: true,
    save,
  });
});
