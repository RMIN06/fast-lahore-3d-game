import levels from '../../data/details/levels.json';
import outdoor from '../../data/details/outdoor.json';
import type { Campus } from '../types/campus';
import { cellStyleOf, ROOM_STYLES } from '../realism/rooms-style';
import type { GrandStairSpec } from '../systems/grand-stair';
import { generateInterior } from '../systems/interior';
import type { InteriorLayout, LinkCut } from '../systems/interior';
import { linkCuts } from '../systems/links';
import { staticColliders } from '../systems/campus-geometry';
import { campusPhysicsInput } from '../systems/interior';
import { campusFurniture } from '../systems/fixtures';
import {
  furnitureColliders,
  lockerColliders,
} from '../systems/furniture-colliders';
import { baseHeightAt, groundHeightAt, outdoorColliders } from './outdoor';
import type { OutdoorData } from './outdoor';

/**
 * Blocks with walkable interiors, in the M7 delivery order
 * (F, D, C, B, A, E — Library last). Blocks not listed stay solid.
 */
export const INTERIOR_BLOCKS: readonly string[] = [
  'F',
  'D',
  'C',
  'B',
  'A',
  'E',
];

/** Height of a block's indoor ground floor (data/details/levels.json). */
export function groundLevel(buildingId: string): number {
  const level = (levels.ground as Record<string, number | undefined>)[
    buildingId
  ];
  if (level === undefined || !Number.isFinite(level))
    throw new Error(
      `data/details/levels.json: no ground level for ${buildingId}`,
    );
  return level;
}

/** Stair settings of a two-storey entrance hall; its heights are those of the hall's finish. */
export function grandStairOf(buildingId: string): GrandStairSpec | undefined {
  const stair = ROOM_STYLES.stairs[buildingId];
  if (!stair) return undefined;
  const { gallery, height } = cellStyleOf(buildingId, 'hall');
  return { ...stair, gallery, ceiling: height };
}

const cache = new WeakMap<Campus, InteriorLayout[]>();

/** Generated interior layouts for the enabled blocks (cached per campus). */
export function interiorLayouts(campus: Campus): InteriorLayout[] {
  let layouts = cache.get(campus);
  if (!layouts) {
    const make = (id: string, cuts?: readonly LinkCut[]) => {
      const building = campus.buildings.find((b) => b.id === id);
      if (!building) throw new Error(`Unknown interior block ${id}`);
      return generateInterior(
        building,
        campus.meta.defaults,
        groundLevel(id),
        ROOM_STYLES.atriums[id],
        ROOM_STYLES.structures[id],
        grandStairOf(id),
        ROOM_STYLES.terraces[id],
        ROOM_STYLES.curves[id],
        cuts,
        ROOM_STYLES.exitStairs[id],
        ROOM_STYLES.wells[id],
      );
    };
    const plain = INTERIOR_BLOCKS.map((id) => make(id)),
      cuts = linkCuts(campus, plain);
    layouts = plain.map((l) => {
      const own = cuts.get(l.buildingId);
      return own ? make(l.buildingId, own) : l;
    });
    cache.set(campus, layouts);
  }
  return layouts;
}

/** Height of the outdoor surface people stand on (terrace, step, lawn or bare ground). */
export const outdoorGroundAt = (x: number, z: number) =>
  groundHeightAt(outdoor as unknown as OutdoorData, x, z);

/** Height of the bare ground there: 0, or that of the lower garden of the CBD. */
export const outdoorBaseAt = (x: number, z: number) =>
  baseHeightAt(outdoor as unknown as OutdoorData, x, z);

/** Colliders and ground holes for the whole campus, indoors and outdoors. */
export function campusPhysics(campus: Campus) {
  const physics = campusPhysicsInput(
    campus,
    interiorLayouts(campus),
    staticColliders,
  );
  return {
    ...physics,
    groundHoles: [
      ...physics.groundHoles,
      ...(outdoor as unknown as OutdoorData).low.map((l) => l.polygon),
    ],
    colliders: [
      ...physics.colliders,
      ...outdoorColliders(outdoor as unknown as OutdoorData),
      // Player only: navMeshInput leaves these out.
      ...furnitureColliders(campusFurniture(campus, interiorLayouts(campus))),
      ...lockerColliders(interiorLayouts(campus)),
    ],
  };
}
