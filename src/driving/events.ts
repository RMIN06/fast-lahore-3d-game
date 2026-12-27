// What happens to vehicles, told to whoever wants to know: pushing, bushes, glass,
// damage, health. The objects are used again: a listener copies what it keeps.

export type Struck = 'wall' | 'vehicle' | 'bush' | 'thing';
export interface Crash {
  /** `home ?? id` of the vehicle, so that it stays the same when it is taken. */
  vehicle: string;
  driven: boolean;
  /** Along the normal, before the hit (m/s). */
  speed: number;
  x: number;
  /** The ground under the vehicle. */
  y: number;
  z: number;
  /** Out of the obstacle, level. */
  nx: number;
  nz: number;
  what: Struck;
  /** The other vehicle, named in the same way. */
  other?: string | undefined;
}
export interface Blast {
  x: number;
  y: number;
  z: number;
  radius: number;
  vehicle: string;
}

function channel<T>() {
  const ears = new Set<(told: T) => void>();
  return {
    tell: (told: T): void => ears.forEach((f) => f(told)),
    on: (f: (told: T) => void): (() => void) => {
      ears.add(f);
      return () => void ears.delete(f);
    },
  };
}
const crashes = channel<Crash>(),
  blasts = channel<Blast>();

export const driveEvents = {
  crash: crashes.tell,
  onCrash: crashes.on,
  blast: blasts.tell,
  onBlast: blasts.on,
};
