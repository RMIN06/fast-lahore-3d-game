import type {
  BufferAttribute,
  BufferGeometry,
  Camera,
  Matrix4,
  Mesh,
  WebGLRenderer,
} from 'three';
import { atOnce } from '../../systems/slices';
import type { Hides } from './skyline';

/**
 * Big meshes drawn in pieces. The parts of the campus are joined by material, so that a part needs
 * few draw calls; but then all of a part is drawn as soon as any corner of it shows. Here the list
 * of triangles of such a mesh is put in order by place: pieces of a few hundred triangles that stand
 * close together, each with its own tight box in the world. Only pieces in view are drawn, all of
 * them with one more call (WEBGL_multi_draw). Shape, material and shader stay as they are.
 */
export interface Pieces {
  /** The list they belong to. A game that puts another in its place gets the whole mesh drawn. */
  index: BufferAttribute;
  /** First corner of each piece in the list, and one more: the end of the last. */
  starts: Uint32Array;
  /** Of each: x0, y0, z0, x1, y1, z1 in the world. */
  boxes: Float32Array;
}

/** A piece is not cut any further below this many triangles ... */
const FEW = 400,
  /** ... or this size (m). */
  SMALL = 9;
/** Places are counted in a grid of 1024 to each side of the mesh ... */
const BITS = 10,
  /** ... and there are never so many triangles in one. */
  MANY = 2 ** 20;
/** The bits of a number with two gaps after each: three such numbers fit into each other. */
const spread = (v: number): number => {
  let out = 0;
  for (let b = 0; b < BITS; b += 1) if (v & (1 << b)) out += 8 ** b;
  return out;
};
/** Meshes below this many triangles stay whole. */
export const WORTH = 900;

/**
 * Puts the triangles in order and says where each piece lies. `parts`: borders in the list that
 * no triangle may cross (groups with a material of their own), as corners.
 */
export const cutUp = (
  geometry: BufferGeometry,
  place: Matrix4,
  parts: readonly number[] = [],
): Pieces | undefined => atOnce(cutting(geometry, place, parts));

/** So many corners or triangles between two chances to pause. */
const STRETCH = 0xfff;

/** The same a little at a time: the list of the mesh changes only at the very end, all at once. */
export function* cutting(
  geometry: BufferGeometry,
  place: Matrix4,
  parts: readonly number[] = [],
): Generator<undefined, Pieces | undefined> {
  const { index } = geometry;
  if (!index) return undefined;
  const position = geometry.getAttribute('position'),
    list = index.array as Uint16Array | Uint32Array,
    n = index.count / 3,
    // Every corner in the world.
    m = place.elements,
    at = new Float32Array(position.count * 3),
    low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.count; i += 1) {
    if (!(i & STRETCH)) yield;
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    for (let k = 0; k < 3; k += 1) {
      const v = m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]!;
      at[i * 3 + k] = v;
      if (v < low[k]!) low[k] = v;
      if (v > high[k]!) high[k] = v;
    }
  }
  const size = Math.max(...high.map((h, k) => h - low[k]!)) || 1,
    scale = (2 ** BITS - 1) / size,
    // Place on a curve that keeps neighbours together, and the old number of the triangle.
    keys = new Float64Array(n);
  for (let t = 0; t < n; t += 1) {
    if (!(t & STRETCH)) yield;
    let key = 0;
    const a = list[t * 3]! * 3,
      b = list[t * 3 + 1]! * 3,
      c = list[t * 3 + 2]! * 3;
    for (let k = 0; k < 3; k += 1)
      key +=
        spread(
          Math.floor(
            ((at[a + k]! + at[b + k]! + at[c + k]!) / 3 - low[k]!) * scale,
          ),
        ) *
        2 ** k;
    keys[t] = key * MANY + t;
  }
  const starts: number[] = [],
    boxes: number[] = [],
    box = new Float32Array(6);
  const measure = (from: number, to: number) => {
    box.fill(Infinity, 0, 3).fill(-Infinity, 3);
    for (let i = from; i < to; i += 1) {
      const t = (keys[i]! % MANY) * 3;
      for (let c = 0; c < 3; c += 1) {
        const v = list[t + c]! * 3;
        for (let k = 0; k < 3; k += 1) {
          const w = at[v + k]!;
          if (w < box[k]!) box[k] = w;
          if (w > box[k + 3]!) box[k + 3] = w;
        }
      }
    }
    return Math.max(
      box[0 + 3]! - box[0]!,
      box[4]! - box[1]!,
      box[5]! - box[2]!,
    );
  };
  /** Eighths of eighths, until a piece is small enough; `level`: the one that is cut next. */
  const cut = function* (
    from: number,
    to: number,
    level: number,
  ): Generator<undefined, void> {
    yield;
    if (to - from <= FEW || level < 0 || measure(from, to) <= SMALL) {
      const last = starts.length - 1;
      // Neighbours with little in them become one piece, if that stays small.
      if (
        last >= first &&
        to - starts[last]! / 3 <= FEW &&
        measure(starts[last]! / 3, to) <= SMALL
      )
        boxes.splice(last * 6, 6, ...box);
      else {
        measure(from, to);
        starts.push(from * 3);
        boxes.push(...box);
      }
      return;
    }
    const step = MANY * 8 ** level;
    let begin = from;
    for (let i = from + 1; i <= to; i += 1)
      if (
        i === to ||
        Math.floor(keys[i]! / step) !== Math.floor(keys[i - 1]! / step)
      ) {
        yield* cut(begin, i, level - 1);
        begin = i;
      }
  };
  const borders = [0, ...parts.map((p) => p / 3), n];
  /** The first piece of this part. */
  let first = 0;
  for (let i = 1; i < borders.length; i += 1) {
    const from = borders[i - 1]!,
      to = borders[i]!;
    if (to <= from) continue;
    yield;
    keys.subarray(from, to).sort();
    first = starts.length;
    yield* cut(from, to, BITS - 1);
  }
  if (starts.length < 2) return undefined;
  yield;
  // Within a piece the old order: it goes easy on the chip, and what lies on something stays on it.
  const ids = Uint32Array.from(keys, (key) => key % MANY);
  starts.forEach((from, i) =>
    ids.subarray(from / 3, (starts[i + 1] ?? n * 3) / 3).sort(),
  );
  const old = list.slice();
  for (let i = 0; i < n; i += 1)
    for (let k = 0; k < 3; k += 1) list[i * 3 + k] = old[ids[i]! * 3 + k]!;
  index.needsUpdate = true;
  starts.push(n * 3);
  return {
    index,
    starts: Uint32Array.from(starts),
    boxes: Float32Array.from(boxes),
  };
}

/** The six planes of what a camera sees: twenty-four numbers, inside is above 0. */
export const planesOf = (
  /** projection x view */
  e: ArrayLike<number>,
  out: Float32Array,
): Float32Array => {
  for (let p = 0; p < 6; p += 1) {
    const k = p >> 1,
      s = p & 1 ? 1 : -1;
    for (let c = 0; c < 4; c += 1)
      out[p * 4 + c] = e[c * 4 + 3]! + s * e[c * 4 + k]!;
  }
  return out;
};

/** Does box `i` of the list reach into all six planes? */
export function shows(
  planes: Float32Array,
  boxes: Float32Array,
  i: number,
): boolean {
  const b = i * 6;
  for (let p = 0; p < 24; p += 4) {
    const x = planes[p]!,
      y = planes[p + 1]!,
      z = planes[p + 2]!;
    if (
      x * boxes[x > 0 ? b + 3 : b]! +
        y * boxes[y > 0 ? b + 4 : b + 1]! +
        z * boxes[z > 0 ? b + 5 : b + 2]! +
        planes[p + 3]! <
      0
    )
      return false;
  }
  return true;
}

/** Runs of the list that are drawn: first corner and how many. */
export interface Runs {
  n: number;
  from: Int32Array;
  count: Int32Array;
  /** Corners in all runs. */
  all: number;
}
export const runsFor = (p: Pieces): Runs => ({
  n: 0,
  from: new Int32Array(p.starts.length - 1),
  count: new Int32Array(p.starts.length - 1),
  all: 0,
});

/** Which pieces show; neighbours in the list become one run. Allocates nothing. */
export function choose(
  p: Pieces,
  planes: Float32Array,
  line: Hides | undefined,
  out: Runs,
): void {
  const { starts, boxes } = p;
  let n = 0,
    all = 0,
    end = -1;
  for (let i = 0; i + 1 < starts.length; i += 1) {
    const b = i * 6;
    if (
      !shows(planes, boxes, i) ||
      line?.hides(
        boxes[b]!,
        boxes[b + 2]!,
        boxes[b + 3]!,
        boxes[b + 5]!,
        boxes[b + 4]!,
      )
    )
      continue;
    const from = starts[i]!,
      to = starts[i + 1]!;
    if (from === end) out.count[n - 1]! += to - from;
    else {
      out.from[n] = from;
      out.count[n] = to - from;
      n += 1;
    }
    end = to;
    all += to - from;
  }
  out.n = n;
  out.all = all;
}

interface MultiDraw {
  multiDrawElementsWEBGL: (
    mode: number,
    counts: Int32Array,
    countsFrom: number,
    type: number,
    offsets: Int32Array,
    offsetsFrom: number,
    n: number,
  ) => void;
}

const planes = new Float32Array(24);

/**
 * One mesh in pieces. For the player's own camera `runs` was filled before (campus-cull.ts); for
 * every other camera and for shadows the pieces are chosen right before drawing.
 */
export class PieceMesh {
  readonly runs: Runs;
  /** Chosen for any other camera. */
  private readonly other: Runs;
  private readonly offsets: Int32Array;
  /** The runs that are being drawn; undefined: the whole mesh. */
  private now: Runs | undefined;
  private readonly undo: () => void;

  constructor(
    readonly mesh: Mesh,
    readonly pieces: Pieces,
    /** Is it the camera for which `runs` holds? */
    private readonly own: (camera: Camera) => boolean,
    private readonly lens: Matrix4,
  ) {
    this.runs = runsFor(pieces);
    this.other = runsFor(pieces);
    this.offsets = new Int32Array(this.runs.from.length);
    const before = mesh.onBeforeRender,
      after = mesh.onAfterRender,
      { onBeforeShadow, onAfterShadow } = mesh;
    mesh.onBeforeRender = (gl, scene, camera, geometry, material, group) => {
      before.call(mesh, gl, scene, camera, geometry, material, group);
      this.start(camera, geometry, group);
    };
    mesh.onAfterRender = (gl, scene, camera, geometry, material, group) => {
      this.finish(gl, geometry);
      after.call(mesh, gl, scene, camera, geometry, material, group);
    };
    mesh.onBeforeShadow = (_gl, _of, _camera, eye, geometry, _m, group) =>
      this.start(eye, geometry, group);
    mesh.onAfterShadow = (gl, _of, _camera, _eye, geometry) =>
      this.finish(gl, geometry);
    this.undo = () => {
      mesh.onBeforeRender = before;
      mesh.onAfterRender = after;
      mesh.onBeforeShadow = onBeforeShadow;
      mesh.onAfterShadow = onAfterShadow;
    };
  }

  /** Is the list still the one that was cut, and nothing else asks for a part of it? */
  whole(geometry: BufferGeometry): boolean {
    return (
      geometry.index !== this.pieces.index ||
      geometry.drawRange.count !== Infinity
    );
  }

  private start(camera: Camera, geometry: BufferGeometry, group: unknown) {
    this.now = undefined;
    // Two materials: somebody is inside this block, most of it is hidden anyway.
    if (group || this.whole(geometry)) return;
    let runs = this.runs;
    if (!this.own(camera)) {
      runs = this.other;
      this.lens.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      choose(
        this.pieces,
        planesOf(this.lens.elements, planes),
        undefined,
        runs,
      );
    }
    this.now = runs;
    // three.js draws the first run and leaves everything set up for the others.
    geometry.setDrawRange(
      runs.n ? runs.from[0]! : 0,
      runs.n ? runs.count[0]! : 0,
    );
  }

  private finish(gl: WebGLRenderer, geometry: BufferGeometry) {
    const runs = this.now;
    if (!runs) return;
    this.now = undefined;
    geometry.setDrawRange(0, Infinity);
    if (runs.n < 2) return;
    const c = gl.getContext(),
      wide = this.pieces.index.array.BYTES_PER_ELEMENT,
      type = wide === 4 ? c.UNSIGNED_INT : c.UNSIGNED_SHORT,
      multi = gl.extensions.get('WEBGL_multi_draw') as MultiDraw | null;
    if (multi) {
      for (let i = 1; i < runs.n; i += 1)
        this.offsets[i] = runs.from[i]! * wide;
      multi.multiDrawElementsWEBGL(
        c.TRIANGLES,
        runs.count,
        1,
        type,
        this.offsets,
        1,
        runs.n - 1,
      );
    } else
      for (let i = 1; i < runs.n; i += 1)
        c.drawElements(c.TRIANGLES, runs.count[i]!, type, runs.from[i]! * wide);
    gl.info.update(runs.all - runs.count[0]!, c.TRIANGLES, 1);
  }

  dispose(): void {
    this.undo();
  }
}
