import type { Surface } from '../systems/audio';
import type { Bird } from '../systems/audio-scene';
import type { BallKind, BounceSurface } from '../systems/audio-events';
import type { Recipe } from '../fx/recipe';
import { TOPICS } from '../fx/sounds';
import { RHYTHMS } from '../systems/duff';
import { level, seeded, tidy } from './audio-dsp';
import type { Buf } from './audio-dsp';
import { turnsOf } from './audio-birds';
import * as cafe from './audio-synth-cafe';
import * as crowd from './audio-synth-crowd';
import * as duff from './audio-synth-duff';
import * as games from './audio-synth-games';
import * as life from './audio-synth-life';
import * as insects from './audio-synth-insects';
import * as nature from './audio-synth-nature';
import * as room from './audio-synth-classroom';
import * as places from './audio-synth-places';
import * as campus from './audio-synth-world';
import { impulse, SPACES } from './audio-impulse';

// The list of every sound buffer the game renders at start (in a worker), with
// the loudness it is brought to. `lufs` IS the mix: how loud the sound is at
// its reference distance with all volumes at 1 (one-shots: loudest 400 ms).

const once = (
  lufs: number,
  takes: number,
  make: Recipe['make'],
  more: Partial<Recipe> = {},
): Recipe => ({ lufs, takes, make, ...more });
const loop = (
  lufs: number,
  make: Recipe['make'],
  half = false,
  takes = 1,
): Recipe => ({ lufs, takes, make, loop: true, half });

export const SURFACES: readonly Surface[] = [
  'grass',
  'paving',
  'tile',
  'stairs',
  'carpet',
  'asphalt',
  'clay',
];
/**
 * Loudness of a walking step, recorded or computed: a detail under birds,
 * voices and even the open air, never the main sound.
 */
export const STEP_LEVEL: Record<Surface, number> = {
  grass: -39,
  paving: -36.5,
  tile: -39,
  stairs: -38.5,
  carpet: -43,
  asphalt: -37,
  clay: -39,
};
export const BALLS: readonly BallKind[] = [
  'cricket',
  'tape',
  'football',
  'futsal',
  'basketball',
  'tabletennis',
];
export const FLOORS: readonly BounceSurface[] = [
  'turf',
  'grass',
  'clay',
  'concrete',
  'tile',
  'wood',
  'table',
];

/**
 * Sounds are rendered a group at a time, when the player gets near a place
 * that needs them, so nothing is computed or kept in memory for no reason.
 */
const BASE = [
  'start',
  'ui',
  'street',
  'birds',
  'night',
  'water',
  'rain',
  'indoor',
  'cafe',
  'sports',
  'board',
  'classroom',
  'carrom',
  'counter',
  'moto',
  'world',
  'duff',
] as const;
/** Topics of src/fx/sounds come after the fixed groups. */
export type Group = (typeof BASE)[number] | `fx-${string}`;
export const GROUPS: readonly Group[] = [
  ...BASE,
  ...TOPICS.map(({ topic }) => `fx-${topic}` as const),
];

const recipes = new Map<string, Recipe>();
const groups = new Map<Group, string[]>(GROUPS.map((g) => [g, []]));
const within =
  (group: Group) =>
  (name: string, recipe: Recipe): void => {
    recipes.set(name, recipe);
    groups.get(group)!.push(name);
  };
const HALF = { half: true };

{
  const add = within('start');
  for (const s of SURFACES)
    add(
      `step-${s}`,
      once(STEP_LEVEL[s], 6, (sr, r) => places.step(sr, r, s, false)),
    );
  add(
    'ui-click',
    once(-33, 3, (sr, r) => games.tap(sr, r, 1150)),
  );
  add(
    'ui-toggle',
    once(-35, 3, (sr, r) => games.tap(sr, r, 1650, 0.0008)),
  );
  add('air', loop(-38.5, nature.openAir, true));
  add('leaves', loop(-38, nature.leaves, true));
  for (const s of SURFACES)
    add(
      `run-${s}`,
      once(STEP_LEVEL[s], 5, (sr, r) => places.step(sr, r, s, true)),
    );
  add(
    'cloth',
    once(-46, 5, (sr, r) => places.cloth(sr, r, false)),
  );
  add(
    'jump',
    once(-38, 3, (sr, r) => places.cloth(sr, r, true)),
  );
  add('door-open', once(-30, 3, places.doorOpen));
  add('door-close', once(-27, 3, places.doorClose, { out: 0.05 }));
  add('sit', once(-33, 2, places.sit));
  add(
    'stand',
    once(-38, 2, (sr, r) => places.cloth(sr, r, true)),
  );
}
{
  const add = within('ui');
  // One soft click each: brighter for yes, duller for back; a dull double knock for no.
  add(
    'ui-confirm',
    once(-31, 2, (sr, r) => games.tap(sr, r, 1350, 0.0016)),
  );
  add(
    'ui-back',
    once(-34, 2, (sr, r) => games.tap(sr, r, 640, 0.0024)),
  );
  add(
    'ui-error',
    once(-33, 2, (sr, r) =>
      duff.knocks(sr, r, [
        [0, 0.8],
        [0.1, 1],
      ]),
    ),
  );
  add(
    'phone-open',
    once(-31, 2, (sr, r) => games.phone(sr, r, true)),
  );
  add(
    'phone-close',
    once(-32, 2, (sr, r) => games.phone(sr, r, false)),
  );
  // Two quick knocks: somebody has written.
  add(
    'phone-message',
    once(-30, 2, (sr, r) =>
      duff.knocks(sr, r, [
        [0, 0.7],
        [0.13, 1],
      ]),
    ),
  );
  add(
    'map-open',
    once(-31, 2, (sr, r) => games.paper(sr, r, true)),
  );
  add(
    'map-close',
    once(-33, 2, (sr, r) => games.paper(sr, r, false)),
  );
  add(
    'notice',
    once(-32, 2, (sr, r) => duff.knocks(sr, r, [[0, 1]])),
  );
  add(
    'talk-open',
    once(-34, 2, (sr, r) => games.tap(sr, r, 980, 0.0018)),
  );
  add(
    'talk-next',
    once(-37, 3, (sr, r) => games.tap(sr, r, 820, 0.0018)),
  );
  add(
    'talk-close',
    once(-35, 2, (sr, r) => games.tap(sr, r, 560, 0.0026)),
  );
  // Also used by the games on the phone, so they are there from the start.
  add('well-done', once(-27, 2, duff.wellDone, { out: 0.2 }));
  add('too-bad', once(-29, 2, duff.tooBad, { out: 0.1 }));
  add('checkpoint', once(-29, 3, duff.checkpoint, { out: 0.1 }));
  add('bell', once(-25, 1, places.classBell, { out: 0.4, half: true }));
}
{
  const add = within('street');
  add(
    'traffic',
    loop(-34, (sr, r, t) => nature.trafficBed(sr, r, t ? 23 : 17), true, 2),
  );
  const by =
    (kind: nature.Vehicle): Recipe['make'] =>
    (sr, r) =>
      nature.vehicle(sr, r, kind);
  add('car', once(-31, 3, by('car'), { half: true, out: 0.1 }));
  add('bike', once(-31, 3, by('bike'), { half: true, out: 0.1 }));
  add('rickshaw', once(-32, 2, by('rickshaw'), { half: true, out: 0.1 }));
  add('horn', once(-35, 5, nature.horn, { half: true, out: 0.1 }));
}
{
  const add = within('birds');
  // Several names for one bird: the director takes turns with them, so that no
  // call comes again within half a minute (audio-birds.ts).
  const bird = (
    name: Bird,
    takes: number,
    lufs: number,
    make: Recipe['make'],
  ) =>
    turnsOf(name).forEach((turn) => add(turn, once(lufs, takes, make, HALF)));
  bird('sparrow', 3, -34, nature.sparrow);
  bird('myna', 3, -30, nature.myna);
  bird('crow', 2, -28, nature.crow);
  bird('bulbul', 3, -31, nature.bulbul);
  bird('dove', 3, -32, nature.dove);
  bird('kite', 2, -33, nature.kite);
  bird('parakeet', 2, -33, nature.parakeet);
  add('flutter', once(-39, 3, nature.flutter));
}
{
  const add = within('night');
  // Averages over a loop full of rests: a chirp itself is about 8 dB louder.
  add('crickets', loop(-44, insects.nightBed, true));
  add('cricket-near', loop(-48, insects.nearCricket, true));
}
{
  const add = within('rain');
  add('rain', loop(-30, nature.rain, true));
  add('room-rain', loop(-36, nature.rainRoof, true));
  add('step-wet', once(-44, 6, nature.wetStep));
  add('thunder', once(-25, 3, nature.thunder, { out: 1.2, ...HALF }));
}
{
  const add = within('water');
  add(
    'fountain',
    loop(-32, (sr, r) => nature.fountain(sr, r, 31, true), true),
  );
  add(
    'jets',
    loop(-36, (sr, r) => nature.fountain(sr, r, 37, false), true),
  );
}
{
  const add = within('indoor');
  add(
    'room',
    loop(-40, (sr, r) => places.roomTone(sr, r, 0.15), true),
  );
  add(
    'corridor',
    loop(-39, (sr, r) => places.roomTone(sr, r, 0.7), true),
  );
  add('hush', loop(-40, places.hushTone, true));
  add('fans', loop(-35.5, places.labFans, true));
  add('ceiling-fan', loop(-39, places.ceilingFan, true));
  add('ac', loop(-38, places.acUnit, true));
  add('page', once(-39, 5, places.page));
  add('book', once(-36, 3, places.book));
  add('keys', once(-38, 5, places.keys));
  add('creak', once(-40, 4, places.creak));
  add('chair', once(-34, 4, places.chair));
}
{
  const add = within('cafe');
  add(
    'murmur',
    loop(
      -30,
      (sr, r, t) => places.murmur(sr, r, 13 + 4 * t, 18 - 5 * t, 1),
      true,
      2,
    ),
  );
  add('cup', once(-33, 6, places.cup));
  add('spoon', once(-37, 4, places.spoon));
  add('sip', once(-39, 5, cafe.sip));
  add('blow', once(-43, 3, cafe.blow));
  add('plates', once(-32, 4, places.plates));
  add('tray', once(-33, 3, places.tray));
  add('sizzle', loop(-36, places.sizzle));
}
{
  const add = within('sports');
  add('cricket-bat', once(-19, 4, games.bat));
  add('cricket-edge', once(-29, 3, games.edge));
  add('cricket-stumps', once(-24, 3, games.stumps));
  add('racket-hit', once(-25, 5, games.racket));
  add('shuttle-land', once(-34, 3, games.shuttleLand));
  add('paddle-hit', once(-28, 5, games.paddle));
  add('ball-kick', once(-24, 5, games.kick));
  add('ball-catch', once(-28, 3, games.catchBall));
  add('goal-post', once(-24, 3, games.goalPost));
  add('goal-net', once(-28, 3, games.goalNet));
  add('basket-rim', once(-25, 4, games.rim));
  add('basket-board', once(-25, 3, games.backboard));
  add('basket-net', once(-28, 3, games.basketNet));
  add('swing', once(-31, 4, games.swing));
  add(
    'whistle',
    once(-29, 2, (sr, r) => games.whistle(sr, r, 0.38)),
  );
  add(
    'whistle-long',
    once(-29, 2, (sr, r) => games.whistle(sr, r, 1.15)),
  );
  add('applause', once(-27, 3, games.applause, { out: 0.2 }));
  add('crowd-hum', once(-25, 3, crowd.crowdHum, { out: 0.2, half: true }));
  add('crowd-roar', once(-19, 3, crowd.crowdRoar, { out: 0.2 }));
  add('crowd-ooh', once(-21, 2, crowd.crowdOoh, { out: 0.2 }));
  add('cricket-appeal', once(-19, 3, crowd.appeal, { out: 0.1 }));
  for (const b of BALLS)
    for (const s of FLOORS)
      add(
        `bounce-${b}-${s}`,
        once(b === 'tabletennis' ? -30 : -26, 2, (sr, r) =>
          games.bounce(sr, r, b, s),
        ),
      );
}
{
  const add = within('board');
  add('piece-place', once(-29, 5, games.piecePlace));
  add('piece-lift', once(-38, 3, games.pieceLift));
  add('piece-slide', once(-35, 3, games.pieceSlide));
  add('piece-capture', once(-27, 3, games.pieceCapture));
  add('piece-topple', once(-29, 2, games.pieceTopple));
  add(
    'your-turn',
    once(-31, 3, (sr, r) =>
      duff.knocks(sr, r, [
        [0, 1],
        [0.17, 0.6],
      ]),
    ),
  );
}
{
  const add = within('carrom');
  add('carrom-flick', once(-29, 4, life.carromFlick));
  add('carrom-hit', once(-28, 7, life.carromHit));
  add('carrom-cushion', once(-28, 5, life.carromCushion));
  add('carrom-pocket', once(-26, 4, life.carromPocket));
  add('carrom-place', once(-30, 4, games.coinPlace));
}
{
  const add = within('counter');
  add('tea-pour', once(-32, 3, life.pour));
  add('tea-boil', once(-34, 3, life.boil));
  add('tea-flame', once(-32, 2, life.flame));
  add('tea-fry', once(-32, 3, life.fry));
  add('tea-bottle', once(-31, 3, life.bottle));
  add('tea-coins', once(-31, 4, life.coins));
  add('tea-till', once(-29, 2, life.till));
}
{
  const add = within('moto');
  add('moto-kick', once(-28, 4, life.kick));
  add('moto-cough', once(-26, 3, life.cough));
  add('moto-start', once(-23, 2, life.start, { out: 0.2 }));
  add('moto-idle', once(-27, 3, life.idle, { out: 0.2 }));
  add('moto-fuel', once(-33, 2, life.fuel));
  add('moto-lever', once(-32, 3, life.lever));
  add('moto-spanner', once(-30, 3, life.spanner));
  add('moto-spark', once(-31, 3, life.spark));
  add('moto-chain', once(-30, 3, life.chainRattle));
  add('moto-roll', once(-32, 4, life.roll));
  add('moto-clunk', once(-28, 4, life.clunk));
}

{
  const add = within('classroom');
  add('marker-write', once(-37, 8, room.markerWrite));
  add('marker-cap', once(-30, 2, room.markerCap));
  add(
    'cough-low',
    once(-25, 3, (sr, r) => room.cough(sr, r, 105)),
  );
  add(
    'cough-high',
    once(-26, 2, (sr, r) => room.cough(sr, r, 190)),
  );
  add('whisper', once(-34, 4, room.whisper));
  add('phone-tap', once(-34, 4, room.phoneTap));
  add('phone-sizzle', once(-29, 3, room.phoneSizzle));
  add('phone-miss', once(-30, 2, room.phoneMiss));
  add('phone-buzz', once(-27, 2, room.phoneBuzz));
  add('desk-slap', once(-26, 3, room.deskSlap, { out: 0.1 }));
  add('paper-crumple', once(-30, 4, room.paperCrumple));
  add('paper-hit', once(-34, 5, room.paperHit));
  add('paper-bin', once(-28, 3, room.paperBin));
}

{
  // The games around the campus (src/minigames/world).
  const add = within('world');
  add('puddle', once(-29, 5, campus.splash));
  add('paper-wet', once(-32, 3, campus.paperWet));
  add('shutter', once(-29, 3, campus.shutter));
  add('call-friend', once(-22, 4, campus.callFriend, { out: 0.1 }));
  add('call-deep', once(-23, 3, campus.callDeep, { out: 0.1 }));
  add('call-seller', once(-23, 3, campus.callSeller, { out: 0.1 }));
  add('call-high', once(-24, 3, campus.callHigh, { out: 0.1 }));
  add('call-you', once(-29, 3, campus.callYou, { out: 0.1 }));
  add('clap-friend', once(-24, 3, duff.clapFriend, { out: 0.1 }));
  add('clap-other', once(-24, 3, duff.clapOther, { out: 0.1 }));
  add(
    'go-tick',
    once(-30, 2, (sr, r) => duff.knocks(sr, r, [[0, 1]])),
  );
  add('go-start', once(-27, 2, duff.goStart, { out: 0.1 }));
  add('kite-flutter', loop(-34, campus.kiteFlutter, true));
  add('reel', once(-33, 4, campus.reel));
  add('line-rub', once(-30, 4, campus.lineRub));
  add('line-cut', once(-26, 3, campus.lineCut));
  add('duff-win', once(-25, 3, duff.duffWin, { out: 0.2 }));
  add('power-down', once(-25, 1, campus.powerDown, { out: 0.2 }));
  add('power-up', once(-25, 2, campus.powerUp, { out: 0.2 }));
  add('breaker', once(-28, 4, campus.breaker));
  add('sparks', once(-30, 2, campus.sparks, { out: 0.05 }));
  add('meow', once(-28, 4, campus.meow, { out: 0.1 }));
  add('rattle', once(-27, 3, campus.rattle, { out: 0.2 }));
  add('owl', once(-28, 3, campus.owl, { out: 0.2 }));
  add(
    'follow-step',
    once(-30, 5, (sr, r) => places.step(sr, r, 'paving', false)),
  );
  add('keyring', once(-34, 5, campus.keyring));
  add('bin', once(-26, 2, campus.bin, { out: 0.2 }));
}

{
  // The rhythms of the phone's duff and of the campus radio.
  const add = within('duff');
  for (const rhythm of RHYTHMS)
    add(
      `rhythm-${rhythm.id}`,
      loop(-25, (sr, r) => duff.duffLoop(sr, r, rhythm), true),
    );
}

for (const { topic, recipes: made } of TOPICS) {
  const add = within(`fx-${topic}`);
  for (const [name, recipe] of Object.entries(made))
    add(`fx-${topic}-${name}`, recipe);
}

/** Nothing for a topic nobody has made: a missing sound must not stop the game. */
export const namesOf = (group: Group): readonly string[] =>
  groups.get(group) ?? [];
export const SOUND_NAMES: readonly string[] = [...recipes.keys()];
export const recipeOf = (name: string) => recipes.get(name);
export const isLoop = (name: string) => Boolean(recipes.get(name)?.loop);

export interface Rendered {
  name: string;
  take: number;
  rate: number;
  channels: Buf[];
}

/** Render one take of a library sound, levelled and free of clicks. */
export function render(
  name: string,
  take: number,
  sampleRate: number,
): Rendered {
  const recipe = recipes.get(name);
  if (!recipe) throw new Error(`Unknown sound ${name}`);
  const rate = recipe.half ? sampleRate / 2 : sampleRate;
  const made = recipe.make(rate, seeded(`${name}/${take}`), take);
  const channels = Array.isArray(made) ? made : [made];
  if (!recipe.loop)
    for (const c of channels) tidy(c, rate, 0.0008, recipe.out ?? 0.015);
  level(channels, rate, recipe.lufs, recipe.loop);
  return { name, take, rate, channels };
}

/** Echo of a kind of place (see audio-impulse.ts). */
export const renderSpace = (space: string, sampleRate: number): Rendered => ({
  name: `space-${space}`,
  take: 0,
  rate: sampleRate,
  channels: impulse(
    sampleRate,
    seeded(`space/${space}`),
    space as (typeof SPACES)[number],
  ),
});
export { SPACES };
