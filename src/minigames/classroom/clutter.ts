import {
  BoxGeometry,
  BufferAttribute,
  CapsuleGeometry,
  Color,
  LatheGeometry,
  Matrix4,
  TorusGeometry,
  Vector2,
} from 'three';
import type { BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash, rng } from '../../systems/npc';
import type { Classroom, Seat } from './room';

// What students bring: books, bottles, pencil cases, a calculator, bags beside
// the chairs. Where things lie is plain maths (unit tested: they rest on the
// desk, inside its edges, clear of the hands and of each other); all of them
// together are one mesh. Own shapes.

export type Kind =
  'books' | 'bottle' | 'case' | 'calculator' | 'bag' | 'notebook';
export interface Thing {
  kind: Kind;
  /** Middle of its foot, in the room's frame. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: string;
  /** Another cover for the second book, a sticker, a cap. */
  trim: string;
}

/** Half sizes seen from above, before turning (m). */
export const FOOT: Record<Kind, readonly [x: number, z: number]> = {
  books: [0.115, 0.08],
  bottle: [0.034, 0.034],
  case: [0.09, 0.03],
  calculator: [0.04, 0.068],
  bag: [0.085, 0.15],
  notebook: [0.075, 0.104],
};
/** The far part of a desk, where no hands are: this deep (m). */
const STRIP = 0.2;
/** Writing acts keep the notebook and both arms nearer than this (m ahead of the chair). */
export const HANDS = 0.53;

const COVERS = ['#7a2f33', '#2f5d62', '#33415c', '#8a6a2f', '#4b5a3a'];
const STEEL = ['#2c6e8f', '#a33a2e', '#3c3f46', '#c9ccd0', '#3f7a55'];
const CLOTH = ['#23304f', '#3a3a3e', '#5b2f38', '#37503f', '#6a5a43'];

/** What these people brought; `bare` seats belong to people who wear their bag. */
export function clutterFor(
  room: Classroom,
  seats: readonly Seat[],
  worn: (seat: Seat) => boolean = () => false,
): Thing[] {
  const out: Thing[] = [];
  for (const seat of seats) {
    const r = rng(hash(`things:${seat.id}`));
    const pick = (list: readonly string[]) =>
      list[Math.floor(r() * list.length)]!;
    const add = (kind: Kind, x: number, y: number, z: number, turn: number) => {
      // Between two desks there is room for one bag.
      if (
        kind === 'bag' &&
        out.some(
          (t) =>
            t.kind === 'bag' &&
            Math.abs(t.x - x) < 0.2 &&
            Math.abs(t.z - z) < 0.36,
        )
      )
        return;
      out.push({
        kind,
        x,
        y,
        z,
        yaw: (r() - 0.5) * turn,
        color: pick(kind === 'bag' ? CLOTH : kind === 'books' ? COVERS : STEEL),
        trim: pick(COVERS),
      });
    };
    const desk = room.boxes.find(
      (b) =>
        (b.model === 'desk_two' || b.model === 'desk_closed') &&
        Math.abs(b.x - seat.x) < b.hx &&
        seat.z - b.z > 0 &&
        seat.z - b.z < 0.8,
    );
    if (desk) {
      const back = desk.z - desk.hz + STRIP / 2;
      if (r() < 0.62) add('books', seat.x - 0.145, desk.y1, back, 0.24);
      const middle = r();
      if (middle < 0.4) add('case', seat.x + 0.09, desk.y1, back, 0.3);
      else if (middle < 0.6)
        add('calculator', seat.x + 0.06, desk.y1, back, 0.3);
      if (r() < 0.55) add('bottle', seat.x + 0.235, desk.y1, back, 6);
      // The bag stands on the side where nobody sits.
      if (!worn(seat) && r() < 0.8)
        add('bag', seat.x + (seat.x < desk.x ? -0.38 : 0.38), 0, seat.z, 0.12);
    } else if (room.tablet && !worn(seat) && r() < 0.6)
      // Between two rows, under the chair in front there is no room: beside it.
      add('bag', seat.x - 0.37, 0, seat.z + 0.05, 0.12);
  }
  return out;
}

/** Bottles and books beside the computers; `half` is half the width of a place. */
export function labClutter(
  seats: readonly Seat[],
  half: number,
  top = 0.76,
): Thing[] {
  const out: Thing[] = [];
  for (const seat of seats) {
    const r = rng(hash(`things:${seat.id}`));
    const pick = (list: readonly string[]) =>
      list[Math.floor(r() * list.length)]!;
    if (r() < 0.5)
      out.push({
        kind: 'bottle',
        x: seat.x - half + 0.055,
        y: top,
        z: seat.z - 0.62,
        yaw: r() * 6,
        color: pick(STEEL),
        trim: pick(COVERS),
      });
    if (half > 0.5 && r() < 0.6)
      out.push({
        kind: 'notebook',
        x: seat.x - half + 0.13,
        y: top,
        z: seat.z - 0.43,
        yaw: (r() - 0.5) * 0.3,
        color: pick(COVERS),
        trim: pick(COVERS),
      });
  }
  return out;
}

const colour = new Color();
/** One colour for a whole part; only what all parts have is kept. */
function paint(g: BufferGeometry, c: string): BufferGeometry {
  const plain = g.index ? g.toNonIndexed() : g;
  if (plain !== g) g.dispose();
  plain.deleteAttribute('uv');
  colour.set(c);
  const n = plain.getAttribute('position').count;
  const list = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) colour.toArray(list, i * 3);
  return plain.setAttribute('color', new BufferAttribute(list, 3));
}
const box = (
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  c: string,
) => paint(new BoxGeometry(w, h, d).translate(x, y, z), c);

/** Covers and pages of a closed book that lies on its back. */
function book(
  w: number,
  h: number,
  d: number,
  y: number,
  turn: number,
  c: string,
) {
  return [
    box(w, 0.003, d, 0, y + 0.0015, 0, c),
    box(w, 0.003, d, 0, y + h - 0.0015, 0, c),
    box(w, h, 0.004, 0, y + h / 2, d / 2 - 0.002, c),
    box(w - 0.008, h - 0.006, d - 0.008, 0, y + h / 2, 0, '#e8e1cf'),
  ].map((g) => g.rotateY(turn));
}

const SHAPES: Record<Kind, (t: Thing) => BufferGeometry[]> = {
  books: ({ color, trim, yaw }) => [
    ...book(0.215, 0.03, 0.15, 0, 0, color),
    ...book(0.195, 0.022, 0.135, 0.03, yaw * 0.7, trim),
  ],
  notebook: ({ color }) => [
    box(0.15, 0.009, 0.208, 0, 0.0045, 0, '#e8e1cf'),
    box(0.15, 0.0015, 0.208, 0, 0.0097, 0, color),
    box(0.08, 0.0006, 0.045, 0, 0.0107, -0.045, '#efe9da'),
  ],
  bottle: ({ color }) => [
    paint(
      new LatheGeometry(
        [
          [0, 0],
          [0.031, 0],
          [0.033, 0.004],
          [0.033, 0.15],
          [0.03, 0.166],
          [0.019, 0.178],
          [0.018, 0.186],
        ].map(([x, y]) => new Vector2(x, y)),
        18,
      ),
      color,
    ),
    paint(
      new LatheGeometry(
        [
          [0.0205, 0.183],
          [0.0205, 0.208],
          [0.018, 0.211],
          [0, 0.211],
        ].map(([x, y]) => new Vector2(x, y)),
        18,
      ),
      '#22252b',
    ),
  ],
  case: ({ color, trim }) => [
    paint(
      new CapsuleGeometry(0.027, 0.12, 4, 12)
        .rotateZ(Math.PI / 2)
        .scale(1, 0.85, 1)
        .translate(0, 0.023, 0),
      color,
    ),
    box(0.12, 0.002, 0.004, 0, 0.0462, 0, trim),
  ],
  calculator: () => [
    box(0.076, 0.013, 0.13, 0, 0.0065, 0, '#2a2d33'),
    box(0.06, 0.001, 0.026, 0, 0.0136, -0.042, '#9fb09a'),
    ...Array.from({ length: 16 }, (_, i) =>
      box(
        0.011,
        0.002,
        0.009,
        -0.024 + (i % 4) * 0.016,
        0.014,
        -0.012 + Math.floor(i / 4) * 0.019,
        i % 4 === 3 ? '#c98a3c' : '#d9dadb',
      ),
    ),
  ],
  bag: ({ color }) => {
    const dark = `#${colour.set(color).multiplyScalar(0.55).getHexString()}`;
    return [
      paint(
        new RoundedBoxGeometry(0.15, 0.4, 0.28, 3, 0.05).translate(0, 0.2, 0),
        color,
      ),
      paint(
        new RoundedBoxGeometry(0.05, 0.19, 0.22, 2, 0.022).translate(
          0.066,
          0.13,
          0,
        ),
        dark,
      ),
      paint(
        new TorusGeometry(0.035, 0.007, 6, 14, Math.PI)
          .rotateY(Math.PI / 2)
          .translate(-0.02, 0.394, 0),
        dark,
      ),
      // The zip runs over the top.
      box(0.004, 0.003, 0.2, 0.03, 0.4, 0, '#b9bcc2'),
    ];
  },
};

const place = new Matrix4();
/** All of it in one shape; undefined when nobody brought anything. */
export function clutterShape(
  things: readonly Thing[],
): BufferGeometry | undefined {
  if (!things.length) return undefined;
  const parts = things.flatMap((t) => {
    place.makeRotationY(t.yaw).setPosition(t.x, t.y + 0.0008, t.z);
    return SHAPES[t.kind](t).map((g) => g.applyMatrix4(place));
  });
  const whole = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return whole;
}
