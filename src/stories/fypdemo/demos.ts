import type { ProjectId } from './data';

// The three programs on show. Each has four small parts that really run; a part
// with its bug switched on computes the wrong thing, and the screen shows it.
// Pure logic: drawing is in screen.ts.

export interface Part {
  id: string;
  /** What the part is called on the screen. */
  title: string;
  /** The program as it is with the bug. */
  code: string[];
  /** The faulty line (0 first), and what it should say. */
  fault: number;
  fixed: string;
  /** What one sees while it is broken. */
  wrong: string;
}

/** State of the little world behind the demo at a moment. */
export interface DemoView {
  /** Large text of each part, and a small line under it. */
  big: string;
  small: string;
  /** The part misbehaves right now. */
  odd: boolean;
}

export const PARTS: Record<ProjectId, Part[]> = {
  chai: [
    {
      id: 'count',
      title: 'People in the queue',
      code: [
        'let people = 6',
        'onEnter(() => people = people + 1)',
        'onServed(() => people = people + 1)',
        'show(people)',
      ],
      fault: 2,
      fixed: 'onServed(() => people = people - 1)',
      wrong: 'People get their chai and leave, but the number only grows.',
    },
    {
      id: 'next',
      title: 'Who is next',
      code: [
        'const line = []',
        'onEnter(name => line.unshift(name))',
        'onServed(() => line.shift())',
        'show(line[0])',
      ],
      fault: 1,
      fixed: 'onEnter(name => line.push(name))',
      wrong: 'The last to come is served first, and Ali waits for ever.',
    },
    {
      id: 'wait',
      title: 'Waiting time',
      code: [
        'const each = 2          // minutes for one chai',
        'const ahead = queue.length',
        'const wait = ahead / each * 0.1',
        'show(wait + " min")',
      ],
      fault: 2,
      fixed: 'const wait = ahead * each',
      wrong: 'Eight people wait, and it says less than a minute.',
    },
    {
      id: 'light',
      title: 'Go now?',
      code: [
        'const wait = queue.length * 2',
        'if (wait > 10) light("GO NOW")',
        'else light("LATER")',
        'every(5, repeat)',
      ],
      fault: 1,
      fixed: 'if (wait < 10) light("GO NOW")',
      wrong: 'It says GO NOW exactly when the queue is far too long.',
    },
  ],
  bus: [
    {
      id: 'map',
      title: 'Map',
      code: [
        'const x = 12 - bus.km    // km from home',
        'const road = 12',
        'drawBus(x / road)',
        'every(1, repeat)',
      ],
      fault: 0,
      fixed: 'const x = bus.km         // km from home',
      wrong: 'The bus drives to the campus, but on the map it drives home.',
    },
    {
      id: 'eta',
      title: 'Arrives in',
      code: [
        'const left = 12 - bus.km',
        'const speed = 0.5       // km in a minute',
        'const minutes = left * speed * 60',
        'show(minutes + " min")',
      ],
      fault: 2,
      fixed: 'const minutes = left / speed',
      wrong: 'The bus is nearly here, and it says it takes hours.',
    },
    {
      id: 'stops',
      title: 'Next stops',
      code: [
        'const stops = ["Canal", "Mall", "Model Town", "Campus"]',
        'let i = 0',
        'while (i < stops.length - 1) {',
        '  show(stops[i]); i = i + 1 }',
      ],
      fault: 2,
      fixed: 'while (i < stops.length) {',
      wrong: 'The list ends before the last stop. The campus is missing.',
    },
    {
      id: 'seats',
      title: 'Free seats',
      code: [
        'let free = 40',
        'onEnter(() => free = free + 1)',
        'onLeave(() => free = free + 1)',
        'show(free + " free")',
      ],
      fault: 1,
      fixed: 'onEnter(() => free = free - 1)',
      wrong: 'A bus with 40 seats, nearly full, has more than 40 free ones.',
    },
  ],
  plant: [
    {
      id: 'soil',
      title: 'Water in the soil',
      code: [
        'const top = 1023        // the sensor when very wet',
        'const now = sensor.read()',
        'const percent = now * top / 100',
        'show(percent + " %")',
      ],
      fault: 2,
      fixed: 'const percent = now * 100 / top',
      wrong: 'The soil is several thousand per cent wet. That is a lake.',
    },
    {
      id: 'when',
      title: 'Watering',
      code: [
        'const dry = 30          // per cent',
        'if (readSoil() > dry) pump.on()',
        'else pump.off()',
        'every(60, repeat)',
      ],
      fault: 1,
      fixed: 'if (readSoil() < dry) pump.on()',
      wrong: 'It waters the wet plant and leaves the dry one dry.',
    },
    {
      id: 'which',
      title: 'Which pot',
      code: [
        'const thirsty = findDriest(pots)',
        'const n = pots.indexOf(thirsty) + 1',
        'arm.moveTo(pots[n])',
        'pump.on()',
      ],
      fault: 1,
      fixed: 'const n = pots.indexOf(thirsty)',
      wrong: 'Gulabo is thirsty, and the pot beside her gets the water.',
    },
    {
      id: 'stop',
      title: 'Litres today',
      code: [
        'const enough = 2        // litres',
        'let given = 0',
        'while (given > -1) {',
        '  given = given + pump.litre() }',
      ],
      fault: 2,
      fixed: 'while (given < enough) {',
      wrong: 'It never stops. The number of litres goes up and up.',
    },
  ],
};

/** The code with a comment line somewhere, so its numbers are not always the same. */
export function shuffledCode(
  part: Part,
  random: () => number,
): { lines: string[]; fault: number } {
  const at = Math.floor(random() * (part.code.length + 1));
  const lines = [...part.code];
  lines.splice(at, 0, `// ${part.title.toLowerCase()}`);
  return { lines, fault: part.fault + (at <= part.fault ? 1 : 0) };
}

const NAMES = ['Ali', 'Sana', 'Bilal', 'Hira', 'Omer', 'Iqra', 'Taha', 'Noor'];
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

/** What a part shows at time t (seconds), right or wrong. */
export function look(
  project: ProjectId,
  part: string,
  broken: boolean,
  t: number,
): DemoView {
  const v = (big: string, small: string, odd = broken): DemoView => ({
    big,
    small,
    odd,
  });
  switch (`${project}.${part}`) {
    case 'chai.count': {
      const real = 6 + Math.round(2 * Math.sin(t * 0.5));
      const served = Math.floor(t / 1.5);
      return broken
        ? v(String(6 + served * 2), 'camera sees fewer and fewer people')
        : v(String(real), 'as many as the camera sees');
    }
    case 'chai.next': {
      const i = Math.floor(t / 2);
      return broken
        ? v('Ali', `served: ${NAMES[1 + (i % 7)]}. Still waiting: Ali`)
        : v(NAMES[i % 8]!, `then ${NAMES[(i + 1) % 8]}`);
    }
    case 'chai.wait':
      return broken
        ? v('0.4 min', '8 people, 2 minutes each')
        : v('16 min', '8 people, 2 minutes each');
    case 'chai.light': {
      const people = Math.floor(t / 3) % 2 ? 9 : 2;
      const go = broken ? people * 2 > 10 : people * 2 < 10;
      return v(go ? 'GO NOW' : 'LATER', `${people} people, class in 10 min`);
    }
    case 'bus.map': {
      const km = (t * 0.9) % 12;
      const x = broken ? 12 - km : km;
      const at = Math.min(9, Math.floor((x / 12) * 10));
      return v(
        `${'·'.repeat(at)}▪${'·'.repeat(9 - at)}`,
        `home → campus, ${f1(km)} km driven`,
      );
    }
    case 'bus.eta': {
      const left = 12 - ((t * 0.9) % 12);
      return v(
        broken
          ? `${Math.round(left * 30)} min`
          : `${Math.max(1, Math.round(left / 0.5))} min`,
        `${f1(left)} km to go`,
      );
    }
    case 'bus.stops':
      return broken
        ? v('3 stops', 'Canal, Mall, Model Town')
        : v('4 stops', 'Canal, Mall, Model Town, Campus');
    case 'bus.seats': {
      const people = 33 + (Math.floor(t / 2) % 4);
      return v(
        `${broken ? 40 + people : 40 - people} free`,
        `40 seats, ${people} people inside`,
      );
    }
    case 'plant.soil': {
      const now = 470 + Math.round(25 * Math.sin(t));
      return v(
        `${Math.round(broken ? (now * 1023) / 100 : (now * 100) / 1023)} %`,
        `sensor says ${now} of 1023`,
      );
    }
    case 'plant.when': {
      const wet = Math.floor(t / 3) % 2 === 1;
      const on = broken ? wet : !wet;
      return v(on ? 'WATER ON' : 'water off', `soil is ${wet ? 72 : 12} % wet`);
    }
    case 'plant.which':
      return broken
        ? v('Pot 3', 'driest: pot 2, Gulabo')
        : v('Pot 2', 'driest: pot 2, Gulabo');
    case 'plant.stop':
      return broken
        ? v(`${f1(4 + t * 0.7)} l`, 'enough would be 2 litres')
        : v(`${f1(Math.min(2, (t % 8) * 0.5))} l`, 'stops at 2 litres');
    default:
      throw new Error(`Unknown part ${project}.${part}`);
  }
}

/** Points to a tier: bugs 6, opening 2, live demo 4, questions 6, kindness 1. */
export interface Marks {
  fixed: number;
  opening: number;
  live: number;
  questions: number;
  kind: number;
}
export const total = (m: Marks) =>
  m.fixed * 2 + m.opening + m.live + m.questions + m.kind;
