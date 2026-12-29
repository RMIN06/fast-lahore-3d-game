import { readFile, writeFile } from 'node:fs/promises';
import type { Manifest } from '../src/realism/manifest';
import { loadCampus } from '../src/world/campus-loader';
import { growGreen, type GreenPlan } from '../src/world/green';
import type { GroundMap } from '../src/world/ground-map';
import { outdoorData } from '../src/world/outdoor';
import { readManifests } from './read-manifests';

// Plants data/details/green.json into public/world/green.json, a part without a model.
// Run after art/*.py and `npm run build:outdoor`, then `npm run build:outdoor` once more.

const root = new URL('../', import.meta.url);
const json = async <T>(name: string): Promise<T> =>
  JSON.parse(await readFile(new URL(name, root), 'utf8')) as T;
const { campus } = loadCampus(await json('data/campus.json'), {
  mode: 'site-plan',
});
const manifests = (await readManifests(new URL('public/world/', root))).filter(
  (m) => m.part !== 'green',
);
const plan = await json<GreenPlan>('data/details/green.json');
const plants = growGreen(plan, {
  outdoor: outdoorData(manifests, campus.boundary.polygon!),
  ground: await json<GroundMap>('data/details/ground.json'),
  footprints: campus.buildings.flatMap((b) =>
    b.footprint ? [b.footprint] : [],
  ),
  manifests,
});
const part: Manifest = {
  part: 'green',
  model: false,
  lawns: [],
  plants,
  pools: [],
  lamps: [],
  solids: [],
};
await writeFile(
  new URL('public/world/green.json', root),
  JSON.stringify(part) + '\n',
);
const count: Record<string, number> = {};
for (const p of plants) count[p.kind] = (count[p.kind] ?? 0) + 1;
console.log(`green.json: ${plants.length} plants`, count);
