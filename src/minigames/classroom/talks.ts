// Three short presentations. Every fact is general knowledge and was checked
// twice; the hard question can be answered by somebody who listened to the talk.
// On every slide one sentence fits, one says the opposite or belongs to another
// talk, and one is nonsense: the title and the drawing are enough to know.

export interface Slide {
  title: string;
  /** They appear on the slide while the right sentence is said. */
  points: readonly [string, string, string];
  right: string;
  wrong: readonly [string, string];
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
        right:
          'Assalam-o-alaikum! Why is the other line always faster than mine?',
        wrong: [
          'Assalam-o-alaikum! Why does concrete get so hard?',
          'Everybody, open your books on page forty.',
        ],
      },
      {
        title: 'Three lines, bad luck',
        points: [
          'You choose one of three',
          'Two others can be faster',
          'Chance to be fastest: 1 in 3',
        ],
        right:
          'With three lines, the chance that yours is the fastest is one in three.',
        wrong: [
          'With three lines, yours is always the fastest one.',
          'Three is my favourite number. Next slide.',
        ],
      },
      {
        title: 'One line for everybody',
        points: [
          'First come, first served',
          'One slow order stops nobody',
          'The next free counter calls',
        ],
        right: 'Everybody stands in one line. Who came first, goes first.',
        wrong: [
          'Everybody makes a line of their own and pushes.',
          'This is a straight line. I drew it myself.',
        ],
      },
      {
        title: 'Busy means waiting',
        points: [
          'Half busy: short waits',
          'Nearly full: waits explode',
          'A little free time is not waste',
        ],
        right:
          'When a counter is nearly always busy, the waiting gets very long.',
        wrong: [
          'When a counter is nearly always busy, nobody has to wait.',
          'I am also busy, so I will be quick. Finished.',
        ],
      },
      {
        title: 'So, tomorrow…',
        points: ['One line', 'Come at 12:50', 'Leave one samosa for me'],
        right:
          'So: one line, come at 12:50, and leave a samosa for me. Thank you!',
        wrong: [
          'So: three lines, all at 1:15, and push. Thank you!',
          'So: tomorrow is a holiday. Is it?',
        ],
      },
    ],
    question: {
      text: 'If one line is fairer, does it make the cook faster?',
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
        right: 'Good morning! You type a password. What does the website keep?',
        wrong: [
          'Good morning! You eat a samosa. Who is next in line?',
          "Good morning! My password is my cat's name.",
        ],
      },
      {
        title: 'Never the password itself',
        points: [
          'A list can be stolen',
          'So: store a "hash"',
          'Same word in, same code out',
        ],
        right:
          'A good site never keeps the word. It keeps a code made from it: a hash.',
        wrong: [
          'A good site keeps your word in a big open list.',
          'I keep mine on a paper under the keyboard.',
        ],
      },
      {
        title: 'One way only',
        points: [
          'Word → code: easy',
          'Code → word: guessing',
          'Like flour back into wheat',
        ],
        right:
          'From the word to the code is easy. Back again, you can only guess.',
        wrong: [
          'From the code to the word is one click. Very easy.',
          'One way means: please drive on the left.',
        ],
      },
      {
        title: 'A pinch of salt',
        points: [
          'Two people, same password',
          'Salt: random letters for each',
          'Now the codes differ',
        ],
        right:
          'Everybody gets random letters, the salt. So equal passwords get different codes.',
        wrong: [
          'Everybody gets the same salt, so all codes are equal.',
          'Half a spoon is enough, or the computer gets thirsty.',
        ],
      },
      {
        title: 'What you can do',
        points: [
          'Long beats clever',
          'A new one for every site',
          'Not your phone number. Please',
        ],
        right:
          'A long password, a new one for every site, never your phone number. Thank you!',
        wrong: [
          'One short password for every site, then you never forget it. Thank you!',
          'Tell your password to three friends, to be safe.',
        ],
      },
    ],
    question: {
      text: 'If the code cannot go backwards, how does the site know my password is right?',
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
        right:
          'Assalam-o-alaikum! Concrete gets hard, but not because it dries.',
        wrong: [
          'Assalam-o-alaikum! Your password is not safe.',
          'Assalam-o-alaikum! Please do not lick the wall.',
        ],
      },
      {
        title: 'What is in it',
        points: ['Cement', 'Sand and gravel', 'Water'],
        right:
          'Cement is the glue, sand and gravel are the body, and then comes water.',
        wrong: [
          'Only sand. The rest is good luck.',
          'Cement, milk and two spoons of sugar, like chai.',
        ],
      },
      {
        title: 'It grows',
        points: [
          'Cement + water react',
          'Tiny crystals grow',
          'They hold the stones',
        ],
        right:
          'Cement and water make tiny crystals. They grow and hold the stones.',
        wrong: [
          'The water flies away, and that makes it hard.',
          'The wall grows two metres every year.',
        ],
      },
      {
        title: 'So keep it wet',
        points: [
          'Dry too early: cracks',
          'Wet cloth, wet sand',
          'Tested after 28 days',
        ],
        right: 'If it dries too early, it cracks. So workers pour water on it.',
        wrong: [
          'Dry it quickly with a fan, then it is strongest.',
          'So always take an umbrella with you.',
        ],
      },
      {
        title: 'Remember',
        points: [
          'It hardens, it does not dry',
          'It even hardens under water',
          'Be patient with roofs',
        ],
        right: 'It hardens, it does not dry. Even under water. Thank you!',
        wrong: [
          'It dries, it does not harden. Never under water. Thank you!',
          'Remember my birthday. It is on Friday.',
        ],
      },
    ],
    question: {
      text: 'Then why do they pour water on a new roof in summer?',
      options: [
        'So that the reaction does not run out of water',
        'To wash the dust away',
        'So that it dries faster',
      ],
      reply: 'Right. Without water the reaction stops and it stays weak.',
    },
  },
];
