import * as THREE from 'three';

/**
 * Oil or petrol in your face: drops and runs on the picture itself, wiped off
 * in three strokes of a cloth. One plane before the camera, nothing on the page.
 */
export class Splash {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** 0 … 3: how many strokes of the cloth it has seen. */
  wiped = 3;
  private t = 9;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uAspect: { value: 1.78 },
          uWipe: { value: 3 },
          uT: { value: 0 },
          uSeed: { value: 0 },
          uInk: { value: new THREE.Color(0x0b0704) },
          uThick: { value: 0.96 },
        },
        vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `
          varying vec2 vP; uniform float uAspect, uWipe, uT, uSeed, uThick; uniform vec3 uInk;
          float h1(float n) { return fract(sin(n * 91.345 + uSeed * 17.31) * 43758.5453); }
          float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
          float field(vec2 p) {
            float s = 0.0;
            for (int i = 0; i < 26; i++) {
              float k = float(i);
              vec2 c = vec2((h1(k) * 2.0 - 1.0) * uAspect * 0.95, h1(k + 40.0) * 2.0 - 0.95);
              float r = 0.03 + 0.17 * pow(h1(k + 80.0), 3.0);
              // Each drop arrives in its own moment and then runs down.
              float born = 0.10 * h1(k + 120.0);
              float grown = smoothstep(born, born + 0.05, uT);
              float run = min(1.0, max(0.0, uT - 0.25) * (0.25 + h1(k + 160.0))) * r * 3.6;
              vec2 d = p - c;
              float along = clamp(-d.y / max(run, 1e-3), 0.0, 1.0);
              vec2 q = vec2(d.x, d.y + along * run);
              float w = r * mix(1.0, 0.34, sqrt(along) * step(0.001, run));
              s += grown * w * w / (dot(q, q) + 1e-4);
            }
            return s;
          }
          void main() {
            vec2 p = vec2(vP.x * uAspect, vP.y);
            p += 0.02 * (vec2(vn(p * 9.0), vn(p * 9.0 + 7.0)) - 0.5);
            float f = field(p);
            float a = smoothstep(0.92, 1.1, f);
            if (a < 0.004) discard;
            float e = 0.012;
            vec2 g = vec2(field(p + vec2(e, 0.0)) - f, field(p + vec2(0.0, e)) - f) / e;
            float rim = 1.0 - smoothstep(1.0, 2.1, f);
            float light = pow(clamp(dot(normalize(vec3(-g * 0.16, 1.0)), normalize(vec3(-0.5, 0.75, 0.62))), 0.0, 1.0), 26.0);
            vec3 col = uInk * (0.7 + 0.9 * rim) + vec3(0.95, 0.97, 1.0) * light * 0.75;
            // Three strokes: right, left, right; each leaves a little smear.
            float row = floor((1.0 - vP.y) * 1.5);
            float stroke = uWipe - row, x = vP.x * 0.5 + 0.5;
            if (row == 1.0) x = 1.0 - x;
            float gone = smoothstep(x - 0.02, x + 0.05, stroke * 1.12);
            float smear = 0.16 * vn(vec2(vP.x * 3.0, vP.y * 60.0)) * step(uWipe, 2.98);
            a *= mix(uThick, smear, gone);
            gl_FragColor = vec4(col, a);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.name = 'splash';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 90;
    this.mesh.visible = false;
  }
  get on() {
    return this.mesh.visible;
  }
  hit(kind: 'oil' | 'petrol', seed: number) {
    const { uniforms } = this.mesh.material;
    uniforms.uSeed!.value = seed % 97;
    (uniforms.uInk!.value as THREE.Color).setHex(
      kind === 'oil' ? 0x0b0704 : 0x7a4a12,
    );
    uniforms.uThick!.value = kind === 'oil' ? 0.97 : 0.5;
    this.wiped = 0;
    this.t = 0;
    this.mesh.visible = true;
  }
  update(dt: number, aspect: number) {
    if (!this.on) return;
    this.t += dt;
    const { uniforms } = this.mesh.material;
    uniforms.uAspect!.value = aspect;
    uniforms.uT!.value = this.t;
    uniforms.uWipe!.value = this.wiped;
    if (this.wiped >= 3) this.mesh.visible = false;
  }
  /** Where the cloth is in the picture now, −1 … 1. */
  cloth(out: THREE.Vector2): THREE.Vector2 {
    const row = Math.min(2, Math.floor(this.wiped)),
      x = (this.wiped - row) * 2 - 1;
    return out.set(row === 1 ? -x : x, 1 - (row + 0.5) / 1.5);
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}
