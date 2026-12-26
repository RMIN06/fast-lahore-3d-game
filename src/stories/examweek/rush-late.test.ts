import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { testContext } from '../kit/testing';
import { ExamScene } from './exam';
import { NightScene } from './night';
import { RushScene } from './rush';
import { ExamWeek } from './story';

beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  });
});
afterEach(() => vi.unstubAllGlobals());

test('once the door is shut nobody slides through it, and nobody is told to', () => {
  const { ctx } = testContext('exam');
  const game = new ExamWeek(ctx, 'new');
  const goals = new Set<string>();
  const toasts = new Set<string>();
  let shut = false;
  for (let t = 0; t < 260 && !(game.scene instanceof ExamScene); t += 1 / 30) {
    const s = game.scene;
    if (s instanceof NightScene && s.state.split(':')[1] !== 'read')
      s.key('Space');
    game.update(1 / 30);
    if (!(s instanceof RushScene)) continue;
    shut ||= s.goal.startsWith('Shut');
    if (!shut) continue;
    s.key('Space');
    goals.add(s.goal);
    const { toast } = game.hud().classroom!;
    if (toast) toasts.add(toast.text);
  }
  expect(shut).toBe(true);
  expect(game.scene).toBeInstanceOf(ExamScene);
  expect([...goals].join(' ')).not.toContain('SPACE');
  expect([...toasts].join(' ')).not.toContain('Just in time');
  game.dispose();
}, 60_000);
