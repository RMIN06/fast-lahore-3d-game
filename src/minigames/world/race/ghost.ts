import { AdditiveBlending, Color, ShaderMaterial } from 'three';
import type { Mesh, Object3D } from 'three';
import { useAppStore } from '../../../state/app-store';
import { DEFAULT_AVATAR } from '../../../systems/save';
import { CharacterRig } from '../../../world/character-mesh';
import type { MotionInput } from '../../../realism/people-motion';
import type { Vec3 } from '../../types';

/** Bright at the edges, clear in the middle, like breath on glass. */
const glass = (color: number) =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uColor: { value: new Color(color) }, uShow: { value: 1 } },
    vertexShader: /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying float vEdge; varying float vHigh;
void main(){
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 eye = modelViewMatrix * vec4(transformed, 1.0);
  vec3 n = normalize(normalMatrix * objectNormal);
  vEdge = 1.0 - abs(dot(n, normalize(-eye.xyz)));
  vHigh = transformed.y;
  gl_Position = projectionMatrix * eye;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor; uniform float uShow; varying float vEdge; varying float vHigh;
void main(){
  float a = 0.1 + 0.75 * vEdge * vEdge;
  gl_FragColor = vec4(uColor * a * uShow, 1.0);
  #include <colorspace_fragment>
}`,
  });

/** A runner one can see through. */
export class Ghost {
  private readonly rig: CharacterRig;
  private readonly material: ShaderMaterial;
  private readonly motion: MotionInput = { state: 'idle', distance: 0, dt: 0 };

  constructor(
    parent: Object3D,
    color: number,
    private readonly eye: Object3D,
  ) {
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    this.rig = new CharacterRig(avatar.body, avatar);
    this.material = glass(color);
    this.dress();
    parent.add(this.rig.group);
  }
  /** The person's own cloth is shared with others: only this copy changes. */
  private readonly wear = (o: Object3D) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || mesh.material === this.material) return;
    mesh.material = this.material;
    mesh.castShadow = false;
  };
  private dress() {
    this.rig.group.traverse(this.wear);
  }
  update(at: Vec3, yaw: number, speed: number, dt: number) {
    const { group } = this.rig;
    group.position.set(...at);
    const turn = Math.atan2(
      Math.sin(yaw - group.rotation.y),
      Math.cos(yaw - group.rotation.y),
    );
    group.rotation.y += turn * Math.min(1, dt * 10);
    const m = this.motion;
    m.state = speed > 2.6 ? 'run' : speed > 0.3 ? 'walk' : 'idle';
    m.distance = speed * dt;
    m.dt = dt;
    this.rig.move(m);
    this.dress();
    // Never in the way: right in front of the eyes it fades.
    const far = group.position.distanceTo(this.eye.position);
    this.material.uniforms.uShow!.value = Math.max(
      0.12,
      Math.min(1, (far - 1) / 2.5),
    );
  }
  dispose() {
    this.rig.group.removeFromParent();
    this.rig.dispose();
    this.material.dispose();
  }
}
