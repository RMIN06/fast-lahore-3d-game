import type { Avatar } from '../systems/save';
import type { Look } from '../world/character-mesh';

// Who is in the opening film. All of them are invented.

/** Clothes of a player, or a body of its own for somebody who works here. */
export type Figure = Partial<Avatar> & Pick<Look, 'person'>;

type Wear = NonNullable<Avatar['wear']>;
const boy = (
  hair: Avatar['hair'],
  outfitColor: string,
  legs = '#1d2b4a',
  cloth: Wear['cloth'] = 'plain',
): Partial<Avatar> => ({
  body: 'male',
  hair,
  outfitColor,
  wear: { legs, cloth },
});
const girl = (
  hair: Avatar['hair'],
  outfitColor: string,
  scarf: string,
  cloth: Wear['cloth'] = 'plain',
): Partial<Avatar> => ({
  body: 'female',
  hair,
  outfitColor,
  wear: { scarf, cloth, legs: '#f0ede6' },
});
const works = (
  person: NonNullable<Look['person']>,
  outfitColor: string,
): Figure => ({ person, outfitColor });

export const CAST = {
  guard: works('guard', '#7d93b0'),
  sir: works('teacher', '#3b4048'),
  mali: works('gardener', '#8b7a5e'),
  bilal: boy('long', '#1f4fc4'),
  saad: boy('tied', '#a3142e', '#1f2126', 'checks'),
  tipu: boy('covered', '#12868c', '#f0ede6'),
  omar: boy('long', '#e2573f', '#3f6190', 'stripes'),
  danish: boy('tied', '#5cc4b4', '#4a4f57', 'polo'),
  ali: boy('covered', '#f4f1ea', '#1d2b4a'),
  zoya: girl('covered', '#c22f79', '#f2efe9', 'flowers'),
  mina: girl('tied', '#6b4fa0', '#d9cce8', 'border'),
  hira: girl('covered', '#2f7d5b', '#dba920'),
  sana: girl('short', '#de6a1c', '#f2efe9', 'flowers'),
} as const satisfies Record<string, Figure>;
export type Role = keyof typeof CAST;
export const ROLES = Object.keys(CAST) as Role[];
