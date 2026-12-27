import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bareContext } from '../board/testing';
import { LEVELS, ParkingSession } from './game';
import { makeYards } from './make';
import {
  free,
  makeLevel,
  Parking,
  range,
  readPuzzle,
  solve,
  writePuzzle,
} from './rules';
import { rng } from '../../systems/npc';

const EASY = '..B.....B...AAB.....................';

describe.runIf(process.env.MAKE_YARDS)('making the yards', () => {
  it('writes the data file', () => {
    writeFileSync(
      'data/details/parking-levels.json',
      `${JSON.stringify(
        {
          note: 'Yards of the parking puzzle, six rows of six squares. Made and counted by src/minigames/parkingpuzzle/make.ts.',
          levels: makeYards(),
        },
        null,
        2,
      )}\n`,
    );
  }, 1_200_000);
});

describe('parking puzzle rules', () => {
  it('reads and writes a yard', () => {
    const p = readPuzzle(EASY);
    expect(p.vehicles).toEqual([
      { id: 'A', flat: true, lane: 2, length: 2 },
      { id: 'B', flat: false, lane: 2, length: 3 },
    ]);
    expect(writePuzzle(p)).toBe(EASY);
    expect(() => readPuzzle('A')).toThrow();
    expect(() => readPuzzle(EASY.replace('AA', '.A'))).toThrow();
  });
  it('knows how far a vehicle can roll', () => {
    const p = readPuzzle(EASY);
    expect(range(p, p.start, 0)).toEqual([0, 0]);
    expect(range(p, p.start, 1)).toEqual([0, 3]);
  });
  it('finds the shortest way', () => {
    const way = solve(readPuzzle(EASY))!;
    expect(way).toEqual([
      { vehicle: 1, to: 3 },
      { vehicle: 0, to: 4 },
    ]);
    expect(
      solve(
        readPuzzle(
          '..B...' + '..B...' + 'AAC...' + '..C...' + '..D...' + '..D...',
        ),
      ),
    ).toBeUndefined();
  });
  it('makes a yard with the wanted number of moves', () => {
    const made = makeLevel(rng(3), 4, 5, 1, 200)!;
    expect(solve(readPuzzle(made.yard))).toHaveLength(made.moves);
  });
  it('counts pushes of the same bike as one move and takes back', () => {
    const g = new Parking(EASY);
    expect(g.roll(0, 1)).toBe(false);
    g.roll(1, 1);
    g.roll(1, 3);
    expect(g.moves).toBe(1);
    expect(g.undo()).toBe(1);
    expect(g.at).toEqual([0, 0]);
    g.roll(1, 1);
    g.roll(1, 0);
    expect(g.moves).toBe(0);
    g.roll(1, 3);
    g.roll(0, 4);
    expect(g.done).toBe(true);
    expect(g.hint()).toBeUndefined();
    g.reset();
    expect(g.moves).toBe(0);
  });
});

describe('the yards', () => {
  it('are many, all different, from easy to hard, with the right shortest way', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(25);
    expect(new Set(LEVELS.map((l) => l.yard)).size).toBe(LEVELS.length);
    LEVELS.forEach((l, i) => {
      const p = readPuzzle(l.yard);
      expect(free(p, p.start)).toBe(false);
      expect(solve(p), `yard ${i + 1}`).toHaveLength(l.moves);
      if (i) expect(l.moves).toBeGreaterThanOrEqual(LEVELS[i - 1]!.moves);
    });
  }, 60_000);
});

describe('parking session', () => {
  it('plays a yard with hints, leaves, and cleans up', () => {
    const ctx = bareContext();
    const s = new ParkingSession(ctx, 'first');
    // Your own bike stands at the left kerb: only the way to the right is free.
    expect(s.hud().keys).toContainEqual(['→', 'roll the yellow one']);
    for (let i = 0; i < 40 && s.phase === 'play'; i += 1) {
      const m = s.game.hint()!;
      const by = Math.sign(m.to - s.game.at[m.vehicle]!);
      while (s.phase === 'play' && s.game.at[m.vehicle] !== m.to)
        expect(s.push(m.vehicle, by)).toBe(true);
      s.update(0.1);
    }
    expect(s.game.moves).toBe(LEVELS[0]!.moves);
    for (let i = 0; i < 60; i += 1) s.update(0.1);
    expect(s.phase).toBe('won');
    expect(s.hud().question!.text).toMatch(/fewer/);
    expect(s.hud().keys).toEqual([['1–3', 'choose']]);
    ctx.input.down('Digit3');
    s.update(0.1);
    expect(s.result()).toMatchObject({ score: { solved: 1, perfect: 1 } });
    s.dispose();
    expect(ctx.scene.children).toHaveLength(0);
  });
});
