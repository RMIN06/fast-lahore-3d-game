import {
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  PlaneGeometry,
  RepeatWrapping,
  Shape,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TableLight } from './light';
import { fragment, ROUGH, vertex } from './materials';

// What lies round a board while people play: tea, a notebook, a phone, a plate
// of biscuits. Own shapes in metres with colours in the corners; everything of
// one table becomes a single mesh, so that a full table costs one draw call.
// A thing stands on y = 0 with its middle at the origin until it is placed.

/** One part: colour and how rough it is (0 mirror … 1 chalk). */
export function part(
  g: BufferGeometry,
  color: string,
  rough = 0.6,
): BufferGeometry {
  const shape = g.index ? g.toNonIndexed() : g;
  if (shape !== g) g.dispose();
  const c = new Color(color);
  const n = shape.getAttribute('position').count;
  const tint = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) tint.set([c.r, c.g, c.b, rough], i * 4);
  shape.deleteAttribute('uv');
  if (!shape.getAttribute('normal')) shape.computeVertexNormals();
  shape.setAttribute('tint', new Float32BufferAttribute(tint, 4));
  return shape;
}
export function join(parts: readonly BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries([...parts])!;
  for (const p of parts) p.dispose();
  return whole;
}
export const turned = (
  profile: readonly (readonly [r: number, y: number])[],
  n = 28,
) =>
  new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    n,
  );
/** A flat box with round corners and a soft edge, lying on the table. */
export function block(
  w: number,
  h: number,
  d: number,
  corner = 0.004,
  edge = 0.0008,
): BufferGeometry {
  const s = new Shape(),
    x = w / 2 - edge,
    y = d / 2 - edge,
    r = Math.min(corner, x, y);
  s.moveTo(-x + r, -y).lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return new ExtrudeGeometry(s, {
    depth: h - edge * 2,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments: 2,
    curveSegments: 5,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, edge, 0);
}

const TEA = '#a8683a';

/** A glass of doodh patti: the tea is the colour one sees, the glass is thin. */
export function teaGlass(full = 0.82): BufferGeometry {
  const h = 0.082,
    y = 0.006 + (h - 0.006) * full,
    r = (at: number) => 0.0235 + 0.0085 * (at / h);
  return join([
    part(
      turned([
        [0, 0.006],
        [r(0.006) - 0.0016, 0.006],
        [r(y) - 0.0014, y],
      ]),
      TEA,
      0.12,
    ),
    // Skin of the milk on top, a little lighter at the rim.
    part(
      new CircleGeometry(r(y) - 0.0014, 28)
        .rotateX(-Math.PI / 2)
        .translate(0, y, 0),
      '#c08550',
      0.22,
    ),
    part(
      turned([
        [0, 0],
        [0.0225, 0],
        [0.0235, 0.0012],
        [0.0232, 0.006],
        [0, 0.006],
      ]),
      '#b9c3c0',
      0.08,
    ),
    part(
      turned([
        [r(y), y + 0.001],
        [r(h), h - 0.001],
        [r(h) - 0.0008, h],
        [r(h) - 0.0018, h - 0.001],
        [r(y) - 0.0016, y + 0.001],
      ]),
      '#cfd8d4',
      0.06,
    ),
  ]);
}

/** Cup and saucer. */
export function teaCup(color = '#e9e3d4'): BufferGeometry {
  return join([
    part(
      turned([
        [0, 0.001],
        [0.022, 0],
        [0.03, 0.003],
        [0.058, 0.0125],
        [0.0572, 0.0138],
        [0.03, 0.0055],
        [0, 0.0045],
      ]),
      color,
      0.2,
    ),
    part(
      turned([
        [0.019, 0.005],
        [0.021, 0.007],
        [0.029, 0.022],
        [0.0355, 0.046],
        [0.037, 0.059],
        [0.0362, 0.0597],
        [0.0345, 0.056],
        [0.0335, 0.048],
      ]),
      color,
      0.18,
    ),
    part(
      turned([
        [0.0362, 0.049],
        [0.0374, 0.0535],
      ]),
      '#2f6f78',
      0.25,
    ),
    part(
      new CircleGeometry(0.0342, 28)
        .rotateX(-Math.PI / 2)
        .translate(0, 0.05, 0),
      '#b97c49',
      0.2,
    ),
    part(
      new TorusGeometry(0.0145, 0.0032, 7, 16).translate(0.043, 0.034, 0),
      color,
      0.2,
    ),
  ]);
}

/** A pocket notebook, open, with written lines, and a pen across it. */
export function notebook(): BufferGeometry {
  const lines: BufferGeometry[] = [];
  for (const side of [-1, 1])
    for (let i = 0; i < 8; i += 1) {
      // The right page is only half full: the game goes on.
      if (side > 0 && i > 3) continue;
      const long = 0.034 + 0.012 * Math.abs(Math.sin(i * 7.3 + side));
      lines.push(
        part(
          new PlaneGeometry(long, 0.0011)
            .rotateX(-Math.PI / 2)
            .translate(
              side * 0.033 - 0.026 + long / 2,
              0.0077,
              -0.036 + i * 0.0092,
            ),
          '#32477f',
          0.9,
        ),
      );
    }
  return join([
    part(block(0.134, 0.0022, 0.096, 0.003), '#7a2f33', 0.55),
    ...[-1, 1].map((s) =>
      part(
        block(0.0635, 0.0052, 0.089, 0.0015, 0.0005).translate(
          s * 0.0325,
          0.0022,
          0,
        ),
        '#f1ebdc',
        0.92,
      ),
    ),
    ...lines,
    pen().rotateY(0.5).translate(0.036, 0.0075, 0.016),
  ]);
}
export function pen(color = '#1f3f8f'): BufferGeometry {
  const r = 0.0042;
  return join([
    part(
      new CylinderGeometry(r, r, 0.1, 12).rotateZ(Math.PI / 2),
      '#e9e9ea',
      0.3,
    ),
    part(
      new CylinderGeometry(0.0009, r, 0.014, 12)
        .rotateZ(-Math.PI / 2)
        .translate(0.057, 0, 0),
      '#c9ccd0',
      0.25,
    ),
    part(
      new CylinderGeometry(r * 1.08, r * 1.08, 0.036, 12)
        .rotateZ(Math.PI / 2)
        .translate(-0.034, 0, 0),
      color,
      0.3,
    ),
  ]).translate(0, r, 0);
}

/** A phone on its back; no brand. */
export function phone(cover = '#22384f'): BufferGeometry {
  return join([
    part(block(0.075, 0.0085, 0.155, 0.01, 0.0014), cover, 0.5),
    part(
      block(0.069, 0.0006, 0.149, 0.007, 0.0002).translate(0, 0.0084, 0),
      '#07090c',
      0.06,
    ),
  ]);
}

/** A round tin with a lid that has holes: powder for the carrom board. */
export function powderTin(): BufferGeometry {
  const parts = [
    part(
      turned([
        [0, 0],
        [0.0185, 0],
        [0.0192, 0.0008],
        [0.0192, 0.066],
        [0.0186, 0.067],
      ]),
      '#f0e9dc',
      0.42,
    ),
    part(
      turned([
        [0.01935, 0.014],
        [0.01935, 0.044],
      ]),
      '#2f7d78',
      0.4,
    ),
    part(
      turned([
        [0.0186, 0.067],
        [0.0186, 0.072],
        [0.0172, 0.0745],
        [0, 0.0752],
      ]),
      '#d9dcdf',
      0.25,
    ),
  ];
  for (let i = 0; i < 7; i += 1) {
    const r = i ? 0.0085 : 0,
      a = i * 1.047;
    parts.push(
      part(
        new CircleGeometry(0.0013, 7)
          .rotateX(-Math.PI / 2)
          .translate(Math.sin(a) * r, 0.0757, Math.cos(a) * r),
        '#2a2a2a',
        0.9,
      ),
    );
  }
  return join(parts);
}

/** Vertex colours under the table's own lamp. */
export function thingMaterial(light: TableLight): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ envMapIntensity: 0.7 });
  return light.apply(m, 'things', false, (s) => {
    vertex(s, 'attribute vec4 tint; varying vec4 vTint;', 'vTint = tint;');
    fragment(
      s,
      'varying vec4 vTint; float tRough = 0.5;',
      'diffuseColor.rgb = vTint.rgb; tRough = vTint.a;',
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      ROUGH,
    );
  });
}

export function thingsMesh(
  light: TableLight,
  parts: readonly BufferGeometry[],
): Mesh {
  const mesh = new Mesh(join(parts), thingMaterial(light));
  mesh.name = 'table-things';
  return mesh;
}

/** Warm air over tea: two thin veils that rise, turned to the eye. */
export class Steam {
  readonly group = new Group();
  private readonly material: MeshBasicMaterial;
  private readonly map?: CanvasTexture;
  private readonly shape: PlaneGeometry;
  private t = 0;

  /** @param cups Where it rises, and how wide the cup is (m). */
  constructor(
    cups: readonly (readonly [x: number, y: number, z: number, r: number])[],
    strength = 0.34,
    height = 0.13,
  ) {
    this.group.name = 'steam';
    this.map = veil();
    this.material = new MeshBasicMaterial({
      ...(this.map ? { map: this.map } : {}),
      color: '#ffffff',
      transparent: true,
      opacity: strength,
      depthWrite: false,
      side: DoubleSide,
      blending: NormalBlending,
      fog: false,
      toneMapped: false,
    });
    this.material.onBeforeCompile = (s) => {
      // Wisps move up inside the veil and fade at its top.
      s.uniforms.uT = this.clock;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec2 q = vMapUv; float up = q.y;
            q.x += 0.07 * sin(up * 5.0 - uT * 1.1) * up;
            float a = texture2D(map, vec2(q.x * 0.5, up * 0.45 - uT * 0.11)).r;
            float b = texture2D(map, vec2(q.x * 0.6 + 0.4, up * 0.6 - uT * 0.17)).r;
            float side = smoothstep(0.0, 0.42, q.x) * smoothstep(1.0, 0.58, q.x);
            diffuseColor.a *= smoothstep(0.42, 1.05, a + b * 0.75) * side * smoothstep(0.0, 0.12, up) * pow(1.0 - up, 1.35);
          #endif`,
        );
    };
    this.material.customProgramCacheKey = () => 'table-steam';
    this.shape = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
    for (const [x, y, z, r] of cups) {
      const m = new Mesh(this.shape, this.material);
      m.position.set(x, y, z);
      m.scale.set(r * 2.6, height, 1);
      m.renderOrder = 4;
      this.group.add(m);
    }
  }
  private readonly clock = { value: 0 };

  /** `yaw`: way to the eye in the parent's frame. */
  update(dt: number, yaw = 0) {
    this.t += dt;
    this.clock.value = this.t;
    for (const m of this.group.children) m.rotation.y = yaw;
  }
  set strength(v: number) {
    this.material.opacity = v;
    this.group.visible = v > 0.01;
  }

  dispose() {
    this.group.removeFromParent();
    this.shape.dispose();
    this.material.dispose();
    this.map?.dispose();
  }
}

/** Soft clouds that repeat, 64 x 64. */
function veil(): CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const n = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, n, n);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i += 1) {
    const x = (i * 23.7) % n,
      y = (i * 41.3) % n,
      r = 7 + ((i * 5.1) % 9);
    for (const dx of [-n, 0, n])
      for (const dy of [-n, 0, n]) {
        const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, 'rgba(120,120,120,0.75)');
        g.addColorStop(1, 'rgba(120,120,120,0)');
        c.fillStyle = g;
        c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
  }
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** The two dials of a chess clock show the time each side has really used. */
export class ChessClock {
  readonly group = new Group();
  readonly used: [number, number] = [0, 0];
  private readonly face: MeshStandardMaterial;
  private readonly map?: CanvasTexture;
  private readonly plane: PlaneGeometry;
  private drawn = '';

  constructor(light: TableLight) {
    this.group.name = 'chess-clock';
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 256;
      this.map = new CanvasTexture(canvas);
      this.map.colorSpace = SRGBColorSpace;
      this.map.anisotropy = 4;
    }
    this.face = new MeshStandardMaterial({
      roughness: 0.35,
      envMapIntensity: 0.4,
      ...(this.map ? { map: this.map } : {}),
    });
    light.apply(this.face, 'clock-face', false);
    this.plane = new PlaneGeometry(0.124, 0.062);
    const face = new Mesh(this.plane, this.face);
    face.position.set(0, 0.041, 0.0262);
    this.group.add(face);
    this.draw(0);
  }

  /** Wooden case, feet and the two buttons, for the mesh of all things. */
  static body(): BufferGeometry {
    return join([
      part(
        block(0.142, 0.074, 0.05, 0.008, 0.002).translate(0, 0.004, 0),
        '#5a2f1d',
        0.35,
      ),
      ...[-1, 1].flatMap((s) => [
        part(
          new CylinderGeometry(0.0065, 0.0065, 0.012, 14).translate(
            s * 0.042,
            0.083,
            0,
          ),
          '#c9a24a',
          0.25,
        ),
        part(
          block(0.018, 0.004, 0.044, 0.003).translate(s * 0.054, 0, 0),
          '#191817',
          0.8,
        ),
      ]),
    ]);
  }

  /** @param turn 0 left dial runs, 1 the right one; undefined: both stand. */
  update(dt: number, turn: 0 | 1 | undefined) {
    if (turn !== undefined) this.used[turn] += dt;
    this.draw(turn);
  }

  private draw(turn: 0 | 1 | undefined) {
    const { map } = this;
    if (!map) return;
    const key = `${Math.floor(this.used[0])}|${Math.floor(this.used[1])}|${turn}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const c = (map.image as HTMLCanvasElement).getContext('2d')!;
    c.fillStyle = '#4a2617';
    c.fillRect(0, 0, 512, 256);
    for (const i of [0, 1] as const) {
      const x = 128 + i * 256,
        y = 128,
        r = 112;
      c.beginPath();
      c.arc(x, y, r + 8, 0, Math.PI * 2);
      c.fillStyle = '#b8924a';
      c.fill();
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = '#f4efe2';
      c.fill();
      c.strokeStyle = '#26221e';
      for (let k = 0; k < 60; k += 1) {
        const a = (k * Math.PI) / 30,
          big = k % 5 === 0;
        c.lineWidth = big ? 6 : 2;
        c.beginPath();
        c.moveTo(x + Math.sin(a) * (r - 6), y - Math.cos(a) * (r - 6));
        c.lineTo(
          x + Math.sin(a) * (r - (big ? 24 : 14)),
          y - Math.cos(a) * (r - (big ? 24 : 14)),
        );
        c.stroke();
      }
      const s = Math.floor(this.used[i]);
      const hand = (a: number, long: number, wide: number, ink: string) => {
        c.strokeStyle = ink;
        c.lineWidth = wide;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x - Math.sin(a) * 14, y + Math.cos(a) * 14);
        c.lineTo(x + Math.sin(a) * long, y - Math.cos(a) * long);
        c.stroke();
      };
      hand((s / 3600) * Math.PI * 2, 78, 11, '#26221e');
      hand(((s % 60) / 60) * Math.PI * 2, 92, 4, '#b3202a');
      c.beginPath();
      c.arc(x, y, 9, 0, Math.PI * 2);
      c.fillStyle = '#26221e';
      c.fill();
      // The little window that shows which clock runs.
      c.beginPath();
      c.arc(x, y + 46, 11, 0, Math.PI * 2);
      c.fillStyle = turn === i ? '#c2342c' : '#8d8674';
      c.fill();
    }
    map.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.plane.dispose();
    this.face.dispose();
    this.map?.dispose();
  }
}
