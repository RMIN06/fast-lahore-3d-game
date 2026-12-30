import { pointInPolygon } from '../systems/campus-geometry';
import { atOnce, inSlices } from '../systems/slices';
import type { Vec2 } from '../types/campus';
import { loadedCampus } from '../world/campus';
import { outdoorBaseAt } from '../world/interiors';
import { LAWN_HEIGHT } from '../world/outdoor';
import {
  groundAt,
  isClear,
  isOpenWay,
  isPrayerPlace,
} from '../stories/kit/ground';
import { groupPhoto } from './data';
import { CAMERA_AWAY } from './formation';

// Where the photo is taken: the free middle of the lawn nearest to the
// fountain, found from the campus data. The fountain stands behind the group.

export type Vec3 = [number, number, number];
export interface PhotoPlace {
  /** Middle of the group, on the grass. */
  at: Vec3;
  /** Yaw of the friends when they look at the camera (0 faces -z). */
  yaw: number;
  /** Where one stands to take the picture. */
  camera: Vec3;
  /** Where somebody late comes running from, with nothing in the way. */
  far: Vec3;
}

/** Free grass round the middle, and between it and the camera (m). */
export const ROOM = 2.5;
const PATH_ROOM = 1.2,
  GRID = 0.5;

const middle = (p: Vec2[]): Vec2 => [
  p.reduce((s, c) => s + c[0], 0) / p.length,
  p.reduce((s, c) => s + c[1], 0) / p.length,
];
const area = (id: string): Vec2[] => {
  const polygon = loadedCampus.campus.areas.find((a) => a.id === id)?.polygon;
  if (!polygon) throw new Error(`data/group-photo.json: no area ${id}`);
  return polygon as Vec2[];
};
/** The fountain the lawn lies beside: the game looks here whether somebody is near. */
export const photoLandmark = (): Vec2 =>
  middle(area(groupPhoto().place.beside));

const grass = (x: number, z: number, room: number): boolean => {
  const y = groundAt(x, z, 0);
  return (
    Math.abs(y - outdoorBaseAt(x, z) - LAWN_HEIGHT) < 0.01 &&
    isClear([x, y, z], room)
  );
};

/** Free grass everywhere in a circle. */
function freeCircle(x: number, z: number, radius: number): boolean {
  if (!grass(x, z, 0.4)) return false;
  for (let r = radius; r > 0.3; r -= 0.7)
    for (let k = 0; k < 16; k += 1) {
      const a = (k * Math.PI) / 8;
      if (!grass(x + Math.sin(a) * r, z + Math.cos(a) * r, 0.4)) return false;
    }
  return true;
}

function* find(): Generator<undefined, PhotoPlace | undefined> {
  const { place } = groupPhoto();
  const lawn = area(place.area);
  const [fx, fz] = photoLandmark();
  const n = Math.ceil(place.within / GRID);
  const spots: [far: number, x: number, z: number][] = [];
  for (let i = -n; i <= n; i += 1)
    for (let k = -n; k <= n; k += 1) {
      const far = Math.hypot(i, k) * GRID;
      if (far <= place.within) spots.push([far, fx + i * GRID, fz + k * GRID]);
    }
  spots.sort((a, b) => a[0] - b[0]);
  for (const [far, x, z] of spots) {
    yield;
    if (!pointInPolygon([x, z], lawn)) continue;
    if (isPrayerPlace(x, z, place.awayFromPrayer)) continue;
    if (!freeCircle(x, z, ROOM)) continue;
    // Away from the fountain, a little to one side if a tree is in the way.
    for (const side of [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45]) {
      const a = Math.atan2(x - fx, z - fz) + side;
      const step = (d: number): Vec3 => {
        const px = x + Math.sin(a) * d,
          pz = z + Math.cos(a) * d;
        return [px, groundAt(px, pz, 0), pz];
      };
      let open = far > ROOM;
      for (let d = ROOM; open && d <= CAMERA_AWAY; d += 0.5) {
        const [px, , pz] = step(d);
        open = grass(px, pz, PATH_ROOM);
      }
      if (!open) continue;
      const at: Vec3 = [x, groundAt(x, z, 0), z];
      const yaw = Math.atan2(-Math.sin(a), -Math.cos(a));
      return { at, yaw, camera: step(CAMERA_AWAY), far: yield* runUp(at) };
    }
  }
  return undefined;
}

/** The far end of the longest open way over the grass, up to 16 m. */
function* runUp(at: Vec3): Generator<undefined, Vec3> {
  let best: Vec3 = at,
    most = 0;
  for (let k = 0; k < 48; k += 1) {
    yield;
    const a = (k * Math.PI) / 24;
    for (let d = 6; d <= 16; d += 0.5) {
      const x = at[0] + Math.sin(a) * d,
        z = at[2] + Math.cos(a) * d;
      const p: Vec3 = [x, groundAt(x, z, 0), z];
      if (!grass(x, z, 0.5) || !isOpenWay(at, p, 0.45)) break;
      if (d > most) [best, most] = [p, d];
    }
  }
  return best;
}

let found: { place: PhotoPlace | undefined } | undefined;
/** Looked for once; undefined when nothing fits any more after a change of the campus. */
export const photoPlace = (): PhotoPlace | undefined =>
  (found ??= { place: atOnce(find()) }).place;
/** The same in small pieces: looked for at once it stops the picture for a third of a second. */
export async function seekPhotoPlace(): Promise<PhotoPlace | undefined> {
  if (!found) {
    const place = await inSlices(find(), undefined, () => 3);
    found ??= { place };
  }
  return found.place;
}
