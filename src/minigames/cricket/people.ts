// Who plays: invented first names, each with a way of playing. Small numbers
// around 1, so a whole team can be read at a glance.

export type BallKind =
  | 'fast'
  | 'swing'
  | 'offspin'
  | 'legspin'
  | 'yorker'
  | 'bouncer'
  | 'slower'
  | 'googly';

export interface Bowler {
  name: string;
  /** What he has; one that stands here twice comes twice as often. */
  kinds: readonly BallKind[];
  /** Share of the normal time the ball needs (less is faster). */
  time: number;
  /** How far balls land from where they were meant to (m, one sigma). */
  scatter: number;
  /** What he likes: short balls 1, full ones −1. */
  taste: number;
  note: string;
}
export interface Batter {
  name: string;
  /** Speed between the wickets (m/s). */
  legs: number;
  /** Power of the shots. */
  power: number;
  /** 0 stays on the ground, 1 goes for everything. */
  risk: number;
  /** Side he likes: −1 leg, 1 off. */
  side: number;
  /** Timing: less is better. */
  hands: number;
  note: string;
}

export const BOWLERS: readonly Bowler[] = [
  {
    name: 'Danial',
    kinds: ['fast', 'fast', 'bouncer', 'yorker', 'slower', 'swing'],
    time: 0.94,
    scatter: 0.42,
    taste: 0.5,
    note: 'fast, with bouncers and yorkers',
  },
  {
    name: 'Rafay',
    kinds: ['offspin', 'offspin', 'offspin', 'legspin', 'googly'],
    time: 1,
    scatter: 0.26,
    taste: -0.1,
    note: 'off spin, very exact',
  },
  {
    name: 'Shayan',
    kinds: ['swing', 'swing', 'yorker', 'slower', 'fast'],
    time: 0.98,
    scatter: 0.34,
    taste: -0.5,
    note: 'full and swinging away',
  },
  {
    name: 'Moiz',
    kinds: ['legspin', 'legspin', 'googly', 'googly', 'fast'],
    time: 1.02,
    scatter: 0.45,
    taste: 0,
    note: 'leg spin, googly and a quick one',
  },
];

export const THEM: readonly Batter[] = [
  {
    name: 'Taimoor',
    legs: 6.3,
    power: 1,
    risk: 0.45,
    side: 0.3,
    hands: 0.95,
    note: 'drives',
  },
  {
    name: 'Sarim',
    legs: 6.7,
    power: 0.94,
    risk: 0.25,
    side: -0.2,
    hands: 0.9,
    note: 'steals singles',
  },
  {
    name: 'Zohaib',
    legs: 5.9,
    power: 1.06,
    risk: 0.8,
    side: -0.6,
    hands: 1.1,
    note: 'hits to leg',
  },
  {
    name: 'Haris',
    legs: 6.4,
    power: 0.98,
    risk: 0.4,
    side: 0.6,
    hands: 1,
    note: 'cuts',
  },
  {
    name: 'Fahad',
    legs: 6.1,
    power: 1.03,
    risk: 0.65,
    side: 0,
    hands: 1.15,
    note: 'straight and high',
  },
  {
    name: 'Ahsan',
    legs: 6.2,
    power: 0.92,
    risk: 0.5,
    side: 0,
    hands: 1.35,
    note: 'last man',
  },
];

/** Your own side: you play all of them, only the legs differ. */
export const US: readonly Batter[] = [
  ['You', 6.4],
  ['Saad', 6.6],
  ['Umair', 6.2],
  ['Hassan', 6.5],
  ['Talha', 6.1],
  ['Waqas', 5.9],
].map(([name, legs]) => ({
  name: name as string,
  legs: legs as number,
  power: 1,
  risk: 0.5,
  side: 0,
  hands: 1,
  note: '',
}));
