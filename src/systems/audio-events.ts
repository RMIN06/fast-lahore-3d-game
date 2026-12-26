// The game's sound API. Anything that wants a sound calls `playSound`; it is a
// tiny event bus with no Web Audio in it, so mini-games, rules and unit tests
// can import it freely (nothing plays, and nothing breaks, when no audio engine
// is listening). The engine (src/world/audio-engine.ts) subscribes once.
//
//   import { playSound } from '../systems/audio-events';
//   playSound('ball-bounce', { ball: 'cricket', surface: 'turf', at, strength });
//
// `at` is the world position in metres; leave it out for sounds at the player's
// ear (interface). `strength` is 0..1 (default 0.7): how hard the hit was. It
// changes loudness AND brightness, so pass the real impact speed scaled to 0..1.

export type Vec3 = readonly [number, number, number];

/** Every sound the game can ask for, with what it is. */
export const SOUNDS = {
  // Balls and bats
  'cricket-bat': 'cricket ball hit with the middle of the bat',
  'cricket-edge': 'thin edge off the bat',
  'cricket-stumps': 'ball breaks the wicket: stumps and bails',
  'racket-hit': 'badminton racket strings on the shuttle',
  'shuttle-land': 'shuttle drops on the court',
  'paddle-hit': 'table tennis bat on the ball',
  'ball-bounce': 'a ball meets the ground, a table or a wall (ball, surface)',
  'ball-kick': 'football kicked',
  'ball-catch': 'ball caught in hands or gloves',
  'goal-post': 'ball hits a metal goal post',
  'goal-net': 'ball runs into a goal net',
  'basket-rim': 'basketball on the metal rim',
  'basket-board': 'basketball on the backboard',
  'basket-net': 'clean basket: the net swishes',
  swing: 'racket, bat or arm swung through the air',
  whistle: 'referee: one short whistle (foul, start)',
  'whistle-long': 'referee: long whistle (half or full time)',
  applause: 'a few people clap (no voices)',
  'crowd-hum': 'many people beside the ground talk: six seconds, soft ends',
  'crowd-roar': 'the crowd shouts and claps: boundary or wicket',
  'crowd-ooh': 'the crowd: that was close',
  'cricket-appeal': 'the fielders shout for a wicket',
  // Chess
  'piece-lift': 'wooden piece picked up',
  'piece-place': 'wooden piece with felt set down',
  'piece-slide': 'wooden piece slid across the board',
  'piece-capture': 'one wooden piece knocks another',
  'piece-topple': 'king laid down (resign, mate)',
  'your-turn': 'two knuckles on wood: check, your turn',
  // The player and the world
  jump: 'push off the ground',
  sit: 'sit down on a chair or bench',
  stand: 'stand up',
  'door-open': 'room door opens: handle, hinge',
  'door-close': 'room door shuts: swing, thud, latch',
  bell: 'electric class bell',
  // Phone, menus, conversation
  'ui-click': 'button pressed',
  'ui-toggle': 'switch, checkbox, tab or slider step',
  'ui-confirm': 'main action accepted',
  'ui-back': 'close, cancel, go back',
  'ui-error': 'not possible',
  'phone-open': 'phone taken out',
  'phone-close': 'phone put away',
  'phone-message': 'new message',
  'map-open': 'paper map unfolded',
  'map-close': 'paper map folded',
  notice: 'on-screen notice',
  'talk-open': 'conversation starts',
  'talk-next': 'next line of the conversation',
  'talk-close': 'conversation ends',
  // Classroom games
  'step-tile': 'one walking step on tiles (the teacher)',
  'marker-write': 'one stroke of a marker on a whiteboard',
  'marker-cap': 'cap pushed onto a marker',
  'cough-low': 'teacher coughs twice, low voice',
  'cough-high': 'teacher coughs twice, high voice',
  whisper: 'somebody whispers (no words)',
  'phone-tap': 'phone game: a piece lands',
  'phone-sizzle': 'phone game: a perfect landing',
  'phone-miss': 'phone game: missed',
  'phone-buzz': 'phone vibrates once',
  'desk-slap': 'caught: a flat hand on the desk, twice',
  'paper-crumple': 'a sheet of paper is crumpled into a ball',
  'paper-hit': 'paper ball hits something',
  'paper-bin': 'paper ball drops into the bin',
  // Carrom
  'carrom-flick': 'striker flicked off the finger',
  'carrom-hit': 'carrom coins click together',
  'carrom-cushion': 'coin or striker meets the wooden frame',
  'carrom-pocket': 'coin drops into the corner net',
  'carrom-place': 'coin put back on the board',
  // The tea counter
  cup: 'cup set down on its saucer',
  spoon: 'tea stirred',
  sip: 'hot tea sipped',
  blow: 'somebody blows on hot tea',
  plates: 'plates stacked',
  tray: 'steel tray or pan put down',
  'tea-pour': 'tea or milk poured in a thin stream',
  'tea-boil': 'milk tea bubbling in the pan',
  'tea-flame': 'gas ring lit',
  'tea-fry': 'dough dropped into hot oil or on the griddle',
  'tea-bottle': 'cold drink opened: cap and fizz',
  'tea-coins': 'coins dropped on a steel tray',
  'tea-till': 'money drawer shuts, small bell',
  // The small motorbike
  'moto-kick': 'kick start: the engine turns over, nothing catches',
  'moto-cough': 'kick start: a few firings, then silence',
  'moto-start': 'kick start: it catches, revs and settles (3 s)',
  'moto-idle': 'engine idling (2.6 s, overlap by 0.3 s)',
  'moto-fuel': 'petrol running through a thin pipe',
  'moto-lever': 'tap or lever clicks over',
  'moto-spanner': 'spanner turned',
  'moto-spark': 'spark snaps across the plug',
  'moto-chain': 'slack chain rattles',
  'moto-roll': 'motorbike pushed a metre',
  'moto-clunk': 'two parked bikes touch',
  // Games around the campus
  puddle: 'a shoe comes down in a puddle',
  'paper-wet': 'a sheet of paper gets soaked',
  shutter: 'camera takes a picture',
  'call-friend': 'the friend in the fog calls (vowels, no words)',
  'call-deep': 'a deep voice calls',
  'call-seller': 'a seller calls out his tea',
  'call-high': 'a high voice calls',
  'call-you': 'the player calls',
  'clap-friend': 'the friend claps: one, then two quick ones',
  'clap-other': 'somebody else claps: two quick ones, then one',
  'go-tick': 'three, two, one: a knock on wood each',
  'go-start': 'go! One open stroke on a duff',
  checkpoint: 'passed: rim and open stroke of a duff',
  'well-done': 'three strokes on a duff and a few people clap',
  'too-bad': 'not this time: three damped strokes, slower and slower',
  reel: 'kite line runs off the reel',
  'line-rub': 'two kite lines saw at each other',
  'line-cut': 'a kite line parts',
  'duff-win': 'a few glad strokes on a duff',
  'power-down': 'the power goes',
  'power-up': 'the power is back',
  breaker: 'heavy switch',
  sparks: 'wrong switch: buzz and crackle',
  meow: 'a cat',
  rattle: 'loose sheet of metal in the wind',
  owl: 'small owl',
  'follow-step': 'somebody walks not far away',
  keyring: 'bunch of keys on a belt',
  bin: 'tin bin falls over',
} as const;
export type SoundId = keyof typeof SOUNDS;

export type BallKind =
  'cricket' | 'football' | 'futsal' | 'basketball' | 'tabletennis' | 'tape';
/** What a ball lands on. */
export type BounceSurface =
  'turf' | 'grass' | 'clay' | 'concrete' | 'tile' | 'wood' | 'table';

export interface SoundOptions {
  /** World position (m). Without it the sound is at the listener. */
  at?: Vec3 | undefined;
  /** How hard, 0..1 (default 0.7). Under 0.02 nothing plays. */
  strength?: number | undefined;
  /** For `ball-bounce` (default football). */
  ball?: BallKind | undefined;
  /** For `ball-bounce` (default concrete). */
  surface?: BounceSurface | undefined;
  /** Seconds from now (default 0). */
  delay?: number | undefined;
}

type Listener = (id: SoundId, options: SoundOptions) => void;
const listeners = new Set<Listener>();
const NONE: SoundOptions = {};

/** Play a sound once. Safe to call from anywhere, any time. */
export function playSound(id: SoundId, options: SoundOptions = NONE): void {
  for (const l of listeners) l(id, options);
}

/** The engine (or a test) listens here; returns the unsubscribe function. */
export function onSound(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Impact speed (m/s) to `strength`: 0 below `rest` (so a ball that has settled
 * is silent), 1 at `full`.
 */
export const impactStrength = (speed: number, full = 14, rest = 0.35) =>
  speed <= rest
    ? 0
    : Math.min(1, Math.sqrt((speed - rest) / Math.max(1e-3, full - rest)));
