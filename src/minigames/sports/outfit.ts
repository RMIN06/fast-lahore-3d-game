import {
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Source,
  Vector3,
} from 'three';
import type { MeshStandardMaterial } from 'three';

// The people of the campus made ready for sport: no backpack, no straps, and
// no knees that come through a long kameez. The shared bodies are not touched:
// whoever needs a change gets a copy of the geometry (and of the shirt).

export interface Cut {
  geometry: BufferGeometry;
  ranges: readonly { start: number; count: number }[];
}
export interface Outfit extends Cut {
  /** A bag was taken off: its shadow is still in the picture of the shirt. */
  bag: boolean;
  /** A long kameez: it hides the trousers. */
  long: boolean;
}

/** How far the trousers under a long kameez are taken in (share of the leg). */
const TAKE_IN = 0.4;
/** Hidden trousers this far above the hem (m) are left out altogether. */
const COVERED = 0.17;
/**
 * The strap of a bag lay over the edge of the neck, which comes through the thin cloth
 * there. Without the bag this edge goes down (m): how far, from how far beside the
 * middle, and up to how high above its lowest point.
 */
const NECK = { down: 0.03, from: 0.066, full: 0.084, high: 0.075 };

interface Piece {
  lo: Vector3;
  hi: Vector3;
  n: number;
  skin: number;
  shirt: number;
}
const at = new Vector3();

/** `joint` gives the rest place (0 x, 1 y, 2 z) of a named joint. */
export function forSport(
  { geometry, ranges }: Cut,
  joint: (name: string, k: 0 | 1 | 2) => number,
): Outfit {
  const pos = geometry.getAttribute('position'),
    mask = geometry.getAttribute('mask'),
    index = geometry.index!;
  // Vertices at the same place belong together (seams double them).
  const same = new Map<string, number>();
  const root = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    const key = `${Math.round(pos.getX(i) * 5000)},${Math.round(pos.getY(i) * 5000)},${Math.round(pos.getZ(i) * 5000)}`;
    const first = same.get(key);
    if (first === undefined) same.set(key, i);
    root[i] = first ?? i;
  }
  const find = (i: number) => {
    while (root[i] !== i) {
      root[i] = root[root[i]!]!;
      i = root[i]!;
    }
    return i;
  };
  const kept: number[] = [];
  const under = new Set<number>();
  /** Skin at the edge of the neck, and how far each point goes down. */
  const neck = new Map<number, number>();
  let bag = false,
    cloaked = false,
    hem = 0;
  const cut = ranges.map(({ start, count }) => {
    const end = start + count;
    for (let i = start; i < end; i += 3) {
      const a = find(index.getX(i));
      root[find(index.getX(i + 1))] = a;
      root[find(index.getX(i + 2))] = find(a);
    }
    const pieces = new Map<number, Piece>();
    for (let i = start; i < end; i += 1) {
      const v = index.getX(i),
        r = find(v);
      let b = pieces.get(r);
      if (!b) {
        b = {
          n: 0,
          skin: 0,
          shirt: 0,
          lo: new Vector3().setScalar(9),
          hi: new Vector3().setScalar(-9),
        };
        pieces.set(r, b);
      }
      b.n += 1;
      b.skin += mask.getY(v);
      b.shirt += mask.getZ(v);
      at.fromBufferAttribute(pos, v);
      b.lo.min(at);
      b.hi.max(at);
    }
    // Neither skin nor shirt, and all of it round the chest or the back.
    const loose = [...pieces].filter(
      ([, p]) =>
        p.skin < p.n / 2 &&
        p.shirt < p.n / 2 &&
        p.lo.y > 0.9 &&
        p.lo.y < 1.3 &&
        p.hi.y < 1.58 &&
        p.lo.x > -0.3 &&
        p.hi.x < 0.3,
    );
    const drop = new Set<number>();
    // The sack hangs behind the back; without one, nothing is taken away.
    if (loose.some(([, { lo, hi }]) => lo.z > 0.05 && hi.x - lo.x > 0.15)) {
      bag = true;
      for (const [r] of loose) drop.add(r);
    }
    if (drop.size)
      for (let i = start; i < end; i += 1) {
        const v = index.getX(i),
          { lo, hi, skin, n } = pieces.get(find(v))!;
        if (skin < n / 2 || lo.y < 1.3 || hi.y - lo.y < 0.2) continue;
        if (pos.getY(v) > lo.y + NECK.high) continue;
        const beside = Math.abs(pos.getX(v));
        const share = MathUtils.smoothstep(beside, NECK.from, NECK.full);
        if (share > 0) neck.set(v, share * NECK.down);
      }
    // Kameez: one piece from the shoulders to below the hip.
    const long = [...pieces.values()].find(
      ({ lo, hi }) =>
        hi.y > 1.4 && lo.y > 0.35 && lo.y < 0.72 && hi.x - lo.x > 0.7,
    );
    if (long) {
      cloaked = true;
      hem = long.lo.y;
      for (let i = start; i < end; i += 1) {
        const v = index.getX(i),
          { lo, hi } = pieces.get(find(v))!;
        if (lo.y < 0.2 && hi.y > 0.9 && hi.y < 1.2) under.add(v);
      }
    }
    const from = kept.length;
    for (let i = start; i < end; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2);
      if (drop.has(find(a))) continue;
      if (
        under.has(a) &&
        Math.min(pos.getY(a), pos.getY(b), pos.getY(c)) > hem + COVERED
      )
        continue;
      kept.push(a, b, c);
    }
    return { start: from, count: kept.length - from };
  });
  if (!bag && !cloaked) return { geometry, ranges, bag, long: false };

  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes))
    g.setAttribute(name, a.clone());
  const Indices = pos.count > 65535 ? Uint32Array : Uint16Array;
  g.setIndex(new BufferAttribute(new Indices(kept), 1));
  const p = g.getAttribute('position');
  for (const [v, down] of neck) p.setY(v, p.getY(v) - down);
  for (const v of under) {
    at.fromBufferAttribute(p, v);
    // Nothing changes at the hem and below it.
    const deep = MathUtils.smoothstep(at.y, hem - 0.02, hem + 0.07) * TAKE_IN;
    if (deep === 0) continue;
    const side = at.x < 0 ? 'l' : 'r';
    const top = joint(`thigh_${side}`, 1),
      knee = joint(`calf_${side}`, 1);
    const t = MathUtils.clamp((top - at.y) / (top - knee), 0, 1);
    const axis = (k: 0 | 2) =>
      MathUtils.lerp(joint(`thigh_${side}`, k), joint(`calf_${side}`, k), t);
    // The seam between the legs stays closed.
    const inner = Math.min(1, Math.abs(at.x) / 0.06);
    p.setXYZ(
      v,
      at.x + (axis(0) - at.x) * deep * inner,
      at.y,
      at.z + (axis(2) - at.z) * deep,
    );
  }
  return { geometry: g, ranges: cut, bag, long: cloaked };
}

/**
 * A copy of the material whose shirt has one even tone: the picture has the
 * shadow of the bag and its straps in it. Folds stay, they are in the normals.
 */
export function cleanShirt(
  material: MeshStandardMaterial,
  { geometry, ranges }: Cut,
): MeshStandardMaterial {
  const m = material.clone();
  // The clone leaves these two behind; with them it is the same program.
  m.onBeforeCompile = material.onBeforeCompile;
  m.customProgramCacheKey = material.customProgramCacheKey;
  const picture = material.map?.image as ImageBitmap | undefined;
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!picture || !c) return m;
  const w = (canvas.width = picture.width),
    h = (canvas.height = picture.height);
  c.drawImage(picture, 0, 0);
  const { data } = c.getImageData(0, 0, w, h);
  const uv = geometry.getAttribute('uv'),
    mask = geometry.getAttribute('mask'),
    index = geometry.index!;
  const tones: number[] = [];
  const { start, count } = ranges[0]!;
  c.beginPath();
  for (let i = start; i < start + count; i += 3) {
    if (mask.getZ(index.getX(i)) < 0.5) continue;
    for (let k = 0; k < 3; k += 1) {
      const v = index.getX(i + k);
      const x = uv.getX(v) * w,
        y = uv.getY(v) * h;
      if (k) c.lineTo(x, y);
      else c.moveTo(x, y);
      const o =
        (MathUtils.clamp(Math.floor(y), 0, h - 1) * w +
          MathUtils.clamp(Math.floor(x), 0, w - 1)) *
        4;
      tones.push((data[o]! << 16) | (data[o + 1]! << 8) | data[o + 2]!);
    }
    c.closePath();
  }
  if (!tones.length) return m;
  // The tone of clean cloth: most of the shirt is outside the marks.
  const light = (t: number) => (t >> 16) + ((t >> 8) & 255) + (t & 255);
  tones.sort((a, b) => light(a) - light(b));
  const clean = tones[Math.floor(tones.length * 0.7)]!;
  c.globalCompositeOperation = 'lighten';
  c.fillStyle = c.strokeStyle = `#${clean.toString(16).padStart(6, '0')}`;
  c.lineWidth = 3;
  c.fill();
  c.stroke();
  const map = material.map!.clone();
  map.source = new Source(canvas);
  map.needsUpdate = true;
  m.map = map;
  return m;
}
