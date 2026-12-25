import {
  CylinderGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshStandardMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { Camera, Group } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PersonId } from '../../realism/people';
import { hash } from '../../systems/npc';
import { npcLook } from '../../world/npc-meshes';
import { Watchers } from '../sports/watchers';
import type { Place } from '../sports/watchers';
import type { MiniGameContext } from '../types';

// Friends who sit round the table and watch (the people are those of
// sports/watchers.ts). They bring stools of their own and sit only where the
// room has space for them.

/** The stool of the room's furniture (art/furniture.py, stool_low), seen from the table top. */
const FLOOR = -0.729,
  SEAT = 0.468;
/** Nobody is drawn this close to the camera (m). */
const NEAR = 0.9;
/** Height of a sitting head over the floor. */
const HEAD = 1.22;
const head = new Vector3(),
  lens = new Vector3();

/**
 * Whoever sits so close to the camera, or so far at the side, that only hands
 * and knees would hang in the picture is left out.
 * @param at Head in the world. `seen`: was drawn until now (a little slack).
 */
export function inPicture(at: Vector3, camera: Camera, seen: boolean): boolean {
  lens.setFromMatrixPosition(camera.matrixWorld);
  const slack = seen ? 0.05 : 0;
  if (Math.hypot(at.x - lens.x, at.z - lens.z) < NEAR - slack) return false;
  lens.copy(at).applyMatrix4(camera.matrixWorldInverse);
  if (lens.z > -0.3) return false;
  lens.applyMatrix4(camera.projectionMatrix);
  return Math.abs(lens.x) < 0.94 + slack && Math.abs(lens.y) < 1.05 + slack;
}

/** Free space somebody who sits needs around the middle of the stool (m). */
const ROOM = 0.27;

/** Middle of a stool in the table's frame. */
export type Spot = readonly [x: number, z: number];

/** Seat pad and four legs in one shape. */
function stool() {
  const pad = new LatheGeometry(
    [
      [0, 0.4],
      [0.15, 0.4],
      [0.17, 0.415],
      [0.17, 0.445],
      [0.15, 0.462],
      [0, 0.468],
    ].map(([x, y]) => new Vector2(x, y)),
    20,
  );
  const legs = [0, 1, 2, 3].map((k) =>
    new CylinderGeometry(0.011, 0.011, 0.402, 8)
      .rotateX(-0.18)
      .translate(0, 0.2, 0.135)
      .rotateY((k + 0.5) * (Math.PI / 2)),
  );
  const feet = mergeGeometries(legs)!;
  const whole = mergeGeometries([pad, feet], true)!;
  for (const g of [pad, feet, ...legs]) g.dispose();
  return whole;
}

/** What kind of day it is: a seed that gives friends of the same kind as the other player, all different. */
export function seedFor(
  name: string,
  body: 'male' | 'female',
  person: PersonId | undefined,
  n: number,
): string {
  let best = name;
  for (let k = 0; k < 60; k += 1) {
    const seed = `${name}:${k}`;
    const who = Array.from({ length: n }, (_, i) =>
      npcLook({
        id: `watch:${seed}:${i}`,
        archetype: 'student',
        body,
        spawn: [0, 0, 0],
        spawnAt: 0,
        activities: [],
      }),
    );
    if (bodyOf(seed) !== body) continue;
    best = seed;
    const faces = new Set(who.map((w) => w.look.person));
    if (faces.size === n && !(person && faces.has(person))) break;
  }
  return best;
}
/** As sports/watchers.ts decides it for group 0. */
const bodyOf = (seed: string) =>
  hash(`${seed}:0`) % 5 < 2 ? 'female' : 'male';

export class Friends {
  readonly watchers: Watchers;
  private readonly stools?: InstancedMesh;
  private readonly at = new Vector3();
  /** Top of the spare stool (table frame). */
  readonly beside?: readonly [x: number, y: number, z: number];

  constructor(
    ctx: MiniGameContext,
    private readonly table: Group,
    spots: readonly Spot[],
    most: number,
    rival: { id: string; body: 'male' | 'female'; person?: PersonId },
    /** A stool for things, if there is room. */
    spare?: Spot,
  ) {
    const free = spots.filter((p) => fits(ctx, table, p)).slice(0, most);
    const places = free.map(([x, z]): Place => {
      this.at.set(x, FLOOR, z).applyMatrix4(table.matrixWorld);
      return {
        x: this.at.x,
        y: this.at.y,
        z: this.at.z,
        yaw: table.rotation.y + Math.atan2(x, z),
        seat: SEAT,
        group: 0,
      };
    });
    this.watchers = new Watchers(
      ctx.scene,
      places,
      seedFor(rival.id, rival.body, rival.person, free.length),
      { shadows: 3, close: true, body: rival.body },
    );
    const all = [...free];
    if (spare && fits(ctx, table, spare, 0.18)) {
      this.beside = [spare[0], FLOOR + SEAT, spare[1]];
      all.push(spare);
    }
    // Unit tests have no page to draw anything on.
    if (typeof document === 'undefined' || !all.length) return;
    const stools = new InstancedMesh(
      stool(),
      [
        new MeshStandardMaterial({ color: '#2e6f7a', roughness: 0.55 }),
        new MeshStandardMaterial({
          color: '#c4c8cc',
          roughness: 0.3,
          metalness: 0.85,
        }),
      ],
      all.length,
    );
    stools.name = 'friends-stools';
    stools.castShadow = stools.receiveShadow = true;
    const m = new Matrix4();
    all.forEach(([x, z], i) =>
      stools.setMatrixAt(i, m.makeTranslation(x, FLOOR, z)),
    );
    table.add(stools);
    this.stools = stools;
  }

  /** @param at What they watch (table frame). */
  update(dt: number, at: Vector3, camera: Camera) {
    this.watchers.update(
      dt,
      this.at.copy(at).applyMatrix4(this.table.matrixWorld),
      camera,
    );
    for (const { rig, place } of this.watchers.people)
      rig.group.visible = inPicture(
        head.set(place.x, place.y + HEAD, place.z),
        camera,
        rig.group.visible,
      );
  }

  dispose() {
    this.watchers.dispose();
    const { stools } = this;
    if (!stools) return;
    stools.removeFromParent();
    stools.geometry.dispose();
    for (const m of stools.material as MeshStandardMaterial[]) m.dispose();
    stools.dispose();
  }
}

/** Is there room for a stool and somebody on it, with no wall in between? */
function fits(
  ctx: MiniGameContext,
  table: Group,
  [x, z]: Spot,
  room = ROOM,
): boolean {
  const { R, world, player } = ctx;
  if (!world) return true;
  const notYou = (c: { handle: number }) =>
    c.handle !== player.collider?.handle;
  const to = new Vector3(x, FLOOR + 0.66, z).applyMatrix4(table.matrixWorld);
  if (
    world.intersectionWithShape(
      to,
      { x: 0, y: 0, z: 0, w: 1 },
      new R.Cylinder(0.55, room),
      undefined,
      undefined,
      undefined,
      undefined,
      notYou,
    )
  )
    return false;
  const from = new Vector3(0, 0.45, 0).applyMatrix4(table.matrixWorld);
  to.set(x, 0.45, z).applyMatrix4(table.matrixWorld).sub(from);
  const far = to.length();
  return !world.castRay(
    new R.Ray(from, to.divideScalar(far)),
    far + 0.2,
    true,
    undefined,
    undefined,
    undefined,
    undefined,
    notYou,
  );
}
