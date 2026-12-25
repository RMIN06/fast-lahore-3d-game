import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Matrix4,
  MeshStandardMaterial,
  SkinnedMesh,
  SRGBColorSpace,
} from 'three';
import type { Skeleton } from 'three';
import type { Cut } from './outfit';

// A training bib: students play in what they wear, so the teams pull a thin
// numbered bib over it. It is the upper part of the person's own shirt, a
// little larger, so it bends with the body.

export interface BibLook {
  color: string;
  /** Printed on chest and back. */
  number: number;
  /** Colour of the number and the edges. */
  ink?: string;
}

/** The part of the shirt it covers (m, standing): from the waist to the shoulders. */
const LOW = 0.96,
  HIGH = 1.47,
  WIDE = 0.205;
/** How far it stands off the shirt (m). */
const OFF = 0.009;
/** The picture holds the front in its left half and the back in its right one. */
const SIZE = [512, 320] as const;

const shapes = new WeakMap<BufferGeometry, BufferGeometry>();

/** The cloth of the bib for one body. */
export function bibShape({ geometry, ranges }: Cut): BufferGeometry {
  const known = shapes.get(geometry);
  if (known) return known;
  const pos = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal'),
    mask = geometry.getAttribute('mask'),
    joints = geometry.getAttribute('skinIndex'),
    weights = geometry.getAttribute('skinWeight'),
    index = geometry.index!;
  const out = {
    position: [] as number[],
    normal: [] as number[],
    uv: [] as number[],
    skinIndex: [] as number[],
    skinWeight: [] as number[],
  };
  const inside = (v: number) =>
    mask.getZ(v) > 0.5 &&
    pos.getY(v) > LOW &&
    pos.getY(v) < HIGH &&
    // Narrower at the top, as a bib is.
    Math.abs(pos.getX(v)) < WIDE - Math.max(0, pos.getY(v) - 1.3) * 0.35;
  // The middle level: fine enough, and one draw for every distance.
  const { start, count } = ranges[Math.min(1, ranges.length - 1)]!;
  for (let i = start; i < start + count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!tri.every(inside)) continue;
    // People look along −Z: the chest has the smaller z.
    const back = tri.reduce((n, v) => n + normal.getZ(v), 0) > 0;
    for (const v of tri) {
      const x = pos.getX(v),
        y = pos.getY(v),
        z = pos.getZ(v);
      out.position.push(
        x + normal.getX(v) * OFF,
        y + normal.getY(v) * OFF,
        z + normal.getZ(v) * OFF,
      );
      out.normal.push(normal.getX(v), normal.getY(v), normal.getZ(v));
      const across = (back ? x : -x) / (2 * WIDE) + 0.5;
      out.uv.push((across + (back ? 1 : 0)) / 2, (y - LOW) / (HIGH - LOW));
      for (let k = 0; k < 4; k += 1) {
        out.skinIndex.push(joints.getComponent(v, k));
        out.skinWeight.push(weights.getComponent(v, k));
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(out.position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(out.normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(out.uv, 2));
  g.setAttribute('skinIndex', new Float32BufferAttribute(out.skinIndex, 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(out.skinWeight, 4));
  shapes.set(geometry, g);
  return g;
}

function print({ color, number, ink = '#f6f4ec' }: BibLook): CanvasTexture {
  const canvas = document.createElement('canvas');
  const [w, h] = SIZE;
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
  // The weave of the mesh cloth.
  c.fillStyle = 'rgba(0,0,0,0.10)';
  for (let y = 0; y < h; y += 4)
    for (let x = (y / 4) % 2 ? 2 : 0; x < w; x += 4) c.fillRect(x, y, 2, 2);
  c.fillStyle = ink;
  c.fillRect(0, h - 9, w, 9);
  for (const x of [0, w / 2 - 7, w / 2, w - 7]) c.fillRect(x, 0, 7, h);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '800 150px "Arial Narrow", Arial, sans-serif';
  c.fillText(String(number), w * 0.25, h * 0.52);
  c.font = '800 190px "Arial Narrow", Arial, sans-serif';
  c.fillText(String(number), w * 0.75, h * 0.5);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Bib {
  readonly mesh: SkinnedMesh;
  private readonly look: MeshStandardMaterial;

  constructor(body: Cut, look: BibLook, skeleton: Skeleton) {
    this.look = new MeshStandardMaterial({
      map: print(look),
      roughness: 0.82,
    });
    this.mesh = new SkinnedMesh(bibShape(body), this.look);
    this.mesh.name = 'bib';
    this.mesh.bind(skeleton, new Matrix4());
    this.mesh.receiveShadow = true;
  }

  dispose() {
    this.look.map?.dispose();
    this.look.dispose();
    this.mesh.geometry.dispose();
  }
}
