import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  SkinnedMesh,
  SphereGeometry,
  Vector3,
} from 'three';
import type { BufferGeometry, Material, Mesh, Object3D } from 'three';
import { CatBody } from '../../../realism/cat';
import type { CatMind } from '../../../realism/cat-mind';
import { gltfLoader } from '../../../realism/world';
import { drawnGroundAt } from '../../../world/footing';
import { loadFile } from '../../../world/packed';
import { lathe, piece, rod, rot, tube, Workshop } from '../../sports/props';
import type { Vec3 } from '../../types';

// Things of the night: a dustbin, a mop, a generator with a pull cord, and the
// campus cat, who has better things to do.

const IRON = 0x3a3f42,
  STEEL = 0x9ba0a3,
  BLACK = 0x17181a;

/** A tin dustbin that falls over; its lid rolls off. */
export class Bin {
  readonly group = new Group();
  private readonly tub: Mesh;
  private readonly lid: Mesh;
  /** 0 stands .. 1 lies. */
  fallen = 0;
  constructor(shop: Workshop, parent: Object3D, at: Vec3, yaw: number) {
    this.tub = shop.painted([
      piece(
        lathe(
          [
            [0, 0],
            [0.19, 0],
            [0.2, 0.02],
            [0.235, 0.6],
            [0.248, 0.61],
            [0.248, 0.63],
            [0.228, 0.63],
            [0.19, 0.03],
            [0, 0.03],
          ],
          30,
        ),
        0x3f6b4a,
        0.55,
        0.25,
      ),
      ...[0.2, 0.4].map((y) =>
        piece(
          lathe(
            [
              [0.2 + y * 0.058, -0.012],
              [0.212 + y * 0.058, 0],
              [0.2 + y * 0.058, 0.012],
            ],
            30,
          ),
          0x35593e,
          0.55,
          0.25,
          [0, y, 0],
        ),
      ),
      // Paper and a crushed bottle.
      piece(
        new SphereGeometry(0.075, 7, 5),
        0xd9d4c4,
        0.95,
        0,
        [0.06, 0.55, 0.05],
      ),
      piece(
        new SphereGeometry(0.06, 7, 5),
        0xc7b98a,
        0.95,
        0,
        [-0.08, 0.56, -0.04],
      ),
    ]);
    this.lid = shop.painted([
      piece(
        lathe(
          [
            [0, 0.09],
            [0.12, 0.075],
            [0.22, 0.03],
            [0.258, 0.012],
            [0.258, 0],
            [0.24, 0],
            [0.2, 0.02],
            [0, 0.07],
          ],
          30,
        ),
        0x3f6b4a,
        0.5,
        0.25,
      ),
      piece(
        tube(
          [
            [-0.05, 0.08, 0],
            [-0.04, 0.12, 0],
            [0.04, 0.12, 0],
            [0.05, 0.08, 0],
          ],
          0.008,
        ),
        STEEL,
        0.4,
        0.8,
      ),
    ]);
    this.group.add(this.tub, this.lid);
    this.group.position.set(at[0], drawnGroundAt(at[0], at[2]), at[2]);
    this.group.rotation.y = yaw;
    parent.add(this.group);
    this.update(0);
  }
  update(dt: number) {
    if (this.fallen > 0) this.fallen = Math.min(1, this.fallen + dt / 0.9);
    const f = this.fallen,
      down = Math.min(1, (f / 0.5) ** 2),
      bounce = f > 0.5 ? Math.abs(Math.sin((f - 0.5) * 14)) * (1 - f) * 0.3 : 0;
    // It turns over its lower edge.
    this.tub.rotation.z = -(down * 1.5 - bounce);
    this.tub.position.set(down * 0.2, Math.sin(down * 1.5) * 0.2, 0);
    this.lid.position.set(
      f > 0 ? 0.2 + f * 1.1 : 0,
      f > 0 ? Math.max(0.02, 0.62 - (f * 1.7) ** 2) : 0.62,
      f * 0.5,
    );
    this.lid.rotation.set(
      0,
      f * 4,
      f > 0 && f < 1 ? Math.sin(f * 16) * 0.35 * (1 - f) - 0.6 * (1 - f) : 0,
    );
  }
}

/** A wet mop that waits behind a cabinet door. */
export function makeMop(shop: Workshop): Mesh {
  const parts: BufferGeometry[] = [
    piece(rod([0, 0, 0], [0, 1.12, 0], 0.0125, 12), 0xb98c4e, 0.6),
    piece(
      new CylinderGeometry(0.03, 0.045, 0.06, 14),
      0x2c5fa8,
      0.5,
      0,
      [0, 1.13, 0],
    ),
    piece(new BoxGeometry(0.15, 0.03, 0.05), 0x2c5fa8, 0.5, 0, [0, 1.17, 0]),
  ];
  // Its hair hangs down from the top, because it stands on its stick.
  for (let i = 0; i < 46; i += 1) {
    const a = i * 2.4,
      r = 0.05 + (i % 5) * 0.012,
      x = Math.cos(a) * r * 1.35,
      z = Math.sin(a) * r;
    parts.push(
      piece(
        tube(
          [
            [x * 0.35, 1.19, z * 0.3],
            [x * 0.9, 1.215, z * 0.9],
            [x * 1.45, 1.13, z * 1.5],
            [x * 1.6, 0.98, z * 1.65],
            [x * 1.5 + Math.sin(i) * 0.012, 0.86 - (i % 4) * 0.02, z * 1.5],
          ],
          0.0072,
          false,
          12,
          5,
        ),
        [0xd8d2c0, 0xc2bba6, 0xa9a28e][i % 3]!,
        0.98,
      ),
    );
  }
  return shop.painted(parts);
}

/** A small generator with a tank, an exhaust and a cord to pull. */
export class Dynamo {
  readonly group = new Group();
  private readonly core = new Group();
  private readonly wheel: Mesh;
  private readonly handle: Mesh;
  /** The cord: a thin rod that is stretched. */
  private readonly cord: Mesh;
  readonly from = new Vector3(-0.1, 0.5, -0.3);
  readonly grip = new Vector3();
  private clock = 0;
  /** 0 quiet .. 1 runs. */
  shaking = 0;
  /** Turns of the wheel in a second. */
  turning = 0;

  constructor(shop: Workshop, parent: Object3D) {
    const frame = (x: number) =>
      piece(
        tube(
          [
            [x, 0.03, -0.24],
            [x, 0.5, -0.27],
            [x, 0.62, -0.18],
            [x, 0.62, 0.18],
            [x, 0.5, 0.27],
            [x, 0.03, 0.24],
          ],
          0.014,
          false,
          40,
          10,
        ),
        0xb4231a,
        0.4,
        0.3,
      );
    const fins = Array.from({ length: 8 }, (_, i) =>
      piece(new BoxGeometry(0.2, 0.007, 0.2), 0x8d9194, 0.5, 0.6, [
        -0.12,
        0.3 + i * 0.016,
        0,
      ]),
    );
    this.group.add(
      shop.painted([
        frame(-0.33),
        frame(0.33),
        ...[-0.24, 0.24].map((z) =>
          piece(
            rod([-0.33, 0.045, z], [0.33, 0.045, z], 0.014, 10),
            0xb4231a,
            0.4,
            0.3,
          ),
        ),
        ...[-0.18, 0.18].map((z) =>
          piece(
            rod([-0.33, 0.62, z], [0.33, 0.62, z], 0.012, 10),
            0xb4231a,
            0.4,
            0.3,
          ),
        ),
        ...[-0.33, 0.33].flatMap((x) =>
          [-0.24, 0.24].map((z) =>
            piece(new CylinderGeometry(0.024, 0.03, 0.035, 12), BLACK, 0.9, 0, [
              x,
              0.017,
              z,
            ]),
          ),
        ),
      ]),
    );
    this.core.add(
      shop.painted([
        // Tank with its cap.
        piece(
          lathe(
            [
              [0, -0.27],
              [0.08, -0.265],
              [0.1, -0.24],
              [0.1, 0.24],
              [0.08, 0.265],
              [0, 0.27],
            ],
            24,
          ).scale(1, 1, 1.5),
          0xe0a51a,
          0.35,
          0.2,
          [0, 0.55, 0],
          rot(0, 0, Math.PI / 2),
        ),
        piece(
          new CylinderGeometry(0.032, 0.032, 0.03, 18),
          BLACK,
          0.5,
          0,
          [0.1, 0.655, 0],
        ),
        ...fins,
        piece(
          new BoxGeometry(0.22, 0.17, 0.26),
          0x6e7376,
          0.55,
          0.5,
          [-0.12, 0.19, 0],
        ),
        piece(
          new CylinderGeometry(0.115, 0.115, 0.3, 28),
          0x55595c,
          0.5,
          0.4,
          [0.15, 0.24, 0],
          rot(0, 0, Math.PI / 2),
        ),
        ...Array.from({ length: 10 }, (_, i) => {
          const a = (i / 10) * Math.PI * 2;
          return piece(
            new BoxGeometry(0.2, 0.012, 0.01),
            0x3b3e41,
            0.6,
            0.3,
            [0.15, 0.24 + Math.sin(a) * 0.115, Math.cos(a) * 0.115],
            rot(-a),
          );
        }),
        // Exhaust.
        piece(
          tube(
            [
              [-0.12, 0.36, 0.12],
              [-0.12, 0.4, 0.2],
              [0.05, 0.4, 0.22],
            ],
            0.016,
          ),
          0x6b4b34,
          0.8,
          0.4,
        ),
        piece(
          new CylinderGeometry(0.045, 0.045, 0.22, 20),
          0x5b5148,
          0.75,
          0.4,
          [0.16, 0.4, 0.22],
          rot(0, 0, Math.PI / 2),
        ),
        // Panel with sockets.
        piece(
          new BoxGeometry(0.2, 0.15, 0.03),
          BLACK,
          0.5,
          0,
          [0.19, 0.3, -0.24],
        ),
        ...[0.14, 0.24].map((x) =>
          piece(
            new CylinderGeometry(0.028, 0.028, 0.012, 20),
            0x2f5fa8,
            0.5,
            0,
            [x, 0.31, -0.26],
            rot(Math.PI / 2),
          ),
        ),
        // House of the pull cord.
        piece(
          new CylinderGeometry(0.115, 0.125, 0.05, 30),
          0xb4231a,
          0.4,
          0.2,
          [-0.1, 0.34, -0.17],
          rot(Math.PI / 2),
        ),
        piece(
          rod([-0.1, 0.45, -0.19], [-0.1, 0.5, -0.27], 0.014, 12),
          BLACK,
          0.6,
        ),
      ]),
    );
    this.wheel = shop.painted(
      Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2;
        return piece(
          new BoxGeometry(0.014, 0.07, 0.006),
          i ? STEEL : 0xe8b414,
          0.4,
          0.8,
          [-Math.sin(a) * 0.066, Math.cos(a) * 0.066, 0],
          rot(0, 0, a),
        );
      }),
    );
    this.wheel.position.set(-0.1, 0.34, -0.2);
    this.handle = shop.painted([
      piece(
        lathe(
          [
            [0, -0.055],
            [0.012, -0.053],
            [0.0155, -0.045],
            [0.013, 0],
            [0.0155, 0.045],
            [0.012, 0.053],
            [0, 0.055],
          ],
          16,
        ),
        BLACK,
        0.55,
        0,
        undefined,
        rot(0, 0, Math.PI / 2),
      ),
      piece(
        new CylinderGeometry(0.007, 0.01, 0.02, 10),
        IRON,
        0.5,
        0,
        [0, -0.02, 0],
      ),
    ]);
    this.cord = shop.painted([
      piece(
        new CylinderGeometry(0.0032, 0.0032, 1, 7),
        0xe6e0cc,
        0.8,
        0,
        [0, 0.5, 0],
      ),
    ]);
    this.core.add(this.wheel);
    this.group.add(this.core, this.handle, this.cord);
    this.pull(0, UP);
    parent.add(this.group);
  }
  /** `p` 0..1 of the cord is out, towards `to` (in its own frame). */
  pull(p: number, to: Vector3) {
    this.grip.copy(this.from).addScaledVector(to, 0.02 + p * 0.62);
    this.handle.position.copy(this.grip);
    this.handle.quaternion.setFromUnitVectors(UP, A.copy(to).normalize());
    A.subVectors(this.grip, this.from);
    this.cord.position.copy(this.from);
    this.cord.scale.y = Math.max(0.001, A.length());
    this.cord.quaternion.setFromUnitVectors(UP, A.normalize());
  }
  update(dt: number) {
    this.clock += dt;
    this.wheel.rotation.z -= dt * this.turning * Math.PI * 2;
    const s = this.shaking * 0.0035;
    this.core.position.set(
      Math.sin(this.clock * 71) * s,
      Math.sin(this.clock * 93) * s,
      Math.sin(this.clock * 57) * s,
    );
  }
}
const UP = new Vector3(0, 1, 0),
  A = new Vector3();

type Mind = Pick<
  CatMind,
  | 'x'
  | 'z'
  | 'heading'
  | 'speed'
  | 'turn'
  | 'sit'
  | 'lie'
  | 'lookYaw'
  | 'lookPitch'
> & { ground: { height: () => number } };

/** The campus cat jumps out of the dark, sits down and looks at you as if nothing had been. */
export class NightCat {
  private readonly holder = new Group();
  private body: CatBody | undefined;
  private gone = false;
  private lift = 0;
  private floor = 0;
  private t = -1;
  private clock = 0;
  private from: Vec3 = [0, 0, 0];
  private over: Vec3 = [0, 0, 0];
  private to: Vec3 = [0, 0, 0];
  private long = 1;
  private readonly mind: Mind = {
    x: 0,
    z: 0,
    heading: 0,
    speed: 0,
    turn: 0,
    sit: 0,
    lie: 0,
    lookYaw: 0,
    lookPitch: 0,
    ground: { height: () => this.floor + this.lift },
  };
  constructor(parent: Object3D) {
    parent.add(this.holder);
    this.holder.visible = false;
    if (typeof document !== 'undefined')
      void this.load().catch((e: unknown) =>
        console.warn('The cat stays at home:', e),
      );
  }
  private async load() {
    const { scene } = await gltfLoader.parseAsync(
      await loadFile('world/cat.glb'),
      '',
    );
    if (this.gone) return;
    let found: SkinnedMesh | undefined;
    scene.traverse((o) => {
      if (o instanceof SkinnedMesh) found = o;
    });
    if (!found) return;
    this.body = new CatBody(found);
    this.holder.add(this.body.group);
  }
  /** From the bin past your feet; there it sits down. */
  leap(from: Vec3, over: Vec3, to: Vec3) {
    this.from = from;
    this.over = over;
    this.to = to;
    this.t = 0;
    this.long = Math.hypot(to[0] - from[0], to[2] - from[2]) / 3.4;
    this.mind.sit = 0;
    this.body?.forget();
    this.holder.visible = true;
  }
  get sits() {
    return this.t > this.long;
  }
  get at(): Vec3 {
    return [this.mind.x, this.floor, this.mind.z];
  }
  update(dt: number, eye: readonly number[]) {
    if (this.t < 0 || !this.body) return;
    this.t += dt;
    this.clock += dt;
    const m = this.mind,
      s = Math.min(1, this.t / this.long);
    const bend = (k: 0 | 2, u: number) =>
      (1 - u) ** 2 * this.from[k] +
      2 * u * (1 - u) * this.over[k] +
      u * u * this.to[k];
    const x = bend(0, s),
      z = bend(2, s);
    if (s < 1) {
      const dx = bend(0, s + 0.01) - x,
        dz = bend(2, s + 0.01) - z;
      m.heading = Math.atan2(-dz, dx);
      m.speed = 3.2;
      // Out of the bin in one high jump, then low and fast.
      this.lift =
        s < 0.78 ? Math.sin((s / 0.78) * Math.PI) * 1.2 + (0.78 - s) * 0.5 : 0;
    } else {
      m.speed = 0;
      this.lift = 0;
      m.sit = Math.min(1, m.sit + dt * 1.6);
      const want = Math.atan2(-(eye[2]! - z), eye[0]! - x);
      const turn = Math.atan2(
        Math.sin(want - m.heading),
        Math.cos(want - m.heading),
      );
      if (m.sit < 0.4) m.heading += turn * Math.min(1, dt * 6);
      else m.lookYaw = Math.max(-1, Math.min(1, turn)) * 0.7;
      m.lookPitch = 0.25;
    }
    m.x = x;
    m.z = z;
    this.floor = drawnGroundAt(x, z);
    this.body.pose(m as unknown as CatMind, dt, this.clock);
  }
  dispose() {
    this.gone = true;
    this.holder.removeFromParent();
    // The shape belongs to the loaded file; only what is ours goes.
    (this.body?.mesh.material as Material | undefined)?.dispose();
    this.body?.mesh.skeleton.dispose();
    this.body = undefined;
  }
}

/** Brown cardboard behind a printed person, with a foot to stand on. */
export const makeBoard = (shop: Workshop): Mesh =>
  shop.painted([
    piece(
      new BoxGeometry(0.4, 1.38, 0.008),
      0x9a7650,
      0.95,
      0,
      [0, 0.7, 0.024],
    ),
    piece(
      new BoxGeometry(0.46, 0.012, 0.36),
      0x86643f,
      0.95,
      0,
      [0, 0.006, 0.1],
    ),
    piece(
      new BoxGeometry(0.1, 0.95, 0.006),
      0x86643f,
      0.95,
      0,
      [0, 0.46, 0.15],
      rot(-0.25),
    ),
  ]);
