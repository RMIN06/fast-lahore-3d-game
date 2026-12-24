import { describe, expect, test } from 'vitest';
import { actNames } from '../../realism/acts';
import type { Activity, Desk } from '../npc';
import type { NpcState } from '../npc-sim';
import { midway, share, sideOf, study } from './study';
import type { ActContext, Neighbour } from './types';

const STEP = 0.25;

function someone(
  over: Partial<Omit<ActContext, 'npc'>> & {
    desk?: Desk;
    post?: Activity['post'];
    from?: number;
    until?: number;
  } = {},
): ActContext {
  const { desk, post, from = 600, until = 680, ...context } = over;
  const seated = !post;
  const activity = {
    kind: 'class',
    position: [0, 0, 0],
    from,
    until,
    desk,
    post,
    yaw: 0,
  } as unknown as Activity;
  const npc = {
    day: { id: 'a', activities: [activity] },
    index: 0,
    position: [0, 0, 0],
    heading: 0,
  } as unknown as NpcState;
  return {
    npc,
    id: 'a',
    body: 'male',
    doing: 'class',
    seated,
    chair:
      desk || post || context.place?.kind === 'library'
        ? { position: [0, 0, 0], yaw: 0 }
        : undefined,
    place: { id: 'room', kind: 'classroom', indoors: true },
    clock: 0,
    minutes: 640,
    day: 0,
    habit: 0.5,
    playerDistance: 5,
    playerBearing: 0,
    sinceTalk: Infinity,
    neighbours: [],
    since: 0,
    ended: false,
    ...context,
  } as ActContext;
}

const library = { id: 'lib', kind: 'library', indoors: true };
const lab = { id: 'lab', kind: 'lab', indoors: true };

/** Seconds spent on every act in an hour of the clock. */
function hour(make: (clock: number) => ActContext) {
  const seconds: Record<string, number> = {};
  let changes = 0;
  let last: string | undefined;
  for (let clock = 0; clock < 3600; clock += STEP) {
    const wish = study(make(clock));
    const act = wish?.act ?? '-';
    seconds[act] = (seconds[act] ?? 0) + STEP;
    if (act !== last) changes += 1;
    last = act;
  }
  return { seconds, changes };
}

test('every act that is asked for exists, and every act is used', () => {
  const real = new Set<string>(actNames().filter((n) => n.startsWith('study')));
  const asked = new Set<string>();
  const collect = (make: (clock: number, habit: number) => ActContext) => {
    for (const habit of [0.05, 0.1, 0.3, 0.6, 0.9])
      for (const act of Object.keys(hour((c) => make(c, habit)).seconds))
        if (act !== '-') asked.add(act);
  };
  const beside = (bearing: number, distance: number, id: string) =>
    [
      {
        id,
        body: 'male',
        distance,
        bearing,
        seated: true,
        free: true,
        nearest: 'a',
      },
    ] as unknown as Neighbour[];
  for (const [bearing, id] of [
    [Math.PI / 2, 'b'],
    [-Math.PI / 2, 'b'],
    [Math.PI / 2, 'Z'],
    [-Math.PI / 2, 'Z'],
  ] as const) {
    collect((clock, habit) =>
      someone({
        clock,
        habit,
        desk: 'desk',
        neighbours: beside(bearing, 0.6, id),
      }),
    );
    collect((clock, habit) =>
      someone({
        clock,
        habit,
        desk: 'pc',
        place: lab,
        neighbours: beside(bearing, 1.2, id),
      }),
    );
  }
  collect((clock, habit) => someone({ clock, habit, place: library }));
  for (const post of ['lectern', 'board', 'front'] as const)
    collect((clock, habit) => someone({ clock, habit, post }));
  expect([...asked].filter((a) => !real.has(a))).toEqual([]);
  expect([...real].filter((a) => !asked.has(a))).toEqual([]);
  // Hours of game time are played here: slow on a busy computer.
}, 120_000);

test('elsewhere, and in the queue at the desk, nobody studies', () => {
  const cafe = { id: 'cafe', kind: 'cafe', indoors: true };
  expect(study(someone({ place: cafe }))).toBeUndefined();
  expect(
    study(someone({ place: library, seated: false, queue: 'library' })),
  ).toBeUndefined();
});

test('a class writes more in the middle of the lesson', () => {
  expect(midway({ from: 600, until: 700 }, 650)).toBeCloseTo(1);
  expect(midway({ from: 600, until: 700 }, 600)).toBeCloseTo(0);
  expect(midway({ from: 600, until: 700 }, 720)).toBeCloseTo(0);
  const writing = (minutes: number) => {
    let sum = 0;
    for (let i = 0; i < 12; i += 1) {
      const { seconds } = hour((clock) =>
        someone({ id: `s${i}`, desk: 'desk', clock, minutes, habit: i / 12 }),
      );
      sum += (seconds['study.write'] ?? 0) + (seconds['study.writeFast'] ?? 0);
    }
    return sum;
  };
  expect(writing(640)).toBeGreaterThan(writing(602) * 1.5);
});

test('the library is calm, and people do not move in step', () => {
  const { changes } = hour((clock) => someone({ clock, place: library }));
  // A page turned counts twice: up and back to reading.
  expect(changes).toBeLessThan(260);
  let same = 0;
  for (let clock = 0; clock < 3600; clock += 1) {
    const [a, b] = ['a', 'b'].map(
      (id) => study(someone({ id, clock, place: library }))?.act,
    );
    if (a === b) same += 1;
  }
  expect(same).toBeLessThan(3600 * 0.6);
});

describe('pairs', () => {
  const pair = (clock: number, where: 'classroom' | 'lab') => {
    const far = where === 'lab' ? 1.2 : 0.6;
    const one = (id: string, other: string, bearing: number) =>
      study(
        someone({
          id,
          clock,
          desk: where === 'lab' ? 'pc' : 'desk',
          place: { id: 'r', kind: where, indoors: true },
          neighbours: [
            {
              id: other,
              body: 'male',
              distance: far,
              bearing,
              seated: true,
              free: true,
              nearest: id,
            } as unknown as Neighbour,
          ],
        }),
      )?.act;
    // b sits to the right of a.
    return [one('a', 'b', -Math.PI / 2), one('b', 'a', Math.PI / 2)];
  };

  test('one whispers to the side where the friend sits, who listens to that side', () => {
    let whispers = 0;
    for (let clock = 0; clock < 3600; clock += STEP) {
      const [a, b] = pair(clock, 'classroom');
      if (!a?.includes('whisper') && !b?.includes('whisper')) continue;
      whispers += 1;
      expect([a, b]).toEqual(['study.whisperR', 'study.listenL']);
    }
    expect(whispers * STEP).toBeGreaterThan(60);
    expect(whispers * STEP).toBeLessThan(900);
  });

  test('in the lab one calls and the other looks over', () => {
    let calls = 0;
    for (let clock = 0; clock < 3600; clock += STEP) {
      const [a, b] = pair(clock, 'lab');
      if (!b?.includes('peek')) continue;
      calls += 1;
      expect([a, b]).toEqual(['study.callR', 'study.peekL']);
    }
    expect(calls).toBeGreaterThan(0);
  });

  test('a man and a woman keep to their own work', () => {
    for (let clock = 0; clock < 3600; clock += STEP) {
      const act = study(
        someone({
          clock,
          desk: 'desk',
          neighbours: [
            {
              id: 'b',
              body: 'female',
              distance: 0.6,
              bearing: Math.PI / 2,
              seated: true,
              free: true,
              nearest: 'a',
            } as unknown as Neighbour,
          ],
        }),
      )?.act;
      expect(act ?? '').not.toMatch(/whisper|listen/);
    }
  });
});

test('the teacher writes at the board and speaks to the class', () => {
  const at = (post: Activity['post']) =>
    hour((clock) => someone({ clock, post })).seconds;
  expect(at('board')['study.board']).toBeGreaterThan(2400);
  expect(at('front')['study.pointBoard']).toBeGreaterThan(200);
  expect(at('lectern')['study.lectern']).toBeGreaterThan(1500);
  expect(at('lectern')['study.board']).toBeUndefined();
});

test('nobody rests the head on the small plate of a tablet chair', () => {
  const { seconds } = hour((clock) =>
    someone({ clock, desk: 'tablet', habit: 0.02, minutes: 601 }),
  );
  expect(seconds['study.headDown']).toBeUndefined();
  const wish = study(someone({ desk: 'tablet', clock: 3 }));
  if (wish?.act) expect(wish.table).toBeLessThan(0.73);
});

test('small helpers', () => {
  expect(
    share(
      [
        ['study.a', 1],
        [undefined, 1],
      ],
      0.75,
    ),
  ).toBeUndefined();
  expect(share([['study.a', 1]], 0.99)).toBe('study.a');
  expect(sideOf(0, { bearing: Math.PI / 2 })).toBe('L');
  expect(sideOf(Math.PI, { bearing: Math.PI / 2 })).toBe('R');
  expect(sideOf(0, { bearing: 0.2 })).toBeUndefined();
});

test('nobody studies where the player cannot see it, so the clips are not fetched at the gate', () => {
  expect(study(someone({ desk: 'desk', playerDistance: 60 }))).toBeUndefined();
  expect(study(someone({ desk: 'desk', playerDistance: 5 }))).toBeDefined();
});

test('whoever listens to the teacher does not talk with the hands', () => {
  let listens = 0;
  for (let clock = 0; clock < 1200; clock += 4) {
    const wish = study(someone({ desk: 'desk', playerDistance: 5, clock }));
    if (wish?.act) continue;
    listens += 1;
    expect(wish?.quiet).toBe(true);
  }
  expect(listens).toBeGreaterThan(10);
});
