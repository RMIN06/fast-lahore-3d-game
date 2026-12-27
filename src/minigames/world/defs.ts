import data from '../../../data/world-games.json';
import { lazyGame } from './lazy';
import { card as afterdarkCard } from './night/card';

// The games around the campus as the phone lists them. Their code is fetched
// when one is started, so the first load stays as it was.

export const raindash = lazyGame({
  id: 'raindash',
  title: 'Rain dash',
  modes: data.rain.map(({ id, label }) => ({ id, label })),
  card: {
    goal: 'Carry your assignment through the storm, fetch the last page from your friend and hand it in dry.',
    keys: [
      ['W A S D', 'walk'],
      ['Shift', 'run (never through deep puddles)'],
      ['Hold left mouse', 'in a gust: umbrella tight'],
      ['E', 'three times, or a roof: umbrella back'],
      ['Space', 'jump over water'],
    ],
    picture: '/games/cards/raindash.webp',
  },
  load: () => import('./rain/game'),
});
export const photohunt = lazyGame({
  id: 'photohunt',
  title: 'Picture hunt',
  modes: [{ id: 'round', label: 'Five pictures' }],
  load: () => import('./photo/game'),
});
export const fogfriend = lazyGame({
  id: 'fogfriend',
  title: 'Lost in the fog',
  modes: [{ id: 'rounds', label: 'Three rounds' }],
  card: {
    goal: 'Your friend Zain is lost in the evening fog. Listen where he calls, walk to him and ask his name. Find him three times.',
    keys: [
      ['Mouse', 'turn to his voice'],
      ['W A S D', 'walk, Shift: run'],
      ['Click', 'shout: he answers'],
      ['E', 'stand close and ask: Zain?'],
      ['1', 'the calls as words, with an arrow'],
    ],
  },
  load: () => import('./fog/game'),
});
export const ghostrace = lazyGame({
  id: 'ghostrace',
  title: 'Ghost race',
  modes: data.race.map(({ id, label }) => ({ id, label })),
  load: () => import('./race/game'),
});
export const kites = lazyGame({
  id: 'kites',
  title: 'Kites (Basant)',
  modes: [
    { id: 'day', label: 'By day' },
    { id: 'dusk', label: 'At sunset' },
  ],
  camera: true,
  load: () => import('./kites/game'),
});
export const afterdark = lazyGame({
  id: 'afterdark',
  title: 'Campus after dark',
  modes: [{ id: 'night', label: 'Four switch boxes' }],
  card: afterdarkCard,
  load: () => import('./night/game'),
});
