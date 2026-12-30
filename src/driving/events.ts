// What happens to vehicles, told to whoever wants to know: pushing, bushes, glass,
// damage, health. The objects are used again: a listener copies what it keeps.

/** Softer than this a pole only rattles (m/s): poles.ts. */
export const TOUCH = 2.5;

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
  /** It is the fire of a friend: his page says what it does to the vehicles around. */
  told?: boolean;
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
  blasts = channel<Blast>(),
  seen = channel<Crash>(),
  homes = channel<string>();

export const driveEvents = {
  crash: crashes.tell,
  onCrash: crashes.on,
  blast: blasts.tell,
  onBlast: blasts.on,
  /** A friend has crashed there: glass and noise, nothing else. */
  seen: seen.tell,
  onSeen: seen.on,
  /** The vehicle of this parking place was put back there. */
  home: homes.tell,
  onHome: homes.on,
};
