import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Shown } from './schema';

/**
 * Every small thing of the mystery, built in code: clues, the brass box and the
 * twenty things to find. Sizes are metres and a little larger than life, so that
 * a paper on a bench can be seen. Own work, no files.
 *
 * @example
 * const thing = buildItem('golden-samosa');
 * scene.add(thing.group);
 * thing.dispose();
 */
export interface Thing {
  group: THREE.Group;
  /** Moving parts by name: number wheels, the lid. */
  parts: Record<string, THREE.Object3D>;
  dispose: () => void;
}

type Paint = {
  color: string;
  rough?: number;
  metal?: number;
  map?: THREE.Texture;
  glow?: string;
  glowing?: number;
  clear?: number;
  flat?: boolean;
  both?: boolean;
};

/** Collects meshes and frees everything it made. */
class Maker {
  readonly group = new THREE.Group();
  readonly parts: Record<string, THREE.Object3D> = {};
  private readonly trash: { dispose: () => void }[] = [];
  private readonly paints = new Map<string, THREE.MeshStandardMaterial>();

  paint(p: Paint): THREE.MeshStandardMaterial {
    const key = JSON.stringify({ ...p, map: p.map?.uuid });
    let m = this.paints.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: p.color,
        roughness: p.rough ?? 0.7,
        metalness: p.metal ?? 0,
        flatShading: p.flat ?? false,
        side: p.both ? THREE.DoubleSide : THREE.FrontSide,
        ...(p.map ? { map: p.map } : {}),
        ...(p.glow
          ? { emissive: p.glow, emissiveIntensity: p.glowing ?? 1 }
          : {}),
        ...(p.clear !== undefined
          ? { transparent: true, opacity: p.clear, depthWrite: false }
          : {}),
      });
      this.paints.set(key, m);
      this.trash.push(m);
    }
    return m;
  }

  add(
    geometry: THREE.BufferGeometry,
    material: Paint | THREE.Material | THREE.Material[],
    at: readonly [number, number, number] = [0, 0, 0],
    turn: readonly [number, number, number] = [0, 0, 0],
    to: THREE.Object3D = this.group,
  ): THREE.Mesh {
    const own =
      Array.isArray(material) || material instanceof THREE.Material
        ? material
        : this.paint(material);
    const mesh = new THREE.Mesh(geometry, own);
    mesh.position.set(...at);
    mesh.rotation.set(...turn);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    to.add(mesh);
    this.trash.push(geometry);
    return mesh;
  }

  /** A picture drawn on a canvas. */
  picture(
    w: number,
    h: number,
    draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d')!, w, h);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    this.trash.push(t);
    return t;
  }

  keep<T extends { dispose: () => void }>(x: T): T {
    this.trash.push(x);
    return x;
  }

  /**
   * One draw call for each paint instead of one for each small part. What moves by
   * itself (`parts`) keeps its own meshes.
   */
  private join(): void {
    const moving = new Set(Object.values(this.parts));
    for (const root of [this.group, ...moving]) {
      if (root instanceof THREE.Mesh) continue;
      root.updateMatrixWorld(true);
      const back = root.matrixWorld.clone().invert();
      const alike = new Map<string, THREE.Mesh[]>();
      const visit = (o: THREE.Object3D) => {
        if (o !== root && moving.has(o)) return;
        if (canJoin(o)) {
          const key = `${o.material.uuid} ${o.castShadow} ${o.receiveShadow}`;
          alike.set(key, [...(alike.get(key) ?? []), o]);
        }
        o.children.forEach(visit);
      };
      visit(root);
      for (const meshes of alike.values()) {
        const [first] = meshes;
        if (!first || meshes.length < 2) continue;
        const pieces = meshes.map((m) => plain(m, back));
        const whole = mergeGeometries(pieces);
        pieces.forEach((g) => g.dispose());
        if (!whole) continue;
        const mesh = new THREE.Mesh(this.keep(whole), first.material);
        mesh.castShadow = first.castShadow;
        mesh.receiveShadow = first.receiveShadow;
        meshes.forEach((m) => m.removeFromParent());
        root.add(mesh);
      }
    }
  }

  done(): Thing {
    this.join();
    return {
      group: this.group,
      parts: this.parts,
      dispose: () => {
        this.group.removeFromParent();
        this.trash.forEach((t) => t.dispose());
      },
    };
  }
}

type OnePaint = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
const canJoin = (o: THREE.Object3D): o is OnePaint =>
  o.type === 'Mesh' &&
  !(o instanceof THREE.InstancedMesh) &&
  o.children.length === 0 &&
  o.visible &&
  o.renderOrder === 0 &&
  !Array.isArray((o as THREE.Mesh).material) &&
  !(o as THREE.Mesh).geometry.attributes.color &&
  o.matrixWorld.determinant() > 0;

/** The shape of a mesh as seen from its root, with the same attributes for all. */
function plain(m: THREE.Mesh, back: THREE.Matrix4): THREE.BufferGeometry {
  const from = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
  const g = new THREE.BufferGeometry();
  const count = from.attributes.position!.count;
  g.setAttribute('position', from.attributes.position!.clone());
  if (!from.attributes.normal) from.computeVertexNormals();
  g.setAttribute('normal', from.attributes.normal!.clone());
  g.setAttribute(
    'uv',
    from.attributes.uv?.clone() ??
      new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2),
  );
  if (from !== m.geometry) from.dispose();
  return g.applyMatrix4(back.clone().multiply(m.matrixWorld));
}

const BRASS: Paint = { color: '#c99a3f', rough: 0.32, metal: 0.85 };
const OLD_BRASS: Paint = { color: '#8f6a2a', rough: 0.5, metal: 0.8 };
const DARK: Paint = { color: '#23201d', rough: 0.6 };
const PAPER = '#efe5cb';

const rounded = (w: number, h: number, d: number, r: number, n = 3) =>
  new RoundedBoxGeometry(w, h, d, n, r);
const tube = (points: [number, number, number][], r: number, n = 24) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    n,
    r,
    8,
  );
const lathe = (points: [number, number][], n = 32) =>
  new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    n,
  );
/** Five points, or as many as asked for. */
function starShape(r: number, inner = 0.42, points = 5): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i += 1) {
    const a = (i * Math.PI) / points + Math.PI / 2,
      q = i % 2 ? r * inner : r;
    if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  s.closePath();
  return s;
}

type Ink = CanvasRenderingContext2D;
/** Old paper: warm, a little spotted, darker at the edges. */
function age(c: Ink, w: number, h: number, base = PAPER): void {
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i += 1) {
    c.fillStyle = `rgba(120,86,40,${0.02 + 0.05 * ((i * 37) % 10) * 0.1})`;
    c.beginPath();
    c.arc((i * 83) % w, (i * 149) % h, 2 + ((i * 7) % 9), 0, 7);
    c.fill();
  }
  const edge = c.createRadialGradient(
    w / 2,
    h / 2,
    w * 0.25,
    w / 2,
    h / 2,
    w * 0.75,
  );
  edge.addColorStop(0, 'rgba(110,74,30,0)');
  edge.addColorStop(1, 'rgba(110,74,30,.38)');
  c.fillStyle = edge;
  c.fillRect(0, 0, w, h);
}
/** Lines of handwriting that nobody has to read. */
function scribble(
  c: Ink,
  x: number,
  y: number,
  w: number,
  lines: number,
  step: number,
): void {
  c.strokeStyle = '#2d3a66';
  c.lineWidth = step * 0.09;
  c.lineCap = 'round';
  for (let i = 0; i < lines; i += 1) {
    const long =
      i === lines - 1 ? w * 0.55 : w * (0.88 + 0.12 * Math.sin(i * 5));
    c.beginPath();
    for (let t = 0; t <= long; t += step * 0.16) {
      const gap = Math.sin(t * 0.061 + i * 3) > 0.93;
      const py =
        y +
        i * step +
        Math.sin(t * 0.33 + i) * step * 0.16 +
        Math.sin(t * 0.83) * step * 0.12;
      if (gap || !t) c.moveTo(x + t, py);
      else c.lineTo(x + t, py);
    }
    c.stroke();
  }
}
/** The sign of the first batch: a star drawn in one go. */
function handStar(
  c: Ink,
  x: number,
  y: number,
  r: number,
  width: number,
): void {
  c.lineWidth = width;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  for (let i = 0; i <= 5; i += 1) {
    const a = (i * 4 * Math.PI) / 5 - Math.PI / 2,
      q = r * (1 + 0.04 * Math.sin(i * 9));
    const px = x + Math.cos(a) * q,
      py = y + Math.sin(a) * q;
    if (i) c.lineTo(px, py);
    else c.moveTo(px, py);
  }
  c.stroke();
}

// ---- clues ----

const CLUE: Record<Shown, (m: Maker, upright: boolean) => void> = {
  note(m) {
    const map = m.picture(256, 256, (c, w, h) => {
      age(c, w, h);
      scribble(c, 26, 48, 204, 6, 30);
      c.strokeStyle = '#9b2d23';
      handStar(c, 206, 214, 22, 4);
    });
    // Folded once, half open.
    const paper: Paint = {
      color: '#ffffff',
      map,
      both: true,
      glow: '#5a4a2a',
      glowing: 0.25,
    };
    const half = () => {
      const g = new THREE.PlaneGeometry(0.21, 0.13);
      return g;
    };
    const low = half();
    const uv = low.attributes.uv!;
    for (let i = 0; i < uv.count; i += 1) uv.setY(i, uv.getY(i) * 0.5);
    const top = half();
    const uv2 = top.attributes.uv!;
    for (let i = 0; i < uv2.count; i += 1) uv2.setY(i, 0.5 + uv2.getY(i) * 0.5);
    m.add(low, paper, [0, 0.012, 0.062], [-Math.PI / 2 + 0.1, 0, 0]);
    m.add(top, paper, [0, 0.05, -0.036], [-Math.PI / 2 + 0.95, 0, 0]);
  },
  envelope(m) {
    const front = m.picture(256, 160, (c, w, h) => {
      age(c, w, h, '#e6d6ae');
      c.strokeStyle = 'rgba(90,60,20,.55)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(4, 4);
      c.lineTo(w / 2, h * 0.58);
      c.lineTo(w - 4, 4);
      c.stroke();
    });
    m.add(
      rounded(0.24, 0.012, 0.15, 0.004),
      { color: '#e6d6ae' },
      [0, 0.012, 0],
    );
    m.add(
      new THREE.PlaneGeometry(0.236, 0.146),
      { color: '#ffffff', map: front, glow: '#4a3a1a', glowing: 0.2 },
      [0, 0.019, 0],
      [-Math.PI / 2, 0, 0],
    );
    // Red wax with the star.
    m.add(
      new THREE.CylinderGeometry(0.02, 0.022, 0.008, 20),
      { color: '#8e1d1a', rough: 0.35 },
      [0, 0.023, 0.004],
    );
    m.add(
      new THREE.ExtrudeGeometry(starShape(0.011), {
        depth: 0.002,
        bevelEnabled: false,
      }),
      { color: '#b3342c', rough: 0.3 },
      [0, 0.026, 0.004],
      [-Math.PI / 2, 0, 0],
    );
  },
  tag(m) {
    const disc = new THREE.CylinderGeometry(0.058, 0.058, 0.009, 36);
    m.add(disc, BRASS, [0, 0.064, 0], [Math.PI / 2, 0, 0]);
    m.add(
      new THREE.TorusGeometry(0.055, 0.005, 8, 40),
      OLD_BRASS,
      [0, 0.064, 0.003],
    );
    m.add(
      new THREE.ExtrudeGeometry(starShape(0.036), {
        depth: 0.004,
        bevelEnabled: false,
      }),
      OLD_BRASS,
      [0, 0.06, 0.004],
    );
    m.add(new THREE.TorusGeometry(0.012, 0.0028, 8, 20), BRASS, [0, 0.13, 0]);
    m.add(
      tube(
        [
          [0, 0.14, 0],
          [0.012, 0.175, -0.004],
          [-0.004, 0.21, -0.012],
          [0.01, 0.25, -0.02],
        ],
        0.003,
      ),
      { color: '#c23b2e' },
    );
  },
  chalk(m, upright) {
    const map = m.picture(256, 256, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.strokeStyle = '#ffffff';
      handStar(c, 128, 132, 92, 13);
      c.globalCompositeOperation = 'destination-out';
      // Rough like chalk on stone.
      for (let i = 0; i < 1500; i += 1) {
        c.globalAlpha = 0.5;
        c.fillRect((i * 71.3) % w, (i * 37.9) % h, 2 + (i % 3), 2);
      }
    });
    const flat = m.keep(
      new THREE.MeshStandardMaterial({
        map,
        transparent: true,
        depthWrite: false,
        roughness: 1,
        emissive: '#ffffff',
        emissiveMap: map,
        emissiveIntensity: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = m.add(
      new THREE.PlaneGeometry(0.46, 0.46),
      flat,
      upright ? [0, 0, 0.012] : [0, 0.012, 0],
      [upright ? 0 : -Math.PI / 2, 0, 0],
    );
    mesh.castShadow = false;
    m.parts.decal = mesh;
  },
  star(m) {
    const map = m.picture(256, 256, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.strokeStyle = '#ffd98a';
      c.lineWidth = 7;
      c.beginPath();
      c.arc(128, 128, 116, 0, 7);
      c.stroke();
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(128, 128, 101, 0, 7);
      c.stroke();
      handStar(c, 128, 130, 70, 8);
    });
    const flat = m.keep(
      new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    const mesh = m.add(
      new THREE.PlaneGeometry(0.9, 0.9),
      flat,
      [0, 0.014, 0],
      [-Math.PI / 2, 0, 0],
    );
    mesh.castShadow = false;
    m.parts.decal = mesh;
  },
  book(m) {
    const spine = m.picture(64, 256, (c, w, h) => {
      c.fillStyle = '#7d1f22';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#d9b45c';
      c.fillRect(0, 22, w, 5);
      c.fillRect(0, 226, w, 5);
      // On its head, of course.
      c.save();
      c.translate(w / 2, h / 2);
      c.rotate(-Math.PI / 2);
      c.font = '700 25px Georgia, serif';
      c.textAlign = 'center';
      c.fillText('FIRST BATCH', 0, 9);
      c.restore();
      c.strokeStyle = '#d9b45c';
      handStar(c, 32, 48, 11, 2.5);
    });
    const cover: Paint = { color: '#7d1f22', rough: 0.55 };
    m.add(rounded(0.05, 0.27, 0.19, 0.006), cover, [0, 0.135, -0.03]);
    m.add(
      new THREE.BoxGeometry(0.038, 0.254, 0.186),
      { color: PAPER },
      [0, 0.135, -0.038],
    );
    m.add(
      new THREE.PlaneGeometry(0.046, 0.262),
      { color: '#ffffff', map: spine, rough: 0.5 },
      [0, 0.135, 0.0665],
    );
    m.add(
      tube(
        [
          [0.004, 0.02, 0.06],
          [0.012, -0.02, 0.075],
          [0.004, -0.06, 0.078],
        ],
        0.0035,
      ),
      { color: '#e0b24a' },
    );
  },
  chair(m) {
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
      m.add(rounded(0.045, 0.025, 0.4, 0.011), plastic, [
        x * 0.235,
        0.64,
        -0.02,
      ]);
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
  },
};

/** `upright`: a drawing on a wall or trunk instead of the floor. */
export function buildClue(show: Shown, upright = false): Thing {
  const m = new Maker();
  CLUE[show](m, upright);
  m.group.name = `mystery-${show}`;
  return m.done();
}

/** Star with a number, painted high up: seen from below. */
export function buildAnswer(digit: number): Thing {
  const m = new Maker();
  const map = m.picture(256, 256, (c, w, h) => {
    const glow = c.createRadialGradient(128, 128, 10, 128, 128, 126);
    glow.addColorStop(0, 'rgba(255,214,120,.75)');
    glow.addColorStop(1, 'rgba(255,190,80,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#fff1c4';
    handStar(c, 128, 132, 100, 9);
    c.fillStyle = '#5b2a08';
    c.strokeStyle = '#fff6dc';
    c.lineWidth = 8;
    c.font = '700 92px Georgia, serif';
    c.textAlign = 'center';
    c.strokeText(String(digit), 128, 164);
    c.fillText(String(digit), 128, 164);
  });
  const material = m.keep(
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      fog: false,
      opacity: 0,
    }),
  );
  const mesh = m.add(
    new THREE.PlaneGeometry(1.1, 1.1),
    material,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  );
  mesh.castShadow = false;
  m.parts.star = mesh;
  return m.done();
}

/** A soft four-pointed spark; drawn once and shared by all glints. */
export function glintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 60);
  g.addColorStop(0, 'rgba(255,250,225,1)');
  g.addColorStop(0.12, 'rgba(255,232,170,.55)');
  g.addColorStop(1, 'rgba(255,210,120,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  c.globalCompositeOperation = 'lighter';
  for (const turn of [0, Math.PI / 2]) {
    c.save();
    c.translate(64, 64);
    c.rotate(turn);
    c.scale(1, 0.045);
    const ray = c.createRadialGradient(0, 0, 0, 0, 0, 62);
    ray.addColorStop(0, 'rgba(255,255,240,1)');
    ray.addColorStop(1, 'rgba(255,230,160,0)');
    c.fillStyle = ray;
    c.beginPath();
    c.arc(0, 0, 62, 0, 7);
    c.fill();
    c.restore();
  }
  return new THREE.CanvasTexture(canvas);
}

// ---- the brass box ----

export const WHEELS = 4;
/** Turn of a wheel that shows this digit in the window. */
export const wheelTurn = (digit: number): number =>
  ((digit + 0.5) / 10) * Math.PI * 2;

/** Closed box with four number wheels (parts wheel0..3), a lid and what is inside. */
export function buildBox(inside: 'key' | 'letter' | 'medal'): Thing {
  const m = new Maker();
  const w = 0.42,
    h = 0.15,
    d = 0.28;
  const metal = m.picture(512, 256, (c, cw, ch) => {
    c.fillStyle = '#b98c3a';
    c.fillRect(0, 0, cw, ch);
    // Brushed, with dark spots of age.
    for (let i = 0; i < 700; i += 1) {
      c.fillStyle = i % 2 ? 'rgba(255,226,150,.06)' : 'rgba(60,36,8,.07)';
      c.fillRect((i * 97) % cw, (i * 53) % ch, 60 + ((i * 13) % 160), 1);
    }
    for (let i = 0; i < 46; i += 1) {
      c.fillStyle = `rgba(66,44,14,${0.05 + (i % 5) * 0.025})`;
      c.beginPath();
      c.arc((i * 131) % cw, (i * 89) % ch, 4 + ((i * 11) % 20), 0, 7);
      c.fill();
    }
  });
  const body: Paint = {
    color: '#ffffff',
    map: metal,
    rough: 0.36,
    metal: 0.78,
  };
  // Walls, so that one can look in.
  const t = 0.014;
  m.add(new THREE.BoxGeometry(w, t, d), body, [0, t / 2, 0]);
  m.add(new THREE.BoxGeometry(w, h, t), body, [0, h / 2, d / 2 - t / 2]);
  m.add(new THREE.BoxGeometry(w, h, t), body, [0, h / 2, -d / 2 + t / 2]);
  for (const x of [-1, 1])
    m.add(new THREE.BoxGeometry(t, h, d - t * 2), body, [
      x * (w / 2 - t / 2),
      h / 2,
      0,
    ]);
  m.add(
    new THREE.BoxGeometry(w - t * 2, 0.006, d - t * 2),
    { color: '#5a1020', rough: 0.95 },
    [0, t + 0.012, 0],
  );
  // Corners and feet.
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      m.add(rounded(0.03, h + 0.006, 0.03, 0.006), OLD_BRASS, [
        x * (w / 2 - 0.008),
        h / 2,
        z * (d / 2 - 0.008),
      ]);
      m.add(new THREE.SphereGeometry(0.017, 14, 10), OLD_BRASS, [
        x * (w / 2 - 0.03),
        -0.006,
        z * (d / 2 - 0.03),
      ]);
    }
  // Lid, turning on its back edge.
  const lid = new THREE.Group();
  lid.position.set(0, h, -d / 2);
  m.group.add(lid);
  m.parts.lid = lid;
  m.add(
    rounded(w + 0.012, 0.034, d + 0.012, 0.01),
    body,
    [0, 0.017, d / 2],
    [0, 0, 0],
    lid,
  );
  m.add(
    rounded(w * 0.8, 0.018, d * 0.74, 0.008),
    body,
    [0, 0.042, d / 2],
    [0, 0, 0],
    lid,
  );
  m.add(
    new THREE.ExtrudeGeometry(starShape(0.052), {
      depth: 0.006,
      bevelEnabled: true,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      bevelSegments: 2,
    }),
    BRASS,
    [0, 0.052, d / 2],
    [-Math.PI / 2, 0, 0],
    lid,
  );
  for (const x of [-1, 1])
    m.add(
      new THREE.CylinderGeometry(0.009, 0.009, 0.07, 12),
      OLD_BRASS,
      [x * 0.12, 0, -0.004],
      [0, 0, Math.PI / 2],
      lid,
    );
  // Lock plate with a window over the wheels.
  const front = d / 2 + 0.004;
  m.add(rounded(0.27, 0.094, 0.016, 0.006), OLD_BRASS, [0, h * 0.5, front]);
  m.add(new THREE.BoxGeometry(0.226, 0.06, 0.004), DARK, [
    0,
    h * 0.5,
    front + 0.0075,
  ]);
  for (const y of [-1, 1])
    m.add(
      new THREE.CylinderGeometry(0.0035, 0.0035, 0.226, 8),
      BRASS,
      [0, h * 0.5 + y * 0.0325, front + 0.012],
      [0, 0, Math.PI / 2],
    );
  const digits = m.picture(1280, 216, (c, cw, ch) => {
    c.fillStyle = '#e9d9ad';
    c.fillRect(0, 0, cw, ch);
    c.font = '700 128px Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < 10; i += 1) {
      const x = i * 128 + 64;
      const shade = c.createLinearGradient(x - 64, 0, x + 64, 0);
      shade.addColorStop(0, 'rgba(70,44,10,.5)');
      shade.addColorStop(0.2, 'rgba(70,44,10,0)');
      shade.addColorStop(0.8, 'rgba(70,44,10,0)');
      shade.addColorStop(1, 'rgba(70,44,10,.5)');
      c.fillStyle = shade;
      c.fillRect(x - 64, 0, 128, ch);
      c.save();
      c.translate(x, ch / 2);
      // The wheel lies on its side.
      c.rotate(Math.PI / 2);
      c.fillStyle = '#2b1a08';
      c.fillText(String(i), 0, 6);
      c.restore();
    }
  });
  const rim = m.paint(BRASS);
  const skin = m.paint({
    color: '#ffffff',
    map: digits,
    rough: 0.42,
    metal: 0.25,
  });
  for (let i = 0; i < WHEELS; i += 1) {
    const axle = new THREE.Group();
    axle.position.set((i - 1.5) * 0.054, h * 0.5, front - 0.012);
    const wheel = new THREE.Group();
    axle.add(wheel);
    m.group.add(axle);
    const drum = new THREE.CylinderGeometry(0.037, 0.037, 0.04, 60, 1, false);
    m.add(drum, [skin, rim, rim], [0, 0, 0], [0, 0, Math.PI / 2], wheel);
    for (let k = 0; k < 10; k += 1) {
      // Between two numbers, never across one.
      const a = ((k + 0.5) / 10) * Math.PI * 2;
      m.add(
        new THREE.BoxGeometry(0.041, 0.0025, 0.0025),
        rim,
        [0, Math.cos(a) * 0.037, Math.sin(a) * 0.037],
        [a, 0, 0],
        wheel,
      );
    }
    m.parts[`wheel${i}`] = wheel;
  }
  // What it kept for years.
  const treasure = new THREE.Group();
  treasure.position.set(0, 0.05, 0);
  m.group.add(treasure);
  m.parts.treasure = treasure;
  if (inside === 'key') {
    m.add(
      new THREE.TorusGeometry(0.034, 0.0085, 12, 32),
      BRASS,
      [-0.075, 0, 0],
      [Math.PI / 2, 0, 0],
      treasure,
    );
    m.add(
      new THREE.ExtrudeGeometry(starShape(0.02), {
        depth: 0.005,
        bevelEnabled: false,
      }),
      BRASS,
      [-0.075, -0.0025, 0],
      [-Math.PI / 2, 0, 0],
      treasure,
    );
    m.add(
      new THREE.CylinderGeometry(0.007, 0.007, 0.13, 14),
      BRASS,
      [0.02, 0, 0],
      [0, 0, Math.PI / 2],
      treasure,
    );
    m.add(
      new THREE.BoxGeometry(0.012, 0.007, 0.034),
      BRASS,
      [0.07, 0, 0.02],
      [0, 0, 0],
      treasure,
    );
    m.add(
      new THREE.BoxGeometry(0.01, 0.007, 0.024),
      BRASS,
      [0.05, 0, 0.016],
      [0, 0, 0],
      treasure,
    );
  } else if (inside === 'letter') {
    const letter = new Maker();
    CLUE.envelope(letter, false);
    const made = letter.done();
    m.keep(made);
    treasure.add(made.group);
  } else {
    m.add(
      new THREE.CylinderGeometry(0.05, 0.05, 0.009, 40),
      BRASS,
      [0, 0, 0.01],
      [0.25, 0, 0],
      treasure,
    );
    m.add(
      new THREE.ExtrudeGeometry(starShape(0.032), {
        depth: 0.005,
        bevelEnabled: false,
      }),
      OLD_BRASS,
      [0, 0.005, 0.01],
      [-Math.PI / 2 + 0.25, 0, 0],
      treasure,
    );
    m.add(
      new THREE.PlaneGeometry(0.03, 0.09),
      { color: '#2a5bb0', both: true },
      [0, -0.012, -0.075],
      [-Math.PI / 2, 0, 0],
      treasure,
    );
  }
  m.group.name = 'mystery-box';
  return m.done();
}

// ---- the twenty things ----

const GOLD: Paint = { color: '#e3ad3c', rough: 0.24, metal: 0.9 };
const STEEL: Paint = { color: '#b9bec6', rough: 0.3, metal: 0.85 };

const ITEM: Record<string, (m: Maker) => void> = {
  'old-id-card'(m) {
    const map = m.picture(512, 320, (c, w, h) => {
      age(c, w, h, '#e8e4d2');
      c.fillStyle = '#23407a';
      c.fillRect(0, 0, w, 62);
      c.fillStyle = '#f2ecd8';
      c.font = '700 34px Georgia, serif';
      c.fillText('STUDENT CARD', 24, 44);
      c.fillStyle = '#c9c2a8';
      c.fillRect(28, 88, 142, 178);
      // The photo has faded: only a smile is left.
      c.strokeStyle = 'rgba(110,80,50,.75)';
      c.lineWidth = 6;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(99, 176, 34, 0.35, Math.PI - 0.35);
      c.stroke();
      c.fillStyle = '#3a3630';
      c.font = '600 26px Georgia, serif';
      c.fillText('Batch: first', 196, 122);
      c.fillText('Hobby: samosas', 196, 164);
      scribble(c, 196, 206, 270, 2, 34);
    });
    m.add(
      rounded(0.2, 0.125, 0.006, 0.003),
      { color: '#d9d3bf', rough: 0.4 },
      [0, 0.0625, 0],
    );
    m.add(
      new THREE.PlaneGeometry(0.194, 0.12),
      { color: '#ffffff', map, rough: 0.35 },
      [0, 0.0625, 0.0035],
    );
    m.add(
      tube(
        [
          [-0.02, 0.122, 0],
          [-0.07, 0.17, 0.004],
          [0, 0.205, 0],
          [0.07, 0.17, -0.004],
          [0.02, 0.122, 0],
        ],
        0.004,
      ),
      { color: '#23407a' },
    );
  },
  cassette(m) {
    const label = m.picture(512, 200, (c, w, h) => {
      age(c, w, h, '#f1e7c9');
      c.fillStyle = '#d9562b';
      c.fillRect(0, 118, w, 22);
      c.fillStyle = '#e9a13a';
      c.fillRect(0, 142, w, 16);
      c.fillStyle = '#2d3a66';
      c.font = 'italic 700 44px Georgia, serif';
      c.fillText('Bus jokes, 6:40 a.m.', 28, 74);
    });
    m.add(
      rounded(0.21, 0.135, 0.022, 0.007),
      { color: '#2b2f38', rough: 0.45 },
      [0, 0.068, 0],
    );
    m.add(
      new THREE.PlaneGeometry(0.182, 0.078),
      { color: '#ffffff', map: label },
      [0, 0.083, 0.0116],
    );
    m.add(
      rounded(0.092, 0.03, 0.006, 0.003),
      { color: '#11131a', rough: 0.2 },
      [0, 0.072, 0.0118],
    );
    for (const x of [-1, 1]) {
      m.add(
        new THREE.CylinderGeometry(0.0125, 0.0125, 0.006, 24),
        { color: '#ece7da' },
        [x * 0.03, 0.072, 0.0145],
        [Math.PI / 2, 0, 0],
      );
      for (let i = 0; i < 6; i += 1)
        m.add(
          new THREE.BoxGeometry(0.003, 0.0055, 0.004),
          DARK,
          [
            x * 0.03 + Math.cos(i * 1.047) * 0.0085,
            0.072 + Math.sin(i * 1.047) * 0.0085,
            0.017,
          ],
          [0, 0, i * 1.047 - Math.PI / 2],
        );
    }
    m.add(
      rounded(0.13, 0.026, 0.028, 0.005),
      { color: '#23262e', rough: 0.5 },
      [0, 0.014, 0],
    );
  },
  'lost-usb'(m) {
    m.add(
      rounded(0.13, 0.046, 0.02, 0.008),
      { color: '#1f6f9e', rough: 0.35 },
      [-0.02, 0.026, 0],
    );
    m.add(rounded(0.05, 0.034, 0.013, 0.002), STEEL, [0.068, 0.026, 0]);
    for (const y of [-1, 1])
      m.add(new THREE.BoxGeometry(0.009, 0.007, 0.0145), DARK, [
        0.075,
        0.026 + y * 0.008,
        0,
      ]);
    const label = m.picture(256, 90, (c, w, h) => {
      c.fillStyle = '#f4eeda';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#26305c';
      c.font = 'italic 700 46px Georgia, serif';
      c.fillText('final_REAL', 14, 60);
    });
    m.add(
      new THREE.PlaneGeometry(0.092, 0.03),
      { color: '#ffffff', map: label },
      [-0.02, 0.026, 0.0105],
    );
    m.add(
      new THREE.TorusGeometry(0.014, 0.003, 8, 24),
      STEEL,
      [-0.094, 0.026, 0],
    );
    m.add(
      tube(
        [
          [-0.1, 0.03, 0],
          [-0.14, 0.06, 0.01],
          [-0.12, 0.1, 0],
          [-0.085, 0.07, -0.01],
          [-0.1, 0.03, 0],
        ],
        0.004,
      ),
      { color: '#d8402f' },
    );
  },
  'golden-samosa'(m) {
    // A plump pyramid with a crimped seam.
    const g = new THREE.SphereGeometry(0.1, 48, 32);
    const p = g.attributes.position!;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 1) {
      v.fromBufferAttribute(p, i).normalize();
      const a = Math.atan2(v.x, v.z);
      // Rounded triangle seen from above, narrow at the top.
      const tri =
        1 /
        (Math.cos(((((a + Math.PI) % 2.0944) + 2.0944) % 2.0944) - 1.0472) +
          0.32);
      const up = (v.y + 1) / 2;
      const wide =
        Math.sqrt(Math.max(0, 1 - v.y * v.y)) * tri * (1.14 - up * 0.62);
      p.setXYZ(
        i,
        Math.sin(a) * wide * 0.1,
        Math.pow(up, 0.82) * 0.155,
        Math.cos(a) * wide * 0.1,
      );
    }
    g.computeVertexNormals();
    m.add(g, GOLD);
    for (let i = 0; i < 12; i += 1) {
      const t = i / 11;
      m.add(new THREE.SphereGeometry(0.0105 - t * 0.003, 10, 8), GOLD, [
        0,
        0.02 + t * 0.125,
        0.093 * (1 - t) + 0.008,
      ]);
    }
    m.add(
      new THREE.CylinderGeometry(0.13, 0.095, 0.014, 40),
      { color: '#f1eee6', rough: 0.25 },
      [0, -0.006, 0],
    );
  },
  'chess-king'(m) {
    const black: Paint = { color: '#2a1a12', rough: 0.28 };
    m.add(
      lathe(
        [
          [0, 0],
          [0.052, 0],
          [0.054, 0.012],
          [0.046, 0.022],
          [0.048, 0.03],
          [0.03, 0.044],
          [0.021, 0.09],
          [0.018, 0.13],
          [0.03, 0.142],
          [0.031, 0.15],
          [0.02, 0.156],
          [0.026, 0.19],
          [0.032, 0.205],
          [0.026, 0.213],
          [0.008, 0.222],
          [0, 0.224],
        ],
        40,
      ),
      black,
    );
    m.add(rounded(0.009, 0.038, 0.009, 0.002), black, [0, 0.24, 0]);
    m.add(rounded(0.028, 0.009, 0.009, 0.002), black, [0, 0.245, 0]);
    m.add(
      new THREE.TorusGeometry(0.0305, 0.0022, 8, 40),
      GOLD,
      [0, 0.146, 0],
      [Math.PI / 2, 0, 0],
    );
  },
  'brass-whistle'(m) {
    m.add(
      new THREE.CylinderGeometry(0.044, 0.044, 0.04, 40),
      BRASS,
      [0, 0.05, 0],
      [Math.PI / 2, 0, 0],
    );
    m.add(rounded(0.1, 0.03, 0.04, 0.006), BRASS, [0.066, 0.079, 0]);
    m.add(new THREE.BoxGeometry(0.018, 0.012, 0.034), DARK, [0.036, 0.093, 0]);
    m.add(
      new THREE.TorusGeometry(0.012, 0.003, 8, 20),
      STEEL,
      [-0.052, 0.062, 0],
    );
    m.add(
      tube(
        [
          [-0.064, 0.062, 0],
          [-0.12, 0.03, 0.03],
          [-0.08, 0.008, 0.09],
          [0.03, 0.006, 0.08],
          [0.09, 0.008, 0.04],
        ],
        0.005,
        40,
      ),
      { color: '#1d7a4c' },
    );
  },
  'exam-pen'(m) {
    const blue: Paint = { color: '#1d3f9e', rough: 0.25 };
    const lie: [number, number, number] = [0, 0, Math.PI / 2 - 0.12];
    const pen = new THREE.Group();
    pen.rotation.set(...lie);
    pen.position.y = 0.03;
    m.group.add(pen);
    m.add(
      new THREE.CylinderGeometry(0.0125, 0.0125, 0.17, 24),
      blue,
      [0, 0, 0],
      [0, 0, 0],
      pen,
    );
    m.add(
      new THREE.CylinderGeometry(0.0145, 0.0135, 0.07, 24),
      { color: '#14183a', rough: 0.2 },
      [0, 0.075, 0],
      [0, 0, 0],
      pen,
    );
    m.add(
      new THREE.CylinderGeometry(0.0125, 0.003, 0.03, 20),
      GOLD,
      [0, -0.1, 0],
      [0, 0, 0],
      pen,
    );
    m.add(
      rounded(0.005, 0.06, 0.004, 0.0015),
      GOLD,
      [0, 0.075, 0.0165],
      [0, 0, 0],
      pen,
    );
    m.add(
      new THREE.TorusGeometry(0.0142, 0.0022, 8, 24),
      GOLD,
      [0, 0.04, 0],
      [Math.PI / 2, 0, 0],
      pen,
    );
    m.add(
      rounded(0.026, 0.02, 0.026, 0.004),
      { color: '#c23b2e' },
      [0, 0.118, 0],
      [0, 0, 0],
      pen,
    );
  },
  'bus-ticket'(m) {
    const map = m.picture(512, 240, (c, w, h) => {
      age(c, w, h, '#f3d9a0');
      c.strokeStyle = '#8c2f1c';
      c.lineWidth = 6;
      c.strokeRect(14, 14, w - 28, h - 28);
      c.setLineDash([10, 10]);
      c.beginPath();
      c.moveTo(372, 14);
      c.lineTo(372, h - 14);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = '#8c2f1c';
      c.font = '700 52px Georgia, serif';
      c.fillText('ONE WAY', 44, 92);
      c.font = '600 27px Georgia, serif';
      c.fillText('to: the campus', 46, 136);
      c.fillText('seat: wrong bus', 46, 174);
      c.font = '700 60px Georgia, serif';
      c.fillText('No.1', 384, 136);
    });
    const g = new THREE.PlaneGeometry(0.22, 0.103, 16, 1);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i += 1)
      p.setZ(i, Math.sin(p.getX(i) * 22) * 0.008 + 0.012);
    g.computeVertexNormals();
    m.add(
      g,
      { color: '#ffffff', map, both: true, glow: '#4a3510', glowing: 0.2 },
      [0, 0.004, 0],
      [-Math.PI / 2, 0, 0],
    );
  },
  shuttle(m) {
    m.add(
      new THREE.SphereGeometry(0.03, 28, 16, 0, 7, Math.PI / 2, Math.PI / 2),
      { color: '#fbf6ea', rough: 0.5 },
      [0, 0.034, 0],
    );
    m.add(
      new THREE.CylinderGeometry(0.0305, 0.0305, 0.012, 28),
      { color: '#b3261f' },
      [0, 0.04, 0],
    );
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const s = new THREE.Shape();
      s.moveTo(-0.003, 0);
      s.lineTo(-0.016, 0.085);
      s.quadraticCurveTo(-0.011, 0.128, 0, 0.13);
      s.quadraticCurveTo(0.011, 0.128, 0.016, 0.085);
      s.lineTo(0.003, 0);
      const f = m.add(
        new THREE.ShapeGeometry(s, 6),
        { ...GOLD, both: true, rough: 0.4 },
        [Math.sin(a) * 0.024, 0.044, Math.cos(a) * 0.024],
      );
      f.rotation.set(0.36, a, 0.1, 'YXZ');
    }
    for (const [y, r] of [
      [0.085, 0.041],
      [0.115, 0.053],
    ] as const)
      m.add(
        new THREE.TorusGeometry(r, 0.0016, 6, 40),
        { color: '#fff3cf' },
        [0, y, 0],
        [Math.PI / 2, 0, 0],
      );
  },
  'tea-glass'(m) {
    const glass = m.keep(
      new THREE.MeshPhysicalMaterial({
        color: '#eaf6f4',
        roughness: 0.06,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
        clearcoat: 1,
      }),
    );
    m.add(
      lathe(
        [
          [0.034, 0],
          [0.036, 0.004],
          [0.034, 0.05],
          [0.046, 0.13],
        ],
        36,
      ),
      glass,
    );
    m.add(
      new THREE.CylinderGeometry(0.034, 0.034, 0.01, 32),
      glass,
      [0, 0.005, 0],
    );
    m.add(
      new THREE.CylinderGeometry(0.0375, 0.0325, 0.072, 32),
      { color: '#b9733a', rough: 0.35 },
      [0, 0.048, 0],
    );
    m.add(
      new THREE.CylinderGeometry(0.0378, 0.0378, 0.004, 32),
      { color: '#e0b184', rough: 0.6 },
      [0, 0.085, 0],
    );
    const bill = m.picture(256, 128, (c, w, h) => {
      age(c, w, h);
      c.fillStyle = '#a32018';
      c.font = 'italic 700 40px Georgia, serif';
      c.fillText('Rs 70', 24, 54);
      c.font = 'italic 600 30px Georgia, serif';
      c.fillText('tomorrow!', 24, 98);
    });
    m.add(
      new THREE.PlaneGeometry(0.12, 0.06),
      { color: '#ffffff', map: bill, both: true },
      [0.03, 0.003, 0.066],
      [-Math.PI / 2, 0, 0.3],
    );
  },
  'circuit-heart'(m) {
    const heart = (r: number) => {
      const s = new THREE.Shape();
      s.moveTo(0, -r);
      s.bezierCurveTo(-r * 1.6, r * 0.1, -r * 0.8, r * 1.25, 0, r * 0.5);
      s.bezierCurveTo(r * 0.8, r * 1.25, r * 1.6, r * 0.1, 0, -r);
      return s;
    };
    m.add(
      new THREE.ExtrudeGeometry(heart(0.09), {
        depth: 0.008,
        bevelEnabled: false,
        curveSegments: 20,
      }),
      { color: '#12693f', rough: 0.4 },
      [0, 0.095, 0],
    );
    const beat = m.add(
      new THREE.ExtrudeGeometry(heart(0.028), {
        depth: 0.012,
        bevelEnabled: true,
        bevelSize: 0.004,
        bevelThickness: 0.004,
        bevelSegments: 3,
      }),
      { color: '#ff3b3b', glow: '#ff1a1a', glowing: 1.4, rough: 0.25 },
      [0, 0.105, 0.01],
    );
    m.parts.beat = beat;
    for (let i = 0; i < 7; i += 1) {
      const a = 0.5 + i * 0.85;
      const x = Math.cos(a) * 0.052,
        y = 0.108 + Math.sin(a) * 0.04;
      m.add(
        new THREE.BoxGeometry(0.018, 0.008, 0.007),
        i % 2 ? DARK : STEEL,
        [x, y, 0.012],
        [0, 0, a],
      );
      m.add(
        new THREE.CylinderGeometry(0.0014, 0.0014, 0.03, 6),
        GOLD,
        [x * 0.7, 0.108 + (y - 0.108) * 0.7, 0.009],
        [0, 0, a + Math.PI / 2],
      );
    }
  },
  'paper-boat'(m) {
    const map = m.picture(256, 256, (c, w, h) => {
      c.fillStyle = '#f7f3e6';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#a9bfe0';
      c.lineWidth = 2;
      for (let y = 20; y < h; y += 22) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
      }
      c.fillStyle = '#c8231b';
      c.font = 'italic 700 56px Georgia, serif';
      c.fillText('2/10', 76, 146);
    });
    const paper: Paint = {
      color: '#ffffff',
      map,
      both: true,
      flat: true,
      glow: '#3c3a30',
      glowing: 0.3,
    };
    const face = (pts: number[], uv: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      m.add(g, paper);
    };
    for (const z of [-1, 1]) {
      // Hull side: keel in the middle, bow and stern up.
      face(
        [
          -0.08,
          0,
          0,
          0.08,
          0,
          0,
          0.15,
          0.085,
          0,
          -0.08,
          0,
          0,
          0.15,
          0.085,
          0,
          0.06,
          0.062,
          z * 0.05,
          -0.08,
          0,
          0,
          0.06,
          0.062,
          z * 0.05,
          -0.06,
          0.062,
          z * 0.05,
          -0.08,
          0,
          0,
          -0.06,
          0.062,
          z * 0.05,
          -0.15,
          0.085,
          0,
        ],
        [
          0.25, 0, 0.75, 0, 1, 0.5, 0.25, 0, 1, 0.5, 0.7, 0.4, 0.25, 0, 0.7,
          0.4, 0.3, 0.4, 0.25, 0, 0.3, 0.4, 0, 0.5,
        ],
      );
      face(
        [-0.058, 0.04, z * 0.028, 0.058, 0.04, z * 0.028, 0, 0.165, 0],
        [0.2, 0.3, 0.8, 0.3, 0.5, 1],
      );
    }
  },
  'yellow-umbrella'(m) {
    const yellow: Paint = { color: '#f6c51f', rough: 0.5, both: true };
    const dome = new THREE.SphereGeometry(
      0.17,
      48,
      14,
      0,
      Math.PI * 2,
      0,
      1.15,
    );
    const p = dome.attributes.position!;
    for (let i = 0; i < p.count; i += 1) {
      const a = Math.atan2(p.getZ(i), p.getX(i)),
        far = Math.hypot(p.getX(i), p.getZ(i)) / 0.17;
      p.setY(
        i,
        p.getY(i) * 0.75 + 0.02 * far * far * Math.abs(Math.cos(a * 4)),
      );
    }
    dome.computeVertexNormals();
    m.add(dome, yellow, [0, 0.14, 0]);
    m.add(
      new THREE.CylinderGeometry(0.0045, 0.0045, 0.27, 10),
      STEEL,
      [0, 0.145, 0],
    );
    m.add(new THREE.ConeGeometry(0.006, 0.026, 10), DARK, [0, 0.283, 0]);
    m.add(
      tube(
        [
          [0, 0.02, 0],
          [0, 0.004, 0],
          [0.012, -0.004, 0],
          [0.027, 0.002, 0],
          [0.029, 0.016, 0],
        ],
        0.0065,
      ),
      { color: '#8a4b20', rough: 0.4 },
    );
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      m.add(new THREE.SphereGeometry(0.005, 8, 6), DARK, [
        Math.cos(a) * 0.154,
        0.21,
        Math.sin(a) * 0.154,
      ]);
    }
  },
  'green-frog'(m) {
    const clay: Paint = { color: '#5c9a3c', rough: 0.42 };
    const belly: Paint = { color: '#d5dd9a', rough: 0.5 };
    const blob = (
      r: number,
      at: [number, number, number],
      scale: [number, number, number],
      paint: Paint,
    ) => {
      const s = m.add(new THREE.SphereGeometry(r, 28, 20), paint, at);
      s.scale.set(...scale);
    };
    blob(0.075, [0, 0.062, 0], [1, 0.82, 1.05], clay);
    blob(0.06, [0, 0.052, 0.026], [0.92, 0.72, 0.98], belly);
    blob(0.058, [0, 0.112, 0.036], [1.12, 0.72, 0.95], clay);
    for (const x of [-1, 1]) {
      blob(0.021, [x * 0.034, 0.151, 0.042], [1, 1, 1], clay);
      blob(0.016, [x * 0.036, 0.154, 0.051], [1, 1, 1], {
        color: '#f7f4e4',
        rough: 0.2,
      });
      blob(0.008, [x * 0.037, 0.155, 0.064], [1, 1, 1], DARK);
      blob(0.036, [x * 0.07, 0.036, -0.01], [0.75, 0.92, 1.25], clay);
      blob(0.017, [x * 0.052, 0.012, 0.075], [1.35, 0.5, 1.5], clay);
    }
    m.add(
      new THREE.TorusGeometry(0.035, 0.0026, 6, 24, 2.2),
      DARK,
      [0, 0.128, 0.077],
      [0.5, 0, Math.PI + 0.47],
    );
    // Professor.
    for (const x of [-1, 1])
      m.add(new THREE.TorusGeometry(0.0185, 0.0022, 6, 28), GOLD, [
        x * 0.036,
        0.154,
        0.067,
      ]);
    m.add(
      new THREE.CylinderGeometry(0.0018, 0.0018, 0.034, 6),
      GOLD,
      [0, 0.157, 0.068],
      [0, 0, Math.PI / 2],
    );
  },
  torch(m) {
    const body = new THREE.Group();
    body.rotation.set(0, 0, Math.PI / 2);
    body.position.y = 0.034;
    m.group.add(body);
    m.add(
      new THREE.CylinderGeometry(0.021, 0.021, 0.15, 28),
      STEEL,
      [0, 0.02, 0],
      [0, 0, 0],
      body,
    );
    for (let i = 0; i < 7; i += 1)
      m.add(
        new THREE.TorusGeometry(0.0212, 0.0016, 6, 28),
        DARK,
        [0, -0.03 + i * 0.012, 0],
        [Math.PI / 2, 0, 0],
        body,
      );
    m.add(
      lathe(
        [
          [0.021, 0],
          [0.033, 0.03],
          [0.034, 0.05],
          [0.03, 0.052],
        ],
        32,
      ),
      STEEL,
      [0, -0.095 - 0.012, 0],
      [Math.PI, 0, 0],
      body,
    ).position.y = -0.052;
    m.add(
      new THREE.CylinderGeometry(0.03, 0.03, 0.004, 32),
      { color: '#fff4cf', glow: '#ffdf90', glowing: 2.4 },
      [0, -0.1, 0],
      [0, 0, 0],
      body,
    );
    m.add(
      rounded(0.012, 0.022, 0.01, 0.003),
      { color: '#c4352a' },
      [0, 0.03, 0.021],
      [0, 0, 0],
      body,
    );
  },
  'star-map'(m) {
    const map = m.picture(512, 384, (c, w, h) => {
      c.fillStyle = '#17224f';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#e8edff';
      for (let i = 0; i < 90; i += 1) {
        c.globalAlpha = 0.35 + (i % 5) * 0.12;
        c.beginPath();
        c.arc((i * 151) % w, (i * 97) % h, 1 + (i % 3) * 0.9, 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
      const dots = [
        [90, 90],
        [170, 60],
        [240, 120],
        [330, 96],
        [400, 170],
        [330, 240],
        [216, 262],
        [130, 214],
      ] as const;
      c.strokeStyle = '#9fb4ff';
      c.lineWidth = 2;
      c.beginPath();
      dots.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.stroke();
      c.fillStyle = '#ffe08a';
      dots.forEach(([x, y]) => {
        c.beginPath();
        c.arc(x, y, 6, 0, 7);
        c.fill();
      });
      c.font = 'italic 600 26px Georgia, serif';
      c.fillText('Deadline', 412, 164);
      c.fillText('Chai', 178, 50);
      c.fillText('Bus', 142, 246);
      c.strokeStyle = '#ffe08a';
      c.lineWidth = 5;
      c.strokeRect(12, 12, w - 24, h - 24);
    });
    m.add(
      new THREE.PlaneGeometry(0.27, 0.2),
      { color: '#ffffff', map, both: true, glow: '#2a356c', glowing: 0.6 },
      [0, 0.016, 0],
      [-Math.PI / 2, 0, 0],
    );
    for (const x of [-1, 1])
      m.add(
        new THREE.CylinderGeometry(0.014, 0.014, 0.205, 18),
        { color: '#e6dcc0' },
        [x * 0.142, 0.016, 0],
        [Math.PI / 2, 0, 0],
      );
  },
  'moon-lamp'(m) {
    const map = m.picture(512, 256, (c, w, h) => {
      c.fillStyle = '#fff3cf';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i += 1) {
        c.fillStyle = 'rgba(180,140,80,.16)';
        c.beginPath();
        c.arc(
          (i * 137) % w,
          24 + ((i * 71) % (h - 48)),
          8 + ((i * 13) % 26),
          0,
          7,
        );
        c.fill();
      }
      c.fillStyle = 'rgba(70,60,110,.4)';
      c.font = 'italic 24px Georgia, serif';
      for (let i = 0; i < 6; i += 1)
        c.fillText('dy/dx = 2x', (i * 173) % 420, 50 + i * 34);
    });
    m.add(
      new THREE.SphereGeometry(0.085, 40, 28),
      m.keep(
        new THREE.MeshStandardMaterial({
          map,
          emissive: '#ffd98c',
          emissiveMap: map,
          emissiveIntensity: 1.25,
          roughness: 0.9,
        }),
      ),
      [0, 0.115, 0],
    );
    m.add(
      new THREE.CylinderGeometry(0.045, 0.055, 0.022, 30),
      { color: '#6b4426', rough: 0.5 },
      [0, 0.012, 0],
    );
    for (let i = 0; i < 3; i += 1) {
      const a = i * 2.094;
      m.add(
        new THREE.CylinderGeometry(0.003, 0.003, 0.05, 6),
        OLD_BRASS,
        [Math.cos(a) * 0.036, 0.036, Math.sin(a) * 0.036],
        [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4],
      );
    }
  },
  'lost-glove'(m) {
    const wool: Paint = { color: '#b5322e', rough: 1 };
    const finger = (
      x: number,
      y: number,
      long: number,
      r: number,
      turn: number,
    ) =>
      m.add(
        new THREE.CapsuleGeometry(r, long, 6, 14),
        wool,
        [x, 0.022, y],
        [-Math.PI / 2, 0, turn],
      );
    const palm = m.add(
      new THREE.SphereGeometry(0.052, 24, 18),
      wool,
      [0, 0.02, 0.012],
    );
    palm.scale.set(1, 0.42, 1.12);
    finger(-0.036, -0.062, 0.042, 0.0125, 0.14);
    finger(-0.012, -0.072, 0.054, 0.0132, 0.04);
    finger(0.013, -0.071, 0.052, 0.0132, -0.04);
    finger(0.036, -0.06, 0.036, 0.0118, -0.16);
    finger(0.062, -0.005, 0.034, 0.0135, -0.85);
    const cuff = m.add(
      new THREE.CylinderGeometry(0.041, 0.044, 0.05, 26),
      { color: '#f0e6d2', rough: 1 },
      [0, 0.021, 0.082],
      [Math.PI / 2, 0, 0],
    );
    cuff.scale.set(1, 1, 0.5);
    for (let i = 0; i < 3; i += 1)
      m.add(
        rounded(0.05, 0.004, 0.006, 0.002),
        { color: '#f0e6d2', rough: 1 },
        [0, 0.0425, -0.008 + i * 0.016],
      );
  },
  'fog-bell'(m) {
    m.add(
      new THREE.SphereGeometry(0.062, 36, 18, 0, 7, 0, Math.PI / 2),
      { color: '#d5dade', rough: 0.16, metal: 0.95 },
      [0, 0.04, 0],
    );
    m.add(
      new THREE.TorusGeometry(0.062, 0.004, 8, 44),
      STEEL,
      [0, 0.04, 0],
      [Math.PI / 2, 0, 0],
    );
    m.add(
      new THREE.CylinderGeometry(0.05, 0.05, 0.014, 30),
      DARK,
      [0, 0.032, 0],
    );
    m.add(new THREE.SphereGeometry(0.007, 12, 10), STEEL, [0, 0.105, 0]);
    m.add(
      rounded(0.05, 0.008, 0.015, 0.004),
      STEEL,
      [0.07, 0.034, 0.016],
      [0, 0.4, 0],
    );
    m.add(new THREE.SphereGeometry(0.01, 12, 10), DARK, [0.094, 0.036, 0.006]);
    m.add(
      new THREE.TorusGeometry(0.018, 0.006, 8, 24),
      STEEL,
      [0, 0.014, 0],
      [0, 0, 0],
    );
  },
  'first-picture'(m) {
    const map = m.picture(512, 400, (c, w, h) => {
      c.fillStyle = '#f7f4ea';
      c.fillRect(0, 0, w, h);
      const sky = c.createLinearGradient(0, 24, 0, 320);
      sky.addColorStop(0, '#cfd3d4');
      sky.addColorStop(1, '#a9aeb0');
      c.fillStyle = sky;
      c.fillRect(24, 24, w - 48, 290);
      // Everybody is in it. Nobody can be seen.
      for (let i = 0; i < 11; i += 1) {
        const x = 64 + i * 38,
          y = 176 + ((i * 29) % 26);
        c.fillStyle = `rgba(96,102,108,${0.16 + (i % 4) * 0.05})`;
        c.beginPath();
        c.arc(x, y, 14, 0, 7);
        c.fill();
        c.beginPath();
        c.roundRect(x - 19, y + 15, 38, 110, 14);
        c.fill();
      }
      const fog = c.createLinearGradient(0, 150, 0, 314);
      fog.addColorStop(0, 'rgba(214,218,219,0)');
      fog.addColorStop(1, 'rgba(214,218,219,.9)');
      c.fillStyle = fog;
      c.fillRect(24, 150, w - 48, 164);
      c.fillStyle = '#39405f';
      c.font = 'italic 600 30px Georgia, serif';
      c.fillText('We were here. Trust us.', 92, 362);
    });
    m.add(
      rounded(0.25, 0.195, 0.005, 0.002),
      { color: '#f0ebdc' },
      [0, 0.01, 0],
      [-Math.PI / 2, 0, 0],
    );
    m.add(
      new THREE.PlaneGeometry(0.247, 0.192),
      { color: '#ffffff', map, rough: 0.35 },
      [0, 0.0135, 0],
      [-Math.PI / 2, 0, 0],
    );
  },
};

export const ITEM_MODELS = Object.keys(ITEM);

export function buildItem(id: string): Thing {
  const make = ITEM[id];
  if (!make) throw new Error(`No model for "${id}"`);
  const m = new Maker();
  make(m);
  m.group.name = `mystery-item-${id}`;
  return m.done();
}

/** Things that lie flat turn to face the viewer on the shelf. */
export const LIES_FLAT = new Set([
  'bus-ticket',
  'star-map',
  'first-picture',
  'lost-glove',
]);

// ---- sky lanterns of the last evening ----

/** Many paper lanterns in one draw call each for paper and flame. */
export function buildLanterns(count: number): {
  group: THREE.Group;
  rise: (seconds: number, x: number, y: number, z: number) => void;
  dispose: () => void;
} {
  const paper = lathe(
    [
      [0.2, 0],
      [0.24, 0.1],
      [0.3, 0.34],
      [0.29, 0.52],
      [0.2, 0.64],
      [0, 0.68],
    ],
    14,
  );
  const material = new THREE.MeshBasicMaterial({
    color: '#ffb45e',
    side: THREE.DoubleSide,
    fog: false,
    vertexColors: true,
  });
  const glow: number[] = [];
  const p = paper.attributes.position!;
  for (let i = 0; i < p.count; i += 1) {
    const t = 1.5 - p.getY(i) * 1.4;
    glow.push(1 * t, 0.86 * t * t, 0.6 * t * t * t);
  }
  paper.setAttribute('color', new THREE.Float32BufferAttribute(glow, 3));
  const mesh = new THREE.InstancedMesh(paper, material, count);
  mesh.frustumCulled = false;
  mesh.name = 'mystery-lanterns';
  const group = new THREE.Group();
  group.add(mesh);
  const at = new THREE.Object3D();
  const spot = (i: number, k: number) => {
    const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  return {
    group,
    rise(seconds, x, y, z) {
      for (let i = 0; i < count; i += 1) {
        const wait = spot(i, 1) * 26,
          t = Math.max(0, seconds - wait),
          angle = spot(i, 2) * Math.PI * 2,
          far = 7 + spot(i, 3) * 34;
        at.position.set(
          x + Math.cos(angle) * far + Math.sin(t * 0.32 + i) * 0.9 + t * 0.22,
          y + t * (0.62 + spot(i, 4) * 0.45),
          z + Math.sin(angle) * far + Math.cos(t * 0.27 + i * 2) * 0.9,
        );
        at.rotation.set(
          Math.sin(t * 0.8 + i) * 0.07,
          i,
          Math.cos(t * 0.7 + i) * 0.07,
        );
        at.scale.setScalar(
          t > 0 ? Math.min(1, t) * (1 + spot(i, 5) * 0.5) : 0.0001,
        );
        at.updateMatrix();
        mesh.setMatrixAt(i, at.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      paper.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
