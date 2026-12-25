import data from '../../../data/world-games.json';
import { lazyGame } from './lazy';
import { card as afterdarkCard } from './night/card';

// The games around the campus as the phone lists them. Their code is fetched
// when one is started, so the first load stays as it was.

export const raindash = lazyGame({
  id: 'raindash',
  title: 'Rain dash',
  modes: data.rain.map(({ id, label }) => ({ id, label })),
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
