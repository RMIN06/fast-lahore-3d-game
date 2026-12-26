import type { Fault, Kick } from './rules';

// What your friend and the people around say. Short, and never mean.

export const DEAD: readonly string[] = [
  'Once more. With love.',
  'Nothing. Not even a hello.',
  'My heart kicked harder just now.',
  'It is sleeping. Lucky bike.',
  'Kick it like Monday morning.',
];
export const SAID: Record<Fault, string> = {
  key: 'Yaar, no lamp, nothing. As dark as our lab at night.',
  tap: 'Is there petrol coming down at all?',
  empty: 'Petrol? I filled it … let me think … in Ramzan.',
  cap: 'Did you hear that? Tick, tick!',
  soot: 'Oye! It shot at us!',
  flooded: 'I smell a whole petrol pump.',
  filter: 'It breathes like my uncle on the stairs.',
  chain: 'Something rattled down there.',
};
export const BANG: readonly string[] = [
  'Oye! It shot at me!',
  'Ammi! My shirt!',
  'Now the whole of Block B is awake.',
];
export const FACE = {
  oil: 'Ha ha! Now you look like a real ustad!',
  petrol: 'Do not come near my chai with that face.',
} as const;
export const HORN = {
  on: 'Turn it off! The guard is looking!',
  off: 'Shukar hai. My ears are back.',
} as const;
export const HAAN: readonly string[] = [
  'Haan! Now try it!',
  'Shabash! Give it a kick!',
  'That was it, I feel it. Kick!',
];
export const PUSH = {
  go: 'Baith ja! I push!',
  slow: 'Too slow, wait! Let me run!',
  fast: 'You slept! It only slid. Again!',
  cough: ['Khh! It coughed! Again!', 'Nearly! Once more!'],
  tired: 'One … moment … my samosa …',
  now: 'NOW!',
  start: 'IT RUNS! IT RUNS!',
} as const;
export const RIDE: readonly string[] = [
  'Look at that! Look at my bike!',
  'Careful, it is not paid for yet!',
  'Honk! Everybody has to see this!',
];
/** The chain is off: it runs, and nobody goes anywhere. */
export const kickSays = (kick: Kick, n: number): string | undefined =>
  kick.bang ? BANG[n % BANG.length] : undefined;
