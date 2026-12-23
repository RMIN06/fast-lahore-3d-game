import { readFile, writeFile } from 'node:fs/promises';
import { loadCampus } from '../src/world/campus-loader';
import { buildGroundMap } from '../src/world/ground-map';
import { outdoorData } from '../src/world/outdoor';
import { groundFaces } from './read-ground';
import { readManifests } from './read-manifests';

// Collects the collision shapes of every realistic part into one data file, and
// the kind of ground (paving, lawn, plants) of the outdoor parts into another.
// Run after art/*.py, then `npm run build:navmesh`.

const root = new URL('../', import.meta.url);
const campus = loadCampus(
  JSON.parse(await readFile(new URL('data/campus.json', root), 'utf8')),
  { mode: 'site-plan' },
).campus;
const world = new URL('public/world/', root);
const manifests = await readManifests(world);
const data = outdoorData(manifests, campus.boundary.polygon!);
await writeFile(
  new URL('data/details/outdoor.json', root),
  JSON.stringify(data) + '\n',
);
console.log(
  `outdoor.json: ${data.walk.length} walkable tops, ${data.solids.length} solids, ${data.trunks.length} trunks`,
);

/** Parts that lie on the ground; the blocks stand on it. */
const GROUND_PARTS = ['north', 'courtyard', 'cafe', 'south', 'extras'];
const ground = buildGroundMap(
  (
    await Promise.all(
      GROUND_PARTS.map((part) => groundFaces(new URL(`${part}.glb`, world))),
    )
  ).flat(),
  manifests,
  campus.boundary.polygon!,
  campus.buildings.flatMap((b) => (b.footprint ? [b.footprint] : [])),
);
await writeFile(
  new URL('data/details/ground.json', root),
  JSON.stringify(ground) + '\n',
);
console.log(`ground.json: ${ground.width} x ${ground.rows.length} cells`);
