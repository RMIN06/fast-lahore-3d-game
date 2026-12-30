import { readFileSync, writeFileSync } from 'node:fs';

// Writes public/licences.txt: the licences of the libraries and of the recorded
// sounds that players download with the game. Run after a change of either.

interface Library {
  /** Its folder in node_modules. */
  at: string;
  /** Where its licence stands in node_modules, when it is not in LICENSE. */
  file?: string;
  /** Takes the licence out of that file. */
  pick?: (text: string) => string;
  note?: string;
}

/** Found by following the imports from src/. The build leaves out the rest of drei and three-stdlib with what only they need. */
const LIBRARIES: Library[] = [
  { at: 'three' },
  {
    at: '@react-three/fiber',
    file: 'its-fine/LICENSE',
    pick: (text) =>
      text.replace(/^Copyright.*$/m, 'Copyright (c) Paul Henschel'),
    note: 'The package holds no licence text: this is the MIT License with the author it names.',
  },
  { at: '@react-three/fiber/node_modules/zustand' },
  { at: 'its-fine' },
  { at: 'react-reconciler' },
  { at: 'react-use-measure' },
  { at: 'scheduler' },
  { at: 'suspend-react' },
  { at: '@react-three/drei' },
  { at: 'three-stdlib' },
  { at: '@babel/runtime' },
  { at: 'react' },
  { at: 'react-dom' },
  { at: 'react-dom/node_modules/scheduler' },
  { at: 'zustand' },
  { at: 'zod' },
  { at: 'polygon-clipping', file: 'polygon-clipping/LICENSE.md' },
  {
    at: 'splaytree',
    file: 'splaytree/Readme.md',
    pick: (text) => text.replace(/^[^]*(?=The MIT License \(MIT\))/, ''),
  },
  { at: 'robust-predicates' },
  {
    at: 'recast-navigation',
    note: 'With @recast-navigation/core, generators and wasm. The machine code is made from Recast and Detour, Copyright (c) 2009 Mikko Mononen, zlib License: https://github.com/recastnavigation/recastnavigation',
  },
  {
    at: '@dimforge/rapier3d-compat',
    note: 'The machine code also holds the Rust libraries parry3d, nalgebra, glam, hashbrown, smallvec, ena, once_cell, js-sys, web-time and dlmalloc: https://crates.io',
  },
  {
    at: 'vite',
    file: 'vite/LICENSE.md',
    pick: (text) =>
      text
        .replace(/^# Licenses of bundled dependencies[^]*/m, '')
        .replace(/^[^]*?(?=^MIT License)/m, ''),
    note: 'Only the few lines that load the parts of the game.',
  },
];

/** Without empty lines at both ends; a first line in the middle of the page stays there. */
const trimmed = (text: string) => text.replace(/^\s*\n/, '').trimEnd();

const read = (file: string) =>
  trimmed(
    readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replaceAll(
      '\r\n',
      '\n',
    ),
  );

const chapter = (title: string, licence: string, note?: string) =>
  [`${'='.repeat(72)}\n${title}`, ...(note ? [note] : []), licence].join(
    '\n\n',
  );

interface Credit {
  title: string;
  author: string;
  licence: string;
  page: string;
}
/** Everybody whose recording is in the game, once for each recording. */
export function soundCredits(): Credit[] {
  const groups = JSON.parse(read('scripts/sfx-credits.json')) as Record<
    string,
    Credit[]
  >;
  const all = new Map(
    Object.values(groups)
      .flat()
      .map((c) => [c.page, c]),
  );
  return [...all.values()].sort(
    (a, b) =>
      b.licence.localeCompare(a.licence) || a.page.localeCompare(b.page),
  );
}

export function licencesText(): string {
  const about = (at: string) =>
    JSON.parse(read(`node_modules/${at}/package.json`)) as {
      name: string;
      version: string;
      license: string;
    };
  const chapters = LIBRARIES.map(
    ({ at, file = `${at}/LICENSE`, pick = (text) => text, note }) => {
      const { name, version, license } = about(at);
      return chapter(
        `${name} ${version} (${license})`,
        trimmed(pick(read(`node_modules/${file}`))),
        note,
      );
    },
  );
  // The mark in front makes every browser read the text as UTF-8.
  return `\uFEFF${[
    'FAST Lahore Campus: licences of the libraries in the game',
    ...chapters,
    chapter(
      'Draco decoder (Apache-2.0)',
      read('public/draco/LICENSE.txt'),
      `Copyright The Draco Authors, https://github.com/google/draco. The files in /draco/, unchanged as they come with three ${about('three').version}.`,
    ),
    chapter(
      `${about('@mediapipe/tasks-vision').name} ${about('@mediapipe/tasks-vision').version} (Apache-2.0)`,
      'The text of the Apache License 2.0 is the one above, under the Draco decoder.',
      'The MediaPipe face finder with its models face_landmarker and hair_segmenter. Copyright The MediaPipe Authors, https://github.com/google-ai-edge/mediapipe. All are unchanged. They are loaded only when a player adds a picture.',
    ),
    chapter(
      'Recorded sounds (CC BY 4.0, CC BY 3.0 and CC0 1.0)',
      soundCredits()
        .map((c) => `"${c.title}" by ${c.author}, ${c.licence}\n${c.page}`)
        .join('\n\n'),
      'Cut, cleaned, layered and brought to one loudness for this game. Each recording is the copyright of its author, who offers it under the licence named here (CC0: given to the public domain).\n\nhttps://creativecommons.org/licenses/by/4.0/\nhttps://creativecommons.org/licenses/by/3.0/\nhttps://creativecommons.org/publicdomain/zero/1.0/',
    ),
  ].join('\n\n\n')}\n`;
}

if (process.argv[1]?.endsWith('build-licences.ts')) {
  const text = licencesText();
  writeFileSync(new URL('../public/licences.txt', import.meta.url), text);
  console.log(
    `licences.txt: ${LIBRARIES.length + 1} libraries, ${text.length} characters`,
  );
}
