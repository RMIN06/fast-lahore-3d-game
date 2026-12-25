/**
 * Art check for the sports (dev server only, not part of the build):
 *   /src/minigames/sports/preview.html?gear            all equipment on a table
 *   /src/minigames/sports/preview.html?game=cricket&mode=batting&parts=south
 * The page never runs by itself: window.sport.step(seconds) plays on and
 * window.sport.draw() shows the picture, so screenshots are repeatable.
 */
import * as THREE from 'three';
import campusJson from '../../../data/campus.json';
import minigamesJson from '../../../data/minigames.json';
import { air, installHaze, makeSky } from '../../realism/atmosphere';
import { loadPart } from '../../realism/world';
import { InputState } from '../../systems/input-map';
import { hash, rng } from '../../systems/npc';
import { loadCampus } from '../../world/campus-loader';
import { interiorLayouts } from '../../world/interiors';
import { MINIGAMES } from '../registry';
import type { Vec3 } from '../types';
import { venueOf } from '../venue';
import { Athlete } from './athlete';
import type { Motion, Stance } from './athlete';
import * as motions from './motion';
import * as cricket from './motion-cricket';
import { Players } from './players';
import { Workshop, trianglesOf } from './props';
import { Stage } from './stage';

const params = new URLSearchParams(location.search);
installHaze();
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xccc4b8, 0.004);
const camera = new THREE.PerspectiveCamera(
  50,
  innerWidth / innerHeight,
  0.02,
  500,
);
scene.add(makeSky());
const sky = new THREE.Scene();
sky.add(makeSky());
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
  sky,
  0,
  0.1,
  1000,
).texture;
scene.environmentIntensity = 0.75;
const sun = new THREE.DirectionalLight(air.uSunColor.value, 5.2);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const light = (x: number, z: number, r: number) => {
  Object.assign(sun.shadow.camera, {
    left: -r,
    right: r,
    top: r,
    bottom: -r,
    near: 1,
    far: 200,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.target.position.set(x, 0, z);
  sun.position
    .copy(air.uSunDir.value)
    .multiplyScalar(80)
    .add(sun.target.position);
};

const api: Record<string, unknown> = { THREE, scene, camera, renderer };
(window as unknown as { sport: typeof api }).sport = api;
api.draw = () => {
  renderer.render(scene, camera);
  return renderer.info.render.triangles;
};
api.cam = (
  x: number,
  y: number,
  z: number,
  tx: number,
  ty: number,
  tz: number,
  fov = 50,
) => {
  camera.position.set(x, y, z);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(tx, ty, tz);
};

for (const p of params.get('parts')?.split(',').filter(Boolean) ?? []) {
  const part = await loadPart(p, 8);
  if (part) scene.add(part.group);
}

if (params.has('gear')) {
  const shop = new Workshop();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x8d8a82, roughness: 0.9 }),
  );
  floor.receiveShadow = true;
  scene.add(floor);
  const items: Record<string, THREE.Object3D> = {
    cricketBall: shop.ball('cricket'),
    futsalBall: shop.ball('futsal'),
    basketBall: shop.ball('basketball'),
    tableBall: shop.ball('tabletennis'),
    shuttle: shop.shuttle(),
    bat: shop.bat(0xb3261e),
    wicket: shop.wicket(0.1).group,
    racket: shop.racket(0xb2202a, 0xe9e6df),
    paddle: shop.paddle(),
    pad: shop.pad(0.42, 1),
    glove: shop.glove(1),
    keeperGlove: shop.keeperGlove(1),
    helmet: shop.helmet(0.119, 0x16324f),
    cap: shop.cap(0.119, 0x1c4d33),
    ring: shop.ring(0.23, 0.375),
    table: shop.table(0.76),
  };
  api.items = items;
  api.triangles = Object.fromEntries(
    Object.entries(items).map(([k, o]) => [k, trianglesOf(o)]),
  );
  const put = (
    k: string,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    items[k]!.position.set(x, y, z);
    items[k]!.rotation.set(rx, ry, rz);
    scene.add(items[k]!);
  };
  put('cricketBall', -0.3, 0.0364, 0, 0.5, 0.4, 0.5);
  put('tableBall', -0.21, 0.02, 0.06, 0.5, 0, 0.3);
  put('shuttle', -0.12, 0.028, 0.02, 0, 0.6, -Math.PI / 2 + 0.35);
  put('futsalBall', 0.06, 0.101, 0, 0.3, 0.5, 0);
  put('basketBall', 0.36, 0.12, 0, 0.5, 0.6, 0.2);
  put('bat', -0.75, 0.16, 0, 0, 0, 0);
  put('racket', 0.75, 0.1, 0, 0, -0.35, 0);
  put('paddle', 1.0, 0.07, 0.05, 0, 0.3, 0);
  put('wicket', -1.15, 0, 0, 0, 0.9, 0);
  put('pad', 1.3, 0.45, 0, 0, 0.3, 0);
  put('glove', 1.55, 0.12, 0, 0, 0.2, 0);
  put('keeperGlove', 1.55, 0.42, 0, 0, 0.2, 0);
  put('helmet', 1.85, 0.25, 0, 0, 0.5, 0);
  put('cap', 2.2, 0.12, 0, 0, 0.5, 0);
  put('ring', -1.8, 0.5, 0, 0.35, 0.5, 0);
  put('table', 0, 0, -2.6);
  light(0, 0, 4);
}
// ?cast: everybody who can play, side by side, from the front and from behind.
if (params.has('cast')) {
  const cast = new Players();
  const n = 14;
  for (let i = 0; i < n; i += 1) {
    const back = i % 2;
    const f = cast.figure({
      id: `cast-${i >> 1}`,
      body: i < n / 2 ? 'male' : 'female',
      shirt: '#2f6fb0',
    });
    f.group.position.set((i >> 1) * 0.9, 0, back ? 1.6 : 0);
    f.group.rotation.y = back ? Math.PI : 0;
    scene.add(f.group);
  }
  await cast.ready;
  light(2.7, 0, 7);
}
// ?pose=OVERHEAD&stance=RACKET_READY&hold=racket: one motion as a strip of pictures.
const pose = params.get('pose');
if (pose) {
  const shop = new Workshop();
  const players = new Players();
  const all = { ...motions, ...cricket } as unknown as Record<
    string,
    Motion & Stance
  >;
  const m = all[pose]!;
  const a = new Athlete(
    players.figure({ id: 'x', body: 'male', shirt: '#b8442f' }),
    all[params.get('stance') ?? 'EASY']!,
  );
  await players.ready;
  const held = params.get('hold') as 'racket' | 'paddle' | 'bat' | null;
  if (held)
    a.holdThing(
      held === 'racket'
        ? shop.racket(0xb2202a, 0xe9e6df)
        : held === 'paddle'
          ? shop.paddle()
          : shop.bat(0x8c2a22),
    );
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x7f8577, roughness: 0.9 }),
  );
  floor.receiveShadow = true;
  scene.add(floor, a.root);
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.03),
    new THREE.MeshBasicMaterial({ color: 0xff00ff }),
  );
  scene.add(dot);
  light(0, 0, 3);
  a.place(0, 0, 0, 0);
  for (let i = 0; i < 60; i += 1) a.update(1 / 60);
  // Each column is one moment: from the front right above, from the side below.
  const n = Number(params.get('n') ?? 10);
  const walk = params.get('walk')?.split(',').map(Number);
  api.strip = () => {
    const w = innerWidth / n,
      h = innerHeight / 2;
    renderer.setScissorTest(true);
    renderer.shadowMap.autoUpdate = true;
    const seconds = walk ? 1.1 : m.seconds;
    if (!walk) {
      a.play(m);
      if (m.meet) dot.position.copy(a.meetPoint(m, new THREE.Vector3()));
    }
    let t = 0;
    for (let i = 0; i < n; i += 1) {
      const at = (i / (n - 1)) * seconds;
      while (t < at - 1e-6) {
        const d = Math.min(1 / 120, at - t);
        if (walk) a.push(d, walk[0]!, walk[1]!, 1e3);
        a.update(d);
        t += d;
      }
      for (const row of [0, 1]) {
        const c = a.at;
        const [x, z] = row ? [3.4, -0.4] : [-1.7, -3.1];
        camera.aspect = w / h;
        camera.fov = 38;
        camera.updateProjectionMatrix();
        camera.position.set(c.x + x, 1.4, c.z + z);
        camera.lookAt(c.x, 1.05, c.z);
        renderer.setViewport(i * w, (1 - row) * h, w, h);
        renderer.setScissor(i * w, (1 - row) * h, w, h);
        light(c.x, c.z, 3);
        renderer.render(scene, camera);
      }
    }
  };
}
// ?game=badminton&mode=quick&parts=cafe: a real session with scripted input.
const game = params.get('game');
// No walking player here, so no walls for them either.
Stage.prototype.enclose = () => {};
if (game) {
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  const layouts = interiorLayouts(campus);
  const def = minigamesJson.games.find((g) => g.id === game)!;
  const venue = venueOf(
    campus,
    layouts,
    def.venue as { area?: string; space?: string },
  )!;
  const holder = new THREE.Group();
  holder.name = 'minigame';
  scene.add(holder);
  const input = new InputState();
  input.setContext('minigame');
  const me = {
    feet: [venue.center[0], venue.y, venue.center[1]] as Vec3,
    yaw: 0,
    pitch: 0,
  };
  if (!params.has('parts')) {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x8d8a82, roughness: 0.8 }),
    );
    floor.position.set(venue.center[0], venue.y, venue.center[1]);
    floor.receiveShadow = true;
    scene.add(floor);
  }
  const session = MINIGAMES[game as keyof typeof MINIGAMES].start(
    {
      R: undefined as never,
      world: undefined as never,
      scene: holder,
      camera,
      input,
      renderer,
      player: {
        feet: () => [...me.feet] as Vec3,
        teleport: (p) => (me.feet = [...p] as Vec3),
        yaw: () => me.yaw,
        pitch: () => me.pitch,
        setYaw: (y) => (me.yaw = y),
        action: () => {},
        collider: undefined as never,
      },
      venue,
      random: rng(hash(params.get('seed') ?? 'preview')),
      data: undefined,
      listen: () => {},
      focus: () => undefined,
      shelves: [],
    },
    params.get('mode') ?? 'quick',
  );
  const stage = (session as unknown as { stage: Stage }).stage;
  await stage.players.ready;
  const own = params.get('light')?.split(',').map(Number);
  Object.assign(api, { session, input, me, venue });
  type Script = (session: unknown, input: InputState, t: number) => void;
  let t = 0;
  /** Play on; `script` presses the buttons before every frame. */
  api.step = (seconds: number, script?: Script, dt = 1 / 60) => {
    for (let left = seconds; left > 1e-6; left -= dt) {
      script?.(session, input, t);
      input.frame((t + Math.min(dt, left)) * 1000, Math.min(dt, left), me);
      session.update(Math.min(dt, left));
      t += Math.min(dt, left);
    }
    return { t, hud: session.hud(), result: session.result() };
  };
  const at = new THREE.Vector3();
  /** n pictures, `every` seconds apart, in a grid. */
  api.film = (
    n: number,
    cols: number,
    every: number,
    script?: Script,
    view?: number[],
  ) => {
    const rows = Math.ceil(n / cols),
      w = innerWidth / cols,
      h = innerHeight / rows;
    renderer.setScissorTest(true);
    const huds: unknown[] = [];
    for (let i = 0; i < n; i += 1) {
      if (i) (api.step as (s: number, f?: Script) => void)(every, script);
      stage.p(own?.[0] ?? 0, own?.[1] ?? 0, 0, at);
      light(at.x, at.z, own?.[2] ?? 9);
      camera.aspect = w / h;
      if (view) {
        // Another camera for checking: a, b, height, then what it looks at.
        const from = stage.p(view[0]!, view[1]!, view[2]!);
        camera.position.copy(from);
        camera.fov = view[6] ?? 45;
        camera.lookAt(stage.p(view[3]!, view[4]!, view[5]!));
      }
      camera.updateProjectionMatrix();
      const x = (i % cols) * w,
        y = innerHeight - (Math.floor(i / cols) + 1) * h;
      renderer.setViewport(x, y, w, h);
      renderer.setScissor(x, y, w, h);
      renderer.render(scene, camera);
      huds.push(session.hud().status);
    }
    return huds;
  };
}
document.title = 'ready';
