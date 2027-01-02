import type { Flight, Slope } from './grand-stair';
import type { Opening } from './interior';

/**
 * Railed openings along the middle of a wide corridor, with a way left and right of them,
 * and straight flights that go down through some of them. The drawing
 * (src/realism/rooms-stairs.ts) and the colliders both come from here.
 * Settings: `wells` in data/details/interiors.json. Pure maths, no rendering.
 */
export interface CorridorWellsSpec {
  /** Floor with the openings; the flights lead to the floor below it. */
  floor: string;
  /** Width of every opening (m). */
  width: number;
  /** Ends of the plain openings along u (m). */
  openings: readonly (readonly [number, number])[];
  /** `top`: u of the top step; `down`: the way it goes down along u; `run`: level length; `end`: far end of its opening. */
  stairs: readonly {
    top: number;
    down: 1 | -1;
    run: number;
    risers: number;
    end: number;
  }[];
}
export type MiddleFlight = Flight;

type Point = [number, number];

/** Height of the rail beside the steps over the slope. */
const RAIL = 1.05,
  DECK = 0.22,
  /** Free height below the flight; the lower part of it is walled up. */
  HEADROOM = 2;

/** `mid`: middle of the corridor; `y0` and `y1`: the floor below and the floor of the openings. */
export function corridorWells(
  spec: CorridorWellsSpec,
  mid: number,
  y0: number,
  y1: number,
) {
  const half = spec.width / 2,
    band = { v0: mid - half, v1: mid + half };
  const openings: { rect: Opening }[] = [],
    rails: [Point, Point][] = [],
    flights: MiddleFlight[] = [];
  for (const [u0, u1] of spec.openings) {
    const rect: Opening = {
      u0,
      u1,
      ...band,
      corner: half,
      round: true,
      grid: true,
    };
    openings.push({ rect });
    // One straight rail a side and a few short ones round each end.
    const N = 6,
      ring = (
        [
          [u1 - half, -90],
          [u0 + half, 90],
        ] as const
      ).flatMap(([u, from]) =>
        Array.from({ length: N + 1 }, (_, i): Point => {
          const a = ((from + (180 * i) / N) * Math.PI) / 180;
          return [u + Math.cos(a) * half, mid + Math.sin(a) * half];
        }),
      );
    ring.forEach((a, i) => rails.push([a, ring[(i + 1) % ring.length]!]));
  }
  for (const { top, down, run, risers, end } of spec.stairs) {
    openings.push({
      rect: { u0: Math.min(top, end), u1: Math.max(top, end), ...band },
    });
    rails.push(
      [
        [top, band.v0],
        [end, band.v0],
      ],
      [
        [top, band.v1],
        [end, band.v1],
      ],
      [
        [end, band.v0],
        [end, band.v1],
      ],
    );
    flights.push({
      from: [top + down * run, mid],
      to: [top, mid],
      y0,
      y1,
      width: spec.width - 0.24,
      risers,
    });
  }
  return { openings, rails, flights };
}

/** How far from the foot nobody can stand below the flight (m). */
export function closedPart(f: MiddleFlight): number {
  const run = Math.abs(f.to[0] - f.from[0]);
  return Math.min(run, ((HEADROOM + DECK) * run) / (f.y1 - f.y0));
}

/** Steps, rails and the walled part below, as sloping boxes. */
export function middleSlopes(f: MiddleFlight): Slope[] {
  const half = f.width / 2,
    way = Math.sign(f.to[0] - f.from[0]),
    run = Math.abs(f.to[0] - f.from[0]),
    slope = (f.y1 - f.y0) / run,
    closed = closedPart(f);
  const piece = (a: number, b: number, v: number) => ({
    from: [f.from[0] + way * a, v] as Point,
    to: [f.from[0] + way * b, v] as Point,
    y0: f.y0 + slope * a,
    y1: f.y0 + slope * b,
  });
  return [
    { ...piece(0, run, f.from[1]), width: f.width, low: DECK, high: 0 },
    ...[-1, 1].flatMap((s) => {
      const v = f.from[1] + s * half;
      return [
        // Beside the steps, starting where its top does not stand out before the first one.
        {
          ...piece(RAIL * slope * 0.5, run, v),
          width: 0.12,
          low: 0.1,
          high: RAIL,
        },
        // The walled part: nobody walks in under the low steps.
        { ...piece(0.3, closed, v), width: 0.12, low: HEADROOM, high: 0 },
      ];
    }),
    {
      from: [f.from[0] + way * closed, f.from[1] - half],
      to: [f.from[0] + way * closed, f.from[1] + half],
      y0: f.y0,
      y1: f.y0,
      width: 0.12,
      low: 0,
      high: HEADROOM,
    },
  ];
}

/** Whether feet at local (u, v) and height y stand on the steps. */
export function onMiddleFlight(
  f: MiddleFlight,
  u: number,
  v: number,
  y: number,
): boolean {
  const x = (u - f.from[0]) / (f.to[0] - f.from[0]);
  return (
    x >= 0 &&
    x <= 1 &&
    Math.abs(v - f.from[1]) <= f.width / 2 &&
    Math.abs(y - f.y0 - (f.y1 - f.y0) * x) < 0.5
  );
}
