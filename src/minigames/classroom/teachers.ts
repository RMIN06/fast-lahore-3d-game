// The invented teachers and their habits. Students know them by nicknames; none
// of them is, or is meant to be, a real person.

/** What gives a teacher away just before the turn. */
export type Tell = 'cough' | 'pause' | 'cap' | 'watch';

export interface Habits {
  /** Seconds at the board between two looks at the class: first and last part of the class. */
  write: readonly [
    slow: readonly [number, number],
    fast: readonly [number, number],
  ];
  /** What happens before a turn, and how long before (s). */
  tells: readonly Tell[];
  lead: readonly [number, number];
  /** Chance of a turn without any sign. */
  silent: number;
  /** Chance that the sign comes and nothing follows. */
  bluff: number;
  /** Chance of a false turn: half round, then back to the board. */
  half: number;
  /** Chance of a second look right after going back to the board. */
  again: number;
  /** Seconds the eyes stay on the class. */
  look: readonly [number, number];
  /** Seconds for a whole turn. */
  turn: number;
  /** Chance of a walk between the rows instead of a look. */
  walk: number;
  /** How fast suspicion fills when the phone is seen (per second). */
  eyes: number;
}
export interface Teacher {
  id: string;
  name: string;
  body: 'male' | 'female';
  shirt: string;
  subject: string;
  /** One line for the card before the class. */
  tip: string;
  habits: Habits;
  /** Written on the board, line by line. */
  board: readonly (readonly string[])[];
  /** Said while teaching. */
  talk: readonly string[];
  /** Said when a phone is found: first, second and last time. */
  scold: readonly (readonly string[])[];
  /** Said while looking at the class. */
  look: readonly string[];
}

export const TEACHERS: readonly Teacher[] = [
  {
    id: 'khansi',
    name: 'Sir Khansi',
    body: 'male',
    shirt: '#7d8f9c',
    subject: 'Programming Fundamentals',
    tip: 'Sir Khansi always coughs before he turns round. Listen for it.',
    habits: {
      write: [
        [6.5, 9.5],
        [4.5, 7],
      ],
      tells: ['cough'],
      lead: [1.15, 1.6],
      silent: 0,
      bluff: 0.12,
      half: 0,
      again: 0,
      look: [2.4, 3.6],
      turn: 1.15,
      walk: 0,
      eyes: 1.05,
    },
    board: [
      [
        'Lecture 7: Loops',
        'for (i = 0; i < n; i++)',
        '   sum = sum + i;',
        'n = 5  ->  sum = 10',
      ],
      [
        'while (x > 0)',
        '   x = x / 2;',
        'x = 8: 8, 4, 2, 1',
        '4 steps, then stop',
      ],
      [
        'Nested loops',
        'for rows: 1 .. 3',
        '   for cols: 1 .. 4',
        '3 x 4 = 12 times',
      ],
      [
        'Common mistakes',
        '1) i <= n  (one too far)',
        '2) forgot i++',
        '3) ; after for( )',
      ],
    ],
    talk: [
      'So the loop runs n times. Not n plus one.',
      'Write this down, it comes in the exam.',
      'A loop without an end is called… a Monday.',
      'Sum starts from zero. Always from zero.',
      'Yeh simple hai. Very simple.',
    ],
    scold: [
      [
        'Beta, is your knee so interesting? Put it away.',
        'I teach loops, and you loop on the phone. Away!',
        'I also have a phone. I look at it at home.',
      ],
      [
        'Second time! Shall I write your high score on the board?',
        'Again? Even my loop stops at some point!',
      ],
      [
        'Third time. The phone will now attend the class with me.',
        'Bas. The phone sits on my desk until the end.',
      ],
    ],
    look: ['Everybody with me?', 'Any questions? No? Good.', 'Samajh aa gayi?'],
  },
  {
    id: 'achanak',
    name: "Ma'am Achanak",
    body: 'female',
    shirt: '#8a4f6d',
    subject: 'Calculus',
    tip: "Ma'am Achanak never coughs. Her marker goes quiet just before she turns… or she is only thinking.",
    habits: {
      write: [
        [4.5, 8],
        [3, 5.6],
      ],
      tells: ['pause'],
      lead: [0.75, 1.15],
      silent: 0.06,
      bluff: 0.32,
      half: 0.22,
      again: 0.16,
      look: [1.8, 3.4],
      turn: 0.85,
      walk: 0.12,
      eyes: 1.35,
    },
    board: [
      [
        'Derivatives',
        'd/dx (x^n) = n x^(n-1)',
        'd/dx (x^3) = 3x^2',
        'd/dx (5) = 0',
      ],
      [
        'Product rule',
        "(u v)' = u' v + u v'",
        'y = x sin x',
        "y' = sin x + x cos x",
      ],
      [
        'Chain rule',
        'y = (2x + 1)^4',
        "y' = 4 (2x + 1)^3 . 2",
        '   = 8 (2x + 1)^3',
      ],
      ['Maximum, minimum', 'f(x) = x^2 - 4x', "f'(x) = 2x - 4 = 0", 'x = 2'],
    ],
    talk: [
      'The power comes down, and one is taken away.',
      'A constant does not change. Like your marks.',
      'Look at the inside function first.',
      'This step you must not skip.',
      'Now, where did I leave the two…',
    ],
    scold: [
      [
        'The derivative of your attention is zero.',
        'I see a light under the desk. Is it an idea? No. It is a phone.',
      ],
      [
        'Twice! That is a pattern. I like patterns, but not this one.',
        'Your phone tends to infinity. Your marks tend to zero.',
      ],
      [
        'Thank you, I will keep it. We differentiate it after class.',
        'Three times. By induction, you will never stop.',
      ],
    ],
    look: ['Yes? No? Maybe?', 'Who can tell me the next step?', 'Hmm.'],
  },
  {
    id: 'radar',
    name: 'Sir Radar',
    body: 'male',
    shirt: '#5a6148',
    subject: 'Digital Logic Design',
    tip: 'Sir Radar puts the cap on his marker before he turns, but he also bluffs, looks twice and walks between the rows.',
    habits: {
      write: [
        [4, 7],
        [2.4, 4.6],
      ],
      tells: ['cap', 'watch'],
      lead: [0.65, 1],
      silent: 0.12,
      bluff: 0.25,
      half: 0.3,
      again: 0.38,
      look: [1.6, 3.8],
      turn: 0.72,
      walk: 0.3,
      eyes: 1.6,
    },
    board: [
      ['Logic gates', 'AND:  1 . 1 = 1', 'OR:   1 + 0 = 1', "NOT:  0' = 1"],
      [
        'De Morgan',
        "(A . B)' = A' + B'",
        "(A + B)' = A' . B'",
        'break the bar,',
      ],
      ['Binary', '1101 = 8 + 4 + 0 + 1', '     = 13', '13 - 6 = 0111 = 7'],
      ['Half adder', 'S = A xor B', 'C = A . B', '1 + 1 = 10'],
    ],
    talk: [
      'One is one. Zero is zero. There is no "nearly one".',
      'Break the bar, change the sign.',
      'I hear everything. Even in binary.',
      'If A and B are true, what is the output?',
      'I had better eyes than this projector even in 1998.',
    ],
    scold: [
      [
        'Phone AND class? The output is zero.',
        'My radar never sleeps. Put it in the bag.',
      ],
      [
        'Two times one is… two times too many.',
        'I turned round twice. You were caught twice. Efficient!',
      ],
      [
        'Third time. The phone is now a digital logic exhibit.',
        'Game over. That is not me, that is your screen.',
      ],
    ],
    look: ['I can wait.', 'Interesting… very quiet back there.', 'Eyes here.'],
  },
];
