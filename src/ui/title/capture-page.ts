/**
 * Makes the title picture from the game's own world (never part of the build: only
 * `capture.mjs` in this folder loads it). It draws one high quality view of the campus
 * and a matching depth picture, which the title screen turns back into a 3D view.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { air, installHaze, makeSky } from '../../realism/atmosphere';
import { nearestLamps } from '../../realism/lamps';
import { sharedMaterial, loadWorld } from '../../realism/world';
import { coloursReady, loadDetails } from '../../realism/pictures';
import { skyAt } from '../../systems/sky';

export interface Shot {
  /** Camera x, y, z, then the point it looks at. */
  cam: [number, number, number, number, number, number];
  minutes: number;
  fov: number;
  width: number;
  height: number;
  /** Extra haze per metre, for a winter morning. */
  haze?: number;
  /** Metres where the depth picture turns black. */
  far?: number;
  depth?: boolean;
}

installHaze();
// Every world material ends with the haze code, after leaves are cut out, so the
// depth picture is written there: 1 at the camera, 0 at `uDepthFar` metres.
const depth = { uDepthFar: { value: 0 } };
Object.assign(air, depth);
THREE.ShaderChunk.fog_pars_fragment += `
#ifdef USE_FOG
  uniform float uDepthFar;
#endif`;
THREE.ShaderChunk.fog_fragment += `
#ifdef USE_FOG
  if (uDepthFar > 0.0) gl_FragColor = vec4(vec3(1.0 - sqrt(clamp(length(vFogWorld - cameraPosition) / uDepthFar, 0.0, 1.0))), 1.0);
#endif`;
const renderer = new THREE.WebGLRenderer({
  antialias: false,
  preserveDrawingBuffer: true,
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
const fog = new THREE.FogExp2(0xccc4b8, 0.004);
scene.fog = fog;
scene.add(makeSky());
const room = new THREE.Scene();
room.add(makeSky());
const sun = new THREE.DirectionalLight(0xffffff, 5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(4096);
Object.assign(sun.shadow.camera, {
  left: -60,
  right: 60,
  top: 60,
  bottom: -60,
  near: 10,
  far: 320,
});
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
const world = await loadWorld(
  { plants: 1, grass: 120_000, mirror: 512, aniso: 8 },
  undefined,
);
await coloursReady();
await loadDetails(renderer).all;
scene.add(world.group);
// Plants and flowers arrive a little after the buildings.
await new Promise((done) => setTimeout(done, 2500));

function draw(shot: Shot): string[] {
  const look = skyAt(shot.minutes);
  const camera = new THREE.PerspectiveCamera(
    shot.fov,
    shot.width / shot.height,
    0.1,
    700,
  );
  camera.layers.enable(1);
  camera.position.set(shot.cam[0], shot.cam[1], shot.cam[2]);
  camera.lookAt(shot.cam[3], shot.cam[4], shot.cam[5]);
  camera.updateMatrixWorld();
  air.uSunDir.value.set(...look.direction);
  air.uSunColor.value.setRGB(...look.light);
  air.uHorizon.value.setRGB(...look.horizon);
  air.uMiddle.value.setRGB(...look.middle);
  air.uZenith.value.setRGB(...look.zenith);
  air.uDay.value = look.day;
  air.uStars.value = look.stars;
  air.uGlow.value.set(...look.sun, look.glow);
  nearestLamps(world.lamps, camera.position, look.lamps, air.uLamps.value);
  const lamp = sharedMaterial('lamp', 8);
  lamp.emissive.setRGB(1, 0.38, 0.06); // as in game/Environment.tsx
  lamp.emissiveIntensity = look.lamps * 2.3;
  fog.color.setRGB(...look.horizon);
  fog.density = look.haze + (shot.haze ?? 0);
  renderer.toneMappingExposure = look.exposure;
  sun.color.setRGB(...look.light);
  sun.intensity = look.strength;
  const ahead = camera
    .getWorldDirection(new THREE.Vector3())
    .setY(0)
    .normalize()
    .multiplyScalar(45)
    .add(camera.position);
  sun.target.position.copy(ahead).setY(0);
  sun.position
    .copy(air.uSunDir.value)
    .multiplyScalar(160)
    .add(sun.target.position);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
    room,
    0,
    0.1,
    1000,
  ).texture;
  scene.environmentIntensity = 0.75;
  renderer.setSize(shot.width, shot.height);
  world.update(camera);
  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(shot.width, shot.height, {
      type: THREE.HalfFloatType,
      samples: 4,
    }),
  );
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(
    new UnrealBloomPass(new THREE.Vector2(1, 1), 0.24, 0.6, 1.05),
  );
  composer.addPass(new OutputPass());
  composer.setSize(shot.width, shot.height);
  // Plants choose their detail from the previous frame, so the first one is thrown away.
  composer.render(0.016);
  world.update(camera);
  composer.render(0.016);
  const out = [renderer.domElement.toDataURL('image/png')];
  if (shot.depth) {
    const sky = scene.children[0]!;
    const sprays = scene.getObjectsByProperty('type', 'Points');
    [sky, ...sprays].forEach((o) => (o.visible = false));
    renderer.setClearColor(0x000000, 1);
    depth.uDepthFar.value = shot.far ?? 160;
    renderer.render(scene, camera);
    out.push(renderer.domElement.toDataURL('image/png'));
    depth.uDepthFar.value = 0;
    [sky, ...sprays].forEach((o) => (o.visible = true));
  }
  composer.dispose();
  return out;
}

Object.assign(window, { drawShot: draw });
document.title = 'ready';
