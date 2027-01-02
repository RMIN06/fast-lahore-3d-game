import type RAPIER from '@dimforge/rapier3d-compat';
import type { StaticCollider } from './campus-geometry';
import type { FurnitureItem, FurnitureKind } from './fixtures';
import { ROOM_STYLES } from '../realism/rooms-style';
import { floorAt, insideInterior, toWorld } from './interior';
import type { InteriorLayout } from './interior';
import type { Rapier, World } from './physics';
import type { PlayerConfig, Vec3 } from './player-controller';
import { razed } from '../state/razed';

// Big indoor furniture blocks the player: one simple box per piece, built from
// the same list that is drawn (fixtures.ts). Loose and small things (chairs,
// stools, bins, plants) have no box, so nobody gets stuck between them.
//
// Only the player meets these boxes. The navmesh leaves out everything called
// "furniture:…" (navmesh.ts), so the ways people walk do not change.
//
// Every box in the world makes each physics step dearer, so createPhysicsWorld
// leaves them out and FurnitureSwitch adds only the floor the player is on.
//
// Not thread-safe: `freeFeet` and `FurnitureSwitch` use the live physics world,
// so call them from the thread that steps it, and never after `world.free()`.

export type BoxCollider = Extract<StaticCollider, { kind: 'box' }>;

/** Every furniture collider id starts with this. */
export const FURNITURE_PREFIX = 'furniture:';
export const isFurnitureId = (id: string) => id.startsWith(FURNITURE_PREFIX);

/** Collision groups (membership << 16 | filter): furniture is in group 1 only. */
export const FURNITURE_GROUPS = 0x0002ffff;
/** For rays that look past furniture, e.g. to the counter you want to use. */
export const PAST_FURNITURE = 0xfffffffd;

/** Boxes are this much smaller than the model on every side (m). */
export const INSET = 0.04;
/** Lowest box: higher than a jump and a step together (0.96 m), so nobody ends up on a table. */
const MIN_HEIGHT = 1;

/**
 * Model size on the floor (m), measured from public/world/furniture.glb:
 * width along x, then from the front edge to the back edge along z (people
 * using it look along −z), and height.
 */
export const SOLID: Partial<
  Record<
    FurnitureKind,
    readonly [width: number, front: number, back: number, height: number]
  >
> = {
  desk_two: [1.24, -0.22, 0.22, 0.76],
  // Only its closed front: the rows are close and it is open behind, so people can walk along.
  desk_closed: [1.2, -0.2, -0.05, 0.76],
  desk_teacher: [1.5, -0.38, 0.38, 0.79],
  floor_well: [8.1, -1.8, 1.8, 1.2],
  desk_office: [1.4, -0.36, 0.36, 1.22],
  rostrum: [0.64, -0.22, 0.26, 1.45],
  lab_bench: [1.2, -0.95, -0.29, 1.22],
  lab_desk: [0.78, -0.9, -0.3, 1.22],
  carrel: [1.02, -0.83, -0.17, 1.3],
  table_library: [1.8, -0.47, 0.47, 0.76],
  table_coffee: [1, -0.28, 0.28, 0.46],
  table_lab: [1.5, -0.36, 0.36, 0.78],
  table_reading: [1.1, -0.55, 0.55, 0.75],
  table_round: [1.1, -0.55, 0.55, 0.75],
  bench_lab: [3, 0, 0.62, 0.9],
  press_lab: [3.4, -1.2, 1.2, 2.3],
  shaker_lab: [1.75, -0.48, 0.48, 0.66],
  flume_lab: [2.9, 0, 1.3, 1.3],
  cupboard_red: [0.72, 0, 0.33, 1.75],
  plant_bamboo_box: [0.62, -0.16, 0.16, 0.36],
  plant_monstera_box: [0.95, -0.19, 0.19, 0.38],
  table_cafe: [0.86, -0.43, 0.43, 0.92],
  table_stage: [2.08, -0.5, 0.5, 1.07],
  table_tennis: [1.82, -1.37, 1.37, 0.92],
  table_games: [0.78, -0.39, 0.39, 0.73],
  bookshelf: [2.22, -0.2, 0.2, 2.11],
  counter_library: [3.06, -0.44, 0.39, 1.24],
  counter_office: [2.46, -0.41, 0.32, 1.24],
  counter_cafe: [3.66, -0.42, 0.42, 1.42],
  // With the tray rails.
  counter_food: [3.6, -0.72, 0.42, 1.33],
  counter_books: [1.7, -0.27, 0.27, 1.05],
  desk_fastfood: [1.7, -0.31, 0.31, 1.11],
  freezer_ice: [1.25, -0.32, 0.32, 0.92],
  copier: [0.62, -0.35, 0.31, 1.17],
  reception: [2.5, -0.45, 0.41, 1.24],
  fridge: [0.66, -0.37, 0.31, 1.92],
  cabinet_file: [0.46, -0.33, 0.3, 1.32],
  cabinet_medical: [0.9, -0.23, 0.2, 1.87],
  water_cooler: [0.66, -0.44, 0.28, 1.42],
  panel_office: [1.46, -0.03, 0.03, 1.34],
  bed_medical: [0.7, -0.91, 0.95, 0.9],
  sofa_two: [1.52, -0.38, 0.44, 0.87],
  sofa_one: [0.9, -0.38, 0.44, 0.87],
  sofa_cream: [2.08, -0.38, 0.44, 0.87],
  bench_steel: [1.64, -0.32, 0.34, 0.85],
  bench_wood: [1.6, -0.21, 0.31, 0.86],
  // Only the backs: the seats fold up, so people can walk along a row.
  aud_seat: [0.58, 0.1, 0.34, 1.02],
  basin: [0.9, -0.56, 0, 1.04],
  cubicle: [1, -1.5, 0, 2.07],
  stall_wood: [1, -1.5, 0, 2.42],
  screen_wood: [1.4, -0.03, 0.03, 2],
  // Parked in the basements (vehicles.glb), without the mirrors.
  car_hatch: [1.74, -1.83, 1.82, 1.54],
  car_sedan: [1.84, -2.3, 2.3, 1.52],
  car_van: [1.6, -1.72, 1.71, 1.78],
  car_suv: [1.9, -2.2, 2.2, 1.67],
  bike: [0.5, -0.9, 0.9, 1.1],
  column_park: [0.5, -0.25, 0.25, 3],
};

/**
 * Boxes for the big pieces inside buildings (outdoor models have their own).
 * @example furnitureColliders(campusFurniture(campus, layouts))
 */
export function furnitureColliders(
  items: readonly FurnitureItem[],
): BoxCollider[] {
  const out: BoxCollider[] = [];
  items.forEach((item, i) => {
    const size = item.buildingId ? SOLID[item.model] : undefined;
    if (!size) return;
    const [width, , back, tall] = size,
      front = item.row ? back - 0.14 : size[1];
    const height = Math.max(tall, MIN_HEIGHT);
    // Thin things (office panels) keep at least 3 cm.
    const half = (length: number) => Math.max(0.015, length / 2 - INSET);
    const ahead = (front + back) / 2;
    const [x, y, z] = item.position;
    out.push({
      kind: 'box',
      id: `${FURNITURE_PREFIX}${item.buildingId}:${item.floorId}:${item.spaceId ?? 'hall'}:${item.model}:${i}`,
      center: [
        x + Math.sin(item.yaw) * ahead,
        y + height / 2,
        z + Math.cos(item.yaw) * ahead,
      ],
      halfExtents: [half(width), height / 2, half(back - front)],
      rotationY: item.yaw,
    });
  });
  return out;
}

/** The rows of lockers in corridors (`lockers` in data/details/interiors.json); drawn with the wall. */
export function lockerColliders(
  layouts: readonly InteriorLayout[],
): BoxCollider[] {
  return layouts.flatMap((l) =>
    (ROOM_STYLES.lockers[l.buildingId] ?? []).flatMap((look, i) => {
      const floor = l.floors.find((f) => f.floorId === look.floor),
        corridor = floor?.corridors?.[0];
      if (!floor || !corridor) return [];
      const into = look.side === 'v0' ? 1 : -1,
        { u } = l.frame;
      const [x, z] = toWorld(
        l.frame,
        look.at[0] + look.at[1] / 2,
        corridor[look.side] + into * (0.1 + look.depth / 2),
      );
      return [
        {
          kind: 'box',
          id: `${FURNITURE_PREFIX}${l.buildingId}:${floor.floorId}:hall:lockers:${i}`,
          center: [x, floor.base + look.height / 2, z],
          halfExtents: [look.at[1] / 2, look.height / 2, look.depth / 2],
          // Local x runs along the wall.
          rotationY: Math.atan2(-u[1], u[0]),
        } satisfies BoxCollider,
      ];
    }),
  );
}

/**
 * Puts the furniture of the floor the player is on into the physics world and
 * takes it out again when they leave. Outdoors there is none.
 *
 * Boxes that are only switched off (`setEnabled(false)`) still slow every step
 * down, so they are really added and removed.
 * @example
 * const furniture = new FurnitureSwitch(R, world, campusPhysics(campus).colliders, interiorLayouts(campus));
 * furniture.update(feet); // before a teleport, and about 10 times a second
 */
export class FurnitureSwitch {
  private readonly floors = new Map<string, BoxCollider[]>();
  private on: string | undefined;
  private body: RAPIER.RigidBody | undefined;

  /** Picks the furniture out of `colliders`; the rest is createPhysicsWorld's. */
  constructor(
    private readonly R: Rapier,
    private readonly world: World,
    colliders: readonly StaticCollider[],
    private readonly layouts: readonly InteriorLayout[],
  ) {
    for (const box of colliders) {
      if (box.kind !== 'box' || !isFurnitureId(box.id)) continue;
      const [, building, floor] = box.id.split(':');
      const key = `${building}:${floor}`;
      const list = this.floors.get(key);
      if (list) list.push(box);
      else this.floors.set(key, [box]);
    }
  }

  /** Boxes in the world now. */
  get count(): number {
    return this.body?.numColliders() ?? 0;
  }

  /** Somebody drives off with it: its box is gone for good. Tells whether there was one. */
  remove(model: string, x: number, z: number): boolean {
    for (const [key, list] of this.floors) {
      const i = list.findIndex(
        (b) =>
          b.id.split(':')[4] === model &&
          Math.hypot(b.center[0] - x, b.center[2] - z) < 0.3,
      );
      if (i < 0) continue;
      list.splice(i, 1);
      if (key === this.on) this.build(key);
      return true;
    }
    return false;
  }

  /** Costs next to nothing while the player stays on the same floor. */
  update(feet: Vec3): void {
    const layout = this.layouts.find((l) =>
      insideInterior(l, [feet[0], feet[2]]),
    );
    // Over the ruins of a block one walks through the air of its rooms.
    const key =
      layout && !razed.has(layout.buildingId)
        ? `${layout.buildingId}:${floorAt(layout, feet[1]).floorId}`
        : undefined;
    if (key === this.on) return;
    this.build(key);
  }

  private build(key: string | undefined): void {
    this.on = key;
    const { R, world } = this;
    if (this.body) world.removeRigidBody(this.body); // with its colliders
    this.body = undefined;
    const boxes = key === undefined ? undefined : this.floors.get(key);
    if (boxes) this.body = world.createRigidBody(R.RigidBodyDesc.fixed());
    for (const { center, halfExtents, rotationY } of boxes ?? [])
      world.createCollider(
        R.ColliderDesc.cuboid(...halfExtents)
          .setTranslation(...center)
          .setRotation({
            x: 0,
            y: Math.sin(rotationY / 2),
            z: 0,
            w: Math.cos(rotationY / 2),
          })
          .setCollisionGroups(FURNITURE_GROUPS),
        this.body,
      );
    // Movement and rays only know about the change after a step.
    world.step();
  }
}

const RINGS = 25,
  RING = 0.1,
  TURNS = 16;

/**
 * The nearest place to stand when the player is inside furniture (getting up
 * from a sofa, a saved game, a teleport); `feet` itself when already free.
 * Never crosses a wall. Tries straight ahead (`yaw`) first.
 * @example player.teleport(freeFeet(R, world, player.feet(), yaw, player.config, player.collider))
 */
export function freeFeet(
  R: Rapier,
  world: World,
  feet: Vec3,
  yaw: number,
  config: PlayerConfig,
  exclude?: RAPIER.Collider,
): Vec3 {
  const upright = { x: 0, y: 0, z: 0, w: 1 };
  const half = config.height / 2;
  const touches = (
    x: number,
    z: number,
    margin: number,
    only?: (c: RAPIER.Collider) => boolean,
  ) =>
    // Starts 6 cm above the floor, so the floor itself does not count.
    world.intersectionWithShape(
      { x, y: feet[1] + half + 0.03, z },
      upright,
      new R.Capsule(half - config.radius - 0.03, config.radius + margin),
      undefined,
      undefined,
      exclude,
      undefined,
      only,
    ) !== null;
  const [x0, y0, z0] = feet;
  const furniture = (c: RAPIER.Collider) =>
    c.collisionGroups() === FURNITURE_GROUPS;
  if (!touches(x0, z0, -0.01, furniture)) return feet;
  for (let ring = 1; ring <= RINGS; ring += 1)
    for (let k = 0; k < TURNS; k += 1) {
      // 0, +1, −1, +2, −2 … sixteenths of a turn from straight ahead.
      const turn = (k % 2 ? 1 : -1) * Math.ceil(k / 2);
      const a = yaw + (turn * 2 * Math.PI) / TURNS;
      const dx = -Math.sin(a),
        dz = -Math.cos(a),
        far = ring * RING;
      const x = x0 + dx * far,
        z = z0 + dz * far;
      if (touches(x, z, 0.02)) continue;
      const wall = world.castRay(
        new R.Ray({ x: x0, y: y0 + 0.9, z: z0 }, { x: dx, y: 0, z: dz }),
        far,
        true,
        undefined,
        PAST_FURNITURE,
        exclude,
      );
      if (!wall) return [x, y0, z];
    }
  return feet;
}
