import { BufferAttribute, BufferGeometry, Color } from 'three';
import { CLOTHS, SCARF_PRINTS } from '../systems/wardrobe';
import type { Wear } from '../systems/wardrobe';
import { isWoman, printOn, scarfOf, wearable } from './people-covered';
import { headCloth, shoesOf } from './people-socks';

// What people have on, without a new body, picture or draw call: prints are
// drawn by the shader of people.ts from the place of each point on the body at
// rest, trousers get their own colour, and every body carries a pair of
// sunglasses that is folded to nothing until somebody wears it. All choices
// travel in the bone texture, so everybody still shares one material.

/** What `wear` says of a vertex: x how near the edge of its cloth (255 there), y one of these. */
export const LEGS = 1,
  OWN_GLASSES = 2,
  SHADES = 3;
/** So far from the edge of a cloth its border reaches (m). */
const BORDER = 0.08;

/** A body with its levels as ranges of one geometry. */
interface Parts {
  geometry: BufferGeometry;
  ranges: { start: number; count: number }[];
}

// ---------------------------------------------------------------- sunglasses

const EYE = 20,
  BROW = 204,
  LENS = 26,
  FRAME = 92;
/** Half of a lens (m), corners round the rim, and how fast the glass goes back to the side. */
const WIDE = 0.0265,
  HIGH = 0.0195,
  ROUND = 16,
  BACK = 0.3;

interface Piece {
  position: number[];
  normal: number[];
  rough: number[];
  index: number[];
}

/** A pair for this face, just before the brows and beside the temples; nothing for a body without eyes. */
function shadesFor(
  geometry: BufferGeometry,
): (Piece & { bone: number }) | undefined {
  const at = geometry.getAttribute('position').array;
  const mask = geometry.getAttribute('mask').array;
  const bones = geometry.getAttribute('skinIndex').array;
  const n = at.length / 3;
  let x = 0,
    y = 0,
    many = 0;
  for (let v = 0; v < n; v += 1)
    if (mask[v * 4] === EYE && at[v * 3]! > 0) {
      x += at[v * 3]!;
      y += at[v * 3 + 1]!;
      many += 1;
    }
  if (!many) return undefined;
  x /= many;
  y = y / many - 0.002;
  let front = Infinity;
  /** Half the width of the head, from the temple to the ear. */
  const isScarf = headCloth(geometry);
  let veiled = false;
  for (let v = 0; v < n && !veiled; v += 1) veiled = isScarf(v);
  // Under a scarf they end where it begins.
  const beside = (veiled ? [-0.1, -0.075] : [-0.1, -0.07, -0.035]).map((z) => ({
    z,
    x: 0.05,
  }));
  const votes = new Map<number, number>();
  for (let v = 0; v < n; v += 1) {
    const [px, py, pz] = [Math.abs(at[v * 3]!), at[v * 3 + 1]!, at[v * 3 + 2]!];
    const face = mask[v * 4 + 1]! > 128;
    if (py > y + 0.03 && face) {
      const b = bones[v * 4]!;
      votes.set(b, (votes.get(b) ?? 0) + 1);
    }
    if (!face && mask[v * 4] !== EYE && mask[v * 4] !== BROW) continue;
    if (Math.abs(py - y) < HIGH && px < x + WIDE && pz < -0.05)
      front = Math.min(front, pz - BACK * px);
    if (face && Math.abs(py - y - 0.006) < 0.012)
      for (const s of beside)
        if (Math.abs(pz - s.z) < 0.02 && px < 0.1) s.x = Math.max(s.x, px);
  }
  const bone = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (bone === undefined || front === Infinity) return undefined;
  front -= 0.002;
  const out: Piece = { position: [], normal: [], rough: [], index: [] };
  const put = (p: number[], q: number[], rough: number) => {
    const l = Math.hypot(...q);
    out.position.push(...p);
    out.normal.push(...q.map((k) => k / l));
    return out.rough.push(rough) - 1;
  };
  const deep = (px: number) => front + BACK * Math.abs(px);
  for (const side of [-1, 1]) {
    const c = side * x;
    const ring = (grow: number, forward: number, rough: number) =>
      Array.from({ length: ROUND }, (_, i) => {
        const a = (i / ROUND) * Math.PI * 2;
        // A rounded square, a little narrower below.
        const round = (t: number) => Math.sign(t) * Math.abs(t) ** 0.7;
        const dy = round(Math.sin(a)) * HIGH * grow;
        const dx = round(Math.cos(a)) * WIDE * grow * (dy < 0 ? 0.93 : 1);
        return put(
          [c + dx, y + dy, deep(c + dx) - forward],
          [dx * 14 + side * 0.25, dy * 14, -1],
          rough,
        );
      });
    const middle = put([c, y, deep(c) - 0.003], [side * 0.25, 0, -1], LENS);
    const glass = ring(0.9, 0.001, LENS);
    const inner = ring(0.9, 0.0025, FRAME);
    const outer = ring(1.06, 0.002, FRAME);
    const rim = ring(1.08, -0.0025, FRAME);
    for (let i = 0; i < ROUND; i += 1) {
      const j = (i + 1) % ROUND;
      out.index.push(middle, glass[i]!, glass[j]!);
      out.index.push(
        inner[i]!,
        outer[i]!,
        outer[j]!,
        inner[i]!,
        outer[j]!,
        inner[j]!,
      );
      out.index.push(
        outer[i]!,
        rim[i]!,
        rim[j]!,
        outer[i]!,
        rim[j]!,
        outer[j]!,
      );
    }
    // The temple, from the outer corner to over the ear.
    const start = { x: x + WIDE * 0.98, z: deep(x + WIDE) };
    let last: [number, number] | undefined;
    for (const s of [
      start,
      ...beside.map((b) => ({ x: b.x + 0.0025, z: b.z })),
    ]) {
      if (s !== start && s.z <= start.z + 0.004) continue;
      const pair: [number, number] = [0.0095, 0.0045].map((up) =>
        put(
          [side * Math.max(s.x, start.x), y + up, s.z],
          [side, 0, -0.2],
          FRAME,
        ),
      ) as [number, number];
      if (last)
        out.index.push(last[0], last[1], pair[1], last[0], pair[1], pair[0]);
      last = pair;
    }
  }
  // Over the nose.
  const gap = x - WIDE;
  const over = [-gap - 0.002, 0, gap + 0.002].map((px) => {
    const up = px ? 0.005 : 0.0085;
    const z = front - (px ? 0.002 : 0.003);
    return [
      put([px, y + up + 0.0025, z], [0, 0.2, -1], FRAME),
      put([px, y + up - 0.0025, z], [0, -0.2, -1], FRAME),
    ] as const;
  });
  for (const k of [0, 1]) {
    const [a, b] = [over[k]!, over[k + 1]!];
    out.index.push(a[0], a[1], b[1], a[0], b[1], b[0]);
  }
  return { ...out, bone };
}

/** The same body with folded sunglasses in its two finer levels. */
function addShades({ geometry, ranges }: Parts): Parts {
  const pair = shadesFor(geometry);
  if (!pair) return { geometry, ranges };
  const n = geometry.getAttribute('position').count;
  const more = pair.rough.length;
  const out = new BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const from = a as BufferAttribute;
    const array = new (from.array.constructor as Float32ArrayConstructor)(
      (n + more) * from.itemSize,
    );
    array.set(from.array);
    const at = n * from.itemSize;
    for (let v = 0; v < more; v += 1) {
      const put = (values: readonly number[]) =>
        array.set(values, at + v * from.itemSize);
      const three = (list: readonly number[]) => list.slice(v * 3, v * 3 + 3);
      if (name === 'position') put(three(pair.position));
      else if (name === 'normal')
        put(three(pair.normal).map((k) => Math.round(k * 127)));
      else if (name === 'mask') put([pair.rough[v]!, 0, 0, 0]);
      else if (name === 'skinIndex') put([pair.bone, 0, 0, 0]);
      else if (name === 'skinWeight') put([255, 0, 0, 0]);
      else if (name === 'wear') put([0, SHADES, 0, 0]);
    }
    out.setAttribute(
      name,
      new BufferAttribute(array, from.itemSize, from.normalized),
    );
  }
  const source = geometry.getIndex()!.array;
  const index: number[] = [];
  const cut = ranges.map(({ start, count }, level) => {
    const from = index.length;
    for (let i = start; i < start + count; i += 1) index.push(source[i]!);
    if (level < 2) for (const i of pair.index) index.push(n + i);
    return { start: from, count: index.length - from };
  });
  out.setIndex(
    new BufferAttribute(
      n + more > 65535 ? new Uint32Array(index) : new Uint16Array(index),
      1,
    ),
  );
  geometry.dispose();
  return { geometry: out, ranges: cut };
}

// ---------------------------------------------------------------- which part is what

/** Corners between two chances to pause; can be divided by 3. */
const BIT = 768;
/** Distances to a rim measured between two chances to pause. */
const COMPARED = 20_000;

/** Finds trousers, own glasses and the edges of cloth and scarf in every level, and adds the sunglasses. */
export function* markWear({
  geometry,
  ranges,
}: Parts): Generator<undefined, Parts> {
  const at = geometry.getAttribute('position').array;
  const mask = geometry.getAttribute('mask').array;
  const index = geometry.getIndex()!.array;
  const n = at.length / 3;
  const wear = new Uint8Array(n * 4);
  const isShoe = shoesOf(geometry);
  const isScarf = headCloth(geometry);
  let eyes = 0,
    sight = 0;
  for (let v = 0; v < n; v += 1)
    if (mask[v * 4] === EYE) {
      sight += at[v * 3 + 1]!;
      eyes += 1;
    }
  sight /= eyes || 1;
  for (const { start, count } of ranges) {
    // Corners at the same place and of the same stuff are one: seams double them.
    const same = new Map<string, number>();
    const root = new Map<number, number>();
    for (let i = start; i < start + count; i += 1) {
      if (i % BIT === 0) yield;
      const v = index[i]!;
      if (root.has(v)) continue;
      const key = `${[0, 1, 2].map((k) => Math.round(at[v * 3 + k]! * 5000)).join()},${mask[v * 4]},${mask[v * 4 + 2]}`;
      const first = same.get(key);
      if (first === undefined) same.set(key, v);
      root.set(v, first ?? v);
    }
    const spot = new Map(root);
    const find = (v: number): number => {
      let r = v;
      while (root.get(r) !== r) r = root.get(r)!;
      root.set(v, r);
      return r;
    };
    const edges = new Map<string, [number, number]>();
    for (let i = start; i < start + count; i += 3) {
      if (i % BIT === 0) yield;
      for (let k = 0; k < 3; k += 1) {
        const a = index[i + k]!,
          b = index[i + ((k + 1) % 3)]!;
        root.set(find(b), find(a));
        const [p, q] = [spot.get(a)!, spot.get(b)!];
        if (p === q) continue;
        const key = p < q ? `${p},${q}` : `${q},${p}`;
        if (edges.has(key)) edges.delete(key);
        else edges.set(key, [p, q]);
      }
    }
    yield;
    const pieces = new Map<number, { lo: number; hi: number; all: number[] }>();
    let done = 0;
    for (const v of root.keys()) {
      if ((done += 1) % BIT === 0) yield;
      const r = find(v);
      let piece = pieces.get(r);
      if (!piece) pieces.set(r, (piece = { lo: 9, hi: -9, all: [] }));
      piece.lo = Math.min(piece.lo, at[v * 3 + 1]!);
      piece.hi = Math.max(piece.hi, at[v * 3 + 1]!);
      piece.all.push(v);
    }
    const rims = new Map<number, Set<number>>();
    yield;
    for (const [p, q] of edges.values()) {
      const r = find(p);
      if (!rims.has(r)) rims.set(r, new Set());
      rims.get(r)!.add(p).add(q);
    }
    for (const [r, { lo, hi, all }] of pieces) {
      yield;
      const skin = mask[r * 4 + 1]! > 128;
      const tinted = mask[r * 4 + 2]! > 128;
      if (skin) continue;
      if (lo < 0.25 && hi > 0.8 && hi < 1.2 && !isShoe(r)) {
        for (const v of all) wear[v * 4 + 1] = LEGS;
        continue;
      }
      if (
        eyes &&
        Math.abs(mask[r * 4]! - 89) < 2 &&
        Math.abs((lo + hi) / 2 - sight) < 0.05
      ) {
        for (const v of all) wear[v * 4 + 1] = OWN_GLASSES;
        continue;
      }
      if (!tinted && !isScarf(r)) continue;
      // Of a shirt or dress only hem, side slits and wrists: buttons and collar stay plain.
      const far = tinted
        ? all.reduce((x, v) => Math.max(x, Math.abs(at[v * 3]!)), 0)
        : 0;
      const rim = [...(rims.get(r) ?? [])].filter((e) => {
        if (!tinted) return true;
        const x = Math.abs(at[e * 3]!),
          up = at[e * 3 + 1]! - lo;
        return up < 0.1 || (x > 0.12 && up < 0.45) || x > far * 0.75;
      });
      let looked = 0;
      for (const v of all) {
        // A long rim makes each corner slow: count what is compared, not the corners.
        if ((looked += rim.length + 1) > COMPARED) {
          looked = 0;
          yield;
        }
        let near = BORDER * BORDER;
        for (const e of rim) {
          const x = at[v * 3]! - at[e * 3]!,
            y = at[v * 3 + 1]! - at[e * 3 + 1]!,
            z = at[v * 3 + 2]! - at[e * 3 + 2]!;
          near = Math.min(near, x * x + y * y + z * z);
        }
        wear[v * 4] = Math.round((1 - Math.sqrt(near) / BORDER) * 255);
      }
    }
  }
  geometry.setAttribute('wear', new BufferAttribute(wear, 4));
  return addShades({ geometry, ranges });
}

// ---------------------------------------------------------------- one person's choice

/** Average light of the baked trousers (linear): a chosen colour takes its place. */
const DENIM: Readonly<Record<string, number>> = {
  student_m1: 0.128,
  student_m2: 0.066,
  student_m4: 0.032,
};
/** Where the numbers stand behind the scarf, in fours. */
const LEG_AT = 4,
  KIND_AT = 8,
  PRINT_AT = 12,
  EDGING_AT = 16,
  ARM_AT = 20,
  WAY_AT = 24,
  HAIR_AT = 28;
const GREY = 0.72;
/** Light of the hair as it is painted (linear). */
const GROWN = 0.016;

export interface Dress {
  person: string;
  outfit: Readonly<Color>;
  skin: Readonly<Color>;
  wear?: Wear | undefined;
  /** Somebody chose these colours for himself: they are measured against his skin. */
  own?: boolean;
  /** Chosen by the caller, not by the wearer. */
  scarf?: Readonly<Color> | undefined;
}

/**
 * The colours as they are worn. All cloth of a woman stays apart from skin, and her
 * scarf from the dress as well, whatever was chosen.
 */
export function colours({ person, outfit, skin, wear, own, scarf }: Dress) {
  const woman = isWoman(person);
  const cloth = woman || own ? wearable(outfit, [skin], woman) : outfit;
  const legs = wear?.legs
    ? wearable(new Color(wear.legs), [skin], woman)
    : undefined;
  const veil =
    scarf ??
    (wear?.scarf
      ? wearable(new Color(wear.scarf), [skin, cloth])
      : scarfOf(person, cloth, skin));
  return { cloth, legs, veil };
}

/** Who was built with glasses. */
const HAS_GLASSES: ReadonlySet<string> = new Set(['student_m2', 'student_f4']);
/** 3: only the frame of the sunglasses is put on; 4: his own are taken off. */
const clear = (person: string, glasses: boolean | undefined): number =>
  glasses === undefined || glasses === HAS_GLASSES.has(person)
    ? 0
    : glasses
      ? 3
      : 4;

/** Writes scarf, prints, trousers and sunglasses behind the tints; `at` is the place of the scarf. */
export function writeWear(
  data: Float32Array,
  at: number,
  dress: Dress,
  joints?: Record<'shoulder' | 'elbow' | 'wrist', ArrayLike<number>>,
): ReturnType<typeof colours> {
  const all = colours(dress);
  const { cloth, legs, veil } = all;
  const { wear, skin, person } = dress;
  veil.toArray(data, at);
  const put = (from: number, ...values: number[]) =>
    data.set(values, at + from);
  if (legs) put(LEG_AT, legs.r, legs.g, legs.b, 2 + (DENIM[person] ?? GREY));
  else put(LEG_AT, 1, 1, 1, 1);
  const kind = (list: readonly string[], name = 'plain') =>
    list.indexOf(name) + 1;
  put(
    KIND_AT,
    kind(CLOTHS, wear?.cloth),
    kind(SCARF_PRINTS, wear?.print),
    wear?.shades ? 2 : clear(person, wear?.glasses),
    1,
  );
  // Women have no hair to be seen, only brows.
  const hair =
    isWoman(person) || !wear?.hair ? undefined : new Color(wear.hair);
  if (hair) put(HAIR_AT, hair.r, hair.g, hair.b, 2);
  else put(HAIR_AT, 1, 1, 1, 1);
  printOn(cloth, skin).toArray(data, at + PRINT_AT);
  printOn(veil, skin).toArray(data, at + EDGING_AT);
  if (joints) {
    const { shoulder: s, elbow: e, wrist: w } = joints;
    const [x, y] = [Math.abs(e[0]!) - Math.abs(s[0]!), e[1]! - s[1]!];
    const upper = Math.hypot(x, y);
    const fore = Math.hypot(w[0]! - e[0]!, w[1]! - e[1]!);
    put(ARM_AT, Math.abs(s[0]!), s[1]!, s[2]!, upper);
    put(WAY_AT, x / upper, y / upper, (w[2]! - e[2]!) / fore, 1);
  }
  return all;
}

// ---------------------------------------------------------------- the shader

export const WEAR_VERTEX_HEAD = /* glsl */ `
  attribute vec4 wear;
  varying vec4 vPrint; varying vec4 vStand; varying vec4 vArm; varying vec4 vHair;`;
/** After the tints were read. Without a chosen kind (1 or less) nothing changes. */
export const WEAR_VERTEX = /* glsl */ `
  vPrint = vec4(0.0); vStand = vec4(position, 0.0); vArm = vec4(-1.0, 0.0, 0.0, wear.x / 255.0);
  int part = int(wear.y + 0.5);
  vec4 kinds = vec4(0.0); vHair = vec4(0.0);
  #ifdef USE_SKINNING
    kinds = texelFetch(boneTexture, ivec2(4, 15), 0);
    vec4 dye = texelFetch(boneTexture, ivec2(9, 15), 0);
    // Hair and brows by their roughness; on the skin of scalp and beard it says how much grows there.
    if (dye.a > 1.5 && position.y > 1.3 && mask.b < 0.01) {
      float grows = mask.g > 0.5 ? clamp((mask.r - 0.68) / 0.18, 0.0, 1.0)
        : mask.g < 0.01 && mask.a < 0.1 && (abs(mask.r - 0.68) < 0.012 || abs(mask.r - 0.8) < 0.012) ? 1.0 : 0.0;
      vHair = vec4(dye.rgb, grows);
    }
    vec4 legs = texelFetch(boneTexture, ivec2(3, 15), 0);
    bool veil = mask.a > 0.2 && mask.a < 0.6;
    if (part == ${LEGS}) {
      if (legs.a > 1.5) {
        vStand.w = 1.0 - step(0.5, mask.b);
        vCloth = legs.rgb / mix(${GREY}, legs.a - 2.0, vStand.w);
      }
    } else if (veil) {
      if (kinds.y > 1.5) vPrint = vec4(texelFetch(boneTexture, ivec2(6, 15), 0).rgb, kinds.y + 100.0);
      vArm.xyz = normal;
    } else if (mask.b > 0.5 && kinds.x > 1.5) {
      vPrint = vec4(texelFetch(boneTexture, ivec2(5, 15), 0).rgb / ${GREY}, kinds.x);
      vec4 arm = texelFetch(boneTexture, ivec2(7, 15), 0), way = texelFetch(boneTexture, ivec2(8, 15), 0);
      vec3 d = vec3(abs(position.x), position.yz) - arm.xyz;
      vArm.x = dot(d.xy, way.xy);
      vArm.y = dot(d.xy, vec2(-way.y, way.x));
      vArm.z = d.z - max(vArm.x - arm.w, 0.0) * way.z;
    }
  #endif
  if (part == ${SHADES} && (kinds.z < 1.5 || kinds.z > 3.5 || kinds.z > 2.5 && mask.r < 0.2) || part == ${OWN_GLASSES} && kinds.z > 1.5) transformed = vec3(0.0, 1.0, 0.0);
  if (part == ${SHADES}) vStand.w = 2.0;`;

export const WEAR_FRAGMENT_HEAD = /* glsl */ `
  varying vec4 vPrint; varying vec4 vStand; varying vec4 vArm; varying vec4 vHair;
  const vec3 THREAD = vec3(0.78, 0.43, 0.06);
  float inkHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float ink(float d, float px) { return 1.0 - smoothstep(-px, px, d); }
  float band(float x, float at, float half_, float px) { return ink(abs(x - at) - half_, px) * min(1.0, half_ / px); }
  float every(float x, float step_, float half_, float px) {
    float full = 2.0 * half_ / step_;
    return mix(ink(abs(mod(x + step_ * 0.5, step_) - step_ * 0.5) - half_, px), full, smoothstep(0.35, 0.8, px / step_));
  }
  // Five petals round a dot; x the petals, y the middle. q in metres.
  vec2 flower(vec2 q, float r, float turn, float px) {
    float a = atan(q.y, q.x) + turn, l = length(q);
    float petal = r * (0.62 + 0.38 * abs(cos(a * 2.5)));
    return vec2(ink(l - petal, px), ink(l - r * 0.27, px));
  }
  // A drop with a point, as cut into a wooden block: x the drop, y what is cut out of it.
  vec2 drop(vec2 q, float r, float px) {
    float t = clamp((q.y / r + 1.0) * 0.5, 0.0, 1.0);
    q.x += r * 0.62 * t * t * t;
    float w = r * 1.5 * sqrt(t) * (1.0 - t);
    float d = max(abs(q.x) - w, abs(q.y) - r) * 0.8;
    return vec2(ink(d, px), ink(abs(d + r * 0.17) - r * 0.05, px) + ink(length(q - vec2(0.0, -0.38 * r)) - r * 0.15, px));
  }
  // Rows of flowers, half a place aside in every second row. u and v in metres.
  vec2 garden(vec2 p, float cell, float r, float px) {
    float row = floor(p.y / cell);
    p.x += 0.5 * cell * mod(row, 2.0);
    vec2 id = vec2(floor(p.x / cell), row), q = p - (id + 0.5) * cell;
    float h = inkHash(id + 7.0);
    q += (vec2(h, inkHash(id + 31.0)) - 0.5) * cell * 0.14;
    vec2 f = flower(q, r * (0.8 + 0.35 * h), h * 6.0, px);
    vec2 leaf = q - vec2(r * 1.0, -r * 0.85);
    f.x = max(f.x, ink(length(leaf * vec2(0.8, 1.7)) - r * 0.3, px));
    return mix(f, vec2(1.7 * r * r / (cell * cell), 0.0), smoothstep(0.35, 0.9, px / r));
  }
  // Embroidery along an edge: d the way from it, u along it.
  vec2 stitched(float d, float u, float px) {
    vec2 q = vec2(mod(u, 0.034) - 0.017, d - 0.027);
    vec2 f = flower(q, 0.0105, 0.3, px);
    float lines = max(band(d, 0.0085, 0.0022, px), band(d, 0.0455, 0.0016, px));
    float arch = length(vec2(mod(u, 0.017) - 0.0085, d - 0.0475)) - 0.0072;
    float dots = ink(length(vec2(mod(u + 0.017, 0.034) - 0.017, d - 0.027)) - 0.0028, px);
    return vec2(max(max(f.x, lines), max(dots, band(arch, 0.0, 0.0011, px) * step(0.0475, d))), max(f.y, band(d, 0.0085, 0.0008, px)));
  }`;
/** In front of the tints: `dyed` and `veiled` are the colours after the print. */
export const WEAR_FRAGMENT = /* glsl */ `
  vec3 dyed = vCloth, veiled = vScarf;
  if (vHair.a > 0.01) {
    // Strands keep their light and shade; only what is dark on the skin is hair.
    float shade = dot(diffuseColor.rgb, vec3(0.25, 0.6, 0.15));
    float grown = vMask.g > 0.5 ? vHair.a * (1.0 - smoothstep(0.05, 0.13, shade)) : vHair.a;
    vec3 strand = vHair.rgb * (vMask.g > 0.5 ? clamp(shade / 0.05, 0.4, 1.0) : clamp(shade / ${GROWN}, 0.45, 2.2));
    if (vMask.g > 0.5) strand /= max(vSkinTone, vec3(0.05));
    diffuseColor.rgb = mix(diffuseColor.rgb, strand, grown);
  }
  vec3 slope = fwidth(vStand.xyz);
  float px = max(0.75 * length(slope), 0.0002);
  if (vPrint.a > 1.5) {
    vec3 p = vStand.xyz;
    float d = (1.0 - vArm.w) * ${BORDER};
    vec2 k = vec2(0.0);
    if (vPrint.a > 100.5) {
      int kind = int(vPrint.a - 99.5);
      // The print lies flat on whichever side the cloth faces.
      vec3 side = abs(vArm.xyz);
      vec2 q = side.y > max(side.x, side.z) ? p.xz : side.x > side.z ? p.zy : p.xy;
      if (kind == 2) k = garden(q, 0.034, 0.0095, px);
      else if (kind == 3) {
        vec2 c = q / 0.019; c.x += 0.5 * mod(floor(c.y), 2.0);
        k.x = mix(ink((length(fract(c) - 0.5) - 0.2) * 0.019, px), 0.126, smoothstep(0.3, 0.8, px / 0.0095));
      } else if (kind == 4) k = max(vec2(band(d, 0.007, 0.0035, px), 0.0), max(vec2(band(d, 0.0165, 0.0016, px), 0.0), vec2(band(d, 0.022, 0.0009, px), 0.0)));
      veiled = mix(veiled, vPrint.rgb, k.x);
      veiled = mix(veiled, THREAD, k.y);
    } else {
      int kind = int(vPrint.a + 0.5);
      bool sleeve = vArm.x > 0.0 && abs(vArm.y) < 0.13 && abs(p.x) > 0.17;
      float round_ = sleeve ? atan(vArm.y, -vArm.z) : atan(p.x, -p.z - 0.01);
      // Prints go round the body in whole pieces, so that they meet at the back.
      vec2 q = sleeve ? vec2(round_ * 0.0541, vArm.x) : vec2(round_ * 0.1623, p.y);
      vec2 flat_ = sleeve ? q : p.xy;
      if (kind == 2) {
        k.x = max(every(flat_.x, 0.026, 0.0034, px), 0.55 * every(flat_.x + 0.013, 0.026, 0.0012, px));
      } else if (kind == 3) {
        vec2 c = vec2(every(flat_.x, 0.056, 0.0135, px), every(flat_.y, 0.056, 0.0135, px));
        vec2 fine = vec2(every(flat_.x + 0.028, 0.056, 0.0014, px), every(flat_.y + 0.028, 0.056, 0.0014, px));
        k.x = max(0.42 * (c.x + c.y), 0.7 * max(fine.x, fine.y));
      } else if (kind == 4) {
        // Broad bands round body and sleeves.
        k.x = every(sleeve ? q.y : p.y - 1.25, 0.112, 0.0275, px);
      } else if (kind == 5) {
        vec2 cell = vec2(0.068, 0.072), g = q;
        float row = floor(g.y / cell.y); g.x += 0.5 * cell.x * mod(row, 2.0);
        vec2 m = (fract(g / cell) - 0.5) * cell;
        vec2 b = drop(m, 0.0195, px);
        k.x = max(b.x - b.y, 0.0);
        vec2 dot_ = (fract(g / cell + 0.5) - 0.5) * cell;
        k.x = max(k.x, ink(length(dot_) - 0.0032, px));
        if (d < 0.05) k = stitched(d, q.x, px);
      } else if (kind == 6) k = garden(q, 0.0567, 0.0155, px);
      else if (kind == 7) k = stitched(d, q.x, px);
      dyed = mix(dyed, vPrint.rgb, clamp(k.x, 0.0, 1.0));
      dyed = mix(dyed, THREAD, clamp(k.y, 0.0, 1.0));
    }
  }
  if (vStand.w > 1.5) {
    diffuseColor = vec4(vMask.r < 0.2 ? vec3(0.006, 0.007, 0.009) : vec3(0.012), 1.0);
  } else if (vStand.w > 0.5) diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.25, 0.6, 0.15))) * vCloth;`;
