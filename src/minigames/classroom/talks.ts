// Three short presentations. Every fact is general knowledge and was checked
// twice; the hard question can be answered by somebody who listened to the talk.

export interface Slide {
  title: string;
  /** One per phrase; it appears on the slide when the phrase is said. */
  points: readonly [string, string, string];
  say: readonly [string, string, string];
}
export interface TalkTopic {
  id: string;
  title: string;
  color: string;
  slides: readonly Slide[];
  question: {
    text: string;
    /** The right one comes first; the game shuffles them. */
    options: readonly [string, string, string];
    reply: string;
  };
}

export const TOPICS: readonly TalkTopic[] = [
  {
    id: 'queue',
    title: 'Why your queue is always the slow one',
    color: '#1aa6b4',
    slides: [
      {
        title: 'Why your queue is always the slow one',
        points: ['Samosas, 1:15 pm', 'Three counters', 'One hungry me'],
        say: [
          'Assalam-o-alaikum everybody.',
          'This is about a problem we all have.',
          'At a quarter past one.',
        ],
      },
      {
        title: 'Three lines, bad luck',
        points: [
          'You choose one of three',
          'Two others can be faster',
          'Chance to be fastest: 1 in 3',
        ],
        say: [
          'You choose one line out of three.',
          'Any of the other two can be quicker.',
          'So most of the time, you lose.',
        ],
      },
      {
        title: 'One line for everybody',
        points: [
          'First come, first served',
          'One slow order stops nobody',
          'The next free counter calls',
        ],
        say: [
          'Now put everybody in ONE line.',
          'A slow order blocks one counter, not you.',
          'The first in line always goes first.',
        ],
      },
      {
        title: 'Busy means waiting',
        points: [
          'Half busy: short waits',
          'Nearly full: waits explode',
          'A little free time is not waste',
        ],
        say: [
          'A counter that is half busy is quick.',
          'Close to one hundred per cent, the wait explodes.',
          'Some free time is what keeps it moving.',
        ],
      },
      {
        title: 'So, tomorrow…',
        points: ['One line', 'Come at 12:50', 'Leave one samosa for me'],
        say: [
          'So: one line for all counters.',
          'Come a little before the rush.',
          'And please leave one samosa for me. Thank you!',
        ],
      },
    ],
    question: {
      text: 'From the back: "If one line is fairer, does it make the cook faster?"',
      options: [
        'No. The cook is as fast as before; the waiting is shared fairly',
        'Yes, the cook works twice as fast',
        'Yes, because fewer people come',
      ],
      reply: 'Right. It changes who waits, not how fast the cook is.',
    },
  },
  {
    id: 'password',
    title: 'Where your password sleeps at night',
    color: '#c07a2c',
    slides: [
      {
        title: 'Where your password sleeps at night',
        points: ['You type it', 'The site checks it', 'But what is stored?'],
        say: [
          'Good morning, everybody.',
          'Every day you type a password.',
          'But what does the website keep?',
        ],
      },
      {
        title: 'Never the password itself',
        points: [
          'A list can be stolen',
          'So: store a "hash"',
          'Same word in, same code out',
        ],
        say: [
          'A good site never keeps the word itself.',
          'It keeps a code made from it: a hash.',
          'The same word always gives the same code.',
        ],
      },
      {
        title: 'One way only',
        points: [
          'Word → code: easy',
          'Code → word: guessing',
          'Like flour back into wheat',
        ],
        say: [
          'From the word to the code is easy.',
          'Back again, you can only guess.',
          'Try to turn flour back into wheat.',
        ],
      },
      {
        title: 'A pinch of salt',
        points: [
          'Two people, same password',
          'Salt: random letters for each',
          'Now the codes differ',
        ],
        say: [
          'Two people can have the same password.',
          'So every person gets some random letters: salt.',
          'And their codes are different.',
        ],
      },
      {
        title: 'What you can do',
        points: [
          'Long beats clever',
          'A new one for every site',
          'Not your phone number. Please',
        ],
        say: [
          'A long password beats a clever one.',
          'Use a different one for every site.',
          'And not your phone number. Thank you!',
        ],
      },
    ],
    question: {
      text: 'From the back: "If the code cannot go backwards, how does the site know my password is right?"',
      options: [
        'It makes the code again from what you type and compares the two',
        'It turns the code back into the word',
        'It asks another website',
      ],
      reply: 'Right. Same word, same salt, same code.',
    },
  },
  {
    id: 'concrete',
    title: 'Concrete does not dry',
    color: '#8a4f6d',
    slides: [
      {
        title: 'Concrete does not dry',
        points: [
          'This building',
          'Grey, hard, everywhere',
          'And not dry at all',
        ],
        say: [
          'Assalam-o-alaikum.',
          'Look at the wall next to you.',
          'Everybody thinks concrete dries. It does not.',
        ],
      },
      {
        title: 'What is in it',
        points: ['Cement', 'Sand and gravel', 'Water'],
        say: [
          'There is cement, the glue.',
          'Sand and gravel, the body.',
          'And water. Water is not there to be wet.',
        ],
      },
      {
        title: 'It grows',
        points: [
          'Cement + water react',
          'Tiny crystals grow',
          'They hold the stones',
        ],
        say: [
          'Cement and water react with each other.',
          'Very small crystals grow.',
          'They hold all the stones together.',
        ],
      },
      {
        title: 'So keep it wet',
        points: [
          'Dry too early: cracks',
          'Wet cloth, wet sand',
          'Tested after 28 days',
        ],
        say: [
          'If it dries too early, it cracks.',
          'That is why workers pour water on new roofs.',
          'And its strength is tested after 28 days.',
        ],
      },
      {
        title: 'Remember',
        points: [
          'It hardens, it does not dry',
          'It even hardens under water',
          'Be patient with roofs',
        ],
        say: [
          'So concrete hardens. It does not dry.',
          'It even gets hard under water.',
          'Be patient with your roof. Thank you!',
        ],
      },
    ],
    question: {
      text: 'From the back: "Then why do they pour water on a new roof in summer?"',
      options: [
        'So that the reaction does not run out of water',
        'To wash the dust away',
        'So that it dries faster',
      ],
      reply: 'Right. Without water the reaction stops and it stays weak.',
    },
  },
];
