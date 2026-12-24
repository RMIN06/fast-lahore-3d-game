import { describe, expect, it } from 'vitest';
import { rng } from '../../systems/npc';
import { Bike, FAULTS, grade, JOBS, mystery } from './rules';

/** Follows the friend's advice until the wheel turns; returns the touches. */
function repair(b: Bike): number {
  let n = 0;
  while (!b.rolls) {
    if ((n += 1) > 40) throw new Error(`stuck: ${b.faults.join()}`);
    const { part } = b.hint();
    if (part === 'kick') b.kick();
    else if (part === 'gear') b.gear();
    else expect(b.use(part).ok, part).toBe(true);
  }
  return n;
}

describe('the motorbike', () => {
  it('starts at the first kick when nothing is wrong', () => {
    const b = new Bike();
    expect(b.faults).toEqual([]);
    expect(b.gear().ok).toBe(false);
    expect(b.kick().sound).toBe('start');
    expect(b.gear().ok).toBe(true);
    expect(b.rolls).toBe(true);
  });
  it('shut tap: fires once from what is left, then nothing', () => {
    const b = new Bike(['tap']);
    expect(b.kick().sound).toBe('cough');
    expect(b.kick()).toMatchObject({ sound: 'kick' });
    expect(b.kick().text).toMatch(/no smell/);
    expect(b.look('tap')).toMatch(/across.*empty/);
    b.use('tap');
    expect(b.kick().sound).toBe('kick'); // fills the bowl
    expect(b.kick().sound).toBe('start');
  });
  it('sooty plug: coughs every time, shows no spark, runs after cleaning', () => {
    const b = new Bike(['soot']);
    expect(b.kick().sound).toBe('cough');
    expect(b.kick().sound).toBe('cough');
    expect(b.use('plug').ok).toBe(false); // the cap is on
    b.use('cap');
    b.use('plug');
    b.use('cap');
    expect(b.kick().spark).toBe('none');
    b.use('brush');
    expect(b.kick().spark).toBe('blue');
    b.use('cap');
    b.use('plug');
    expect(b.kick().sound).toBe('kick'); // the cap is off
    b.use('cap');
    expect(b.kick().sound).toBe('start');
  });
  it('flooded: smells, and dries with open throttle and shut tap', () => {
    const b = new Bike(['flooded']);
    expect(b.kick().text).toMatch(/smell of petrol/);
    b.use('tap');
    b.use('throttle');
    let kicks = 0;
    while (b.wet >= 0.6 && kicks < 10) {
      b.kick();
      kicks += 1;
    }
    expect(kicks).toBeLessThan(5);
    b.use('tap');
    b.use('throttle');
    b.kick();
    if (!b.running) b.kick();
    expect(b.running).toBe(true);
  });
  it('dead spark for long floods the engine too', () => {
    const b = new Bike(['cap']);
    for (let i = 0; i < 6; i += 1) expect(b.kick().sound).toBe('kick');
    expect(b.faults).toContain('flooded');
  });
  it('chain off: runs but does not go', () => {
    const b = new Bike(['chain']);
    expect(b.kick().sound).toBe('start');
    expect(b.gear().ok).toBe(false);
    expect(b.use('chain').ok).toBe(false); // not while it runs
    b.kick();
    b.use('chain');
    b.kick();
    expect(b.gear().ok).toBe(true);
  });
  it('every fault and every pair can be repaired by following the hints', () => {
    for (const a of FAULTS)
      for (const c of FAULTS) repair(new Bike(a === c ? [a] : [a, c]));
  });
  it('every job can be done within its par', () => {
    for (const j of JOBS)
      expect(repair(new Bike(j.faults)), j.friend).toBeLessThanOrEqual(
        j.par + 1,
      );
  });
  it('mysteries have faults and an answer', () => {
    const r = rng(5);
    for (let i = 0; i < 60; i += 1) {
      const m = mystery(r);
      expect(new Bike(m.faults).faults.length).toBe(m.faults.length);
      expect(m.answer.length).toBeGreaterThan(8);
      repair(new Bike(m.faults));
    }
  });
  it('grades', () => {
    expect(grade(4, 3, 0)).toBe('ustad');
    expect(grade(4, 3, 1)).toBe('mechanic');
    expect(grade(20, 3, 0)).toBe('helper');
  });
});
