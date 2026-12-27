import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { Steam } from '../../board/puffs';
import { lathe, piece, Workshop } from '../../sports/props';
import type { Vec3 } from '../../types';
import { pointAlong, wayLength } from '../routes';

// Three things of Zain's lie on the way to him: his scarf over a bench, a cup
// that still steams, an arrow of chalk on the ground.

/** Never this close to Zain, nor to the player at the start (m). */
export const FROM_ZAIN = 6,
  FROM_START = 7;
/** Near enough to see what it is (m). */
export const SEEN = 2.4;
const SHARES = [0.28, 0.52, 0.76] as const;

export interface Place {
  at: Vec3;
  /** The way goes on in this direction. */
  yaw: number;
}

/**
 * Three places beside the way from the player to Zain. `free` says whether a
 * thing may lie there; a place that is not free moves along the way, and one
 * without any room is left out.
 */
export function signPlaces(
  way: readonly Vec3[],
  free: (at: Vec3) => boolean,
): Place[] {
  const long = wayLength(way),
    end = way.at(-1)!;
  const out: Place[] = [];
  for (const share of SHARES) {
    let found: Place | undefined;
    for (let i = 0; i < 15 && !found; i += 1) {
      const d = long * share + Math.ceil(i / 2) * (i % 2 ? 1.1 : -1.1);
      if (d < FROM_START || d > long - FROM_ZAIN) continue;
      const { at, yaw } = pointAlong(way, d);
      // A step beside the middle of the way, so that nobody walks through it.
      for (const side of [0.7, -0.7, 0]) {
        const p: Vec3 = [
          at[0] + Math.cos(yaw) * side,
          at[1],
          at[2] - Math.sin(yaw) * side,
        ];
        if (Math.hypot(p[0] - end[0], p[2] - end[2]) < FROM_ZAIN + 0.3)
          continue;
        if (
          out.some((o) => Math.hypot(o.at[0] - p[0], o.at[2] - p[2]) < 4.5) ||
          !free(p)
        )
          continue;
        found = { at: p, yaw };
        break;
      }
    }
    if (found) out.push(found);
  }
  return out;
}

const WOOD = 0x6b4a2e,
  WOOD_DARK = 0x553a24,
  IRON = 0x23272b;
const BENCH = { long: 1.15, deep: 0.36, high: 0.44 } as const;

function bench(shop: Workshop) {
  const { long, deep, high } = BENCH;
  const slat = (z: number, tone: number) =>
    piece(new BoxGeometry(long, 0.035, 0.1), tone, 0.72, 0, [0, high, z]);
  const leg = (x: number, z: number) =>
    piece(new BoxGeometry(0.04, high, 0.04), IRON, 0.5, 0.6, [x, high / 2, z]);
  const bar = (x: number) =>
    piece(new BoxGeometry(0.04, 0.03, deep), IRON, 0.5, 0.6, [
      x,
      high - 0.03,
      0,
    ]);
  const x = long / 2 - 0.12,
    z = deep / 2 - 0.05;
  return shop.painted([
    slat(-0.12, WOOD),
    slat(0, WOOD_DARK),
    slat(0.12, WOOD),
    ...[-x, x].flatMap((a) => [leg(a, -z), leg(a, z), bar(a)]),
  ]);
}

/** A knitted scarf that hangs over the seat: stripes, folds and a fringe. */
function scarf(): Mesh {
  const across = 8,
    along = 44,
    wide = 0.2;
  const { deep, high } = BENCH;
  const place: number[] = [],
    colour: number[] = [],
    index: number[] = [];
  const red = new Color(0xa3262c),
    cream = new Color(0xe6d9bd);
  // Down in front, over the slats, down behind.
  const front = 0.34,
    back = 0.2,
    top = deep + 0.03,
    long = front + top + back;
  for (let i = 0; i <= along; i += 1) {
    const s = (i / along) * long;
    let y = high + 0.03,
      z = deep / 2 + 0.015 - (s - front);
    if (s < front) {
      y -= front - s;
      z = deep / 2 + 0.02 + 0.012 * Math.sin(s * 21);
    } else if (s > front + top) {
      y -= s - front - top;
      z = -deep / 2 - 0.015;
    } else y += 0.006 * Math.sin(s * 34);
    const tone = Math.floor((s / long) * 11) % 3 === 1 ? cream : red;
    for (let k = 0; k <= across; k += 1) {
      const u = k / across - 0.5,
        fold = Math.sin(u * 13 + s * 3) * 0.008;
      const slack = s < front ? 1 - 0.18 * (1 - s / front) : 1;
      place.push(
        u * wide * slack + 0.02 * Math.sin(s * 5),
        y + (s < front || s > front + top ? 0 : Math.abs(fold)),
        z + (s < front ? fold : 0),
      );
      const knit = 0.86 + 0.14 * Math.sin(k * 2.6 + i * 1.9);
      colour.push(tone.r * knit, tone.g * knit, tone.b * knit);
      if (i < along && k < across) {
        const a = i * (across + 1) + k,
          b = a + across + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(place, 3));
  g.setAttribute('color', new Float32BufferAttribute(colour, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return new Mesh(
    g,
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      side: DoubleSide,
    }),
  );
}

/** Height of the crate under the cup (m). */
const CRATE = 0.36;
function cup(shop: Workshop) {
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tone: number,
  ) => piece(new BoxGeometry(w, h, d), tone, 0.8, 0, [x, y, z]);
  const parts = [];
  for (const y of [0.06, 0.18, 0.3])
    for (const s of [-1, 1]) {
      parts.push(box(0, y, s * 0.16, 0.42, 0.085, 0.018, 0x9a7446));
      parts.push(box(s * 0.2, y, 0, 0.018, 0.085, 0.31, 0x8b683d));
    }
  for (const x of [-0.15, -0.05, 0.05, 0.15])
    parts.push(box(x, CRATE - 0.01, 0, 0.085, 0.018, 0.34, 0xa07b4c));
  // A paper cup, half full.
  parts.push(
    piece(
      lathe(
        [
          [0, 0.002],
          [0.026, 0.002],
          [0.036, 0.09],
          [0.0385, 0.092],
          [0.037, 0.094],
          [0.034, 0.088],
          [0.031, 0.06],
        ],
        28,
      ),
      0xece7dc,
      0.7,
      0,
      [0.03, CRATE, 0.02],
    ),
    piece(
      lathe(
        [
          [0.0312, 0.03],
          [0.0342, 0.062],
        ],
        28,
      ),
      0xb4532a,
      0.7,
      0,
      [0.03, CRATE, 0.02],
    ),
    piece(
      lathe(
        [
          [0, 0.066],
          [0.0325, 0.066],
        ].reverse() as [number, number][],
        28,
      ),
      0x8a5630,
      0.25,
      0,
      [0.03, CRATE, 0.02],
    ),
  );
  return shop.painted(parts);
}

/** An arrow drawn with a piece of chalk, pointing along −z. */
function chalk(): Mesh {
  const material = new MeshStandardMaterial({
    color: 0xf2efe4,
    roughness: 1,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 384;
    const c = canvas.getContext('2d')!;
    // Many thin strokes with gaps: chalk only takes on the high grains.
    const line = (ax: number, ay: number, bx: number, by: number) => {
      const long = Math.hypot(bx - ax, by - ay);
      for (let i = 0; i < long * 5; i += 1) {
        const t = (i * 0.6180339) % 1,
          off = Math.sin(i * 12.9898) * 43758.5453,
          o = (off - Math.floor(off) - 0.5) * 21,
          grain = Math.abs(Math.sin(i * 78.233 + t * 9));
        if (grain < 0.3) continue;
        c.fillStyle = `rgba(255,255,255,${(0.25 + 0.6 * grain).toFixed(2)})`;
        c.fillRect(
          ax + (bx - ax) * t + (o * (by - ay)) / long + Math.sin(t * 7) * 3,
          ay + (by - ay) * t - (o * (bx - ax)) / long,
          2.4,
          2.4,
        );
      }
    };
    line(130, 360, 126, 52);
    line(127, 40, 44, 142);
    line(126, 40, 214, 136);
    // His Z beside it.
    line(172, 250, 226, 246);
    line(226, 248, 174, 318);
    line(174, 318, 232, 314);
    material.map = new CanvasTexture(canvas);
    material.map.anisotropy = 4;
  }
  return new Mesh(
    new PlaneGeometry(0.9, 1.35).rotateX(-Math.PI / 2).translate(0, 0.012, 0),
    material,
  );
}

export type SignKind = 'scarf' | 'cup' | 'chalk';
export const KINDS: readonly SignKind[] = ['scarf', 'cup', 'chalk'];
export const SIGN_WORDS: Record<SignKind, string> = {
  scarf: "Zain's scarf!",
  cup: "Zain's chai, still hot!",
  chalk: 'A chalk arrow from Zain!',
};
/** Where each one glints (m above the ground). */
const GLINT: Record<SignKind, number> = { scarf: 0.6, cup: 0.52, chalk: 0.12 };

export interface Sign {
  kind: SignKind;
  at: Vec3;
  found: boolean;
}

/** The three things; they are made once and moved from round to round. */
export class Signs {
  list: Sign[] = [];
  private readonly shop = new Workshop();
  private readonly things: Record<SignKind, Group>;
  private readonly steam: Steam;

  constructor(parent: Group) {
    const group = (...parts: (Mesh | Group | Steam['puffs']['points'])[]) => {
      const g = new Group();
      g.add(...parts);
      g.visible = false;
      parent.add(g);
      return g;
    };
    const cloth = scarf();
    cloth.position.x = 0.22;
    cloth.castShadow = cloth.receiveShadow = true;
    this.steam = new Steam([[0.03, CRATE + 0.09, 0.02, 0.034]], 0.5, 0.26);
    this.things = {
      scarf: group(bench(this.shop), cloth),
      cup: group(cup(this.shop), this.steam.puffs.points),
      chalk: group(chalk()),
    };
  }
  /** `ground` gives the height that is drawn at a place. */
  put(
    places: readonly Place[],
    zain: Vec3,
    ground: (x: number, z: number) => number,
    glint: (i: number, x: number, y: number, z: number, on: boolean) => void,
  ) {
    for (const g of Object.values(this.things)) g.visible = false;
    this.list = places.map(({ at, yaw }, i) => {
      const kind = KINDS[i]!,
        thing = this.things[kind],
        y = ground(at[0], at[2]);
      thing.visible = true;
      thing.position.set(at[0], y, at[2]);
      thing.rotation.y =
        kind === 'chalk'
          ? // It points at Zain himself, not along the next few metres.
            Math.atan2(-(zain[0] - at[0]), -(zain[2] - at[2]))
          : // The long side of the bench lies along the way.
            yaw + Math.PI / 2;
      glint(i, at[0], y + GLINT[kind], at[2], true);
      return { kind, at: [at[0], y, at[2]], found: false };
    });
    for (let i = places.length; i < KINDS.length; i += 1)
      glint(i, 0, 0, 0, false);
  }
  update(dt: number) {
    if (this.things.cup.visible) this.steam.update(dt);
  }
  /** The number of a thing beside these feet that nobody has seen yet, or -1. */
  beside(feet: Vec3): number {
    for (let i = 0; i < this.list.length; i += 1) {
      const s = this.list[i]!;
      if (!s.found && Math.hypot(s.at[0] - feet[0], s.at[2] - feet[2]) < SEEN)
        return i;
    }
    return -1;
  }
  dispose() {
    const { map } = (this.things.chalk.children[0] as Mesh)
      .material as MeshStandardMaterial;
    map?.dispose();
    this.steam.dispose();
    this.shop.dispose();
  }
}
