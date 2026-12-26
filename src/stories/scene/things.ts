import {
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
} from 'three';
import { Float32BufferAttribute } from 'three';
import type { BufferGeometry, Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { FilmSet } from './set';

// Small things of both stories, made of simple shapes. Own work.

/** Builds things out of parts and remembers what must be freed. */
export class Kit {
  private readonly paints = new Map<string, MeshStandardMaterial>();
  private readonly fused = new Map<string, MeshStandardMaterial>();
  /** Parts that `add` made with a plain paint: these can be fused. */
  private readonly plain = new WeakSet<object>();
  constructor(readonly set: FilmSet) {}

  paint(color: string, roughness = 0.6, metalness = 0): MeshStandardMaterial {
    const key = `${color}|${roughness}|${metalness}`;
    let m = this.paints.get(key);
    if (!m) {
      m = this.set.own(
        new MeshStandardMaterial({ color, roughness, metalness }),
      );
      this.paints.set(key, m);
    }
    return m;
  }
  add(
    to: Group,
    shape: BufferGeometry,
    material: Material | string,
    x = 0,
    y = 0,
    z = 0,
    turn?: readonly [number, number, number],
  ): Mesh {
    const m = new Mesh(
      this.set.own(shape),
      typeof material === 'string' ? this.paint(material) : material,
    );
    m.position.set(x, y, z);
    if (turn) m.rotation.set(...turn);
    m.receiveShadow = true;
    // Nobody sees the shadow of a screw, but it costs as much as a table's.
    shape.computeBoundingSphere();
    m.castShadow = shape.boundingSphere!.radius > 0.045;
    to.add(m);
    if (this.painted(m.material as Material)) this.plain.add(m);
    return m;
  }
  private painted(m: Material) {
    for (const p of this.paints.values()) if (p === m) return true;
    return false;
  }

  /**
   * Makes one or two meshes out of the painted parts that lie directly in a
   * group and never move in it: a bag is one draw call then, not seven.
   * `keep`: parts that do move, or change their material.
   */
  fuse(g: Group, keep: readonly Mesh[] = []): Group {
    const kinds = new Map<string, Mesh[]>();
    for (const o of g.children) {
      const m = o as Mesh;
      if (!m.isMesh || !this.plain.has(m) || keep.includes(m)) continue;
      const paint = m.material as MeshStandardMaterial;
      const kind =
        paint.metalness > 0.4 ? 'metal' : paint.roughness < 0.46 ? 'gloss' : '';
      const list = kinds.get(kind);
      if (list) list.push(m);
      else kinds.set(kind, [m]);
    }
    for (const [kind, parts] of kinds) {
      if (parts.length < 2) continue;
      const shapes = parts.map((m) => {
        m.updateMatrix();
        const shape = m.geometry.index
          ? m.geometry.toNonIndexed()
          : m.geometry.clone();
        shape.applyMatrix4(m.matrix);
        shape.deleteAttribute('uv');
        const n = shape.getAttribute('position').count;
        const { r, g: green, b } = (m.material as MeshStandardMaterial).color;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i += 1) colors.set([r, green, b], i * 3);
        shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
        return shape;
      });
      const all = mergeGeometries(shapes);
      shapes.forEach((s) => s.dispose());
      let paint = this.fused.get(kind);
      if (!paint) {
        paint = this.set.own(
          new MeshStandardMaterial({
            vertexColors: true,
            roughness: { metal: 0.3, gloss: 0.36 }[kind] ?? 0.7,
            metalness: kind === 'metal' ? 0.8 : 0,
          }),
        );
        this.fused.set(kind, paint);
      }
      const one = new Mesh(this.set.own(all), paint);
      one.receiveShadow = true;
      one.castShadow = parts.some((m) => m.castShadow);
      g.remove(...parts);
      g.add(one);
    }
    return g;
  }
  box = (w: number, h: number, d: number, r = 0): BufferGeometry =>
    r ? new RoundedBoxGeometry(w, h, d, 3, r) : new BoxGeometry(w, h, d);
  pipe = (r: number, h: number, r2 = r, n = 16) =>
    new CylinderGeometry(r2, r, h, n);
  lathe = (list: [number, number][], n = 24) =>
    new LatheGeometry(
      list.map(([x, y]) => new Vector2(x, y)),
      n,
    );
  /** A picture on a flat piece, faces +z. */
  sign(
    w: number,
    h: number,
    pixels: number,
    draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
    lit = false,
  ): { mesh: Mesh; redraw(): void } {
    let map: CanvasTexture | null = null;
    let redraw = () => undefined as void;
    if (this.set.drawn) {
      const c = document.createElement('canvas');
      c.width = pixels;
      c.height = Math.round((pixels * h) / w);
      const t = this.set.own(new CanvasTexture(c));
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
      map = t;
      redraw = () => {
        const g = c.getContext('2d')!;
        g.save();
        draw(g, c.width, c.height);
        g.restore();
        t.needsUpdate = true;
      };
      redraw();
    }
    const mesh = new Mesh(
      this.set.own(new PlaneGeometry(w, h)),
      this.set.own(
        lit
          ? new MeshBasicMaterial({ map, toneMapped: false })
          : new MeshStandardMaterial({ map, roughness: 0.85 }),
      ),
    );
    return { mesh, redraw };
  }
}

/** A glass of chai: `level` 0..1 changes what is in it. Origin: its foot. */
export class ChaiGlass {
  readonly group = new Group();
  private readonly tea: Mesh;
  private readonly top: Mesh;
  level = 1;

  constructor(kit: Kit, size = 1) {
    const glass = kit.set.own(
      new MeshPhysicalMaterial({
        color: '#e6f1ee',
        roughness: 0.06,
        transparent: true,
        opacity: 0.3,
        clearcoat: 1,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    const tea = kit.set.own(
      new MeshStandardMaterial({
        color: '#b5703a',
        roughness: 0.35,
        emissive: '#5b2c10',
        emissiveIntensity: 0.35,
      }),
    );
    this.tea = kit.add(
      this.group,
      kit.lathe([
        [0, 0],
        [0.0225, 0],
        [0.0268, 1],
        [0, 1],
      ]),
      tea,
      0,
      0.006,
    );
    this.top = kit.add(
      this.group,
      new CylinderGeometry(0.0265, 0.0265, 0.0012, 24),
      kit.paint('#c98a52', 0.4),
    );
    const wall = kit.add(
      this.group,
      kit.lathe([
        [0, 0],
        [0.024, 0],
        [0.0255, 0.004],
        [0.03, 0.092],
        [0.0286, 0.092],
        [0.0242, 0.007],
        [0, 0.006],
      ]),
      glass,
    );
    wall.castShadow = false;
    wall.renderOrder = 3;
    this.group.scale.setScalar(size);
    this.update();
  }
  update() {
    const h = Math.max(0.001, 0.072 * this.level);
    this.tea.scale.y = h;
    this.top.position.y = 0.0065 + h;
    this.tea.visible = this.top.visible = this.level > 0.02;
  }
}

/** Text marker: the tip is at +y, held at the origin. */
export function markerPen(kit: Kit, color = '#ffd21f'): Group {
  const g = new Group();
  const skin = kit.paint(color, 0.45);
  kit.add(g, kit.pipe(0.0075, 0.085), skin, 0, -0.005);
  kit.add(
    g,
    kit.pipe(0.0072, 0.02, 0.0045),
    kit.paint('#22252b', 0.5),
    0,
    0.048,
  );
  kit.add(g, kit.box(0.0035, 0.012, 0.006), skin, 0, 0.063);
  kit.add(g, kit.pipe(0.0078, 0.014), kit.paint('#22252b', 0.5), 0, -0.053);
  return kit.fuse(g);
}
/** Ball pen: the tip is at +y, held at the origin. */
export function ballPen(kit: Kit, color = '#1d3f94'): Group {
  const g = new Group();
  const skin = kit.paint(color, 0.3);
  kit.add(g, kit.pipe(0.0042, 0.105, 0.0042, 12), skin, 0, -0.01);
  kit.add(
    g,
    new ConeGeometry(0.0042, 0.018, 12),
    kit.paint('#c9ccd2', 0.25, 0.8),
    0,
    0.0515,
  );
  kit.add(g, new CapsuleGeometry(0.0045, 0.004, 3, 12), skin, 0, -0.064);
  return kit.fuse(g);
}

/** Desk lamp with a warm cone of light; the head is at 0, 0.4, 0. */
export function lamp(kit: Kit): Group {
  const g = new Group();
  const steel = kit.paint('#2f5d4e', 0.4, 0.3);
  kit.add(g, kit.pipe(0.075, 0.018), steel, 0, 0.009);
  kit.add(
    g,
    kit.pipe(0.007, 0.36, 0.007, 10),
    steel,
    -0.05,
    0.19,
    0,
    [0, 0, 0.27],
  );
  kit.add(
    g,
    kit.pipe(0.007, 0.2, 0.007, 10),
    steel,
    -0.01,
    0.4,
    0,
    [0, 0, -1.25],
  );
  const head = new Group();
  head.position.set(0.08, 0.42, 0);
  head.rotation.z = 0.3;
  const shade = kit.set.own(
    new MeshStandardMaterial({
      color: '#2f5d4e',
      roughness: 0.4,
      metalness: 0.3,
      side: DoubleSide,
    }),
  );
  kit.add(head, new CylinderGeometry(0.03, 0.085, 0.09, 24, 1, true), shade);
  const bulb = kit.add(
    head,
    new SphereGeometry(0.028, 14, 10),
    kit.set.own(new MeshBasicMaterial({ color: '#fff0c4' })),
    0,
    -0.02,
  );
  bulb.castShadow = false;
  g.add(head);
  return kit.fuse(g);
}

/** School bag that lies on its back or stands. */
export function schoolBag(kit: Kit, color: string): Group {
  const g = new Group();
  const cloth = kit.paint(color, 0.9);
  const dark = kit.paint('#23252b', 0.85);
  kit.add(g, kit.box(0.31, 0.42, 0.17, 0.06), cloth, 0, 0.21);
  kit.add(g, kit.box(0.25, 0.2, 0.07, 0.03), cloth, 0, 0.15, -0.1);
  kit.add(g, kit.box(0.24, 0.008, 0.075), dark, 0, 0.255, -0.1);
  for (const s of [-1, 1])
    kit.add(g, kit.box(0.05, 0.36, 0.02, 0.009), dark, s * 0.09, 0.22, 0.095);
  kit.add(g, kit.box(0.09, 0.03, 0.02, 0.009), dark, 0, 0.435, 0.04);
  return kit.fuse(g);
}

/** Closed book, 0.17 x 0.235, thickness along y. */
export function shutBook(kit: Kit, color: string, thick = 0.028): Group {
  const g = new Group();
  const cover = kit.paint(color, 0.6);
  kit.add(g, kit.box(0.17, 0.003, 0.235), cover, 0, thick, 0);
  kit.add(g, kit.box(0.17, 0.003, 0.235), cover, 0, 0.0015, 0);
  kit.add(g, kit.box(0.003, thick, 0.235), cover, -0.0845, thick / 2, 0);
  kit.add(
    g,
    kit.box(0.164, thick - 0.004, 0.228),
    '#e9e2cf',
    0.001,
    thick / 2,
    0,
  );
  return kit.fuse(g);
}
