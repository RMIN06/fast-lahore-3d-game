/**
 * Dev-only: people in different clothes side by side (not in the build):
 *   /src/dev/people/wardrobe.html?looks=[["female","short","#a3142e",{"cloth":"block"}], ...]&yaw=0.4&cols=6
 * near  distance (m); up  height looked at; skin  number of the skin tone
 */
import * as THREE from 'three';
import { statePose, proportions } from '../../systems/character';
import { SKIN_TONES } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { Wear } from '../../systems/wardrobe';
import { CharacterRig } from '../../world/character-mesh';

type Row = [Avatar['body'], Avatar['hair'], string, Wear?, number?];
const params = new URLSearchParams(location.search);
const num = (key: string, or: number) => Number(params.get(key) ?? or);
const looks = JSON.parse(params.get('looks') ?? '[]') as Row[];
const cols = num('cols', Math.min(looks.length, 6));
const rows = Math.ceil(looks.length / cols);
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setSize(innerWidth, innerHeight);
renderer.setScissorTest(true);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9c0c8);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8f80, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(-3, 5, 4);
scene.add(sun);
const w = innerWidth / cols,
  h = innerHeight / rows;
const camera = new THREE.PerspectiveCamera(22, w / h, 0.1, 50);
const up = num('up', 0.93),
  near = num('near', 5.2);
camera.position.set(0, up + 0.15, near);
camera.lookAt(0, up, 0);
const rigs = looks.map(([body, hair, outfitColor, wear, skin]) => {
  const skinTone = SKIN_TONES[skin ?? num('skin', 1)]!;
  const rig = new CharacterRig(body, { hair, skinTone, outfitColor, wear });
  rig.group.rotation.y = Math.PI - num('yaw', 0.42);
  rig.forceLevel = num('level', 0) as 0 | 1 | 2;
  rig.group.visible = false;
  scene.add(rig.group);
  return rig;
});
const draw = () => {
  rigs.forEach((rig, i) => {
    rig.applyPose(statePose(proportions('male'), 'idle', 1));
    rig.group.visible = true;
    const x = (i % cols) * w,
      y = innerHeight - (Math.floor(i / cols) + 1) * h;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.render(scene, camera);
    rig.group.visible = false;
  });
  if (rigs.every((r) => r.ready)) document.title = 'ready';
  requestAnimationFrame(draw);
};
draw();
