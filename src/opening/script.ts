// "The last night": every word of the opening. Roman Urdu as friends talk, English
// below it. A woman sees it with Hira, a man with Ali.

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

/** On the phone, one after the other, faster and faster. */
export const chatOf = (body: Body): readonly Message[] => [
  { ur: 'KAHAN HO??', en: 'Where are you??' },
  {
    ur: 'Teen lag gaye. Aakhri tumhare paas hai.',
    en: 'Three are set. You have the last one.',
  },
  {
    mine: true,
    ur: body === 'female' ? 'Aa rahi hoon.' : 'Aa raha hoon.',
    en: 'I am coming.',
  },
];
/** The last one, in red. */
export const VOW: Message = {
  ur: 'Aaj raat F Block nahi bachega.',
  en: 'Tonight F Block will not survive.',
};
/** While the campus still loads: under the name of the friend who calls. */
export const WAITING: readonly Message[] = [
  { ur: 'Phone uthao!', en: 'Pick up!' },
  { ur: 'Baarish tez ho rahi hai …', en: 'The rain gets heavier …' },
  {
    ur: 'Chacha Rafiq round pe nikal gaye!',
    en: 'Chacha Rafiq has started his round!',
  },
  { ur: 'Waqt nahi hai!!', en: 'There is no time!!' },
];

/**
 * The block the two talk about: never the one behind them. E if it can be, else the
 * one that is farthest away. `blocks`: name and middle of each.
 */
export function otherBlock(
  blocks: readonly { id: string; at: readonly [number, number] }[],
  [x, z]: readonly [number, number],
): string {
  const far = blocks
    .map(({ id, at }) => ({ id, d: Math.hypot(at[0] - x, at[1] - z) }))
    .sort((a, b) => a.d - b.d);
  return far.slice(1).find((b) => b.id === 'E')?.id ?? far.at(-1)?.id ?? 'E';
}

export const linesOf = (body: Body, block: string) => {
  const f = friendOf(body),
    she = body === 'female';
  return {
    out: {
      who: f,
      ur: 'Suno … Chacha bahar hain.',
      en: 'Listen … Chacha is out there.',
    },
    hurry: {
      who: f,
      ur: she ? 'Do minute hain! BHAAGO!' : 'Bhai, do minute hain! BHAAG!',
      en: 'We have two minutes! RUN!',
    },
    light: {
      who: f,
      ur: 'Torch se bach ke!',
      en: 'Stay out of his light!',
    },
    caught: {
      who: GUARD,
      ur: 'Oye! Kaun hai udhar?!',
      en: 'Hey! Who is there?!',
    },
    cat: { who: GUARD, ur: 'Hmm … billi hogi.', en: 'Hmm … must be a cat.' },
    set: {
      who: f,
      ur: 'Chaaron lag gaye. BUTTON!',
      en: 'All four are set. THE BUTTON!',
    },
    seen: { who: GUARD, ur: 'RUK JAO!!', en: 'STOP!!' },
    sure: { who: f, ur: 'Yaqeen hai?', en: 'Are you sure?' },
    began: {
      who: 'You',
      ur: 'Yeh sab pehle din se shuru hua tha.',
      en: 'All of this began on the very first day.',
    },
    where: {
      who: she ? 'A girl' : 'A boy',
      ur: `${she ? 'Suno!' : 'Bhai, suno!'} ${block} Block kidhar hai?`,
      en: `Excuse me! Where is ${block} Block?`,
    },
    first: {
      who: 'You',
      ur: 'Pata nahi. Mera bhi pehla din hai.',
      en: 'No idea. It is my first day too.',
    },
    lost: {
      who: she ? 'A girl' : 'A boy',
      ur: 'Achha? Phir to hum dono gum hain!',
      en: 'Really? Then we are both lost!',
    },
    sleep: {
      who: 'You',
      ur: 'Suna hai yahan neend nahi milti.',
      en: 'I heard nobody gets any sleep here.',
    },
    friends: {
      who: she ? 'A girl' : 'A boy',
      ur: she
        ? 'Neend chhoro. Yahan dost milti hain.'
        : 'Neend chhoro. Yahan dost milte hain.',
      en: 'Forget sleep. Here you find friends.',
    },
    name: { who: f, ur: `Main ${f}.`, en: `I am ${f}.` },
    remember: { who: f, ur: 'Mujhe yaad rakhna.', en: 'Remember me.' },
    enjoy: {
      who: f,
      ur: 'Aur FAST mein khoob maze karna!',
      en: 'And have a good time at FAST!',
    },
  } satisfies Record<string, Line>;
};
export type LineId = keyof ReturnType<typeof linesOf>;

/** 0..1 with a soft start and end. */
export const soft = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/**
 * A heavy thing on a spring that does not swing: `off` from its goal and `speed`, a
 * moment later. It falls behind a moving goal by speed / `ease`.
 */
export const spring = (
  off: number,
  speed: number,
  ease: number,
  dt: number,
): [off: number, speed: number] => {
  const w = 2 * ease,
    fade = Math.exp(-w * dt),
    pull = (speed + w * off) * dt;
  return [(off + pull) * fade, (speed - w * pull) * fade];
};

type Point = [number, number, number];
/** A way with round corners: nobody in a film turns like a chess piece. */
export function rounded(
  way: readonly Readonly<Point>[],
  radius = 1.4,
): Point[] {
  const out: Point[] = [];
  way.forEach((b, i) => {
    const a = way[i - 1],
      c = way[i + 1];
    if (!a || !c) {
      out.push([...b]);
      return;
    }
    const la = Math.hypot(a[0] - b[0], a[2] - b[2]),
      lc = Math.hypot(c[0] - b[0], c[2] - b[2]);
    if (la < 0.01 || lc < 0.01) return;
    const mix = (p: Readonly<Point>, l: number): Point => {
      const k = Math.min(radius, l / 2) / l;
      return [
        b[0] + (p[0] - b[0]) * k,
        b[1] + (p[1] - b[1]) * k,
        b[2] + (p[2] - b[2]) * k,
      ];
    };
    const from = mix(a, la),
      to = mix(c, lc);
    for (let n = 0; n <= 6; n += 1) {
      const t = n / 6,
        u = 1 - t;
      out.push(
        [0, 1, 2].map(
          (j) => u * u * from[j]! + 2 * u * t * b[j]! + t * t * to[j]!,
        ) as Point,
      );
    }
  });
  return out;
}
/** The angle a lens needs to keep somebody equally big while the camera goes away. */
export const vertigo = (width: number, far: number): number =>
  (2 * Math.atan(width / (2 * far)) * 180) / Math.PI;

/** So many times the film is asked for when it does not come. */
export const TRIES = 6;
/** The campus stands and has its walking map, but no place for the film (ms). */
const NO_PLACE_MS = 25_000,
  /** The walking map never comes: longer than any computer needs for it (ms). */
  NO_MAP_MS = 240_000;
/**
 * Waiting for the film. A slow computer or a slow line must never cost a new player
 * the story, so it is given up only when there is really nothing to wait for.
 */
export const filmNext = (now: {
  /** The game of the film runs or is asked for. */
  busy: boolean;
  /** Its first scene has been seen. */
  began: boolean;
  /** So often it was asked for already. */
  tries: number;
  /** The walking map is still being made. */
  mapComes: boolean;
  /** Everything it needs is there. */
  place: boolean;
  /** Since the campus stands (ms). */
  waited: number;
}): 'wait' | 'ask' | 'end' => {
  if (now.busy) return 'wait';
  if (now.began || now.tries >= TRIES) return 'end';
  if (now.place) return 'ask';
  return now.waited > (now.mapComes ? NO_MAP_MS : NO_PLACE_MS) ? 'end' : 'wait';
};
