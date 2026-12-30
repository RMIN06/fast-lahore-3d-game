import * as THREE from 'three';
import { loadPerson } from '../../realism/people';
import { STUDENTS } from '../../systems/students';
import { closed, FACE_POINTS } from '../../systems/own-face';
import { finderTriangles, findPoints } from '../../world/face-finder';

// Measures the points of the face finder on the bodies of the students, for
// src/realism/face-points.json: each head is drawn from the front without perspective
// and looked at as a picture of a player would be. To be done again when the bodies change:
// npm run dev, open /src/dev/face/index.html, save window.facePoints.

const ids = [
  ...new Set([
    ...Object.values(STUDENTS.male),
    ...Object.values(STUDENTS.female),
  ]),
];
const [W, H] = [600, 800];
/** Half of what is seen (m). */
const [A, B] = [0.15, 0.2];
/** Roughness of an eye in the mask (art/people.py). */
const EYE = 20;

const pen = new THREE.WebGLRenderer({
  preserveDrawingBuffer: true,
  antialias: true,
});
pen.setSize(W, H);
const people: Record<string, { eyes: number; points: number[] }> = {};
for (const id of ids) {
  const { geometry, ranges, material } = await loadPerson(id);
  const at = geometry.getAttribute('position'),
    mask = geometry.getAttribute('mask'),
    index = geometry.getIndex()!.array,
    [near] = ranges;
  let [eyes, n] = [0, 0];
  for (let k = near!.start; k < near!.start + near!.count; k += 1)
    if (Math.round(mask.getX(index[k]!) * 255) === EYE) {
      eyes += at.getY(index[k]!);
      n += 1;
    }
  eyes /= n;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x99aabb);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xaa9988, 3));
  geometry.setDrawRange(near!.start, near!.count);
  scene.add(
    new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        map: material.map,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      }),
    ),
  );
  const camera = new THREE.OrthographicCamera(-A, A, B, -B, 0.01, 5);
  camera.position.set(0, eyes, -2);
  camera.lookAt(0, eyes, 0);
  pen.render(scene, camera);
  const sheet = document.createElement('canvas');
  [sheet.width, sheet.height] = [W, H];
  const c = sheet.getContext('2d')!;
  c.drawImage(pen.domElement, 0, 0);
  const found = (await findPoints(sheet))?.points;
  if (!found) throw new Error(`No face on ${id}`);
  people[id] = {
    eyes: Math.round(eyes * 1e4) / 1e4,
    points: found.map(
      (v, i) =>
        Math.round((i % 2 ? (1 - 2 * v) * B : (2 * v - 1) * A) * 1e4) / 1e4,
    ),
  };
  c.fillStyle = 'lime';
  for (let i = 0; i < FACE_POINTS; i += 1)
    c.fillRect(found[i * 2]! * W - 1, found[i * 2 + 1]! * H - 1, 2, 2);
  sheet.style.width = '300px';
  document.body.append(sheet);
}
Object.assign(window, {
  facePoints: { triangles: closed(finderTriangles()), people },
});
document.title = 'ready';
