import { describe, expect, test } from 'vitest';
import { bareContext } from '../board/testing';
import { RushSession } from './game';
import { DAYS } from './rules';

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
