import { Mesh, PlaneGeometry, ShaderMaterial } from 'three';

// What one's own eyes do to the picture: lids that come down, steam of a hot
// glass that rises over everything. One quad in front of the camera.

export class Eyes {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  /** 0 open … 1 shut. */
  lids = 0;
  /** 0..1 */
  steam = 0;
  private time = 0;

  constructor() {
    this.mesh = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uLids: { value: 0 },
          uSteam: { value: 0 },
          uTime: { value: 0 },
        },
        vertexShader: `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `
          uniform float uLids, uSteam, uTime; varying vec2 vAt;
          float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
          float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
          void main() {
            float bow = vAt.x * vAt.x;
            float top = mix(1.75, -0.12, uLids) - bow * 0.42 * (1.0 - uLids);
            float low = mix(-1.55, -0.12, uLids) + bow * 0.3 * (1.0 - uLids);
            float soft = 0.34 - 0.24 * uLids;
            float dark = max(smoothstep(top - soft, top, vAt.y), 1.0 - smoothstep(low, low + soft, vAt.y));
            dark = max(dark, smoothstep(0.93, 1.0, uLids));
            // The skin of a lid is not black: a little warm light comes through.
            vec3 lid = mix(vec3(0.075, 0.028, 0.018), vec3(0.0), abs(vAt.y) * 0.7);
            vec2 p = vec2(vAt.x * 1.7, vAt.y * 1.1);
            float cloud = n(p * 1.6 + vec2(0.3 * sin(uTime * 0.7), -uTime * 0.9)) * 0.6
              + n(p * 3.7 + vec2(uTime * 0.2, -uTime * 1.6)) * 0.4;
            float fog = uSteam * smoothstep(0.62 - uSteam * 0.62, 1.0, cloud + 0.25 * (1.0 - vAt.y));
            fog *= 0.92;
            float a = max(dark, fog);
            if (a < 0.004) discard;
            gl_FragColor = vec4(mix(vec3(0.93, 0.89, 0.83), lid, dark / max(a, 0.001)), a);
          }`,
      }),
    );
    this.mesh.name = 'eyes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 900;
    this.mesh.visible = false;
  }

  update(dt: number) {
    this.time += dt;
    const { uniforms } = this.mesh.material;
    uniforms.uLids!.value = this.lids;
    uniforms.uSteam!.value = this.steam;
    uniforms.uTime!.value = this.time;
    this.mesh.visible = this.lids > 0.01 || this.steam > 0.01;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}
