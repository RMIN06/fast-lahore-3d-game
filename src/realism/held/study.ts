import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HeldRecord } from './types';

// Things that the acts of `study` hold or have before them on the table: a pen, a
// marker, a book, a notebook. Own shapes, no pictures; the lines on the paper are
// thin strips, not words. Owned by the branch of that pack.

type Point = readonly [number, number, number];

const PAPER = '#f1ebdc',
  INK = '#8b8780',
  BLUE_INK = '#30457f',
  COVER = '#7a2f33';
/** Half a book: the width and height of a page (m). */
const PAGE_W = 0.137,
  PAGE_H = 0.2;

function paint(geometry: BufferGeometry, colour: string): BufferGeometry {
  const { r, g, b } = new Color(colour);
  const n = geometry.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) colors.set([r, g, b], i * 3);
  geometry.deleteAttribute('uv');
  return geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

/** Flat four-cornered faces, seen from the side where the corners run counter-clockwise. */
function faces(
  list: readonly (readonly [Point, Point, Point, Point])[],
  colour: string,
): BufferGeometry {
  const at = list.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flat());
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(at, 3));
  shape.computeVertexNormals();
  return paint(shape, colour);
}

/** A strip on a page, lying with its face up. */
const strip = (
  x0: number,
  x1: number,
  z: number,
  y: (x: number) => number,
  wide: number,
): readonly [Point, Point, Point, Point] => [
  [x0, y(x0), z + wide],
  [x1, y(x1), z + wide],
  [x1, y(x1), z - wide],
  [x0, y(x0), z - wide],
];

/** Lines of different lengths, as print looks from two metres away. */
function lines(
  from: number,
  width: number,
  z0: number,
  step: number,
  count: number,
  y: (x: number) => number,
  wide: number,
) {
  return Array.from({ length: count }, (_, i) => {
    const short = i % 6 === 5 ? 0.45 : i % 4 === 2 ? 0.92 : 1;
    return strip(from, from + width * short, z0 + i * step, y, wide);
  });
}

/** An open book on its back: pages up (+y), its head away from the reader (-z). */
function openBook(): BufferGeometry {
  // The leaves rise a little to both sides of the fold, then fall to the edge.
  const up = (x: number) => {
    const t = Math.min(1, Math.abs(x) / PAGE_W);
    return 0.006 + 0.011 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.05));
  };
  const cuts = [0, 0.2, 0.45, 0.72, 1].map((t) => t * PAGE_W);
  const h = PAGE_H / 2;
  const leaves: [Point, Point, Point, Point][] = [];
  const rims: [Point, Point, Point, Point][] = [];
  for (const side of [-1, 1])
    for (let i = 0; i < cuts.length - 1; i += 1) {
      const [a, b] = [side * cuts[i]!, side * cuts[i + 1]!].sort(
        (p, q) => p - q,
      ) as [number, number];
      leaves.push([
        [a, up(a), h],
        [b, up(b), h],
        [b, up(b), -h],
        [a, up(a), -h],
      ]);
      for (const s of [1, -1]) {
        const [p, q] = s > 0 ? [a, b] : [b, a];
        rims.push([
          [p, 0.003, s * h],
          [q, 0.003, s * h],
          [q, up(q), s * h],
          [p, up(p), s * h],
        ]);
      }
    }
  for (const side of [-1, 1]) {
    const x = side * PAGE_W;
    rims.push([
      [x, 0.003, side * h],
      [x, 0.003, -side * h],
      [x, up(x), -side * h],
      [x, up(x), side * h],
    ]);
  }
  const print = [-1, 1].flatMap((side) =>
    lines(
      side < 0 ? -PAGE_W + 0.014 : 0.022,
      PAGE_W - 0.036,
      -h + 0.024,
      0.0125,
      13,
      (x) => up(x) + 0.0008,
      0.0016,
    ),
  );
  const o = 0.005;
  const [w, d] = [PAGE_W + o, h + o];
  const cover: [Point, Point, Point, Point][] = [
    [
      [-w, 0.003, d],
      [w, 0.003, d],
      [w, 0.003, -d],
      [-w, 0.003, -d],
    ],
    [
      [-w, 0.0005, -d],
      [w, 0.0005, -d],
      [w, 0.0005, d],
      [-w, 0.0005, d],
    ],
  ];
  return mergeGeometries([
    faces(leaves, PAPER),
    faces(rims, '#d8d0bd'),
    faces(print, INK),
    faces(cover, COVER),
  ]);
}

/** One leaf on its way over, hinged at the fold (0, 0, 0), seen from both sides. */
function leaf(): BufferGeometry {
  const h = PAGE_H / 2;
  const bow = (x: number) => 0.012 * Math.sin((Math.PI * x) / PAGE_W);
  const list: [Point, Point, Point, Point][] = [];
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * PAGE_W,
      b = ((i + 1) / 4) * PAGE_W;
    const [p, q, r, s]: [Point, Point, Point, Point] = [
      [a, bow(a), h],
      [b, bow(b), h],
      [b, bow(b), -h],
      [a, bow(a), -h],
    ];
    list.push([p, q, r, s], [s, r, q, p]);
  }
  return faces(list, PAPER);
}

/** A ruled notebook, half written on; the middle of the page at 0, 0, 0. */
function notebook(): BufferGeometry {
  const w = 0.075,
    h = 0.104,
    y = 0.009;
  const top = (): number => y + 0.0007;
  const sides: [Point, Point, Point, Point][] = [
    [
      [-w, 0, h],
      [w, 0, h],
      [w, y, h],
      [-w, y, h],
    ],
    [
      [w, 0, -h],
      [-w, 0, -h],
      [-w, y, -h],
      [w, y, -h],
    ],
    [
      [w, 0, h],
      [w, 0, -h],
      [w, y, -h],
      [w, y, h],
    ],
    [
      [-w, 0, -h],
      [-w, 0, h],
      [-w, y, h],
      [-w, y, -h],
    ],
  ];
  return mergeGeometries([
    faces([strip(-w, w, 0, () => y, h)], PAPER),
    faces(sides, '#2f5d62'),
    faces(
      lines(-w + 0.012, 2 * w - 0.02, -h + 0.02, 0.0115, 7, top, 0.0014),
      BLUE_INK,
    ),
    faces(
      lines(-w + 0.012, 2 * w - 0.02, 0.012, 0.0115, 7, top, 0.0005),
      '#b9c3cf',
    ),
  ]);
}

/**
 * A pen or marker along y, held at 0, 0, 0.
 * @param point from the fingers down to the point; `end` from them up to the end (m)
 */
function stick(
  radius: number,
  point: number,
  end: number,
  body: string,
  tip: string,
  sides = 7,
): BufferGeometry {
  const cone = radius * 3.2;
  const shaft = new CylinderGeometry(
    radius,
    radius,
    end + point - cone,
    sides,
  ).translate(0, (end - point + cone) / 2, 0);
  const nib = new CylinderGeometry(
    radius,
    radius * 0.18,
    cone,
    sides,
    1,
  ).translate(0, -point + cone / 2, 0);
  const cap = new CylinderGeometry(
    radius * 1.12,
    radius * 1.12,
    0.012,
    sides,
  ).translate(0, end - 0.006, 0);
  return mergeGeometries([
    paint(shaft, body),
    paint(nib, tip),
    paint(cap, tip),
  ]);
}

export const STUDY_HELD: HeldRecord<'study'> = {
  'study.pen': () => stick(0.0042, 0.036, 0.105, '#e9e9ea', '#1f3f8f'),
  'study.marker': () => stick(0.0085, 0.036, 0.095, '#f2f2f0', '#1c4f9c', 9),
  'study.book': openBook,
  /** The same book held up: its pages look at the reader (+z), its head is up (+y). */
  'study.bookUp': () => openBook().rotateX(Math.PI / 2),
  'study.leaf': leaf,
  'study.notebook': notebook,
};
