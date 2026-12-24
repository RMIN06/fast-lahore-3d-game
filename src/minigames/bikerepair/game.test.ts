import { describe, expect, it } from 'vitest';
import { bareContext } from '../board/testing';
import { RepairSession } from './game';
import { JOBS } from './rules';

const run = (s: RepairSession, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.1) s.update(0.1);
};

describe('bike repair session', () => {
  it('goes near first, touches second, and cleans up', () => {
    const ctx = bareContext();
    const s = new RepairSession(ctx, 'friends');
    s.press('tap'); // nothing yet: the friend still talks
    expect(s.work).toBe(0);
    ctx.input.down('Digit1');
    s.update(0.1);
    expect(s.phase).toBe('work');
    s.press('tap');
    expect(s.bike.tapOpen).toBe(false);
    expect(s.hud().status).toMatch(/across the pipe/);
    s.press('tap');
    expect(s.bike.tapOpen).toBe(true);
    expect(s.work).toBe(1);
    s.dispose();
    expect(ctx.scene.children).toHaveLength(0);
  });
  it('all seven friends ride home when one follows their advice', () => {
    const ctx = bareContext();
    const s = new RepairSession(ctx, 'friends');
    for (const job of JOBS) {
      expect(s.job).toBe(job);
      ctx.input.down('Digit1');
      ctx.input.up('Digit1');
      s.update(0.1);
      for (let i = 0; i < 60 && s.phase === 'work'; i += 1) {
        s.press(s.bike.hint().part);
        run(s, 1.7);
      }
      expect(s.phase, job.friend).toBe('runs');
      run(s, 6);
      expect(s.phase).toBe('end');
      expect(s.hud().question!.text).toContain(job.answer);
      expect(s.hud().question!.text).toMatch(/ustad/);
      if (job !== JOBS.at(-1)) {
        ctx.input.down('Digit1');
        ctx.input.up('Digit1');
      } else {
        ctx.input.down('Digit2');
        ctx.input.up('Digit2');
      }
      s.update(0.1);
    }
    expect(s.result()).toMatchObject({ score: { repaired: 7, ustad: 7 } });
    s.dispose();
  }, 60_000);
});
