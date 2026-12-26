import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RingGeometry,
  SkinnedMesh,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Material, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { look } from '../../minigames/sports/look';
import {
  lathe,
  loft,
  piece,
  rod,
  rot,
  tube,
} from '../../minigames/sports/props';
import { CatBody } from '../../realism/cat';
import type { CatMind } from '../../realism/cat-mind';
import { loadFile } from '../../world/packed';
import { SIGN } from '../kit/props';
import { PropShop as Shop } from '../live/shop';

// Everything the rumours are made of, from a samosa to a crocodile. Built from
// lathes, lofts and tubes; own work. Real size: the rumour makes it bigger.

/** Seconds of running water; the scene moves it on, so that it can stand still. */
export const flow = { value: 0 };
export const flowing: typeof look = (key, params, code) => {
  const m = look(key, params, {
    ...code,
    head: `uniform float uTime;\n${code.head ?? ''}`,
  });
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    compile.call(m, s, r);
    s.uniforms.uTime = flow;
  };
  return m;
};

type At = readonly [number, number, number];

/** The shop of the rumours has a cat as well. */
export class PropShop extends Shop {
  /** The cat of the campus, sitting; nose to +x, like the model. */
  async cat(parent: Object3D): Promise<CatDoll | undefined> {
    if (typeof document === 'undefined') return undefined;
    const draco = new DRACOLoader().setDecoderPath(
      `${import.meta.env.BASE_URL}draco/`,
    );
    const loader = new GLTFLoader().setDRACOLoader(draco);
    const { scene } = await loader.parseAsync(
      await loadFile('world/cat.glb'),
      '',
    );
    draco.dispose();
    let source: SkinnedMesh | undefined;
    scene.traverse((o) => {
      if (o instanceof SkinnedMesh) source = o;
    });
    if (!source || this.gone) return undefined;
    // How far the tip of the nose is from the joint of the head: glasses sit there.
    source.updateWorldMatrix(true, false);
    const nose = new Vector3(-Infinity, 0, 0),
      corner = new Vector3(),
      places = source.geometry.getAttribute('position');
    for (let i = 0; i < places.count; i += 1)
      if (corner.fromBufferAttribute(places, i).x > nose.x) nose.copy(corner);
    source.skeleton.bones
      .find((b) => b.name === 'head')
      ?.getWorldPosition(corner);
    nose.sub(corner);
    const body = new CatBody(source);
    this.geometries.push(source.geometry);
    body.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (o.geometry !== source!.geometry)
        this.geometries.push(o.geometry as BufferGeometry);
      const m = o.material as MeshStandardMaterial;
      this.materials.set(`cat-${o.name}`, m);
      if (m.map) this.textures.push(m.map);
    });
    (source.material as Material).dispose();
    parent.add(body.group);
    return new CatDoll(body, nose);
  }
}

/** A cat that does what a scene says. */
export class CatDoll {
  readonly mind = {
    x: 0,
    z: 0,
    heading: 0,
    speed: 0,
    turn: 0,
    sit: 1,
    lie: 0,
    lookYaw: 0,
    lookPitch: 0,
    ground: { height: () => 0 },
  };
  constructor(
    readonly body: CatBody,
    readonly nose: Vector3,
  ) {}
  /** Something the head carries, seen from the tip of the nose: `ahead`, `up`. */
  wear(o: Object3D, ahead: number, up: number): void {
    o.position.copy(this.nose).add(new Vector3(ahead, up, 0));
    this.body.group.getObjectByName('head')?.add(o);
  }
  pose(dt: number, seconds: number): void {
    // The model asks for these few numbers and the ground, nothing else.
    this.body.pose(this.mind as unknown as CatMind, dt, seconds);
  }
}

// ---------------------------------------------------------------- samosa

const crust = () =>
  look(
    'samosa',
    { color: '#c98232', roughness: 0.55 },
    {
      map: /* glsl */ `
      float big = n3(vO * 3.1 + 2.0), mid = n3(vO * 11.0), fine = n3(vO * 46.0);
      float seen = smoothstep(0.03, 0.004, pixelSize());
      vec3 pale = vec3(0.56, 0.255, 0.06), brown = vec3(0.23, 0.08, 0.016);
      float k = smoothstep(0.34, 0.72, big * 0.62 + mid * 0.38);
      diffuseColor.rgb = mix(pale, brown, k);
      float blister = smoothstep(0.60, 0.80, mid) * seen;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.40, 0.14), blister * 0.55);
      diffuseColor.rgb *= 0.88 + 0.24 * fine;
      rough = mix(0.36, 0.7, fine);
      high = (blister * 0.03 + big * 0.05 + fine * 0.006 * seen);`,
    },
  );
/** A puffed three-sided pastry about 1 m high for a scale of 1; stands on its base. */
export function samosa(shop: PropShop): Group {
  const g = new Group();
  const n = [
    new Vector3(0, -1, 0),
    new Vector3(0, 0.36, 0.93),
    new Vector3(0.81, 0.36, -0.47),
    new Vector3(-0.81, 0.36, -0.47),
  ];
  const reach = [0.36, 0.42, 0.42, 0.42];
  const body = new SphereGeometry(1, 72, 48);
  const p = body.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i).normalize();
    let sum = 0;
    for (let k = 0; k < 4; k += 1)
      sum += Math.max(0, n[k]!.dot(v) / reach[k]!) ** 7;
    const r = sum ** (-1 / 7);
    v.multiplyScalar(r);
    v.y += 0.36;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  body.computeVertexNormals();
  shop.mesh(body, shop.material('crust', crust), g);
  // The pressed seam runs over one edge in waves.
  const seam: [number, number, number][] = [];
  for (let i = 0; i <= 26; i += 1) {
    const t = i / 26,
      y = 0.05 + t * 1.13;
    const out = 0.8 * (1 - t) ** 0.9 + 0.05 + (i % 2 ? 0.018 : -0.01);
    seam.push([(i % 2 ? 0.03 : -0.03) * 1, y, -out * 0.93]);
  }
  shop.mesh(tube(seam, 0.045, false, 110, 7), shop.material('crust', crust), g);
  return g;
}
/** Green chutney: a round pool with a thick edge, 1 m across the middle. */
export function chutney(shop: PropShop): Group {
  const g = new Group();
  const m = shop.material('chutney', () =>
    look(
      'chutney',
      { color: '#3c7a1c', roughness: 0.16 },
      {
        map: /* glsl */ `
        float a = n3(vO * 5.0), b = n3(vO * 30.0);
        diffuseColor.rgb = mix(vec3(0.10, 0.27, 0.03), vec3(0.22, 0.42, 0.06), a);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.12, 0.02), smoothstep(0.62, 0.7, b));
        rough = 0.1 + 0.2 * b; high = a * 0.03;`,
      },
    ),
  );
  const rows: [number, number][] = [];
  for (let i = 0; i <= 14; i += 1) {
    const t = i / 14;
    rows.push([t, 0.055 * Math.sqrt(Math.max(0, 1 - t ** 5))]);
  }
  const pool = lathe(rows.reverse(), 56);
  const p = pool.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i),
      z = p.getZ(i),
      a = Math.atan2(z, x);
    const w = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 7);
    p.setXYZ(i, x * w, p.getY(i), z * w);
  }
  pool.computeVertexNormals();
  shop.mesh(pool, m, g, undefined, false).receiveShadow = true;
  return g;
}
export function paperPlate(shop: PropShop): Group {
  const g = new Group();
  shop.mesh(
    lathe(
      [
        [0, 0.012],
        [0.078, 0.012],
        [0.112, 0.03],
        [0.109, 0.034],
        [0.076, 0.017],
        [0, 0.017],
      ],
      28,
    ),
    shop.plain('#efece2', 0.9),
    g,
  );
  return g;
}
/** A yellow number plate that says what nobody would register. */
export const plate = (shop: PropShop, text: string, wide = 0.52): Mesh =>
  shop.sign(wide, wide * 0.3, 512, (g, w, h) => {
    g.fillStyle = '#f5c518';
    g.beginPath();
    g.roundRect(4, 4, w - 8, h - 8, 18);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#1b1b1b';
    g.stroke();
    g.fillStyle = '#1b1b1b';
    g.font = `700 ${h * 0.62}px ${SIGN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h * 0.54);
  });

// ---------------------------------------------------------------- office

/** Grey office chair on wheels; the seat is 0.48 m high. */
export function officeChair(shop: PropShop): Group {
  const g = new Group();
  const dark = 0x23262e,
    cloth = 0x3a4a6b;
  const parts: BufferGeometry[] = [
    piece(
      new RoundedBoxGeometry(0.5, 0.09, 0.48, 3, 0.035),
      cloth,
      0.95,
      0,
      [0, 0.47, 0],
    ),
    piece(
      new RoundedBoxGeometry(0.46, 0.56, 0.07, 3, 0.03),
      cloth,
      0.95,
      0,
      [0, 0.86, 0.25],
      rot(-0.1),
    ),
    piece(
      new CylinderGeometry(0.028, 0.028, 0.3, 14),
      0x8f949c,
      0.3,
      0.9,
      [0, 0.28, 0],
    ),
    piece(rod([0, 0.45, 0.15], [0, 0.68, 0.27], 0.02), dark, 0.5),
  ];
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 + 0.3,
      x = Math.cos(a) * 0.29,
      z = Math.sin(a) * 0.29;
    parts.push(
      piece(rod([0, 0.14, 0], [x, 0.09, z], 0.02), dark, 0.45),
      piece(
        new CylinderGeometry(0.03, 0.03, 0.035, 12),
        0x111216,
        0.4,
        0,
        [x, 0.03, z],
        rot(0, -a, Math.PI / 2),
      ),
    );
  }
  for (const s of [-1, 1])
    parts.push(
      piece(new RoundedBoxGeometry(0.055, 0.03, 0.27, 2, 0.013), dark, 0.6, 0, [
        s * 0.285,
        0.7,
        0,
      ]),
      piece(
        rod([s * 0.27, 0.46, 0.05], [s * 0.285, 0.69, 0.02], 0.014),
        dark,
        0.5,
      ),
    );
  shop.painted(parts, g);
  return g;
}
/** Round reading glasses, 1 m wide in all for a scale of 1. Faces −z. */
export function glasses(shop: PropShop): Group {
  const g = new Group();
  const frame = shop.plain('#2a1a12', 0.25);
  const glass = shop.material(
    'lens',
    () =>
      new MeshPhysicalMaterial({
        color: '#cfe6ff',
        transparent: true,
        opacity: 0.22,
        roughness: 0.03,
        side: DoubleSide,
      }),
  );
  for (const s of [-1, 1]) {
    shop.mesh(new TorusGeometry(0.21, 0.026, 10, 40), frame, g, [
      s * 0.25,
      0,
      0,
    ]);
    shop.mesh(new CircleGeometry(0.2, 32), glass, g, [s * 0.25, 0, 0], false);
    shop.mesh(
      rod([s * 0.46, 0.03, 0], [s * 0.49, 0.02, 0.62], 0.018),
      frame,
      g,
    );
  }
  shop.mesh(
    tube(
      [
        [-0.05, 0.05, 0],
        [0, 0.085, -0.02],
        [0.05, 0.05, 0],
      ],
      0.02,
    ),
    frame,
    g,
  );
  return g;
}
export function necktie(shop: PropShop, color = '#a3232f'): Group {
  const g = new Group();
  const m = shop.material(`tie${color}`, () =>
    look(
      `tie${color}`,
      { color, roughness: 0.5 },
      {
        map: 'float s = cover(vO.x * 9.0 + vO.y * 9.0, 0.3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.75, 0.35), s * 0.8);',
      },
    ),
  );
  const at = (w: number, y: number, z: number) => [
    new Vector3(-w, y, z),
    new Vector3(0, y, z - 0.022),
    new Vector3(w, y, z),
    new Vector3(0, y, z + 0.012),
  ];
  shop.mesh(
    loft([at(0.055, 0, 0), at(0.075, -0.07, -0.02), at(0.045, -0.13, -0.01)]),
    m,
    g,
  );
  shop.mesh(
    loft([
      at(0.045, -0.12, 0),
      at(0.075, -0.45, -0.015),
      at(0.1, -0.8, 0),
      at(0.004, -0.93, 0),
    ]),
    m,
    g,
  );
  return g;
}
/** Desk with a name plate, 1.5 m wide; the front looks to +z. */
export function desk(shop: PropShop, name: string, under: string): Group {
  const g = new Group();
  const wood = shop.material('wood', () =>
    look(
      'desk-wood',
      { color: '#7a4a26', roughness: 0.45 },
      {
        map: 'float r = n3(vec3(vO.x * 2.0, vO.y * 34.0, vO.z * 34.0)); diffuseColor.rgb = mix(vec3(0.20, 0.085, 0.03), vec3(0.42, 0.20, 0.08), r); rough = 0.35 + 0.25 * r;',
      },
    ),
  );
  shop.mesh(
    new RoundedBoxGeometry(1.6, 0.05, 0.75, 2, 0.015),
    wood,
    g,
    [0, 0.76, 0],
  );
  shop.mesh(new BoxGeometry(1.5, 0.62, 0.03), wood, g, [0, 0.43, 0.32]);
  for (const s of [-1, 1])
    shop.mesh(new BoxGeometry(0.4, 0.72, 0.62), wood, g, [
      s * 0.56,
      0.37,
      -0.02,
    ]);
  shop.sign(
    0.95,
    0.24,
    640,
    (c, w, h) => {
      c.fillStyle = '#1d1712';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#d8b25a';
      c.lineWidth = 6;
      c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#ecd08a';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${h * 0.4}px ${SIGN}`;
      c.fillText(name, w / 2, h * 0.38);
      c.font = `500 ${h * 0.24}px ${SIGN}`;
      c.fillText(under, w / 2, h * 0.75);
    },
    g,
    [0, 0.5, 0.338],
  );
  // Piles of papers.
  shop.painted(
    [
      piece(
        new BoxGeometry(0.23, 0.1, 0.31),
        0xf1eee4,
        0.95,
        0,
        [-0.58, 0.835, 0.02],
        rot(0, 0.1),
      ),
      piece(
        new BoxGeometry(0.22, 0.05, 0.3),
        0xe6dfcd,
        0.95,
        0,
        [-0.57, 0.91, 0.02],
        rot(0, -0.12),
      ),
      piece(
        new BoxGeometry(0.23, 0.03, 0.31),
        0xb8433a,
        0.8,
        0,
        [-0.57, 0.95, 0.02],
        rot(0, 0.05),
      ),
    ],
    g,
  );
  return g;
}
/** Letter tray with a fish in it. */
export function fishTray(shop: PropShop): Group {
  const g = new Group();
  shop.painted(
    [
      piece(new BoxGeometry(0.36, 0.012, 0.27), 0x39414f, 0.5, 0, [0, 0.01, 0]),
      piece(
        new BoxGeometry(0.36, 0.06, 0.012),
        0x39414f,
        0.5,
        0,
        [0, 0.03, -0.13],
      ),
      piece(
        new BoxGeometry(0.012, 0.06, 0.27),
        0x39414f,
        0.5,
        0,
        [-0.175, 0.03, 0],
      ),
      piece(
        new BoxGeometry(0.012, 0.06, 0.27),
        0x39414f,
        0.5,
        0,
        [0.175, 0.03, 0],
      ),
    ],
    g,
  );
  const fish = fishBody(shop);
  fish.position.set(0, 0.06, 0);
  fish.scale.setScalar(0.42);
  g.add(fish);
  return g;
}
/** A silver fish 1 m long, nose to −x, lying on its side. */
export function fishBody(shop: PropShop): Group {
  const g = new Group();
  const m = shop.material('fish', () =>
    look(
      'fish',
      { color: '#9fb6c4', roughness: 0.25, metalness: 0.35 },
      {
        map: `vec2 s = vec2(vO.x * 26.0, vO.z * 26.0 + 0.5 * floor(mod(vO.x * 26.0, 2.0)));
        float c = length(fract(s) - 0.5);
        diffuseColor.rgb = mix(vec3(0.30, 0.42, 0.50), vec3(0.82, 0.86, 0.84), smoothstep(-0.16, 0.12, vO.z) );
        diffuseColor.rgb *= 0.8 + 0.4 * smoothstep(0.5, 0.2, c); high = 0.004 * smoothstep(0.5, 0.1, c);`,
      },
    ),
  );
  const rings: Vector3[][] = [];
  for (let i = 0; i <= 16; i += 1) {
    const t = i / 16,
      x = -0.5 + t * 0.86;
    const h =
      0.17 * Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.05)) ** 0.75 + 0.012;
    rings.push(
      Array.from({ length: 14 }, (_, k) => {
        const a = (-k / 14) * Math.PI * 2;
        return new Vector3(x, Math.sin(a) * h * 0.42, Math.cos(a) * h);
      }),
    );
  }
  shop.mesh(loft(rings, 1), m, g);
  const tail = new BufferGeometry();
  tail.setAttribute(
    'position',
    new Float32BufferAttribute(
      [
        0.34, 0, 0, 0.55, 0.01, -0.19, 0.48, 0, 0, 0.34, 0, 0, 0.48, 0, 0, 0.55,
        0.01, 0.19,
      ],
      3,
    ),
  );
  tail.computeVertexNormals();
  shop.mesh(
    tail,
    shop.material(
      'fin',
      () =>
        new MeshStandardMaterial({
          color: '#7d95a5',
          roughness: 0.4,
          side: DoubleSide,
        }),
    ),
    g,
  );
  shop.mesh(
    new SphereGeometry(0.03, 12, 8),
    shop.plain('#101418', 0.1),
    g,
    [-0.4, 0.06, -0.03],
  );
  return g;
}

// ---------------------------------------------------------------- bicycle

/** A black roadster, nose to −z. Wheels are separate so that they turn. */
export function bicycle(shop: PropShop): Group & { wheels: Object3D[] } {
  const g = new Group();
  const frame = 0x16191f,
    chrome = 0xc9ccd2;
  const R = 0.34;
  const parts: BufferGeometry[] = [];
  const bar = (a: At, b: At, r = 0.016, c = frame) =>
    parts.push(piece(rod(a, b, r, 10), c, 0.3, c === chrome ? 0.9 : 0.3));
  bar([0, R, 0.52], [0, 0.32, 0.06]);
  bar([0, 0.32, 0.06], [0, 0.86, 0.2]);
  bar([0, 0.8, 0.18], [0, 0.82, -0.38]);
  bar([0, 0.32, 0.06], [0, 0.7, -0.4]);
  bar([0, R, 0.52], [0, 0.78, 0.18], 0.011);
  bar([0, 0.66, -0.4], [0, 0.95, -0.35], 0.018);
  bar([-0.04, 0.68, -0.41], [-0.04, R, -0.54], 0.011);
  bar([0.04, 0.68, -0.41], [0.04, R, -0.54], 0.011);
  parts.push(
    piece(
      tube(
        [
          [-0.29, 0.98, -0.14],
          [-0.27, 1.0, -0.3],
          [-0.1, 0.97, -0.36],
          [0.1, 0.97, -0.36],
          [0.27, 1.0, -0.3],
          [0.29, 0.98, -0.14],
        ],
        0.012,
        false,
        30,
        8,
      ),
      chrome,
      0.2,
      0.9,
    ),
    piece(
      rod([-0.29, 0.98, -0.2], [-0.29, 0.975, -0.08], 0.018),
      0x101010,
      0.8,
    ),
    piece(rod([0.29, 0.98, -0.2], [0.29, 0.975, -0.08], 0.018), 0x101010, 0.8),
    piece(
      new RoundedBoxGeometry(0.17, 0.05, 0.25, 3, 0.022),
      0x4a2c18,
      0.5,
      0,
      [0, 0.92, 0.23],
    ),
    piece(
      new CylinderGeometry(0.095, 0.095, 0.008, 26),
      chrome,
      0.25,
      0.9,
      [0.03, 0.32, 0.06],
      rot(0, 0, Math.PI / 2),
    ),
    piece(
      rod([0.05, 0.32, 0.06], [0.05, 0.2, -0.03], 0.009),
      chrome,
      0.25,
      0.9,
    ),
    piece(
      rod([-0.05, 0.32, 0.06], [-0.05, 0.44, 0.15], 0.009),
      chrome,
      0.25,
      0.9,
    ),
    piece(
      new BoxGeometry(0.09, 0.02, 0.07),
      0x15151a,
      0.8,
      0,
      [0.1, 0.2, -0.03],
    ),
    piece(
      new BoxGeometry(0.09, 0.02, 0.07),
      0x15151a,
      0.8,
      0,
      [-0.1, 0.44, 0.15],
    ),
    // Carrier and mudguards.
    piece(
      new BoxGeometry(0.14, 0.012, 0.36),
      0x2a2d33,
      0.4,
      0.6,
      [0, 0.74, 0.55],
    ),
    piece(rod([0.06, 0.74, 0.62], [0.05, R, 0.53], 0.006), 0x2a2d33, 0.4),
    piece(rod([-0.06, 0.74, 0.62], [-0.05, R, 0.53], 0.006), 0x2a2d33, 0.4),
  );
  shop.painted(parts, g);
  const wheels = [0.52, -0.54].map((z) => {
    const w = new Group();
    const spokes: BufferGeometry[] = [
      piece(
        new TorusGeometry(R - 0.02, 0.019, 9, 48).rotateY(Math.PI / 2),
        0x131313,
        0.85,
      ),
      piece(
        new TorusGeometry(R - 0.042, 0.01, 6, 48).rotateY(Math.PI / 2),
        chrome,
        0.2,
        0.9,
      ),
      piece(
        new CylinderGeometry(0.022, 0.022, 0.08, 12),
        chrome,
        0.25,
        0.9,
        [0, 0, 0],
        rot(0, 0, Math.PI / 2),
      ),
    ];
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * Math.PI * 2;
      spokes.push(
        piece(
          rod(
            [i % 2 ? 0.02 : -0.02, 0, 0],
            [0, Math.cos(a) * (R - 0.04), Math.sin(a) * (R - 0.04)],
            0.0018,
            4,
          ),
          chrome,
          0.3,
          0.8,
        ),
      );
    }
    shop.painted(spokes, w);
    w.position.set(0, R, z);
    g.add(w);
    return w;
  });
  return Object.assign(g, { wheels });
}
export const BALLOONS = [
  '#e5383b',
  '#2a9d8f',
  '#ffb703',
  '#3a86ff',
  '#ff7ab6',
  '#8ac926',
  '#f3722c',
  '#7b4fd0',
] as const;
/** One balloon with a knot; the neck is at the origin. */
export function balloon(shop: PropShop, color: string): Mesh {
  const g = lathe(
    [
      [0.001, 0],
      [0.014, 0.004],
      [0.008, 0.018],
      [0.05, 0.06],
      [0.108, 0.14],
      [0.142, 0.235],
      [0.135, 0.32],
      [0.095, 0.385],
      [0.04, 0.415],
      [0.001, 0.42],
    ],
    22,
  );
  return shop.mesh(
    g,
    shop.material(
      `balloon${color}`,
      () =>
        new MeshPhysicalMaterial({
          color,
          roughness: 0.18,
          clearcoat: 0.6,
          clearcoatRoughness: 0.1,
          emissive: new Color(color).multiplyScalar(0.13),
        }),
    ),
  );
}
export function banner(shop: PropShop, big: string, small: string): Group {
  const g = new Group();
  shop.sign(
    3.1,
    0.72,
    1024,
    (c, w, h) => {
      c.fillStyle = '#fffaf0';
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w, 0);
      c.lineTo(w - 60, h / 2);
      c.lineTo(w, h);
      c.lineTo(0, h);
      c.fill();
      c.fillStyle = '#0e7c86';
      c.fillRect(0, 0, w - 30, 16);
      c.fillRect(0, h - 16, w - 30, 16);
      c.fillStyle = '#12356b';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${h * 0.46}px ${SIGN}`;
      c.fillText(big, w / 2 - 20, h * 0.4);
      c.font = `500 ${h * 0.2}px ${SIGN}`;
      c.fillText(small, w / 2 - 20, h * 0.77);
    },
    g,
    undefined,
    true,
  );
  return g;
}

// ---------------------------------------------------------------- water

/** Steel water cooler with two taps; the front looks to +z. */
export function cooler(shop: PropShop): Group {
  const g = new Group();
  const steel = shop.material('steel', () =>
    look(
      'steel',
      { color: '#b9bec4', roughness: 0.28, metalness: 0.85 },
      {
        map: 'float s = nValue(vec2(vO.y * 420.0, vO.x * 3.0)); diffuseColor.rgb *= 0.86 + 0.2 * s; rough = 0.24 + 0.16 * s;',
      },
    ),
  );
  shop.mesh(
    new RoundedBoxGeometry(0.72, 1.3, 0.55, 3, 0.025),
    steel,
    g,
    [0, 0.75, 0],
  );
  shop.painted(
    [
      piece(
        new BoxGeometry(0.6, 0.03, 0.2),
        0x8b9096,
        0.3,
        0.8,
        [0, 0.72, 0.34],
      ),
      piece(
        new BoxGeometry(0.6, 0.06, 0.012),
        0x8b9096,
        0.3,
        0.8,
        [0, 0.745, 0.44],
      ),
      piece(new BoxGeometry(0.64, 0.12, 0.5), 0x33383f, 0.7, 0, [0, 0.07, 0]),
      ...[-0.17, 0.17].flatMap((x) => [
        piece(rod([x, 1.0, 0.27], [x, 1.0, 0.37], 0.018), 0xd8dade, 0.15, 0.9),
        piece(
          rod([x, 1.0, 0.365], [x, 0.94, 0.365], 0.014),
          0xd8dade,
          0.15,
          0.9,
        ),
        piece(
          new BoxGeometry(0.02, 0.05, 0.05),
          x < 0 ? 0x2767c4 : 0xc4362b,
          0.4,
          0,
          [x, 1.045, 0.34],
        ),
      ]),
    ],
    g,
  );
  shop.sign(
    0.42,
    0.12,
    384,
    (c, w, h) => {
      c.fillStyle = '#0f5fa8';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${h * 0.56}px ${SIGN}`;
      c.fillText('COLD WATER', w / 2, h * 0.54);
    },
    g,
    [0, 1.24, 0.279],
  );
  return g;
}
/** Still or rippling water, 1 m radius. `amount` uniform makes waves. */
export function pond(shop: PropShop): Mesh {
  const m = shop.material('pond', () =>
    look(
      'pond',
      {
        color: '#3f7f86',
        roughness: 0.06,
        metalness: 0.1,
        transparent: true,
        opacity: 0.9,
      },
      {
        map: /* glsl */ `
        float r = length(vO.xz), a = atan(vO.z, vO.x);
        float edge = 0.93 + 0.05 * sin(a * 3.0) + 0.03 * sin(a * 7.0 + 1.0);
        if (r > edge) discard;
        float deep = smoothstep(edge, 0.35, r);
        diffuseColor.rgb = mix(vec3(0.26, 0.42, 0.36), vec3(0.03, 0.20, 0.25), deep);
        diffuseColor.a = mix(0.45, 0.94, smoothstep(edge, edge - 0.12, r));
        high = 0.006 * sin(r * 60.0) + 0.012 * nValue(vO.xz * 22.0);
        rough = 0.05;`,
      },
    ),
  );
  const mesh = shop.mesh(
    new CircleGeometry(1, 64).rotateX(-Math.PI / 2),
    m,
    undefined,
    undefined,
    false,
  );
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}
/** A crocodile 3 m long, nose to −z, belly at y = 0. `jaw` opens. */
export function crocodile(
  shop: PropShop,
): Group & { jaw: Object3D; tail: Object3D[] } {
  const g = new Group();
  const skin = shop.material('croc', () =>
    look(
      'croc',
      { color: '#4d6b34', roughness: 0.5 },
      {
        map: /* glsl */ `
        vec2 s = vec2(vO.x * 13.0, vO.z * 10.0); vec2 f = fract(s + vec2(0.5 * mod(floor(s.y), 2.0), 0.0)) - 0.5;
        float plate = smoothstep(0.5, 0.3, max(abs(f.x), abs(f.y)));
        float top = smoothstep(-0.2, 0.7, vOn.y), n = n3(vO * 6.0);
        diffuseColor.rgb = mix(vec3(0.42, 0.44, 0.22), mix(vec3(0.05, 0.115, 0.03), vec3(0.14, 0.23, 0.06), n), top);
        diffuseColor.rgb *= mix(0.6, 1.1, plate);
        high = plate * 0.022; rough = mix(0.32, 0.6, plate);`,
      },
    ),
  );
  const ring = (z: number, w: number, h: number, y: number, k = 18) =>
    Array.from({ length: k }, (_, i) => {
      const a = (-i / k) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a);
      return new Vector3(
        Math.sign(c) * Math.abs(c) ** 0.8 * w,
        y + Math.sign(s) * Math.abs(s) ** 0.8 * h,
        z,
      );
    });
  shop.mesh(
    loft(
      [
        ring(-0.62, 0.17, 0.13, 0.25),
        ring(-0.45, 0.25, 0.17, 0.25),
        ring(-0.1, 0.33, 0.21, 0.24),
        ring(0.35, 0.34, 0.22, 0.23),
        ring(0.7, 0.26, 0.18, 0.22),
        ring(0.95, 0.17, 0.14, 0.2),
      ].reverse(),
      1,
    ),
    skin,
    g,
  );
  // Tail in three pieces that swing.
  const tail: Object3D[] = [];
  let parent: Object3D = g;
  for (const [z, r0, r1, l] of [
    [0.9, 0.17, 0.12, 0.5],
    [0.46, 0.125, 0.075, 0.5],
    [0.46, 0.078, 0.012, 0.55],
  ] as const) {
    const t = new Group();
    t.position.set(0, tail.length ? 0 : 0.2, z);
    shop.mesh(
      loft(
        [
          ring(-0.05, r0, r0 * 1.05, 0),
          ring(l * 0.5, (r0 + r1) / 2, ((r0 + r1) / 2) * 1.15, 0),
          ring(l, r1, r1 * 1.2, 0),
        ].reverse(),
        1,
      ),
      skin,
      t,
    );
    parent.add(t);
    parent = t;
    tail.push(t);
  }
  // Skull with the upper jaw; the lower one is on a hinge.
  const head = new Group();
  head.position.set(0, 0.28, -0.58);
  g.add(head);
  shop.mesh(
    loft(
      [
        ring(0.05, 0.17, 0.12, 0.02),
        ring(-0.14, 0.18, 0.12, 0.05),
        ring(-0.32, 0.12, 0.06, 0.04),
        ring(-0.62, 0.085, 0.04, 0.025),
        ring(-0.75, 0.095, 0.045, 0.03),
        ring(-0.8, 0.05, 0.02, 0.02),
      ],
      1,
    ),
    skin,
    head,
  );
  const jaw = new Group();
  jaw.position.set(0, -0.04, -0.06);
  head.add(jaw);
  shop.mesh(
    loft(
      [
        ring(0.04, 0.15, 0.05, -0.02),
        ring(-0.2, 0.13, 0.04, -0.02),
        ring(-0.55, 0.075, 0.028, -0.01),
        ring(-0.7, 0.07, 0.022, -0.005),
        ring(-0.73, 0.03, 0.01, 0),
      ],
      1,
    ),
    skin,
    jaw,
  );
  shop.mesh(
    new RoundedBoxGeometry(0.13, 0.015, 0.5, 2, 0.007),
    shop.plain('#c9756b', 0.4),
    jaw,
    [0, 0.012, -0.28],
  );
  const tooth: BufferGeometry[] = [],
    low: BufferGeometry[] = [];
  for (const s of [-1, 1])
    for (let i = 0; i < 9; i += 1) {
      const z = -0.2 - i * 0.063,
        w = 0.115 - i * 0.0045;
      tooth.push(
        piece(
          new ConeGeometry(0.0125, 0.052, 7),
          0xf6f1df,
          0.3,
          0,
          [s * w * (i > 6 ? 0.9 : 1), -0.03, z],
          rot(Math.PI),
        ),
      );
      low.push(
        piece(new ConeGeometry(0.011, 0.045, 7), 0xf6f1df, 0.3, 0, [
          s * w * 0.9,
          0.028,
          z + 0.09,
        ]),
      );
    }
  shop.painted(tooth, head);
  shop.painted(low, jaw);
  for (const s of [-1, 1]) {
    shop.mesh(new SphereGeometry(0.055, 16, 12), skin, head, [
      s * 0.1,
      0.165,
      -0.1,
    ]);
    shop.mesh(
      new SphereGeometry(0.036, 16, 12),
      shop.plain('#f2c230', 0.12),
      head,
      [s * 0.128, 0.175, -0.118],
    );
    shop.mesh(
      new SphereGeometry(0.018, 10, 8),
      shop.plain('#0b0b0b', 0.1),
      head,
      [s * 0.15, 0.178, -0.132],
    );
    for (const z of [-0.32, 0.5]) {
      const leg = shop.mesh(
        loft(
          [
            ring(0, 0.1, 0.1, 0, 12),
            ring(0.14, 0.08, 0.085, 0, 12),
            ring(0.27, 0.06, 0.06, 0, 12),
          ].reverse(),
          1,
        ),
        skin,
        g,
        [s * 0.27, 0.21, z],
      );
      leg.rotation.set(0.7, (s * Math.PI) / 2 - s * 0.2, 0, 'YXZ');
      shop.painted(
        [0, 1, 2, 3].map((k) =>
          piece(
            new CapsuleGeometry(0.018, 0.07, 3, 8),
            0x33481f,
            0.5,
            0,
            [
              s * (0.46 + (k === 0 || k === 3 ? 0 : 0.02)),
              0.025,
              z + (k - 1.5) * 0.045 - 0.03,
            ],
            rot(Math.PI / 2, -s * 0.7 + (k - 1.5) * 0.12),
          ),
        ),
        g,
      );
    }
  }
  // Ridge of the back.
  const ridge: BufferGeometry[] = [];
  for (let i = 0; i < 12; i += 1)
    for (const s of [-1, 1])
      ridge.push(
        piece(new ConeGeometry(0.035, 0.07, 5), 0x2c4218, 0.6, 0, [
          s * 0.09,
          0.455 - Math.abs(i - 5) * 0.012,
          -0.42 + i * 0.115,
        ]),
      );
  shop.painted(ridge, g);
  return Object.assign(g, { jaw, tail });
}
/** A card on a ribbon that hangs round a neck; faces −z. `wide` is the loop. */
export function neckCard(
  shop: PropShop,
  lines: readonly [string, string, string],
  wide = 0.2,
  dye = '#1b6fb5',
): Group {
  const g = new Group();
  shop.mesh(
    tube(
      [
        [-wide, 0.02, 0.1],
        [-wide * 0.75, -0.18, -0.06],
        [0, -0.42, -0.1],
        [wide * 0.75, -0.18, -0.06],
        [wide, 0.02, 0.1],
      ],
      0.012,
      false,
      30,
      6,
    ),
    shop.plain(dye, 0.7),
    g,
  );
  const card = shop.sign(
    0.3,
    0.42,
    384,
    (c, w, h) => {
      c.fillStyle = '#fdfdfb';
      c.beginPath();
      c.roundRect(3, 3, w - 6, h - 6, 22);
      c.fill();
      c.fillStyle = dye;
      c.fillRect(3, 34, w - 6, 92);
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 62px ${SIGN}`;
      c.fillText(lines[0], w / 2, 82);
      c.fillStyle = '#c8d4e2';
      c.fillRect(w / 2 - 85, 152, 170, 170);
      c.fillStyle = '#4b5d73';
      c.beginPath();
      c.arc(w / 2, 214, 38, 0, 7);
      c.ellipse(w / 2, 322, 72, 58, 0, Math.PI, 0);
      c.fill();
      c.fillStyle = '#1b2338';
      c.font = `700 50px ${SIGN}`;
      c.fillText(lines[1], w / 2, 372);
      c.font = `500 40px ${SIGN}`;
      c.fillText(lines[2], w / 2, 436);
    },
    g,
    [0, -0.62, -0.115],
    true,
  );
  card.rotation.y = Math.PI;
  return g;
}
export function rubberDuck(shop: PropShop): Group {
  const g = new Group();
  const y = shop.plain('#ffcf1f', 0.25);
  const body = shop.mesh(new SphereGeometry(0.09, 22, 16), y, g, [0, 0.06, 0]);
  body.scale.set(0.85, 0.72, 1.15);
  shop.mesh(new SphereGeometry(0.057, 20, 14), y, g, [0, 0.155, -0.05]);
  const beak = shop.mesh(
    new SphereGeometry(0.028, 12, 8),
    shop.plain('#f0641e', 0.3),
    g,
    [0, 0.148, -0.108],
  );
  beak.scale.set(1, 0.42, 1);
  const tail = shop.mesh(
    new ConeGeometry(0.035, 0.08, 12),
    y,
    g,
    [0, 0.105, 0.1],
  );
  tail.rotation.x = 0.8;
  for (const s of [-1, 1])
    shop.mesh(new SphereGeometry(0.009, 8, 6), shop.plain('#141414', 0.1), g, [
      s * 0.026,
      0.172,
      -0.096,
    ]);
  return g;
}

// ---------------------------------------------------------------- robot

/** A student's robot, 1 m tall for a scale of 1; the face looks to −z. */
export function robot(shop: PropShop) {
  const g = new Group();
  const shell = shop.plain('#e9edf0', 0.32, 0.05),
    blue = shop.plain('#1f6fd1', 0.35, 0.1),
    dark = shop.plain('#20252c', 0.45, 0.3),
    steel = shop.plain('#9aa1aa', 0.3, 0.85);
  const glow = shop.material(
    'robot-eye',
    () =>
      new MeshStandardMaterial({
        color: '#0a1a20',
        emissive: '#4ff0ff',
        emissiveIntensity: 2.2,
      }),
  );
  const body = new Group();
  body.position.y = 0.42;
  g.add(body);
  shop.mesh(
    new RoundedBoxGeometry(0.4, 0.34, 0.27, 5, 0.06),
    shell,
    body,
    [0, 0.12, 0],
  );
  shop.mesh(
    new RoundedBoxGeometry(0.26, 0.17, 0.03, 3, 0.012),
    dark,
    body,
    [0, 0.14, -0.135],
  );
  for (let i = 0; i < 3; i += 1)
    shop.mesh(new SphereGeometry(0.014, 12, 8), i === 1 ? glow : blue, body, [
      -0.06 + i * 0.06,
      0.17,
      -0.153,
    ]);
  shop.mesh(
    new CylinderGeometry(0.05, 0.05, 0.08, 18),
    steel,
    body,
    [0, 0.31, 0],
  );
  const head = new Group();
  head.position.y = 0.44;
  body.add(head);
  shop.mesh(new RoundedBoxGeometry(0.33, 0.22, 0.23, 5, 0.07), shell, head);
  shop.mesh(
    new RoundedBoxGeometry(0.27, 0.13, 0.03, 4, 0.014),
    dark,
    head,
    [0, 0, -0.112],
  );
  const eyes = [-1, 1].map((s) => {
    const e = shop.mesh(new SphereGeometry(0.03, 18, 12), glow, head, [
      s * 0.065,
      0.005,
      -0.125,
    ]);
    e.scale.z = 0.35;
    return e;
  });
  shop.mesh(rod([0.09, 0.1, 0], [0.12, 0.23, 0], 0.007), steel, head);
  shop.mesh(
    new SphereGeometry(0.022, 14, 10),
    shop.plain('#e23b2e', 0.3),
    head,
    [0.12, 0.235, 0],
  );
  for (const s of [-1, 1])
    shop.mesh(
      new CylinderGeometry(0.045, 0.045, 0.03, 20).rotateZ(Math.PI / 2),
      blue,
      head,
      [s * 0.175, 0, 0],
    );
  const arms = [-1, 1].map((s) => {
    const arm = new Group();
    arm.position.set(s * 0.235, 0.22, 0);
    body.add(arm);
    shop.mesh(new SphereGeometry(0.055, 18, 12), blue, arm);
    shop.mesh(rod([0, -0.03, 0], [s * 0.02, -0.17, 0], 0.026, 14), steel, arm);
    const fore = new Group();
    fore.position.set(s * 0.02, -0.18, 0);
    arm.add(fore);
    shop.mesh(new SphereGeometry(0.036, 16, 10), dark, fore);
    shop.mesh(
      new RoundedBoxGeometry(0.075, 0.075, 0.17, 3, 0.025),
      shell,
      fore,
      [0, 0, -0.1],
    );
    for (const k of [-1, 1])
      shop.mesh(
        new RoundedBoxGeometry(0.018, 0.045, 0.075, 2, 0.007),
        dark,
        fore,
        [k * 0.028, 0, -0.21],
      );
    return { arm, fore };
  });
  const legs = [-1, 1].map((s) => {
    const leg = new Group();
    leg.position.set(s * 0.11, 0.4, 0);
    g.add(leg);
    shop.mesh(rod([0, 0, 0], [0, -0.3, 0], 0.032, 14), steel, leg);
    shop.mesh(new SphereGeometry(0.045, 16, 10), dark, leg, [0, -0.15, 0]);
    shop.mesh(
      new RoundedBoxGeometry(0.14, 0.08, 0.24, 4, 0.03),
      blue,
      leg,
      [0, -0.36, -0.03],
    );
    return leg;
  });
  return { group: g, body, head, eyes, arms, legs };
}
export function flowerPot(shop: PropShop): Group {
  const g = new Group();
  shop.mesh(
    lathe(
      [
        [0, 0.01],
        [0.1, 0],
        [0.15, 0.22],
        [0.17, 0.22],
        [0.17, 0.27],
        [0.14, 0.27],
        [0.135, 0.23],
        [0, 0.23],
      ],
      28,
    ),
    shop.plain('#a9522d', 0.85),
    g,
  );
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.4,
      r = 0.03 + (i % 3) * 0.035,
      x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      y = 0.42 + (i % 4) * 0.045;
    parts.push(
      piece(
        rod([x * 0.4, 0.22, z * 0.4], [x * 1.5, y, z * 1.5], 0.006, 5),
        0x3d7a2c,
        0.8,
      ),
      piece(
        new IcosahedronGeometry(0.036, 1),
        [0xe63946, 0xffb703, 0xf07ab8][i % 3]!,
        0.7,
        0,
        [x * 1.5, y + 0.02, z * 1.5],
      ),
      piece(
        new SphereGeometry(0.05, 8, 5).scale(1, 0.22, 0.5),
        0x4c8f35,
        0.8,
        0,
        [x * 1.9, y - 0.12, z * 1.9],
        rot(0, a),
      ),
    );
  }
  shop.painted(parts, g);
  return g;
}
export function whiteboard(shop: PropShop, text: readonly string[]): Group {
  const g = new Group();
  shop.painted(
    [
      piece(
        new BoxGeometry(1.7, 1.1, 0.03),
        0xc4c8cc,
        0.35,
        0.5,
        [0, 0, -0.02],
      ),
      piece(
        new BoxGeometry(0.5, 0.03, 0.07),
        0x9aa0a6,
        0.4,
        0.5,
        [0, -0.55, 0.02],
      ),
    ],
    g,
  );
  shop.sign(
    1.6,
    1,
    800,
    (c, w, h) => {
      c.fillStyle = '#fbfcfd';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#c4242f';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${h * 0.24}px "Segoe Print", "Comic Sans MS", cursive`;
      c.fillText(text[0]!, w / 2, h * 0.32, w * 0.9);
      c.fillStyle = '#1c3f94';
      c.font = `600 ${h * 0.13}px "Segoe Print", "Comic Sans MS", cursive`;
      c.fillText(text[1]!, w / 2, h * 0.62);
      c.fillText(text[2]!, w / 2, h * 0.82);
    },
    g,
  );
  return g;
}
export function flower(shop: PropShop): Group {
  const g = new Group();
  const parts: BufferGeometry[] = [
    piece(new SphereGeometry(0.028, 12, 8), 0xf7c531, 0.7),
  ];
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    parts.push(
      piece(
        new SphereGeometry(0.038, 12, 7).scale(1, 0.62, 0.35),
        0xf25a93,
        0.6,
        0,
        [Math.cos(a) * 0.055, Math.sin(a) * 0.055, 0.004],
        rot(0, 0, a),
      ),
    );
  }
  parts.push(
    piece(rod([0, 0, 0.02], [0.02, -0.14, 0.05], 0.007), 0x3d7a2c, 0.8),
  );
  shop.painted(parts, g);
  return g;
}

// ---------------------------------------------------------------- pigeon

/** A pigeon 0.33 m long, beak to −z, feet at y = 0. */
export function pigeon(shop: PropShop) {
  const g = new Group();
  const feathers = shop.material('pigeon', () =>
    look(
      'pigeon',
      { color: '#8d949f', roughness: 0.62 },
      {
        map: /* glsl */ `
        // Lengths as on the small bird: 0.33 m from beak to tail.
        float z = vO.z, n = n3(vO * 24.0);
        vec3 grey = mix(vec3(0.27, 0.30, 0.35), vec3(0.42, 0.45, 0.50), n);
        float neck = smoothstep(0.17, 0.215, vO.y) * smoothstep(0.268, 0.225, vO.y);
        vec3 shine = mix(vec3(0.05, 0.30, 0.20), vec3(0.32, 0.10, 0.34), 0.5 + 0.5 * sin(vO.y * 160.0 + vOn.x * 3.0));
        diffuseColor.rgb = mix(grey, shine, neck);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.19, 0.23), smoothstep(0.255, 0.27, vO.y));
        vec2 s = vec2(vO.x * 70.0, vO.z * 46.0); s.x += 0.5 * mod(floor(s.y), 2.0);
        float scale_ = smoothstep(0.62, 0.3, length(fract(s) - vec2(0.5, 0.25)));
        diffuseColor.rgb *= 0.8 + 0.32 * scale_;
        rough = mix(0.66, 0.3, neck); high = 0.0012 * scale_;`,
      },
    ),
  );
  const wing = shop.material('pigeon-wing', () =>
    look(
      'pigeon-wing',
      { color: '#8d949f', roughness: 0.62, side: DoubleSide },
      {
        map: /* glsl */ `
        float bars = max(smoothstep(0.012, 0.007, abs(vO.z - 0.035)), smoothstep(0.012, 0.007, abs(vO.z - 0.075)));
        float quill = cover(vO.y * 62.0, 0.16);
        diffuseColor.rgb = mix(vec3(0.40, 0.43, 0.48), vec3(0.055, 0.06, 0.075), bars);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.11, 0.13), smoothstep(0.10, 0.15, vO.z));
        diffuseColor.rgb *= 1.0 - 0.3 * quill;`,
      },
    ),
  );
  const ring = (y: number, z: number, w: number, h: number, tilt = 0, k = 20) =>
    Array.from({ length: k }, (_, i) => {
      const a = (-i / k) * Math.PI * 2;
      const v = Math.sin(a) * h;
      return new Vector3(
        Math.cos(a) * w,
        y + v * Math.cos(tilt),
        z + v * Math.sin(tilt),
      );
    });
  shop.mesh(
    loft(
      [
        ring(0.115, 0.13, 0.012, 0.008),
        ring(0.112, 0.1, 0.04, 0.03),
        ring(0.112, 0.045, 0.062, 0.052),
        ring(0.118, -0.01, 0.068, 0.062, -0.2),
        ring(0.14, -0.055, 0.058, 0.056, -0.7),
        ring(0.178, -0.082, 0.04, 0.04, -1.1),
        ring(0.214, -0.088, 0.029, 0.03, -1.35),
        ring(0.246, -0.091, 0.026, 0.028, -1.5),
      ],
      1.2,
    ),
    feathers,
    g,
  );
  const head = new Group();
  head.position.set(0, 0.24, -0.092);
  g.add(head);
  const skull = new SphereGeometry(0.033, 26, 18);
  // The shader of the feathers reads places of the whole bird.
  skull.translate(0, 0.258, 0);
  const ball = shop.mesh(skull, feathers, head, [0, -0.244, 0]);
  ball.scale.set(0.84, 0.92, 1.16);
  ball.position.y = -0.244 + 0.258 * 0.08;
  shop.painted(
    [
      piece(
        new ConeGeometry(0.0105, 0.05, 12),
        0x2c2f36,
        0.35,
        0,
        [0, 0.002, -0.056],
        rot(-Math.PI / 2 - 0.22),
      ),
      piece(
        new SphereGeometry(0.0078, 10, 7),
        0xf0ede6,
        0.8,
        0,
        [0, 0.016, -0.036],
      ),
    ],
    head,
  );
  for (const s of [-1, 1]) {
    shop.mesh(
      new SphereGeometry(0.0095, 16, 10).scale(0.34, 1, 1),
      shop.plain('#f08a24', 0.12),
      head,
      [s * 0.0262, 0.016, -0.012],
    );
    shop.mesh(
      new SphereGeometry(0.0055, 12, 8).scale(0.4, 1, 1),
      shop.plain('#0a0a0a', 0.05),
      head,
      [s * 0.0284, 0.0162, -0.0126],
    );
  }
  const wings = [-1, 1].map((s) => {
    const w = new Group();
    w.position.set(s * 0.055, 0.135, -0.03);
    g.add(w);
    const fan: Vector3[][] = [];
    for (let i = 0; i <= 9; i += 1) {
      const t = i / 9,
        h = 0.053 * Math.min(1, 0.45 + t * 3) * (1 - t) ** 0.62 + 0.004;
      fan.push(
        Array.from({ length: 10 }, (_, k) => {
          const a = (-k / 10) * Math.PI * 2;
          return new Vector3(
            s * (0.008 + Math.cos(a) * 0.007 - t * t * 0.03),
            Math.sin(a) * h - t * 0.016,
            -0.03 + t * 0.2,
          );
        }),
      );
    }
    shop.mesh(loft(fan, 1.2), wing, w);
    return w;
  });
  const tail = shop.mesh(
    new RoundedBoxGeometry(0.06, 0.008, 0.1, 2, 0.003),
    wing,
    g,
    [0, 0.11, 0.165],
  );
  tail.rotation.x = 0.12;
  const pink = 0xc4574c;
  const feet: BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    feet.push(
      piece(
        rod([s * 0.026, 0.07, 0.01], [s * 0.028, 0.008, 0], 0.0048, 7),
        pink,
        0.6,
      ),
    );
    for (const k of [-0.5, 0, 0.5])
      feet.push(
        piece(
          rod(
            [s * 0.028, 0.006, 0],
            [s * 0.028 + Math.sin(k) * 0.032, 0.004, -Math.cos(k) * 0.034],
            0.0036,
            6,
          ),
          pink,
          0.6,
        ),
      );
    feet.push(
      piece(
        rod([s * 0.028, 0.006, 0], [s * 0.028, 0.004, 0.02], 0.0034, 6),
        pink,
        0.6,
      ),
    );
  }
  shop.painted(feet, g);
  return { group: g, head, wings, tail };
}
/** Wi-Fi box with three aerials on a pole; the top is at 2.6 m. */
export function antenna(shop: PropShop): Group {
  const g = new Group();
  shop.painted(
    [
      piece(
        new CylinderGeometry(0.035, 0.045, 2.4, 14),
        0x6f767e,
        0.4,
        0.7,
        [0, 1.2, 0],
      ),
      piece(
        new CylinderGeometry(0.2, 0.24, 0.12, 18),
        0x8b8f94,
        0.8,
        0.1,
        [0, 0.06, 0],
      ),
      piece(
        new RoundedBoxGeometry(0.36, 0.1, 0.26, 3, 0.03),
        0xf0f2f4,
        0.4,
        0,
        [0, 2.45, 0],
      ),
      ...[-0.13, 0, 0.13].map((x) =>
        piece(rod([x, 2.48, 0.1], [x * 1.5, 2.74, 0.15], 0.012), 0x20242a, 0.5),
      ),
    ],
    g,
  );
  shop.mesh(
    new SphereGeometry(0.012, 8, 6),
    shop.material(
      'led',
      () =>
        new MeshStandardMaterial({
          color: '#052',
          emissive: '#3dff7a',
          emissiveIntensity: 2,
        }),
    ),
    g,
    [0.1, 2.45, -0.132],
  );
  return g;
}
/** Satellite dish, 1 m across, bowl to +y. */
export function dish(shop: PropShop): Group {
  const g = new Group();
  const white = shop.material(
    'dish',
    () =>
      new MeshStandardMaterial({
        color: '#dfe3e6',
        roughness: 0.35,
        metalness: 0.3,
        side: DoubleSide,
      }),
  );
  const rows: [number, number][] = [];
  for (let i = 0; i <= 10; i += 1)
    rows.push([i * 0.05 + 0.001, (i * 0.05) ** 2 * 0.62]);
  shop.mesh(lathe(rows, 40), white, g);
  shop.painted(
    [
      ...[0, 2.09, 4.19].map((a) =>
        piece(
          rod(
            [Math.cos(a) * 0.45, 0.13, Math.sin(a) * 0.45],
            [0, 0.42, 0],
            0.009,
          ),
          0x888e95,
          0.4,
          0.7,
        ),
      ),
      piece(
        new CylinderGeometry(0.035, 0.045, 0.1, 14),
        0x30353c,
        0.5,
        0,
        [0, 0.42, 0],
      ),
    ],
    g,
  );
  return g;
}

// ---------------------------------------------------------------- of every day

export function bin(shop: PropShop): Group {
  const g = new Group();
  shop.mesh(
    lathe(
      [
        [0, 0.02],
        [0.17, 0.02],
        [0.22, 0.62],
        [0.235, 0.64],
        [0.2, 0.66],
        [0.19, 0.6],
        [0, 0.55],
      ],
      26,
    ),
    shop.plain('#2f7d4a', 0.55),
    g,
  );
  return g;
}
export function bench(shop: PropShop): Group {
  const g = new Group();
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 4; i += 1)
    parts.push(
      piece(new BoxGeometry(1.6, 0.03, 0.09), 0x8a5a33, 0.7, 0, [
        0,
        0.45,
        -0.15 + i * 0.1,
      ]),
    );
  for (const s of [-1, 1])
    parts.push(
      piece(new BoxGeometry(0.05, 0.44, 0.38), 0x33373d, 0.5, 0.4, [
        s * 0.68,
        0.22,
        0,
      ]),
    );
  shop.painted(parts, g);
  return g;
}
export function schoolBag(shop: PropShop, color = 0x274690): Group {
  const g = new Group();
  shop.painted(
    [
      piece(
        new RoundedBoxGeometry(0.3, 0.4, 0.16, 4, 0.06),
        color,
        0.9,
        0,
        [0, 0.2, 0],
      ),
      piece(
        new RoundedBoxGeometry(0.22, 0.17, 0.07, 3, 0.025),
        color,
        0.9,
        0,
        [0, 0.13, 0.095],
      ),
      piece(
        tube(
          [
            [-0.06, 0.39, -0.02],
            [0, 0.46, -0.02],
            [0.06, 0.39, -0.02],
          ],
          0.011,
        ),
        0x14161c,
        0.8,
      ),
    ],
    g,
  );
  return g;
}
export function football(shop: PropShop): Mesh {
  const m = shop.material('football', () =>
    look(
      'rumour-ball',
      { color: '#ffffff', roughness: 0.4 },
      {
        map: 'vec3 d = normalize(vO); float k = 0.0; const float g = 1.618; vec3 p[6]; p[0]=vec3(0,1,g); p[1]=vec3(1,g,0); p[2]=vec3(g,0,1); p[3]=vec3(0,-1,g); p[4]=vec3(-1,g,0); p[5]=vec3(g,0,-1); for (int i=0;i<6;i++) k = max(k, abs(dot(d, normalize(p[i])))); diffuseColor.rgb = mix(vec3(0.9), vec3(0.03), smoothstep(0.945, 0.955, k));',
      },
    ),
  );
  return shop.mesh(new SphereGeometry(0.11, 32, 22), m);
}
export function cone(shop: PropShop): Group {
  const g = new Group();
  shop.painted(
    [
      piece(new BoxGeometry(0.34, 0.03, 0.34), 0x1c1c1f, 0.8, 0, [0, 0.015, 0]),
      piece(
        new CylinderGeometry(0.1, 0.14, 0.2, 20),
        0xf0591a,
        0.6,
        0,
        [0, 0.13, 0],
      ),
      piece(
        new CylinderGeometry(0.066, 0.1, 0.16, 20),
        0xf4f4f0,
        0.5,
        0,
        [0, 0.31, 0],
      ),
      piece(
        new CylinderGeometry(0.025, 0.066, 0.2, 20),
        0xf0591a,
        0.6,
        0,
        [0, 0.49, 0],
      ),
    ],
    g,
  );
  return g;
}
export function umbrella(shop: PropShop): Group {
  const g = new Group();
  const cloth = shop.material('umbrella', () =>
    look(
      'umbrella',
      { color: '#c43b52', roughness: 0.8, side: DoubleSide },
      {
        map: 'float a = atan(vO.z, vO.x) / 6.28318 * 8.0; diffuseColor.rgb = mix(vec3(0.55, 0.04, 0.09), vec3(0.88, 0.82, 0.7), step(0.5, fract(a * 0.5)));',
      },
    ),
  );
  shop.mesh(
    lathe(
      [
        [0.001, 0.36],
        [0.2, 0.33],
        [0.42, 0.22],
        [0.58, 0.05],
      ],
      8,
    ),
    cloth,
    g,
    [0, 1.75, 0],
  );
  shop.mesh(
    rod([0, 0, 0], [0, 2.14, 0], 0.012),
    shop.plain('#8c8f94', 0.3, 0.8),
    g,
  );
  return g;
}
/** Board on two legs that a rumour gets pinned to; faces +z. */
export function noticeBoard(shop: PropShop): Group {
  const g = new Group();
  shop.painted(
    [
      piece(new BoxGeometry(0.06, 2.0, 0.06), 0x5a3a20, 0.8, 0, [-0.8, 1, 0]),
      piece(new BoxGeometry(0.06, 2.0, 0.06), 0x5a3a20, 0.8, 0, [0.8, 1, 0]),
      piece(new BoxGeometry(1.66, 1.06, 0.05), 0x6b4526, 0.8, 0, [0, 1.42, 0]),
      piece(
        new BoxGeometry(1.54, 0.94, 0.02),
        0xb98a55,
        0.95,
        0,
        [0, 1.42, 0.026],
      ),
      ...[
        [-0.5, 1.6, 0xfdf6d8, 0.1],
        [-0.42, 1.2, 0xd9ecff, -0.08],
        [0.52, 1.24, 0xffe0e0, 0.12],
      ].map(([x, y, c, a]) =>
        piece(
          new BoxGeometry(0.3, 0.36, 0.004),
          c!,
          0.95,
          0,
          [x!, y!, 0.04],
          rot(0, 0, a),
        ),
      ),
    ],
    g,
  );
  return g;
}
/** Water ring that spreads on the ground (flat, faces up). */
export const ripple = (shop: PropShop): Mesh =>
  shop.mesh(
    new RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2),
    shop.material(
      'ripple',
      () =>
        new MeshStandardMaterial({
          color: '#dff4f6',
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        }),
    ),
    undefined,
    undefined,
    false,
  );
/** A hard suitcase 0.55 m wide with a flight tag; the front looks to +z. */
export function suitcase(shop: PropShop, from: string, to: string): Group {
  const g = new Group();
  shop.painted(
    [
      piece(
        new RoundedBoxGeometry(0.56, 0.4, 0.2, 4, 0.04),
        0xc2452d,
        0.45,
        0,
        [0, 0, 0],
      ),
      ...[-0.18, 0, 0.18].map((x) =>
        piece(
          new RoundedBoxGeometry(0.03, 0.402, 0.21, 2, 0.01),
          0xa83722,
          0.45,
          0,
          [x, 0, 0],
        ),
      ),
      piece(
        tube(
          [
            [-0.08, 0.19, 0],
            [-0.07, 0.25, 0],
            [0.07, 0.25, 0],
            [0.08, 0.19, 0],
          ],
          0.012,
        ),
        0x20242a,
        0.5,
      ),
      piece(
        new BoxGeometry(0.05, 0.035, 0.012),
        0xd7b45a,
        0.3,
        0.8,
        [-0.15, 0.15, 0.103],
      ),
      piece(
        new BoxGeometry(0.05, 0.035, 0.012),
        0xd7b45a,
        0.3,
        0.8,
        [0.15, 0.15, 0.103],
      ),
    ],
    g,
  );
  shop.sign(
    0.3,
    0.17,
    384,
    (c, w, h) => {
      c.fillStyle = '#fffdf4';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#0e7c86';
      c.fillRect(0, 0, w, 46);
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 32px ${SIGN}`;
      c.fillText('CYCLE AIR', w / 2, 25);
      c.fillStyle = '#16233f';
      c.font = `700 62px ${SIGN}`;
      c.fillText(`${from} > ${to}`, w / 2, h * 0.63);
    },
    g,
    [0, -0.03, 0.112],
  );
  return g;
}
