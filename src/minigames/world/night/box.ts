import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Cable } from '../../hands/cable';
import {
  fuse,
  lathe,
  piece,
  rod,
  rot,
  tube,
  Workshop,
} from '../../sports/props';
import type { MiniGameContext, Vec3 } from '../../types';
import { Cables, Fuses } from './jobs';
import type { Colour } from './jobs';

// A switch cabinet from close up: door on hinges, clamps, torn cables, burnt
// fuses, a heavy lever on its side. Its frame: the door looks to −z, and who
// stands before it sees +x on the left. Own work, no brand.

type P3 = readonly [number, number, number];
export type Job = 'cables' | 'fuses' | 'generator';

const PAINT = 0x5f7a72,
  IN = 0x8f8d80,
  IRON = 0x3a3f42,
  STEEL = 0x9ba0a3,
  BRASS = 0xb08a3c,
  BLACK = 0x17181a;
export const TINT: Record<Colour, number> = {
  red: 0xc8261c,
  yellow: 0xe8b414,
  blue: 0x1f56c4,
  green: 0x1f8a3c,
};
const SIGN: Record<Colour, string> = {
  red: 'R',
  yellow: 'Y',
  blue: 'B',
  green: 'G',
};
const block = (
  s: P3,
  at: P3,
  color: number,
  rough = 0.55,
  metal = 0,
  soft = 0,
) =>
  piece(
    soft ? new RoundedBoxGeometry(...s, 2, soft) : new BoxGeometry(...s),
    color,
    rough,
    metal,
    at,
  );
const pin = (r: number, h: number, at: P3, color: number, along = false) =>
  piece(
    new CylinderGeometry(r, r, h, 14),
    color,
    0.4,
    0.8,
    at,
    along ? rot(0, 0, Math.PI / 2) : rot(Math.PI / 2),
  );

function drawn(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
): CanvasTexture | undefined {
  // Unit tests have no page.
  const canvas = globalThis.document?.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined;
  canvas.width = w;
  canvas.height = h;
  draw(g);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** The yellow sign with the flash, and the number of the box. */
const sign = (number: number) =>
  drawn(256, 384, (g) => {
    g.fillStyle = '#f0b90c';
    g.beginPath();
    g.moveTo(128, 14);
    g.lineTo(240, 206);
    g.lineTo(16, 206);
    g.closePath();
    g.fill();
    g.lineWidth = 13;
    g.lineJoin = 'round';
    g.strokeStyle = '#16171a';
    g.stroke();
    g.fillStyle = '#16171a';
    g.beginPath();
    for (const [x, y] of [
      [139, 66],
      [98, 138],
      [126, 138],
      [114, 192],
      [160, 116],
      [131, 116],
    ] as const)
      g.lineTo(x, y);
    g.closePath();
    g.fill();
    g.fillStyle = '#e9e6da';
    g.font = '700 150px sans-serif';
    g.textAlign = 'center';
    g.fillText(String(number), 128, 356);
  });

/** Where the clamps, the loose ends and the fuses are: right of the middle as one sees it, and height. */
const across = (i: number, n: number, gap: number) => (i - (n - 1) / 2) * gap;
const CLAMP_Y = 1.12,
  LOOSE_Y = 0.8,
  FUSE_Y = 1.14,
  TRAY_Y = 0.7;
export const LEVER = { x: -0.53, y: 1.02, z: -0.04, long: 0.36 } as const;

export class Cabinet {
  readonly group = new Group();
  readonly door = new Group();
  readonly shop = new Workshop();
  readonly cables: Cables | undefined;
  readonly fuses: Fuses | undefined;
  /** 0 shut .. 1 wide open. */
  open = 0;
  /** 0 up .. 1 down. */
  lever = 0;
  private readonly arm = new Group();
  private readonly ropes: Cable[] = [];
  /** End of each cable, in the box. */
  readonly ends: Vector3[] = [];
  private readonly tips: Mesh[] = [];
  private readonly good: Mesh[] = [];
  private readonly burnt: Mesh[] = [];
  private readonly spare: Mesh[] = [];
  /** What the hand carries. */
  readonly carried = new Vector3();
  private readonly led: MeshStandardMaterial;
  private readonly needle: Mesh;
  private volts = 0;
  private lit = false;
  private readonly textures: (CanvasTexture | undefined)[] = [];
  private readonly free: () => void;
  private clock = 0;

  constructor(
    ctx: MiniGameContext,
    parent: Object3D,
    readonly number: number,
    readonly at: Vec3,
    readonly yaw: number,
    readonly job: Job,
    cables = 3,
  ) {
    const { shop, group } = this;
    this.led = new MeshStandardMaterial({ color: 0x220000, roughness: 0.3 });
    shop.material('led', () => this.led);
    if (job === 'cables') this.cables = new Cables(cables, ctx.random);
    if (job === 'fuses') this.fuses = new Fuses(ctx.random);
    this.shell();
    this.makeDoor(number);
    this.makeLever();
    this.needle = this.meter();
    if (this.cables) this.wire(this.cables);
    if (this.fuses) this.fill(this.fuses);
    group.position.set(...at);
    group.rotation.y = yaw;
    parent.add(group);
    const { R, world } = ctx;
    const body = world.createCollider(
      R.ColliderDesc.cuboid(0.5, 0.78, 0.24)
        .setTranslation(at[0], at[1] + 0.78, at[2])
        .setRotation({
          x: 0,
          y: Math.sin(yaw / 2),
          z: 0,
          w: Math.cos(yaw / 2),
        }),
    );
    this.free = () => world.removeCollider(body, false);
    this.light(false);
    this.update(0);
    group.updateMatrixWorld(true);
  }
  /** A place in the box, in the world. */
  world(x: number, y: number, z: number, out = new Vector3()) {
    return this.group.localToWorld(out.set(x, y, z));
  }
  /** A direction in the box, in the world. */
  toward(x: number, y: number, z: number, out = new Vector3()) {
    return out.set(x, y, z).applyQuaternion(this.group.quaternion);
  }

  private shell() {
    const { shop, group } = this;
    const parts: BufferGeometry[] = [
      block([1.02, 0.14, 0.52], [0, 0.07, 0], 0x7b7a74, 0.95),
      // Back, sides, floor and roof of folded steel.
      block([0.9, 1.34, 0.02], [0, 0.82, 0.17], PAINT),
      block([0.02, 1.34, 0.36], [0.44, 0.82, 0], PAINT),
      block([0.02, 1.34, 0.36], [-0.44, 0.82, 0], PAINT),
      block([0.9, 0.02, 0.36], [0, 0.155, 0], PAINT),
      block([1.0, 0.035, 0.48], [0, 1.51, -0.01], PAINT, 0.5, 0, 0.01),
      block([0.9, 0.04, 0.03], [0, 1.47, -0.165], PAINT),
      block([0.9, 0.04, 0.03], [0, 0.18, -0.165], PAINT),
      block([0.035, 1.3, 0.03], [0.425, 0.82, -0.165], PAINT),
      block([0.035, 1.3, 0.03], [-0.425, 0.82, -0.165], PAINT),
      // The plate everything is screwed to.
      block([0.8, 1.22, 0.012], [0, 0.82, 0.13], IN, 0.7, 0.1),
      block([0.74, 0.035, 0.012], [0, 0.42, 0.115], STEEL, 0.35, 0.8),
      // Pipes that bring the cables in.
      ...[-0.24, -0.08, 0.08, 0.24].map((x) =>
        piece(
          lathe(
            [
              [0.03, 0],
              [0.03, 0.05],
              [0.022, 0.05],
              [0.022, 0.0],
            ],
            16,
          ),
          BLACK,
          0.8,
          0,
          [x, 0.165, 0.07],
        ),
      ),
    ];
    for (const x of [0.37, -0.37])
      for (const y of [0.26, 0.82, 1.38])
        parts.push(pin(0.009, 0.012, [x, y, 0.12], STEEL));
    // A row of small breakers, as in every such box.
    for (let i = 0; i < 9; i += 1) {
      const x = 0.29 - i * 0.072;
      parts.push(
        block([0.062, 0.1, 0.055], [x, 0.42, 0.09], 0xe4e1d6, 0.45, 0, 0.004),
        block([0.05, 0.036, 0.012], [x, 0.42, 0.06], 0x2a2c30, 0.5),
        block(
          [0.016, 0.022, 0.02],
          [x, 0.42 + (i % 4 === 2 ? -0.012 : 0.012), 0.05],
          i % 4 === 2 ? 0xa3231a : 0x101113,
          0.4,
        ),
        pin(0.006, 0.006, [x, 0.462, 0.061], BRASS),
        pin(0.006, 0.006, [x, 0.378, 0.061], BRASS),
      );
    }
    // Rust and drips under the roof, cobweb corners are for the torch to find.
    for (const [x, y, w, h] of [
      [0.33, 1.38, 0.05, 0.12],
      [-0.3, 1.41, 0.07, 0.07],
      [0.2, 0.22, 0.12, 0.05],
    ] as const)
      parts.push(block([w, h, 0.002], [x, y, 0.123], 0x7a4a2a, 0.95));
    group.add(shop.painted(parts));
    // Thin old wires, tied together.
    const thin: BufferGeometry[] = [];
    for (let i = 0; i < 5; i += 1)
      thin.push(
        piece(
          tube(
            [
              [0.36 - i * 0.008, 0.2, 0.1],
              [0.37 - i * 0.008, 0.7, 0.105 - (i % 2) * 0.01],
              [0.355 - i * 0.008, 1.1, 0.1],
              [0.3 - i * 0.05, 1.4, 0.1],
            ],
            0.0038,
            false,
            24,
            6,
          ),
          [0x1c1c1e, 0x6e2a22, 0x23406e, 0x1c1c1e, 0x5c5a34][i]!,
          0.6,
        ),
      );
    group.add(shop.painted(thin));
  }

  private makeDoor(number: number) {
    const { shop, door } = this;
    const slots = Array.from({ length: 6 }, (_, i) =>
      piece(
        new BoxGeometry(0.34, 0.012, 0.02),
        0x3d514b,
        0.6,
        0,
        [-0.43, 0.3 + i * 0.032, -0.012],
        rot(0.5),
      ),
    );
    door.add(
      shop.painted([
        block([0.86, 1.28, 0.022], [-0.43, 0.82, 0], PAINT, 0.5, 0, 0.004),
        block([0.8, 1.22, 0.012], [-0.43, 0.82, 0.012], PAINT, 0.6),
        ...slots,
        // Handle with a key hole, and the hinges.
        block([0.05, 0.14, 0.016], [-0.8, 0.86, -0.016], IRON, 0.4, 0.6, 0.004),
        block([0.024, 0.1, 0.03], [-0.8, 0.85, -0.036], STEEL, 0.3, 0.9, 0.006),
        ...[0.34, 1.3].map((y) =>
          piece(new CylinderGeometry(0.013, 0.013, 0.1, 12), IRON, 0.5, 0.6, [
            0.004,
            y,
            -0.008,
          ]),
        ),
      ]),
    );
    const picture = sign(number);
    this.textures.push(picture);
    if (picture) {
      const m = new Mesh(
        shop.own(new PlaneGeometry(0.3, 0.45)),
        shop.material(
          'sign',
          () =>
            new MeshStandardMaterial({
              map: picture,
              transparent: true,
              roughness: 0.5,
              polygonOffset: true,
              polygonOffsetFactor: -2,
            }),
        ),
      );
      m.position.set(-0.43, 1.06, -0.0125);
      m.rotation.y = Math.PI;
      m.receiveShadow = true;
      door.add(m);
    }
    door.position.set(0.43, 0, -0.185);
    this.group.add(door);
  }

  private makeLever() {
    const { shop, arm } = this;
    this.group.add(
      shop.painted([
        block(
          [0.05, 0.3, 0.2],
          [-0.475, LEVER.y, LEVER.z],
          IRON,
          0.5,
          0.5,
          0.008,
        ),
        piece(
          new CylinderGeometry(0.055, 0.055, 0.03, 24),
          STEEL,
          0.35,
          0.9,
          [-0.51, LEVER.y, LEVER.z],
          rot(0, 0, Math.PI / 2),
        ),
        // Where it stands when it is on, and off.
        block(
          [0.004, 0.035, 0.05],
          [-0.502, LEVER.y + 0.12, LEVER.z - 0.05],
          0xa3231a,
          0.5,
        ),
        block(
          [0.004, 0.035, 0.05],
          [-0.502, LEVER.y - 0.12, LEVER.z - 0.05],
          0x1f8a3c,
          0.5,
        ),
      ]),
    );
    const L = LEVER.long;
    arm.add(
      shop.painted([
        rodPiece([0, 0, 0], [0, 0, -L], 0.014, STEEL),
        piece(
          new CylinderGeometry(0.034, 0.034, 0.036, 20),
          IRON,
          0.4,
          0.8,
          [0, 0, 0],
          rot(0, 0, Math.PI / 2),
        ),
        // A red grip across, worn at the edges.
        piece(
          lathe(
            [
              [0, -0.075],
              [0.013, -0.075],
              [0.0175, -0.068],
              [0.0165, 0],
              [0.0175, 0.068],
              [0.013, 0.075],
              [0, 0.075],
            ],
            18,
          ),
          0xb4231a,
          0.42,
          0,
          [-0.05, 0, -L],
          rot(0, 0, Math.PI / 2),
        ),
      ]),
    );
    arm.position.set(LEVER.x, LEVER.y, LEVER.z);
    this.group.add(arm);
  }
  /** The middle of the lever's grip, in the box. */
  gripAt(out: Vector3) {
    const a = this.angle();
    return out.set(
      LEVER.x - 0.05,
      LEVER.y + Math.sin(a) * LEVER.long,
      LEVER.z - Math.cos(a) * LEVER.long,
    );
  }
  private angle() {
    return MathUtils.lerp(1.08, -0.85, this.lever);
  }

  /** Voltmeter and lamp at the top. */
  private meter(): Mesh {
    const { shop, group } = this;
    group.add(
      shop.painted([
        block([0.15, 0.13, 0.05], [0, 1.37, 0.1], BLACK, 0.4, 0, 0.008),
        block([0.13, 0.085, 0.004], [0, 1.38, 0.0745], 0xefe9d6, 0.7),
        ...Array.from({ length: 7 }, (_, i) => {
          const a = MathUtils.lerp(-0.9, 0.9, i / 6);
          return piece(
            new BoxGeometry(0.0022, 0.011, 0.002),
            i > 4 ? 0xb02a20 : 0x222222,
            0.6,
            0,
            [-Math.sin(a) * 0.056, 1.342 + Math.cos(a) * 0.056, 0.0715],
            rot(0, 0, a),
          );
        }),
      ]),
    );
    const n = shop.painted([
      piece(
        new BoxGeometry(0.0024, 0.05, 0.002),
        0xb02a20,
        0.5,
        0,
        [0, 0.025, 0],
      ),
    ]);
    n.position.set(0, 1.342, 0.07);
    n.castShadow = false;
    group.add(n);
    const lamp = new Mesh(
      shop.own(new CylinderGeometry(0.018, 0.02, 0.022, 18)),
      this.led,
    );
    lamp.position.set(-0.14, 1.38, 0.1);
    lamp.rotation.x = Math.PI / 2;
    const outside = new Mesh(
      shop.own(new CylinderGeometry(0.026, 0.028, 0.03, 18)),
      this.led,
    );
    outside.position.set(-0.3, 1.535, -0.05);
    group.add(lamp, outside);
    return n;
  }

  private plain(color: number, rough = 0.42): Material {
    return this.shop.material(
      `plain-${color}`,
      () => new MeshStandardMaterial({ color, roughness: rough }),
    );
  }

  // ------------------------------------------------------------- the cables

  private wire(c: Cables) {
    const { shop, group } = this,
      n = c.ends.length;
    const parts: BufferGeometry[] = [
      block(
        [0.17 * n, 0.075, 0.05],
        [0, CLAMP_Y + 0.045, 0.1],
        0x26282c,
        0.5,
        0,
        0.006,
      ),
    ];
    c.clamps.forEach((colour, i) => {
      const x = -across(i, n, 0.17);
      parts.push(
        // Brass cheeks with a screw, and a ring in the colour of the cable.
        block(
          [0.045, 0.05, 0.03],
          [x, CLAMP_Y + 0.04, 0.07],
          BRASS,
          0.3,
          0.9,
          0.004,
        ),
        pin(0.011, 0.012, [x, CLAMP_Y + 0.05, 0.052], STEEL),
        block([0.016, 0.003, 0.004], [x, CLAMP_Y + 0.05, 0.045], 0x33363a, 0.5),
        piece(
          new TorusGeometry(0.021, 0.0065, 10, 24),
          TINT[colour],
          0.35,
          0,
          [x, CLAMP_Y + 0.008, 0.07],
          rot(Math.PI / 2),
        ),
        // The stump that goes on up to the lamps of the campus.
        piece(
          tube(
            [
              [x, CLAMP_Y + 0.07, 0.085],
              [x * 0.98, CLAMP_Y + 0.17, 0.105],
              [x * 0.6, 1.46, 0.11],
            ],
            0.0095,
            false,
            14,
            9,
          ),
          TINT[colour],
          0.42,
        ),
      );
    });
    group.add(shop.painted(parts));
    const letters = drawn(128 * n, 96, (g) => {
      g.font = '700 74px sans-serif';
      g.textAlign = 'center';
      c.clamps.forEach((colour, i) => {
        g.fillStyle = '#f4f1e6';
        g.fillRect(128 * i + 26, 8, 76, 80);
        g.fillStyle = `#${TINT[colour].toString(16).padStart(6, '0')}`;
        g.fillText(SIGN[colour], 128 * i + 64, 74);
      });
    });
    this.textures.push(letters);
    if (letters) {
      const m = new Mesh(
        shop.own(new PlaneGeometry(0.17 * n, 0.17 * 0.75)),
        shop.material(
          'letters',
          () =>
            new MeshStandardMaterial({
              map: letters,
              alphaTest: 0.4,
              roughness: 0.6,
            }),
        ),
      );
      m.scale.setScalar(0.62);
      m.scale.x = 1;
      m.position.set(0, CLAMP_Y + 0.128, 0.068);
      m.rotation.y = Math.PI;
      group.add(m);
    }
    const copper = shop.own(copperEnd());
    c.ends.forEach((colour, i) => {
      const rope = new Cable(0.0105, this.plain(TINT[colour]), 22, 10);
      group.add(rope.mesh);
      this.ropes.push(rope);
      const tip = shop.mesh(
        copper,
        'copper',
        () =>
          new MeshStandardMaterial({
            color: 0xc9743a,
            roughness: 0.35,
            metalness: 0.7,
          }),
      );
      group.add(tip);
      this.tips.push(tip);
      this.ends.push(this.home(i, new Vector3()));
    });
  }
  /** Where a loose end hangs. */
  private home(i: number, out: Vector3) {
    const n = this.ends.length || this.cables!.ends.length;
    return out.set(
      -across(i, this.cables?.ends.length ?? n, 0.15) +
        Math.sin(i * 2.4) * 0.02,
      LOOSE_Y - (i % 2) * 0.05,
      -0.02 - (i % 3) * 0.02,
    );
  }

  // -------------------------------------------------------------- the fuses

  private fill(f: Fuses) {
    const { shop, group } = this,
      n = f.holders.length;
    const parts: BufferGeometry[] = [
      block(
        [0.15 * n + 0.03, 0.2, 0.03],
        [0, FUSE_Y, 0.11],
        0x26282c,
        0.5,
        0,
        0.006,
      ),
      // The tray with new ones.
      block([0.4, 0.012, 0.12], [0, TRAY_Y - 0.05, 0.06], STEEL, 0.4, 0.7),
      block([0.4, 0.035, 0.008], [0, TRAY_Y - 0.035, 0.0], STEEL, 0.4, 0.7),
    ];
    for (let i = 0; i < n; i += 1) {
      const x = -across(i, n, 0.15);
      for (const s of [1, -1])
        parts.push(
          block(
            [0.04, 0.028, 0.035],
            [x, FUSE_Y + s * 0.066, 0.08],
            BRASS,
            0.3,
            0.9,
            0.004,
          ),
          block(
            [0.008, 0.03, 0.03],
            [x + 0.019, FUSE_Y + s * 0.056, 0.058],
            BRASS,
            0.3,
            0.9,
          ),
          block(
            [0.008, 0.03, 0.03],
            [x - 0.019, FUSE_Y + s * 0.056, 0.058],
            BRASS,
            0.3,
            0.9,
          ),
        );
    }
    group.add(shop.painted(parts));
    const fresh = shop.own(fusePiece(false)),
      black = shop.own(fusePiece(true));
    const make = (g: BufferGeometry) => {
      const m = new Mesh(
        g,
        shop.material('paint', () => new MeshStandardMaterial()),
      );
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      return m;
    };
    for (let i = 0; i < n; i += 1) {
      this.good.push(make(fresh));
      this.burnt.push(make(black));
      if (i < f.tray) this.spare.push(make(fresh));
    }
  }

  // --------------------------------------------------------- what one takes

  /** Places one can take hold of, in the box. */
  targets(): Vector3[] {
    const { cables: c, fuses: f } = this;
    if (c)
      return c.hand === undefined
        ? c.ends.map((_, i) => this.home(i, new Vector3()))
        : c.clamps.map(
            (_, i) =>
              new Vector3(
                -across(i, c.clamps.length, 0.17),
                CLAMP_Y - 0.02,
                0.05,
              ),
          );
    if (f)
      return [
        ...f.holders.map(
          (_, i) =>
            new Vector3(-across(i, f.holders.length, 0.15), FUSE_Y, 0.045),
        ),
        new Vector3(0, TRAY_Y - 0.01, 0.03),
      ];
    return [];
  }

  /** Lamp and needle: is there power behind this box? */
  light(on: boolean) {
    this.lit = on;
    this.led.color.set(on ? 0x0a3d12 : 0x3d0a0a);
    this.led.emissive.set(on ? 0x39ff6a : 0xff3a2a);
    this.led.emissiveIntensity = on ? 3 : 2.2;
  }

  update(dt: number) {
    this.clock += dt;
    this.door.rotation.y = -this.open * 1.95;
    this.arm.rotation.x = this.angle();
    const want = this.lit ? 0.72 + Math.sin(this.clock * 9) * 0.012 : 0;
    this.volts += (want - this.volts) * (1 - Math.exp(-dt * 5));
    this.needle.rotation.z = MathUtils.lerp(-0.9, 0.9, this.volts);
    const { cables: c, fuses: f } = this;
    if (c)
      c.ends.forEach((_, i) => {
        const end = this.ends[i]!,
          to = c.in[i];
        if (to !== undefined)
          V.set(-across(to, c.clamps.length, 0.17), CLAMP_Y + 0.004, 0.07);
        else if (c.hand === i) V.copy(this.carried);
        else {
          this.home(i, V);
          V.x += Math.sin(this.clock * 1.3 + i * 2) * 0.004;
        }
        end.lerp(V, c.hand === i ? 1 : 1 - Math.exp(-dt * 9));
        const x = -across(i, c.ends.length, 0.16);
        const up = to !== undefined;
        FROM.set(x, 0.2, 0.07);
        OUT.set(0, 0.3, 0);
        BACK.set(0, up || c.hand === i ? -0.24 : -0.16, up ? -0.05 : -0.03);
        this.ropes[i]!.bend(FROM, OUT, end, BACK);
        const tip = this.tips[i]!;
        tip.position.copy(end);
        tip.quaternion.setFromUnitVectors(UP, BACK.normalize().negate());
      });
    if (f) {
      f.holders.forEach((h, i) => {
        const x = -across(i, f.holders.length, 0.15);
        this.good[i]!.visible = h === 'good';
        this.burnt[i]!.visible = h === 'burnt';
        this.good[i]!.position.set(x, FUSE_Y, 0.06);
        this.burnt[i]!.position.set(x, FUSE_Y, 0.06);
      });
      this.spare.forEach((m, i) => {
        m.visible = i < f.tray;
        m.position.set(0.1 - i * 0.1, TRAY_Y - 0.022, 0.05);
        m.rotation.z = Math.PI / 2;
        m.rotation.y = 0.2 * i;
      });
      if (f.hand) {
        // One of the hidden ones serves as the one in the hand.
        const list = f.hand === 'new' ? this.good : this.burnt;
        const m = list.find((x) => !x.visible);
        if (m) {
          m.visible = true;
          m.position.copy(this.carried);
        }
      }
    }
  }

  dispose() {
    this.free();
    for (const r of this.ropes) r.dispose();
    for (const t of this.textures) t?.dispose();
    this.shop.dispose();
    this.group.removeFromParent();
  }
}
const V = new Vector3(),
  FROM = new Vector3(),
  OUT = new Vector3(),
  BACK = new Vector3(),
  UP = new Vector3(0, 1, 0);

function rodPiece(a: P3, b: P3, r: number, color: number) {
  return piece(rod(a, b, r, 12), color, 0.35, 0.9);
}
/** Bare copper strands that look out of a torn cable; up is out. */
function copperEnd(): BufferGeometry {
  const g = new CylinderGeometry(0.0035, 0.007, 0.034, 9, 3);
  g.translate(0, 0.014, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1)
    p.setX(i, p.getX(i) + Math.sin(i * 7.7) * 0.0016);
  g.computeVertexNormals();
  return g;
}
function fusePiece(burnt: boolean): BufferGeometry {
  return fuse([
    piece(
      lathe(
        [
          [0, -0.05],
          [0.0135, -0.05],
          [0.0135, 0.05],
          [0, 0.05],
        ],
        18,
      ),
      burnt ? 0x2b2622 : 0xeeeae0,
      burnt ? 0.95 : 0.25,
    ),
    ...[1, -1].map((s) =>
      piece(
        lathe(
          [
            [0.0145, -0.013],
            [0.0155, -0.011],
            [0.0155, 0.011],
            [0.0145, 0.013],
          ],
          18,
        ),
        burnt ? 0x6a5a48 : 0xc9ccd0,
        burnt ? 0.7 : 0.2,
        0.9,
        [0, s * 0.043, 0],
      ),
    ),
    block(
      [0.012, 0.03, 0.002],
      [0, 0, -0.0135],
      burnt ? 0x120f0d : 0x2f6fb0,
      0.6,
    ),
  ]);
}
