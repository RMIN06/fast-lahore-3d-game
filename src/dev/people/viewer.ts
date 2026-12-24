/**
 * Dev-only viewer for the people (not in the build), used with scripts/shot.mjs:
 *   /src/dev/people/index.html?ids=student_m1,guard&clip=Walk&t=0.25&cam=0,1.6,-1,0,1.55,0&fov=35
 * ids     people in a row (default: all), gap = spacing, turn = degrees each one turns
 * clip/t  freeze a clip at a fraction of its length; a list of t values repeats the person per value
 *         (clip=Pray: t is a frame of people-prayer.ts, not a fraction)
 * act     freeze an act instead of a clip (t as above), with what it puts in the hands: act=cafe.sip
 *         with=social.shake&apart=0.95 adds a partner opposite, who does that at the same moment (use turn=90)
 *         ids=a,b&pair makes two different people do it: a with b
 * pad     a belly this much bigger (m), to try an act on a heavier body
 *         the pack of the tests is there as example.wave, example.shake and example.glass
 * state   run the live state machine instead (idle, walk, run, sit...), after `secs` seconds
 * crowd   n people spread over 5 to 45 m, as in the game, with its level limits
 */
import * as THREE from 'three';
import { air, installHaze, makeSky } from '../../realism/atmosphere';
import { CLIP_NAMES, mixClip } from '../../realism/people-clips';
import type { ClipName } from '../../realism/people-clips';
import { PEOPLE, PersonRig } from '../../realism/people';
import type { Level, PersonId } from '../../realism/people';
import type { AnimState } from '../../systems/character';
import { bellyOut } from '../../realism/people-meet';
import { actFor, actSpec } from '../../realism/acts';
import type { ActName, HeldSpec } from '../../realism/acts';
import { HeldThings } from '../../realism/held';
import {
  EXAMPLE_ACTS,
  EXAMPLE_BOXES,
  EXAMPLE_URL,
} from '../../../tests/fixtures/acts-example';
import '../acts';

const params = new URLSearchParams(location.search);
const num = (key: string, or: number) => Number(params.get(key) ?? or);
const all = Object.keys(PEOPLE) as PersonId[];
const ids = (params.get('ids')?.split(',') as PersonId[] | undefined) ?? all;
const cam = params.get('cam')?.split(',').map(Number) ?? [
  0, 1.5, -6, 0, 0.95, 0,
];
const act = params.get('act') as ActName | null;
const partner = params.get('with') as ActName | null;
window.__acts!.register('example', EXAMPLE_URL, EXAMPLE_ACTS, EXAMPLE_BOXES);
const clip = params.get('clip') as ClipName | 'Pray' | null;
const times = params.get('t')?.split(',').map(Number) ?? [0];
const state = (params.get('state') ?? 'idle') as AnimState;
const speed = num('speed', state === 'run' ? 4.8 : state === 'walk' ? 1.4 : 0);

installHaze();
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;
document.body.append(renderer.domElement);
renderer.setSize(innerWidth, innerHeight);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xccc4b8, 0.004);
const camera = new THREE.PerspectiveCamera(
  num('fov', 40),
  innerWidth / innerHeight,
  0.05,
  700,
);
camera.position.set(cam[0]!, cam[1]!, cam[2]!);
camera.lookAt(cam[3]!, cam[4]!, cam[5]!);
const sunAt = params.get('sun')?.split(',').map(Number) ?? [-0.62, 0.62, -0.6];
air.uSunDir.value.set(sunAt[0]!, sunAt[1]!, sunAt[2]!).normalize();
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
sun.shadow.mapSize.setScalar(2048);
const half = params.has('crowd') ? 30 : 4;
Object.assign(sun.shadow.camera, {
  left: -half,
  right: half,
  top: half,
  bottom: -half,
  near: 1,
  far: 80,
});
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.position.copy(air.uSunDir.value).multiplyScalar(40);
scene.add(sun);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x9b8f80, roughness: 0.95 }),
);
ground.receiveShadow = true;
scene.add(ground);

const rigs: PersonRig[] = [];
const held = new HeldThings(scene);
const place = (id: PersonId, x: number, z: number, turn: number, i: number) => {
  const rig = new PersonRig(id, ((i * 0.37) % 1) + 0.01);
  rig.group.position.set(x, 0, z);
  rig.group.rotation.y = turn;
  if (params.has('lod')) rig.forceLevel = num('lod', 0) as Level;
  const tints = PEOPLE[id].tint;
  const outfit =
    params.get('outfit') ?? tints[params.has('crowd') ? i % tints.length : 0]!;
  const [r, g, b] = PEOPLE[id].skin as [number, number, number];
  rig.tint(
    new THREE.Color(outfit),
    params.has('skin')
      ? new THREE.Color(params.get('skin')!)
      : new THREE.Color().setRGB(r, g, b),
  );
  if (params.has('look')) rig.lookAt = camera.position;
  scene.add(rig.group);
  rigs.push(rig);
};
const crowd = num('crowd', 0);
if (crowd)
  for (let i = 0; i < crowd; i += 1) {
    const d = 5 + 40 * (i / crowd) ** 1.2;
    const a = Math.sin(i * 12.9898) * 0.5;
    place(ids[i % ids.length]!, Math.sin(a) * d, Math.cos(a) * d, i * 2.4, i);
    rigs[i]!.minLevel = i < 5 ? 0 : i < 19 ? 1 : 2;
  }
else {
  const row =
    clip || act
      ? ids.flatMap((id) => times.map((t) => [id, t] as const))
      : ids.map((id) => [id, 0] as const);
  const gap = num('gap', 0.9);
  row.forEach(([id], i) =>
    place(
      id,
      (i - (row.length - 1) / 2) * -gap,
      0,
      (num('turn', 0) * Math.PI) / 180,
      i,
    ),
  );
  if (partner)
    for (const [i, one] of [...rigs].entries()) {
      const { position, rotation } = one.group;
      const apart = num('apart', 0.95);
      place(
        params.has('pair')
          ? row[(i + times.length) % row.length]![0]
          : row[i]![0],
        position.x - Math.sin(rotation.y) * apart,
        position.z - Math.cos(rotation.y) * apart,
        rotation.y + Math.PI,
        i,
      );
      const other = rigs.at(-1)!;
      other.partner = one;
      one.partner = other;
    }
}
/** Push the front of the body out around the navel, on geometry of its own. */
const padded = new Set<PersonRig>();
const pad = (rig: PersonRig, by: number) => {
  if (padded.has(rig)) return;
  padded.add(rig);
  rig.group.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const geometry = (o.geometry as THREE.BufferGeometry).clone();
    const at = geometry.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      if (Math.abs(x) > 0.24 || z > 0.06) continue;
      const k = Math.exp(-(((y - 1.02) / 0.17) ** 2) - (x / 0.17) ** 2);
      at.setZ(i, z - by * k);
    }
    o.geometry = geometry;
    (rig as unknown as { belly: number }).belly = bellyOut(at, 1);
  });
};
/** Show one moment of an act; false until its pack is there. */
const freeze = (rig: PersonRig, name: ActName, at: number): boolean => {
  const inner = rig as unknown as {
    pose: Parameters<typeof mixClip>[0];
    clips: Parameters<typeof actFor>[1];
    motion: { held: readonly HeldSpec[]; heldAt: number };
    solve: () => void;
  };
  const wanted = actFor(name, inner.clips);
  if (!wanted) return false;
  const seconds = at * wanted.clip.duration * 0.99999;
  mixClip(inner.pose, wanted.clip, seconds, 1);
  inner.motion.held = wanted.held;
  inner.motion.heldAt = seconds;
  inner.solve();
  const meet = actSpec(name)?.meet;
  if (params.has('pad')) pad(rig, num('pad', 0.1));
  if (meet) rig.touch(meet, seconds);
  held.add(rig);
  return true;
};

const stats = document.getElementById('stats')!;
let frames = 0;
const step = 1 / 60;
const warmup = Math.round(num('secs', 1) / step);
const frame = () => {
  requestAnimationFrame(frame);
  if (!rigs.every((r) => r.ready)) return;
  if (params.has('wire'))
    rigs.forEach((r) => {
      (
        (r.group.children[0] as THREE.Mesh)
          .material as THREE.MeshStandardMaterial
      ).wireframe = true;
    });
  const seconds = frames === 0 ? warmup : 1;
  if (act) {
    held.begin();
    const half = partner ? rigs.length / 2 : rigs.length;
    const shown = rigs.map((rig, i) =>
      freeze(rig, i < half ? act : partner!, times[(i % half) % times.length]!),
    );
    held.end();
    if (shown.includes(false)) return;
  } else if (clip && (clip === 'Pray' || CLIP_NAMES.includes(clip))) {
    if (frames < 3)
      rigs.forEach((rig, i) => {
        // Reach in on purpose: a tool may freeze a clip, the game never does.
        const inner = rig as unknown as {
          pose: Parameters<typeof mixClip>[0];
          clips: { clips: Record<ClipName, Parameters<typeof mixClip>[1]> };
          motion: { phone: number };
          blink: number;
          solve: () => void;
        };
        const c = clip === 'Pray' ? rig.prayer() : inner.clips.clips[clip];
        mixClip(
          inner.pose,
          c,
          times[i % times.length]! *
            (clip === 'Pray' ? 1 : c.duration * 0.99999),
          1,
        );
        inner.motion.phone = clip === 'Phone' ? 1 : 0;
        inner.blink = num('blink', 0);
        inner.solve();
      });
  } else if (!params.has('freeze') || frames === 0)
    for (let k = 0; k < seconds; k += 1)
      for (const [i, rig] of rigs.entries())
        rig.move({
          state,
          distance: speed * step,
          dt: step,
          activity: (params.get('activity') ?? 'none') as
            'none' | 'talk' | 'phone',
          turning: i < 0 ? 1 : 0,
        });
  renderer.info.reset();
  renderer.render(scene, camera);
  frames += 1;
  if (frames === 8) {
    const { calls, triangles } = renderer.info.render;
    stats.textContent = params.has('quiet')
      ? ''
      : `${calls} calls ${triangles} tris (sky and ground included)`;
    console.warn(
      `people ${rigs.length}: ${calls} calls, ${triangles} triangles`,
    );
    document.title = 'ready';
  }
};
frame();
