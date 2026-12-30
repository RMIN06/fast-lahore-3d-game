/**
 * Dev-only: one person in slow steps, many moments in one picture (not in the build):
 *   /src/dev/people/moves.html?id=student_m1&track=dash&from=0.9&every=0.06&n=16&cols=8&view=side
 * as     person (PersonRig, default) or athlete (sports/athlete.ts)
 * track  see tracks.ts; grip = how fast speed changes (m/s²)
 * view   side, front, back, three (from the front and aside); far = distance (m), up = height looked at
 * play   run it live instead
 * still  hems do not swing; wind=x,z blows over the ground (m/s)
 */
import * as THREE from 'three';
import { PEOPLE } from '../../realism/people';
import type { PersonId } from '../../realism/people';
import { CharacterRig } from '../../world/character-mesh';
import { RUN_FROM, WALK_FROM } from '../../systems/character';
import { Players } from '../../minigames/sports/players';
import { Athlete } from '../../minigames/sports/athlete';
import { extra, prepare } from './moves-extra';
import { actFor } from '../../realism/acts';
import type { ActName } from '../../realism/acts';
import type { ClipSet } from '../../realism/people-clips';
import { Track, TRACKS } from './tracks';
import { breeze, drapes } from '../../realism/people-cloth';

const params = new URLSearchParams(location.search);
const num = (key: string, or: number) => Number(params.get(key) ?? or);
const id = (params.get('id') ?? 'student_m1') as PersonId;
const n = num('n', 16),
  cols = num('cols', 8),
  rows = Math.ceil(n / cols);
const HZ = num('hz', 60);
drapes.still = params.has('still');
[breeze.x = 0, breeze.z = 0] = params.get('wind')?.split(',').map(Number) ?? [];

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
document.body.append(renderer.domElement);
renderer.setSize(innerWidth, innerHeight);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9ced6);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8f80, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.6);
sun.position.set(-3, 6, -3);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(1024);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
scene.add(sun, sun.target);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0xa79d8f, roughness: 1 }),
);
ground.receiveShadow = true;
// Lines every quarter of a metre: a foot that slides is seen at once.
const grid = new THREE.GridHelper(60, 240, 0x5a5148, 0x7d7468);
grid.position.y = 0.002;
scene.add(ground, grid);

const views: Record<string, [number, number]> = {
  side: [1, 0],
  front: [0, -1],
  back: [0, 1],
  three: [0.7, -0.7],
  behind: [0.5, 0.85],
};
const [ax, az] = views[params.get('view') ?? 'side']!;
const far = num('far', 4.2);
const camera = new THREE.PerspectiveCamera(
  num('fov', 28),
  innerWidth / cols / (innerHeight / rows),
  0.1,
  100,
);

const plan = TRACKS[params.get('track') ?? 'stopgo']!;
const track = new Track(plan, num('grip', Infinity), (x, z) =>
  extra.ground(x, z),
);
const dt = 1 / HZ;

let move: (t: number) => void;
let ready: () => boolean;
let body: THREE.Object3D;
if (params.get('as') === 'athlete') {
  const players = new Players();
  const who = new Athlete(
    players.figure({ id: 'x', body: 'male', person: id, shirt: '#3b6ea5' }),
    { tracks: {}, width: 0.14, stagger: 0.05 },
  );
  scene.add((body = who.root));
  if (params.get('feel')) Object.assign(who, { feel: params.get('feel') });
  who.place(0, 0, 0, 0);
  prepare(scene, params, who);
  ready = () => who.here;
  move = (t) => {
    const m = track.step(dt);
    who.vx = m.vx;
    who.vz = m.vz;
    who.push(dt, m.vx, m.vz, 1e9);
    who.at.set(m.x, m.y, m.z);
    who.yaw = m.yaw;
    who.look.set(m.x - Math.sin(m.yaw) * 8, 1.4, m.z - Math.cos(m.yaw) * 8);
    extra.athlete?.(who, t, dt);
    who.update(dt);
  };
} else {
  const rig = new CharacterRig(id.startsWith('student_f') ? 'female' : 'male', {
    person: id,
    hair: 'short',
    skinTone: '#b07a52',
    outfitColor: PEOPLE[id].tint[0]!,
  } as ConstructorParameters<typeof CharacterRig>[1]);
  rig.forceLevel = 0;
  scene.add((body = rig.group));
  prepare(scene, params, rig);
  // Reach in on purpose, as the viewer does: the strip waits until the act is loaded.
  const act = params.get('act')?.split(',')[0] as ActName | undefined;
  const inner = rig as unknown as { clips: ClipSet };
  ready = () => rig.ready && (!act || !!actFor(act, inner.clips));
  let last = [0, 0];
  let speed = 0;
  move = (t) => {
    const m = track.step(dt);
    const distance = Math.hypot(m.x - last[0]!, m.z - last[1]!);
    last = [m.x, m.z];
    speed += (distance / dt - speed) * Math.min(1, dt * 10);
    rig.group.position.set(m.x, m.y, m.z);
    rig.group.rotation.y = m.yaw;
    const input = {
      state:
        speed > RUN_FROM
          ? ('run' as const)
          : speed > WALK_FROM
            ? ('walk' as const)
            : ('idle' as const),
      distance,
      dt,
      act: undefined,
    };
    extra.rig?.(rig, input, t, dt);
    rig.move(input);
  };
}

const shoot = (cell: number) => {
  const { yaw } = track.at;
  const { x, z } = body.position;
  const y = track.at.y;
  const c = Math.cos(params.has('fixed') ? 0 : yaw),
    s = Math.sin(params.has('fixed') ? 0 : yaw);
  const up = num('up', 0.92);
  camera.position.set(
    x + (ax * c + az * s) * far,
    y + num('high', 1.1),
    z + (az * c - ax * s) * far,
  );
  camera.lookAt(x, y + up, z);
  sun.position.set(x - 3, y + 6, z - 3);
  sun.target.position.set(x, y, z);
  const w = innerWidth / cols,
    h = innerHeight / rows;
  const left = (cell % cols) * w,
    top = innerHeight - (Math.floor(cell / cols) + 1) * h;
  renderer.setViewport(left, top, w - 2, h - 2);
  renderer.setScissor(left, top, w - 2, h - 2);
  renderer.setScissorTest(true);
  renderer.clear();
  renderer.render(scene, camera);
};

const from = num('from', 0.9),
  every = num('every', 0.07);
let shots = 0;
let time = 0;
const frame = () => {
  if (!ready()) {
    requestAnimationFrame(frame);
    return;
  }
  // Seen once before anything moves: until then a figure counts as far away.
  if (!time) shoot(0);
  if (params.has('play')) {
    move((time += dt));
    shoot(0);
    requestAnimationFrame(frame);
    return;
  }
  while (shots < n) {
    while (time < from + shots * every - 1e-6) move((time += dt));
    shoot(shots);
    shots += 1;
  }
  document.title = 'ready';
};
frame();
