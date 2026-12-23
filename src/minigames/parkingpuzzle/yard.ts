import * as THREE from 'three';
import { loadVehicle } from '../../realism/vehicles';
import { fuse, lathe, piece, rod, rot, Workshop } from '../sports/props';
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
  // Four bicycle wheels.
  for (const x of [-0.45, 0.82])
    for (const z of [-0.33, 0.33]) {
      out.push(
        piece(new THREE.TorusGeometry(0.27, 0.022, 8, 26), 0x17171a, 0.9, 0, [
          x,
          0.292,
          z,
        ]),
        piece(
          new THREE.TorusGeometry(0.247, 0.01, 6, 26),
          0x9aa0a5,
          0.35,
          0.8,
          [x, 0.292, z],
        ),
        piece(
          new THREE.CylinderGeometry(0.03, 0.03, 0.07, 10),
          0x7c8085,
          0.4,
          0.8,
          [x, 0.292, z],
          rot(Math.PI / 2),
        ),
      );
      for (let k = 0; k < 6; k += 1) {
        const a = (k * Math.PI) / 6;
        out.push(
          piece(
            rod(
              [x + 0.245 * Math.cos(a), 0.292 + 0.245 * Math.sin(a), z],
              [x - 0.245 * Math.cos(a), 0.292 - 0.245 * Math.sin(a), z],
              0.003,
              4,
            ),
            0xb5bac0,
            0.35,
            0.8,
          ),
        );
      }
    }
  for (const x of [-0.45, 0.82]) {
    out.push(
      piece(
        rod([x, 0.292, -0.36], [x, 0.292, 0.36], 0.016),
        0x4c4f53,
        0.5,
        0.6,
      ),
    );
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

interface Body {
  /** Index in the bikes' mesh, or a cart of its own. */
  bike?: number;
  mesh?: THREE.Mesh;
  turn: number;
  lean: number;
}

export class Yard {
  readonly root = new THREE.Group();
  readonly shop = new Workshop();
  private bikes: THREE.InstancedMesh | undefined;
  private carts: readonly [THREE.BufferGeometry, THREE.BufferGeometry];
  private bodies: Body[] = [];
  private readonly live = new THREE.Group();
  private readonly o = new THREE.Object3D();
  private readonly tint = new THREE.Color();
  private colours: number[] = [];
  private disposed = false;
  private look!: THREE.Material;

  constructor() {
    this.root.add(this.live);
    this.carts = [this.shop.own(cart(0)), this.shop.own(cart(1))];
    this.ground();
    if (typeof window !== 'undefined')
      void loadVehicle('bike').then(
        ({ geometry, material }) => {
          if (this.disposed) {
            geometry.dispose();
            material.dispose();
            return;
          }
          const m = new THREE.InstancedMesh(geometry, material, 18);
          m.castShadow = m.receiveShadow = true;
          m.frustumCulled = false;
          m.count = 0;
          this.bikes = m;
          this.root.add(m);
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
      carts = level;
    this.colours = [];
    this.bodies = p.vehicles.map((v, k) => {
      const back = k > 0 && (k * 7 + level * 3) % 5 < 2;
      const turn = (v.flat ? 0 : Math.PI / 2) + (back ? Math.PI : 0);
      if (v.length === 3) {
        const mesh = new THREE.Mesh(
          this.carts[(carts % 2) as 0 | 1],
          this.look,
        );
        mesh.castShadow = mesh.receiveShadow = true;
        carts += 1;
        this.live.add(mesh);
        return { mesh, turn, lean: 0 };
      }
      this.colours.push(
        k === 0 ? YOURS : OTHERS[(k * 3 + level) % OTHERS.length]!,
      );
      return { bike: bikes++, turn, lean: 0.07 };
    });
    this.paint();
  }
  private paint() {
    const { bikes } = this;
    if (!bikes) return;
    bikes.count = this.colours.length;
    this.colours.forEach((c, i) => bikes.setColorAt(i, this.tint.setHex(c)));
    if (bikes.instanceColor) bikes.instanceColor.needsUpdate = true;
    // Positions follow in the next frame (place()).
  }

  /** @param held Stands upright in somebody's hands instead of on its stand. */
  place(k: number, x: number, z: number, held: boolean, dt: number) {
    const b = this.bodies[k]!;
    if (b.mesh) {
      b.mesh.position.set(x, 0, z);
      b.mesh.rotation.y = b.turn;
      return;
    }
    b.lean += ((held ? 0 : 0.07) - b.lean) * (1 - Math.exp(-dt * 12));
    if (!this.bikes) return;
    this.o.position.set(x, 0, z);
    this.o.rotation.set(b.lean, b.turn, 0, 'YXZ');
    this.o.updateMatrix();
    this.bikes.setMatrixAt(b.bike!, this.o.matrix);
    this.bikes.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.disposed = true;
    if (this.bikes) {
      this.bikes.geometry.dispose();
      (this.bikes.material as THREE.Material).dispose();
      this.bikes.dispose();
    }
    this.shop.dispose();
    this.root.removeFromParent();
  }
}
