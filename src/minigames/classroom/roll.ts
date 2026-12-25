// Rules of the attendance rush: which name is read when, how much time is fair
// for the way, and how it ends. Pure logic, unit tested.

type Vec3 = readonly [number, number, number];

/** First names for the register; invented people, nobody real is meant. */
export const REGISTER = [
  'Adeel',
  'Aiman',
  'Anum',
  'Areeba',
  'Asad',
  'Babar',
  'Bilal',
  'Danish',
  'Dua',
  'Faiza',
  'Fahad',
  'Farhan',
  'Hamza',
  'Hareem',
  'Haris',
  'Hira',
  'Huda',
  'Iqra',
  'Jawad',
  'Junaid',
  'Kamran',
  'Kiran',
  'Laiba',
  'Maham',
  'Mehak',
  'Mina',
  'Nabeel',
  'Nimra',
  'Noor',
  'Omar',
  'Rabia',
  'Rafay',
  'Rida',
  'Saad',
  'Saim',
  'Sana',
  'Shahzaib',
  'Sobia',
  'Taimoor',
  'Tipu',
  'Umer',
  'Usman',
  'Wajiha',
  'Waleed',
  'Yasir',
  'Zain',
  'Zara',
  'Zoya',
] as const;

/** Seconds between two names. */
export const PACE = 2;
/** The own name is read three times, this far apart (s). */
export const CALL_AGAIN = 3.2;
export const CALLS = 3;
/** A friend can talk the teacher into waiting once (s). */
export const EXCUSE = 7;
/** Between these walking distances a run is worth it (m). */
export const NEAR = 70,
  FAR = 260;

export const lengthOf = (path: readonly Vec3[]) =>
  path.reduce((n, p, i) => {
    const q = path[i - 1];
    return q ? n + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) : n;
  }, 0);

/** What a normal runner loses at people, water and the door (s). */
export const COST = { crowd: 0.7, wet: 2.2, door: 1.6 } as const;

/**
 * Seconds until the own name is read: the way at a run that is not perfect,
 * plus stairs, a look around and what stands in the way. Without arrows there
 * is more time.
 */
export function fairSeconds(
  path: readonly Vec3[],
  sprint: number,
  arrows: boolean,
  trouble = 0,
): number {
  let climb = 0;
  for (let i = 1; i < path.length; i += 1)
    climb += Math.abs(path[i]![1] - path[i - 1]![1]);
  const run = lengthOf(path) / (sprint * 0.88) + climb * 0.4 + trouble;
  return Math.round(arrows ? run + 2 : run * 1.35 + 15);
}

export interface Roll {
  names: string[];
  /** Place of the player in the list. */
  mine: number;
  /** Names read so far. */
  read: number;
  /** Seconds to the next name. */
  next: number;
  /** How often the own name has been read. */
  calls: number;
  excused: boolean;
  over: 'present' | 'late' | 'absent' | undefined;
}

export function newRoll(
  me: string,
  seconds: number,
  random: () => number,
): Roll {
  const others = REGISTER.filter((n) => n !== me);
  const before = Math.min(others.length - 3, Math.floor(seconds / PACE));
  const picked = [...others];
  for (let i = picked.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [picked[i], picked[j]] = [picked[j]!, picked[i]!];
  }
  // A long way can need more names than there are: then a slower start.
  const extra = seconds - before * PACE;
  return {
    names: [...picked.slice(0, before), me, ...picked.slice(before)],
    mine: before,
    read: 0,
    next: Math.max(0.5, extra),
    calls: 0,
    excused: false,
    over: undefined,
  };
}

export type RollEvent =
  | { what: 'name'; name: string; number: number }
  | { what: 'you'; call: number }
  | { what: 'absent' };

/** Time passes at the front of the class. */
export function tickRoll(r: Roll, dt: number): RollEvent | undefined {
  if (r.over) return undefined;
  r.next -= dt;
  if (r.next > 0) return undefined;
  if (r.read < r.mine) {
    const name = r.names[r.read]!;
    r.read += 1;
    r.next += PACE;
    return { what: 'name', name, number: r.read };
  }
  if (r.calls >= CALLS) {
    r.over = 'absent';
    return { what: 'absent' };
  }
  r.calls += 1;
  r.next += CALL_AGAIN;
  return { what: 'you', call: r.calls };
}

/** Seconds until the own name is read the first time. */
export const secondsLeft = (r: Roll) =>
  r.calls > 0 ? 0 : Math.max(0, r.next + (r.mine - r.read) * PACE);
/** Seconds until "absent". */
export const graceLeft = (r: Roll) =>
  r.calls === 0 ? CALLS * CALL_AGAIN : r.next + (CALLS - r.calls) * CALL_AGAIN;

export function excuse(r: Roll): boolean {
  if (r.excused || r.over) return false;
  r.excused = true;
  r.next += EXCUSE;
  return true;
}

export function arrive(r: Roll) {
  if (!r.over) r.over = r.calls === 0 ? 'present' : 'late';
}

export const rollStars = (r: Roll, spare: number) =>
  r.over === 'absent'
    ? 0
    : r.over === 'late'
      ? 1
      : spare > 8 && !r.excused
        ? 3
        : 2;

/** A place `ahead` metres along a path; false when the path is shorter. */
export function along(
  path: readonly Vec3[],
  ahead: number,
  out: { x: number; y: number; z: number; yaw: number },
): boolean {
  let left = ahead;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1]!,
      b = path[i]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (left <= d && d > 0) {
      const k = left / d;
      out.x = a[0] + (b[0] - a[0]) * k;
      out.y = a[1] + (b[1] - a[1]) * k;
      out.z = a[2] + (b[2] - a[2]) * k;
      out.yaw = Math.atan2(-(b[0] - a[0]), -(b[2] - a[2]));
      return true;
    }
    left -= d;
  }
  return false;
}
