import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// M14: the production build must stay under the initial-download budget
// (ARCHITECTURE §7: < 40 MB). Run after `npm run build`.

const BUDGET = 40 * 1024 * 1024;
/** All files together, so that games do not grow without end either. */
const ALL = 64 * 1024 * 1024;
/**
 * Only loaded when its game or card opens, or when the player comes near: spoken
 * commentary, callers of the radio, recorded sounds of games, cars and weather,
 * photos of the hunt, pictures of the start cards, the face finder for an own picture.
 */
const LATER =
  /\/(audio\/(commentary-|radio\/|sfx-(?!start|ui|street|birds))|mystery\/|games\/cards\/|assets\/(face-finder|vision_wasm))/;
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
  const everything = files.reduce((s, x) => s + x.bytes, 0);
  const later = files
    .filter(({ f }) => LATER.test(f.replaceAll('\\', '/')))
    .reduce((s, x) => s + x.bytes, 0);
  const total = everything - later;
  for (const { f, bytes } of files
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 6))
    console.log(`${(bytes / 1024 / 1024).toFixed(2).padStart(7)} MB  ${f}`);
  const mb = (n: number) => (n / 1024 / 1024).toFixed(2);
  console.log(
    `first download: ${mb(total)} of ${mb(BUDGET)} MB; with what comes later: ${mb(everything)} of ${mb(ALL)} MB (${files.length} files).`,
  );
  if (total > BUDGET || everything > ALL) {
    console.error('The download is over budget.');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(
    `Bundle check failed: ${error instanceof Error ? error.message : String(error)} (run npm run build first)`,
  );
  process.exitCode = 1;
}
