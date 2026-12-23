import { readdir, readFile } from 'node:fs/promises';
import { PARTS } from '../src/realism/parts';
import type { Manifest } from '../src/realism/manifest';

/** Node only (scripts and tests): the manifests of every finished part. */
export async function readManifests(folder: URL): Promise<Manifest[]> {
  const files = new Set(await readdir(folder));
  return Promise.all(
    PARTS.filter((name) => files.has(`${name}.json`)).map(
      async (name) =>
        JSON.parse(
          await readFile(new URL(`${name}.json`, folder), 'utf8'),
        ) as Manifest,
    ),
  );
}
