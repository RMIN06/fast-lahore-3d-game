import { describe, expect, test } from 'vitest';
import { bareContext } from '../board/testing';
import { RushSession } from './game';
import { HURRY, MOVES } from './hands';
import { DAYS, TIME } from './rules';
import type { Food } from './rules';

const run = (s: RushSession, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += 0.05) {
    s.update(0.05);
    each?.();
  }
};

describe('chai rush session', () => {
  test('opens with a question, then a customer comes, orders and is served', () => {
    const ctx = bareContext(2),
      s = new RushSession(ctx, 'calm');
    expect(s.hud().question!.options[0]).toBe('Open the counter');
    s.start();
    run(s, 9);
    const who = s.counter.customers[0]!;
    expect(who.state).toBe('waiting');
    who.order = ['chai'];
    who.given = [false];
    for (const id of ['milk', 'leaves', 'sugar', 'pan0']) s.use(id);
    expect(s.counter.pans[0].lit).toBe(true);
    run(s, 6);
    s.use('pan0');
    expect(s.counter.shelf.filter(Boolean)).toEqual(['chai', 'chai']);
    s.use(`place${who.place}`);
    expect(who.given).toEqual([true]);
    while (s.counter.paying === who)
      s.use(`cash${[100, 50, 20, 10].find((v) => v <= who.due - who.back)!}`);
    expect(s.counter.served).toBe(1);
    run(s, 5);
    s.dispose();
    expect(ctx.scene.children).toHaveLength(0);
  });

  test('a day without work is tried again, and leaving gives a result', () => {
    const s = new RushSession(bareContext(4), 'week');
    s.start();
    run(s, DAYS[0]!.seconds + 90);
    expect(s.phase).toBe('evening');
    expect(s.hud().question!.options[0]).toBe('Monday again');
    s.act('nothing');
    expect(s.result()).toBeUndefined();
    s.dispose();
  });
});

describe('the hands at the counter', () => {
  const begin = (...order: Food[]) => {
    const s = new RushSession(bareContext(2), 'calm');
    s.start();
    run(s, 9);
    const who = s.counter.customers[0]!;
    who.order = order;
    who.given = order.map(() => false);
    who.guest = { ...who.guest, quirk: 'exact' };
    s.counter.customers.splice(1);
    return { s, who, place: `place${who.place}` };
  };
  const kinds = (s: RushSession) => s.hands.moves.map((m) => m.kind);
  /** Uses it and says which movements that began. */
  const one = (s: RushSession, id: string) => {
    s.hands.finish();
    s.use(id);
    return kinds(s);
  };

  test('do one thing for every action, never longer than 0.6 s', () => {
    for (const t of Object.values(MOVES)) expect(t).toBeLessThanOrEqual(0.6);
    const { s, place } = begin('chai', 'paratha', 'samosa', 'drink');
    const { counter: c } = s;
    expect(one(s, 'milk')).toEqual(['milk']);
    expect(one(s, 'leaves')).toEqual(['leaves']);
    expect(one(s, 'sugar')).toEqual(['sugar']);
    expect(one(s, 'pan0')).toEqual(['light']);
    expect(one(s, 'samosa')).toEqual(['fry']);
    expect(one(s, 'paratha')).toEqual(['bake']);
    // What the rules refuse moves nothing.
    expect(one(s, 'pan0')).toEqual([]);
    c.pans[0].heat = TIME.boil;
    c.oil!.t = TIME.samosa;
    c.griddle!.t = TIME.side;
    expect(one(s, 'paratha')).toEqual(['turn']);
    c.griddle!.t = TIME.side;
    expect(one(s, 'paratha')).toEqual(['take']);
    expect(one(s, 'pan0')).toEqual(['pour']);
    expect(one(s, 'samosa')).toEqual(['lift']);
    expect(one(s, place)).toEqual(['serve']);
    expect(one(s, 'bin')).toEqual(['bin']);
    expect(one(s, 'drink')).toEqual(['drink']);
    // The last thing, and then the guest pays.
    expect(one(s, place)).toEqual(['serve', 'note']);
    s.dispose();
  });

  test('never block: six keys in a second all count at once', () => {
    const { s } = begin('chai');
    const ids = ['milk', 'leaves', 'sugar', 'pan0', 'drink', 'samosa'];
    for (const id of ids) {
      s.use(id);
      s.update(1 / 6);
    }
    const { counter: c } = s;
    expect(c.pans[0]).toMatchObject({
      milk: true,
      leaves: 1,
      sugar: true,
      lit: true,
    });
    expect(c.shelf[0]).toBe('drink');
    expect(c.oil?.n).toBe(2);
    // And all of them in one moment: what is behind the last is over soon.
    s.hands.finish();
    for (const id of ['drink', 'drink', 'paratha', 'bin']) s.use(id);
    s.hands.update(HURRY + 0.001);
    expect(kinds(s)).toHaveLength(1);
    s.hands.update(0.6);
    expect(kinds(s)).toHaveLength(0);
    s.dispose();
  });

  test('offer in vain what nobody ordered, and bring it back', () => {
    const { s, who, place } = begin('samosa');
    s.use('drink');
    expect(one(s, place)).toEqual(['offer']);
    expect(who.given).toEqual([false]);
    expect(s.counter.shelf[0]).toBe('drink');
    s.hands.finish();
    s.use(place);
    s.dispose();
  });

  test('a guest takes the glass, drinks and carries it away', () => {
    const { s, who, place } = begin('chai');
    s.counter.shelf[0] = 'chai';
    s.use(place);
    expect(s.counter.customers).not.toContain(who);
    // Nobody walks away before the glass is there.
    run(s, 1.5);
    const { has } = s as unknown as {
      has: { landed: boolean; held: boolean }[];
    };
    expect(has[0]).toMatchObject({ landed: true, held: true });
    run(s, 6);
    expect(has).toHaveLength(0);
    s.dispose();
  });
});
