// Rules of the presentation: say each phrase at the right moment, look at
// everybody, keep calm. Pure logic, unit tested.

export const ZONES = ['Left', 'Middle', 'Right'] as const;
export const PHRASES = 3;

export interface Beat {
  /** Middle of the window and half its width, 0..1. */
  at: number;
  half: number;
  /** Seconds from one end to the other. */
  period: number;
}
/** Nervous people have a smaller window. */
export function beatFor(
  slide: number,
  nerves: number,
  random: () => number,
): Beat {
  return {
    at: 0.5 + random() * 0.32,
    half: 0.115 - 0.04 * nerves,
    period: 1.95 - slide * 0.13,
  };
}
export type Timing = 'great' | 'good' | 'off';
export function timing(b: Beat, x: number): Timing {
  const d = Math.abs(x - b.at) / b.half;
  return d <= 0.38 ? 'great' : d <= 1 ? 'good' : 'off';
}

export interface Hall {
  /** How interested the three parts of the class are, 0..1. */
  interest: [number, number, number];
  /** 0 calm … 1 the voice breaks. */
  nerves: number;
  points: number;
  great: number;
  good: number;
  missed: number;
  breaks: number;
}
export const newHall = (): Hall => ({
  interest: [0.7, 0.7, 0.7],
  nerves: 0.25,
  points: 0,
  great: 0,
  good: 0,
  missed: 0,
  breaks: 0,
});
const clip = (v: number) => Math.min(1, Math.max(0, v));
export const mood = (h: Hall) =>
  (h.interest[0] + h.interest[1] + h.interest[2]) / 3;

/** Points of a phrase: a class that listens makes them worth more. */
export function speak(h: Hall, t: Timing): number {
  if (t === 'off') {
    h.missed += 1;
    h.nerves = clip(h.nerves + 0.13);
    return 0;
  }
  const great = t === 'great';
  h[great ? 'great' : 'good'] += 1;
  h.nerves = clip(h.nerves - (great ? 0.09 : 0.03));
  const won = Math.round((great ? 12 : 7) * (0.5 + mood(h)));
  h.points += won;
  return won;
}

/**
 * Time passes. `zone` is where the speaker looks (0..2, undefined: nowhere);
 * `breath` is held. True when the voice breaks.
 */
export function tickHall(
  h: Hall,
  dt: number,
  zone: number | undefined,
  breath: boolean,
): boolean {
  let bored = 0;
  for (const i of [0, 1, 2] as const) {
    const v = h.interest[i];
    h.interest[i] = clip(v + (i === zone ? 0.3 * (1.15 - v) : -0.052) * dt);
    if (h.interest[i] < 0.3) bored += 1;
  }
  h.nerves = clip(h.nerves + (breath ? -0.2 : 0.006 + bored * 0.022) * dt);
  if (h.nerves < 1) return false;
  h.breaks += 1;
  h.nerves = 0.55;
  h.points = Math.max(0, h.points - 10);
  return true;
}

export interface Choice {
  label: string;
  /** Who can do it, in words, so that the choice is not a lottery. */
  works: (h: Hall) => boolean;
  good: string;
  bad: string;
}
/** The projector hangs. */
export const HANG: readonly Choice[] = [
  {
    label: 'Turn it off and on again',
    works: () => true,
    good: 'It comes back. The class is a little bored now.',
    bad: '',
  },
  {
    label: 'Tell a joke while it starts (the class must like you)',
    works: (h) => mood(h) >= 0.55,
    good: 'Everybody laughs. Even the projector works again.',
    bad: 'Silence. Somebody coughs. The projector comes back first.',
  },
  {
    label: 'Go on without slides (you must be calm)',
    works: (h) => h.nerves <= 0.4,
    good: 'You know your topic, and everybody can see it.',
    bad: 'Umm… where was I? The slides come back just in time.',
  },
];
export function hang(h: Hall, i: number): boolean {
  const ok = HANG[i]!.works(h);
  const add = (n: number) => {
    for (const k of [0, 1, 2] as const) h.interest[k] = clip(h.interest[k] + n);
  };
  if (i === 0) add(-0.18);
  else if (ok) {
    h.points += i === 1 ? 25 : 30;
    add(i === 1 ? 0.3 : 0.15);
  } else {
    h.nerves = clip(h.nerves + 0.2);
    add(-0.12);
  }
  return ok;
}

export const TALK_GOALS = [70, 135, 200] as const;
