import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  DynamicDrawUsage,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three';
import type { Object3D } from 'three';
import type { Stage } from '../kit/stage';
import { own } from '../kit/scene';
import { SIGN, TEXT } from '../kit/props';
import type { Craft, Crease, Piece } from './fold';
import { LONG, WIDE } from './fold';

// Paper that can be seen: the sheet on the table while it is folded, and the
// plane it becomes. Both wear the same picture: an old quiz, two out of ten.

const HAND = '"Segoe Print", "Comic Sans MS", cursive';

/** Left half: the quiz. Right half: its back, with what one draws in class. */
export function quiz(s: Stage): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 724;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = '#fbf8ef';
    g.fillRect(0, 0, 1024, 724);
    g.fillStyle = '#f1ecdd';
    g.fillRect(512, 0, 512, 724);
    g.fillStyle = '#20243a';
    g.font = `700 34px ${SIGN}`;
    g.fillText('Quiz 3: Data structures', 40, 60);
    g.font = `400 17px ${TEXT}`;
    const rows = [
      'Name: ______________     Time: 10 minutes',
      '1. What is a stack?',
      '2. Where does a queue begin?',
      '3. Draw a tree.',
      '4. Why did your program not stop?',
      '5. What did you do instead of studying?',
    ];
    rows.forEach((r, i) => g.fillText(r, 40, 104 + i * 98));
    g.fillStyle = '#2b4fae';
    g.font = `400 21px ${HAND}`;
    [
      'Plates. In the cafeteria.',
      'Before I come.',
      '',
      'It likes to run.',
      'Sir, please see question 4.',
    ].forEach((r, i) => g.fillText(r, 66, 240 + i * 98));
    // A tree with a bird in it.
    g.strokeStyle = '#2b4fae';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(330, 470);
    g.lineTo(330, 420);
    g.arc(330, 394, 30, 1.5, 7.7);
    g.moveTo(364, 372);
    g.quadraticCurveTo(376, 360, 386, 372);
    g.quadraticCurveTo(396, 360, 408, 372);
    g.stroke();
    g.strokeStyle = g.fillStyle = '#d02f2f';
    g.lineWidth = 6;
    g.font = `700 74px ${HAND}`;
    g.fillText('2/10', 304, 176);
    g.beginPath();
    g.ellipse(374, 150, 98, 62, -0.12, 0, 7);
    g.stroke();
    g.font = `400 24px ${HAND}`;
    g.fillText('But I laughed.', 300, 686);
    // The back: noughts and crosses, a cat, a plan for lunch.
    g.strokeStyle = g.fillStyle = '#6a6f86';
    g.lineWidth = 3;
    g.font = `400 26px ${HAND}`;
    g.fillText('samosa 2, chai 1 = happy', 590, 640);
    for (const [a, b, c, d] of [
      [640, 90, 640, 240],
      [692, 90, 692, 240],
      [590, 140, 742, 140],
      [590, 190, 742, 190],
    ] as const) {
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(c, d);
      g.stroke();
    }
    g.fillText('x', 606, 124);
    g.fillText('o', 656, 174);
    g.fillText('x', 708, 224);
    g.beginPath();
    g.arc(860, 380, 46, 0, 7);
    g.moveTo(824, 352);
    g.lineTo(822, 316);
    g.lineTo(850, 336);
    g.moveTo(896, 352);
    g.lineTo(898, 316);
    g.lineTo(870, 336);
    g.moveTo(846, 374);
    g.lineTo(847, 375);
    g.moveTo(874, 374);
    g.lineTo(875, 375);
    g.moveTo(850, 396);
    g.quadraticCurveTo(860, 406, 870, 396);
    g.stroke();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  s.onEnd(() => map.dispose());
  return map;
}

const MOST = 900;
const CM = 0.01;

/** The sheet on the table; x right, z towards the player (metres). */
export class Sheet {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly edges: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly at = new Float32Array(MOST * 3);
  private readonly up = new Float32Array(MOST * 3);
  private readonly uv = new Float32Array(MOST * 2);
  private readonly line = new Float32Array(MOST * 6);

  constructor(s: Stage, parent: Object3D, map: CanvasTexture) {
    const g = new BufferGeometry();
    const attribute = (a: Float32Array, n: number) =>
      new BufferAttribute(a, n).setUsage(DynamicDrawUsage);
    g.setAttribute('position', attribute(this.at, 3));
    g.setAttribute('normal', attribute(this.up, 3));
    g.setAttribute('uv', attribute(this.uv, 2));
    this.mesh = own(
      s,
      new Mesh(
        g,
        new MeshStandardMaterial({ map, roughness: 0.95, side: DoubleSide }),
      ),
    );
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    const e = new BufferGeometry();
    e.setAttribute('position', attribute(this.line, 3));
    this.edges = new LineSegments(
      e,
      new LineBasicMaterial({ color: '#a79f8b', transparent: true }),
    );
    this.mesh.add(this.edges);
    s.onEnd(() => {
      e.dispose();
      this.edges.material.dispose();
    });
    this.mesh.frustumCulled = this.edges.frustumCulled = false;
    parent.add(this.mesh);
  }

  /** `turn` 0..1: how far the moved part has gone over the crease. */
  show(pieces: readonly Piece[], crease?: Crease, turn = 1): void {
    let n = 0,
      l = 0;
    const angle = Math.PI * turn;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const put = (
      p: Piece,
      i: number,
      into: Float32Array,
      k: number,
      y: number,
    ) => {
      let [x, up] = p.now[i]!;
      let high = 0;
      if (p.moved && crease && turn < 1) {
        const d = -((x - crease.x) * crease.nx + (up - crease.y) * crease.ny);
        x += crease.nx * (d * c + d);
        up += crease.ny * (d * c + d);
        high = d * s;
      }
      into[k] = x * CM;
      into[k + 1] = y + high * CM;
      into[k + 2] = -up * CM;
    };
    for (const p of pieces) {
      const y = 0.0007 + p.layer * 0.00035;
      const m = p.now.length;
      // Light falls flatter on what stands up.
      const nx = p.moved && crease ? crease.nx * s : 0,
        nz = p.moved && crease ? -crease.ny * s : 0,
        ny = p.moved ? Math.max(0.35, Math.abs(c)) : 1;
      for (let i = 1; i + 1 < m && n + 3 <= MOST; i += 1)
        for (const j of p.front ? [0, i, i + 1] : [0, i + 1, i]) {
          put(p, j, this.at, n * 3, y);
          this.up[n * 3] = nx;
          this.up[n * 3 + 1] = ny;
          this.up[n * 3 + 2] = nz;
          const u = ((p.was[j]![0] + WIDE / 2) / WIDE) * 0.5;
          this.uv[n * 2] = p.front ? u : 1 - u;
          this.uv[n * 2 + 1] = (p.was[j]![1] + LONG / 2) / LONG;
          n += 1;
        }
      for (let i = 0; i < m && l + 2 <= MOST * 2; i += 1) {
        put(p, i, this.line, l * 3, y + 0.00016);
        put(p, (i + 1) % m, this.line, l * 3 + 3, y + 0.00016);
        l += 2;
      }
    }
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, n);
    this.edges.geometry.setDrawRange(0, l);
    for (const name of ['position', 'normal', 'uv'])
      geometry.getAttribute(name).needsUpdate = true;
    this.edges.geometry.getAttribute('position').needsUpdate = true;
  }
}

/** The finished plane: nose to −z, about 30 cm long. Crooked when it is. */
export function dart(
  s: Stage,
  parent: Object3D,
  look: { map?: CanvasTexture; color?: string },
  craft: Craft,
): Mesh<BufferGeometry, MeshStandardMaterial> {
  const mesh = own(
    s,
    new Mesh(
      new BufferGeometry(),
      new MeshStandardMaterial({
        ...(look.map ? { map: look.map } : {}),
        color: look.color ?? '#ffffff',
        roughness: 0.9,
        side: DoubleSide,
        flatShading: true,
      }),
    ),
  );
  mesh.castShadow = true;
  parent.add(mesh);
  bend(mesh, craft);
  return mesh;
}

type V3 = readonly [number, number, number];
/** Gives the plane the shape its creases earned. */
export function bend(mesh: Mesh, { clean, pull }: Craft): void {
  const bad = (1 - clean) * 0.022;
  const nose: V3 = [bad * 0.5, bad * 0.4, -0.16];
  const at: number[] = [],
    uv: number[] = [];
  const add = (...points: (readonly [V3, number, number])[]) => {
    for (const [p, u, v] of points) {
      at.push(...p);
      uv.push(u, v);
    }
  };
  for (const side of [-1, 1]) {
    const droop =
      Math.max(0, pull * side) * 0.034 + bad * (side < 0 ? 0.6 : 0.2);
    const root: V3 = [side * 0.007, 0, 0.13],
      tip: V3 = [side * 0.088, 0.017 - droop, 0.135],
      mid: V3 = [side * 0.05, 0.012 - droop * 0.4, 0.0],
      keel: V3 = [0, -0.046, 0.118],
      belly: V3 = [0, -0.03, -0.03];
    const u = 0.25 + side * 0.03;
    add([nose, 0.25, 1], [root, u, 0.1], [mid, 0.25 + side * 0.15, 0.45]);
    add(
      [mid, 0.25 + side * 0.15, 0.45],
      [root, u, 0.1],
      [tip, 0.25 + side * 0.24, 0.05],
    );
    add([nose, 0.75, 1], [belly, 0.7, 0.5], [root, 0.75, 0.1]);
    add([belly, 0.7, 0.5], [keel, 0.66, 0.1], [root, 0.75, 0.1]);
  }
  const g = mesh.geometry;
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
}
