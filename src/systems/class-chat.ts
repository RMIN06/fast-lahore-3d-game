// The class group on the phone. Invented classmates who write when there is a
// reason: a class about to start, rain, lunch, a place you walk past. Pure:
// what is said and when; src/state/chat-store.ts keeps the talk and its pauses.

import { atJummah } from './prayer-times';

export const CLASSMATES = {
  sana: { name: 'Sana (CR)', color: '#c4573f' },
  hamza: { name: 'Hamza', color: '#2f7fc4' },
  daniyal: { name: 'Daniyal', color: '#6b4bc4' },
  mahnoor: { name: 'Mahnoor', color: '#1a8c98' },
  zain: { name: 'Zain', color: '#a86a12' },
  rabia: { name: 'Rabia', color: '#3f8a3a' },
} as const;
export type Classmate = keyof typeof CLASSMATES;

/** What is going on, as far as a classmate can know. */
export interface Moment {
  /** 0 is Monday. */
  day: number;
  minutes: number;
  /** The next class today, and minutes until it starts (negative: it runs). */
  next:
    { course: string; room: string; starts: number; lab: boolean } | undefined;
  classesToday: number;
  rain: boolean;
  fog: boolean;
  /** Degrees, when the weather service told us. */
  heat: number | undefined;
  /** Where the player is, in plain words. */
  place: string;
}

export type Line = readonly [Classmate, string];
export interface Reply {
  /** What the player sends. */
  text: string;
  then?: readonly Line[];
}
export interface Talk {
  id: string;
  /** Is there a reason to say it now? */
  when: (m: Moment) => boolean;
  /** Higher goes first; 0 is small talk. */
  weight: number;
  lines: readonly Line[];
  replies?: readonly Reply[];
}

const soon = (m: Moment, from: number, to: number) =>
  Boolean(m.next && m.next.starts >= from && m.next.starts <= to);
const between = (m: Moment, from: number, to: number) =>
  m.minutes >= from * 60 && m.minutes < to * 60;
const weekday = (m: Moment) => m.day < 5;
const at = (m: Moment, words: RegExp) => words.test(m.place);
const CAFE = /caf|canteen|dhaba|food/i;

/** {course}, {room}, {mins}, {place}, {heat} are filled in when it is sent. */
export const TALKS: readonly Talk[] = [
  // ---- a class is about to start ----
  {
    id: 'sir-aa-gaye',
    when: (m) => soon(m, -12, -2),
    weight: 6,
    lines: [
      ['daniyal', 'Sir aa gaye?'],
      ['mahnoor', 'Aa gaye. Attendance has started 😬'],
      ['daniyal', 'I am on the stairs. Which one is {room} again'],
    ],
    replies: [
      {
        text: 'Run! I will keep the door open',
        then: [['daniyal', 'Legend. Coming coming coming']],
      },
      {
        text: 'I am late too',
        then: [
          ['daniyal', 'Then we walk in together, very serious faces'],
          ['mahnoor', 'He is looking at the door 💀'],
        ],
      },
    ],
  },
  {
    id: 'proxy',
    when: (m) => soon(m, -10, 6),
    weight: 5,
    lines: [
      ['hamza', 'Proxy laga do koi please 🙏'],
      ['sana', 'No proxies. Sir knows your voice, your walk and your excuses'],
      ['hamza', 'But does he know my potential'],
    ],
    replies: [
      {
        text: 'Get up and come, there is time',
        then: [
          ['hamza', 'Fine. Tell the back row to save me a seat'],
          ['sana', 'Front row is empty 😇'],
        ],
      },
      {
        text: 'Sana is right, yaar',
        then: [['hamza', 'Betrayed by my own section']],
      },
    ],
  },
  {
    id: 'reminder',
    when: (m) => soon(m, 5, 14),
    weight: 7,
    lines: [
      ['sana', '{course} in {mins} minutes, room {room}. Please be on time!'],
      ['zain', 'On time like university time or real time'],
      ['sana', 'Zain.'],
    ],
    replies: [
      { text: 'On my way', then: [['sana', 'Thank you. One normal person']] },
      {
        text: 'Save me a seat please',
        then: [['rabia', 'Second row, my bag is on it 👍']],
      },
    ],
  },
  {
    id: 'quiz-rumour',
    when: (m) => soon(m, 8, 40),
    weight: 5,
    lines: [
      ['zain', 'Someone said there is a surprise quiz in {course}'],
      ['hamza', 'WHO SAID'],
      ['zain', 'Me. Just now. Are you all awake'],
    ],
    replies: [
      {
        text: 'My heart stopped, Zain',
        then: [['zain', 'You are welcome. Now revise, just in case']],
      },
      {
        text: 'I am always ready 😎',
        then: [
          ['mahnoor', 'Screenshot saved for the next real quiz'],
          ['rabia', '😂'],
        ],
      },
    ],
  },
  {
    id: 'which-room',
    when: (m) => soon(m, 0, 10),
    weight: 5,
    lines: [
      ['rabia', 'Is it still {room} today?'],
      ['sana', 'Yes, {room}. It is in the timetable app too'],
      ['rabia', 'I trust you more than any app'],
    ],
    replies: [
      {
        text: 'Same room, yes',
        then: [['rabia', 'Two confirmations. Going!']],
      },
      { text: 'I was about to ask that' },
    ],
  },
  {
    id: 'lab-charger',
    when: (m) => Boolean(m.next?.lab) && soon(m, 3, 30),
    weight: 6,
    lines: [
      ['mahnoor', 'Lab next. Does anyone have a spare charger?'],
      ['daniyal', 'I have a charger but no laptop. We can be a team'],
    ],
    replies: [
      {
        text: 'I have one, see you there',
        then: [['mahnoor', 'You are saving lives ❤️']],
      },
      { text: 'Mine is at 9%, same boat' },
    ],
  },
  {
    id: 'middle-of-class',
    when: (m) => soon(m, -70, -25),
    weight: 3,
    lines: [
      ['hamza', 'Is it just me or has the clock stopped'],
      ['mahnoor', 'Phones away, he is walking to the back 👀'],
    ],
    replies: [
      { text: 'Focus, Hamza', then: [['hamza', 'I am focused. On the clock']] },
      {
        text: 'Send notes later please',
        then: [['rabia', 'Already writing 📝']],
      },
    ],
  },
  // ---- the day ----
  {
    id: 'first-class-morning',
    when: (m) => weekday(m) && between(m, 7, 8.5),
    weight: 4,
    lines: [
      ['daniyal', 'Is anyone awake or am I the first person on this campus'],
      [
        'rabia',
        'I have been here since seven. The guard uncle waves at me now',
      ],
    ],
    replies: [
      {
        text: 'I am here too!',
        then: [['rabia', 'The early club has three members 🌅']],
      },
      { text: 'My body is here. My brain is on the way' },
    ],
  },
  {
    id: 'lunch-plan',
    when: (m) => between(m, 12.2, 14) && !atJummah(m.day, m.minutes),
    weight: 5,
    lines: [
      ['zain', 'Lunch? I vote biryani'],
      ['mahnoor', 'You voted biryani yesterday'],
      ['zain', 'And I was right yesterday'],
    ],
    replies: [
      {
        text: 'Biryani, and I bring the raita',
        then: [['zain', 'This is leadership']],
      },
      {
        text: 'Samosa and chai is enough',
        then: [
          ['mahnoor', 'Finally someone with a budget'],
          ['zain', 'Samosas are only the opening ceremony'],
        ],
      },
    ],
  },
  {
    id: 'chai-count',
    when: (m) => between(m, 15, 17.5),
    weight: 3,
    lines: [
      ['hamza', 'Chai number four. I can hear colours'],
      ['sana', 'Drink water, Hamza'],
    ],
    replies: [
      { text: 'Only four? Weak', then: [['hamza', 'Challenge accepted ☕']] },
      { text: 'Listen to Sana', then: [['sana', 'Thank you']] },
    ],
  },
  {
    id: 'free-day',
    when: (m) => weekday(m) && !m.classesToday && between(m, 8, 16),
    weight: 4,
    lines: [
      ['daniyal', 'No classes today and I still came. Who am I'],
      ['mahnoor', 'You came for the cats'],
      ['daniyal', 'I came for the cats'],
    ],
    replies: [
      { text: 'Respect. The cats need us', then: [['daniyal', '🐈 fact']] },
      { text: 'Go home and sleep, yaar' },
    ],
  },
  {
    id: 'done-for-today',
    when: (m) =>
      weekday(m) && m.classesToday > 0 && !m.next && between(m, 13, 19),
    weight: 5,
    lines: [
      ['rabia', 'And that is all for today. Well done everyone 👏'],
      ['zain', 'I understood at least two sentences'],
    ],
    replies: [
      {
        text: 'Two more than me',
        then: [['rabia', 'I will share my notes tonight, relax']],
      },
      {
        text: 'Cricket now?',
        then: [['hamza', 'I bowl first. Not a discussion']],
      },
    ],
  },
  {
    id: 'evening',
    when: (m) => between(m, 18, 21),
    weight: 3,
    lines: [
      ['mahnoor', 'Campus looks so nice when the lights come on'],
      ['hamza', 'It looks nice because we are done with it'],
    ],
    replies: [
      {
        text: 'Go for a walk, it is worth it',
        then: [['mahnoor', 'Doing it now 🌙']],
      },
      { text: 'Send a picture!' },
    ],
  },
  {
    id: 'night-owl',
    when: (m) => between(m, 21, 24) || between(m, 0, 4),
    weight: 4,
    lines: [
      ['daniyal', 'Is anyone still awake'],
      ['sana', 'Why are YOU awake'],
      ['daniyal', 'The assignment and I are looking at each other'],
    ],
    replies: [
      {
        text: 'Start with question 1. It is short',
        then: [['daniyal', 'It has parts a to k 💀']],
      },
      {
        text: 'Sleep. Finish it fresh in the morning',
        then: [['sana', 'This.']],
      },
    ],
  },
  {
    id: 'monday',
    when: (m) => m.day === 0 && between(m, 8, 12),
    weight: 3,
    lines: [
      ['hamza', 'Monday again. We just had one'],
      ['rabia', 'We have one every week. It is a system'],
    ],
    replies: [
      { text: 'Four more days. We can do this 💪' },
      { text: 'I want to speak to the manager of Monday' },
    ],
  },
  {
    id: 'friday',
    when: (m) => m.day === 4 && between(m, 8, 12.5),
    weight: 4,
    lines: [
      ['rabia', 'Jummah Mubarak everyone 🌸'],
      ['sana', 'Khair Mubarak! Have a good day all'],
    ],
    replies: [{ text: 'Khair Mubarak!' }, { text: 'Jummah Mubarak all 🌸' }],
  },
  {
    id: 'friday-weekend',
    when: (m) => m.day === 4 && between(m, 14.5, 19),
    weight: 4,
    lines: [
      ['zain', 'Weekend plans: sleep, eat, sleep again'],
      ['mahnoor', 'And the assignment?'],
      ['zain', 'I said what I said'],
    ],
    replies: [
      {
        text: 'Study group on Sunday?',
        then: [['sana', 'Yes! I bring biscuits']],
      },
      { text: 'Perfect plan', then: [['zain', 'Peer reviewed']] },
    ],
  },
  {
    id: 'weekend',
    when: (m) => m.day > 4 && between(m, 9, 20),
    weight: 4,
    lines: [
      ['hamza', 'Who is on campus on a weekend??'],
      ['rabia', 'It is so quiet. You can hear the trees'],
    ],
    replies: [
      { text: 'Me. The whole place is mine', then: [['hamza', 'All hail 👑']] },
      {
        text: 'Come over, the ground is free',
        then: [['hamza', 'Give me an hour']],
      },
    ],
  },
  // ---- the weather ----
  {
    id: 'rain',
    when: (m) => m.rain,
    weight: 8,
    lines: [
      ['mahnoor', 'BARISH 🌧️🌧️'],
      ['zain', 'Pakoray. Now. It is the law'],
      ['daniyal', 'My shoes are canvas. Remember me kindly'],
    ],
    replies: [
      {
        text: 'I am out in it, best weather!',
        then: [['mahnoor', 'Main character moment']],
      },
      { text: 'Stay under the corridors!', then: [['daniyal', 'Too late 🥲']] },
    ],
  },
  {
    id: 'fog',
    when: (m) => m.fog,
    weight: 7,
    lines: [
      ['hamza', 'I cannot see the building I am standing in front of'],
      ['rabia', 'Walk slowly, everyone. And drive slowly please'],
    ],
    replies: [
      { text: 'Follow the lights', then: [['hamza', 'That was a motorbike']] },
      { text: 'Perfect excuse for being late', then: [['sana', 'It is not.']] },
    ],
  },
  {
    id: 'hot',
    when: (m) => (m.heat ?? 0) >= 36,
    weight: 6,
    lines: [
      ['zain', '{heat} degrees. I am now a naan in a tandoor'],
      ['sana', 'Take water with you, everyone. Seriously'],
    ],
    replies: [
      {
        text: 'Meet me under the nearest AC',
        then: [['zain', 'I live there now']],
      },
      { text: 'Refilled my bottle 💧', then: [['sana', 'Good!']] },
    ],
  },
  {
    id: 'cold',
    when: (m) => m.heat !== undefined && m.heat <= 10,
    weight: 6,
    lines: [
      ['daniyal', '{heat} degrees and my hands do not type any mroe'],
      ['mahnoor', 'mroe'],
    ],
    replies: [
      {
        text: 'Two hoodies. Trust me',
        then: [['daniyal', 'I am wearing three']],
      },
      { text: 'Hot chai fixes this ☕' },
    ],
  },
  // ---- where you are ----
  {
    id: 'seen-cafe',
    when: (m) => at(m, CAFE),
    weight: 5,
    lines: [
      ['hamza', 'I can see you at {place} 👀'],
      ['hamza', 'One samosa for me please, I pay you back'],
      ['mahnoor', 'He still owes me from first semester'],
    ],
    replies: [
      {
        text: 'One samosa, coming up',
        then: [['hamza', 'My brother in snacks']],
      },
      { text: 'Your account is closed, Hamza', then: [['mahnoor', '😂😂']] },
    ],
  },
  {
    id: 'seen-library',
    when: (m) => at(m, /library/i),
    weight: 5,
    lines: [
      ['rabia', 'Are you in the library? Is the corner table free?'],
      ['zain', 'You two study for fun?? Report them'],
    ],
    replies: [
      { text: 'It is free, come', then: [['rabia', 'Two minutes 🏃‍♀️']] },
      { text: 'I only came for the silence', then: [['zain', 'Valid']] },
    ],
  },
  {
    id: 'seen-ground',
    when: (m) => at(m, /ground|court|cricket|futsal|football|sport/i),
    weight: 5,
    lines: [
      ['hamza', 'Is that you at {place}? We need one more player'],
      ['daniyal', 'We need five more players'],
    ],
    replies: [
      {
        text: 'I am in. Which team?',
        then: [['hamza', 'The winning one. So, mine']],
      },
      {
        text: 'Only if I bat first',
        then: [['daniyal', 'Everyone says that 😭']],
      },
    ],
  },
  {
    id: 'seen-garden',
    when: (m) => at(m, /garden|lawn/i),
    weight: 3,
    lines: [
      ['mahnoor', 'The light at {place} is so good right now. Take a picture!'],
      ['zain', 'Take one of me too, I look tired but deep'],
    ],
    replies: [
      {
        text: 'Camera is out 📸',
        then: [['mahnoor', 'Send the best one later']],
      },
      { text: 'It is too nice to look at a phone' },
    ],
  },
  // ---- small talk, any time in the day ----
  {
    id: 'cat',
    when: (m) => between(m, 8, 19),
    weight: 1,
    lines: [
      ['daniyal', 'A cat is sitting in my place'],
      ['rabia', 'Then it is the cat’s place'],
    ],
    replies: [
      {
        text: 'Does it have a roll number?',
        then: [['daniyal', 'Better attendance than me']],
      },
      { text: 'Picture or it did not happen' },
    ],
  },
  {
    id: 'group-project',
    when: (m) => weekday(m) && between(m, 9, 19),
    weight: 1,
    lines: [
      ['sana', 'Group project: who does which part?'],
      ['zain', 'I will do the title slide'],
      ['hamza', 'And I will say "next slide please"'],
    ],
    replies: [
      {
        text: 'I will take the hard part',
        then: [['sana', 'Hero. Zain, look and learn']],
      },
      {
        text: 'I will check the spelling',
        then: [['sana', 'That is actually useful']],
      },
    ],
  },
  {
    id: 'pen',
    when: (m) => weekday(m) && between(m, 9, 17),
    weight: 1,
    lines: [
      ['hamza', 'Does anyone have an extra pen'],
      ['mahnoor', 'That was MY pen last week'],
      ['hamza', 'Does anyone have a second extra pen'],
    ],
    replies: [
      {
        text: 'Take mine. Bring it back!',
        then: [['hamza', 'I promise 🖊️ (I will try)']],
      },
      { text: 'Buy a box, Hamza' },
    ],
  },
  {
    id: 'wifi',
    when: (m) => weekday(m) && between(m, 9, 18),
    weight: 1,
    lines: [
      ['zain', 'If I stand on one leg near the window the Wi-Fi works'],
      ['daniyal', 'Left leg or right leg'],
      ['zain', 'Left'],
    ],
    replies: [
      { text: 'Confirmed, left leg', then: [['daniyal', 'Science 🧪']] },
      { text: 'Please sit down, Zain' },
    ],
  },
  {
    id: 'code-works',
    when: (m) => between(m, 10, 23),
    weight: 1,
    lines: [
      ['rabia', 'My code works and I do not know why'],
      ['zain', 'Do not touch it. Walk away slowly'],
    ],
    replies: [
      {
        text: 'Save it. Save it twice',
        then: [['rabia', 'Saved. Not breathing near it']],
      },
      { text: 'Mine does not and I do know why' },
    ],
  },
  {
    id: 'thank-you',
    when: (m) => between(m, 10, 22),
    weight: 1,
    lines: [
      ['daniyal', 'Rabia your notes saved me. Thank you, really'],
      ['rabia', 'Any time! That is what a section is for ❤️'],
    ],
    replies: [
      { text: 'Best section on campus', then: [['sana', 'I am not crying']] },
      {
        text: 'Can I have them too?',
        then: [['rabia', 'Sent to the group 📄']],
      },
    ],
  },
];

/** "Basketball court" is a kind of place: "the Basketball court". A name is not. */
export const withArticle = (place: string): string =>
  /(court|courts|gardens|ground|lawn|lawns|area|cafe|library|auditorium|hall|centre|corridor|parking|path|gate|office|lab|stairs)$/i.test(
    place,
  ) && !/^the /i.test(place)
    ? `the ${place}`
    : place;

const fill = (text: string, m: Moment) =>
  text
    .replaceAll('{course}', m.next?.course ?? 'class')
    .replaceAll('{room}', m.next?.room ?? 'the usual room')
    .replaceAll('{mins}', String(Math.max(1, Math.round(m.next?.starts ?? 5))))
    .replaceAll('{place}', withArticle(m.place))
    .replaceAll('{heat}', String(Math.round(m.heat ?? 0)));

/** The talk with the best reason right now that was not held today. */
export function pickTalk(
  m: Moment,
  said: ReadonlySet<string>,
  random: () => number = Math.random,
): Talk | undefined {
  const open = TALKS.filter((t) => !said.has(t.id) && t.when(m));
  const most = Math.max(...open.map((t) => t.weight));
  // Nearly as good is good enough, so days differ.
  const best = open.filter((t) => t.weight >= most - 1);
  const talk = best[Math.floor(random() * best.length)];
  if (!talk) return undefined;
  const say = (lines: readonly Line[]): Line[] =>
    lines.map(([who, text]) => [who, fill(text, m)]);
  return {
    ...talk,
    lines: say(talk.lines),
    ...(talk.replies && {
      replies: talk.replies.map((r) => ({
        text: r.text,
        ...(r.then && { then: say(r.then) }),
      })),
    }),
  };
}

/** How long somebody types this (s). */
export const typingTime = (text: string): number =>
  Math.min(3.6, 0.9 + text.length * 0.035);
