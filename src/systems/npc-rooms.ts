import { campusFixtures, campusFurniture } from './fixtures';
import type { NpcWorldInfo, Seat, Vec3 } from './npc';

// Classrooms, labs and the library as the people of the campus use them: the real
// chairs at the desks and computers, and where a teacher stands. All of it comes
// from the furniture plan (fixtures.ts), nothing is placed here.

/** What stands in one room, as far as students and teachers need to know. */
export interface StudyRoom {
  /** Chairs at desks, computers and reading tables. */
  seats: Seat[];
  /** Behind the lectern, looking at the class. */
  lectern?: Seat;
  /** Before the board, looking at it: the left and the right half. */
  board: Seat[];
  /** Between the board and the first row, looking at the class. */
  front?: Seat;
}

/** The speaker stands this far behind the middle of the lectern (m), like the actors of the tasks. */
const BEHIND_LECTERN = 0.7;
/** To write, one stands this far from the board (m), an arm's length to one side of the words. */
const BEFORE_BOARD = 0.46,
  HALF_BOARD = 0.55,
  /** To explain, this far from it. */
  AHEAD_OF_BOARD = 1.15;

/** A place `ahead` of another one and to its right, in the way it looks. */
function beside(
  { position: [x, y, z], yaw }: Seat,
  ahead: number,
  right: number,
  turned = 0,
): Seat {
  const fx = -Math.sin(yaw),
    fz = -Math.cos(yaw);
  return {
    position: [x + fx * ahead - fz * right, y, z + fz * ahead + fx * right],
    yaw: yaw + turned,
  };
}

/** Every room with desks, computers or reading tables, by its id. */
export function studyRooms({
  campus,
  layouts,
}: Pick<NpcWorldInfo, 'campus' | 'layouts'>): Map<string, StudyRoom> {
  const kinds = new Map(
    layouts.flatMap((l) =>
      l.floors.flatMap((f) => f.rooms.map((r) => [r.spaceId, r.kind] as const)),
    ),
  );
  const furniture = campusFurniture(campus, layouts);
  const tablets = new Set(
    furniture.filter((f) => f.model === 'chair_tablet').map((f) => f.spaceId),
  );
  // There only the teacher's chair has an arm.
  for (const f of furniture)
    if (f.model === 'desk_closed') tablets.delete(f.spaceId);
  const rooms = new Map<string, StudyRoom>();
  const roomOf = (spaceId: string | undefined) => {
    const kind = spaceId && kinds.get(spaceId);
    if (kind !== 'classroom' && kind !== 'lab' && kind !== 'library')
      return undefined;
    let room = rooms.get(spaceId!);
    if (!room) rooms.set(spaceId!, (room = { seats: [], board: [] }));
    return room;
  };
  for (const { kind, spaceId, position, yaw } of campusFixtures(
    campus,
    layouts,
  )) {
    if (kind !== 'seat' && kind !== 'pc' && kind !== 'lectern') continue;
    const room = roomOf(spaceId);
    if (!room) continue;
    const seat: Seat = { position, yaw };
    if (kind === 'lectern') room.lectern = beside(seat, -BEHIND_LECTERN, 0);
    else {
      seat.desk =
        kind === 'pc'
          ? 'pc'
          : kinds.get(spaceId!) === 'library'
            ? 'table'
            : tablets.has(spaceId!)
              ? 'tablet'
              : 'desk';
      room.seats.push(seat);
    }
  }
  for (const { model, spaceId, position, yaw } of furniture) {
    if (model !== 'whiteboard') continue;
    const room = roomOf(spaceId);
    if (!room) continue;
    // The plan hangs a board at its own height; people stand on the floor.
    const wall: Seat = { position, yaw };
    room.board = [-HALF_BOARD, HALF_BOARD].map((side) =>
      beside(wall, BEFORE_BOARD, side, Math.PI),
    );
    room.front = beside(wall, AHEAD_OF_BOARD, 0);
  }
  return rooms;
}

/** Nobody sits down on a chair before the last one had this long to get up (minutes). */
const CHANGE_OVER = 10;
/** On Lahore time a minute is long: the next lesson begins eight minutes after the last. */
export const CHANGE_OVER_REAL = 6;

/** Which chair of a room is whose, and when. */
export class Chairs {
  private readonly booked = new Map<Seat, [from: number, until: number][]>();

  constructor(
    private readonly seatsOf: (spaceId: string) => readonly Seat[],
    /** Can one walk to this chair and back? Asked only for chairs somebody wants. */
    private readonly usable: (spaceId: string, chair: Vec3) => boolean,
    private readonly changeOver = CHANGE_OVER,
  ) {}

  /** The free chair somebody likes most (lowest `taste`) for this time, or none. */
  take(
    spaceId: string,
    from: number,
    until: number,
    taste: (chair: Seat) => number,
  ): Seat | undefined {
    const free = this.seatsOf(spaceId)
      .filter((chair) =>
        (this.booked.get(chair) ?? []).every(
          ([a, b]) =>
            from >= b + this.changeOver || until <= a - this.changeOver,
        ),
      )
      .map((chair) => ({ chair, wish: taste(chair) }))
      .sort((a, b) => a.wish - b.wish);
    const found = free.find((x) => this.usable(spaceId, x.chair.position));
    if (!found) return undefined;
    const times = this.booked.get(found.chair) ?? [];
    times.push([from, until]);
    this.booked.set(found.chair, times);
    return found.chair;
  }
}

/** A class has about this many students; fewer than that join another one. */
export const CLASS_SIZE = 11,
  SMALL_CLASS = 6;

/**
 * Splits groups of students into classes: `count` classes per group, dealt out like
 * cards, so that they are of the same size.
 * @example dealt(['a', 'b', 'c'], 2); // [['a', 'c'], ['b']]
 */
export function dealt<T>(people: readonly T[], count: number): T[][] {
  const hands: T[][] = Array.from({ length: Math.max(1, count) }, () => []);
  people.forEach((p, i) => hands[i % hands.length]!.push(p));
  return hands.filter((h) => h.length);
}
