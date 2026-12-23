import {
  allocCompactHeightfield,
  allocContourSet,
  allocHeightfield,
  allocPolyMesh,
  allocPolyMeshDetail,
  buildCompactHeightfield,
  buildContours,
  buildDistanceField,
  buildPolyMesh,
  buildPolyMeshDetail,
  buildRegions,
  calcGridSize,
  createHeightfield,
  createNavMeshData,
  createRcConfig,
  erodeWalkableArea,
  filterLedgeSpans,
  filterLowHangingWalkableObstacles,
  filterWalkableLowHeightSpans,
  freeCompactHeightfield,
  freeContourSet,
  freeHeightfield,
  freePolyMesh,
  freePolyMeshDetail,
  markBoxArea,
  markWalkableTriangles,
  NavMesh,
  NavMeshCreateParams,
  rasterizeTriangles,
  Recast,
  RecastBuildContext,
  TriangleAreasArray,
  TrianglesArray,
  VerticesArray,
} from 'recast-navigation';
import { getBoundingBox } from 'recast-navigation/generators';
import { groundBoxes, PLANTED } from '../world/ground-map';
import type { GroundMap } from '../world/ground-map';
import { NAVMESH_CONFIG, PATH_AREA, SOFT_AREA } from './navmesh';

// Offline only (scripts and tests): the library's solo navmesh recipe with one
// extra step, the kind of ground. Lawns get their own area type (people avoid
// them, see `preferPaths`) and plants are cut out.

/** Raw Recast area while building: 0 means "not walkable" there. */
const SOFT_RAW = 1;
/** Heights that belong to the ground outside, not to floors above it (m). */
const LOW = -0.4,
  HIGH = 0.8;

export function buildCampusNavMesh(
  { positions, indices }: { positions: Float32Array; indices: Uint32Array },
  ground: GroundMap,
): NavMesh {
  const must = (ok: boolean, step: string) => {
    if (!ok) throw new Error(`Navmesh: ${step} failed`);
  };
  const context = new RecastBuildContext();
  const config = createRcConfig({ ...NAVMESH_CONFIG });
  config.minRegionArea **= 2; // Recast counts cells, the settings give a side
  config.mergeRegionArea **= 2;
  config.detailSampleDist = config.cs * config.detailSampleDist;
  config.detailSampleMaxError = config.ch * config.detailSampleMaxError;
  const { bbMin, bbMax } = getBoundingBox(positions, indices);
  const grid = calcGridSize(bbMin, bbMax, config.cs);

  const vertices = new VerticesArray();
  vertices.copy(positions);
  const triangles = new TrianglesArray();
  triangles.copy(Int32Array.from(indices));
  const count = indices.length / 3;
  const areas = new TriangleAreasArray();
  areas.resize(count);
  const field = allocHeightfield();
  must(
    createHeightfield(
      context,
      field,
      grid.width,
      grid.height,
      bbMin,
      bbMax,
      config.cs,
      config.ch,
    ),
    'height field',
  );
  markWalkableTriangles(
    context,
    config.walkableSlopeAngle,
    vertices,
    indices.length,
    triangles,
    count,
    areas,
  );
  must(
    rasterizeTriangles(
      context,
      vertices,
      indices.length,
      triangles,
      areas,
      count,
      field,
      config.walkableClimb,
    ),
    'rasterizing',
  );
  areas.destroy();
  vertices.destroy();
  triangles.destroy();
  filterLowHangingWalkableObstacles(context, config.walkableClimb, field);
  filterLedgeSpans(context, config.walkableHeight, config.walkableClimb, field);
  filterWalkableLowHeightSpans(context, config.walkableHeight, field);

  const compact = allocCompactHeightfield();
  must(
    buildCompactHeightfield(
      context,
      config.walkableHeight,
      config.walkableClimb,
      field,
      compact,
    ),
    'compact field',
  );
  freeHeightfield(field);
  must(erodeWalkableArea(context, config.walkableRadius, compact), 'erosion');
  const inset = config.cs * 0.25; // the box test includes the cells it touches
  for (const [x0, z0, x1, z1, type] of groundBoxes(ground))
    markBoxArea(
      context,
      [x0 + inset, LOW, z0 + inset],
      [x1 - inset, HIGH, z1 - inset],
      type === PLANTED ? 0 : SOFT_RAW,
      compact,
    );
  must(buildDistanceField(context, compact), 'distance field');
  must(
    buildRegions(
      context,
      compact,
      config.borderSize,
      config.minRegionArea,
      config.mergeRegionArea,
    ),
    'regions',
  );
  const contours = allocContourSet();
  must(
    buildContours(
      context,
      compact,
      config.maxSimplificationError,
      config.maxEdgeLen,
      contours,
      Recast.RC_CONTOUR_TESS_WALL_EDGES,
    ),
    'contours',
  );
  const mesh = allocPolyMesh();
  must(
    buildPolyMesh(context, contours, config.maxVertsPerPoly, mesh),
    'polygons',
  );
  const detail = allocPolyMeshDetail();
  must(
    buildPolyMeshDetail(
      context,
      mesh,
      compact,
      config.detailSampleDist,
      config.detailSampleMaxError,
      detail,
    ),
    'detail mesh',
  );
  freeCompactHeightfield(compact);
  freeContourSet(contours);
  for (let i = 0; i < mesh.npolys(); i += 1) {
    mesh.setAreas(i, mesh.areas(i) === SOFT_RAW ? SOFT_AREA : PATH_AREA);
    mesh.setFlags(i, 1);
  }
  const params = new NavMeshCreateParams();
  params.setPolyMeshCreateParams(mesh);
  params.setPolyMeshDetailCreateParams(detail);
  params.setWalkableHeight(config.walkableHeight * config.ch);
  params.setWalkableRadius(config.walkableRadius * config.cs);
  params.setWalkableClimb(config.walkableClimb * config.ch);
  params.setCellSize(config.cs);
  params.setCellHeight(config.ch);
  params.setBuildBvTree(true);
  const made = createNavMeshData(params);
  params.destroy();
  freePolyMesh(mesh);
  freePolyMeshDetail(detail);
  context.destroy();
  if (!made.success) throw new Error('Navmesh: no Detour data');
  const navMesh = new NavMesh();
  must(navMesh.initSolo(made.navMeshData), 'navmesh');
  return navMesh;
}
