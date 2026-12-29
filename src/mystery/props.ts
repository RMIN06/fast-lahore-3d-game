import * as THREE from 'three';
import {
  BRASS,
  buildItem,
  lathe,
  Maker,
  rounded,
  starShape,
  tube,
} from './models';
import type { Paint, Thing } from './models';

/**
 * What the torn photo needs beside its paper: the covers at the places, the
 * roll of tape and the surprises in the box. Own work, no files.
 */

/** A deterministic 0..1 for part `i`. */
export const jitter = (i: number, k: number): number => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** The plastic chair of the first batch, with its red ribbon. Looks to +z. */
export function buildChair(): Thing {
  const m = new Maker();
  const plastic: Paint = { color: '#e9e5da', rough: 0.45 };
  m.add(rounded(0.44, 0.035, 0.42, 0.015), plastic, [0, 0.44, 0]);
  m.add(
    rounded(0.42, 0.4, 0.03, 0.014),
    plastic,
    [0, 0.68, -0.21],
    [-0.16, 0, 0],
  );
  for (const x of [-1, 1]) {
    for (const z of [-1, 1])
      m.add(
        new THREE.CylinderGeometry(0.021, 0.016, 0.44, 10),
        plastic,
        [x * 0.2, 0.22, z * 0.18],
        [z * 0.09, 0, -x * 0.07],
      );
    m.add(rounded(0.045, 0.025, 0.4, 0.011), plastic, [x * 0.235, 0.64, -0.02]);
    m.add(new THREE.CylinderGeometry(0.017, 0.017, 0.2, 8), plastic, [
      x * 0.235,
      0.54,
      0.16,
    ]);
  }
  const ribbon: Paint = {
    color: '#c81f2b',
    rough: 0.4,
    both: true,
    glow: '#50060b',
    glowing: 0.5,
  };
  m.add(
    rounded(0.45, 0.05, 0.045, 0.008),
    ribbon,
    [0, 0.74, -0.222],
    [-0.16, 0, 0],
  );
  for (const x of [-1, 1]) {
    const loop = m.add(
      new THREE.TorusGeometry(0.045, 0.014, 8, 20),
      ribbon,
      [x * 0.05, 0.75, -0.255],
      [-0.16, 0, x * 0.5],
    );
    loop.scale.set(1.2, 0.7, 1);
    m.add(
      new THREE.PlaneGeometry(0.035, 0.16),
      ribbon,
      [x * 0.03, 0.66, -0.25],
      [-0.1, 0, x * 0.25],
    );
  }
  m.add(new THREE.SphereGeometry(0.02, 12, 10), ribbon, [0, 0.75, -0.26]);
  m.group.name = 'mystery-chair';
  return m.done();
}

/** The table of the paper bridge (m); its top is at y = 0 of the model. */
export const TABLE = { wide: 1.3, deep: 0.7, high: 0.76 } as const;

/**
 * The empty table: dust all over, and a clean square where the bridge stood. Some
 * straws are left. The front is +z, the feet stand at y = -TABLE.high.
 */
export function buildEmptyTable(): Thing {
  const m = new Maker();
  const { wide, deep, high } = TABLE;
  const wood: Paint = { color: '#8a5a33', rough: 0.6 },
    steel: Paint = { color: '#4b5158', rough: 0.45, metal: 0.6 };
  m.add(rounded(wide, 0.034, deep, 0.01), wood, [0, -0.018, 0]);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1])
      m.add(new THREE.BoxGeometry(0.036, high - 0.035, 0.036), steel, [
        x * (wide / 2 - 0.06),
        -(high + 0.035) / 2,
        z * (deep / 2 - 0.06),
      ]);
    m.add(new THREE.BoxGeometry(0.03, 0.03, deep - 0.12), steel, [
      x * (wide / 2 - 0.06),
      -0.06,
      0,
    ]);
  }
  for (const z of [-1, 1])
    m.add(new THREE.BoxGeometry(wide - 0.12, 0.03, 0.03), steel, [
      0,
      -0.06,
      z * (deep / 2 - 0.06),
    ]);
  const top = m.picture(1024, 552, (c, w, h) => {
    c.fillStyle = '#b9a78c';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i += 1) {
      c.fillStyle = i % 2 ? 'rgba(235,228,212,.35)' : 'rgba(120,96,66,.22)';
      c.fillRect(jitter(i, 1) * w, jitter(i, 2) * h, 2 + jitter(i, 3) * 5, 2);
    }
    // Clean wood, with the glue of the four feet.
    c.fillStyle = '#7c4e2b';
    c.fillRect(w * 0.2, h * 0.24, w * 0.6, h * 0.5);
    c.strokeStyle = 'rgba(60,34,16,.4)';
    c.lineWidth = 2;
    for (let i = 1; i < 9; i += 1) {
      const y = h * (0.24 + i * 0.055);
      c.beginPath();
      c.moveTo(w * 0.2, y);
      c.bezierCurveTo(w * 0.4, y - 7, w * 0.6, y + 7, w * 0.8, y);
      c.stroke();
    }
    c.fillStyle = '#efe6cf';
    for (const x of [0.225, 0.775])
      for (const y of [0.29, 0.69]) {
        c.beginPath();
        c.ellipse(x * w, y * h, 15, 11, x * 3, 0, 7);
        c.fill();
      }
  });
  m.add(
    new THREE.PlaneGeometry(wide - 0.02, deep - 0.02),
    { color: '#ffffff', map: top, rough: 0.85 },
    [0, 0.0015, 0],
    [-Math.PI / 2, 0, 0],
  );
  const straw: Paint = { color: '#f4efe0', rough: 0.8 },
    red: Paint = { color: '#c8433a', rough: 0.8 };
  for (let i = 0; i < 9; i += 1)
    m.add(
      new THREE.CylinderGeometry(0.0035, 0.0035, 0.19, 8),
      i % 3 ? straw : red,
      [
        (i % 2 ? 1 : -1) * (0.46 + jitter(i, 5) * 0.09),
        0.005,
        (jitter(i, 6) - 0.5) * 0.4,
      ],
      [Math.PI / 2, 0, jitter(i, 7) * 3],
    );
  // The card that belongs to the work, in front.
  const card = m.picture(512, 176, (c, w, h) => {
    c.fillStyle = '#fbf8ee';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#23303d';
    c.textAlign = 'center';
    c.font = 'bold 62px sans-serif';
    c.fillText('The paper bridge', w / 2, 78);
    c.font = '38px sans-serif';
    c.fillText('4,000 straws. Do not touch!', w / 2, 136);
  });
  m.add(
    new THREE.PlaneGeometry(0.36, 0.124),
    { color: '#ffffff', map: card, both: true },
    [0, 0.058, deep / 2 - 0.05],
    [-0.35, 0, 0],
  );
  m.group.name = 'mystery-table';
  return m.done();
}

const CLOTHS = ['#7d1f22', '#23508a', '#2f6b45', '#b0762a', '#5b3a78'] as const;
/** One old book lying flat; its bottom is at y = 0. */
export function buildBook(i: number): Thing & { high: number } {
  const m = new Maker();
  const w = 0.17 + jitter(i, 1) * 0.03,
    d = 0.225 + jitter(i, 2) * 0.03,
    high = 0.026 + jitter(i, 3) * 0.018;
  const cloth: Paint = { color: CLOTHS[i % CLOTHS.length]!, rough: 0.6 };
  m.add(rounded(w, 0.005, d, 0.002), cloth, [0, 0.0025, 0]);
  m.add(rounded(w, 0.005, d, 0.002), cloth, [0, high - 0.0025, 0]);
  m.add(rounded(0.006, high, d, 0.002), cloth, [-w / 2 + 0.003, high / 2, 0]);
  m.add(
    new THREE.BoxGeometry(w - 0.012, high - 0.009, d - 0.012),
    { color: '#e9dfc2' },
    [0.002, high / 2, 0],
  );
  const gold: Paint = { color: '#d9b45c', rough: 0.4, metal: 0.4 };
  for (const z of [-0.07, 0.07])
    m.add(new THREE.BoxGeometry(0.0072, high * 0.96, 0.006), gold, [
      -w / 2 + 0.003,
      high / 2,
      z,
    ]);
  m.add(
    new THREE.ExtrudeGeometry(starShape(0.024), {
      depth: 0.001,
      bevelEnabled: false,
    }),
    gold,
    [0.004, high, 0.02],
    [-Math.PI / 2, 0, 0.3],
  );
  m.group.name = 'mystery-book';
  return { ...m.done(), high };
}

/** A roll of clear tape, standing on its edge; its axis is z. */
export function buildRoll(): Thing {
  const m = new Maker();
  const amber: Paint = { color: '#d8b065', rough: 0.25 };
  m.add(
    lathe(
      [
        [0.026, -0.011],
        [0.043, -0.011],
        [0.043, 0.011],
        [0.026, 0.011],
        [0.026, -0.011],
      ],
      40,
    ),
    amber,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  );
  m.add(
    lathe(
      [
        [0.023, -0.012],
        [0.0262, -0.012],
        [0.0262, 0.012],
        [0.023, 0.012],
        [0.023, -0.012],
      ],
      32,
    ),
    { color: '#8a5a2e', rough: 0.8 },
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  );
  m.group.name = 'mystery-roll';
  return m.done();
}

/** The toy camera around the kitten's neck. */
export function buildToyCamera(): Thing {
  const m = new Maker();
  const black: Paint = { color: '#23201d', rough: 0.45 };
  m.add(rounded(0.062, 0.04, 0.026, 0.006), black);
  m.add(
    rounded(0.05, 0.01, 0.022, 0.003),
    { color: '#c8ccd2', rough: 0.3, metal: 0.8 },
    [0, 0.0235, 0],
  );
  m.add(
    new THREE.CylinderGeometry(0.0135, 0.015, 0.018, 20),
    black,
    [0, -0.002, 0.02],
    [Math.PI / 2, 0, 0],
  );
  m.add(
    new THREE.SphereGeometry(0.0105, 16, 12),
    { color: '#2c5a86', rough: 0.08, metal: 0.3 },
    [0, -0.002, 0.0245],
  );
  m.add(
    rounded(0.012, 0.008, 0.004, 0.001),
    { color: '#fff7d8', rough: 0.2, glow: '#fff1b8', glowing: 0.4 },
    [0.019, 0.012, 0.0135],
  );
  m.add(
    new THREE.CylinderGeometry(0.004, 0.004, 0.005, 10),
    { color: '#c81f2b' },
    [-0.018, 0.031, 0],
  );
  m.group.name = 'mystery-toy-camera';
  return m.done();
}

/** A golden samosa with sunglasses and a medal, on a steel spring. */
export function buildSamosa(): Thing {
  const m = new Maker();
  const spring = new THREE.Group(),
    head = new THREE.Group();
  m.group.add(spring, head);
  m.parts.spring = spring;
  m.parts.head = head;
  const turns = 7,
    points: [number, number, number][] = [];
  for (let i = 0; i <= turns * 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    points.push([Math.cos(a) * 0.032, i / (turns * 10), Math.sin(a) * 0.032]);
  }
  // One unit high: scaled to its length while it swings.
  m.add(
    tube(points, 0.0035, turns * 16),
    { color: '#b9bec6', rough: 0.3, metal: 0.85 },
    [0, 0, 0],
    [0, 0, 0],
    spring,
  );
  const samosa = buildItem('golden-samosa');
  m.keep(samosa);
  const box = new THREE.Box3().setFromObject(samosa.group),
    size = box.getSize(new THREE.Vector3());
  samosa.group.scale.setScalar(0.17 / Math.max(size.x, size.y, size.z));
  samosa.group.position.y = -box.min.y * samosa.group.scale.y;
  head.add(samosa.group);
  const dark: Paint = { color: '#111318', rough: 0.12, metal: 0.2 };
  for (const x of [-1, 1])
    m.add(
      rounded(0.042, 0.03, 0.008, 0.004),
      dark,
      [x * 0.025, 0.075, 0.056],
      [-0.15, 0, x * -0.05],
      head,
    );
  m.add(
    rounded(0.1, 0.006, 0.008, 0.002),
    dark,
    [0, 0.088, 0.057],
    [-0.15, 0, 0],
    head,
  );
  m.add(
    new THREE.CylinderGeometry(0.019, 0.019, 0.005, 28),
    BRASS,
    [0, 0.024, 0.072],
    [Math.PI / 2 - 0.2, 0, 0],
    head,
  );
  m.group.name = 'mystery-samosa';
  return m.done();
}

/** Bright bits of paper: confetti, or butterflies with two wings. */
export class PaperSwarm {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly shape: THREE.BufferGeometry;
  private readonly at = new THREE.Object3D();
  private time = 0;

  constructor(
    private readonly kind: 'confetti' | 'butterflies',
    private readonly count: number,
  ) {
    if (kind === 'confetti') this.shape = new THREE.PlaneGeometry(0.014, 0.009);
    else {
      const wing = new THREE.Shape();
      wing.moveTo(0, -0.012);
      wing.bezierCurveTo(0.014, -0.034, 0.036, -0.022, 0.026, -0.002);
      wing.bezierCurveTo(0.05, 0.012, 0.038, 0.04, 0.016, 0.032);
      wing.bezierCurveTo(0.006, 0.026, 0.002, 0.016, 0, 0.012);
      this.shape = new THREE.ShapeGeometry(wing, 5);
    }
    const n = this.shape.attributes.position!.count;
    // The lanterns' shader: colour comes from the copies.
    this.shape.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3),
    );
    this.material = new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      fog: false,
      vertexColors: true,
    });
    const copies = kind === 'confetti' ? count : count * 2;
    this.mesh = new THREE.InstancedMesh(this.shape, this.material, copies);
    const colour = new THREE.Color();
    const inks = [
      '#ffce54',
      '#e8543f',
      '#3fa7d6',
      '#59cd90',
      '#f7f3e8',
      '#f79d5c',
    ];
    for (let i = 0; i < copies; i += 1)
      this.mesh.setColorAt(
        i,
        colour.set(inks[(kind === 'confetti' ? i : i >> 1) % inks.length]!),
      );
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.group.name = `mystery-${kind}`;
    this.update(0);
  }

  update(dt: number) {
    this.time += dt;
    const { at, mesh, count } = this;
    for (let i = 0; i < count; i += 1) {
      const a = jitter(i, 1) * Math.PI * 2,
        wait =
          this.kind === 'confetti' ? jitter(i, 2) * 0.08 : jitter(i, 2) * 0.9,
        t = Math.max(0, this.time - wait);
      if (this.kind === 'confetti') {
        const out = 0.12 + jitter(i, 3) * 0.55,
          slow = 1 - Math.exp(-2.4 * t),
          top = 0.5 + jitter(i, 4) * 0.45;
        at.position.set(
          Math.cos(a) * out * slow,
          top * slow * 1.15 - 0.3 * t * t * (0.6 + jitter(i, 5) * 0.5),
          Math.sin(a) * out * slow,
        );
        at.rotation.set(t * (4 + 6 * jitter(i, 6)), a, t * 5 * jitter(i, 7));
        at.scale.setScalar(t > 0 && at.position.y > -0.12 ? 1 : 0.0001);
        at.updateMatrix();
        mesh.setMatrixAt(i, at.matrix);
        continue;
      }
      // Up in a widening screw, every one at its own pace.
      const turn = a + t * (1.5 + jitter(i, 3)),
        wide = 0.05 + 0.2 * t * (0.5 + jitter(i, 4)),
        flap = Math.sin(t * (16 + 8 * jitter(i, 5)) + i) * 0.95 + 0.35;
      for (const side of [0, 1]) {
        at.position.set(
          Math.cos(turn) * wide,
          t * (0.22 + 0.2 * jitter(i, 6)) + Math.sin(t * 5 + i) * 0.02,
          Math.sin(turn) * wide,
        );
        at.rotation.set(-1.1, 0, 0);
        at.rotation.order = 'YXZ';
        at.rotation.y = -turn;
        at.rotation.z = 0;
        at.scale
          .set(side ? -1 : 1, 1, 1)
          .multiplyScalar(t > 0 && t < 5 ? 0.85 : 0.0001);
        at.updateMatrix();
        // The wing beats around the body, its own y axis.
        fold.makeRotationY((side ? 1 : -1) * flap * (side ? -1 : 1));
        at.matrix.multiply(fold);
        mesh.setMatrixAt(i * 2 + side, at.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.shape.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
const fold = new THREE.Matrix4();
