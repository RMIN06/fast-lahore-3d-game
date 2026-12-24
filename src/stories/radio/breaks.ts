// What the campus radio plays between two letters: sounds of the campus and
// two rhythms on the duff, all from the game's own sound library. player.ts
// makes them heard; what the producer says about them is in radio.json.

export interface Break {
  id: 'canteen' | 'rain' | 'birds' | 'stairs' | 'rickshaw';
  title: string;
  kind: 'Campus' | 'Duff';
  /** A long loop of the sound library, and how loud (1 = as in the world). */
  loop: string;
  gain: number;
  /** Single sounds over it, one about every `every` seconds. */
  singles?: { names: readonly string[]; every: number; gain: number };
}

export const BREAKS: readonly Break[] = [
  {
    id: 'canteen',
    title: 'Canteen at Break Time',
    kind: 'Campus',
    loop: 'murmur',
    gain: 1.3,
    singles: {
      names: ['cup', 'spoon', 'cup', 'plates', 'chair'],
      every: 1.5,
      gain: 0.9,
    },
  },
  {
    id: 'rain',
    title: 'Rain on the Roof',
    kind: 'Campus',
    loop: 'rain',
    gain: 1.2,
  },
  {
    id: 'birds',
    title: 'Garden, Early',
    kind: 'Campus',
    loop: 'leaves',
    gain: 1.5,
    singles: {
      names: ['sparrow', 'bulbul', 'dove', 'sparrow', 'myna'],
      every: 1.7,
      gain: 1,
    },
  },
  {
    id: 'stairs',
    title: 'Third Floor, No Lift',
    kind: 'Duff',
    loop: 'rhythm-long-way',
    gain: 0.75,
  },
  {
    id: 'rickshaw',
    title: 'No Brakes',
    kind: 'Duff',
    loop: 'rhythm-at-the-gate',
    gain: 0.75,
  },
];
