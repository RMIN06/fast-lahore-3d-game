import * as THREE from 'three';
import type { Vec3 } from '../types';

// Birds that fly up from the trees when it bangs. The graphics chip moves them:
// each has its tree, its moment and its way.

const COUNT = 70;

export class Flock {
  private readonly mesh: THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.ShaderMaterial
  >;
  constructor(
    parent: THREE.Object3D,
    trees: readonly Vec3[],
    random: () => number,
  ) {
    const g = new THREE.BufferGeometry();
    // Two wings and a short body; the third number says how far out it is.
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        // prettier-ignore
        [0, 0, -0.16, 0, 0, 0.12, -0.42, 0, 0.05,  0, 0, 0.12, 0, 0, -0.16, 0.42, 0, 0.05,  -0.04, 0, -0.2, 0.04, 0, -0.2, 0, 0, 0.26],
        3,
      ),
    );
    const from = new Float32Array(COUNT * 4),
      way = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i += 1) {
      const tree = trees[i % Math.max(1, trees.length)] ?? [0, 0, 0];
      from.set(
        [
          tree[0] + (random() - 0.5) * 7,
          7 + random() * 5,
          tree[2] + (random() - 0.5) * 7,
          random() * 0.9,
        ],
        i * 4,
      );
      const a = Math.floor(i / 9) * 1.3 + random() * 0.9;
      way.set([Math.cos(a), Math.sin(a), 6 + random() * 5, random()], i * 4);
    }
    g.setAttribute('iFrom', new THREE.InstancedBufferAttribute(from, 4));
    g.setAttribute('iWay', new THREE.InstancedBufferAttribute(way, 4));
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uT: { value: -1 },
        uColor: { value: new THREE.Color(0x24211f) },
      },
      vertexShader: /* glsl */ `
attribute vec4 iFrom; attribute vec4 iWay; uniform float uT;
void main(){
  float t = uT - iFrom.w, far = iWay.z * t;
  vec3 p = position * 0.8;
  p.y += abs(position.x) * sin(t * (21.0 + iWay.w * 9.0)) * 1.1 * step(0.05, abs(position.x));
  vec2 to = normalize(iWay.xy + 0.35 * vec2(sin(t * 0.7 + iWay.w * 6.0), cos(t * 0.6 + iWay.w * 9.0)));
  p = vec3(p.x * -to.y - p.z * to.x, p.y, p.x * to.x - p.z * to.y);
  p += iFrom.xyz + vec3(to.x * far, 7.5 * (1.0 - exp(-t * 0.8)) + t * (0.8 + iWay.w), to.y * far);
  gl_Position = t < 0.0 || t > 16.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: `uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0);
#include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, COUNT);
    this.mesh.name = 'flock';
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }
  /** Seconds since the first bang. */
  set(t: number) {
    this.mesh.visible = t > -0.2 && t < 18;
    this.mesh.material.uniforms.uT!.value = t;
  }
}
