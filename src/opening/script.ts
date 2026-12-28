// "The last night": every word of the opening. Roman Urdu as friends talk, English
// below it. A woman plays it with Hira, a man with Ali.

export type Body = 'male' | 'female';
export interface Line {
  who: string;
  ur: string;
  en: string;
}
export interface Message {
  /** Written by the player. */
  mine?: boolean;
  ur: string;
  en: string;
}

/** Mode of the bomb game that plays the opening (src/opening/game.ts). */
export const LAST_NIGHT = 'lastnight';

export const friendOf = (body: Body): string =>
  body === 'female' ? 'Hira' : 'Ali';
export const GUARD = 'Chacha Rafiq';

/** While the campus still loads the friend goes on writing. */
export const MORE: readonly Message[] = [
  { ur: 'Baarish bohat tez hai. Achha hai.', en: 'It is pouring. Good.' },
  {
    ur: 'Chacha Rafiq round pe nikal gaye.',
    en: 'Chacha Rafiq has started his round.',
  },
  { ur: 'Jaldi!!', en: 'Quick!!' },
];

/** Read on the black screen while the campus loads. */
export const chatOf = (body: Body): readonly Message[] => [
  { ur: 'Kahan ho??', en: 'Where are you??' },
  {
    ur: 'Teen lag gaye. Aakhri tumhare paas hai.',
    en: 'Three are set. You have the last one.',
  },
  {
    mine: true,
    ur: body === 'female' ? 'Aa rahi hoon.' : 'Aa raha hoon.',
    en: 'I am coming.',
  },
  {
    ur: 'Aaj raat F Block nahi bachega.',
    en: 'F Block will not survive tonight.',
  },
];

export const linesOf = (body: Body, block: string) => {
  const f = friendOf(body),
    she = body === 'female';
  return {
    hurry: {
      who: f,
      ur: she ? 'Do minute hain! Bhaago!' : 'Bhai, do minute hain! Bhaag!',
      en: 'We have two minutes! Run!',
    },
    light: {
      who: f,
      ur: 'Chacha ki torch se bach ke!',
      en: "Stay out of the guard's light!",
    },
    near: {
      who: f,
      ur: 'Bas woh kona. Wahan rakh do.',
      en: 'That corner. Put it down there.',
    },
    caught: {
      who: GUARD,
      ur: 'Oye! Kaun hai udhar?!',
      en: 'Hey! Who is there?!',
    },
    again: {
      who: f,
      ur: 'Utho! Abhi waqt hai!',
      en: 'Get up! There is still time!',
    },
    set: {
      who: f,
      ur: 'Chaaron lag gaye. BUTTON!',
      en: 'All four are set. THE BUTTON!',
    },
    seen: {
      who: GUARD,
      ur: 'Ruk jao! Andar kuch hai!',
      en: 'Stop! There is something inside!',
    },
    here: { who: f, ur: 'Idhar! Idhar!', en: 'Here! Over here!' },
    sure: { who: f, ur: 'Yaqeen hai?', en: 'Are you sure?' },
    began: {
      who: 'You',
      ur: 'Yeh sab pehle din se shuru hua tha.',
      en: 'All of this began on the very first day.',
    },
    where: {
      who: she ? 'A girl' : 'A boy',
      ur: she
        ? `Suno, Block ${block} kahan hai?`
        : `Bhai, Block ${block} kahan hai?`,
      en: `Excuse me, where is Block ${block}?`,
    },
    follow: {
      who: 'You',
      ur: 'Pata nahi. Follow me.',
      en: 'No idea. Follow me.',
    },
    name: {
      who: f,
      ur: `Main ${f}. Naam yaad rakhna.`,
      en: `I am ${f}. Remember the name.`,
    },
    walk1: {
      who: f,
      ur: she ? 'Tum pehle bhi yahan aayi ho?' : 'Tu pehle bhi yahan aaya hai?',
      en: 'Have you been here before?',
    },
    walk2: {
      who: 'You',
      ur: 'Nahi. Shortcut hai.',
      en: 'No. It is a shortcut.',
    },
    walk3: {
      who: f,
      ur: 'Yeh F Block itna purana kyun hai?',
      en: 'Why is this F Block so old?',
    },
    found: {
      who: f,
      ur: 'Mil gaya! Class mein milte hain.',
      en: 'Found it! See you in class.',
    },
    alone: {
      who: f,
      ur: she
        ? 'Achha, main chalti hoon. Milte hain.'
        : 'Achha, main chalta hoon. Milte hain.',
      en: 'All right, I am off. See you.',
    },
    b3: {
      who: 'You',
      ur: 'B3? F Block mein B3 hai hi nahi …',
      en: 'B3? F Block has no B3 …',
    },
  } satisfies Record<string, Line>;
};
export type LineId = keyof ReturnType<typeof linesOf>;

export const STRANGER: Message = {
  ur: 'F Block ki lift mein B3 mat dabana.',
  en: 'Do not press B3 in the lift of F Block.',
};

/** 0..1 with a soft start and end. */
export const soft = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};
/** The clock never runs out on a slow player: the last seconds just get longer. */
export const clockLeft = (from: number, gone: number, least = 5): number =>
  Math.max(least, Math.ceil(from - gone));
export const clockText = (s: number): string =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
