import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const importsOf = (file: string) =>
  [
    ...readFileSync(file, 'utf8').matchAll(
      /import\(\s*'(\.\.\/[^']+)',?\s*\)/g,
    ),
  ].map((m) => m[1]!);

test('everything GameScreen adds when the campus stands is fetched just before', () => {
  // Playing with friends is only fetched when the player opens it.
  const added = importsOf('src/app/GameScreen.tsx').filter(
    (file) => !/^\.\.\/(dev|multiplayer)\//.test(file),
  );
  expect(added.length).toBeGreaterThan(10);
  expect(importsOf('src/app/play-parts.ts').sort()).toEqual(added.sort());
});
