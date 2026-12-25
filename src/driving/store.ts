import { create } from 'zustand';
import type { VehicleKind } from '../realism/manifest';

/** What the screen shows of driving; written about ten times a second, never per picture. */
export interface DriveState {
  /** The keys are those of a vehicle. */
  on: boolean;
  kind: VehicleKind | undefined;
  /** km/h on the dial. */
  speed: number;
  gear: string;
  lights: boolean;
  hand: boolean;
  /** Seconds since the start: the keys show at first. */
  keys: boolean;
  hint: string;
  /** What the number keys do here: the ways of the car ramp. */
  offer: readonly string[];
}
export const useDriveStore = create<DriveState>(() => ({
  on: false,
  kind: undefined,
  speed: 0,
  gear: 'N',
  lights: false,
  hand: false,
  keys: false,
  hint: '',
  offer: [],
}));
