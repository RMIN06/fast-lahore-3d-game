import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { stripNotes } from '../../scripts/strip-notes';
import { loadCampus } from './campus-loader';

const read = (file: string) => readFileSync(file, 'utf8');

test('notes lose their text and stay filled; everything else stays as it is', () => {
  const data = {
    note: 'owner photo gate-front-1',
    size: [1.5, 0, -2],
    list: [
      { source: 'photo', name: 'Note board', lamps_note: 'seen at night' },
    ],
    grilleNote: 'photo',
    mapNotes: { benches: 'on the lawns' },
    notes: null,
  };
  const left = 'Left out of the build.';
  expect(JSON.parse(stripNotes(JSON.stringify(data)))).toEqual({
    ...data,
    note: left,
    list: [{ source: left, name: 'Note board', lamps_note: left }],
    grilleNote: left,
  });
});

test('no private photo is named in the data as it is built', () => {
  const files = readdirSync('data', { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.json'))
    .map((f) => `data/${f}`);
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) {
    // The student map is the one reference that ships with the project.
    const built = stripNotes(read(file)).replaceAll(
      'reference/maps/student-map.png',
      '',
    );
    // People talk in these: friends ask for a photo, a torn one is looked for,
    // somebody was filmed with a samosa. There it is a word of the game.
    const said =
      /^data\/(group-photo|mystery[\\/]story|stories[\\/]\w+)\.json$/.test(
        file,
      );
    // Prints the words around the find: put them under a key that ends in `note`.
    expect(
      built.match(
        said
          ? /.{0,40}(\bowner\b|reference\/).{0,40}/i
          : /.{0,40}(\bowner\b|\bphotos?\b|\bvideos?\b|reference\/).{0,40}/i,
      ),
      file,
    ).toBeNull();
  }
});

test('the campus loads the same without its notes', () => {
  const text = read('data/campus.json');
  const plain = loadCampus(JSON.parse(text), { mode: 'site-plan' });
  const built = loadCampus(JSON.parse(stripNotes(text)), { mode: 'site-plan' });
  expect(built.warnings).toEqual(plain.warnings);
  expect(built.campus.buildings.length).toBe(plain.campus.buildings.length);
});
