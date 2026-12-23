import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { exportNavMesh, init } from 'recast-navigation';
import { loadCampus } from '../src/world/campus-loader';
import type { GroundMap } from '../src/world/ground-map';
import { campusPhysics } from '../src/world/interiors';
import {
  NAVMESH_CONFIG,
  navMeshInput,
  navMeshInputHash,
} from '../src/systems/navmesh';
import { buildCampusNavMesh } from '../src/systems/navmesh-build';

// Offline navmesh build (ARCHITECTURE §4, M9): one multi-level navmesh for the
// campus from the same collider geometry the player walks on, with the kind of
// ground (path, lawn, plants) from data/details/ground.json.

const root = new URL('../', import.meta.url);
const out = new URL('public/navmesh/', root);

try {
  await init();
  const campus = loadCampus(
    JSON.parse(await readFile(new URL('data/campus.json', root), 'utf8')),
    { mode: 'site-plan' },
  ).campus;
  const physics = campusPhysics(campus);
  const input = navMeshInput(campus, physics.colliders, physics.groundHoles);
  const ground = JSON.parse(
    await readFile(new URL('data/details/ground.json', root), 'utf8'),
  ) as GroundMap;
  const inputHash = navMeshInputHash(input.positions, input.indices, ground);
  const started = Date.now();
  const data = exportNavMesh(buildCampusNavMesh(input, ground));
  await mkdir(out, { recursive: true });
  await writeFile(new URL('campus.bin', out), data);
  const meta = {
    inputHash,
    config: NAVMESH_CONFIG,
    inputTriangles: input.indices.length / 3,
    bytes: data.length,
  };
  await writeFile(
    new URL('campus.json', out),
    JSON.stringify(meta, null, 2) + '\n',
  );
  console.log(
    `Wrote ${fileURLToPath(new URL('campus.bin', out))} (${data.length} bytes, ${meta.inputTriangles} input triangles, ${Date.now() - started} ms).`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
