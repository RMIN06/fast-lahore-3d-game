import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import {
  ambienceMix,
  busGain,
  cuesBetween,
  daylight,
  footstepSurface,
} from './audio';
import { sunTimes } from './time';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const outdoors = { indoors: false, areaKind: 'lawn', areaSurface: 'grass' };

test('ambience changes with time: birds by day, crickets at night', () => {
  const noon = ambienceMix(outdoors, 0, 12 * 60);
  const night = ambienceMix(outdoors, 0, 23 * 60);
  expect(noon.birds).toBeGreaterThan(0.4);
  expect(noon.crickets).toBe(0);
  expect(night.birds).toBe(0);
  expect(night.crickets).toBeGreaterThan(0.4);
  expect(daylight(sunTimes().rise)).toBeCloseTo(0.5);
});

test('ambience changes with place: cafe chatter, library hush, courts, the Highway', () => {
  const cafe = ambienceMix({ indoors: true, roomKind: 'cafe' }, 0, 12 * 60);
  const library = ambienceMix(
    { indoors: true, roomKind: 'library' },
    0,
    12 * 60,
  );
  const court = ambienceMix(
    { indoors: false, areaKind: 'court', areaSurface: 'concrete' },
    0,
    11 * 60,
  );
  const highway = ambienceMix(
    { indoors: false, areaKind: 'path', areaSurface: 'paving' },
    0,
    11 * 60,
  );
  expect(cafe.chatter).toBeGreaterThan(0.6);
  expect(library.hush).toBeGreaterThan(0.4);
  expect(library.chatter).toBe(0);
  expect(court.court).toBeGreaterThan(0.4);
  expect(highway.traffic).toBeGreaterThan(
    ambienceMix(outdoors, 0, 11 * 60).traffic,
  );
  // Sunday: the campus is quiet.
  expect(
    ambienceMix({ indoors: true, roomKind: 'cafe' }, 6, 12 * 60).chatter,
  ).toBeLessThan(0.3);
});

test('footsteps by surface', () => {
  expect(footstepSurface(outdoors)).toBe('grass');
  expect(footstepSurface({ indoors: false, areaSurface: 'paving' })).toBe(
    'paving',
  );
  expect(footstepSurface({ indoors: false, areaSurface: 'asphalt' })).toBe(
    'asphalt',
  );
  expect(footstepSurface({ indoors: true, roomKind: 'classroom' })).toBe(
    'tile',
  );
  expect(footstepSurface({ indoors: true, roomKind: 'library' })).toBe(
    'carpet',
  );
  expect(footstepSurface({ indoors: true, onStairs: true })).toBe('stairs');
});

test('the Jummah cue fires when the Masjid-side gate opens (Fridays, from data)', () => {
  const fri = 4;
  expect(
    cuesBetween(
      campus,
      { day: fri, minutes: 12 * 60 + 44.5 },
      { day: fri, minutes: 12 * 60 + 45.2 },
    ),
  ).toContainEqual({
    cue: 'jummah',
    at: 12 * 60 + 45.2,
    gateId: 'G-MASJID',
  });
  // Not on Thursdays, not when already open, not across a time jump.
  expect(
    cuesBetween(
      campus,
      { day: 3, minutes: 12 * 60 + 44.5 },
      { day: 3, minutes: 12 * 60 + 45.2 },
    ).some((c) => c.cue === 'jummah'),
  ).toBe(false);
  expect(
    cuesBetween(
      campus,
      { day: fri, minutes: 13 * 60 },
      { day: fri, minutes: 13 * 60 + 1 },
    ),
  ).toEqual([]);
  expect(
    cuesBetween(
      campus,
      { day: fri, minutes: 9 * 60 },
      { day: fri, minutes: 13 * 60 },
    ),
  ).toEqual([]);
});

test('class bells at slot starts on teaching days only', () => {
  expect(
    cuesBetween(
      campus,
      { day: 0, minutes: 8 * 60 + 29.6 },
      { day: 0, minutes: 8 * 60 + 30.1 },
    ),
  ).toEqual([{ cue: 'bell', at: 8 * 60 + 30 }]);
  expect(
    cuesBetween(
      campus,
      { day: 6, minutes: 8 * 60 + 29.6 },
      { day: 6, minutes: 8 * 60 + 30.1 },
    ),
  ).toEqual([]);
});

test('mixer buses multiply and clamp', () => {
  expect(busGain(0.5, 0.5)).toBe(0.25);
  expect(busGain(2, 1)).toBe(1);
});

test('audio payload: footsteps and salams (300 KB); the commentary of cricket comes only with a match (6 MB for each game and style)', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
    );
  const all = walk('public').filter((f) =>
    /\.(mp3|ogg|wav|m4a|aac|flac|opus|webm)$|commentary-/i.test(f),
  );
  const size = (files: string[]) =>
    files.reduce((sum, f) => sum + statSync(f).size, 0);
  const spoken = all.filter((f) => f.includes('commentary-'));
  /** The people who ring the campus radio: only with that game. */
  const callers = all.filter((f) =>
    f.startsWith(join('public', 'audio', 'radio')),
  );
  expect(size(callers)).toBeLessThan(1.5 * 1024 * 1024);
  const audio = all.filter((f) => !spoken.includes(f) && !callers.includes(f));
  expect(size(audio)).toBeLessThan(300 * 1024);
  const sets = new Set(spoken.map((f) => f.replace(/-(en|ur)\.bin$/, '')));
  expect(sets).toContain(join('public', 'audio', 'commentary-cricket-funky'));
  for (const set of sets) {
    const both = ['en', 'ur'].map((t) => `${set}-${t}.bin`);
    expect(spoken).toEqual(expect.arrayContaining(both));
    expect(size(both)).toBeLessThan(6 * 1024 * 1024);
  }
  // Everything else is synthesised at runtime.
  expect(audio).toEqual([
    join('public', 'audio', 'footsteps.mp3'),
    join('public', 'audio', 'voices.mp3'),
  ]);
});
