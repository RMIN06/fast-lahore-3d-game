import type { Food, Guest, Quirk } from './rules';

// The regulars of the counter. All invented. `say` is spoken when they order.

export interface Regular extends Guest {
  body: 'male' | 'female';
  shirt: string;
  say: readonly string[];
  thanks: readonly string[];
  angry: readonly string[];
  /** For somebody who changes the order or tells a story. */
  more?: readonly string[];
}

const one = (
  id: string,
  name: string,
  body: Regular['body'],
  shirt: string,
  quirk: Quirk | undefined,
  likes: Food | undefined,
  say: string[],
  thanks: string[],
  angry: string[],
  more?: string[],
): Regular => ({
  id,
  name,
  body,
  shirt,
  say,
  thanks,
  angry,
  ...(quirk ? { quirk } : {}),
  ...(likes ? { likes } : {}),
  ...(more ? { more } : {}),
});

export const REGULARS: readonly Regular[] = [
  one(
    'bilal',
    'Bilal',
    'male',
    '#8c3b2a',
    undefined,
    'paratha',
    [
      'The hostel breakfast was one egg for six people. Help me.',
      'I skipped lunch yesterday. Today I eat for two days.',
    ],
    ['Now I can face the lab.', 'You have saved a life today.'],
    ['I will eat my notes, then.'],
  ),
  one(
    'mahnoor',
    'Mahnoor',
    'female',
    '#2f5d8a',
    'hurry',
    'karak',
    [
      'Deadline in twelve minutes. Jaldi, please!',
      'My code is compiling. I have exactly that long.',
    ],
    ['Perfect. Keep the tip, I have to run!', 'You are faster than my laptop.'],
    ['No time! No time!'],
  ),
  one(
    'daniyal',
    'Daniyal',
    'male',
    '#4b7a4a',
    'changes',
    undefined,
    [
      'I know exactly what I want. Today, really.',
      'The usual. What is my usual?',
    ],
    ['Good that I changed my mind.', 'I should have taken the other one.'],
    ['I have decided: I am not hungry.'],
    [
      'Sorry, no, wait. Something else!',
      'My friend says the other one is better.',
    ],
  ),
  one(
    'zoya',
    'Zoya',
    'female',
    '#8a4f7d',
    'exact',
    'chai',
    [
      'I counted my coins twice. It is exact.',
      'Exact money, no change. You are welcome.',
    ],
    ['To the rupee. Lovely.', 'A pleasure doing business.'],
    ['Then I take my coins somewhere else.'],
  ),
  one(
    'hamdan',
    'Hamdan',
    'male',
    '#c8892f',
    'bignote',
    undefined,
    [
      'I only have a big note. Sorry, yaar.',
      'The machine gave me this. You have change, na?',
    ],
    [
      'So many small notes. I feel rich.',
      'Thank you! Now I can pay the rickshaw.',
    ],
    ['Nobody ever has change.'],
  ),
  one(
    'faisal',
    'Faisal',
    'male',
    '#3c4654',
    'story',
    'chai',
    [
      'In my first year this chai was ten rupees. Let me tell you…',
      'No hurry. Did I tell you about the great power cut?',
    ],
    [
      'And that is how I passed calculus. Bye!',
      'The rest of the story tomorrow.',
    ],
    ['Nobody listens to final-year students.'],
  ),
  one(
    'areej',
    'Areej',
    'female',
    '#b34a4a',
    'team',
    'chai',
    [
      'Three chai. The group project is not going well.',
      'Three chai: one for me, two for the people who do nothing.',
    ],
    ['Now they have no excuse.', 'Chai for all. Marks for all, I hope.'],
    ['I will tell the group it was your fault.'],
  ),
  one(
    'saad',
    'Saad',
    'male',
    '#5a5fa8',
    undefined,
    'samosa',
    [
      'My first week. Is this the queue?',
      'Is it true that the samosas are the best subject here?',
    ],
    ['I like this university.', 'Better than orientation.'],
    ['I think I stood in the wrong queue.'],
  ),
];
