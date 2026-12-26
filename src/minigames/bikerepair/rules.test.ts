import { describe, expect, it } from 'vitest';
import { rng } from '../../systems/npc';
import { Bike, FAULTS, grade, JOBS, mystery } from './rules';

/** Follows the friend's advice until the wheel turns; returns the touches. */
function repair(b: Bike): number {
  let n = 0;
  while (!b.rolls) {
    if ((n += 1) > 45) throw new Error(`stuck: ${b.faults.join()}`);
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
    // Fills the bowl, and says so: petrol is on its way.
    expect(b.kick()).toMatchObject({
      sound: 'kick',
      text: expect.stringMatching(/petrol down the pipe/),
    });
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
    expect(b.use('chain').ok).toBe(false); // not while it runs
    // Getting on shows it, and stops it: now one can reach the chain.
    expect(b.gear().ok).toBe(false);
    expect(b.running).toBe(false);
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
      expect(repair(new Bike(j.faults, j.cold)), j.friend).toBeLessThanOrEqual(
        j.par + 1,
      );
  });
  it('mysteries have faults and an answer', () => {
    const r = rng(5);
    for (let i = 0; i < 60; i += 1) {
      const m = mystery(r);
      expect(new Bike(m.faults).faults.length).toBe(m.faults.length);
      expect(m.answer.length).toBeGreaterThan(8);
      repair(new Bike(m.faults, m.cold));
    }
  });
  it('a cold one coughs twice and then wants to be pushed', () => {
    const b = new Bike(['tap'], 2);
    b.use('tap');
    const heard = [b.kick(), b.kick(), b.kick(), b.kick()].map((k) => k.sound);
    expect(heard.filter((x) => x === 'cough').length).toBeGreaterThanOrEqual(2);
    expect(heard).not.toContain('start');
    expect(b.wants).toBe(true);
    expect(b.hint().part).toBe('gear');
    expect(b.gear().ok).toBe(true);
    expect(b.rolls).toBe(true);
  });
  it('nobody pushes with an open tank', () => {
    const b = new Bike([], 1);
    b.kick();
    expect(b.wants).toBe(true);
    b.use('lid');
    expect(b.gear().ok).toBe(false);
    expect(b.hint().part).toBe('lid');
    b.use('lid');
    expect(b.gear().ok).toBe(true);
  });
  it('`can` answers without touching', () => {
    const b = new Bike();
    expect(b.can('tap').ok).toBe(true);
    expect(b.tapOpen).toBe(true);
    expect(b.can('plug').ok).toBe(false);
  });
  it('every fault gives itself away at a part that can be reached', () => {
    for (const f of FAULTS) {
      const tell = new Bike([f]).tell()!;
      expect(tell.text.length).toBeGreaterThan(10);
      expect(new Bike([f]).look(tell.part)).not.toBe('');
    }
    expect(new Bike().tell()).toBeUndefined();
  });
  it('funny things: the horn sticks until it is hit, oil flies, petrol splashes', () => {
    const b = new Bike();
    b.use('horn');
    expect(b.honks).toBe(true);
    b.use('horn');
    expect(b.honks).toBe(false);
    b.use('screw');
    expect(b.oiled).toBe(1);
    expect(b.faults).toEqual([]);
    const wet = new Bike(['flooded']);
    wet.use('cap');
    wet.use('plug');
    expect(wet.kick().splash).toBe(true);
    expect(new Bike(['soot']).kick().bang).toBe(true);
  });
  it('grades', () => {
    expect(grade(4, 3, 0)).toBe('ustad');
    expect(grade(4, 3, 1)).toBe('mechanic');
    expect(grade(20, 3, 0)).toBe('helper');
  });
});
