import * as THREE from 'three';

/** A bolt from the clouds to the ground, far away, for as long as the flash lasts. */
const FAR = 290,
  TOP = 170;

export class Lightning {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly places: THREE.BufferAttribute;
  private last = 0;
  private shown = false;

  constructor() {
    const g = new THREE.BufferGeometry(),
      most = 90;
    this.places = new THREE.BufferAttribute(new Float32Array(most * 4 * 3), 3);
    this.places.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.places);
    const side = new Float32Array(most * 4),
      index: number[] = [];
    for (let i = 0; i < most; i += 1) {
      side.set([-1, 1, 1, -1], i * 4);
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    g.setAttribute('side', new THREE.BufferAttribute(side, 1));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: { uBright: { value: 0 } },
        vertexShader: `attribute float side; varying float vSide; void main(){ vSide = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uBright; varying float vSide; void main(){ float d = 1.0 - abs(vSide); gl_FragColor = vec4(mix(vec3(0.45, 0.5, 1.0), vec3(1.0), smoothstep(0.55, 0.9, d)), uBright * (d * d * 0.5 + smoothstep(0.6, 0.85, d))); }`,
      }),
    );
    this.mesh.name = 'rain';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 28;
    this.mesh.visible = false;
  }

  /** `at`: when the last flash came, `far` how far (m), `bright` 0..1 what is left of it. */
  update(camera: THREE.Camera, at: number, far: number, bright: number): void {
    if (at && at !== this.last) {
      this.last = at;
      // Every second one or so is only sheet lightning behind the clouds.
      this.shown = far < 1700;
      if (this.shown) this.draw(camera);
    }
    this.mesh.visible = this.shown && bright > 0.04;
    this.mesh.material.uniforms.uBright!.value = Math.min(1, bright * 1.6);
  }

  private draw(camera: THREE.Camera): void {
    const e = camera.matrixWorld.elements,
      // Somewhere in front, not always in the middle.
      way = Math.atan2(-e[10]!, -e[8]!) + (Math.random() - 0.5) * 1.5,
      across = [-Math.sin(way), Math.cos(way)] as const,
      mid = [
        e[12]! + Math.cos(way) * FAR,
        e[14]! + Math.sin(way) * FAR,
      ] as const;
    let n = 0;
    const piece = (a: number[], b: number[], w: number) => {
      if (n >= this.places.count / 4) return;
      [a, a, b, b].forEach((p, i) => {
        const s = i === 0 || i === 3 ? -w : w;
        this.places.setXYZ(
          n * 4 + i,
          mid[0] + across[0] * (p[0]! + s),
          p[1]!,
          mid[1] + across[1] * (p[0]! + s),
        );
      });
      n += 1;
    };
    const run = (x: number, y: number, to: number, w: number, lean: number) => {
      let from = [x, y];
      while (from[1]! > to && n < 86) {
        const next = [
          from[0]! + (Math.random() - 0.5) * 15 + lean,
          from[1]! - 4 - Math.random() * 8,
        ];
        piece(from, next, w);
        if (w > 0.6 && Math.random() < 0.22)
          run(
            next[0]!,
            next[1]!,
            next[1]! - 25 - Math.random() * 40,
            w * 0.45,
            (Math.random() < 0.5 ? -1 : 1) * 5,
          );
        from = next;
      }
    };
    run((Math.random() - 0.5) * 30, TOP, 0, 1.1, (Math.random() - 0.5) * 3);
    this.places.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, n * 6);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
