/**
 * World viewer for art checks: /lawns.html?parts=north,block-A&q=medium&cam=x,y,z,tx,ty,tz&hour=16.5
 * Without `cam`, fly with W A S D + Q E, drag to look. The game itself uses the same modules.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { air, installHaze, makeSky } from './atmosphere';
import { time } from './materials';
import { coloursReady, loadDetails } from './pictures';
import { loadWorld, PARTS } from './world';

const LEVELS = {
  low: {
    dpr: 0.8,
    shadow: 1024,
    msaa: 0,
    mirror: 0,
    grass: 9000,
    plants: 0.55,
  },
  medium: {
    dpr: 1,
    shadow: 2048,
    msaa: 2,
    mirror: 0,
    grass: 36000,
    plants: 0.8,
  },
  high: {
    dpr: 1.5,
    shadow: 4096,
    msaa: 4,
    mirror: 512,
    grass: 110000,
    plants: 1,
  },
};
const params = new URLSearchParams(location.search);
const q =
  LEVELS[(params.get('q') ?? 'medium') as keyof typeof LEVELS] ?? LEVELS.medium;
const cam = params.get('cam')?.split(',').map(Number) ?? [2, 1.7, 3, 15, 4, 50];

installHaze();
const renderer = new THREE.WebGLRenderer({
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(q.dpr);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xccc4b8, 0.004);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 700);
camera.layers.enable(1);
camera.rotation.order = 'YXZ';
scene.add(makeSky());
const skyScene = new THREE.Scene();
skyScene.add(makeSky());
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
  skyScene,
  0,
  0.1,
  1000,
).texture;
scene.environmentIntensity = 0.75;

const sun = new THREE.DirectionalLight(air.uSunColor.value, 5.2);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(q.shadow);
Object.assign(sun.shadow.camera, {
  left: -55,
  right: 55,
  top: 55,
  bottom: -55,
  near: 10,
  far: 320,
});
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

const names = params.get('parts')?.split(',') ?? PARTS;
const world = await loadWorld(
  { plants: q.plants, grass: q.grass, mirror: q.mirror, aniso: 8 },
  names,
);
await coloursReady();
await loadDetails(renderer).all;
scene.add(world.group);

camera.position.set(cam[0]!, cam[1]!, cam[2]!);
camera.lookAt(cam[3]!, cam[4]!, cam[5]!);
const keys = new Set<string>();
addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('pointermove', (e) => {
  if (!e.buttons) return;
  camera.rotation.y -= e.movementX * 0.003;
  camera.rotation.x = THREE.MathUtils.clamp(
    camera.rotation.x - e.movementY * 0.003,
    -1.5,
    1.5,
  );
});

const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: q.msaa,
  }),
);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1.1));
composer.addPass(new OutputPass());
const resize = () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(innerWidth, innerHeight);
};
addEventListener('resize', resize);
resize();

const stats = document.getElementById('stats')!;
let last = performance.now(),
  frames = 0,
  since = last,
  total = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time.value += dt;
  const f = Number(keys.has('KeyW')) - Number(keys.has('KeyS')),
    s = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
  const up = Number(keys.has('KeyE')) - Number(keys.has('KeyQ')),
    v = keys.has('ShiftLeft') ? 30 : 8;
  camera.translateZ(-f * v * dt);
  camera.translateX(s * v * dt);
  camera.position.y += up * v * dt;
  // The shadow box sits in front of the camera, snapped so edges do not crawl.
  const ahead = camera
    .getWorldDirection(new THREE.Vector3())
    .setY(0)
    .normalize()
    .multiplyScalar(35)
    .add(camera.position);
  sun.target.position.set(
    Math.round(ahead.x / 4) * 4,
    0,
    Math.round(ahead.z / 4) * 4,
  );
  sun.position
    .copy(air.uSunDir.value)
    .multiplyScalar(160)
    .add(sun.target.position);
  world.update(camera);
  renderer.info.reset();
  composer.render(dt);
  frames++;
  // scripts/shot.mjs waits for this flag.
  if (++total === 12) document.title = 'ready';
  if (now - since > 1000) {
    stats.textContent = `${Math.round((frames * 1000) / (now - since))} fps  ${renderer.info.render.calls} calls  ${(renderer.info.render.triangles / 1e6).toFixed(2)}M tris`;
    frames = 0;
    since = now;
  }
});
