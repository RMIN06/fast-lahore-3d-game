import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { licencesText, soundCredits } from '../../scripts/build-licences';

const shipped = readFileSync('public/licences.txt', 'utf8').replaceAll(
  '\r\n',
  '\n',
);

test('the licence texts that ship are those of the installed libraries', () => {
  // After a change of the libraries: npm run build:licences
  expect(shipped).toBe(licencesText());
});

test('every recorded sound is free to use and names its author', () => {
  const credits = soundCredits();
  expect(credits.length).toBeGreaterThan(50);
  for (const { title, author, licence, page } of credits) {
    expect(licence, title).toMatch(/^CC(0 1\.0| BY [34]\.0)$/);
    expect(author, title).not.toBe('');
    expect(shipped).toContain(page);
  }
});

test('every library of package.json is named, each with its licence', () => {
  const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    dependencies: Record<string, string>;
  };
  for (const name of Object.keys(dependencies))
    expect(shipped).toContain(`\n${name} `);
  for (const part of shipped.split('='.repeat(72)).slice(1))
    expect(part).toMatch(/copyright|public domain/i);
});
