import type { HeldSpec } from './types';
import type { ActRecord, ActSpec } from './types';

// Acts of the pack `study` (art/acts_study.py): the library, the class, the labs
// and the teacher. Owned by the branch of that pack.

/** Where the clips have the things on the table: right of the chair, above the top, ahead. */
const BOOK_AT = [0, 0.001, -0.475] as const;
const book: HeldSpec = { thing: 'study.book', hand: 'table', at: BOOK_AT };
const notebook: HeldSpec = {
  thing: 'study.notebook',
  hand: 'table',
  at: [0.15, 0.001, -0.4],
};
/** `at` and `turn` as printed by art/acts_study.py. */
const pen: HeldSpec = {
  thing: 'study.pen',
  hand: 'r',
  at: [-0.0018, 0.0289, -0.063],
  turn: [89, 44.6, -16.9],
};

/** The leaf goes over in these seconds of the clip `Page`. */
const OVER = [5.35, 6.35] as const;
const STEPS = 12;
const leaves = Array.from({ length: STEPS }, (_, i): HeldSpec => {
  const t = (i + 0.5) / STEPS;
  const long = OVER[1] - OVER[0];
  return {
    thing: 'study.leaf',
    hand: 'table',
    at: [0, 0.014, BOOK_AT[2]],
    // The same ease as the fingers.
    turn: [0, 0, 180 * t * t * (3 - 2 * t)],
    from: OVER[0] + (i / STEPS) * long,
    until: OVER[0] + ((i + 1) / STEPS) * long,
  };
});

const sit = (clip: string, spec: Partial<ActSpec> = {}): ActSpec => ({
  clip,
  posture: 'sit',
  loop: true,
  fade: 0.7,
  ...spec,
});
const stand = (clip: string, spec: Partial<ActSpec> = {}): ActSpec => ({
  clip,
  posture: 'stand',
  loop: true,
  fade: 0.6,
  ...spec,
});

export const STUDY_ACTS: ActRecord<'study'> = {
  // The library
  'study.read': sit('Read', { reach: 'lr', held: book }),
  'study.page': sit('Page', {
    loop: false,
    reach: 'lr',
    held: [book, ...leaves],
  }),
  'study.readHead': sit('ReadHead', { reach: 'r', held: book }),
  'study.worry': sit('Worry', { held: book }),
  'study.readUp': sit('ReadUp', {
    held: {
      thing: 'study.bookUp',
      hand: 'r',
      at: [0.063, 0.0497, -0.0856],
      turn: [-86.5, -7, -112.9],
    },
  }),
  'study.finger': sit('Finger', { reach: 'lr', held: book }),
  'study.doze': sit('Doze', { reach: 'lr', held: book }),
  // The class
  'study.write': sit('Write', { reach: 'lr', held: [notebook, pen] }),
  'study.writeFast': sit('WriteFast', { reach: 'lr', held: [notebook, pen] }),
  'study.headDown': sit('HeadDown', { reach: 'lr', fade: 1.4 }),
  'study.think': sit('Think', { reach: 'l', held: [notebook, pen] }),
  'study.raise': sit('Raise', { loop: false, reach: 'l', held: notebook }),
  'study.whisperL': sit('WhisperL', { reach: 'l', held: notebook }),
  'study.whisperR': sit('WhisperR', { reach: 'r', held: notebook }),
  'study.listenL': sit('ListenL', { reach: 'lr', held: notebook }),
  'study.listenR': sit('ListenR', { reach: 'lr', held: notebook }),
  // The labs
  'study.type': sit('Type', { reach: 'lr' }),
  'study.typeTwo': sit('TypeTwo', { reach: 'lr' }),
  'study.typeOne': sit('TypeOne', { reach: 'lr' }),
  'study.mouse': sit('Mouse', { reach: 'lr' }),
  'study.leanBack': sit('LeanBack'),
  'study.callL': sit('CallL', { loop: false, fade: 0.5, reach: 'r' }),
  'study.callR': sit('CallR', { loop: false, fade: 0.5, reach: 'l' }),
  'study.peekL': sit('PeekL', { reach: 'lr' }),
  'study.peekR': sit('PeekR', { reach: 'lr' }),
  // The teacher
  'study.board': stand('Board', {
    reach: 'r',
    held: {
      thing: 'study.marker',
      hand: 'r',
      at: [-0.0018, 0.0289, -0.063],
      turn: [104.5, 65.4, -29.8],
    },
  }),
  'study.explain': stand('Explain', { talk: true }),
  'study.pointBoard': stand('PointBoard', { loop: false, talk: true }),
  'study.lectern': stand('Lectern', { reach: 'lr', talk: true }),
};
