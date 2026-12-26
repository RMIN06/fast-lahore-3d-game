import { describe, expect, test } from 'vitest';
import { actSpec } from '../../realism/acts';
import { campusFixtures, campusFurniture } from '../../systems/fixtures';
import { venueOf } from '../venue';
import { BoardWriting } from './board';
import { clutterFor, clutterShape, FOOT, HANDS, labClutter } from './clutter';
import { paintLine } from './code-view';
import { actOf, pairAct } from './mates';
import { pileIn } from './paper';
import { classroomOf, fillSeats } from './room';
import { campus, layouts } from './testing';
import { binPlace } from './throw';
import { debugSets } from '../labdebug/puzzles';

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
  test('it is written in time, stays, and is wiped for the next one', () => {
    const board = new BoardWriting(read('C-1-CS1'), [['x']]);
    for (const lines of [
      ['Which gas', 'is it?'],
      ['Time left', '3:20'],
    ]) {
      board.ask(lines, 4.5);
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
    for (const { code, fixes } of debugSets().flatMap((d) => d.programs))
      for (const l of [...code, ...fixes])
        expect(
          paintLine(l)
            .map((p) => p.text)
            .join(''),
        ).toBe(l);
  });
  test('colours', () => {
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
