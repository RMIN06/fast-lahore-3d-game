import type { Invite } from '../../state/invite-store';
import type { MiniGameId } from '../schema';

// When a game around the campus is offered: it fits what one sees right now.

export interface Moment {
  /** Outdoor place the player stands in (`placeName`). */
  place: string;
  indoors: boolean;
  raining: boolean;
  /** How far one sees (m). */
  sight: number;
  /** Lamps are on: 0 day .. 1 night. */
  dark: number;
  /** Minutes until the sun sets; negative after it. */
  toSunset: number;
}
export interface Offer {
  id: MiniGameId;
  mode: string;
  title: string;
  text: string;
  when: (m: Moment) => boolean;
  /** Asked once in a visit, unless it was taken: rain can last all day. */
  once?: boolean;
}

/** The first one that fits is offered; each keeps quiet for ten minutes afterwards. */
export const OFFERS: readonly Offer[] = [
  {
    id: 'raindash',
    mode: 'gate3-c',
    title: 'It is raining!',
    text: 'Rain dash: get your assignment across the campus and keep it dry.',
    when: (m) => m.raining && !m.indoors,
    once: true,
  },
  {
    id: 'fogfriend',
    mode: 'rounds',
    title: 'Where is everybody?',
    text: 'Lost in the fog: find your friend by the voice alone.',
    when: (m) => m.sight < 330 && !m.raining && !m.indoors,
  },
  {
    id: 'kites',
    mode: 'day',
    title: 'Kites over F Block!',
    text: 'Three rivals are in the sky. Cut them all: bo kata!',
    when: (m) =>
      m.place === 'F-Block ground' &&
      !m.raining &&
      m.toSunset > 40 &&
      m.dark < 0.2,
  },
  {
    id: 'kites',
    mode: 'dusk',
    title: 'Kites at sunset!',
    text: 'Three rivals are in the evening sky. Cut them all: bo kata!',
    when: (m) =>
      m.place === 'F-Block ground' && !m.raining && Math.abs(m.toSunset) <= 40,
  },
  {
    id: 'ghostrace',
    mode: 'gate5-f',
    title: 'Race yourself',
    text: 'Ghost race: from Gate-5 to F Block against your own best run.',
    when: (m) => m.place === 'Gate-5' && !m.raining && m.dark < 0.5,
  },
  {
    id: 'afterdark',
    mode: 'night',
    title: 'The lights flicker …',
    text: 'Campus after dark: four switch boxes, one torch. Dare to?',
    when: (m) => m.dark > 0.9 && !m.raining && !m.indoors,
  },
  {
    id: 'photohunt',
    mode: 'round',
    title: 'Do you know this place?',
    text: 'Picture hunt: five pictures of the campus. Find where they were taken.',
    when: (m) => m.place === 'Love Garden' && !m.raining && m.dark < 0.2,
  },
];

export const offerFor = (m: Moment): Offer[] => OFFERS.filter((o) => o.when(m));

export const inviteOf = (offer: Offer, start: () => void): Invite => ({
  id: `world:${offer.id}`,
  title: offer.title,
  text: offer.text,
  accept: start,
  ...(offer.once ? { once: true } : {}),
});
