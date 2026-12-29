import { describe, expect, test } from 'vitest';
import { bareContext } from '../board/testing';
import { aimLine } from './aim';
import { CarromSession } from './game';
import { makeDisc } from './physics';
import { COINS, leftOf, QUEEN, STRIKER } from './rules';

const until = (s: CarromSession, done: () => boolean, limit = 60) => {
  for (let t = 0; t < limit; t += 1 / 30) {
    if (done()) return;
    s.update(1 / 30);
  }
  throw new Error(`stuck in ${s.phase}`);
};
const ready = (s: CarromSession) =>
  until(s, () => s.phase === 'aim' || s.phase === 'over');

describe('carrom session', () => {
  test('two players take turns, and coins lie where the rules say', () => {
    const ctx = bareContext(3),
      s = new CarromSession(ctx, undefined);
    ready(s);
    for (let i = 0; i < 12 && s.phase === 'aim'; i += 1) {
      const before = s.board.turn,
        at = s.shot.x;
      s.play({ x: at, angle: (i % 5) * 0.12 - 0.24, power: 0.9 });
      expect(s.phase).toBe('slide');
      ready(s);
      if (s.phase !== 'aim') break;
      const inPlay = s.discs.filter((d) => !d.out && d.id !== STRIKER);
      expect(inPlay.filter((d) => d.id !== QUEEN)).toHaveLength(
        leftOf(s.board, 0) + leftOf(s.board, 1),
      );
      expect([0, 1]).toContain(before);
      // The striker waits on the line of whoever plays now.
      expect(Math.sign(s.chair.root.children.length)).toBe(1);
    }
    expect(s.hud().board!.players.map((p) => p.name)).toEqual([
      'Player 1',
      'Player 2',
    ]);
    s.dispose();
    expect(ctx.scene.children).toHaveLength(0);
  });

  test('the bar shows the keys that work now', () => {
    const s = new CarromSession(bareContext(3), undefined);
    const keys = () => s.hud().keys!.map(([key]) => key);
    ready(s);
    expect(keys()).toContain('Hold left mouse');
    expect(keys().length).toBeLessThanOrEqual(6);
    const press = (code: string) =>
      (
        s.chair as unknown as { handlers: { key(code: string): boolean } }
      ).handlers.key(code);
    press('Space');
    expect(s.phase).toBe('charge');
    expect(keys()[0]).toBe('Let go of Space');
    s.letGo();
    expect(keys()).not.toContain('Enter');
    s.phase = 'over';
    expect(keys()).toEqual([]);
    s.dispose();
  });

  test('the board stands on the table it was started at', () => {
    const table = (x: number, seats: number) => ({
      id: `t${x}`,
      spaceId: 'room',
      position: [x, 1, 20] as [number, number, number],
      yaw: 0,
      top: 0.729,
      size: 0.78,
      seats: Array.from({ length: seats }, (_, i) => ({
        position: [x, 1, 20 + (i % 2 ? -0.68 : 0.68)] as [
          number,
          number,
          number,
        ],
        yaw: i % 2 ? Math.PI : 0,
      })),
    });
    const tables = [table(8, 2), table(10, 4), table(12, 2)];
    for (const [spot, x] of [
      [{ position: tables[1]!.position, yaw: 0 }, 10],
      [{ position: tables[2]!.position, yaw: 0 }, 12],
      [undefined, 12],
    ] as const) {
      const s = new CarromSession(
        { ...bareContext(3), tables, ...(spot ? { spot } : {}) },
        'easy',
      );
      expect(s.chair.root.position.x).toBeCloseTo(x);
      s.dispose();
    }
  });

  test('the computer answers within a few seconds', () => {
    const s = new CarromSession(bareContext(8), 'easy');
    let answered = 0;
    for (let i = 0; i < 6 && s.phase !== 'over'; i += 1) {
      ready(s);
      if (s.phase !== 'aim') break;
      s.play({ x: s.shot.x, angle: 1.2, power: 0.2 });
      until(s, () => s.phase !== 'slide' && s.phase !== 'collect');
      if (s.board.turn === 1) {
        until(s, () => s.phase === 'slide', 40);
        answered += 1;
      }
    }
    expect(answered).toBeGreaterThan(0);
    s.dispose();
  }, 30_000);

  test('ends by itself after the last coin, with a card and no comma in its line', () => {
    const s = new CarromSession(bareContext(5), undefined);
    ready(s);
    s.board.over = { winner: 0, points: 7, why: 'cleared' };
    s.score = [7, 0];
    s.phase = 'over';
    s.update(1);
    // First a look at the board, and nothing to choose.
    expect(s.result()).toBeUndefined();
    expect(s.hud().question).toBeUndefined();
    for (let i = 0; i < 5; i += 1) s.update(1);
    const r = s.result()!;
    expect(r.score).toMatchObject({ you: 7, other: 0 });
    expect(r.summary).toMatch(/won the board 7 : 0$/);
    expect(r.summary).not.toContain(',');
    // With details the card offers another one.
    expect(r.details).toBeDefined();
    s.dispose();
  });
});

describe('the guide line', () => {
  test('finds the first coin and the way it leaves', () => {
    const coin = makeDisc(COINS[3]!, 0.01, 0);
    const line = aimLine([coin], 0, 0.3, 0, -1);
    expect(line.coin!.id).toBe(coin.id);
    expect(line.coin!.dx).toBeGreaterThan(0);
    expect(line.coin!.dz).toBeLessThan(0);
  });
  test('shows one bounce off the frame', () => {
    const line = aimLine([], 0, 0.2, Math.SQRT1_2, -Math.SQRT1_2);
    expect(line.points).toHaveLength(3);
    expect(line.coin).toBeUndefined();
    expect(line.points[2]![0]).toBeLessThan(line.points[1]![0]);
  });
});
