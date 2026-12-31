import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { SOUNDS as MYSTERY } from '../mystery/sounds';
import type { Sound } from '../mystery/sounds';
import { buf, high, strike } from '../world/audio-dsp';
import type { Buf } from '../world/audio-dsp';
import { recipeOf, render, SOUND_NAMES } from '../world/audio-library';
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
  'weather, water, air':
    /^(air|leaves|rain|room-rain|thunder|fountain|jets|puddle)$/,
  'rain, an umbrella and wet cars': /^fx-rain-\w+$/,
  'rooms and machines': /^(room|corridor|hush|fans|ceiling-fan|ac|sizzle)$/,
  'the street': /^(traffic|car|bike|rickshaw|horn)$|^moto-\w+$/,
  animals:
    /^((sparrow|myna|crow|bulbul|dove|parakeet)(-[23])?|flutter|crickets|cricket-near|kite|meow|owl)$/,
  'people: voices, claps, coughs':
    /^(murmur|applause|whisper)$|^crowd-(hum|roar|ooh)$|^cricket-appeal$|^cough-(low|high)$|^call-(friend|deep|seller|high|you)$|^clap-(friend|other)$/,
  'games: balls, bats, wood, paper':
    /^bounce-\w+-\w+$|^ball-(kick|catch|bounce)$|^cricket-(bat|edge|stumps)$|^goal-(post|net)$|^basket-(rim|board|net)$|^(swing|racket-hit|shuttle-land|paddle-hit)$|^piece-(place|lift|slide|capture|topple)$|^carrom-(flick|hit|cushion|pocket|place)$|^marker-(write|cap)$|^paper-(wet|crumple|hit|bin)$|^desk-slap$/,
  'the tea counter':
    /^tea-(pour|boil|flame|fry|bottle|coins|till)$|^(sip|blow)$/,
  'clicks and knocks':
    /^ui-(click|toggle|confirm|back|error)$|^phone-(open|close|message|tap|sizzle|miss|buzz)$|^talk-(open|next|close)$|^(notice|your-turn|go-tick)$/,
  "the heart in one's ears": /^fx-heart-beat$/,
  'the class in close-up: throats, breath, a room that hums, chalk, paper, a floor':
    /^fx-class-(mumble|name|here|present|oye|side)-(low|high)$|^fx-class-(giggle|laughter|snore|breath-in|breath-out|pant|tense|tick|remote|creak|clap|chalk|chalk-throw|stand|ovation|slip|fall|papers|bump|skid|closing|bang|tickoff|gasp)$/,
  'campus radio: seven silly buttons, a telephone, a lamp, throats':
    /^fx-radio-(buzzer|crowd|donkey|horn|thunder|applause|cricket|giggle|gasp|ring|pickup|hangup|lamp|flip|button|howl|tape|low|high|line)$/,
  'society week: paper, wind, water, a frog, a hall of people, and the duff':
    /^fx-societyweek-(crease|sheet|throw|wind|land|tape|fry|dum|tak|wah|mutter|word|ball|bonk|shoe|blow|inhale|water|frog|plop|splash|bump|gurgle|whistle)$/,
  'rumours and farewell: laughing people, whispers, powder, eggs, an old bus':
    /^fx-(laughs|rumours|farewell)-\w+$/,
  'the torn photo: paper, leaves, dust, books, tape, a lock':
    /^fx-mystery-(flutter|catch|develop|leaves|wipe|lift|book|drag|tape|press|tooth|bolt|lid|spring|wings|turn|tick|glitter|pocket)$/,
  'the remade games: tools, engines, stones, glass, doors, paper, night animals':
    /^fx-(bike|bomb|caught|demo|drive|exam|lab|laugh|night|paper|quiz|ui)-[\w-]+$/,
  'driving into things: leaves and twigs, panes of glass':
    /^fx-(bush|shatter)-[\w-]+$/,
  'two students push each other: cloth, a dull hit, a breath, a shoe':
    /^fx-fight-(cloth|tup|thud|breath|shoe)$/,
  'an accident: a dull hit, a fall, one breath':
    /^fx-accident-(hit|thud|breath)$/,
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
  // Read in small letters; the flags i and u together make this test slow.
  const WORDS =
      /\b(?:musi[ck]\w*|songs?|sings?|singing|melod\w+|chords?|lo-?fi|playlists?|jingles?|dhols?|dholak|tablas?|guitars?|pianos?|flutes?|violins?|sitars?|harmoniums?|qawwali\w*|(?<!fine-)tun(?:es?|ed|ing)|whistled|concerts?|orchestra\w*|drum ?kits?|drummers?|midi|arpeggio\w*)\b/,
    SIGNS = /[♪♫🎵🎶🎸🎹🥁🎤]/u;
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
      const speaks = (part: string) =>
        WORDS.test(part.toLowerCase()) || SIGNS.test(part);
      if (!speaks(text)) return [];
      return text
        .split('\n')
        .filter(speaks)
        .map((line) => `${f}: ${line.trim().slice(0, 120)}`);
    });
    expect(found).toEqual([]);
  }, 90_000);

  test('no notes are worked out, and tones are made in three known files only', () => {
    // 2 ** (n / 12) and 440 Hz are how notes of a scale are written.
    const NOTES =
      /(2\s*\*\*\s*\(|Math\.pow\(\s*2\s*,)[^;]{0,80}\/\s*12\b|\b440\s*\*/;
    // The third one: friends laughing in the garden, a throat and no notes.
    const own =
      'src/ui/phone/sound.ts src/mystery/sounds.ts src/group-photo/sounds.ts'.split(
        ' ',
      );
    for (const f of code) {
      const text = readFileSync(f, 'utf8');
      expect(NOTES.test(text), `${f} works out notes`).toBe(false);
      expect(
        text.includes('createOscillator') && !own.includes(f),
        `${f} makes tones of its own`,
      ).toBe(false);
    }
  });

  test('no list of numbers in the sound code is a row of notes', () => {
    /** In tune with a piano within a tenth of a semitone. */
    const note = (hz: number) => {
      const n = 12 * Math.log2(hz / 440);
      return hz >= 110 && hz <= 2100 && Math.abs(n - Math.round(n)) < 0.1;
    };
    const rows = (text: string) =>
      [...text.matchAll(/\[((?:\s*\d+(?:\.\d+)?\s*,?)+)\]/g)]
        .map((m) => m[1]!.split(',').map(Number).filter(Boolean))
        .filter((row) => row.length > 2 && row.every(note));
    // The chime that was here, and a fanfare: both would be found.
    expect(rows('[392, 330, 294].forEach(')).toHaveLength(1);
    expect(rows('[523.3, 659.3, 784, 1046.5]')).toHaveLength(1);
    const sound = code.filter((f) => /audio|sound|duff|loop-player/.test(f));
    expect(sound.length).toBeGreaterThan(10);
    for (const f of sound) expect(rows(readFileSync(f, 'utf8')), f).toEqual([]);
  });

  test('files that a player opens hold only steps and voices', () => {
    const recordings = filesIn(
      'public',
      /\.(mp3|ogg|oga|opus|wav|m4a|aac|flac|mid|midi|webm|mp4)$/i,
    );
    for (const f of recordings)
      expect(f).toMatch(/^public\/audio\/(footsteps|voices|radio)/);
  });

  test('recorded sounds are noises: none is named like a piece to listen to', () => {
    for (const f of filesIn('public', /\.bin$/i).filter((f) =>
      f.includes('/audio/'),
    ))
      expect(f).toMatch(/^public\/audio\/(commentary-|sfx-|intro-voices)/);
    const titles = readFileSync('scripts/sfx-credits.json', 'utf8');
    expect(WORDS.test(titles.toLowerCase())).toBe(false);
  });
});

describe('clicks, knocks and the duff hold no notes', () => {
  const RATE = 12_000;
  /**
   * The longest time (s) a sound keeps one steady pitch above the skin of the
   * duff: about nothing for a click, a knock or a stroke, long for a note.
   */
  const rings = (x: Buf): number => {
    // Twice, so that the deep skin (94 to 250 Hz) is really gone.
    const y = high(high(x.slice(), RATE, 420, 0.7), RATE, 420, 0.7);
    const size = RATE * 0.05,
      hop = RATE * 0.0125;
    const power = (from: number, lag: number) => {
      let sum = 0;
      for (let i = 0; i < size; i += 1)
        sum += y[from + i]! * y[from + i + lag]!;
      return sum;
    };
    const top = Math.max(
      ...Array.from({ length: Math.floor(y.length / hop) }, (_, k) =>
        k * hop + size < y.length ? power(k * hop, 0) : 0,
      ),
    );
    let run = 0,
      best = 0;
    // Lags of 8 to 14 ms: a hiss has forgotten itself by then, a note has not.
    const from = Math.round(RATE * 0.008),
      to = Math.round(RATE * 0.014);
    for (let at = 0; at + size + to < y.length; at += hop) {
      const here = power(at, 0);
      let alike = 0;
      if (here > top * 0.003)
        for (let lag = from; lag <= to; lag += 1)
          alike = Math.max(
            alike,
            power(at, lag) / Math.sqrt(here * power(at + lag, 0)),
          );
      run = alike > 0.93 ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best * 0.0125;
  };
  const LONGEST = 0.1,
    NOTE = 0.15;

  test('the measure finds notes: the old fanfare, a flute, a bell tune', () => {
    const tune = (notes: readonly number[], t60: number) => {
      const out = buf(RATE * 2);
      notes.forEach((f, i) =>
        strike(out, RATE, 0.01 + i * 0.15, [[f, 1, t60]], 0.8, 0.004),
      );
      return out;
    };
    expect(rings(tune([523.3, 659.3, 784, 1046.5], 0.5))).toBeGreaterThan(NOTE);
    expect(rings(tune([587.3, 880], 0.4))).toBeGreaterThan(NOTE);
    expect(rings(tune([1318.5], 0.4))).toBeGreaterThan(NOTE);
  });

  const plain = SOUND_NAMES.filter(
    (name) =>
      (ALLOWED['clicks and knocks']!.test(name) ||
        ALLOWED['the duff']!.test(name)) &&
      name !== 'phone-buzz', // a motor, one low hum
  );
  test.each(plain)('%s', (name) => {
    const { takes, half } = recipeOf(name)!;
    for (let take = 0; take < takes; take += 1)
      for (const x of render(name, take, half ? RATE * 2 : RATE).channels)
        expect(rings(x)).toBeLessThan(LONGEST);
  });

  test("the mystery's own sounds: a known list, never two notes", () => {
    expect(Object.keys(MYSTERY).sort()).toEqual(
      'buzz found glint item mew purr shutter write wrong'.split(' ').sort(),
    );
    for (const [id, sound] of Object.entries<Sound>(MYSTERY)) {
      const steady = (sound.notes ?? []).filter((n) => !n.to && n.f > 250);
      expect(steady.length, id).toBeLessThan(2);
    }
  });

  test('the games on the phone have one tone only, a dull thud', () => {
    const text = readFileSync('src/ui/phone/sound.ts', 'utf8');
    expect(text.match(/createOscillator/g)).toHaveLength(1);
    expect(text).toContain('osc.frequency.setValueAtTime(150, t)');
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
