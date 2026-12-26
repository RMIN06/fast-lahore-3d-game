import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SpotLight,
  Vector3,
} from 'three';
import type { Object3D, Scene, WebGLRenderer } from 'three';
import { air, TORCH_FAR, TORCH_NEAR } from '../../../realism/atmosphere';
import { roomUniforms } from '../../../realism/rooms-materials';
import { lathe, piece, rot, Workshop } from '../../sports/props';

/** Cosine of the edge of its light. */
const EDGE = 0.86;
/** Sharpness of the shadow picture (px). */
const FINE = 1024;
/** Pictures of the game for one of the shadow. */
const EVERY = 2;
/** Share of its light on walls and floors indoors: they are paler than the ones outside. */
const INSIDE = 0.55;
const AHEAD = new Vector3(0, 0, -1);

/** A steel torch that lies along −z; its lens is at 0, 0, −0.075. */
export function torchModel(shop: Workshop) {
  const group = new Group();
  const turned = rot(-Math.PI / 2);
  const body = shop.painted([
    piece(
      lathe(
        [
          [0, -0.085],
          [0.0165, -0.085],
          [0.0175, -0.08],
          [0.0175, -0.066],
          [0.0155, -0.063],
          [0.0155, 0.02],
          [0.0175, 0.024],
          [0.0175, 0.032],
          [0.027, 0.052],
          [0.0285, 0.056],
          [0.0285, 0.074],
          [0.0245, 0.077],
        ],
        28,
      ),
      0x2c3036,
      0.36,
      0.7,
      undefined,
      turned,
    ),
    // Rings that keep it from slipping, and the button.
    ...Array.from({ length: 9 }, (_, i) =>
      piece(
        lathe(
          [
            [0.0155, 0],
            [0.0166, 0.0015],
            [0.0155, 0.003],
          ],
          24,
        ),
        0x17191c,
        0.6,
        0.3,
        [0, 0, 0.052 - i * 0.0072],
        turned,
      ),
    ),
    piece(
      lathe(
        [
          [0, 0.0045],
          [0.005, 0.0045],
          [0.006, 0],
        ],
        14,
      ),
      0xb3261e,
      0.5,
      0,
      [0, 0.016, -0.028],
    ),
  ]);
  body.castShadow = false;
  const glass = new MeshStandardMaterial({
    color: 0x9aa4a8,
    roughness: 0.15,
    emissive: 0xeaf4ff,
    emissiveIntensity: 0,
  });
  const lens = new Mesh(
    shop.own(
      lathe(
        [
          [0, 0.0755],
          [0.018, 0.075],
          [0.0245, 0.073],
        ],
        24,
      ).applyMatrix4(turned),
    ),
    shop.material('torch-lens', () => glass),
  );
  group.add(body, lens);
  return { group, glass };
}

/**
 * The light of a torch with real shadows. It is not one of the lamps of the
 * scene (a new one would make the graphics chip build every program again):
 * the depth picture is drawn by hand and read in atmosphere.ts.
 */
export class TorchLight {
  private readonly light = new SpotLight();
  private readonly hook: Mesh;
  private seen = -1;
  readonly at = new Vector3(0, -1000, 0);
  readonly dir = new Vector3(0, 0, -1);
  strength = 0;
  shadows = true;

  constructor(parent: Object3D) {
    const { light } = this;
    light.castShadow = true;
    light.distance = TORCH_FAR;
    light.angle = Math.acos(EDGE) + 0.02;
    light.shadow.mapSize.set(FINE, FINE);
    light.shadow.camera.near = TORCH_NEAR;
    light.shadow.radius = 1;
    const g = new BufferGeometry();
    g.setAttribute(
      'position',
      new Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3),
    );
    const hook = (this.hook = new Mesh(
      g,
      new MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
    ));
    hook.name = 'torch-shadow';
    hook.frustumCulled = false;
    hook.renderOrder = -1e6;
    // Before the first thing of the picture is drawn, once a frame.
    hook.onBeforeRender = (renderer, scene, camera) => {
      const { frame } = renderer.info.render;
      // Every second picture is enough: the light moves like a hand.
      if (!this.on || (frame >= this.seen && frame < this.seen + EVERY)) return;
      this.seen = frame;
      this.draw(renderer as WebGLRenderer, scene as Scene, camera);
    };
    parent.add(hook);
  }
  private get on() {
    return this.shadows && this.strength > 0;
  }
  private draw(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: Parameters<WebGLRenderer['render']>[1],
  ) {
    const { light } = this,
      { shadowMap } = renderer;
    if (!shadowMap.enabled) return;
    const due = shadowMap.needsUpdate;
    shadowMap.needsUpdate = true;
    shadowMap.render([light], scene, camera);
    shadowMap.needsUpdate = due;
    if (!light.shadow.map) return;
    air.uTorchMap.value = light.shadow.map.texture;
    air.uTorchAt.value.copy(light.shadow.matrix);
    air.uTorchShade.value = 0.93;
  }
  /** Hands place, direction and strength to the picture. */
  shine() {
    const { light, at, dir } = this;
    air.uTorch.value.set(at.x, at.y, at.z, this.strength);
    air.uTorchDir.value.set(dir.x, dir.y, dir.z, EDGE);
    // The way leads through the halls of the blocks: their walls see it as well.
    roomUniforms.uTorchIn.value = this.strength > 0 ? INSIDE : 0;
    if (!this.on) air.uTorchShade.value = 0;
    light.position.copy(at);
    light.target.position.copy(at).add(dir);
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
  }
  /** The turn of a torch that lies along −z and points there. */
  turn(out: Quaternion) {
    return out.setFromUnitVectors(AHEAD, this.dir);
  }
  dispose() {
    air.uTorch.value.set(0, -1000, 0, 0);
    air.uTorchShade.value = 0;
    air.uTorchMap.value = null;
    roomUniforms.uTorchIn.value = 0;
    this.light.shadow.dispose();
    this.light.dispose();
    this.hook.geometry.dispose();
    (this.hook.material as MeshBasicMaterial).dispose();
    this.hook.removeFromParent();
  }
}
