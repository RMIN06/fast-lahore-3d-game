import type { VehicleKind } from '../realism/manifest';

// How each kind is built and how it drives. Places are metres in the frame of the
// vehicle: x to the nose, y up, z to its right; the ground is at y = 0. The sizes
// are those of art/vehicles.py, the feel is ours.

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  /** Half length and half width that bump into things. */
  half: readonly [number, number];
  /** Middle of that box along x. */
  mid: number;
  height: number;
  /** Lower than this passes below the body (m). */
  clear: number;
  /** Axles along x, wheels across, wheel radius and tyre width. */
  front: number;
  rear: number;
  track: number;
  wheel: number;
  tyre: number;
  /** Tonnes: who pushes whom. */
  mass: number;
  /** Strongest pull (m/s²), top speed and top speed backwards (m/s). */
  pull: number;
  top: number;
  back: number;
  brake: number;
  /** Sideways hold of the tyres, in g. */
  grip: number;
  /** Most turn of the front wheels (rad) and how fast it comes (rad/s). */
  lock: number;
  quick: number;
  /** How fast the turning follows the wheels (rad/s²). */
  turnIn: number;
  /** How far the body leans per m/s² (rad): forward and sideways. */
  pitch: number;
  roll: number;
  /** Top speed of each gear as a share of the top speed. */
  gears: readonly number[];
  /** Where the driver sits (hips) and where one stands to get in. */
  seat: readonly [number, number, number];
  door: readonly [number, number];
}

const CAR = {
  clear: 0.24,
  tyre: 0.19,
  gears: [0.17, 0.34, 0.54, 0.78, 1.1],
} as const;

export const SPECS: Readonly<Record<VehicleKind, VehicleSpec>> = {
  hatch: {
    ...CAR,
    kind: 'hatch',
    name: 'small car',
    half: [1.82, 0.83],
    mid: 0,
    height: 1.5,
    front: 1.14,
    rear: -1.2,
    track: 0.66,
    wheel: 0.278,
    mass: 0.85,
    pull: 3.9,
    top: 21,
    back: 6,
    brake: 9,
    grip: 0.95,
    lock: 0.62,
    quick: 2.6,
    turnIn: 9,
    pitch: 0.0085,
    roll: 0.009,
    seat: [-0.2, 0.5, 0.36],
    door: [0.2, 1.35],
  },
  sedan: {
    ...CAR,
    kind: 'sedan',
    name: 'car',
    half: [2.29, 0.89],
    mid: 0,
    height: 1.46,
    front: 1.38,
    rear: -1.3,
    track: 0.72,
    wheel: 0.312,
    mass: 1.2,
    pull: 4.6,
    top: 25,
    back: 7,
    brake: 9.5,
    grip: 1,
    lock: 0.58,
    quick: 2.4,
    turnIn: 8,
    pitch: 0.0065,
    roll: 0.007,
    seat: [-0.14, 0.48, 0.38],
    door: [0.3, 1.42],
  },
  van: {
    ...CAR,
    kind: 'van',
    name: 'van',
    half: [1.71, 0.76],
    mid: 0,
    height: 1.75,
    front: 1.2,
    rear: -1.24,
    track: 0.59,
    wheel: 0.27,
    mass: 0.95,
    pull: 2.7,
    top: 17,
    back: 5,
    brake: 7,
    grip: 0.78,
    lock: 0.66,
    quick: 2,
    turnIn: 6,
    pitch: 0.012,
    roll: 0.0165,
    seat: [0.2, 0.66, 0.34],
    door: [0.46, 1.3],
  },
  suv: {
    ...CAR,
    kind: 'suv',
    name: 'jeep',
    half: [2.19, 0.94],
    mid: 0,
    height: 1.68,
    clear: 0.32,
    front: 1.32,
    rear: -1.32,
    track: 0.76,
    wheel: 0.35,
    mass: 1.7,
    pull: 4.1,
    top: 23,
    back: 7,
    brake: 8.5,
    grip: 0.88,
    lock: 0.58,
    quick: 2.1,
    turnIn: 6.5,
    pitch: 0.0105,
    roll: 0.0125,
    seat: [-0.16, 0.62, 0.4],
    door: [0.26, 1.48],
  },
  bike: {
    kind: 'bike',
    name: 'motorbike',
    // Slimmer than its bars, so it comes out of its row.
    half: [0.88, 0.2],
    mid: 0,
    height: 1.05,
    clear: 0.26,
    front: 0.6,
    rear: -0.6,
    track: 0,
    wheel: 0.285,
    tyre: 0.06,
    mass: 0.17,
    pull: 4.7,
    top: 18.5,
    back: 1.6,
    brake: 7.5,
    grip: 1.02,
    lock: 0.62,
    quick: 3.4,
    turnIn: 14,
    pitch: 0.007,
    roll: 0,
    gears: [0.24, 0.46, 0.72, 1.1],
    seat: [-0.24, 0.93, 0],
    door: [-0.1, -0.72],
  },
};

export const KMH = 3.6;
