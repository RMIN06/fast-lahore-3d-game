import { describe, expect, it } from 'vitest';
import { bareContext } from '../board/testing';
import { RepairSession } from './game';
import { JOBS } from './rules';
import type { Part } from './rules';

const STEP = 0.05;
const run = (s: RepairSession, seconds: number) => {
  for (let t = 0; t < seconds; t += STEP) s.update(STEP);
};
/** Click and keep the button down until the hands are through. */
const work = (s: RepairSession, part: Part) => {
  const before = s.work;
  s.press(part);
  s.hold(true);
  for (let t = 0; t < 9 && s.work === before; t += STEP) s.update(STEP);
  s.hold(false);
  run(s, 0.2);
};
const choose = (
  s: RepairSession,
  ctx: ReturnType<typeof bareContext>,
  n: 1 | 2,
) => {
  ctx.input.down(`Digit${n}`);
  ctx.input.up(`Digit${n}`);
  s.update(STEP);
};
/** Rides it out: clutch in the green, then home. */
const ride = (s: RepairSession) => {
  for (let t = 0; t < 70 && s.phase !== 'end'; t += STEP) {
    if (s.phase === 'push' && s.push.ready)
      (s as unknown as { clutch(): void }).clutch();
    s.update(STEP);
  }
};

describe('bike repair session', () => {
  it('a click looks, holding works, letting go early changes nothing', () => {
    const ctx = bareContext();
    const s = new RepairSession(ctx, 'friends');
    const keys = () => s.hud().keys!.map((k) => k.join(' '));
    expect(keys()[0]).toBe('Space kick start');
    s.press('tap');
    run(s, 1);
    expect(s.view).toBe('tap');
    expect(keys()).toContain('Hold click or E open the fuel tap');
    expect(keys()).toContain('S step back');
    expect(s.bike.tapOpen).toBe(false);
    expect(JSON.stringify(s.hud().world!.captions)).toMatch(/across the pipe/);
    s.hold(true);
    run(s, 0.75);
    s.hold(false);
    run(s, 1.5);
    expect(s.bike.tapOpen).toBe(false);
    expect(s.fixer.act).toBeUndefined();
    work(s, 'tap');
    expect(s.bike.tapOpen).toBe(true);
    expect(s.work).toBe(1);
    expect(keys()[0]).toBe('Space kick start');
    expect(keys().length).toBeLessThanOrEqual(6);
    s.dispose();
    expect(ctx.scene.children).toHaveLength(0);
  });
  it('all seven friends get a bike that runs when one follows their advice', () => {
    const ctx = bareContext();
    const s = new RepairSession(ctx, 'friends');
    for (const job of JOBS) {
      expect(s.job).toBe(job);
      for (let i = 0; i < 60 && s.phase === 'work'; i += 1) {
        const { part } = s.bike.hint();
        if (part === 'kick' || part === 'gear') {
          s.press(part);
          run(s, 2.2);
        } else work(s, part);
      }
      expect(['push', 'ride'], job.friend).toContain(s.phase);
      expect(s.hud().goal).toBeTruthy();
      ride(s);
      expect(s.phase, job.friend).toBe('end');
      expect(s.hud().question!.text).toContain(job.answer);
      choose(s, ctx, job === JOBS.at(-1) ? 2 : 1);
    }
    expect(s.result()).toMatchObject({ score: { repaired: 7 } });
    s.dispose();
    expect(ctx.scene.children).toHaveLength(0);
  }, 90_000);
  it('with the real keys the chain that is off is no dead end', () => {
    const ctx = bareContext();
    const s = new RepairSession(ctx, 'friends');
    const inside = s as unknown as {
      begin(job: (typeof JOBS)[number]): void;
      key(code: string, again: boolean): boolean;
    };
    inside.begin(JOBS.find((j) => j.faults.includes('chain'))!);
    for (const goal of ['It runs!', 'Find what is wrong']) {
      inside.key('Space', false);
      run(s, 3);
      expect(s.hud().goal).toContain(goal);
    }
    expect(s.bike.running).toBe(false);
    // Hands that work with E: that press must not end the lap later on.
    ctx.input.down('KeyE');
    ctx.input.up('KeyE');
    work(s, 'chain');
    for (let i = 0; i < 2 && s.phase === 'work'; i += 1) {
      inside.key('Space', false);
      run(s, 3);
    }
    expect(s.phase).toBe('ride');
    run(s, 5);
    expect(s.phase).toBe('ride');
    ctx.input.down('KeyE');
    ctx.input.up('KeyE');
    run(s, 0.2);
    expect(s.phase).toBe('end');
    s.dispose();
  });
  it('somebody who only waits is told more and more, and it is free', () => {
    const ctx = bareContext();
    const s = new RepairSession(ctx, 'friends');
    const words = () => JSON.stringify(s.hud().world!.captions);
    run(s, 16);
    expect(words()).toMatch(/one kick/);
    s.press('kick');
    run(s, 3);
    run(s, 15);
    expect(words()).toMatch(/clear pipe/);
    run(s, 15.5);
    expect(words()).toMatch(/Follow the petrol/);
    expect(s.hints).toBe(0);
    s.dispose();
  });
  it('mysteries end as well, and a dirty face is wiped by itself', () => {
    let seed = 7;
    const ctx = bareContext();
    ctx.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const s = new RepairSession(ctx, 'mystery');
    work(s, 'screw');
    run(s, 4);
    for (let round = 0; round < 4; round += 1) {
      for (let i = 0; i < 70 && s.phase === 'work'; i += 1) {
        const { part } = s.bike.hint();
        if (part === 'kick' || part === 'gear') {
          s.press(part);
          run(s, 2.2);
          if (s.splashing) run(s, 3.5);
        } else work(s, part);
      }
      ride(s);
      expect(s.phase, s.job.faults.join()).toBe('end');
      choose(s, ctx, 1);
    }
    s.dispose();
  }, 90_000);
});
