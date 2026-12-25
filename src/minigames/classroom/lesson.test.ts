import { describe, expect, test } from 'vitest';
import { actSpec } from '../../realism/acts';
import { campusFixtures, campusFurniture } from '../../systems/fixtures';
import { venueOf } from '../venue';
import { BoardWriting, boardLines } from './board';
import { startClassQuiz } from './class-quiz';
import { clutterFor, clutterShape, FOOT, HANDS, labClutter } from './clutter';
import { codeLines, fileName, paintLine } from './code-view';
import { startLabClass } from './lab-class';
import { actOf, pairAct } from './mates';
import { pileIn } from './paper';
import { classroomOf, fillSeats } from './room';
import { campus, layouts, roomContext } from './testing';
import { binPlace } from './throw';
import { QuestionGame } from '../rounds-game';
import type { Question } from '../rounds';
import data from '../../../data/minigames.json';

const fixtures = campusFixtures(campus, layouts),
  items = campusFurniture(campus, layouts);
const read = (space: string) =>
  classroomOf(venueOf(campus, layouts, { space })!, fixtures, items)!;

describe('what the class does', () => {
  test('all acts exist, people sit for them, and all of them are used', () => {
    for (const work of ['write', 'type'] as const) {
      const seen = new Set<string | undefined>();
      for (let i = 0; i < 2000; i += 1)
        seen.add(actOf(work, (i % 40) / 40, i * 1.7));
      expect(seen.size).toBeGreaterThan(3);
      // Somebody listens, too; at a computer everybody has something to do.
      expect(seen.has(undefined)).toBe(work === 'write');
      for (const a of seen)
        if (a) expect(actSpec(a as 'a.b')?.posture).toBe('sit');
    }
  });
  test('of two who whisper, one speaks and one listens', () => {
    let together = 0;
    for (let t = 0; t < 2000; t += 3) {
      const a = pairAct('R', true, 0.4, t),
        b = pairAct('L', false, 0.4, t);
      expect(a === undefined).toBe(b === undefined);
      if (a) {
        together += 1;
        expect(a).toBe('study.whisperR');
        expect(b).toBe('study.listenL');
      }
    }
    expect(together).toBeGreaterThan(20);
    expect(together).toBeLessThan(350);
  });
});

describe('things on the desks', () => {
  test.each(['C-1-CS1', 'D-1-CSLAB6', 'F-3-CSLAB13'])('%s', (space) => {
    const room = read(space);
    const seats = fillSeats(room, undefined, 30, 'things');
    const half = room.pc === 'bench' ? 0.6 : 0.39;
    const things = room.pc ? labClutter(seats, half) : clutterFor(room, seats);
    expect(things.length).toBeGreaterThan(8);
    for (const t of things) {
      const [hx, hz] = FOOT[t.kind];
      if (t.kind === 'bag') {
        expect(t.y).toBe(0);
        // Not inside the legs of a table or another chair.
        for (const s of room.seats)
          expect(Math.hypot(s.x - t.x, s.z - t.z)).toBeGreaterThan(0.28);
        continue;
      }
      const seat = seats.reduce((a, b) =>
        Math.hypot(b.x - t.x, b.z - 0.55 - t.z) <
        Math.hypot(a.x - t.x, a.z - 0.55 - t.z)
          ? b
          : a,
      );
      if (room.pc) {
        expect(t.y).toBe(0.76);
        expect(Math.abs(t.x - seat.x) + hx).toBeLessThan(half + 0.02);
        continue;
      }
      const desk = room.boxes.find(
        (b) =>
          b.model === 'desk_two' &&
          Math.abs(b.x - t.x) + hx <= b.hx + 0.001 &&
          Math.abs(b.z - t.z) + hz <= b.hz + 0.001,
      );
      expect(desk, `${t.kind} at ${t.x} ${t.z}`).toBeDefined();
      expect(t.y).toBe(desk!.y1);
      expect(seat.z - t.z - hz).toBeGreaterThan(HANDS - 0.03);
    }
    // Two things never stand in each other.
    things.forEach((a, i) =>
      things.slice(i + 1).forEach((b) => {
        if (Math.abs(a.y - b.y) > 0.1) return;
        const apart =
          Math.abs(a.x - b.x) > FOOT[a.kind][0] + FOOT[b.kind][0] - 0.02 ||
          Math.abs(a.z - b.z) > FOOT[a.kind][1] + FOOT[b.kind][1] - 0.02;
        expect(apart, `${a.kind} and ${b.kind}`).toBe(true);
      }),
    );
    const shape = clutterShape(things)!;
    expect(shape.getAttribute('position').count / 3).toBeLessThan(90_000);
    shape.dispose();
  });
});

describe('the board', () => {
  test('a question fits on four lines, none longer than it must be', () => {
    for (const { text } of data.quiz) {
      const lines = boardLines(`5) ${text}`);
      expect(lines.length).toBeLessThanOrEqual(4);
      expect(lines.join(' ')).toBe(`5) ${text}`);
      expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(24);
    }
  });
  test('it is written in time, stays, and is wiped for the next one', () => {
    const board = new BoardWriting(read('C-1-CS1'), [['x']]);
    for (const question of [
      'Which gas is it?',
      'What is the binary form of 6?',
    ]) {
      board.ask(boardLines(question), 4.5);
      expect(board.rest).toBe(false);
      let t = 0;
      while (!board.rest && t < 20) {
        board.write(0.02);
        t += 0.02;
      }
      expect(t).toBeLessThan(6.5);
      board.write(1);
      expect(board.rest).toBe(true);
      expect(board.stroke).toBe(false);
    }
    board.dispose();
  });
});

describe('the editor', () => {
  test('nothing of the code is lost or changed', () => {
    for (const { code } of data.labdebug as Question[]) {
      const lines = codeLines(code!);
      expect(lines.join('').replace(/\s/g, '')).toBe(code!.replace(/\s/g, ''));
      for (const l of lines) {
        expect(l.length).toBeLessThan(44);
        expect(
          paintLine(l)
            .map((p) => p.text)
            .join(''),
        ).toBe(l);
      }
    }
  });
  test('colours and names', () => {
    expect(paintLine('int a = 5; // five').map((p) => p.paint)).toEqual([
      'key',
      'sign',
      'word',
      'sign',
      'sign',
      'sign',
      'number',
      'sign',
      'sign',
      'note',
    ]);
    expect(codeLines('while (i < 10) { total += i; }')).toEqual([
      'while (i < 10) {',
      '    total += i;',
      '}',
    ]);
    expect(fileName('def add(item):\n  return 1', 1)).toBe('task2.py');
    expect(fileName('int a;', 0)).toBe('task1.cpp');
  });
});

test('papers in the bin pile up inside it', () => {
  const bin = binPlace(read('C-1-CS1'));
  let last = 0;
  for (let n = 0; n < 14; n += 1) {
    const p = pileIn(bin, n);
    expect(Math.hypot(p.x - bin.x, p.z - bin.z)).toBeLessThan(bin.r - 0.04);
    expect(p.y).toBeGreaterThanOrEqual(last);
    last = p.y;
  }
  expect(last).toBeGreaterThan(bin.h);
});

describe.each([
  ['class quiz', 'C-1-CS1', data.quiz, startClassQuiz],
  ['lab puzzle', 'A-G-CSLAB1', data.labdebug, startLabClass],
] as const)('%s with its room', (_, space, bank, start) => {
  test('same rules, the room stays for the last reaction, all is put back', async () => {
    const ctx = roomContext(space, 5);
    const game = new QuestionGame(
      ctx,
      bank as unknown as Question[],
      4,
      20,
      'answers',
      () => Promise.resolve(start),
      true,
    );
    expect(game.ownsCamera).toBe(false);
    expect(game.hud().question).toBeDefined();
    await Promise.resolve();
    await Promise.resolve();
    expect(game.ownsCamera).toBe(true);
    for (let i = 0; i < 4; i += 1) {
      for (let k = 0; k < 40; k += 1) game.update(0.05);
      const { text } = game.hud().question!;
      const q = bank.find((x) => x.text === text)!;
      game.choose(i === 1 ? (q.answer + 1) % q.options.length : q.answer);
      game.update(0.05);
      expect(game.hud().classroom!.captions.length).toBeGreaterThan(i ? 0 : -1);
    }
    expect(game.result()).toBeUndefined();
    for (let k = 0; k < 80; k += 1) game.update(0.05);
    expect(game.result()?.summary).toBe('3 of 4 answers right');
    game.dispose();
    expect(ctx.scene.children).toHaveLength(0);
  });
});
