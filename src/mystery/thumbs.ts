import {
  AmbientLight,
  DirectionalLight,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { framed } from './frame';
import { buildItem, LIES_FLAT } from './models';

const SIZE = 144;
const done = new Map<string, string>();

/**
 * Small pictures of the found things for the shelf. One renderer draws the
 * missing ones and is given back at once; every picture is made only once.
 */
export function thumbnails(
  ids: readonly string[],
): ReadonlyMap<string, string> {
  const missing = ids.filter((id) => !done.has(id));
  if (!missing.length) return done;
  let gl: WebGLRenderer;
  try {
    gl = new WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    return done;
  }
  gl.setSize(SIZE, SIZE, false);
  const scene = new Scene(),
    camera = new PerspectiveCamera(32, 1, 0.05, 20);
  camera.position.set(0.5, 0.65, 2.15);
  camera.lookAt(0, 0, 0);
  const maker = new PMREMGenerator(gl),
    room = new RoomEnvironment(),
    light = maker.fromScene(room, 0.03);
  scene.environment = light.texture;
  const sun = new DirectionalLight('#ffe2b0', 2);
  sun.position.set(-1.5, 3, 2.5);
  scene.add(sun, new AmbientLight('#ffffff', 0.2));
  for (const id of missing) {
    const thing = buildItem(id),
      holder = framed(thing, LIES_FLAT.has(id));
    scene.add(holder);
    gl.render(scene, camera);
    done.set(id, gl.domElement.toDataURL('image/png'));
    scene.remove(holder);
    thing.dispose();
  }
  light.dispose();
  room.dispose();
  maker.dispose();
  gl.dispose();
  gl.forceContextLoss();
  return done;
}
