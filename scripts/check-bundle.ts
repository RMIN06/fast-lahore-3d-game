import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// M14: the production build must stay under the initial-download budget
// (ARCHITECTURE §7: < 40 MB). Run after `npm run build`.

const BUDGET = 40 * 1024 * 1024;
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );

try {
  const all = walk('dist');
  // Browsers fetch the packed copy or the plain file, never both.
  const files = all
    .filter((f) => !all.includes(`${f}.gz`))
    .map((f) => ({ f, bytes: statSync(f).size }));
  const total = files.reduce((s, x) => s + x.bytes, 0);
  for (const { f, bytes } of files
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 6))
    console.log(`${(bytes / 1024 / 1024).toFixed(2).padStart(7)} MB  ${f}`);
  console.log(
    `dist total: ${(total / 1024 / 1024).toFixed(2)} MB of ${BUDGET / 1024 / 1024} MB budget (${files.length} files).`,
  );
  if (total > BUDGET) {
    console.error('Initial download is over budget.');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(
    `Bundle check failed: ${error instanceof Error ? error.message : String(error)} (run npm run build first)`,
  );
  process.exitCode = 1;
}
