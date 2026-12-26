import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Camera, Object3D } from 'three';
import { air, NOISE_GLSL } from '../../realism/atmosphere';
import { TEXT } from '../kit/props';

// The whisper: a thread of light with sparks and torn-off words, and the mist
// of a story that is told, which hides the campus around the stage.

const LONG = 120,
  SPARKS = 150,
  WORDS = 9;
const side = new Vector3(),
  way = new Vector3(),
  to = new Vector3();
const COLORS = ['#ffd27a', '#ff9d6e', '#ff6fa0', '#c17bff'] as const;

interface Word {
  sprite: Sprite;
  age: number;
  vx: number;
  vz: number;
}

export class Whisper {
  readonly group = new Group();
  readonly head = new Vector3();
  /** 0 the truth … 3 the maddest: warmer and wilder every time. */
  heat = 0;
  /** 0 gone, 1 there. */
  glow = 0;
  want = 0;
  private readonly trail: Vector3[] = Array.from(
    { length: LONG },
    () => new Vector3(),
  );
  private filled = 0;
  private since = 0;
  private time = 0;
  private readonly pos = new Float32Array(LONG * 2 * 3);
  private readonly ribbon: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly bits: Points<BufferGeometry, ShaderMaterial>;
  private readonly bit = new Float32Array(SPARKS * 3);
  private readonly bitLook = new Float32Array(SPARKS * 2);
  private readonly bitV = new Float32Array(SPARKS * 3);
  private readonly bitAge = new Float32Array(SPARKS).fill(9);
  private nextBit = 0;
  private owed = 0;
  private readonly words: Word[] = [];
  private readonly textures: CanvasTexture[] = [];
  private nextWord = 0;
  private wordIn = 0.6;

  constructor(
    parent: Object3D,
    private readonly random: () => number,
    words: readonly string[],
  ) {
    const g = new BufferGeometry();
    g.setAttribute(
      'position',
      new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage),
    );
    const share = new Float32Array(LONG * 2 * 2);
    const index: number[] = [];
    for (let i = 0; i < LONG; i += 1) {
      share.set([i / (LONG - 1), -1, i / (LONG - 1), 1], i * 4);
      if (i)
        index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    g.setAttribute('share', new BufferAttribute(share, 2));
    g.setIndex(index);
    const uniforms = {
      uTime: { value: 0 },
      uShine: { value: 0 },
      uTint: { value: new Color() },
    };
    this.ribbon = new Mesh(
      g,
      new ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        vertexShader:
          'attribute vec2 share; varying vec2 vS; void main() { vS = share; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uTime, uShine; uniform vec3 uTint; varying vec2 vS;
          void main() {
            float d = abs(vS.y), tail = pow(1.0 - clamp(vS.x, 0.0, 1.0), 1.3);
            float pulse = 0.75 + 0.25 * sin(vS.x * 46.0 + uTime * 16.0);
            float core = smoothstep(0.16, 0.05, d), halo = exp(-d * d * 7.0) * (1.0 - smoothstep(0.8, 1.0, d));
            vec3 c = mix(uTint, vec3(1.0, 0.97, 0.88), core * 0.85);
            float a = (core * 0.95 + halo * 0.5 * pulse) * tail * uShine;
            if (a < 0.004) discard;
            gl_FragColor = vec4(c, a);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.ribbon.frustumCulled = false;
    this.ribbon.renderOrder = 5;
    const b = new BufferGeometry();
    b.setAttribute(
      'position',
      new BufferAttribute(this.bit, 3).setUsage(DynamicDrawUsage),
    );
    b.setAttribute(
      'look',
      new BufferAttribute(this.bitLook, 2).setUsage(DynamicDrawUsage),
    );
    this.bits = new Points(
      b,
      new ShaderMaterial({
        uniforms: { uTint: uniforms.uTint, uHigh: { value: 720 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader:
          'attribute vec2 look; varying float vA; uniform float uHigh; void main() { vA = look.y; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(64.0, look.x * uHigh * projectionMatrix[1][1] / max(0.2, -p.z)); }',
        fragmentShader:
          'uniform vec3 uTint; varying float vA; void main() { vec2 d = gl_PointCoord - 0.5; float r = length(d); float star = exp(-r * r * 34.0) + 0.6 * exp(-abs(d.x * d.y) * 900.0) * smoothstep(0.5, 0.1, r); gl_FragColor = vec4(mix(uTint, vec3(1.0), 0.4 * star), star * vA); if (gl_FragColor.a < 0.01) discard; }',
      }),
    );
    this.bits.frustumCulled = false;
    this.bits.renderOrder = 6;
    this.group.name = 'npc:whisper';
    this.group.add(this.ribbon, this.bits);
    for (let i = 0; i < WORDS; i += 1) {
      const map = paint(words[i % words.length]!);
      this.textures.push(map);
      const sprite = new Sprite(
        new SpriteMaterial({
          map,
          transparent: true,
          depthWrite: false,
          opacity: 0,
          // The fog of the campus needs values that a sprite does not have.
          fog: false,
        }),
      );
      sprite.visible = false;
      sprite.renderOrder = 7;
      this.group.add(sprite);
      this.words.push({ sprite, age: 9, vx: 0, vz: 0 });
    }
    parent.add(this.group);
  }

  /** Jumps somewhere without drawing a line to it. */
  start(p: Vector3): void {
    this.head.copy(p);
    this.filled = 0;
    this.want = 1;
  }
  /** A word tears off at a point and floats up. */
  word(p: Vector3, big = 1): void {
    const w = this.words[this.nextWord]!;
    this.nextWord = (this.nextWord + 1) % WORDS;
    w.age = 0;
    w.vx = (this.random() - 0.5) * 0.9;
    w.vz = (this.random() - 0.5) * 0.9;
    w.sprite.position.copy(p);
    w.sprite.userData.big = big;
    w.sprite.visible = true;
  }
  burst(p: Vector3, count: number, speed = 2.4): void {
    for (let i = 0; i < count; i += 1) this.spark(p, speed);
  }
  private spark(p: Vector3, speed: number): void {
    const i = this.nextBit;
    this.nextBit = (i + 1) % SPARKS;
    const { random } = this;
    this.bit.set([p.x, p.y, p.z], i * 3);
    this.bitV.set(
      [
        (random() - 0.5) * speed,
        (random() - 0.3) * speed,
        (random() - 0.5) * speed,
      ],
      i * 3,
    );
    this.bitAge[i] = 0;
    this.bitLook[i * 2] = 0.06 + random() * 0.12;
  }

  update(dt: number, camera: Camera, screen = 720): void {
    this.time += dt;
    this.glow += (this.want - this.glow) * Math.min(1, dt * 5);
    const { ribbon, bits, trail, head } = this;
    const u = ribbon.material.uniforms;
    u.uTime!.value = this.time;
    u.uShine!.value = this.glow;
    (u.uTint!.value as Color).set(COLORS[Math.min(3, Math.round(this.heat))]!);
    bits.material.uniforms.uHigh!.value = screen;
    ribbon.visible = this.glow > 0.01;
    // The trail: a point every few centimetres of way, or it would shrink in a slow picture.
    if (!this.filled) {
      for (const p of trail) p.copy(head);
      this.filled = 1;
    }
    this.since += dt;
    if (this.since > 0.014) {
      this.since = 0;
      const last = trail.pop()!;
      last.copy(head);
      trail.unshift(last);
    } else trail[0]!.copy(head);
    for (let i = 0; i < LONG; i += 1) {
      const p = trail[i]!,
        q = trail[Math.min(LONG - 1, i + 1)]!;
      way.subVectors(q, p);
      if (way.lengthSq() < 1e-8) way.set(0, 0.001, 0);
      to.subVectors(camera.position, p);
      side.crossVectors(way, to).normalize();
      if (!Number.isFinite(side.x)) side.set(0, 1, 0);
      // It waves behind the head like smoke.
      const s = i / LONG;
      const wave = Math.sin(i * 0.17 - this.time * 5) * 0.12 * s,
        lift = Math.cos(i * 0.11 - this.time * 3.4) * 0.14 * s;
      const w =
        0.17 * (1 - s * 0.75) * (0.9 + 0.2 * Math.sin(this.time * 9 + i * 0.4));
      const x = p.x + side.x * wave,
        y = p.y + side.y * wave + lift,
        z = p.z + side.z * wave;
      this.pos.set(
        [
          x - side.x * w,
          y - side.y * w,
          z - side.z * w,
          x + side.x * w,
          y + side.y * w,
          z + side.z * w,
        ],
        i * 6,
      );
    }
    ribbon.geometry.getAttribute('position').needsUpdate = true;

    if (this.want > 0) {
      this.owed += dt * 42;
      while (this.owed > 1) {
        this.owed -= 1;
        this.spark(head, 0.7);
      }
      this.wordIn -= dt;
      if (this.wordIn < 0) {
        this.wordIn = 1.5 - 0.28 * this.heat + this.random() * 0.5;
        this.word(head, 0.8);
      }
    }
    for (let i = 0; i < SPARKS; i += 1) {
      const t = (this.bitAge[i]! += dt);
      this.bitLook[i * 2 + 1] = t < 1.1 ? (1 - t / 1.1) * 0.95 : 0;
      for (let k = 0; k < 3; k += 1)
        this.bit[i * 3 + k]! += this.bitV[i * 3 + k]! * dt;
      this.bitV[i * 3 + 1]! -= dt * 0.9;
    }
    bits.geometry.getAttribute('position').needsUpdate = true;
    bits.geometry.getAttribute('look').needsUpdate = true;
    for (const w of this.words) {
      if (!w.sprite.visible) continue;
      w.age += dt;
      const t = w.age / 2.4;
      if (t >= 1) {
        w.sprite.visible = false;
        continue;
      }
      const { sprite } = w;
      sprite.position.x += w.vx * dt;
      sprite.position.z += w.vz * dt;
      sprite.position.y += (0.75 - 0.3 * t) * dt;
      const big =
        (sprite.userData.big as number) * (0.45 + 0.4 * Math.min(1, t * 6));
      sprite.scale.set(big * 1.9, big * 0.475, 1);
      sprite.material.rotation = Math.sin(w.age * 2 + w.vx * 9) * 0.12;
      sprite.material.opacity = Math.min(1, t * 9) * (1 - t) ** 0.7;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.ribbon.geometry.dispose();
    this.ribbon.material.dispose();
    this.bits.geometry.dispose();
    this.bits.material.dispose();
    for (const w of this.words) w.sprite.material.dispose();
    for (const t of this.textures) t.dispose();
  }
}

function paint(text: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 96;
  const g = c.getContext('2d');
  if (g) {
    g.font = `italic 700 50px ${TEXT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(70,20,60,.8)';
    g.shadowBlur = 10;
    g.fillStyle = '#fff3d6';
    g.fillText(text, 192, 48, 360);
    g.shadowBlur = 0;
    g.fillText(text, 192, 48, 360);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** The mist round a story: walls of slow coloured fog, open to the sky. */
export class Mist {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  /** 0 open campus, 1 closed. */
  thick = 0;
  want = 0;
  speed = 1;
  private time = 0;
  constructor(parent: Object3D, radius = 14.5) {
    this.mesh = new Mesh(
      new SphereGeometry(radius, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.6),
      new ShaderMaterial({
        side: BackSide,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uNoise: air.uNoise,
          uDay: air.uDay,
          uTime: { value: 0 },
          uThick: { value: 0 },
          uLow: { value: new Color('#f3d9c2') },
          uTop: { value: new Color('#b9a3d8') },
        },
        vertexShader:
          'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 vP; uniform float uTime, uThick, uDay; uniform vec3 uLow, uTop;
          ${NOISE_GLSL}
          void main() {
            float a = atan(vP.z, vP.x) / 6.28318;
            float up = max(vP.y, 0.0);
            // Two layers that turn against each other; the seam of the angle is hidden by the mirror.
            float m = abs(a) * 2.0;
            float n = nFbm(vec2(m * 5.0 + uTime * 0.05, up * 4.0 - uTime * 0.07));
            float k = nFbm(vec2(m * 9.0 - uTime * 0.06, up * 7.0 + uTime * 0.03) + 4.0);
            float cloud = n * 0.65 + k * 0.35;
            float wall = 1.0 - smoothstep(0.25, 0.85, up + (cloud - 0.5) * 0.5);
            float alpha = clamp(wall * 1.25 - 0.05 + (cloud - 0.5) * 0.3, 0.0, 1.0) * uThick;
            vec3 c = mix(uLow, uTop, clamp(up * 1.5 + (cloud - 0.5) * 0.9, 0.0, 1.0));
            c *= 0.86 + 0.28 * cloud;
            gl_FragColor = vec4(c * mix(0.25, 1.0, uDay), alpha);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.name = 'npc:rumour-mist';
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }
  update(dt: number): void {
    this.time += dt * this.speed;
    this.thick += (this.want - this.thick) * Math.min(1, dt * 3.2);
    const u = this.mesh.material.uniforms;
    u.uTime!.value = this.time;
    u.uThick!.value = this.thick;
    this.mesh.visible = this.thick > 0.01;
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
