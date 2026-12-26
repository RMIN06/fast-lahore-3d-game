import * as THREE from 'three';
import type { Vec3 } from '../types';
import { Beacon } from '../world/marks';

/** One cup of chai on its saucer. It steams. */
export class Cup {
  private readonly steam: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly mark: Beacon;
  private last = 0;
  constructor(
    parent: THREE.Object3D,
    readonly at: Vec3,
  ) {
    const group = new THREE.Group();
    const china = new THREE.MeshStandardMaterial({
      color: 0xf6f3ec,
      roughness: 0.22,
      side: THREE.DoubleSide,
    });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, y: number) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.y = y;
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
    // A piece of table that came down with it.
    add(
      new THREE.BoxGeometry(0.62, 0.05, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.7 }),
      0.32,
    );
    add(
      new THREE.BoxGeometry(0.3, 0.3, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x9d9484, roughness: 1 }),
      0.15,
    );
    add(
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.05, 0],
          [0.085, 0.014],
        ].map(([x, y]) => new THREE.Vector2(x!, y!)),
        28,
      ),
      china,
      0.347,
    );
    add(
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.026, 0],
          [0.034, 0.012],
          [0.043, 0.045],
          [0.046, 0.075],
        ].map(([x, y]) => new THREE.Vector2(x!, y!)),
        28,
      ),
      china,
      0.355,
    );
    const ear = add(new THREE.TorusGeometry(0.02, 0.005, 6, 14), china, 0.395);
    ear.position.x = 0.056;
    const tea = add(
      new THREE.CircleGeometry(0.043, 24).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xa8693a, roughness: 0.15 }),
      0.42,
    );
    tea.castShadow = false;
    this.steam = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.42).translate(0, 0.21, 0),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uT: { value: 0 } },
        vertexShader: `varying vec2 vAt; void main(){ vAt = uv; vec4 e = modelViewMatrix * vec4(0.0, position.y, 0.0, 1.0); e.x += position.x; gl_Position = projectionMatrix * e; }`,
        fragmentShader: `uniform float uT; varying vec2 vAt;
void main(){ float x = vAt.x - 0.5 + 0.13 * sin(vAt.y * 7.0 - uT * 2.2) * vAt.y;
float a = smoothstep(0.2, 0.0, abs(x)) * smoothstep(0.0, 0.12, vAt.y) * (1.0 - vAt.y) * (0.6 + 0.4 * sin(vAt.y * 13.0 - uT * 3.1 + x * 9.0));
gl_FragColor = vec4(vec3(1.0), a * 0.5); }`,
      }),
    );
    this.steam.position.y = 0.42;
    group.add(this.steam);
    group.position.set(...at);
    parent.add(group);
    this.mark = new Beacon(parent, 0xffd27a, 0.8, 7);
    this.mark.move([at[0], at[1] + 0.05, at[2]]);
  }
  update(t: number) {
    this.steam.material.uniforms.uT!.value = t;
    this.mark.update(Math.max(0, Math.min(0.1, t - this.last)));
    this.last = t;
  }
  dispose() {}
}
