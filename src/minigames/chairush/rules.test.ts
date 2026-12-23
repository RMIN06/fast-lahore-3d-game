import { describe, expect, it } from 'vitest';
import { rng } from '../../systems/npc';
import { REGULARS } from './guests';
import {
  CASH,
  Counter,
  CUPS,
  DAYS,
  panStage,
  PRICE,
  SHELF,
  teaIn,
  TIME,
} from './rules';
import type { Day, Food, Guest } from './rules';

const quiet: Day = { ...DAYS[4]!, gap: [1e6, 1e6] };
const counter = (guests: Guest[] = [], seed = 1, day: Day = quiet) =>
  new Counter(day, guests, rng(seed));
/** One customer at the counter with this order. */
const withOrder = (order: Food[], guest: Guest = { id: 'a', name: 'A' }) => {
  const c = counter([guest]);
  c.update(1.6);
  const who = c.customers[0]!;
  who.order = order;
  who.given = order.map(() => false);
  c.update(3);
  c.take();
  expect(who.state).toBe('waiting');
  return { c, who };
};

describe('tea', () => {
  it('needs milk and leaves, boils, is poured into two cups', () => {
    const c = counter();
    expect(c.light(0)).toMatch(/Milk/);
    c.add('milk');
    expect(c.light(0)).toMatch(/leaves/);
    c.add('leaves');
    c.add('sugar');
    expect(c.add('sugar')).toMatch(/already/);
    expect(c.light(0)).toBeUndefined();
    expect(c.pour(0)).toMatch(/boil/);
    c.update(TIME.boil + 0.1);
    expect(c.take().map((e) => e.kind)).toContain('boils');
    expect(c.pour(0)).toBe(CUPS);
    expect(c.shelf.filter((f) => f === 'chai')).toHaveLength(CUPS);
    expect(c.pans[0].milk).toBe(false);
  });
  it('leaves and sugar decide which tea it is', () => {
    const p = {
      milk: true,
      leaves: 1,
      sugar: true,
      lit: true,
      heat: 0,
      cups: 2,
    };
    expect(teaIn(p)).toBe('chai');
    expect(teaIn({ ...p, leaves: 2 })).toBe('karak');
    expect(teaIn({ ...p, sugar: false })).toBe('pheeki');
    expect(teaIn({ ...p, leaves: 2, sugar: false })).toBeUndefined();
  });
  it('boils over when forgotten, and is thrown away', () => {
    const c = counter();
    c.add('milk');
    c.add('leaves');
    c.light(0);
    c.update(TIME.over + 0.1);
    expect(panStage(c.pans[0])).toBe('burnt');
    expect(c.pour(0)).toMatch(/Throw/);
    expect(c.bin()).toBe('the tea');
    expect(panStage(c.pans[0])).toBe('cold');
  });
  it('the second pan is used while the first is on the flame', () => {
    const c = counter();
    c.add('milk');
    c.add('leaves');
    c.light(0);
    c.add('milk');
    expect(c.pans[1].milk).toBe(true);
    c.add('leaves');
    c.light(1);
    expect(c.add('milk')).toMatch(/Both/);
  });
});

describe('oil and griddle', () => {
  it('samosas: too early, golden, burnt', () => {
    const c = counter();
    c.fry();
    expect(c.fry()).toMatch(/golden/);
    c.update(TIME.samosa);
    expect(c.fry()).toBeUndefined();
    expect(c.shelf.filter((f) => f === 'samosa')).toHaveLength(2);
    c.fry();
    c.update(TIME.samosaBurnt);
    expect(c.fry()).toMatch(/Burnt/);
    expect(c.bin()).toMatch(/samosas/);
    expect(c.oil).toBeUndefined();
  });
  it('a paratha is turned once', () => {
    const c = counter();
    c.bake();
    expect(c.bake()).toMatch(/pale/);
    c.update(TIME.side);
    c.bake();
    expect(c.griddle).toMatchObject({ side: 1, t: 0 });
    c.update(TIME.side);
    c.bake();
    expect(c.shelf[0]).toBe('paratha');
    expect(c.griddle).toBeUndefined();
  });
  it('a full shelf keeps the food where it is', () => {
    const c = counter();
    for (let i = 0; i < SHELF; i += 1) expect(c.drink()).toBeUndefined();
    expect(c.drink()).toMatch(/full/);
    c.fry();
    c.update(TIME.samosa);
    expect(c.fry()).toMatch(/full/);
    expect(c.oil!.n).toBe(2);
    expect(c.bin()).toBe('a cold drink');
  });
});

describe('customers', () => {
  it('get what is there, pay, and want exact change', () => {
    const { c, who } = withOrder(['drink', 'samosa'], {
      id: 'h',
      name: 'H',
      quirk: 'bignote',
    });
    expect(c.serve(who.place)).toMatch(/cold drink, samosa/);
    c.drink();
    expect(c.serve(who.place)).toBeUndefined();
    expect(who.given).toEqual([true, false]);
    expect(who.state).toBe('waiting');
    c.shelf[3] = 'samosa';
    c.serve(who.place);
    expect(who.state).toBe('paying');
    expect(who.paid).toBe(500);
    expect(who.due).toBe(500 - PRICE.drink - PRICE.samosa);
    for (let i = 0; i < 3; i += 1) c.coin(100);
    c.coin(50);
    expect(c.coin(50)).toMatch(/too much/);
    expect(who.back).toBe(0);
    for (const v of [100, 100, 100, 50, 20, 20] as const) c.coin(v);
    expect(c.served).toBe(1);
    expect(c.earned).toBe(PRICE.drink + PRICE.samosa);
    expect(c.at(who.place)).toBeUndefined();
  });
  it('leave when they waited too long', () => {
    const { c, who } = withOrder(['chai']);
    c.update(who.most + 1);
    expect(c.lost).toBe(1);
    expect(c.take().map((e) => e.kind)).toContain('angry');
    expect(c.customers).toHaveLength(0);
  });
  it('one of them changes the order once', () => {
    const { c, who } = withOrder(['chai'], {
      id: 'd',
      name: 'D',
      quirk: 'changes',
    });
    c.update(8);
    c.update(0.1);
    expect(who.order[0]).not.toBe('chai');
    const now = who.order[0];
    c.update(8);
    expect(who.order[0]).toBe(now);
  });
  it('are never the same person twice at once, and stand apart', () => {
    const c = counter([...REGULARS], 5, { ...DAYS[4]!, gap: [1, 1] });
    for (let t = 0; t < 40; t += 0.1) {
      c.update(0.1);
      const { customers } = c;
      expect(new Set(customers.map((x) => x.guest.id)).size).toBe(
        customers.length,
      );
      expect(new Set(customers.map((x) => x.place)).size).toBe(
        customers.length,
      );
      expect(customers.length).toBeLessThanOrEqual(4);
    }
  });
  it('every change can be given with the coins there are', () => {
    for (const f of Object.values(PRICE)) expect(f % CASH[0]).toBe(0);
  });
});

/** A person who does one thing every `pace` seconds. */
function play(day: Day, pace: number, seed: number) {
  const c = new Counter(day, REGULARS, rng(seed));
  let wait = 0;
  for (let t = 0; t < 400 && !c.over; t += 0.1) {
    c.update(0.1);
    wait -= 0.1;
    if (wait > 0) continue;
    if (step(c)) wait = pace;
  }
  return c;
}
function step(c: Counter): boolean {
  const { paying } = c;
  if (paying) {
    const v = [...CASH].reverse().find((x) => x <= paying.due - paying.back)!;
    c.coin(v);
    return true;
  }
  const waiting = c.customers
    .filter((x) => x.state === 'waiting')
    .sort((a, b) => a.patience - b.patience);
  for (const w of waiting)
    if (w.order.some((f, i) => !w.given[i] && c.shelf.includes(f)))
      return c.serve(w.place) === undefined;
  for (const i of [0, 1])
    if (panStage(c.pans[i]!) === 'ready') return typeof c.pour(i) === 'number';
  if (c.oil && c.oil.t >= TIME.samosa) return c.fry() === undefined;
  if (c.griddle && c.griddle.t >= TIME.side) return c.bake() === undefined;
  const cooking = (f: Food) =>
    c.pans.filter((p) => p.lit && teaIn(p) === f).length * CUPS +
    (f === 'samosa' && c.oil ? 2 : 0) +
    (f === 'paratha' && c.griddle ? 1 : 0);
  for (const w of waiting)
    for (const [i, f] of w.order.entries()) {
      if (w.given[i] || cooking(f)) continue;
      if (f === 'drink') return c.drink() === undefined;
      if (f === 'samosa') return c.fry() === undefined;
      if (f === 'paratha') return c.bake() === undefined;
      const pan = c.open;
      if (pan === undefined) continue;
      const p = c.pans[pan]!;
      if (!p.milk) return !c.add('milk');
      if (p.leaves < (f === 'karak' ? 2 : 1)) return !c.add('leaves');
      if (f !== 'pheeki' && !p.sugar) return !c.add('sugar');
      return !c.light(pan);
    }
  return false;
}

describe('the week', () => {
  it('a steady player reaches every goal, a very slow one does not reach Friday’s', () => {
    for (const day of DAYS) {
      const runs = [1, 2, 3, 4].map((s) => play(day, 0.75, s));
      for (const c of runs) expect(c.over).toBe(true);
      const mean = runs.reduce((s, c) => s + c.income, 0) / runs.length;
      expect(mean, day.name).toBeGreaterThan(day.goal * 1.1);
    }
    const slow = [1, 2, 3].map((s) => play(DAYS[4]!, 2.6, s).income);
    expect(Math.max(...slow)).toBeLessThan(DAYS[4]!.goal);
  });
});
