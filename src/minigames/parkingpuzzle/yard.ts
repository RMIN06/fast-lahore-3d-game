import * as THREE from 'three';
import { loadVehicle } from '../../realism/vehicles';
import { fuse, lathe, piece, rod, rot, Workshop } from '../sports/props';
import { BASE, Bikes, LEAN } from './bike';
import { Ground } from './ground';
import { SIZE } from './rules';
import type { Puzzle } from './rules';

// What stands in the yard: the bikes of the bike park, two kinds of hand cart,
// kerb stones round the square and chalk on the ground. The frame: x to the
// right (the way out), z towards the viewer, one square is one metre.

export const HALF = SIZE / 2;
const YOURS = 0xb8191c;
const OTHERS = [
  0x17181c, 0x24406e, 0xa3a6a8, 0x5a5e63, 0x101114, 0x31568c, 0xd9d8d3,
] as const;

type P3 = readonly [number, number, number];
const box = (
  s: P3,
  at: P3,
  color: number,
  rough = 0.8,
  metal = 0,
  turn?: THREE.Matrix4,
) => piece(new THREE.BoxGeometry(...s), color, rough, metal, at, turn);

/** The two axles of a cart, and their height. */
const AXLES = [-0.45, 0.82] as const,
  AXLE = 0.292;
/** Steering of a parked bike, and the seat where a helmet lies. */
const PARKED = 0.42;
const HELMETS = [0xe8e4da, 0x1f2226, 0xb8191c, 0x2b4a86] as const;

/** A flat wooden hand cart, 2.7 m with its handle, pushed from the left. */
function cart(load: 0 | 1): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [];
  const green = load ? 0x2f6f8c : 0x3f7a46,
    wood = 0x9a7046;
  const y = 0.72;
  for (let i = 0; i < 5; i += 1)
    out.push(box([2.02, 0.035, 0.148], [0.18, y, -0.32 + i * 0.16], wood, 0.9));
  for (const z of [-0.4, 0.4]) {
    out.push(
      box([2.06, 0.11, 0.035], [0.18, y - 0.02, z], green, 0.55),
      box([2.02, 0.025, 0.03], [0.18, y + 0.16, z], green, 0.55),
      // Handles.
      piece(
        rod([-0.8, y - 0.02, z * 0.9], [-1.32, y + 0.13, z * 0.8], 0.022),
        wood,
        0.7,
      ),
    );
    for (const x of [-0.8, 0.18, 1.17])
      out.push(box([0.03, 0.19, 0.03], [x, y + 0.08, z], green, 0.55));
  }
  for (const x of [-0.82, 1.18])
    out.push(box([0.035, 0.11, 0.8], [x, y - 0.02, 0], green, 0.55));
  out.push(
    piece(
      rod([-1.32, y + 0.13, -0.33], [-1.32, y + 0.13, 0.33], 0.02),
      0x6e4a2a,
      0.6,
    ),
  );
  for (const x of AXLES) {
    for (const z of [-0.27, 0.27])
      out.push(box([0.05, 0.4, 0.05], [x, 0.49, z], green, 0.6));
  }
  if (load) {
    // Crates of oranges and guavas under half a cloth.
    for (const [i, x] of [-0.45, 0.15, 0.75].entries()) {
      out.push(box([0.54, 0.05, 0.66], [x, y + 0.045, 0], 0xb48a55, 0.9));
      for (let a = 0; a < 5; a += 1)
        for (let b = 0; b < 6; b += 1)
          out.push(
            piece(
              new THREE.IcosahedronGeometry(0.052, 1),
              i === 1 ? 0x9db04a : 0xe07b1c,
              0.55,
              0,
              [
                x - 0.21 + a * 0.105,
                y +
                  0.115 +
                  0.035 * Math.cos((a - 2) * 0.8) * Math.cos((b - 2.5) * 0.6),
                -0.265 + b * 0.106,
              ],
            ),
          );
    }
  } else {
    // Sacks and a scale.
    for (const [x, z, t] of [
      [-0.5, 0.12, 0.2],
      [-0.42, -0.2, -0.3],
      [0.12, 0.05, 0.9],
    ] as const)
      out.push(
        piece(
          lathe(
            [
              [0, 0],
              [0.2, 0.01],
              [0.235, 0.12],
              [0.22, 0.3],
              [0.13, 0.4],
              [0.05, 0.43],
              [0.09, 0.5],
              [0, 0.5],
            ],
            12,
          ),
          0xc9b48a,
          0.95,
          0,
          [x, y + 0.02, z],
          rot(0, t, 0.05),
        ),
      );
    out.push(
      box([0.36, 0.3, 0.42], [0.82, y + 0.17, 0.05], 0x8a5f38, 0.9),
      box([0.38, 0.03, 0.44], [0.82, y + 0.33, 0.05], 0xa97d4a, 0.9),
      piece(
        lathe(
          [
            [0, 0],
            [0.13, 0.02],
            [0.15, 0.045],
          ],
          18,
        ),
        0xc8ccd0,
        0.3,
        0.9,
        [0.82, y + 0.36, 0.05],
      ),
    );
  }
  return fuse(out);
}

/** Two bicycle wheels on their axle, round the origin. */
function axle(): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [
    piece(rod([0, 0, -0.36], [0, 0, 0.36], 0.016), 0x4c4f53, 0.5, 0.6),
  ];
  for (const z of [-0.33, 0.33]) {
    out.push(
      piece(new THREE.TorusGeometry(0.27, 0.022, 8, 26), 0x17171a, 0.9, 0, [
        0,
        0,
        z,
      ]),
      piece(new THREE.TorusGeometry(0.247, 0.01, 6, 26), 0x9aa0a5, 0.35, 0.8, [
        0,
        0,
        z,
      ]),
      piece(
        new THREE.CylinderGeometry(0.03, 0.03, 0.07, 10),
        0x7c8085,
        0.4,
        0.8,
        [0, 0, z],
        rot(Math.PI / 2),
      ),
    );
    for (let k = 0; k < 6; k += 1) {
      const a = (k * Math.PI) / 6,
        c = 0.245 * Math.cos(a),
        s = 0.245 * Math.sin(a);
      out.push(
        piece(rod([c, s, z], [-c, -s, z], 0.003, 4), 0xb5bac0, 0.35, 0.8),
      );
    }
  }
  return fuse(out);
}

/** A helmet as people leave it on the seat: opening down, visor to the front. */
function helmet(): THREE.BufferGeometry {
  const shell = lathe(
    [
      [0.098, 0.004],
      [0.118, 0],
      [0.13, 0.03],
      [0.135, 0.09],
      [0.126, 0.15],
      [0.1, 0.198],
      [0.055, 0.228],
      [0, 0.236],
    ],
    26,
  );
  const visor = new THREE.SphereGeometry(
    0.1365,
    18,
    8,
    Math.PI - 0.95,
    1.9,
    1.12,
    0.72,
  ).rotateY(Math.PI);
  return fuse([
    piece(shell, 0xffffff, 0.22, 0.05),
    piece(visor, 0x15181c, 0.08, 0.3, [0.002, 0.1, 0]),
    piece(
      new THREE.TorusGeometry(0.12, 0.007, 8, 26),
      0x1b1b1d,
      0.8,
      0,
      [0, 0.007, 0],
      rot(Math.PI / 2),
    ),
  ]);
}

interface Body {
  /** Index in the bikes' mesh, or a cart of its own. */
  bike?: number;
  mesh?: THREE.Mesh;
  /** First of its two axles. */
  axle: number;
  /** Index of the helmet on its seat. */
  helmet?: number;
  turn: number;
  /** 1 on its stand … 0 upright in somebody's hands. */
  rest: number;
  /** Way of the wheels (m), forward. */
  roll: number;
  x: number;
  z: number;
  /** The mark it is drawing, and where that began. */
  mark: number;
  fromX: number;
  fromZ: number;
}

/** Old marks and stains: the same in every visit to a yard. */
function stains(level: number) {
  const pick = (i: number) => {
    const s = Math.sin((level + 1) * 12.99 + i * 78.23) * 43758.5;
    return s - Math.floor(s);
  };
  return [
    ...Array.from({ length: 13 }, (_, i) => {
      const flat = pick(i) > 0.45,
        a = (pick(i + 20) - 0.5) * 3.4,
        b = Math.floor(pick(i + 40) * SIZE) - HALF + 0.5;
      const off = b + (pick(i + 60) - 0.5) * 0.5;
      return [
        flat ? a : off,
        flat ? off : a,
        1.4 + 2.2 * pick(i + 80),
        0.05 + 0.03 * pick(i + 90),
        (flat ? 0 : Math.PI / 2) + (pick(i + 100) - 0.5) * 0.12,
      ] as const;
    }),
    // The way out has seen the most wheels.
    ...Array.from(
      { length: 5 },
      (_, i) =>
        [
          HALF + 0.7 + pick(i + 7) * 0.9,
          -0.5 + (pick(i + 9) - 0.5) * 0.6,
          2.2 + pick(i + 11),
          0.06,
          (pick(i + 13) - 0.5) * 0.12,
        ] as const,
    ),
    // Drops of oil.
    ...Array.from({ length: 9 }, (_, i) => {
      const size = 0.09 + 0.2 * pick(i + 120) ** 2;
      return [
        (pick(i + 130) - 0.5) * (SIZE - 0.6),
        (pick(i + 140) - 0.5) * (SIZE - 0.6),
        size * 1.3,
        size,
        pick(i + 150) * 3,
      ] as const;
    }),
  ];
}

export class Yard {
  readonly root = new THREE.Group();
  readonly shop = new Workshop();
  private bikes: Bikes | undefined;
  private readonly axles: THREE.InstancedMesh;
  private readonly helmets: THREE.InstancedMesh;
  readonly floor = new Ground();
  /** The engine of your bike runs: it trembles. */
  buzz = 0;
  private time = 0;
  private carts: readonly [THREE.BufferGeometry, THREE.BufferGeometry];
  private bodies: Body[] = [];
  private readonly live = new THREE.Group();
  private readonly o = new THREE.Object3D();
  private readonly lid = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private colours: number[] = [];
  private disposed = false;
  private look!: THREE.Material;

  constructor() {
    this.root.add(this.live);
    this.carts = [this.shop.own(cart(0)), this.shop.own(cart(1))];
    this.ground();
    this.root.add(this.floor.root);
    const many = (g: THREE.BufferGeometry, n: number) => {
      const m = new THREE.InstancedMesh(this.shop.own(g), this.look, n);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.root.add(m);
      return m;
    };
    this.axles = many(axle(), 24);
    this.helmets = many(helmet(), 18);
    if (typeof window !== 'undefined')
      void loadVehicle('bike').then(
        ({ geometry, material }) => {
          if (this.disposed) {
            geometry.dispose();
            material.dispose();
            return;
          }
          this.bikes = new Bikes(geometry, material, 18);
          this.root.add(this.bikes.mesh);
          this.paint();
        },
        (e: unknown) => console.warn('Bikes are not available', e),
      );
  }

  /** Kerb stones round the square with the way out, and chalk. */
  private ground() {
    const h = HALF + 0.09;
    const stones: THREE.BufferGeometry[] = [];
    const stone = (x: number, z: number, along: boolean, i: number) => {
      const s: P3 = along ? [0.92, 0.13, 0.15] : [0.15, 0.13, 0.92];
      stones.push(box(s, [x, 0.065, z], i % 2 ? 0xd9d3c4 : 0xd8a21c, 0.85));
    };
    for (let i = 0; i < SIZE; i += 1) {
      const t = i - HALF + 0.5;
      stone(t, -h, true, i);
      stone(t, h, true, i);
      stone(-h, t, false, i);
      if (i !== 2) stone(h, t, false, i);
    }
    const kerb = this.shop.painted(stones);
    this.look = kerb.material as THREE.Material;
    this.root.add(kerb);
    const chalk: THREE.BufferGeometry[] = [];
    const line = (sx: number, sz: number, x: number, z: number, c = 0xe9e6dc) =>
      chalk.push(box([sx, 0.004, sz], [x, 0.004, z], c, 0.95));
    for (let i = 1; i < SIZE; i += 1) {
      line(0.018, SIZE - 0.1, i - HALF, 0, 0xa9a598);
      line(SIZE - 0.1, 0.018, 0, i - HALF, 0xa9a598);
    }
    // The way out.
    const z = -0.5;
    for (const s of [-0.42, 0.42]) line(1.7, 0.05, HALF + 1.1, z + s);
    const arrow = (x: number) => {
      const s = new THREE.Shape();
      s.moveTo(0, 0.26);
      s.lineTo(0.3, 0);
      s.lineTo(0, -0.26);
      s.lineTo(0.1, 0);
      s.closePath();
      chalk.push(
        piece(
          new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2),
          0xffffff,
          0.95,
          0,
          [x, 0.0065, z],
        ),
      );
    };
    for (const x of [0.45, 0.95, 1.45]) arrow(HALF + x);
    const m = this.shop.painted(chalk);
    m.castShadow = false;
    this.root.add(m);
  }

  /** Puts the vehicles of a puzzle into the yard. */
  set(p: Puzzle, level: number) {
    this.live.clear();
    let bikes = 0,
      carts = level,
      axles = 0,
      helmets = 0;
    this.buzz = 0;
    this.floor.clear(stains(level));
    this.colours = [];
    this.bodies = p.vehicles.map((v, k) => {
      const back = k > 0 && (k * 7 + level * 3) % 5 < 2;
      const start = {
        axle: 0,
        rest: 1,
        roll: 0,
        x: NaN,
        z: 0,
        mark: -1,
        fromX: 0,
        fromZ: 0,
      };
      const turn = (v.flat ? 0 : Math.PI / 2) + (back ? Math.PI : 0);
      if (v.length === 3) {
        const mesh = new THREE.Mesh(
          this.carts[(carts % 2) as 0 | 1],
          this.look,
        );
        mesh.castShadow = mesh.receiveShadow = true;
        carts += 1;
        this.live.add(mesh);
        axles += 2;
        return { ...start, mesh, turn, axle: axles - 2 };
      }
      this.colours.push(
        k === 0 ? YOURS : OTHERS[(k * 3 + level) % OTHERS.length]!,
      );
      const bike = { ...start, bike: bikes++, turn };
      // Yours lies ready; of the others, every third left one behind.
      if (k && (k * 5 + level) % 3) return bike;
      this.helmets.setColorAt(
        helmets,
        this.tint.setHex(HELMETS[k ? (k + level) % 4 : 0]!),
      );
      return { ...bike, helmet: helmets++ };
    });
    this.axles.count = axles;
    this.helmets.count = helmets;
    if (this.helmets.instanceColor)
      this.helmets.instanceColor.needsUpdate = true;
    this.paint();
  }
  private paint() {
    const { bikes } = this;
    if (!bikes) return;
    const { mesh } = bikes;
    mesh.count = this.colours.length;
    this.colours.forEach((c, i) => mesh.setColorAt(i, this.tint.setHex(c)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // Positions follow in the next frame (place()).
  }

  /**
   * @param held Stands upright in somebody's hands instead of on its stand.
   * @returns How far it rolled since the last frame (m).
   */
  place(k: number, x: number, z: number, held: boolean, dt: number): number {
    const b = this.bodies[k]!,
      { o, floor } = this;
    const fx = Math.cos(b.turn),
      fz = -Math.sin(b.turn);
    let way = Number.isNaN(b.x) ? 0 : (x - b.x) * fx + (z - b.z) * fz;
    // A new yard is not a ride.
    if (Math.abs(way) > 1.6) way = 0;
    b.x = x;
    b.z = z;
    b.roll += way;
    b.rest += ((held ? 0 : 1) - b.rest) * (1 - Math.exp(-dt * 12));
    if (Math.abs(way) > 1e-5) {
      if (b.mark < 0) {
        b.mark = floor.begin(b.mesh ? 2 : 1);
        b.fromX = x;
        b.fromZ = z;
      }
      if (b.mesh)
        for (const s of [-0.33, 0.33])
          floor.drag(
            b.mark + (s > 0 ? 1 : 0),
            b.fromX - 0.8 * fx - s * fz,
            b.fromZ - 0.8 * fz + s * fx,
            x + 0.8 * fx - s * fz,
            z + 0.8 * fz + s * fx,
          );
      else
        floor.drag(
          b.mark,
          b.fromX - Math.sign(way) * BASE * fx,
          b.fromZ - Math.sign(way) * BASE * fz,
          x + Math.sign(way) * BASE * fx,
          z + Math.sign(way) * BASE * fz,
        );
    } else if (!held) b.mark = -1;
    if (b.mesh) {
      floor.shade(k, x, z, 2.9, 1.25, b.turn);
      b.mesh.position.set(x, 0, z);
      b.mesh.rotation.y = b.turn;
      AXLES.forEach((at, i) => {
        o.position.set(x + at * fx, AXLE, z + at * fz);
        o.rotation.set(0, b.turn, -b.roll / AXLE, 'YXZ');
        o.updateMatrix();
        this.axles.setMatrixAt(b.axle + i, o.matrix);
      });
      this.axles.instanceMatrix.needsUpdate = true;
      return way;
    }
    floor.shade(k, x, z, 2.1, 0.62, b.turn);
    this.time += dt;
    const shake = k ? 0 : this.buzz * Math.sin(this.time * 97);
    o.position.set(x, Math.abs(shake) * 0.12, z);
    o.rotation.set(-LEAN * b.rest + shake, b.turn, 0, 'YXZ');
    o.updateMatrix();
    this.bikes?.set(
      b.bike!,
      o.matrix,
      b.roll,
      PARKED * b.rest + (1 - b.rest) * 0.05 * Math.sin(b.roll * 5),
      b.rest,
    );
    if (b.helmet !== undefined) {
      this.lid.makeRotationY(0.5 + k).setPosition(-0.17, 0.828, 0);
      this.helmets.setMatrixAt(b.helmet, this.lid.premultiply(o.matrix));
      this.helmets.instanceMatrix.needsUpdate = true;
    }
    return way;
  }

  dispose() {
    this.disposed = true;
    this.bikes?.dispose();
    this.axles.dispose();
    this.helmets.dispose();
    this.floor.dispose();
    this.shop.dispose();
    this.root.removeFromParent();
  }
}
