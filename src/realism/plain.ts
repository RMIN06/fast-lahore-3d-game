import * as THREE from 'three';
import { plainLook } from './materials';

/**
 * Many things outside are painted in one plain colour, each colour with a material of its
 * own: a draw call each. Here they become one mesh per part whose corners carry colour,
 * roughness and metalness (material `plain` in materials.ts). The picture stays the same.
 */

/** Meshes a game takes pieces out of by their name (src/minigames/sports/worldcut.ts). */
export const ALONE = new Set(['white', 'net', 'cream', 'galv', 'terracotta']);

/** Joins the plain meshes of a freshly loaded model into one; what is left over stays as it is. */
export function joinPlain(
  scene: THREE.Object3D,
  material: () => THREE.Material,
  /** Names that are to keep their own mesh, e.g. because they throw no shadow. */
  leave: ReadonlySet<string>,
): THREE.Mesh | undefined {
  const found: { mesh: THREE.Mesh; look: THREE.MeshStandardMaterial }[] = [];
  scene.updateMatrixWorld(true);
  const home = scene.matrixWorld.clone().invert(),
    place = new THREE.Matrix4();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const { name } = o.material as THREE.Material;
    if (ALONE.has(name) || leave.has(name) || !o.geometry.index) return;
    const look = plainLook(name);
    if (look) found.push({ mesh: o as THREE.Mesh, look });
  });
  if (found.length < 2) return undefined;
  let corners = 0,
    length = 0;
  for (const { mesh } of found) {
    corners += mesh.geometry.getAttribute('position').count;
    length += mesh.geometry.index!.count;
  }
  const position = new Float32Array(corners * 3),
    normal = new Int8Array(corners * 4),
    color = new Uint16Array(corners * 4).fill(65535),
    surface = new Uint8Array(corners * 4),
    index = new (corners > 65535 ? Uint32Array : Uint16Array)(length);
  const p = new THREE.Vector3(),
    turn = new THREE.Matrix3();
  let at = 0,
    next = 0;
  for (const { mesh, look } of found) {
    const g = mesh.geometry,
      from = g.getAttribute('position'),
      up = g.getAttribute('normal'),
      own = look.vertexColors ? g.getAttribute('color') : undefined,
      list = g.index!;
    place.multiplyMatrices(home, mesh.matrixWorld);
    turn.getNormalMatrix(place);
    for (let i = 0; i < list.count; i += 1) index[next++] = list.getX(i) + at;
    for (let i = 0; i < from.count; i += 1, at += 1) {
      p.fromBufferAttribute(from, i)
        .applyMatrix4(place)
        .toArray(position, at * 3);
      p.fromBufferAttribute(up, i).applyMatrix3(turn).normalize();
      for (let k = 0; k < 3; k += 1) {
        normal[at * 4 + k] = Math.round(p.getComponent(k) * 127);
        const tone = look.color.toArray()[k]! * (own?.getComponent(i, k) ?? 1);
        color[at * 4 + k] = Math.round(Math.min(1, tone) * 65535);
      }
      surface[at * 4] = Math.round(look.roughness * 255);
      surface[at * 4 + 1] = Math.round(look.metalness * 255);
    }
    mesh.removeFromParent();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  out.setAttribute('color', new THREE.BufferAttribute(color, 4, true));
  out.setAttribute('surface', new THREE.BufferAttribute(surface, 4, true));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  const joined = new THREE.Mesh(out, material());
  joined.name = 'plain';
  scene.add(joined);
  return joined;
}
