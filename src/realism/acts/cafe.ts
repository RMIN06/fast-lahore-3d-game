import type { HeldName } from '../held/types';
import type { SoundId } from '../../systems/audio-events';
import type { ActRecord, ActSound, HeldSpec } from './types';

/** Acts of the pack `cafe` (art/acts_cafe.py). Owned by the branch of that pack. */

type Place = Pick<HeldSpec, 'at' | 'turn'>;
/** Between the fingertips, pointing away from them (PINCHED and AIM in art/acts_cafe.py). */
const PINCHED: Place = { at: [0.024, 0.017, -0.049], turn: [0, 55, 0] };

// Where things stand before somebody sitting at a cafe table: x to the right,
// y up from the floor, -z ahead. The hands of the clips take them from here.
const CUP: Place = { at: [0.162, 0.79, -0.437], turn: [0, 70, 0] };
const TEASPOON: Place = { at: [0.19, 0.761, -0.421], turn: [0, 97, 0] };
const PLATE: Place = { at: [0, 0.755, -0.45] };
const SAMOSA: Place = { at: [0.035, 0.782, -0.44], turn: [15, -35, 0] };
const SPOON: Place = { at: [0.089, 0.84, -0.356], turn: [-160, 28, 127] };
const ROLL: Place = { at: [0, 0.789, -0.45], turn: [-77, 8, 95] };
const NAPKIN: Place = { at: [0.2, 0.758, -0.4], turn: [0, 60, 0] };
const FRIES: Place = { at: [0.22, 0.755, -0.48] };

const lies = (
  thing: HeldName,
  place: Place,
  until?: number,
  from?: number,
): HeldSpec => ({
  thing,
  hand: 'seat',
  ...place,
  ...(from === undefined ? {} : { from }),
  ...(until === undefined ? {} : { until }),
});
const pinch = (thing: HeldName, from: number, until: number): HeldSpec => ({
  thing,
  hand: 'r',
  ...PINCHED,
  from,
  until,
});
/** Taken from its place, put back there. */
const cup = (take: number, give: number): HeldSpec[] => [
  lies('cafe.cup', CUP, take),
  { thing: 'cafe.cup', hand: 'r', from: take, until: give },
  lies('cafe.cup', CUP, undefined, give),
];

const tea = (
  clip: string,
  take: number,
  give: number,
  sips: readonly ActSound[],
  talk = false,
) => ({
  clip,
  posture: 'sit' as const,
  loop: false,
  touches: 'table' as const,
  held: cup(take, give),
  sounds: [...sips, { id: 'cup' as const, at: give - 0.05, strength: 0.4 }],
  ...(talk ? { talk } : {}),
});
const heard = (id: SoundId, strength: number, ...times: number[]) =>
  times.map((at): ActSound => ({ id, at, strength }));
const food = (
  clip: string,
  held: HeldSpec[],
  sounds: readonly ActSound[] = [],
) => ({
  clip,
  posture: 'sit' as const,
  loop: false,
  touches: 'table' as const,
  held,
  sounds,
});
const roll = (whole: HeldName) =>
  food('Roll', [
    lies(whole, ROLL, 1.05),
    { thing: whole, hand: 'r', from: 1.05, until: 2.8 },
    { thing: 'cafe.roll-bitten', hand: 'r', from: 2.8, until: 6.8 },
    lies('cafe.roll-bitten', ROLL, undefined, 6.8),
  ]);
const fries = (clip: string) =>
  food(clip, [pinch('cafe.fry', 1.05, 2.08), pinch('cafe.fry', 3.3, 4.33)]);
const paper = (clip: string, talk = false) => ({
  clip,
  posture: 'stand' as const,
  loop: true,
  touches: 'mouth' as const,
  ...(clip === 'PaperSip' ? { sounds: heard('sip', 0.4, 2.1) } : {}),
  held: { thing: 'cafe.paper' as const, hand: 'r' as const },
  ...(talk ? { talk } : {}),
});

export const CAFE_ACTS = {
  'cafe.sip': tea('SipBlow', 0.95, 6.4, [
    ...heard('blow', 0.5, 1.95, 3.15),
    ...heard('sip', 0.4, 4.55),
  ]),
  'cafe.slurp': tea('SipLoud', 0.85, 5.7, heard('sip', 0.9, 2.5)),
  'cafe.gulp': tea('Gulps', 0.7, 4, heard('sip', 0.45, 1.75)),
  'cafe.warm': tea('Warm', 0.95, 7.7, heard('sip', 0.4, 4.6)),
  'cafe.tell': tea('CupTalk', 0.95, 7.5, [], true),
  'cafe.stir': food(
    'Stir',
    [
      lies('cafe.spoon', TEASPOON, 0.9),
      pinch('cafe.spoon', 0.9, 4.72),
      lies('cafe.spoon', TEASPOON, undefined, 4.72),
    ],
    heard('spoon', 0.6, 2.0, 3.1),
  ),
  'cafe.samosa': food('Samosa', [
    lies('cafe.samosa', SAMOSA, 1.02),
    pinch('cafe.samosa', 1.02, 3.05),
    pinch('cafe.samosa-bitten', 3.05, 5.9),
  ]),
  'cafe.rice': food(
    'Rice',
    [
      lies('cafe.spoon', SPOON, 0.92),
      pinch('cafe.spoon', 0.92, 1.35),
      pinch('cafe.spoon-full', 1.35, 2.5),
      pinch('cafe.spoon', 2.5, 5.05),
      pinch('cafe.spoon-full', 5.05, 6.15),
      pinch('cafe.spoon', 6.15, 7.48),
      lies('cafe.spoon', SPOON, undefined, 7.48),
    ],
    heard('spoon', 0.3, 1.2, 4.9),
  ),
  'cafe.roti': food('Roti', [pinch('cafe.bite', 1.75, 3.82)]),
  'cafe.fries': fries('Fries'),
  'cafe.share': fries('FriesAcross'),
  'cafe.roll': roll('cafe.roll'),
  'cafe.roll-on': roll('cafe.roll-bitten'),
  'cafe.wipe': food('Wipe', [
    lies('cafe.napkin', NAPKIN, 0.82),
    pinch('cafe.napkin', 0.82, 3.75),
    lies('cafe.napkin', NAPKIN, undefined, 3.75),
  ]),
  'cafe.paper': paper('PaperHold'),
  'cafe.paper-talk': paper('PaperHold', true),
  'cafe.paper-sip': paper('PaperSip'),
} satisfies ActRecord<'cafe'>;
export type CafeAct = keyof typeof CAFE_ACTS;

/** What stands before somebody, by what they have and how far they are with it. */
export const SPREADS = {
  tea: [[lies('cafe.cup', CUP)]],
  stirred: [[lies('cafe.cup', CUP), lies('cafe.spoon', TEASPOON)]],
  samosa: [
    [lies('cafe.samosas', PLATE), lies('cafe.samosa', SAMOSA)],
    [lies('cafe.chutney', PLATE), lies('cafe.samosa', SAMOSA)],
    [lies('cafe.chutney', PLATE)],
  ],
  rice: [
    [lies('cafe.rice', PLATE), lies('cafe.spoon', SPOON)],
    [lies('cafe.rice-half', PLATE), lies('cafe.spoon', SPOON)],
    [lies('cafe.plate', PLATE)],
  ],
  roti: [
    [lies('cafe.roti', PLATE)],
    [lies('cafe.roti-half', PLATE)],
    [lies('cafe.plate', PLATE)],
  ],
  roll: [
    [lies('cafe.roll-plate', PLATE), lies('cafe.roll', ROLL)],
    [lies('cafe.roll-plate', PLATE), lies('cafe.roll-bitten', ROLL)],
    [lies('cafe.roll-plate', PLATE)],
  ],
  fries: [
    [lies('cafe.fries', FRIES)],
    [lies('cafe.fries-half', FRIES)],
    [lies('cafe.fries-half', FRIES)],
  ],
} satisfies Record<string, readonly (readonly HeldSpec[])[]>;
export type Meal = keyof typeof SPREADS;
