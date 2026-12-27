import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { sharedMaterial } from './world';

// The graphics driver needs longer for the shaders of the campus (about ten seconds on a
// laptop, the first time) than for everything else after the download. Which ones there will
// be is known beforehand, so the driver works on them while the models are still on their way.

/**
 * Materials of the outdoor models that have a shader of their own. `colours` are the numbers
 * per corner where its corners carry a colour (another shader). world-shaders.test.ts compares
 * the list with the models. In the order in which they are asked for.
 */
export const WORLD_LOOKS: readonly (readonly [name: string, colours?: 3 | 4])[] =
  [
    // Every block, and the ground around the first places.
    ['block_brick', 4],
    ['pattern', 4],
    ['paint', 4],
    ['plain', 4],
    ['glass'],
    ['glass_lit'],
    ['marble'],
    ['doorway'],
    ['door', 4],
    ['grass'],
    ['bark'],
    ['brick'],
    ['brick_dark'],
    ['concrete'],
    ['concrete_pale'],
    ['bare'],
    ['soil'],
    ['edging'],
    ['terrace'],
    ['tile_path'],
    ['tile_band'],
    ['tile_blue'],
    ['zigzag'],
    ['zigzag_red'],
    ['path'],
    ['path_blocks'],
    ['path_edge'],
    ['pool_floor'],
    ['signs'],
    ['lamp'],
    ['cement'],
    ['old_wall'],
    ['carpark'],
    ['fence'],
    ['goal_net'],
    ['court_blue'],
    ['court_green'],
    ['clay'],
    ['stone'],
    ['deadwood'],
    ['grass_dry'],
    ['turf_light'],
    ['turf_dark'],
    ['dome_stone'],
    ['wall_f', 3],
    ['wall_f', 4],
    ['brick_f', 4],
    ['glass_green'],
    ['doorway_up'],
    ['steel_f'],
    ['frame'],
  ];

/** One empty object for every shader of the outdoor models; they need no download. */
export function worldSample(aniso: number): Group {
  const samples = new Group();
  for (const [name, colours] of WORLD_LOOKS) {
    const shape = new BufferGeometry();
    if (colours)
      shape.setAttribute('color', new Float32BufferAttribute([], colours));
    samples.add(new Mesh(shape, sharedMaterial(name, aniso)));
  }
  return samples;
}
