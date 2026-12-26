import {
  CanvasTexture,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
} from 'three';
import type { Texture } from 'three';
import type { ClassStage } from './stage';

// Smoke of a computer that gives up: soft wisps that curl, melt together and are
// eaten from the edges, dark where they come out and pale higher up. Pictures
// that face the eye, one draw call, nothing is made anew while they rise.

const MOST = 80;

const VERTEX = /* glsl */ `
attribute vec4 iPlace; attribute vec4 iLook;
varying vec2 vAt; varying vec4 vLook; varying vec2 vTurn;
void main() {
  float c = cos(iLook.x), s = sin(iLook.x);
  vAt = position.xy; vLook = iLook; vTurn = vec2(c, s);
  vec4 eye = modelViewMatrix * vec4(iPlace.xyz, 1.0);
  eye.xy += position.xy * iPlace.w * 0.5;
  // A flat picture must not pass through the eye.
  vLook.w *= smoothstep(0.18, 0.55, -eye.z);
  gl_Position = projectionMatrix * eye;
}`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uPuff;
varying vec2 vAt; varying vec4 vLook; varying vec2 vTurn;
void main() {
  float age = vLook.z, r = length(vAt);
  if (r > 1.0) discard;
  vec2 q = mat2(vTurn.x, vTurn.y, -vTurn.y, vTurn.x) * vAt;
  vec2 own = vec2(vLook.y, fract(vLook.y * 7.13));
  vec2 up = vec2(-vTurn.y, vTurn.x) * 0.045;
  // Slow big folds push the small ones about.
  vec2 fold = texture2D(uPuff, q * 0.16 + own.yx + age * 0.05).rg - 0.5;
  vec2 p = q * 0.2 + own + fold * 0.1;
  float big = texture2D(uPuff, p).r, fine = texture2D(uPuff, p * 2.7 - age * 0.12).g;
  float body = 1.0 - r * r;
  float d = body * 1.25 + (big - 0.5) * 1.9 + (fine - 0.33) * 0.3 - 0.3 - age * 0.5;
  float a = smoothstep(0.0, 1.25, d) * (1.0 - smoothstep(0.45, 1.0, r)) * vLook.w;
  if (a < 0.004) discard;
  // Light from the lamps above: folds that look up are pale.
  float over = texture2D(uPuff, p + up).r;
  float lit = clamp(0.5 + (big - over) * 2.4 + vAt.y * 0.16, 0.0, 1.0);
  vec3 c = mix(vec3(0.055, 0.055, 0.062), vec3(0.42, 0.43, 0.45), lit * mix(0.45, 1.0, min(1.0, age * 2.2)));
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Wisp {
  x: number;
  y: number;
  z: number;
  t: number;
  long: number;
  side: number;
  deep: number;
  rise: number;
  big: number;
  thick: number;
  turn: number;
  spin: number;
  own: number;
}

export class Smoke {
  private readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> | null;
  private readonly place = new InstancedBufferAttribute(
    new Float32Array(MOST * 4),
    4,
  ).setUsage(DynamicDrawUsage);
  private readonly look = new InstancedBufferAttribute(
    new Float32Array(MOST * 4),
    4,
  ).setUsage(DynamicDrawUsage);
  private readonly wisps: Wisp[] = Array.from({ length: MOST }, () => ({
    x: 0,
    y: 0,
    z: 0,
    t: -1,
    long: 1,
    side: 0,
    deep: 0,
    rise: 0.5,
    big: 0.6,
    thick: 1,
    turn: 0,
    spin: 0,
    own: 0,
  }));

  private flying = 0;

  constructor(
    stage: ClassStage,
    private readonly random: () => number,
  ) {
    this.mesh = null;
    if (typeof document === 'undefined') return;
    const g = stage.own(new InstancedBufferGeometry());
    g.setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iPlace', this.place);
    g.setAttribute('iLook', this.look);
    g.instanceCount = 0;
    this.mesh = new Mesh(
      g,
      stage.own(
        new ShaderMaterial({
          name: 'lab-smoke',
          transparent: true,
          depthWrite: false,
          uniforms: { uPuff: { value: stage.own(cloud()) } },
          vertexShader: VERTEX,
          fragmentShader: FRAGMENT,
        }),
      ),
    );
    this.mesh.name = 'smoke';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    // Not in passes with a foreign material (ambient occlusion).
    this.mesh.onBeforeRender = (_r, _s, _c, _g, used) => {
      g.instanceCount = used === this.mesh!.material ? this.flying : 0;
    };
    stage.frame.add(this.mesh);
  }

  /** One wisp comes out here; `thick` 0..1. */
  puff(x: number, y: number, z: number, thick: number, big: number) {
    const w = this.wisps.find((p) => p.t < 0);
    if (!w) return;
    const r = this.random;
    w.x = x;
    w.y = y;
    w.z = z;
    w.t = 0;
    w.long = 2.3 + r() * 1.7;
    w.side = (r() - 0.5) * 0.42;
    w.deep = (r() - 0.5) * 0.2;
    w.rise = 0.62 + r() * 0.3;
    w.big = big * (0.8 + r() * 0.4);
    w.thick = thick;
    w.turn = r() * Math.PI * 2;
    w.spin = (r() - 0.5) * 1.1;
    w.own = r();
  }

  update(dt: number) {
    const { mesh, wisps } = this;
    if (!mesh) return;
    const place = this.place.array,
      look = this.look.array;
    let n = 0;
    for (const w of wisps) {
      if (w.t < 0) continue;
      w.t += dt;
      const k = w.t / w.long;
      if (k >= 1) {
        w.t = -1;
        continue;
      }
      const o = n * 4;
      // Hot air is quick at first, then it spreads.
      const up = w.rise * (1 - Math.exp(-1.5 * w.t)) + 0.09 * w.t;
      place[o] = w.x + w.side * k + Math.sin(w.t * 1.9 + w.own * 40) * 0.05 * k;
      place[o + 1] = w.y + up;
      place[o + 2] = w.z + w.deep * k;
      place[o + 3] = w.big * (0.3 + 1.25 * Math.sqrt(k));
      look[o] = w.turn + w.spin * w.t;
      look[o + 1] = w.own;
      look[o + 2] = k;
      const come = Math.min(1, w.t / 0.14),
        go = 1 - Math.max(0, (k - 0.35) / 0.65);
      look[o + 3] = w.thick * come * go * go;
      n += 1;
    }
    this.place.needsUpdate = this.look.needsUpdate = n > 0;
    this.flying = n;
    mesh.visible = n > 0;
  }
}

/** Folds of a cloud that fit together at the edges: big ones in red, small ones in green. */
function cloud(): Texture {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const image = g.createImageData(N, N);
  let s = 11;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const table = Float32Array.from({ length: 64 * 64 }, r);
  const at = (x: number, y: number, wide: number, shift: number) =>
    table[
      ((((y % wide) + shift) % 64) * 64 + (((x % wide) + shift * 3) % 64)) | 0
    ]!;
  const soft = (k: number) => k * k * (3 - 2 * k);
  const noise = (x: number, y: number, wide: number, shift: number) => {
    const X = (x / N) * wide,
      Y = (y / N) * wide,
      i = Math.floor(X),
      j = Math.floor(Y),
      u = soft(X - i),
      v = soft(Y - j);
    const a = at(i, j, wide, shift),
      b = at(i + 1, j, wide, shift),
      d = at(i, j + 1, wide, shift),
      e = at(i + 1, j + 1, wide, shift);
    return a + (b - a) * u + (d - a + (a - b - d + e) * u) * v;
  };
  for (let y = 0; y < N; y += 1)
    for (let x = 0; x < N; x += 1) {
      let big = 0,
        fine = 0;
      [0.5, 0.27, 0.15, 0.08].forEach((w, i) => {
        big += w * noise(x, y, 4 << i, i * 5);
        // Ridges, not balls: that is what curls look like.
        fine +=
          w * (1 - Math.abs(2 * noise(x, y, 5 << i, 20 + i * 5) - 1) * 1.6);
      });
      const o = (y * N + x) * 4;
      image.data[o] = big * 255;
      image.data[o + 1] = Math.max(0, fine) * 255;
      image.data[o + 3] = 255;
    }
  g.putImageData(image, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
