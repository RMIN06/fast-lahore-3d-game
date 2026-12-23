import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, test } from 'vitest';
import { onSound } from '../../systems/audio-events';
import { rng } from '../../systems/npc';
import { bareContext } from '../board/testing';
import { cellPoint } from './board';
import { DIE, still, throwDie, topFace, TRAY } from './dice';
import { ludo, LudoSession } from './game';
import { cellOf, HOME, legalMoves, rollDie, YARD } from './rules';
import type { Seat } from './rules';
import { TOKEN } from './tokens';
import type { Token } from './tokens';

beforeAll(() => RAPIER.init());

type Inside = {
  tokens: { list: Token[] };
  chair: {
    handlers: {
      move(r: THREE.Ray): void;
      press(r: THREE.Ray): void;
      key(c: string): boolean;
    };
  };
};
const inside = (s: LudoSession) => s as unknown as Inside;
const start = (seed = 4, mode = { players: 2 }) => {
  const ctx = bareContext(seed);
  return { ctx, s: new LudoSession(ctx, mode) };
};
/** Runs the clock until the session asks the player for something. */
const waitForMe = (s: LudoSession, limit = 120) => {
  for (let t = 0; t < limit; t += 0.05) {
    if (
      s.phase === 'choose' ||
      s.phase === 'over' ||
      (s.phase === 'roll' && s.g.turn === 0)
    )
      return;
    s.update(0.05);
  }
  throw new Error(`stuck in ${s.phase}`);
};
const rayTo = (x: number, y: number, z: number) => {
  const eye = new THREE.Vector3(0, 0.6, 0.6);
  return new THREE.Ray(eye, new THREE.Vector3(x, y, z).sub(eye).normalize());
};

describe('the die', () => {
  test('a physical throw stays in the tray and ends with the drawn number on top', () => {
    const random = rng(21);
    for (let n = 0; n < 48; n += 1) {
      const number = (n % 6) + 1;
      const t = throwDie(RAPIER, number, n % 4, random);
      const last = t.path.at(-1)!;
      expect(topFace(last.q)).toBe(number);
      expect(last.at.y).toBeCloseTo(DIE / 2, 3);
      expect(t.path.length).toBeGreaterThan(30); // it really rolled
      expect(t.hits.length).toBeGreaterThan(0);
      for (const p of t.path) {
        expect(Math.max(Math.abs(p.at.x), Math.abs(p.at.z))).toBeLessThan(
          TRAY.half,
        );
        expect(p.at.y).toBeGreaterThan(DIE / 2 - 0.001);
      }
      expect(topFace(still(number, random).path[0]!.q)).toBe(number);
    }
  });

  test('every number has the same chance, whatever the throw looks like', () => {
    const random = rng(5),
      count = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i += 1) count[rollDie(random)]! += 1;
    const chi = count
      .slice(1)
      .reduce((sum, c) => sum + (c - 10_000) ** 2 / 10_000, 0);
    expect(chi).toBeLessThan(20.5); // 99.9 % limit with five degrees of freedom
  });
});

describe('ludo session', () => {
  test.each(ludo.modes.map((m) => m.id))(
    'plays a whole %s game to its result, tokens where the rules say',
    (mode) => {
      const ctx = bareContext(mode.length * 7);
      const s = ludo.start(ctx, mode) as LudoSession;
      let turns = 0;
      while (s.phase !== 'over') {
        waitForMe(s);
        if (s.phase === 'roll') {
          for (const t of inside(s).tokens.list) {
            const steps = s.g.tokens[t.seat]![t.index]!;
            if (steps === YARD || steps === HOME) continue;
            const c = cellPoint(cellOf(t.seat, steps));
            expect(Math.hypot(t.at.x - c.x, t.at.z - c.z)).toBeLessThan(0.018);
          }
          s.roll();
          expect(s.phase).toBe('rolling');
        } else if (s.phase === 'choose') s.play(legalMoves(s.g)[0]!.token);
        expect((turns += 1)).toBeLessThan(2000);
      }
      expect(s.hud().question?.options).toEqual([
        'Play again',
        'Leave the table',
      ]);
      expect(s.result()).toBeUndefined();
      s.choose(1);
      const result = s.result()!;
      expect(result.score.place).toBeGreaterThanOrEqual(1);
      expect(result.summary).toBe(s.verdict);
      s.dispose();
      expect(ctx.scene.children).toHaveLength(0);
    },
  );

  test('no two tokens ever stand inside each other', () => {
    const { s } = start(9, { players: 4 });
    s.fast = true;
    for (let i = 0; i < 260 && s.phase !== 'over'; i += 1) {
      waitForMe(s);
      if (s.phase === 'roll') {
        const { list } = inside(s).tokens;
        list.forEach((a, k) =>
          list.slice(k + 1).forEach((b) => {
            expect(
              Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z),
              `${a.seat}${a.index} ${b.seat}${b.index}`,
            ).toBeGreaterThan(TOKEN.radius * 1.3);
          }),
        );
        s.roll();
      } else if (s.phase === 'choose') s.play(legalMoves(s.g).at(-1)!.token);
    }
    s.dispose();
  });

  test('mouse: the tray rolls, a token that can move is played, others are not', () => {
    const { s } = start();
    const { handlers } = inside(s).chair;
    waitForMe(s);
    handlers.press(rayTo(-0.2, 0, 0)); // the board is not the tray
    expect(s.phase).toBe('roll');
    handlers.press(rayTo(TRAY.x, 0.01, TRAY.z));
    expect(s.phase).toBe('rolling');
    // Two tokens on the way: a real choice.
    for (let i = 0; i < 400 && s.phase !== 'choose'; i += 1) {
      waitForMe(s);
      if (s.phase === 'roll') {
        s.g.tokens[0]!.splice(0, 4, 2, 20, YARD, YARD);
        s.roll();
      }
    }
    expect(s.phase).toBe('choose');
    const yard = inside(s).tokens.list.find((t) => t.seat === 2)!;
    handlers.press(rayTo(yard.at.x, 0.012, yard.at.z));
    expect(s.phase).toBe('choose');
    const { token } = legalMoves(s.g)[0]!;
    const mine = inside(s).tokens.list.find(
      (t) => t.seat === 0 && t.index === token,
    )!;
    handlers.move(rayTo(mine.at.x, 0.012, mine.at.z));
    expect(mine.wantGlow).toBe(1);
    handlers.press(rayTo(mine.at.x, 0.012, mine.at.z));
    expect(s.phase).toBe('walking');
    s.dispose();
  });

  test('keyboard: Space rolls, arrows go through the tokens, Enter moves, F speeds up', () => {
    const { s } = start(6);
    const { handlers } = inside(s).chair;
    waitForMe(s);
    for (let i = 0; i < 400 && s.phase !== 'choose'; i += 1) {
      waitForMe(s);
      if (s.phase === 'roll') {
        s.g.tokens[0]!.splice(0, 4, 3, 21, 30, YARD);
        expect(handlers.key('Space')).toBe(true);
      }
    }
    const glowing = () =>
      inside(s)
        .tokens.list.filter((t) => t.wantGlow)
        .map((t) => t.index);
    const first = glowing();
    expect(first).toHaveLength(1);
    handlers.key('ArrowRight');
    expect(glowing()).not.toEqual(first);
    handlers.key('ArrowLeft');
    expect(glowing()).toEqual(first);
    handlers.key('Enter');
    expect(s.phase).toBe('walking');
    expect(handlers.key('KeyF')).toBe(true);
    expect(s.fast).toBe(true);
    expect(handlers.key('KeyZ')).toBe(false);
    s.dispose();
  });

  test('a captured token goes back to its yard', () => {
    const heard: string[] = [];
    const off = onSound((id) => heard.push(id));
    const { s } = start(8);
    const other = s.g.seats[1]!;
    waitForMe(s);
    for (let i = 0; i < 600 && !heard.includes('piece-capture'); i += 1) {
      waitForMe(s);
      if (s.phase === 'over') break;
      if (s.phase === 'roll') {
        // Yellow stands one to six squares ahead of red, off the safe squares.
        s.g.tokens[0]!.splice(0, 4, 1, YARD, YARD, YARD);
        s.g.tokens[other]!.splice(0, 4, 27 + 3, YARD, YARD, YARD);
        s.roll();
      } else s.play(legalMoves(s.g)[0]!.token);
    }
    expect(heard).toContain('piece-capture');
    waitForMe(s);
    const beaten = inside(s).tokens.list.filter(
      (t) => s.g.tokens[t.seat]![t.index] === YARD,
    );
    expect(beaten.length).toBeGreaterThan(0);
    off();
    s.dispose();
  });

  test('ends early without leaving anything behind', () => {
    const { ctx, s } = start(2, { players: 3 });
    for (let i = 0; i < 30; i += 1) s.update(0.05);
    s.dispose();
    expect(ctx.scene.children).toHaveLength(0);
  });
});
export type { Seat };
