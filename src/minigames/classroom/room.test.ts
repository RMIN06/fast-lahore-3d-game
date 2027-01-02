import { describe, expect, test } from 'vitest';
import { campusFixtures, campusFurniture } from '../../systems/fixtures';
import { venueOf } from '../venue';
import { classroomOf, fillSeats, neighbours, pickSeat, worldOf } from './room';
import { campus, layouts } from './testing';

const fixtures = campusFixtures(campus, layouts),
  items = campusFurniture(campus, layouts);
const rooms = layouts
  .flatMap((l) => l.floors.flatMap((f) => f.rooms))
  .filter((r) => r.kind === 'classroom')
  .map((r) => r.spaceId);
const read = (space: string) =>
  classroomOf(venueOf(campus, layouts, { space })!, fixtures, items);

test('the games know every classroom of the campus', () => {
  expect(rooms.length).toBeGreaterThan(20);
  for (const id of rooms) expect(read(id), id).toBeDefined();
});

describe.each(rooms)('%s', (id) => {
  const room = read(id)!;
  test('people look at the board and every seat is inside', () => {
    expect(room.board.x1 - room.board.x0).toBeGreaterThan(1.5);
    for (const s of room.seats) {
      expect(Math.abs(s.x)).toBeLessThan(room.width / 2);
      expect(s.z).toBeGreaterThan(2);
      expect(s.z).toBeLessThan(room.depth);
      const f = fixtures.find((x) => x.id === s.id)!;
      const p = worldOf(room, s.x, 0, s.z);
      expect(
        Math.hypot(p[0] - f.position[0], p[2] - f.position[2]),
      ).toBeLessThan(0.01);
      // The seat faces the board: yaw of the frame.
      expect(Math.cos(f.yaw - room.yaw)).toBeGreaterThan(0.99);
    }
  });
  test('the chosen seat sees the board and has company', () => {
    const seat = pickSeat(room);
    const { left, right } = neighbours(room, seat);
    expect(left ?? right).toBeDefined();
    const others = fillSeats(room, seat, 14, id);
    // In the smallest rooms (16 seats) five places would hide the board.
    expect(others.length).toBe(Math.min(14, room.seats.length - 5));
    expect(new Set(others.map((s) => s.id)).size).toBe(others.length);
    expect(others).not.toContain(seat);
    // Nobody sits in the line from the eyes to the middle of the board.
    const x = (room.board.x0 + room.board.x1) / 2;
    for (const s of others.filter((o) => o.z < seat.z - 0.3)) {
      const t = (seat.z - s.z) / (seat.z - 0.6);
      expect(Math.abs(seat.x + (x - seat.x) * t - s.x)).toBeGreaterThan(0.4);
    }
  });
});

test('the seat somebody already has is kept', () => {
  const room = read('C-1-CS1')!;
  const own = room.seats[room.seats.length - 1]!;
  expect(pickSeat(room, own.id)).toBe(own);
});
