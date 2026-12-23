import * as THREE from 'three';
import type { MiniGameContext, Vec3 } from '../types';
import { venueYaw } from '../venue';
import type { TableLight } from './light';
import { matMaterial } from './materials';
import { slab } from './mesh';

// Where a table game is set up: on one of the room's games tables, or on a
// folding table of its own when the room has none (positions come from the
// furniture layout, never from this file).

export interface TableSpot {
  /** Middle of the table top, world metres. */
  top: Vec3;
  /** Way the player looks (three.js yaw). */
  yaw: number;
  /** Where the player's stool stands (floor). */
  seat: Vec3;
  /** True when the table has to be brought along. */
  bring: boolean;
}

const HEIGHT = 0.729,
  REACH = 0.68;

export function tableFor(
  ctx: Pick<MiniGameContext, 'tables' | 'venue'>,
  seats: 2 | 4,
): TableSpot {
  const { venue } = ctx;
  const tables = [...(ctx.tables ?? [])].sort(
    (a, b) =>
      Math.abs(a.seats.length - seats) - Math.abs(b.seats.length - seats),
  );
  const table = tables.find((t) => t.seats.length >= 2);
  if (!table) {
    const [x, z] = venue.center,
      yaw = venueYaw(venue);
    return {
      top: [x, venue.y + HEIGHT, z],
      yaw,
      seat: [x + Math.sin(yaw) * REACH, venue.y, z + Math.cos(yaw) * REACH],
      bring: true,
    };
  }
  const [x, y, z] = table.position;
  // Of the two facing stools take the one that looks into the room.
  const view = (s: { yaw: number }) =>
    -Math.sin(s.yaw) * (venue.center[0] - x) -
    Math.cos(s.yaw) * (venue.center[1] - z);
  const [a, b] = table.seats as [
    (typeof table.seats)[number],
    (typeof table.seats)[number],
  ];
  const seat = view(b) > view(a) ? b : a;
  return {
    top: [x, y + table.top, z],
    yaw: seat.yaw,
    seat: seat.position,
    bring: false,
  };
}

/** Mat size: a little inside the 78 cm table top. */
export const MAT = { half: 0.366, thick: 0.0022 };

export function makeMat(light: TableLight, color?: number[]) {
  const mat = new THREE.Mesh(
    slab(MAT.half, MAT.thick, 0.001),
    matMaterial(light, MAT.half, color),
  );
  mat.name = 'table-mat';
  return mat;
}

/** A plain wooden folding table, for places without furniture. */
export function bringTable(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'table-own';
  const wood = new THREE.MeshStandardMaterial({
      color: '#6b4a2e',
      roughness: 0.6,
    }),
    metal = new THREE.MeshStandardMaterial({
      color: '#2b2c2e',
      roughness: 0.45,
      metalness: 0.6,
    });
  const part = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    m: THREE.Material,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  part(0.78, 0.026, 0.78, 0, -0.013, 0, wood);
  for (const x of [-0.33, 0.33])
    for (const z of [-0.33, 0.33])
      part(
        0.035,
        HEIGHT - 0.026,
        0.035,
        x,
        -0.026 - (HEIGHT - 0.026) / 2,
        z,
        metal,
      );
  return group;
}

/** Frees everything a group holds. */
export function release(root: THREE.Object3D) {
  root.removeFromParent();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    (o.geometry as THREE.BufferGeometry).dispose();
    for (const m of [o.material].flat() as THREE.Material[]) m.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}
