import { describe, expect, test } from 'vitest';
import { rng } from '../../../systems/npc';
import {
  crossing,
  decide,
  fly,
  handsNow,
  heightOf,
  LINE,
  newKite,
  newMind,
  REST,
  RIVALS,
  saw,
  windAt,
} from './rules';
import type { Hands, Kite } from './rules';

const hold = (k: Kite, hands: Hands, seconds: number, wind = 6) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    const e = fly(k, hands, wind, 1 / 60);
    if (e) return e;
  }
  return undefined;
};

describe('a kite', () => {
  test('left alone it climbs a little and stays up', () => {
    const k = newKite();
    expect(hold(k, REST, 60)).toBeUndefined();
    expect(k.up).toBeGreaterThan(0.8);
    expect(k.up).toBeLessThan(1.25);
    expect(Math.abs(k.side)).toBeLessThan(0.05);
  });
  test('it goes where the nose points when one pulls', () => {
    const k = newKite();
    k.nose = Math.PI / 2;
    hold(k, { ...REST, pull: true }, 1.2);
    expect(k.side).toBeGreaterThan(0.12);
    expect(k.line).toBeLessThan(42);
    expect(k.tension).toBeGreaterThan(0.45);
  });
  test('giving line: slack, further away, lower', () => {
    const k = newKite();
    const h = k.up;
    hold(k, { ...REST, give: true }, 2);
    expect(k.line).toBeGreaterThan(50);
    expect(k.tension).toBeLessThan(0.2);
    expect(k.up).toBeLessThan(h);
  });
  test('a long pull in a gust breaks the line, in calm wind it holds', () => {
    expect(hold(newKite(), { ...REST, pull: true }, 8, 9)).toBe('snap');
    expect(hold(newKite(), { ...REST, pull: true }, 8, 6)).toBeUndefined();
  });
  test('nose down and pull: into the ground', () => {
    const k = newKite();
    k.nose = Math.PI;
    expect(hold(k, { ...REST, pull: true }, 8)).toBe('ground');
  });
  test('gusts stay between a breeze and a storm', () => {
    let low = 99,
      high = 0;
    for (let t = 0; t < 600; t += 0.2) {
      low = Math.min(low, windAt(t));
      high = Math.max(high, windAt(t));
    }
    expect(low).toBeGreaterThan(4);
    expect(high).toBeLessThan(10);
    expect(high).toBeGreaterThan(7.5);
  });
});

describe('a duel', () => {
  test('lines cross only when the kites have changed sides', () => {
    const a = newKite(-0.3),
      b = newKite(0.3);
    expect(crossing(0, a, 14, b)).toBeUndefined();
    a.side = 0.5;
    b.side = -0.3;
    const c = crossing(0, a, 14, b)!;
    expect(c.a).toBeGreaterThan(0.12);
    expect(c.b).toBeLessThanOrEqual(1);
  });
  test('who lets the line run cuts who stands still', () => {
    const a = newKite(),
      b = newKite();
    a.run = 7.5;
    for (let i = 0; i < 90; i += 1) saw(a, b, 1 / 60);
    expect(b.health).toBeLessThan(a.health - 0.15);
  });
  const duel = (rival: number, seed: number, active: boolean | 'spool') => {
    const r = RIVALS[rival]!;
    const random = rng(seed);
    const me = newKite(0),
      he = newKite(0.1, 0.7);
    const mind = newMind(r);
    let pull = false;
    for (let t = 0; t < 180; t += 1 / 30) {
      const wind = windAt(t);
      const touch = Boolean(crossing(0, me, 14, he));
      // The player: simply pulls and gives in turn while the lines touch.
      pull =
        me.line > LINE.most - 2 || (pull && me.line > 42 && me.tension < 0.88);
      const mine: Hands =
        active === 'spool' && touch
          ? { turn: 0, pull, give: !pull }
          : active && touch
            ? { turn: 0, pull: me.tension < 0.8, give: me.tension >= 0.8 }
            : REST;
      if (fly(me, mine, wind, 1 / 30)) return 'lost';
      const h = decide(r, mind, he, 14, me, 0, touch, 1 / 30, random);
      if (fly(he, h, wind, 1 / 30, r.turn)) return 'crashed';
      expect(he.line).toBeLessThanOrEqual(LINE.most);
      if (touch) saw(me, he, 1 / 30, 1, r.edge);
      if (me.health <= 0) return 'lost';
      if (he.health <= 0) return 'won';
    }
    return heightOf(he) > 5 ? 'open' : 'low';
  };
  test('rivals come, stay in the air, and get better', () => {
    const wins = [0, 1, 2].map((rival) => {
      const ends = Array.from({ length: 12 }, (_, i) =>
        duel(rival, i + 1, true),
      );
      expect(
        ends.filter((e) => e === 'crashed').length,
        String(ends),
      ).toBeLessThan(3);
      return ends.filter((e) => e === 'won').length;
    });
    expect(wins[0]).toBeGreaterThan(8);
    expect(wins[0]! + wins[1]!).toBeGreaterThan(2 * wins[2]!);
    // Somebody who gives the whole spool and then pulls beats even the best.
    const clever = Array.from({ length: 12 }, (_, i) =>
      duel(2, i + 1, 'spool'),
    );
    expect(
      clever.filter((e) => e === 'won').length,
      String(clever),
    ).toBeGreaterThan(9);
    // Whoever only watches loses against the best.
    const idle = Array.from({ length: 12 }, (_, i) => duel(2, i + 1, false));
    expect(idle.filter((e) => e === 'lost').length).toBeGreaterThan(8);
  });
});

describe('what the keys do now', () => {
  const words = (k: Partial<Kite>, touching = false) =>
    handsNow({ ...newKite(), ...k }, touching);
  test('turn, pull, give; an empty spool gives nothing', () => {
    expect(words({}).map(([key]) => key)).toEqual([
      'A D',
      'W or click',
      'S or right click',
    ]);
    expect(words({ line: LINE.most }).map(([key]) => key)).toEqual([
      'A D',
      'W or click',
    ]);
  });
  test('lines that touch: let it run; empty: pull', () => {
    expect(words({}, true)[0]![0]).toBe('S or right click');
    expect(words({ line: LINE.most }, true)[0]![0]).toBe('W or click');
  });
  test('danger comes first', () => {
    expect(words({ tension: 0.95 }, true)).toEqual([
      ['Let go of W or click', 'before it snaps!'],
    ]);
    expect(words({ up: 0.1, nose: 3 })[0]![0]).toBe('A D');
    expect(words({ up: 0.1, nose: 0 })[0]![0]).toBe('W or click');
  });
  test('few words, at most six keys', () => {
    for (const touching of [true, false])
      for (const line of [30, LINE.most])
        for (const tension of [0.3, 1])
          for (const up of [0.05, 0.7])
            for (const [, does] of words({ line, tension, up }, touching))
              expect(does.split(' ').length).toBeLessThanOrEqual(4);
  });
});
