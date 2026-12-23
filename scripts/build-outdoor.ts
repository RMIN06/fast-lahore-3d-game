import { readFile, writeFile } from 'node:fs/promises';
import { loadCampus } from '../src/world/campus-loader';
import { outdoorData } from '../src/world/outdoor';
import { readManifests } from './read-manifests';

// Collects the collision shapes of every realistic part into one data file.
// Run after art/*.py, then `npm run build:navmesh`.

const root = new URL('../', import.meta.url);
const campus = loadCampus(
  JSON.parse(await readFile(new URL('data/campus.json', root), 'utf8')),
  { mode: 'site-plan' },
).campus;
const data = outdoorData(
  await readManifests(new URL('public/world/', root)),
  campus.boundary.polygon!,
);
await writeFile(
  new URL('data/details/outdoor.json', root),
  JSON.stringify(data) + '\n',
);
console.log(
  `outdoor.json: ${data.walk.length} walkable tops, ${data.solids.length} solids, ${data.trunks.length} trunks`,
);
