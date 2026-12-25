import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  FrontSide,
} from 'three';
import type { FilmSet } from '../scene/set';
import { clamp, smooth } from '../scene/set';
import type { ExamDay, Fact } from './data';

// The book of the night: six pages with one big sentence each. The marker makes
// it gold, a page bends when it is turned. Origin: the fold, on the table.

export const PAGE = { w: 0.172, h: 0.236 };
/** Height of the pages above the table. */
export const TOP = 0.022;
const PX = 768,
  PY = Math.round((PX * PAGE.h) / PAGE.w);
const PRINT = '"Cambria", "Georgia", "Times New Roman", serif';
const BIG = 57;
/** Rows of the big sentence in pixels of the page. */
interface Row {
  text: string;
  x: number;
  y: number;
  w: number;
}

/** Where the big sentence stands: rows from left to right. */
export function rowsOf(
  line: string,
  width: (t: string) => number,
  room = PX - 150,
): Row[] {
  const rows: Row[] = [];
  let text = '';
  const add = () =>
    rows.push({ text, x: 76, y: 318 + rows.length * 84, w: width(text) });
  for (const w of line.split(' ')) {
    const longer = text ? `${text} ${w}` : w;
    if (text && width(longer) > room) {
      add();
      text = w;
    } else text = longer;
  }
  add();
  return rows;
}

interface Page {
  fact: Fact;
  rows: Row[];
  canvas: HTMLCanvasElement | undefined;
  texture: CanvasTexture | null;
}

export class Book {
  readonly group = new Group();
  /** The left page of the two that lie open. */
  open = 0;
  /** 0..1 of the page that is being turned. */
  turn = 0;
  /** Marked share of each sentence, 0..1. */
  readonly marked: number[];
  private readonly pages: Page[];
  private readonly lies: [Mesh, Mesh];
  private readonly leaf: PlaneGeometry;
  private readonly leaves: [Mesh, Mesh];
  private readonly gold: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  private readonly dot: Mesh<PlaneGeometry, MeshBasicMaterial>;
  /** Letters swim before tired eyes: 0..1. */
  readonly swim = { value: 0 };
  private readonly clock = { value: 0 };

  constructor(
    private readonly set: FilmSet,
    day: ExamDay,
  ) {
    const { group } = this;
    group.name = 'book';
    this.marked = day.facts.map(() => 0);
    this.pages = day.facts.map((fact, i) => this.print(fact, day.subject, i));
    const cover = set.own(
      new MeshStandardMaterial({ color: '#7d2b26', roughness: 0.55 }),
    );
    const block = set.own(
      new MeshStandardMaterial({ color: '#e9e2cf', roughness: 0.95 }),
    );
    for (const s of [-1, 1]) {
      const board = new Mesh(
        set.own(new BoxGeometry(PAGE.w + 0.008, 0.004, PAGE.h + 0.01)),
        cover,
      );
      board.position.set(s * (PAGE.w / 2 + 0.003), 0.002, 0);
      const pile = new Mesh(
        set.own(new BoxGeometry(PAGE.w - 0.004, 0.015, PAGE.h - 0.004)),
        block,
      );
      pile.position.set(s * (PAGE.w / 2), 0.0115, 0);
      board.castShadow = pile.castShadow = true;
      board.receiveShadow = pile.receiveShadow = true;
      group.add(board, pile);
    }
    const flat = (side: number) => {
      const g = set.own(new PlaneGeometry(PAGE.w, PAGE.h, 14, 1));
      g.rotateX(-Math.PI / 2).translate((side * PAGE.w) / 2, 0, 0);
      const at = g.getAttribute('position');
      for (let i = 0; i < at.count; i += 1) {
        const k = 1 - Math.abs(at.getX(i)) / PAGE.w; // 1 at the fold
        at.setY(i, TOP - 0.0022 * k ** 9 + 0.0025 * Math.sin(k * 3));
      }
      g.computeVertexNormals();
      const m = new Mesh(g, this.paper(FrontSide));
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    this.lies = [flat(-1), flat(1)];
    this.leaf = set.own(new PlaneGeometry(PAGE.w, PAGE.h, 20, 1));
    this.leaf.rotateX(-Math.PI / 2);
    this.leaves = [
      new Mesh(this.leaf, this.paper(FrontSide)),
      new Mesh(this.leaf, this.paper(BackSide)),
    ];
    for (const m of this.leaves) {
      m.visible = false;
      m.castShadow = true;
      m.frustumCulled = false;
      group.add(m);
    }
    const ink = set.own(
      new MeshBasicMaterial({
        color: '#ffd21f',
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    );
    for (let i = 0; i < 6; i += 1) {
      const m = new Mesh(
        set.own(new PlaneGeometry(1, 0.015).translate(0.5, 0, 0)),
        ink,
      );
      m.geometry.rotateX(-Math.PI / 2);
      m.visible = false;
      this.gold.push(m);
      group.add(m);
    }
    this.dot = new Mesh(
      set.own(new PlaneGeometry(0.019, 0.019).rotateX(-Math.PI / 2)),
      set.own(
        new MeshBasicMaterial({
          color: '#ff9d1c',
          transparent: true,
          depthWrite: false,
          map: roundTexture(set),
        }),
      ),
    );
    group.add(this.dot);
    this.show();
  }

  private paper(side: typeof FrontSide | typeof BackSide) {
    const m = this.set.own(
      new MeshStandardMaterial({
        roughness: 0.93,
        side,
        emissive: '#ffe2b0',
        emissiveIntensity: 0.42,
      }),
    );
    m.onBeforeCompile = (s) => {
      s.uniforms.uSwim = this.swim;
      s.uniforms.uClock = this.clock;
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uSwim, uClock;',
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec2 wet = vMapUv + uSwim * vec2(
              0.014 * sin(vMapUv.y * 21.0 + uClock * 2.1) + 0.006 * sin(vMapUv.y * 57.0 - uClock * 3.0),
              0.011 * sin(vMapUv.x * 17.0 + uClock * 1.7));
            vec4 ink = texture2D(map, wet);
            diffuseColor *= ink;
          #endif`,
        )
        // The light of the lamp lies on paper and letters alike.
        .replace(
          '#include <emissivemap_fragment>',
          `#ifdef USE_MAP
            totalEmissiveRadiance *= ink.rgb * ink.rgb;
          #endif`,
        );
    };
    return m;
  }

  private print(fact: Fact, subject: string, i: number): Page {
    if (!this.set.drawn) {
      const rows = rowsOf(fact.line, (t) => t.length * BIG * 0.46);
      return { fact, rows, canvas: undefined, texture: null };
    }
    const canvas = document.createElement('canvas');
    canvas.width = PX;
    canvas.height = PY;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#f7f1e1';
    g.fillRect(0, 0, PX, PY);
    g.fillStyle = '#8a7d66';
    g.font = `26px ${PRINT}`;
    g.fillText(subject, 76, 70);
    g.textAlign = 'right';
    g.fillText(String(112 + i), PX - 60, 70);
    g.textAlign = 'left';
    g.fillRect(76, 86, PX - 136, 1.5);
    g.fillStyle = '#7d2b26';
    g.font = `700 64px ${PRINT}`;
    g.fillText(fact.title, 76, 172);
    // Small print that nobody has ever read.
    const small = (y: number, n: number, seed: number) => {
      g.fillStyle = '#5d5546';
      for (let k = 0; k < n; k += 1) {
        let x = 76;
        const end = PX - 64 - (k === n - 1 ? 240 : 0);
        let s = seed + k * 7;
        while (x < end) {
          s = (s * 16807 + 11) % 2147483647;
          const w = 14 + (s % 46);
          g.globalAlpha = 0.5;
          g.fillRect(x, y + k * 25, Math.min(w, end - x), 7);
          x += w + 9;
        }
      }
      g.globalAlpha = 1;
    };
    small(206, 2, 5 + i);
    g.font = `600 ${BIG}px ${PRINT}`;
    const rows = rowsOf(fact.line, (t) => g.measureText(t).width);
    g.fillStyle = '#17130c';
    for (const r of rows) g.fillText(r.text, r.x, r.y);
    const below = rows.at(-1)!.y + 52;
    small(below, 5, 91 + i * 3);
    sketch(g, i, below + 160);
    small(PY - 118, 3, 401 + i);
    const texture = this.set.own(new CanvasTexture(canvas));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return { fact, rows, canvas, texture };
  }

  /** Puts the right pages on the right places. */
  private show() {
    const skin = (m: Mesh, page: Page | undefined) => {
      const mat = m.material as MeshStandardMaterial;
      const map = page?.texture ?? null;
      if (mat.map !== map) {
        if (!mat.map !== !map) mat.needsUpdate = true;
        mat.map = map;
      }
    };
    const { open, pages } = this;
    const turning = this.turn > 0.001;
    skin(this.lies[0], pages[open]);
    skin(this.lies[1], pages[turning ? open + 3 : open + 1] ?? pages[open + 1]);
    skin(this.leaves[0], pages[open + 1]);
    skin(this.leaves[1], pages[open + 2]);
    for (const m of this.leaves) m.visible = turning;
    // The back of the leaf is seen from behind: its picture runs the other way.
    const back = pages[open + 2]?.texture;
    const face = pages[open + 1]?.texture;
    if (back) {
      back.repeat.x = turning ? -1 : 1;
      back.offset.x = turning ? 1 : 0;
    }
    if (face) {
      face.repeat.x = 1;
      face.offset.x = 0;
    }
  }

  get done(): boolean {
    return this.marked[this.open]! >= 1 && this.marked[this.open + 1]! >= 1;
  }
  get last(): boolean {
    return this.open + 2 >= this.pages.length;
  }
  /** The sentence that comes next on the open pages. */
  get now(): number {
    return this.marked[this.open]! < 1
      ? this.open
      : this.marked[this.open + 1]! < 1
        ? this.open + 1
        : -1;
  }

  /** Where the marker goes on, on the table (x right, z towards the reader). */
  spot(out: { x: number; z: number }, i = this.now): boolean {
    const page = this.pages[i];
    if (!page) return false;
    const all = page.rows.reduce((s, r) => s + r.w, 0);
    let left = this.marked[i]! * all;
    for (const r of page.rows) {
      if (left < r.w - 0.5 || r === page.rows.at(-1)) {
        this.place(i, r.x + Math.min(left, r.w), r.y - BIG * 0.3, out);
        return true;
      }
      left -= r.w;
    }
    return false;
  }
  private place(
    i: number,
    px: number,
    py: number,
    out: { x: number; z: number },
  ) {
    const side = i % 2 ? 1 : -1;
    out.x = (px / PX - 0.5) * PAGE.w + (side * PAGE.w) / 2;
    out.z = (py / PY - 0.5) * PAGE.h;
  }

  /**
   * The marker is on the paper at x, z. It goes on along the sentence, at most
   * `most` metres; true while it writes.
   */
  mark(x: number, z: number, most: number): boolean {
    const i = this.now;
    const page = this.pages[i];
    if (!page) return false;
    const all = page.rows.reduce((s, r) => s + r.w, 0);
    let before = 0;
    const have = this.marked[i]! * all;
    for (const r of page.rows) {
      const inside =
        have < before + r.w - 0.5 ? r : r === page.rows.at(-1) ? r : undefined;
      if (!inside) {
        before += r.w;
        continue;
      }
      const side = i % 2 ? 1 : -1;
      const px = ((x - (side * PAGE.w) / 2) / PAGE.w + 0.5) * PX - r.x,
        py = (z / PAGE.h + 0.5) * PY - (r.y - BIG * 0.3);
      const here = have - before;
      if (Math.abs(py) > 62 || px < here - 8 || px > here + 150) return false;
      const to = Math.min(r.w, here + (most / PAGE.w) * PX, px);
      if (to <= here) return false;
      let share = (before + to) / all;
      if (share > 0.985) share = 1;
      // The next row begins where the last one ended.
      this.marked[i] = Math.max(this.marked[i]!, share);
      if (share === 1) this.paint(page);
      return true;
    }
    return false;
  }

  private paint({ canvas, texture, rows }: Page) {
    const g = canvas?.getContext('2d');
    if (!g || !texture) return;
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = '#ffe04a';
    for (const r of rows) g.fillRect(r.x - 8, r.y - BIG * 0.82, r.w + 16, 68);
    g.restore();
    texture.needsUpdate = true;
  }

  /** The page goes over; true when it lies on the other side. */
  flip(to: number): boolean {
    this.turn = clamp(to, 0, 1);
    if (this.turn < 1) return false;
    this.turn = 0;
    this.open += 2;
    return true;
  }

  update(dt: number) {
    this.clock.value += dt;
    this.show();
    this.bend();
    // Gold of the sentence that is being marked.
    const i = this.now;
    const page = this.pages[i];
    const at = { x: 0, z: 0 };
    let left = page
      ? this.marked[i]! * page.rows.reduce((s, r) => s + r.w, 0)
      : 0;
    this.gold.forEach((m, k) => {
      const r = page?.rows[k];
      const w = r ? Math.min(r.w, left) : 0;
      left -= w;
      m.visible = Boolean(r) && w > 1 && this.turn < 0.01;
      if (!r || !m.visible) return;
      this.place(i, r.x - 6, r.y - BIG * 0.3, at);
      m.position.set(at.x, TOP + 0.0016, at.z);
      m.scale.x = ((w + 8) / PX) * PAGE.w;
    });
    this.dot.visible = this.turn < 0.01 && this.spot(at);
    if (this.dot.visible) {
      this.dot.position.set(at.x, TOP + 0.0026, at.z);
      this.dot.scale.setScalar(1 + 0.28 * Math.sin(this.clock.value * 6));
    }
  }

  private bend() {
    if (this.turn <= 0.001) return;
    const at = this.leaf.getAttribute('position');
    const n = 20,
      ds = PAGE.w / n;
    let x = 0,
      y = TOP + 0.001;
    for (let k = 0; k <= n; k += 1) {
      const s = k / n;
      // The outer edge leads, the paper at the fold follows.
      const a = Math.PI * smooth(this.turn * 1.55 - 0.55 * (1 - s));
      if (k) {
        x += Math.cos(a) * ds;
        y += Math.sin(a) * ds;
      }
      const low = Math.max(y, TOP + 0.001);
      at.setXYZ(k, x, low, -PAGE.h / 2);
      at.setXYZ(k + n + 1, x, low, PAGE.h / 2);
    }
    at.needsUpdate = true;
    this.leaf.computeVertexNormals();
  }
}

/** A soft round spot. */
export function roundTexture(set: FilmSet) {
  if (!set.drawn) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const shade = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  shade.addColorStop(0, '#fff');
  shade.addColorStop(0.45, '#fff');
  shade.addColorStop(1, '#fff0');
  g.fillStyle = shade;
  g.fillRect(0, 0, 64, 64);
  return set.own(new CanvasTexture(c));
}

/** A small figure on every page: a curve, a tree, a stack. */
function sketch(g: CanvasRenderingContext2D, i: number, y: number) {
  g.save();
  g.translate(PX / 2 - 150, y);
  g.strokeStyle = '#3e4c6b';
  g.lineWidth = 3;
  g.beginPath();
  if (i % 3 === 0) {
    g.moveTo(0, 150);
    g.lineTo(300, 150);
    g.moveTo(20, 170);
    g.lineTo(20, 0);
    g.moveTo(20, 150);
    for (let x = 0; x <= 260; x += 6)
      g.lineTo(20 + x, 150 - (x / 260) ** 2.4 * 140);
  } else if (i % 3 === 1) {
    for (const [x, h] of [
      [150, 20],
      [70, 90],
      [230, 90],
      [30, 155],
      [110, 155],
    ] as const) {
      g.moveTo(x + 18, h);
      g.arc(x, h, 18, 0, 7);
    }
    for (const [a, b, c, d] of [
      [138, 34, 82, 76],
      [162, 34, 218, 76],
      [62, 107, 38, 138],
      [80, 107, 102, 138],
    ] as const) {
      g.moveTo(a, b);
      g.lineTo(c, d);
    }
  } else for (let k = 0; k < 4; k += 1) g.rect(70, 130 - k * 40, 160, 34);
  g.stroke();
  g.restore();
}
