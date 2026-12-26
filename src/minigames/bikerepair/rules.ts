// A motorbike that will not start, without pictures. Nothing here knows "the
// answer": a kick asks for spark, petrol, air and a dry cylinder like the real
// thing, and what one sees and hears follows from that.

export type Fault =
  'key' | 'tap' | 'empty' | 'cap' | 'soot' | 'flooded' | 'filter' | 'chain';
export const FAULTS: readonly Fault[] = [
  'key',
  'tap',
  'empty',
  'cap',
  'soot',
  'flooded',
  'filter',
  'chain',
];

export type Part =
  | 'kick'
  | 'key'
  | 'tap'
  | 'lid'
  | 'bottle'
  | 'cap'
  | 'plug'
  | 'brush'
  | 'panel'
  | 'filter'
  | 'chain'
  | 'throttle'
  /** The button of the horn, and the oil screw that nobody should touch. */
  | 'horn'
  | 'screw'
  /** Get on and go. */
  | 'gear';

export interface Kick {
  sound: 'kick' | 'cough' | 'start';
  /** The spark at the plug, seen when it is out of the engine. */
  spark?: 'blue' | 'none';
  smoke?: 'black' | 'white';
  /** It fires back through the exhaust. */
  bang?: boolean;
  /** Petrol flies out of the open cylinder, into your face. */
  splash?: boolean;
  text: string;
}
export type Done = { ok: boolean; text: string };
const yes = (text: string): Done => ({ ok: true, text });
const no = (text: string): Done => ({ ok: false, text });

const FLOODED = 0.6;

export class Bike {
  key = true;
  /** Petrol in the tank (0…1) and in the carburettor. */
  tank = 0.7;
  bowl = 1;
  tapOpen = true;
  lidOn = true;
  capOn = true;
  plugIn = true;
  soot = 0;
  plugWet = false;
  /** Petrol in the cylinder: from FLOODED on it drowns every spark. */
  wet = 0;
  panelOn = true;
  dust = 0.1;
  chainOn = true;
  throttle = false;
  running = false;
  /** It ran and pulled its wheel round: the job is done. */
  rolls = false;
  kicks = 0;
  /** The horn does not stop any more. */
  honks = false;
  private pressed = 0;
  /** Times the oil screw was opened. */
  oiled = 0;
  /** Kicks it still coughs at when nothing is wrong any more. */
  cold: number;
  /** It stood too long for one leg: somebody has to push. */
  readonly push: boolean;

  constructor(faults: readonly Fault[] = [], cold = 0) {
    this.cold = cold;
    this.push = cold > 0;
    for (const f of faults) {
      if (f === 'key') this.key = false;
      if (f === 'tap') this.tapOpen = false;
      if (f === 'empty') this.tank = 0;
      if (f === 'cap') this.capOn = false;
      if (f === 'soot') this.soot = 1;
      if (f === 'flooded') this.wet = 1;
      if (f === 'filter') this.dust = 1;
      if (f === 'chain') this.chainOn = false;
    }
    if (!this.flows) this.bowl = 0.5;
    this.plugWet = this.wet >= FLOODED;
  }

  /** Petrol comes down the pipe. */
  get flows() {
    return this.tapOpen && this.tank > 0;
  }
  get faults(): Fault[] {
    const is: Record<Fault, boolean> = {
      key: !this.key,
      tap: !this.tapOpen,
      empty: this.tank <= 0,
      cap: !this.capOn,
      soot: this.soot > 0.5,
      flooded: this.wet >= FLOODED || this.plugWet,
      filter: this.dust > 0.5,
      chain: !this.chainOn,
    };
    return FAULTS.filter((f) => is[f]);
  }

  /** Repaired, and it has shown signs of life: get on, somebody pushes. */
  get wants() {
    return this.push && this.cold === 0 && !this.running && !this.faults.length;
  }

  kick(): Kick {
    if (this.running) {
      this.running = false;
      return { sound: 'kick', text: 'You stopped the engine.' };
    }
    this.kicks += 1;
    const sparks = this.key && this.capOn && this.soot <= 0.5 && !this.plugWet;
    const fresh = this.flows,
      fuel = this.bowl > 0;
    if (!this.plugIn) {
      const splash = this.wet >= FLOODED;
      this.wet = Math.max(0, this.wet - 0.5);
      return {
        sound: 'kick',
        ...(splash ? { splash } : {}),
        spark: sparks ? 'blue' : 'none',
        ...(this.wet > 0 ? { smoke: 'white' as const } : {}),
        text: splash
          ? 'Splash! All that petrol, right in your face. That is where it was!'
          : !this.capOn
            ? 'Air hisses out of the hole. The plug has no cap on, so no spark.'
            : sparks
              ? 'A fat blue spark jumps at the plug!'
              : 'No spark at the plug.',
      };
    }
    this.bowl = fresh ? 1 : 0;
    // Wide open and no new petrol: the air blows the cylinder dry.
    if (this.throttle) this.wet = Math.max(0, this.wet - (fresh ? 0.15 : 0.35));
    if (this.wet >= FLOODED) {
      if (fuel && !this.throttle) this.wet = Math.min(1, this.wet + 0.1);
      this.plugWet = true;
      return {
        sound: 'kick',
        smoke: 'white',
        text: 'Nothing, and a strong smell of petrol.',
      };
    }
    if (this.throttle) this.plugWet = false;
    if (!this.key || !this.capOn) {
      if (fuel) this.wet = Math.min(1, this.wet + 0.12);
      return { sound: 'kick', text: 'Nothing. Not one bang.' };
    }
    if (this.plugWet) return { sound: 'kick', text: 'Nothing. Not one bang.' };
    if (!fuel)
      return {
        sound: 'kick',
        text: fresh
          ? 'Nothing yet: it sucks the petrol down the pipe. Once more!'
          : 'Nothing, and no smell of petrol at all.',
      };
    if (this.soot > 0.5)
      return {
        sound: 'cough',
        bang: true,
        smoke: 'black',
        text: 'It spits, bangs and dies. Something burns badly in there.',
      };
    if (!fresh)
      return {
        sound: 'cough',
        text: 'It fires for a moment, then runs dry and dies.',
      };
    if (this.dust > 0.5)
      return {
        sound: 'cough',
        smoke: 'black',
        text: 'It chokes and blows black smoke. Too little air?',
      };
    if (this.push) {
      this.cold = Math.max(0, this.cold - 1);
      return {
        sound: 'cough',
        smoke: 'white',
        text: this.cold
          ? 'It coughed! It lives! Once more!'
          : 'It wants to, but it is stone cold. It needs a push!',
      };
    }
    this.running = true;
    this.throttle = false;
    return { sound: 'start', text: 'It runs! Get on!' };
  }

  /** What one sees there without touching anything. */
  look(part: Part): string {
    switch (part) {
      case 'key':
        return this.key
          ? 'The key is turned. The green lamp glows.'
          : 'No lamp glows on the dial.';
      case 'tap':
        return `The lever points ${this.tapOpen ? 'down, along the pipe' : 'sideways, across the pipe'}. The thin pipe is ${this.flows ? 'full of petrol' : 'empty'}.`;
      case 'lid':
        return this.lidOn
          ? this.tank > 0
            ? 'You knock on the tank. Dull: there is petrol in it.'
            : 'You knock on the tank. Tok, tok: like a drum!'
          : this.tank > 0
            ? 'Petrol glitters inside.'
            : 'Dry. You see only the bottom and a little rust.';
      case 'bottle':
        return 'A bottle with half a litre of petrol.';
      case 'cap':
        return this.capOn
          ? 'The rubber cap sits on the plug.'
          : 'The rubber cap hangs loose on its cable.';
      case 'plug':
        return this.plugIn
          ? 'The spark plug is screwed into the engine.'
          : this.plugWet
            ? 'The tip is wet and smells of petrol.'
            : this.soot > 0.5
              ? 'The tip is black with soot. No spark gets through that.'
              : 'The tip is dry and light brown. A healthy plug.';
      case 'brush':
        return 'A small wire brush and a rag.';
      case 'panel':
        return this.panelOn
          ? 'Behind this cover sits the air filter.'
          : 'The cover is off.';
      case 'filter':
        return this.dust > 0.5
          ? 'The filter is grey and thick with dust.'
          : 'The filter is clean enough to breathe through.';
      case 'chain':
        return this.chainOn
          ? 'The chain sits on both wheels, a finger loose. Good.'
          : 'The chain hangs down. It has jumped off the back wheel.';
      case 'throttle':
        return this.throttle
          ? 'The throttle is held wide open.'
          : 'The throttle is closed.';
      case 'horn':
        return this.honks
          ? 'It is stuck. Hit it!'
          : 'The horn. It looks a bit sticky.';
      case 'screw':
        return 'A big shiny screw. What could happen?';
      default:
        return '';
    }
  }

  /** What `use` would say, without touching anything. */
  can(part: Part): Done {
    const copy = Object.assign(
      Object.create(Bike.prototype) as Bike,
      this,
    ) as Bike;
    return part === 'gear' ? copy.gear() : copy.use(part);
  }

  /** Touches a part. Kicking is kick(), the gear is gear(). */
  use(part: Part): Done {
    if (
      this.running &&
      part !== 'lid' &&
      part !== 'throttle' &&
      part !== 'horn'
    )
      return no('Fingers off while it runs! Space: get on.');
    switch (part) {
      case 'key':
        this.key = !this.key;
        return yes(
          this.key ? 'Click. The green lamp glows.' : 'You turn the key off.',
        );
      case 'tap':
        this.tapOpen = !this.tapOpen;
        return yes(
          !this.tapOpen
            ? 'You shut the tap.'
            : this.tank > 0
              ? 'You open the tap. Petrol runs down the pipe.'
              : 'You open the tap. Nothing comes.',
        );
      case 'lid':
        this.lidOn = !this.lidOn;
        return yes(
          this.lidOn
            ? 'You shut the tank.'
            : this.tank > 0
              ? 'You open the lid. Petrol glitters inside.'
              : 'You open the lid. The tank is dry!',
        );
      case 'bottle':
        if (this.lidOn) return no('First open the lid of the tank.');
        if (this.tank > 0) return no('There is petrol enough. Keep it.');
        this.tank = 0.35;
        return yes('Glug, glug. Enough to reach the next pump.');
      case 'cap':
        this.capOn = !this.capOn;
        return yes(
          this.capOn
            ? this.plugIn
              ? 'You press the cap on until it clicks.'
              : 'You press the cap on. A kick would show the spark now.'
            : 'You pull the cap off the plug.',
        );
      case 'plug':
        if (this.plugIn) {
          if (this.capOn) return no('First pull the cap off the plug.');
          this.plugIn = false;
          return yes(`You screw the plug out. ${this.look('plug')}`);
        }
        if (this.capOn) return no('Pull the cap off, then it goes in.');
        this.plugIn = true;
        if (this.wet >= FLOODED) this.plugWet = true;
        return yes(
          'You screw the plug in, first by hand, then a quarter turn.',
        );
      case 'brush':
        if (this.plugIn) return no('First take the plug out.');
        if (this.soot <= 0.5 && !this.plugWet)
          return no('The plug is clean already.');
        this.soot = 0;
        this.plugWet = false;
        return yes('Brush, brush, wipe. The tip shines.');
      case 'panel':
        this.panelOn = !this.panelOn;
        return yes(
          this.panelOn
            ? 'The cover clicks back.'
            : `The cover is off. ${this.look('filter')}`,
        );
      case 'filter':
        if (this.panelOn) return no('First take the cover off.');
        if (this.dust <= 0.5) return no('It is clean enough.');
        this.dust = 0;
        return yes('You knock it on your shoe. Half the road falls out.');
      case 'chain':
        if (this.chainOn) return no('The chain is fine. Leave it.');
        this.chainOn = true;
        return yes('You turn the wheel by hand and the chain climbs back on.');
      case 'throttle':
        this.throttle = !this.throttle;
        return yes(
          this.throttle
            ? 'You hold the throttle wide open: more air.'
            : 'You let the throttle go.',
        );
      case 'horn':
        if (this.honks) {
          this.honks = false;
          return yes('Silence. Beautiful silence.');
        }
        this.pressed += 1;
        // The first time it always sticks, later now and then.
        this.honks = this.pressed % 3 === 1;
        return yes(this.honks ? 'It is stuck! Hit it again!' : 'Peep.');
      case 'screw':
        this.oiled += 1;
        return yes(
          'Pffft! Old oil, right in your face. Better leave that one.',
        );
      default:
        return no('');
    }
  }

  /** Get on and go; `rolls` when it really goes. */
  gear(): Done {
    if (!this.running && this.wants) {
      if (!this.lidOn)
        return no('Shut the tank first, or you smell for a week.');
      this.rolls = true;
      return yes('You sit, your friend pushes.');
    }
    if (!this.running)
      return no('First the engine has to give a sign of life.');
    if (!this.chainOn) {
      // It dies again: on a running bike nobody could reach the chain.
      this.running = false;
      return no(
        'It roars, something rattles at the back, and it dies. Not one metre!',
      );
    }
    if (!this.lidOn) return no('Shut the tank first, or you smell for a week.');
    this.rolls = true;
    return yes('It pulls! It goes!');
  }

  /** The next sensible step, as a friend would say it. */
  hint(): { part: Part; text: string } {
    const h = (part: Part, text: string) => ({ part, text });
    if (this.running) {
      return this.lidOn
        ? h('gear', 'It runs! Get on!')
        : h('lid', 'Shut the tank before you go.');
    }
    if (this.wants)
      return this.lidOn
        ? h('gear', 'It only needs a push. Sit down, I push!')
        : h('lid', 'Shut the tank before we go.');
    if (!this.key) return h('key', 'Are you sure the key is on?');
    if (!this.chainOn) return h('chain', 'What is that hanging down there?');
    if (this.tank <= 0) {
      if (this.lidOn) return h('lid', 'Is there anything in the tank?');
      return h('bottle', 'Dry! Take the bottle.');
    }
    if (this.wet >= FLOODED) {
      if (!this.plugIn)
        return h('kick', 'Plug out? Kick, so the petrol flies out.');
      if (!this.capOn) return h('plug', 'It is drowned. Take the plug out.');
      return h('cap', 'It smells of petrol: drowned. The plug must come out.');
    }
    if (this.plugWet || this.soot > 0.5) {
      if (!this.plugIn) return h('brush', 'Clean that plug.');
      if (this.capOn)
        return h('cap', 'Let us look at the plug. Cap off first.');
      return h('plug', 'Now screw the plug out.');
    }
    if (!this.plugIn)
      return this.capOn
        ? h('cap', 'Cap off, then the plug goes in.')
        : h('plug', 'The plug belongs in the engine.');
    if (!this.capOn) return h('cap', 'The cap is not on the plug!');
    if (!this.tapOpen) return h('tap', 'Follow the petrol: tank, tap, pipe.');
    if (this.dust > 0.5)
      return this.panelOn
        ? h('panel', 'Black smoke means no air. Where is the filter?')
        : h('filter', 'Knock the dust out of it.');
    return h('kick', 'Everything looks right. Kick it!');
  }

  /** What gives itself away now, in words of somebody who never saw an engine. */
  tell(): { part: Part; text: string } | undefined {
    const [f] = this.faults;
    return f && { part: TELLS[f][0], text: TELLS[f][1] };
  }
}

const TELLS: Record<Fault, readonly [Part, string]> = {
  key: [
    'key',
    'Look at the dial: every bike has a green lamp. This one is dark.',
  ],
  tap: ['tap', 'Petrol should run down that clear pipe. It is empty. Why?'],
  empty: ['lid', 'Tok, tok. The tank sounds like a drum.'],
  cap: ['cap', 'Tick … tick … A blue spark jumps where it should not.'],
  soot: ['cap', 'Bang and black smoke: the fire in there burns badly.'],
  flooded: ['cap', 'Drip … drip … It reeks of petrol down there.'],
  filter: ['panel', 'It wheezes like an old man. Where does it breathe?'],
  chain: ['chain', 'Something rattles and hangs down there.'],
};

export interface Job {
  faults: readonly Fault[];
  friend: string;
  /** The same story, told by a woman to a woman. */
  her: string;
  shirt: string;
  paint: number;
  /** What the friend says at first. */
  story: string;
  /** Said when it goes. */
  thanks: string;
  /** What it was, for the end. */
  answer: string;
  /** Touches (kicks included) somebody who knows needs. */
  par: number;
  /** Coughs before it needs a push; 0: the kick is enough. */
  cold: number;
}
const job = (
  faults: readonly Fault[],
  par: number,
  cold: number,
  [friend, her]: readonly [string, string],
  shirt: string,
  paint: number,
  story: string,
  thanks: string,
  answer: string,
): Job => ({
  faults,
  friend,
  her,
  shirt,
  paint,
  story,
  thanks,
  answer,
  par,
  cold,
});

export const JOBS: readonly Job[] = [
  job(
    ['tap'],
    5,
    2,
    ['Bilal', 'Ayesha'],
    '#3c6e8f',
    0x1f4a86,
    'Yaar, I filled it up last night! It ran for two seconds, now nothing.',
    'The tap! Do not tell anybody, please.',
    'The fuel tap was shut',
  ),
  job(
    ['cap'],
    3,
    0,
    ['Saad', 'Hira'],
    '#8c3b35',
    0x8f1d1f,
    'I washed it this morning. So clean! And so dead.',
    'So that is what I heard falling off.',
    'The cap had come off the spark plug',
  ),
  job(
    ['soot'],
    9,
    2,
    ['Umair', 'Sana'],
    '#4d7a4a',
    0x16181c,
    'Every day a bit weaker. Today it only spits at me.',
    'Clean plug, clean heart. Chai is on me.',
    'The spark plug was black with soot',
  ),
  job(
    ['flooded'],
    10,
    2,
    ['Daniyal', 'Maham'],
    '#6b4a86',
    0x9c1a1c,
    'I kicked it forty times! Forty! My leg is finished.',
    'So I drowned it myself? Forty times?',
    'The engine was flooded',
  ),
  job(
    ['filter'],
    5,
    0,
    ['Haris', 'Zara'],
    '#b5823a',
    0x2f5e3a,
    'The new road at home is only dust. It coughs like my grandfather.',
    'It breathes! Listen to it!',
    'The air filter was full of dust',
  ),
  job(
    ['chain'],
    5,
    0,
    ['Faizan', 'Iqra'],
    '#37454f',
    0x5a5e63,
    'It starts, believe me! It just does not go anywhere.',
    'Now it goes. And I am late again.',
    'The chain had jumped off',
  ),
  job(
    ['empty', 'soot'],
    12,
    2,
    ['Zain', 'Fatima'],
    '#2d5d62',
    0xb8832a,
    'My little brother had it for one evening. ONE evening.',
    'Next time he takes the bus.',
    'The tank was dry and the plug was black',
  ),
];

/** One or two faults nobody has told you about. */
export function mystery(random: () => number): Job {
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(random() * from.length)]!;
  const first = pick(FAULTS);
  let second = pick(FAULTS);
  // A dry or shut tank cannot drown the engine.
  const clash = (a: Fault, b: Fault) =>
    a === b ||
    ([a, b].includes('flooded') &&
      [a, b].some((f) => ['tap', 'empty', 'cap', 'key', 'soot'].includes(f)));
  if (clash(first, second)) second = first;
  const faults = second === first ? [first] : [first, second];
  const who = pick(JOBS);
  const NAMES: Record<Fault, string> = {
    key: 'the key was off',
    tap: 'the fuel tap was shut',
    empty: 'the tank was dry',
    cap: 'the plug cap was off',
    soot: 'the plug was black',
    flooded: 'the engine was flooded',
    filter: 'the air filter was full of dust',
    chain: 'the chain was off',
  };
  const answer = faults.map((f) => NAMES[f]).join(' and ');
  return {
    ...who,
    faults,
    par: faults.length * 5 + 5,
    // A bike whose chain is off shows that it runs.
    cold: faults.includes('chain') || random() < 0.4 ? 0 : 2,
    story: pick([
      'I touched nothing. It just stopped.',
      'It ran yesterday. I think. Maybe the day before.',
      'Somebody at home "repaired" it.',
      'It made a noise. Then it made no noise.',
    ]),
    thanks: 'You are a real ustad.',
    answer: answer[0]!.toUpperCase() + answer.slice(1),
  };
}

export type Grade = 'ustad' | 'mechanic' | 'helper';
export const grade = (work: number, par: number, hints: number): Grade =>
  hints === 0 && work <= par + 1
    ? 'ustad'
    : hints <= 1 && work <= par * 2 + 2
      ? 'mechanic'
      : 'helper';
export const PRAISE: Record<Grade, string> = {
  ustad: 'Straight to the fault, like an ustad.',
  mechanic: 'A few detours, but a proper repair.',
  helper: 'It took a while, but it runs.',
};
