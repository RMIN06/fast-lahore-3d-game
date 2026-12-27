import { describe, expect, it } from 'vitest';
import { capsOf } from '../../ui/keys-parse';
import { keysNow } from './keys';
import { Counter, DAYS, TIME } from './rules';
import type { Customer, Food } from './rules';

const open = (day = 0) => new Counter(DAYS[day]!, [], () => 0.5, true);
const wants = (c: Counter, place: number, ...order: Food[]): Customer => {
  const who: Customer = {
    guest: { id: `g${place}`, name: 'Guest' },
    place,
    order,
    given: order.map(() => false),
    patience: 40,
    most: 40,
    state: 'waiting',
    coming: 0,
    paid: 0,
    due: 0,
    back: 0,
    changed: false,
  };
  c.customers.push(who);
  return who;
};
const keys = (c: Counter) => keysNow(c).map(([k]) => k);
const does = (c: Counter, key: string) =>
  keysNow(c).find(([k]) => k === key)?.[1];

describe('keys of the chai counter', () => {
  it('lead from the milk to the cup in the hand', () => {
    const c = open();
    wants(c, 2, 'chai');
    expect(keys(c)).toEqual(['Q', 'W', 'E']);
    c.add('milk');
    c.add('leaves');
    // Without sugar nobody wants it on Monday.
    expect(keys(c)).toEqual(['E']);
    c.add('sugar');
    expect(does(c, 'R')).toBe('light the flame');
    c.light(0);
    expect(does(c, 'R')).toBeUndefined();
    c.update(TIME.boil + 0.1);
    expect(does(c, 'R')).toBe('pour the tea');
    c.pour(0);
    expect(does(c, '3')).toBe('hand it over');
  });
  it('ask for change, for what burns and for two spoons', () => {
    const c = open(4);
    const who = wants(c, 0, 'karak');
    c.add('milk');
    c.add('leaves');
    expect(does(c, 'W')).toBe('more leaves: karak');
    c.fry();
    expect(does(c, 'A')).toBeUndefined();
    c.update(TIME.samosa + 0.1);
    expect(does(c, 'A')).toBe('lift the samosas');
    c.update(TIME.samosaBurnt);
    expect(keys(c)).toContain('X');
    who.state = 'paying';
    who.due = 30;
    expect(keys(c)[0]).toBe('U / I / O / P');
  });
  it('are real keys, never more than six, few words', () => {
    const c = open(4);
    wants(c, 0, 'samosa', 'paratha', 'drink');
    wants(c, 1, 'karak', 'drink');
    wants(c, 3, 'pheeki', 'drink').state = 'paying';
    c.drink();
    const lines = keysNow(c);
    expect(lines.length).toBeLessThanOrEqual(6);
    for (const [key, words] of lines) {
      expect(capsOf(key).caps.every((x) => x.cap.codes.length > 0)).toBe(true);
      expect(words.split(' ').length).toBeLessThanOrEqual(5);
    }
  });
});
