import * as THREE from 'three';
import { Baked } from '../board/bake';
import type { TableLight } from '../board/light';
import { fragment, frameMaterial, ROUGH, vertex } from '../board/materials';
import { Mesh } from '../board/mesh';
import type { P } from '../board/mesh';
import type { Movable } from '../board/motion';
import { WOOD_GLSL } from '../board/wood';
import type { AimLine, Run } from './aim';
import { BOARD, POCKETS } from './physics';
import { Powder } from './powder';
import { BASE, COINS, kindOf, STRIKER } from './rules';

// The carrom board: polished ply with printed lines, a sheesham frame, net
// pockets, nineteen turned coins and the striker. All made here (own work).

/** Heights above the table top (m). */
export const TOP = 0.042;
export const RAIL = TOP + 0.019;
const OUTER = 0.42,
  CUP = 0.034;
export const COIN_THICK = 0.0082;
const STRIKER_THICK = 0.0095;

const INK = { line: '#1c1a19', red: '#b3202a', green: '#1d5a41' };

/** The printed lines, on white: the shader multiplies the wood with them. */
function print(size: number): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, size, size);
  const k = size / (BOARD.half * 2);
  c.translate(size / 2, size / 2);
  c.scale(k, k); // metres from here on
  const ring = (x: number, y: number, r: number, wide: number, ink: string) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.lineWidth = wide;
    c.strokeStyle = ink;
    c.stroke();
  };
  const disc = (x: number, y: number, r: number, ink: string) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = ink;
    c.fill();
  };
  const line = (
    a: readonly [number, number],
    b: readonly [number, number],
    wide: number,
    ink: string,
  ) => {
    c.beginPath();
    c.moveTo(...a);
    c.lineTo(...b);
    c.lineWidth = wide;
    c.strokeStyle = ink;
    c.stroke();
  };
  // Middle: the big circle with a star of eight petals, and the queen's place.
  ring(0, 0, 0.085, 0.0011, INK.line);
  ring(0, 0, 0.0815, 0.0004, INK.line);
  for (let i = 0; i < 8; i += 1) {
    c.save();
    c.rotate((i * Math.PI) / 4);
    c.beginPath();
    c.moveTo(0, -0.018);
    c.quadraticCurveTo(0.017, -0.043, 0, -0.079);
    c.quadraticCurveTo(-0.017, -0.043, 0, -0.018);
    c.fillStyle = i % 2 ? INK.line : INK.red;
    c.fill();
    c.beginPath();
    c.moveTo(0, -0.03);
    c.quadraticCurveTo(0.007, -0.045, 0, -0.064);
    c.quadraticCurveTo(-0.007, -0.045, 0, -0.03);
    c.fillStyle = '#fff';
    c.fill();
    c.restore();
  }
  disc(0, 0, BOARD.coin, INK.red);
  ring(0, 0, BOARD.coin + 0.0014, 0.0005, INK.line);
  for (let side = 0; side < 4; side += 1) {
    c.save();
    c.rotate((side * Math.PI) / 2);
    // Base lines: the outer one is thick, the ends carry red circles.
    const { z, circle, ring: r } = BASE;
    line([-circle, z + r], [circle, z + r], 0.0045, INK.line);
    line([-circle, z - r], [circle, z - r], 0.0009, INK.line);
    for (const s of [-1, 1]) {
      disc(s * circle, z, r, '#fff');
      ring(s * circle, z, r, 0.0012, INK.line);
      disc(s * circle, z, r - 0.0033, INK.red);
    }
    // Arrow towards the pocket, with its half circle and curled ends.
    c.rotate(Math.PI / 4);
    const from = 0.268,
      to = 0.437;
    line([0, from], [0, to], 0.0011, INK.line);
    c.beginPath();
    c.moveTo(0, to + 0.008);
    c.lineTo(-0.0042, to - 0.006);
    c.lineTo(0.0042, to - 0.006);
    c.fillStyle = INK.line;
    c.fill();
    c.beginPath();
    c.arc(0, from + 0.0315, 0.0315, Math.PI * 0.75, Math.PI * 2.25);
    c.lineWidth = 0.0011;
    c.strokeStyle = INK.line;
    c.stroke();
    for (const s of [-1, 1]) {
      const a = Math.PI * (s > 0 ? 0.25 : 0.75);
      disc(
        Math.cos(a) * 0.0315,
        from + 0.0315 + Math.sin(a) * 0.0315,
        0.0024,
        INK.red,
      );
    }
    c.restore();
  }
  // A thin green line round the field.
  c.strokeStyle = INK.green;
  c.lineWidth = 0.0014;
  c.strokeRect(-0.352, -0.352, 0.704, 0.704);
  return canvas;
}

/** The frame: planks with mitred corners and a rounded inner edge. */
function frameGeometry(): THREE.BufferGeometry {
  const m = new Mesh();
  const rail = RAIL * 1000,
    top = TOP * 1000,
    inner = BOARD.half * 1000,
    outer = OUTER * 1000;
  const section: [d: number, y: number, shade: number][] = [
    [inner, top - 5, 0.35],
    [inner, top + 1, 0.55],
    [inner, rail - 4, 0.95],
    [inner + 0.6, rail - 1.8, 1],
    [inner + 1.9, rail - 0.5, 1],
    [inner + 3.8, rail, 1],
    [outer - 4.5, rail, 1],
    [outer - 1.8, rail - 0.8, 1],
    [outer - 0.4, rail - 2.6, 1],
    [outer, rail - 5, 1],
    [outer, 0, 0.5],
  ];
  const corner = (d: number, y: number, i: number) => {
    const [x, z] = (
      [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ] as const
    )[i % 4]!;
    return [x * d, y, z * d] as const;
  };
  for (let s = 0; s < section.length - 1; s += 1) {
    const [d0, y0, a] = section[s]!,
      [d1, y1, b] = section[s + 1]!;
    for (let i = 0; i < 4; i += 1)
      m.face(
        [
          corner(d1, y1, i),
          corner(d1, y1, i + 1),
          corner(d0, y0, i + 1),
          corner(d0, y0, i),
        ],
        [b, b, a, a],
      );
  }
  return m.build();
}

/** A turned disc with grooves on both faces. */
function discGeometry(radius: number, thick: number, rings: number[]) {
  const r = radius * 1000,
    t = thick * 1000,
    bevel = 0.9;
  const face: P[] = [[r - bevel, t]];
  for (const g of rings)
    face.push(
      [g + 0.55, t],
      [g + 0.2, t - 0.42],
      [g - 0.2, t - 0.42],
      [g - 0.55, t],
    );
  face.push([0, t]);
  return new Mesh()
    .turn(
      [
        [
          [r - bevel, 0],
          [r - bevel * 0.3, bevel * 0.3],
          [r, bevel],
        ],
        [
          [r, bevel],
          [r, t - bevel],
        ],
        [
          [r, t - bevel],
          [r - bevel * 0.3, t - bevel * 0.3],
          [r - bevel, t],
        ],
        face,
      ],
      44,
    )
    .build();
}

/** Wood or ivory resin; instances carry `piece`: [seed, kind, glow, -]. Kinds: 0 white, 1 black, 2 queen, 3 striker. */
function discMaterial(light: TableLight): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.55,
  });
  return light.apply(m, 'carrom-disc', false, (s) => {
    vertex(
      s,
      'attribute vec2 part; attribute vec4 piece; varying vec3 vWood; varying float vOpen; varying vec4 vPiece;',
      'vWood = position; vOpen = part.x; vPiece = piece;',
    );
    fragment(
      s,
      `varying vec3 vWood; varying float vOpen; varying vec4 vPiece;\n${WOOD_GLSL}\nfloat tRough = 0.34;`,
      `{
        vec3 grain = vec3(vWood.x, vWood.z + vPiece.x * 0.31, vWood.y + 0.02);
        vec3 pale = twBoxwood(grain, vPiece.x);
        float k = vPiece.y;
        vec3 c = pale * vec3(1.10, 1.12, 1.16);
        if (k > 2.5) {
          // Striker: ivory resin with a turned rosette.
          float r = length(vWood.xz) * 1000.0, a = atan(vWood.x, vWood.z), px = max(fwidth(r), 0.02);
          c = vec3(0.80, 0.74, 0.60);
          float ring = smoothstep(0.55 + px, 0.55 - px, abs(r - 16.2)) + smoothstep(0.35 + px, 0.35 - px, abs(r - 13.6));
          float petal = smoothstep(px, -px, abs(r - 7.6 - 3.6 * cos(a * 6.0)) - 0.5) + smoothstep(2.4 + px, 2.4 - px, r);
          c = mix(c, vec3(0.42, 0.028, 0.035), min(1.0, ring));
          c = mix(c, vec3(0.02, 0.09, 0.22), min(1.0, petal));
          tRough = 0.22;
        } else if (k > 1.5) c = vec3(0.56, 0.020, 0.030) * (0.55 + 0.75 * pale.r);
        else if (k > 0.5) c = vec3(0.030, 0.027, 0.026) * (0.5 + 1.1 * pale.r);
        c *= mix(vec3(0.45, 0.40, 0.36), vec3(1.0), smoothstep(0.3, 0.96, vOpen));
        diffuseColor.rgb = c;
        tShade = mix(0.55, 1.0, vOpen);
      }`,
    );
    s.fragmentShader = s.fragmentShader
      .replace('#include <roughnessmap_fragment>', ROUGH)
      .replace(
        '#include <emissivemap_fragment>',
        `{ float rim = 1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
          totalEmissiveRadiance += vec3(1.0, 0.62, 0.22) * vPiece.z * (0.12 + 0.6 * rim * rim); }`,
      );
  });
}

/** Net under a corner, looked into from above. */
function cupMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
  if (typeof document === 'undefined') return m;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const c = canvas.getContext('2d')!;
  const deep = c.createLinearGradient(0, 0, 0, 64);
  deep.addColorStop(0, '#3a2c20');
  deep.addColorStop(0.35, '#17110d');
  deep.addColorStop(1, '#070504');
  c.fillStyle = deep;
  c.fillRect(0, 0, 128, 64);
  c.strokeStyle = '#8d7a5b66';
  c.lineWidth = 1.6;
  for (let i = -4; i < 12; i += 1)
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(i * 16, 6);
      c.lineTo(i * 16 + s * 58, 64);
      c.stroke();
    }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = 2;
  m.map = t;
  return m;
}

export interface Piece extends Movable {
  id: number;
  glow: number;
  wantGlow: number;
  seed: number;
  visible: boolean;
}

export class CarromSet {
  readonly group = new THREE.Group();
  readonly pieces = new Map<number, Piece>();
  private readonly surface: THREE.Mesh;
  private readonly frame: THREE.Mesh;
  private readonly cups: THREE.Mesh[] = [];
  private readonly coins: THREE.InstancedMesh;
  private readonly striker: THREE.InstancedMesh;
  private readonly wood: Baked;
  private readonly ink?: THREE.CanvasTexture;
  private readonly matrix = new THREE.Matrix4();
  private readonly spin = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly guide: Guide;
  readonly powder = new Powder();

  constructor(light: TableLight) {
    this.group.name = 'carrom-set';
    const canvas = print(2048);
    if (canvas) {
      this.ink = new THREE.CanvasTexture(canvas);
      this.ink.colorSpace = THREE.SRGBColorSpace;
      this.ink.anisotropy = 8;
    }
    // Ply veneer, once, with the print on it; roughness in alpha.
    this.wood = new Baked(
      2048,
      `${WOOD_GLSL}\nuniform sampler2D uInk;`,
      `vec2 p = (vUv - 0.5) * vec2(1.0, -1.0) * ${(BOARD.half * 2).toFixed(4)};
       vec3 w = vec3(p.x * 0.55 + 0.05 * twNoise(vec3(p * 5.0, 2.0)), p.y, 0.09);
       vec3 c = mix(twBoxwood(w, 3.0), twBoxwood(w * vec3(2.3, 1.0, 1.0) + 0.2, 5.0), 0.45);
       c = pow(c, vec3(0.86)) * vec3(1.05, 1.0, 0.90);
       c *= 0.95 + 0.09 * twNoise(vec3(p * 9.0, 4.0));
       // Years of games: a little darker where hands and coins go most.
       c *= 1.0 - 0.07 * smoothstep(0.33, 0.05, length(p)) * twNoise(vec3(p * 60.0, 1.0));
       vec3 ink = texture2D(uInk, vUv).rgb;
       baked = vec4(c * mix(vec3(1.0), ink, 0.93), 0.26 + 0.12 * twNoise(vec3(p * 45.0, 8.0)));`,
      { uInk: { value: this.ink ?? null } },
    );
    const surface = new THREE.MeshPhysicalMaterial({
      clearcoat: 0.55,
      clearcoatRoughness: 0.13,
      envMapIntensity: 0.4,
    });
    light.apply(surface, 'carrom-board', true, (s) => {
      s.uniforms.uWood = { value: this.wood.texture };
      s.uniforms.uPowder = { value: this.powder.texture };
      vertex(s, 'varying vec3 vPos;', 'vPos = position;');
      fragment(
        s,
        `varying vec3 vPos; uniform sampler2D uWood, uPowder;\n${WOOD_GLSL}\nfloat tRough = 0.3;`,
        `{
          vec2 q = abs(vPos.xz) - ${(BOARD.half - BOARD.pocket).toFixed(5)};
          float hole = length(q) - ${BOARD.pocket.toFixed(5)};
          if (hole < 0.0) discard;
          vec4 wood = texture2D(uWood, vPos.xz * vec2(1.0, -1.0) / ${(BOARD.half * 2).toFixed(4)} + 0.5);
          // Rounded, darker rim of the holes; the frame shades the edge.
          float rim = smoothstep(0.0016, 0.0, hole);
          diffuseColor.rgb = wood.rgb * (1.0 - 0.65 * rim);
          // Powder: fine grains that lie in clouds, dull where they are thick.
          float dust = texture2D(uPowder, vPos.xz / ${(BOARD.half * 2).toFixed(4)} + 0.5).r;
          float grain = 0.55 + 0.9 * twNoise(vPos.xzy * 900.0) * twNoise(vPos.xzy * 260.0 + 3.0) * 1.6;
          dust = clamp(dust * grain, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.86, 0.85), dust * 0.5);
          tRough = mix(wood.a, 0.85, min(1.0, dust * 1.5));
          float edge = ${BOARD.half.toFixed(4)} - max(abs(vPos.x), abs(vPos.z));
          tShade = mix(0.62, 1.0, smoothstep(0.0, 0.012, edge));
        }`,
      );
      s.fragmentShader = s.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        ROUGH,
      );
    });
    this.surface = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD.half * 2, BOARD.half * 2).rotateX(
        -Math.PI / 2,
      ),
      surface,
    );
    this.surface.position.y = TOP;
    this.frame = new THREE.Mesh(frameGeometry(), frameMaterial(light));
    this.group.add(this.surface, this.frame);

    const cup = cupMaterial(),
      wall = new THREE.CylinderGeometry(
        BOARD.pocket + 0.0006,
        BOARD.pocket * 0.86,
        CUP,
        28,
        1,
        true,
      ),
      floor = new THREE.CircleGeometry(BOARD.pocket * 0.9, 24).rotateX(
        -Math.PI / 2,
      ),
      dark = new THREE.MeshBasicMaterial({ color: '#0b0806', fog: false });
    for (const [x, z] of POCKETS) {
      const a = new THREE.Mesh(wall, cup),
        b = new THREE.Mesh(floor, dark);
      a.position.set(x, TOP - CUP / 2, z);
      b.position.set(x, TOP - CUP + 0.0005, z);
      this.cups.push(a, b);
    }
    this.group.add(...this.cups);

    const material = discMaterial(light);
    const make = (geometry: THREE.BufferGeometry, n: number, name: string) => {
      const look = new THREE.InstancedBufferAttribute(
        new Float32Array(n * 4),
        4,
      );
      look.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('piece', look);
      const mesh = new THREE.InstancedMesh(geometry, material, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    this.coins = make(
      discGeometry(BOARD.coin, COIN_THICK, [11.6, 5.4]),
      COINS.length,
      'carrom-coins',
    );
    this.striker = make(
      discGeometry(BOARD.striker, STRIKER_THICK, [18.4]),
      1,
      'carrom-striker',
    );
    for (const id of [STRIKER, ...COINS])
      this.pieces.set(id, {
        id,
        at: new THREE.Vector3(0, TOP, 0),
        turn: 0,
        lean: 0,
        glow: 0,
        wantGlow: 0,
        seed: 1 + ((id * 0.618) % 1) * 8,
        visible: id !== STRIKER,
      });
    this.guide = new Guide();
    this.group.add(this.guide.group);
  }

  get casters(): THREE.Mesh[] {
    return [this.frame, this.coins, this.striker];
  }

  draw(renderer: THREE.WebGLRenderer, first: boolean): boolean {
    if (first) this.wood.prepare(renderer);
    return this.wood.draw(renderer);
  }

  aim(
    line: AimLine | undefined,
    power: number,
    bad: boolean,
    side: 1 | -1,
    run?: Run,
  ) {
    this.guide.show(line, power, bad, side, run);
  }

  /** Writes positions; true when something changed its place or glow. */
  update(dt: number) {
    const k = 1 - Math.exp(-dt * 14);
    for (const p of this.pieces.values()) {
      p.glow += (p.wantGlow - p.glow) * k;
      const mesh = p.id === STRIKER ? this.striker : this.coins,
        i = p.id === STRIKER ? 0 : p.id - 1;
      this.spin.setFromAxisAngle(this.up, -p.turn);
      this.matrix.compose(p.at, this.spin, this.one);
      if (!p.visible) this.matrix.makeScale(0, 0, 0);
      mesh.setMatrixAt(i, this.matrix);
      const kind =
        p.id === STRIKER ? 3 : { white: 0, black: 1, queen: 2 }[kindOf(p.id)];
      (mesh.geometry.getAttribute('piece') as THREE.BufferAttribute).setXYZW(
        i,
        p.seed,
        kind,
        p.glow,
        0,
      );
    }
    for (const mesh of [this.coins, this.striker]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.getAttribute('piece').needsUpdate = true;
    }
  }

  dispose() {
    this.group.removeFromParent();
    const materials = new Set<THREE.Material>();
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      materials.add(o.material as THREE.Material);
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    for (const m of materials) {
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
    this.ink?.dispose();
    this.powder.dispose();
    this.wood.dispose();
  }
}

/** Way of the striker, where it meets, both ways on from there, and the power. */
class Guide {
  readonly group = new THREE.Group();
  private readonly legs: THREE.Mesh[] = [];
  private readonly ghost: THREE.Mesh;
  private readonly body: THREE.Mesh;
  private readonly way: THREE.Mesh;
  private readonly after: THREE.Mesh;
  private readonly home: THREE.Mesh;
  private readonly ticks: THREE.Mesh[] = [];
  private readonly bar: THREE.Mesh;
  private readonly back: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly level = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });

  constructor() {
    const flat = (color: string, opacity: number) =>
      new THREE.MeshBasicMaterial({
        color,
        opacity,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      });
    const strip = new THREE.PlaneGeometry(1, 1)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, -0.5); // runs from 0 along -z
    const pale = flat('#0b6b70', 0.92);
    for (let i = 0; i < 2; i += 1) this.legs.push(new THREE.Mesh(strip, pale));
    this.ghost = new THREE.Mesh(
      new THREE.RingGeometry(BOARD.striker - 0.0012, BOARD.striker, 40).rotateX(
        -Math.PI / 2,
      ),
      pale,
    );
    // Where the striker will be at the meeting: a shadow of itself.
    this.body = new THREE.Mesh(
      new THREE.CircleGeometry(BOARD.striker, 40).rotateX(-Math.PI / 2),
      flat('#0b6b70', 0.22),
    );
    this.way = new THREE.Mesh(strip, flat('#c4521a', 0.9));
    this.after = new THREE.Mesh(strip, flat('#0b6b70', 0.45));
    // Around the pocket the coin is heading for.
    this.home = new THREE.Mesh(
      new THREE.RingGeometry(
        BOARD.pocket + 0.001,
        BOARD.pocket + 0.0085,
        44,
      ).rotateX(-Math.PI / 2),
      flat('#ffb224', 0.95),
    );
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(
        BOARD.striker + 0.0015,
        BOARD.striker + 0.0032,
        44,
      ).rotateX(-Math.PI / 2),
      flat('#0b6b70', 0.9),
    );
    this.back = new THREE.Mesh(strip, flat('#14100c', 0.6));
    this.bar = new THREE.Mesh(strip, this.level);
    for (let i = 0; i < 3; i += 1)
      this.ticks.push(new THREE.Mesh(strip, flat('#fff7ea', 0.85)));
    this.group.add(
      ...this.legs,
      this.body,
      this.ghost,
      this.after,
      this.way,
      this.home,
      this.ring,
      this.back,
      this.bar,
      ...this.ticks,
    );
    this.group.children.forEach((m, i) => (m.renderOrder = 5 + i));
    this.group.visible = false;
  }

  private lay(
    m: THREE.Mesh,
    x: number,
    z: number,
    dx: number,
    dz: number,
    length: number,
    wide: number,
    y = TOP + 0.0009,
  ) {
    m.visible = length > 0.0005;
    m.position.set(x, y, z);
    m.rotation.y = Math.atan2(-dx, -dz);
    m.scale.set(wide, 1, Math.max(0.0005, length));
  }

  show(
    line: AimLine | undefined,
    power: number,
    bad: boolean,
    side: 1 | -1,
    run?: Run,
  ) {
    this.group.visible = Boolean(line);
    if (!line) return;
    const [start] = line.points as [[number, number]];
    this.legs.forEach((leg, i) => {
      const a = line.points[i],
        b = line.points[i + 1];
      leg.visible = Boolean(a && b) && !bad;
      if (!a || !b || bad) return;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        dx = (b[0] - a[0]) / (l || 1),
        dz = (b[1] - a[1]) / (l || 1),
        from = i === 0 ? BOARD.striker + 0.004 : 0;
      this.lay(
        leg,
        a[0] + dx * from,
        a[1] + dz * from,
        dx,
        dz,
        l - from - (i === line.points.length - 2 ? BOARD.striker : 0),
        i === 0 ? 0.0052 : 0.0028,
      );
    });
    const end = line.points.at(-1)!;
    this.ghost.visible = !bad;
    this.ghost.position.set(end[0], TOP + 0.001, end[1]);
    this.body.visible = Boolean(line.coin) && !bad;
    this.body.position.set(end[0], TOP + 0.0007, end[1]);
    this.way.visible = this.after.visible = this.home.visible = false;
    if (line.coin && line.after && !bad) {
      const [ax, az] = line.after;
      this.lay(
        this.after,
        end[0] + ax * BOARD.striker,
        end[1] + az * BOARD.striker,
        ax,
        az,
        0.045,
        0.0032,
      );
    }
    if (line.coin && !bad) {
      const { x, z, dx, dz } = line.coin;
      this.lay(
        this.way,
        x + dx * BOARD.coin,
        z + dz * BOARD.coin,
        dx,
        dz,
        run ? Math.max(0.02, run.length - BOARD.coin) : 0.07,
        0.006,
      );
      if (run?.pocket) {
        this.home.visible = true;
        this.home.position.set(run.pocket[0], TOP + 0.0012, run.pocket[1]);
      }
    }
    this.ring.position.set(start[0], TOP + 0.001, start[1]);
    (this.ring.material as THREE.MeshBasicMaterial).color.set(
      bad ? '#e0301e' : '#0b6b70',
    );
    // Power lies on the rail in front of the player, clear of the coins.
    const long = 0.3,
      z = side * 0.3945,
      y = RAIL + 0.0008;
    this.lay(this.back, side * -long * 0.5, z, side, 0, long, 0.019, y);
    this.lay(
      this.bar,
      side * (-long * 0.5 + 0.002),
      z,
      side,
      0,
      (long - 0.004) * power,
      0.014,
      y + 0.0004,
    );
    this.ticks.forEach((tick, i) =>
      this.lay(
        tick,
        side * long * ((i + 1) / 4 - 0.5),
        z,
        side,
        0,
        0.0016,
        0.019,
        y + 0.0008,
      ),
    );
    this.level.color.setHSL(0.33 - 0.33 * power, 0.85, 0.5);
  }
}
