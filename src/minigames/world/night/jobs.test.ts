import { describe, expect, it } from 'vitest';
import { rng } from '../../../systems/npc';
import { Cables, Cord, Fuses, Lever, starsOf } from './jobs';

describe('cables', () => {
  it('every colour has one clamp, and at least one cable crosses', () => {
    const random = rng(3);
    for (let k = 0; k < 200; k += 1) {
      const c = new Cables(k % 2 ? 3 : 4, random);
      expect([...c.ends].sort()).toEqual([...c.clamps].sort());
      expect(c.ends.some((e, i) => e !== c.clamps[i])).toBe(true);
      let n = 0;
      while (!c.done && (n += 1) < 20) {
        const { end, clamp } = c.next();
        if (clamp === undefined) expect(c.take(end!)).toBe(true);
        else expect(c.put(clamp)).toBe('good');
      }
      expect(c.done).toBe(true);
    }
  });
  it('a wrong clamp sparks and can be tried again without end', () => {
    const c = new Cables(3, rng(1));
    for (let i = 0; i < 10; i += 1) {
      expect(c.take(0)).toBe(true);
      const wrong = c.clamps.findIndex((x) => x !== c.ends[0]);
      expect(c.put(wrong)).toBe('bad');
      expect(c.hand).toBeUndefined();
    }
    c.take(0);
    expect(c.put(c.clamps.indexOf(c.ends[0]!))).toBe('good');
    expect(c.take(0)).toBe(false);
    expect(c.left).toBe(2);
    // One hand, one cable; a taken clamp takes no second one.
    c.take(1);
    expect(c.take(2)).toBe(false);
    expect(c.put(c.in[0]!)).toBeUndefined();
    expect(c.hand).toBe(1);
  });
});

describe('fuses', () => {
  it('burnt out, new in, whatever one touches in between', () => {
    const random = rng(9);
    for (let k = 0; k < 100; k += 1) {
      const f = new Fuses(random);
      let n = 0;
      while (!f.done && (n += 1) < 200) {
        if (random() < 0.4) {
          // Somebody who presses everything.
          const i = Math.floor(random() * 5) - 1;
          if (i < 0) f.reach();
          else f.touch(i);
          if (random() < 0.2) f.drop();
          continue;
        }
        const i = f.next();
        expect(i < 0 ? f.reach() : f.touch(i)).toBe('good');
      }
      expect(f.done, String(k)).toBe(true);
    }
  });
});

describe('the lever', () => {
  const pull = (l: Lever, dt = 0.02) => {
    let t = 0;
    while (!l.update(dt, true) && t < 20) t += dt;
    return t;
  };
  it('takes two to four seconds and is hardest in the middle', () => {
    expect(pull(new Lever())).toBeGreaterThan(1.5);
    expect(pull(new Lever())).toBeLessThan(3.5);
    expect(pull(new Lever(1.4))).toBeLessThan(5);
    expect(pull(new Lever(), 0.2)).toBeLessThan(3.8);
    const l = new Lever();
    let most = 0,
      at = 0;
    while (!l.home) {
      l.update(0.02, true);
      if (l.load > most) [most, at] = [l.load, l.p];
    }
    expect(at).toBeGreaterThan(0.3);
    expect(at).toBeLessThan(0.55);
  });
  it('creeps back when one lets go and never falls home alone', () => {
    const l = new Lever();
    for (let i = 0; i < 60; i += 1) l.update(0.02, true);
    const was = l.p;
    expect(l.update(1, false)).toBe(false);
    expect(l.p).toBeLessThan(was);
    l.update(9, false);
    expect(l.p).toBe(0);
  });
});

describe('the generator', () => {
  const work = (out: number, back: number) => {
    const c = new Cord();
    const heard: string[] = [];
    for (let t = 0; t < 60 && !c.runs; t += 0.03) {
      const did = c.update(0.03, t % (out + back) < out);
      if (did) heard.push(did);
    }
    return { c, heard };
  };
  it('a pull, two coughs, and it runs', () => {
    const { c, heard } = work(0.5, 0.5);
    expect(c.runs).toBe(true);
    expect(heard).toEqual(['pull', 'cough', 'cough', 'start']);
  });
  it('slow people start it too', () => {
    expect(work(0.6, 2.2).c.runs).toBe(true);
    expect(work(2, 1).c.runs).toBe(true);
  });
  it('holding on, or half a cord, does nothing', () => {
    expect(work(100, 1).c.runs).toBe(false);
    expect(work(0.2, 0.5).c.runs).toBe(false);
    expect(work(100, 1).heard).toEqual(['pull']);
  });
});

it('stars', () => {
  expect(starsOf(200, 1)).toBe(3);
  expect(starsOf(400, 1)).toBe(2);
  expect(starsOf(200, 5)).toBe(2);
  expect(starsOf(900, 0)).toBe(1);
});
