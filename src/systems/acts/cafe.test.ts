import { describe, expect, test } from 'vitest';
import type { CafeAct } from '../../realism/acts/cafe';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import { campusFurniture } from '../fixtures';
import type { Seat } from '../npc';
import type { NpcState } from '../npc-sim';
import { cafe, spreadOf, tableFinder } from './cafe';
import type { ActContext, ActWish, Neighbour } from './types';

const { campus } = loadedCampus;
const layouts = interiorLayouts(campus);
const tableOf = tableFinder(campus, layouts);
const chairs: Seat[] = campusFurniture(campus, layouts)
  .filter((i) => i.model === 'chair_cafe' && i.spaceId === 'F-G-CAFE')
  .map(({ position, yaw }) => ({ position, yaw }));

const FROM = 12.5 * 60,
  STAY = 40;

interface Guest {
  npc: NpcState;
  chair: Seat;
  last?: ActWish | undefined;
  since: number;
}
const guest = (id: string, chair: Seat, kind = 'lunch'): Guest => ({
  npc: {
    day: {
      id,
      activities: [{ kind, from: FROM, until: FROM + STAY }],
    },
    index: 0,
    position: chair.position,
    servedAt: FROM + 2,
    departAt: FROM + STAY,
    arrivals: [{ kind, at: FROM }],
  } as unknown as NpcState,
  chair,
  since: 0,
});

/** Asks everybody four times a second; an act takes eight seconds. */
function lunch(
  guests: Guest[],
  more: Partial<ActContext> = {},
  seen: (guest: Guest, wish: ActWish | undefined, clock: number) => void = () =>
    undefined,
  seconds = STAY,
) {
  for (let clock = 100; clock < 100 + seconds; clock += 0.25)
    for (const g of guests) {
      const neighbours = guests.flatMap((o) => {
        const distance = Math.hypot(
          o.chair.position[0] - g.chair.position[0],
          o.chair.position[2] - g.chair.position[2],
        );
        return o !== g && distance < 3
          ? [
              {
                id: o.npc.day.id,
                npc: o.npc,
                distance,
                seated: true,
                free: true,
              } as Neighbour,
            ]
          : [];
      });
      const wish = cafe({
        npc: g.npc,
        id: g.npc.day.id,
        doing: 'lunch',
        seated: true,
        chair: g.chair,
        table: tableOf(g.chair),
        place: { id: 'F-G-CAFE', kind: 'cafe', indoors: true },
        clock,
        minutes: FROM + 2 + ((clock - 100) / seconds) * STAY,
        day: 0,
        habit: 0.4,
        playerDistance: 6,
        sinceTalk: Infinity,
        neighbours,
        last: g.last,
        since: g.since,
        ended: g.last?.act !== undefined && clock > (g.last.start ?? 0) + 8,
        ...more,
      } as ActContext);
      if (wish?.act !== g.last?.act || wish?.start !== g.last?.start)
        g.since = clock;
      g.last = wish;
      seen(g, wish, clock);
    }
}

const everybody = () => chairs.map((c, i) => guest(`student-${i}`, c));
const TEA = ['sip', 'slurp', 'gulp', 'warm', 'tell', 'stir'].map(
  (a) => `cafe.${a}`,
);

describe('guests in the cafe', () => {
  test('about a third drinks, a third eats, the others talk; in every style and never in step', () => {
    const did = new Map<string, Set<CafeAct>>();
    const starts = new Map<number, number>();
    const guests = everybody();
    let acting = 0,
      asked = 0;
    lunch(guests, {}, (g, wish, clock) => {
      asked += 1;
      if (!wish?.act) return;
      acting += 1;
      const acts = did.get(g.npc.day.id) ?? new Set();
      acts.add(wish.act as CafeAct);
      did.set(g.npc.day.id, acts);
      if (wish.start === clock) starts.set(clock, (starts.get(clock) ?? 0) + 1);
    });
    const drink = [...did.values()].filter((a) =>
      [...a].some((x) => TEA.includes(x)),
    ).length;
    const n = guests.length;
    expect(drink / n).toBeGreaterThan(0.25);
    expect(drink / n).toBeLessThan(0.45);
    expect((did.size - drink) / n).toBeGreaterThan(0.25);
    expect((did.size - drink) / n).toBeLessThan(0.45);
    const seen = new Set([...did.values()].flatMap((a) => [...a]));
    for (const act of [
      ...TEA,
      'cafe.samosa',
      'cafe.rice',
      'cafe.roti',
      'cafe.fries',
      'cafe.share',
      'cafe.roll',
      'cafe.roll-on',
      'cafe.wipe',
    ])
      expect([...seen], act).toContain(act);
    // Pauses in between, and nobody waits for the others.
    expect(acting / asked).toBeGreaterThan(0.15);
    expect(acting / asked).toBeLessThan(0.5);
    expect(Math.max(...starts.values())).toBeLessThan(n * 0.06);
  });

  test('a meal ends: then the plate is empty and nobody eats any more', () => {
    const late: string[] = [];
    const guests = everybody();
    lunch(guests, {}, (_, wish, clock) => {
      if (clock > 100 + STAY * 0.95 && wish?.act && !TEA.includes(wish.act))
        if (wish.act !== 'cafe.wipe' && clock - wish.start! > 8.5)
          late.push(wish.act);
    });
    expect(late).toEqual([]);
    const things = guests.flatMap((g) => spreadOf(g.npc) ?? []);
    const left = things.map((s) => s.thing);
    expect(left).toContain('cafe.plate');
    expect(left).not.toContain('cafe.rice');
  });

  test('plates and cups lie on the table and not in each other; none without a meal', () => {
    const guests = everybody();
    lunch(guests, {}, undefined, 2);
    const plates: [number, number][] = [];
    let empty = 0;
    for (const { npc, chair } of guests) {
      const spread = spreadOf(npc);
      if (!spread) empty += 1;
      const table = tableOf(chair)!;
      for (const { thing, at } of spread ?? []) {
        if (thing === 'cafe.spoon') continue;
        const s = Math.sin(chair.yaw),
          c = Math.cos(chair.yaw);
        const [right, , back] = at!;
        const x = chair.position[0] + right * c + back * s,
          z = chair.position[2] - right * s + back * c;
        const dx = x - table.position[0],
          dz = z - table.position[2];
        // The handle of a cup may look over the edge, the cup does not.
        expect(Math.abs(dx), thing).toBeLessThan(0.49);
        expect(Math.abs(dz), thing).toBeLessThan(0.49);
        if (/samosas|chutney|rice|roti|plate|fries/.test(thing))
          plates.push([x, z]);
      }
    }
    expect(empty / guests.length).toBeGreaterThan(0.2);
    plates.forEach(([x, z], i) =>
      plates.slice(i + 1).forEach(([a, b]) => {
        expect(Math.hypot(a - x, b - z)).toBeGreaterThan(0.18);
      }),
    );
  });

  test('in real time a meal takes as long as the stay, bite by bite', () => {
    const guests = everybody().slice(0, 40);
    const bites = new Map<string, number>();
    lunch(
      guests,
      {},
      (g, wish, clock) => {
        if (wish?.start === clock)
          bites.set(g.npc.day.id, (bites.get(g.npc.day.id) ?? 0) + 1);
      },
      STAY * 60,
    );
    expect(Math.max(...bites.values())).toBeGreaterThan(60);
  });

  test('nobody begins while the player talks to them, or far away', () => {
    for (const more of [{ sinceTalk: 2 }, { playerDistance: 50 }])
      lunch(everybody().slice(0, 60), more, (_, wish) =>
        expect(wish).toBeUndefined(),
      );
  });

  test('two people come to the same answers again', () => {
    const run = () => {
      const all: string[] = [];
      lunch(everybody().slice(0, 30), {}, (g, w, clock) => {
        if (w?.start === clock) all.push(`${g.npc.day.id} ${w.act} ${clock}`);
      });
      return all;
    };
    expect(run()).toEqual(run());
  });
});

describe('elsewhere', () => {
  const base = {
    doing: 'lunch',
    seated: false,
    place: { kind: 'lawn', indoors: false },
    clock: 50,
    day: 1,
    habit: 0.3,
    neighbours: [],
    npc: { index: 0 },
  } as unknown as ActContext;
  const share = (more: Partial<ActContext>) =>
    Array.from({ length: 400 }, (_, i) =>
      cafe({ ...base, id: `student-${i}`, ...more }),
    ).filter((w) => w?.act).length / 400;

  test('a paper cup: some at lunch outside, a few in the line', () => {
    expect(share({})).toBeGreaterThan(0.25);
    expect(share({})).toBeLessThan(0.42);
    expect(share({ queue: 'cafe' })).toBeGreaterThan(0.08);
    expect(share({ queue: 'cafe' })).toBeLessThan(0.25);
  });

  test('never in class, at prayer, in the library or behind the counter', () => {
    for (const doing of [
      'class',
      'library',
      'prayer',
      'work',
      'leave',
    ] as const) {
      expect(share({ doing })).toBe(0);
      expect(
        share({
          doing,
          seated: true,
          chair: chairs[0],
          place: { kind: 'library', indoors: true },
        }),
      ).toBe(0);
    }
    expect(share({ queue: 'library' })).toBe(0);
  });

  test('between sips the cup is only held', () => {
    const acts = new Set<string>();
    const id = Array.from({ length: 50 }, (_, i) => `student-${i}`).find(
      (i) => cafe({ ...base, id: i })?.act,
    )!;
    for (let clock = 0; clock < 40; clock += 0.25)
      acts.add(cafe({ ...base, id, clock })!.act!);
    expect([...acts].sort()).toEqual(['cafe.paper', 'cafe.paper-sip']);
  });
});
