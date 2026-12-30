/** What a Blender part writes next to its .glb (public/world/<part>.json). See docs/REALISM.md. */
export type P2 = [x: number, z: number];

export const PLANT_KINDS = [
  'shade',
  'mango',
  'pine',
  'ashoka',
  'palm',
  'fanpalm',
  'cycad',
  'banana',
  'ladypalm',
  'blossom',
  'hedge',
  'column',
  'ball',
  'topiary',
  'rose',
  'marigold',
  'petunia',
  'magenta',
  'pot',
  'ivyarch',
  'eucalyptus',
  'yucca',
  'lollipop',
  'redhedge',
  'cockscomb',
  'mossrose',
  'poinsettia',
  'weeping',
  'dahlia',
  'umbrella',
  'thuja',
  'foxtail',
  'avenue',
] as const;
export type PlantKind = (typeof PLANT_KINDS)[number];

export interface PlantSpot {
  kind: PlantKind;
  x: number;
  z: number;
  /** Ground height, default 0. */
  y?: number;
  /** Scale, default random near 1. */
  s?: number;
  /** Turn around the vertical axis in radians (three.js rotation.y), default random. */
  r?: number;
  /** Radius of its trunk at scale 1 for people who walk into it, where that differs from its kind (src/world/outdoor.ts). */
  trunk?: number;
  /** Factors on red, green and blue of its leaves, for a single plant of another colour than its kind. */
  c?: readonly [number, number, number];
}
export interface Pool {
  polygon: P2[];
  /** Water surface height. */
  y: number;
  /** Little fountain jets: x, z, height of the plume. */
  jets?: [number, number, number][];
}
/** Something people walk around. Box, w along local x, d along local z, turned by r. */
export interface Solid {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  r: number;
  y?: number;
}

/** A raised flat surface people stand on: terrace, landing or one stair step. */
export interface Walk {
  polygon: P2[];
  y: number;
}

/** Parked vehicles: one of the models in public/world/vehicles.glb with a paint colour. */
export const VEHICLE_KINDS = ['hatch', 'sedan', 'van', 'suv', 'bike'] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];
export type VehicleColour =
  'white' | 'silver' | 'black' | 'maroon' | 'grey' | 'blue' | 'red';
export interface VehicleSpot {
  kind: VehicleKind;
  x: number;
  z: number;
  /** three.js rotation.y; the front looks along local +x. */
  r: number;
  colour: VehicleColour;
  /** Ground height, default 0.05. */
  y?: number;
}

export interface Manifest {
  part: string;
  /** False for a part without a .glb: only plants (green). */
  model?: false;
  lawns: P2[][];
  plants: PlantSpot[];
  pools: Pool[];
  /** Night light points: x, y, z. */
  lamps: [number, number, number][];
  solids: Solid[];
  /** Raised walkable surfaces. Lawns are added at 0.17 automatically. */
  walk?: Walk[];
  /** Ground that lies lower than the campus around it (the garden of the CBD): outline and height. */
  low?: Walk[];
  /** True when `<part>-far.glb` exists: a light model for long distances. */
  far?: boolean;
  /** Gates that open: `gate-<id>.glb` with nodes leaf_l and leaf_r; `open` is their turned rotation.y. */
  gates?: { id: string; open: [left: number, right: number] }[];
  vehicles?: VehicleSpot[];
}
