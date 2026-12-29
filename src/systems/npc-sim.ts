import type { Crowd, CrowdAgent, NavMeshQuery } from 'recast-navigation';
import { cafeFloor } from './npc-cafe';
import type { CafeFloor } from './npc-cafe';
import { prayerPlaces } from './npc-prayer';
import type { PrayerPlace } from './npc-prayer';
import { studyRooms } from './npc-rooms';
import { pointInPolygon } from './campus-geometry';
import { Doors } from './npc-doors';
import { entryGates, hash, lunchSpots, planDaySteps, WALK_SPEED } from './npc';
import { atOnce } from './slices';
import type { Activity, NpcDay, NpcWorldInfo, Vec3 } from './npc';

// M9 NPC simulation. The nearest NPCs (≤ ACTIVE_CAP) are DetourCrowd agents
// with collision avoidance; the rest are simulated abstractly along the same
// navmesh paths (location + progress), materialising when the player is near.

export const ACTIVE_CAP = 60;
export const ACTIVE_RADIUS = 90;
export { WALK_SPEED };
/** Counter service per person, in game minutes (two staff, a quick order). */
/** The mesh lies at most this far above the floor people sit or stand on (m). */
const FLOOR_GAP = 0.15;
const SERVICE_MINUTES = 0.5; // half a minute on Lahore time as well
/**
 * In the cafe food has to be warmed and paid for. The staff take their time while
 * hardly anyone waits and hurry when the line grows, so at lunch there always is a
 * line and it never gets long: [people waiting, minutes for the first of them].
 */
const CAFE_SERVICE = [
  [3, 2.5],
  [6, 1.25],
] as const;
const serviceMinutes = (counter: 'cafe' | 'library', waiting: number) =>
  (counter === 'cafe' && CAFE_SERVICE.find(([most]) => waiting <= most)?.[1]) ||
  SERVICE_MINUTES;
/** After a change of time, who came to the cafe this recently (minutes) stands in its line, */
const JUST_CAME = 10,
  /** but no more than this many. */
  SHORT_LINE = 6;
/** Queues fold into rows of this many people beside the counter. */
const QUEUE_ROW = 8;
const QUEUE_ROW_GAP = 1.2;
const ARRIVE_DISTANCE = 0.8;
const QUEUE_SPACING = 0.9;
const STUCK_SECONDS = 20;
/** Blocked this long in a jam: yield (walk abstractly) for YIELD_SECONDS. */
const BLOCKED_SECONDS = 4;
const YIELD_SECONDS = 3;
const CURFEW = 23 * 60 + 30;
/** Spawning this late (loaded save, time jump): start at the current activity. */
const WARM_START_MINUTES = 15;
/** Aim to be in class this long before it starts (doors, stairs, crowds), on a fast day and on Lahore time. */
const EARLY_MINUTES = 25,
  EARLY_REAL = 5;
/** A walk across the campus crosses more polygons than the default 256. */
const MAX_PATH = 1024;
/** Brisk walk (m/s) of someone who would otherwise be late for class. */
const HURRY_SPEED = 1.8;
/** Hurry when the walk would end less than this before the start (minutes). */
const HURRY_MARGIN = 12,
  HURRY_REAL = 2;
/** Nobody strolls to a lesson that begins within this time of getting there (minutes). */
const BELL_HURRY = 0.6;
/** Who would come after the bell runs (m/s), but not over the last metres to the chair. */
const RUN_SPEED = 3.15,
  RUN_ENDS = 7;
/** Rain: most run for the next roof (m/s), one after the other within this time (s). */
const RAIN_SPEED = 3.05,
  RAIN_RUNS = 0.8,
  RAIN_SEEN = [0.4, 6] as const,
  /** When it stops they wait a little to see whether it is over (s). */
  DRY_SEEN = [5, 35] as const;
/** Friends who go the same way within this time leave together (s, and at most minutes) … */
const TOGETHER = 70,
  TOGETHER_MOST = 3,
  /** … when they are this near and so are the places they go to (m); so many with one. */
  TOGETHER_NEAR = 7,
  TOGETHER_GOAL = 9,
  /** Another place on the same way will do too: they part where the ways do. */
  SAME_WAY = 32,
  FLOOR_APART = 9,
  MATES = 2;
/** Side by side: a hand's breadth between the shoulders; one behind the other in a narrow place (m). */
const BESIDE = 0.76,
  BEHIND = 0.95;
/** They walk together from this near on, and lose each other beyond that (m). */
const JOIN = 2.4,
  LOSE = 3.4,
  /** Everybody goes alone to the own chair from here on (m). */
  PART = 5;
/** Whoever is ahead waits for friends so far behind (m). */
const WAITS = [1.5, 14] as const,
  /** Who comes no metre further for this long lets go of the friend's side (s). */
  HELD_UP = 2.4,
  /** Whoever comes along from a circle of friends needs this long for the goodbye (s). */
  GOODBYE = 9,
  /** A friend who is ahead lets the other one come up from here on (m). */
  AHEAD = 0.5,
  /** … and nearly stops when they are further than this. */
  WAITS_LONG = 4;
/** Turning while walking (rad/s). */
const TURN = 6.5;
/** Somebody who stands is pushed this far at most before stepping back (m). */
const DRIFT = 0.1;
/** Queue places are closer together than ARRIVE_DISTANCE allows for. */
const QUEUE_ARRIVE_DISTANCE = 0.25;
/** Whoever is next is served from here on, still stepping up. */
const FRONT_ARRIVE_DISTANCE = 0.5;
/** So are the chairs of a table: walk up to the chair, then sit down on it. */
const SEAT_ARRIVE_DISTANCE = 0.35;
/** Nobody sits down further than this from the chair (m). */
const ON_SEAT = 0.05;
/** Standing up before the first step, and then moving from the chair to the way (s). */
const RISE_SECONDS = 1.05,
  STEP_OFF_SECONDS = 0.5;
/** A chair further than this from walkable floor is left alone (m). */
const CHAIR_OFF_FLOOR = 0.12;
/** The crowd is sent along the planned route in stretches of this length (m):
 * it can only search a little per frame, so a far target would leave everybody waiting. */
const STRETCH = 18;
/** The next stretch begins this far before the end of the last one, so nobody slows down. */
const STRETCH_LEFT = 6;
/** For less than this one does not walk to a prayer any more (minutes). */
const SHORT_PRAYER = 4;
/** A mat with the player this near to where one stands on it is taken (m) … */
const MAT_TAKEN = 0.6,
  /** … which someone on the way there sees from here. */
  MAT_SEEN = 4;
/** A corner between two tables is passed this closely (m). */
const TURN_LEFT = 0.55;
const HALF_EXTENTS = { x: 2, y: 1.5, z: 2 };
// Targets snap within the same floor only: a wider vertical search can land on
// furniture tops (walkable islands on counters and tables).
const SNAP_EXTENTS = { x: 2, y: 0.4, z: 2 };
// Straight above or below someone on the way: abstract walking only knows the
// height at the corners of a path, so a raised floor between them is missed.
const COLUMN_EXTENTS = { x: 0.3, y: 1.2, z: 0.3 };

type Status = 'off' | 'travel' | 'queue' | 'dwell' | 'gone';

export interface NpcState {
  day: NpcDay;
  status: Status;
  index: number;
  position: Vec3;
  /** Current leg target and abstract path along the navmesh. */
  target: Vec3;
  path: Vec3[];
  pathIndex: number;
  agent?: CrowdAgent;
  /** End of the stretch of the path the agent is walking now. */
  aim?: Vec3;
  /** Points of the path not to cut (gaps between tables); is the aim one of them? */
  corners: Vec3[];
  turning: boolean;
  /** Facing (radians) and speed for rendering/animation. */
  heading: number;
  speed: number;
  queue?: { counter: 'cafe' | 'library'; slotTarget: Vec3 };
  servedAt?: number;
  /** When to set off for the next activity (set on arrival). */
  departAt: number;
  /** How fast this person walks compared with others, once they are drawn. */
  brisk?: number;
  /** Walking speed now, when the leg is due, and path length per straight metre. */
  pace: number;
  dueAt?: number;
  detour: number;
  /** Where the NPC was when it last made real progress (stuck detection). */
  anchor: Vec3;
  noProgress: number;
  /** Not re-activated before this time (yielding out of a crowd jam). */
  yieldUntil: number;
  /** Seconds without moving, across yields (true stuck detection). */
  stalled: number;
  /** Placed off the navmesh (a street-side shop): never a crowd agent. */
  offMesh: boolean;
  /** Walks with this one, on the right (1) or left (-1) of them. */
  lead?: NpcState | undefined;
  side: 1 | -1;
  /** Really beside them now, and not on the way alone. */
  beside: boolean;
  /** Is there room beside the other one? Looked at again at this time. */
  wide: boolean;
  lookAt: number;
  /** Friends are behind: slower until then. */
  waitsUntil: number;
  /** Looks again at that time who of the two is ahead. */
  asksAt: number;
  /** They are far behind: nearly stands. */
  waitsLong?: boolean;
  /** Comes earlier than planned, with a friend (minutes). */
  comes?: number;
  /** Runs for a lesson. */
  rush: boolean;
  /** Knows that it rains (or no longer does); notices the change at that time. */
  wet: boolean;
  noticesAt?: number | undefined;
  /** Under the open sky, as of the last look. */
  open: boolean;
  skyAt: number;
  /** Was kept waiting until now (`NpcSim.waiting`). */
  held?: boolean;
  /** Just got up from here: when that is done, `elapsed` of the simulation. */
  rising?: { from: Vec3; until: number } | undefined;
  arrivals: { kind: Activity['kind']; spaceId?: string; at: number }[];
}

export interface Counter {
  position: Vec3;
  /** Unit direction (x, z) the queue extends along. */
  direction: [number, number];
}

const dist2 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const v3 = (p: { x: number; y: number; z: number }): Vec3 => [p.x, p.y, p.z];
const pathLength = (path: Vec3[]) =>
  path.reduce((sum, p, i) => {
    const q = path[i - 1] ?? p;
    return sum + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  }, 0);
const xyz = (p: Vec3) => ({ x: p[0], y: p[1], z: p[2] });

/** Do they go to a lesson with a bell (Lahore time)? */
const plansBell = (npc: NpcState) =>
  npc.day.activities[npc.index]?.bell !== undefined;

/** How far along a way somebody is who walks on or beside it (m). */
export function wayAlong(path: readonly Vec3[], [x, y, z]: Vec3): number {
  let best = Infinity,
    found = 0,
    done = 0;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1]!,
      b = path[i]!;
    const dx = b[0] - a[0],
      dz = b[2] - a[2];
    const long = Math.hypot(dx, dz);
    const t = long
      ? Math.min(
          1,
          Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / long ** 2),
        )
      : 0;
    // Another floor is far away, even right above.
    const away =
      Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z) +
      3 * Math.abs(a[1] + (b[1] - a[1]) * t - y);
    if (away < best) {
      best = away;
      found = done + long * t;
    }
    done += long;
  }
  return found;
}

export class NpcSim {
  npcs: NpcState[] = [];
  day = -1;
  elapsed = 0;
  /** These wait instead of following their plan: where they are, or at the place given. */
  waiting: ReadonlyMap<string, Vec3 | undefined> = new Map();
  readonly stats = { stuck: 0, pathFailures: 0, maxActive: 0, yields: 0 };
  private readonly queues = new Map<'cafe' | 'library', string[]>();
  /** Length of the way between two places (m); Infinity where there is none. */
  private readonly walks = new Map<string, number>();
  private readonly pavedAt = new Map<string, boolean>();
  private observerAgent?: CrowdAgent;
  private cafe?: CafeFloor | undefined;
  /** The queue already begins at the cafe's own counter. */
  private counted = false;
  private mats?: PrayerPlace[];
  private rooms?: NonNullable<NpcWorldInfo['rooms']>;
  private readonly doors: Doors;
  /** Clock at the last update, to notice when the time is changed. */
  private lastMinutes?: number;
  /** Where the player is. */
  private observer?: Vec3;

  constructor(
    private readonly query: NavMeshQuery,
    private readonly crowd: Crowd,
    private readonly info: NpcWorldInfo,
    private counters: Partial<Record<'cafe' | 'library', Counter>>,
    private readonly options = {
      activeCap: ACTIVE_CAP,
      activeRadius: ACTIVE_RADIUS,
    },
  ) {
    this.doors = new Doors(info.layouts);
  }

  /** Does somebody who stands here stand in a door? */
  readonly inDoor = (at: Vec3): boolean => this.doors.at(at) !== undefined;

  /**
   * The F-Block cafe with the chairs that have a way from the gate to them and
   * back: nobody may be left sitting.
   */
  private findCafe(): CafeFloor | undefined {
    const gate = entryGates(this.info.campus)[0]?.position;
    const counter =
      this.counters.cafe && this.snap(this.counters.cafe.position);
    const both = (a: Vec3, b: Vec3) =>
      Boolean(this.findPath(a, b) && this.findPath(b, a));
    // Everybody comes past the counter, so the way to it is only checked once.
    if (!gate || !counter || !both(this.snap(gate), counter)) return undefined;
    return cafeFloor(this.info, (chair) => {
      const floor = this.snap(chair);
      return dist2(floor, chair) < CHAIR_OFF_FLOOR && both(counter, floor);
    });
  }

  /** The prayer places whose mats have a way from the gate to them and back. */
  private findMats(): PrayerPlace[] {
    const gate = entryGates(this.info.campus)[0]?.position;
    if (!gate) return [];
    // One long way per place; from its first mat to the others it is not far.
    let known: Vec3 | undefined;
    return prayerPlaces(this.info, (feet) => {
      const floor = this.snap(feet);
      if (dist2(floor, feet) > CHAIR_OFF_FLOOR) return false;
      const close =
        known &&
        Math.abs(known[1] - floor[1]) < 0.5 &&
        dist2(known, floor) < 20;
      const from = close ? known! : this.snap(gate);
      if (!this.findPath(from, floor) || !this.findPath(floor, from))
        return false;
      known = floor;
      return true;
    });
  }

  /** The desks and computers, and which of them have a way from the door and back. */
  private findRooms(): NonNullable<NpcWorldInfo['rooms']> {
    const anchors = new Map(
      this.info.layouts.flatMap((l) =>
        l.floors.flatMap((f) =>
          f.rooms.map((r) => [r.spaceId, r.anchor as Vec3] as const),
        ),
      ),
    );
    const known = new Map<string, boolean>();
    const check = (spaceId: string, place: Vec3) => {
      const floor = this.snap(place);
      const anchor = anchors.get(spaceId);
      if (!anchor || dist2(floor, place) > CHAIR_OFF_FLOOR) return false;
      const middle = this.snap(anchor);
      return Boolean(
        this.findPath(middle, floor) && this.findPath(floor, middle),
      );
    };
    return {
      of: studyRooms(this.info),
      usable: (spaceId, place) => {
        const key = place.join();
        let yes = known.get(key);
        if (yes === undefined) known.set(key, (yes = check(spaceId, place)));
        return yes;
      },
    };
  }

  /** Real seconds in one game minute: 1 on a fast day, 60 on Lahore time. */
  private minute = 1;
  private raining = false;

  /** Switch between the fast day and Lahore time; everybody is placed anew. */
  setMinute(seconds: number) {
    if (seconds === this.minute) return;
    this.minute = seconds;
    this.day = -1;
  }
  private get walkPerMinute() {
    return WALK_SPEED * this.minute;
  }
  private get real() {
    return this.minute > 10;
  }

  /**
   * The first plan of a day needs some 2,000 ways across the campus: seconds of work.
   * This finds them in small steps beforehand, and plans the day `now` tells.
   */
  *prepare(
    now: () => { day: number; minuteSeconds: number },
  ): Generator<undefined, void> {
    const gate = entryGates(this.info.campus)[0]?.position;
    for (const spot of gate ? lunchSpots(this.info.campus) : []) {
      if (Number.isFinite(this.travel(gate!, spot))) this.travel(spot, gate!);
      yield;
      this.paved(spot);
      yield;
    }
    this.cafe ??= this.findCafe();
    yield;
    this.mats ??= this.findMats();
    yield;
    const { day, minuteSeconds } = now();
    this.setMinute(minuteSeconds);
    if (day !== this.day) yield* this.daySteps(day);
  }

  /** Start a new day's plans (also called at midnight). */
  setDay(day: number) {
    atOnce(this.daySteps(day));
  }

  private *daySteps(day: number): Generator<undefined, void> {
    for (const npc of this.npcs) this.deactivate(npc);
    this.day = day;
    this.lastMinutes = undefined;
    this.queues.clear();
    if (!this.counted) {
      this.cafe ??= this.findCafe();
      if (this.cafe) {
        this.counted = true;
        // The counter does not stand in the middle of the room.
        const { position, yaw } = this.cafe.counter;
        const cafe: Counter = {
          position,
          direction: [-Math.sin(yaw), -Math.cos(yaw)],
        };
        this.counters = { ...this.counters, cafe };
      }
    }
    this.mats ??= this.findMats();
    this.rooms ??= this.findRooms();
    const plans = yield* planDaySteps(
      {
        ...this.info,
        travel: this.travel,
        paved: this.paved,
        minute: this.minute,
        cafe: this.cafe,
        rooms: this.rooms,
        prayerPlaces: this.mats,
        inDoor: this.inDoor,
      },
      day,
    );
    this.npcs = plans.map((plan) => ({
      day: plan,
      status: 'off',
      index: -1,
      position: plan.spawn,
      target: plan.spawn,
      path: [],
      pathIndex: 0,
      corners: [],
      turning: false,
      heading: 0,
      speed: 0,
      anchor: plan.spawn,
      noProgress: 0,
      yieldUntil: 0,
      departAt: 0,
      pace: WALK_SPEED,
      detour: 1,
      stalled: 0,
      offMesh: false,
      side: 1,
      beside: false,
      wide: false,
      lookAt: 0,
      waitsUntil: 0,
      asksAt: 0,
      rush: false,
      wet: this.raining,
      open: false,
      skyAt: 0,
      arrivals: [],
    }));
  }

  get present() {
    return this.npcs.filter((n) => n.status !== 'off' && n.status !== 'gone');
  }
  get active() {
    return this.npcs.filter((n) => n.agent);
  }

  /** Snap a point onto the navmesh. */
  private snap(p: Vec3): Vec3 {
    const r = this.query.findClosestPoint(xyz(p), {
      halfExtents: SNAP_EXTENTS,
    });
    return r.success ? v3(r.point) : p;
  }

  /** The way on foot between two places, for games that send the player there. */
  readonly route = (from: Vec3, to: Vec3): Vec3[] | undefined =>
    this.findPath(this.snap(from), this.snap(to));

  /** Navmesh path between two points, or undefined if the target is cut off. */
  private findPath(from: Vec3, to: Vec3): Vec3[] | undefined {
    const result = this.query.computePath(xyz(from), xyz(to), {
      halfExtents: HALF_EXTENTS,
      maxPathPolys: MAX_PATH,
      maxStraightPathPoints: MAX_PATH,
    });
    const end = result.path?.at(-1);
    return result.success && end && dist2(v3(end), to) <= 1.5
      ? result.path.map(v3)
      : undefined;
  }

  /** Walking time between two places (rooms, gates), remembered per pair. */
  private readonly travel = (from: Vec3, to: Vec3): number => {
    const key = `${from.join()}|${to.join()}`;
    let metres = this.walks.get(key);
    if (metres === undefined) {
      const path = this.findPath(this.snap(from), this.snap(to));
      metres = path ? pathLength(path) : Infinity;
      this.walks.set(key, metres);
    }
    return metres / this.walkPerMinute;
  };

  /** Is this spot on a path or terrace? Remembered as well. */
  private readonly paved = (at: Vec3): boolean => {
    const key = at.join();
    let paved = this.pavedAt.get(key);
    if (paved === undefined) {
      paved = this.info.paved?.(at) ?? false;
      this.pavedAt.set(key, paved);
    }
    return paved;
  };

  private startLeg(npc: NpcState, target: Vec3) {
    npc.target = npc.offMesh ? target : this.snap(target);
    npc.anchor = npc.position;
    npc.noProgress = 0;
    npc.stalled = 0;
    npc.pathIndex = 0;
    npc.corners = [];
    npc.status = 'travel';
    if (dist2(npc.position, npc.target) < ARRIVE_DISTANCE) {
      // Already there (a post or counter at the spawn point): nothing to path.
      npc.path = [npc.target];
      if (npc.agent) this.nextStretch(npc);
      return;
    }
    const path = this.findRoute(npc);
    if (!path) this.stats.pathFailures += 1;
    npc.path = path ?? [npc.position, npc.target];
    npc.detour =
      pathLength(npc.path) / Math.max(1, dist2(npc.position, npc.target));
    npc.pathIndex = 0;
    npc.status = 'travel';
    if (npc.agent) this.nextStretch(npc);
  }

  /** The path to the target, round the tables of the cafe instead of through them. */
  private findRoute(npc: NpcState): Vec3[] | undefined {
    const stops = this.cafe?.stops(npc.position, npc.target) ?? [];
    const path: Vec3[] = [];
    let at = npc.position;
    for (const stop of [...stops.map((p) => this.snap(p)), npc.target]) {
      const part = this.findPath(at, stop);
      if (!part) {
        npc.corners = [];
        return stops.length
          ? this.findPath(npc.position, npc.target)
          : undefined;
      }
      path.push(...part);
      at = part.at(-1)!;
      if (stop !== npc.target) npc.corners.push(at);
    }
    return path;
  }

  /** Send the agent on to a point STRETCH metres further along its path, or to the next corner. */
  private nextStretch(npc: NpcState) {
    let from = npc.position,
      left = STRETCH;
    npc.turning = false;
    while (npc.pathIndex < npc.path.length) {
      const next = npc.path[npc.pathIndex]!;
      const d = Math.hypot(
        next[0] - from[0],
        next[1] - from[1],
        next[2] - from[2],
      );
      if (d > left) {
        const k = left / d;
        npc.aim = [
          from[0] + (next[0] - from[0]) * k,
          from[1] + (next[1] - from[1]) * k,
          from[2] + (next[2] - from[2]) * k,
        ];
        npc.agent!.requestMoveTarget(xyz(npc.aim));
        return;
      }
      left -= d;
      from = next;
      npc.pathIndex += 1;
      if (npc.corners.includes(next)) {
        npc.turning = true;
        npc.aim = next;
        npc.agent!.requestMoveTarget(xyz(next));
        return;
      }
    }
    npc.aim = undefined;
    npc.agent!.requestMoveTarget(xyz(npc.target));
  }

  /** What someone does at this point of the day, under a roof when it rains. */
  private activity(npc: NpcState, index = npc.index): Activity | undefined {
    const a = npc.day.activities[index];
    if (!a?.dry || !npc.wet) return a;
    // Nobody looks the way of a mat or chair that is out in the rain.
    return { ...a, yaw: undefined, ...a.dry };
  }

  /**
   * Rain sends everybody under the open sky to a room, and lets them out again
   * afterwards: not all in one moment, but as they notice it.
   */
  setRain(raining: boolean) {
    if (raining === this.raining) return;
    this.raining = raining;
    const [least, most] = raining ? RAIN_SEEN : DRY_SEEN;
    for (const npc of this.npcs) {
      const own = (hash(`rain:${npc.day.id}`) % 1000) / 1000;
      if (npc.agent)
        npc.noticesAt = this.elapsed + least + own * (most - least);
      else this.noticeRain(npc);
    }
  }

  private noticeRain(npc: NpcState) {
    npc.noticesAt = undefined;
    if (npc.wet === this.raining) return;
    npc.wet = this.raining;
    if ((npc.status !== 'dwell' && npc.status !== 'travel') || npc.queue)
      return;
    const minutes = this.lastMinutes ?? -Infinity;
    const { activities } = npc.day;
    const now = activities[npc.index];
    if (now?.dry) {
      // For the last minute of a prayer nobody walks out to the mats.
      if (now.prayer && !npc.wet && this.missed(npc, now, minutes))
        this.nextActivity(npc, minutes);
      else this.startLeg(npc, this.activity(npc)!.position);
    } else if (npc.status === 'dwell' && activities[npc.index + 1]?.dry)
      // The way to what comes next is another one now.
      this.planDeparture(npc, minutes);
  }

  /** Under the open sky? Looked at twice a second. */
  private underSky(npc: NpcState): boolean {
    if (this.elapsed >= npc.skyAt) {
      npc.skyAt = this.elapsed + 0.5;
      const [x, y, z] = npc.position;
      npc.open =
        y < 0.9 &&
        !this.info.campus.buildings.some(
          (b) => b.footprint && pointInPolygon([x, z], b.footprint),
        );
    }
    return npc.open;
  }

  // ---- friends who walk together ----

  /** Whoever is near and goes to the same place about now comes along. */
  private gather(npc: NpcState, minutes: number) {
    if (npc.day.archetype !== 'student' || npc.lead || npc.offMesh) return;
    const soon = Math.min(TOGETHER / this.minute, TOGETHER_MOST);
    let mates = 0;
    for (const other of this.npcs) {
      if (mates >= MATES) return;
      if (
        other === npc ||
        other.lead ||
        other.offMesh ||
        other.held ||
        other.day.archetype !== 'student' ||
        // Men walk with men, women with women.
        other.day.body !== npc.day.body
      )
        continue;
      const comes = other.status === 'off';
      if (!comes && other.status !== 'dwell') continue;
      const at = comes ? other.day.spawnAt : other.departAt;
      if (at < minutes || at - minutes > soon) continue;
      const now = other.day.activities[other.index];
      const next = this.activity(other, other.index + 1);
      // Nobody is called away from a prayer, or hurried to one.
      if (!next || now?.prayer || next.prayer || next.queue) continue;
      // Who only goes over to another circle of friends goes alone.
      if (now?.kind === 'lunch' && next.kind === 'lunch') continue;
      if (
        Math.abs(other.position[1] - npc.position[1]) > 1 ||
        dist2(other.position, npc.position) > TOGETHER_NEAR ||
        !this.sameWay(npc, next.position)
      )
        continue;
      other.lead = npc;
      other.side = mates ? -1 : 1;
      mates += 1;
      // Among friends there is time to say goodbye to those who stay.
      const byes = !comes && now?.kind !== 'class' ? GOODBYE : 0;
      if (byes) {
        npc.waitsUntil = this.elapsed + byes;
        npc.waitsLong = true;
      }
      const joins = Math.min(at, minutes + (byes + 0.5 * mates) / this.minute);
      if (comes) other.comes = joins;
      else other.departAt = joins;
    }
  }

  /** How far apart two places are, stairs counted (m). */
  private apart(a: Vec3, b: Vec3): number {
    const floors = Math.abs(a[1] - b[1]) > 1 ? FLOOR_APART : 0;
    return dist2(a, b) + floors;
  }

  /** Does this one walk most of the way to there? */
  private sameWay(npc: NpcState, to: Vec3): boolean {
    const apart = this.apart(npc.target, to);
    if (apart <= TOGETHER_GOAL) return true;
    return (
      apart <= SAME_WAY &&
      Math.min(dist2(npc.position, npc.target), dist2(npc.position, to)) >
        apart + 2 * PART
    );
  }

  /** Has the way of these two come to where it parts? */
  private waysPart(npc: NpcState, lead: NpcState): boolean {
    const apart = this.apart(lead.target, npc.target);
    if (apart <= TOGETHER_GOAL + 3) return false;
    return (
      apart > SAME_WAY + 3 ||
      Math.min(
        dist2(lead.position, lead.target),
        dist2(npc.position, npc.target),
      ) <
        apart + PART
    );
  }

  /** Is there floor beside this one, and no wall in between? */
  private roomBeside(lead: NpcState, side: 1 | -1): boolean {
    const [x, y, z] = lead.position;
    const from = this.query.findClosestPoint(
      { x, y, z },
      { halfExtents: COLUMN_EXTENTS },
    );
    if (!from.success) return false;
    const rx = Math.cos(lead.heading) * side,
      rz = -Math.sin(lead.heading) * side;
    // A little ahead, so that they fall in line before the door and not in it.
    const fx = -Math.sin(lead.heading) * 0.9,
      fz = -Math.cos(lead.heading) * 0.9;
    const hit = this.query.raycast(from.polyRef, from.point, {
      x: x + rx * (BESIDE + 0.1) + fx,
      y,
      z: z + rz * (BESIDE + 0.1) + fz,
    });
    return hit.success && hit.t >= 1;
  }

  /** Keeps to the side of a friend. False: walks alone now. */
  private keepsCompany(npc: NpcState): boolean {
    const { lead, agent } = npc;
    if (!lead || !agent) return false;
    const d = dist2(lead.position, npc.position);
    const left = dist2(npc.position, npc.target);
    if (
      (lead.status !== 'travel' && lead.status !== 'dwell') ||
      this.waysPart(npc, lead)
    )
      npc.lead = undefined;
    const goes =
      npc.lead &&
      lead.agent &&
      lead.status === 'travel' &&
      !lead.rising &&
      Math.abs(lead.position[1] - npc.position[1]) < 0.8 &&
      left > PART &&
      dist2(lead.position, lead.target) > PART - 1;
    if (
      !goes ||
      d > (npc.beside ? LOSE : JOIN) ||
      lead.speed < 0.3 ||
      npc.stalled > HELD_UP
    ) {
      if (!npc.beside) return false;
      npc.beside = false;
      npc.lookAt = this.elapsed + 1.5;
      agent.maxSpeed = npc.pace;
      this.startLeg(npc, npc.target);
      return false;
    }
    if (!npc.beside) {
      if (this.elapsed < npc.lookAt) return false;
      npc.beside = true;
      npc.lookAt = 0;
    }
    if (this.elapsed >= npc.lookAt) {
      npc.lookAt = this.elapsed + 0.25;
      npc.wide = this.roomBeside(lead, npc.side);
    }
    const sin = Math.sin(lead.heading),
      cos = Math.cos(lead.heading);
    const right = npc.wide ? BESIDE * npc.side : 0,
      back = npc.wide ? 0 : BEHIND * (npc.side > 0 ? 1 : 2);
    const x = lead.position[0] + cos * right + sin * back,
      z = lead.position[2] - sin * right + cos * back;
    const v = lead.agent!.velocity();
    let vx = v.x + (x - npc.position[0]) * 1.8,
      vz = v.z + (z - npc.position[2]) * 1.8;
    // Not faster than a brisk walk, and never backwards.
    const most = Math.max(1.75, lead.pace * 1.35);
    const speed = Math.hypot(vx, vz);
    if (speed > most) {
      vx *= most / speed;
      vz *= most / speed;
    }
    if (-sin * vx - cos * vz < 0.15) {
      vx = -sin * 0.35;
      vz = -cos * 0.35;
    }
    agent.maxSpeed = most;
    agent.requestMoveVelocity({ x: vx, y: 0, z: vz });
    return true;
  }

  /** Turns while walking, not faster than a person can. */
  private turn(npc: NpcState, yaw: number, dt: number) {
    const diff = Math.atan2(
      Math.sin(yaw - npc.heading),
      Math.cos(yaw - npc.heading),
    );
    const most = TURN * dt;
    npc.heading += Math.min(Math.max(diff * Math.min(1, dt * 12), -most), most);
  }

  /** The crowd pushes the agent of somebody who stands; they stand where they stand. */
  private standsFast(npc: NpcState) {
    if (!npc.agent) return;
    const p = npc.agent.position();
    if (Math.hypot(p.x - npc.position[0], p.z - npc.position[2]) > DRIFT)
      npc.agent.teleport(xyz(npc.position));
  }

  /** First stop of an activity: the end of the queue, or the place itself. */
  private entry(activity: Activity): Vec3 {
    const { queue } = activity;
    return queue && this.counters[queue]
      ? this.slot(queue, this.queues.get(queue)?.length ?? 0)
      : activity.position;
  }

  /** Does the player stand on the mat of this prayer? */
  private taken(prayer: Activity) {
    const at = this.observer;
    return (
      at !== undefined &&
      prayer.prayer !== undefined &&
      !(prayer.dry && this.raining) &&
      Math.abs(at[1] - prayer.position[1]) < 1 &&
      dist2(at, prayer.position) < MAT_TAKEN
    );
  }

  /** Is the mat taken, or the prayer over, or nearly, by the time one gets there? */
  private missed(npc: NpcState, prayer: Activity, minutes: number) {
    if (this.taken(prayer)) return true;
    const path = this.findPath(npc.position, this.snap(prayer.position));
    return (
      path !== undefined &&
      minutes + pathLength(path) / this.walkPerMinute >
        prayer.until - SHORT_PRAYER
    );
  }

  /** Leave when the activity ends, or sooner if the walk to class needs it. */
  private planDeparture(npc: NpcState, minutes = -Infinity) {
    const activity = this.activity(npc)!;
    let next = this.activity(npc, npc.index + 1);
    if (next?.kind === 'prayer' && this.missed(npc, next, minutes))
      next = this.activity(npc, npc.index + 2);
    npc.departAt = activity.until;
    if (
      npc.offMesh ||
      activity.kind === 'prayer' ||
      // A teacher who only walks over to the board does not set off early.
      (activity.post && next?.post) ||
      (next?.kind !== 'class' && next?.kind !== 'prayer')
    )
      return;
    const path = this.findPath(npc.position, this.snap(next.position));
    if (path && next.kind === 'prayer')
      // Not sooner either: the gate on the way opens shortly before.
      npc.departAt = next.from - pathLength(path) / this.walkPerMinute;
    else if (path)
      npc.departAt = Math.min(
        activity.until,
        next.from -
          pathLength(path) / this.walkPerMinute -
          (this.real ? EARLY_REAL : EARLY_MINUTES),
      );
  }

  private nextActivity(npc: NpcState, minutes: number) {
    npc.rising =
      npc.agent && this.sitting(npc)
        ? { from: npc.position, until: this.elapsed + RISE_SECONDS }
        : undefined;
    npc.index += 1;
    let activity = this.activity(npc);
    if (activity?.kind === 'prayer' && this.missed(npc, activity, minutes)) {
      npc.index += 1;
      activity = this.activity(npc);
    }
    // Someone off the navmesh closes up rather than walking through walls.
    if (!activity || (npc.offMesh && activity.kind === 'leave')) {
      this.leave(npc);
      return;
    }
    npc.servedAt = undefined;
    // Nobody runs to a prayer; that would also be too early for the gate.
    npc.dueAt =
      activity.kind === 'class' ? (activity.bell ?? activity.from) : undefined;
    npc.rush = false;
    npc.beside = false;
    npc.lookAt = 0;
    this.startLeg(npc, this.entry(activity));
    if (!activity.queue && !activity.prayer) this.gather(npc, minutes);
  }

  private leave(npc: NpcState) {
    this.deactivate(npc);
    npc.status = 'gone';
    npc.speed = 0;
  }

  private slot(counter: 'cafe' | 'library', index: number): Vec3 {
    const c = this.counters[counter]!;
    // Snake back and forth in rows so a long line stays inside the room.
    const row = Math.floor(index / QUEUE_ROW);
    const col = index % QUEUE_ROW;
    const along =
      1 + (row % 2 === 0 ? col : QUEUE_ROW - 1 - col) * QUEUE_SPACING;
    const side = row * QUEUE_ROW_GAP;
    const [du, dv] = c.direction;
    return this.snap([
      c.position[0] + du * along - dv * side,
      c.position[1],
      c.position[2] + dv * along + du * side,
    ]);
  }

  private arrived(npc: NpcState, minutes: number) {
    const activity = this.activity(npc);
    if (!activity) return;
    if (npc.queue) {
      // Reached a queue slot; service happens at the front (see update).
      npc.status = 'queue';
      return;
    }
    npc.arrivals.push({
      kind: activity.kind,
      ...(activity.spaceId ? { spaceId: activity.spaceId } : {}),
      at: minutes,
    });
    if (activity.kind === 'leave') {
      this.leave(npc);
      return;
    }
    if (
      activity.queue &&
      this.counters[activity.queue] &&
      npc.servedAt === undefined
    ) {
      const place = this.joinQueue(npc, activity.queue);
      this.planDeparture(npc, minutes);
      this.startLeg(npc, place);
      return;
    }
    this.planDeparture(npc, minutes);
    npc.lead = undefined;
    npc.rush = false;
    npc.status = 'dwell';
    // The crowd steers round the chair itself, not round where the walk ended.
    if (activity.yaw !== undefined) npc.agent?.teleport(xyz(npc.target));
  }

  /** Stand at the end of a line; returns where that is. */
  private joinQueue(npc: NpcState, counter: 'cafe' | 'library'): Vec3 {
    const line = this.queues.get(counter) ?? [];
    line.push(npc.day.id);
    this.queues.set(counter, line);
    const slotTarget = this.slot(counter, line.length - 1);
    npc.queue = { counter, slotTarget };
    return slotTarget;
  }

  /** The last step onto a chair (or to a post), turning to look the right way. */
  private takePlace(npc: NpcState, dt: number) {
    const activity = this.activity(npc);
    if (activity?.yaw === undefined) return;
    npc.heading = activity.yaw;
    if (npc.offMesh) return;
    const { position } = activity;
    const d = dist2(npc.position, position);
    // The walking mesh is a few centimetres off the floor: too much for hands on a table.
    // More than that is a place planned on flat ground: a terrace stays under their feet.
    const gap = position[1] - npc.position[1];
    const rise = Math.abs(gap) < FLOOR_GAP ? gap : 0;
    if (d < 0.001 && Math.abs(rise) < 0.001) return;
    const k = Math.min(1, (WALK_SPEED * dt) / Math.max(d, Math.abs(rise)));
    npc.position = [
      npc.position[0] + (position[0] - npc.position[0]) * k,
      npc.position[1] + rise * k,
      npc.position[2] + (position[2] - npc.position[2]) * k,
    ];
  }

  /** Step out of the line; everyone behind moves up one slot. */
  private leaveQueue(npc: NpcState) {
    if (!npc.queue) return;
    const { counter } = npc.queue;
    const line = this.queues.get(counter) ?? [];
    const place = line.indexOf(npc.day.id);
    npc.queue = undefined;
    if (place < 0) return;
    line.splice(place, 1);
    line.forEach((id, i) => {
      if (i < place) return;
      const other = this.npcs.find((n) => n.day.id === id);
      if (other?.queue) {
        other.queue.slotTarget = this.slot(counter, i);
        this.startLeg(other, other.queue.slotTarget);
      }
    });
  }

  /** Hurry only while the rest of the way takes longer than the time left. */
  private setPace(npc: NpcState, minutes: number) {
    const left = dist2(npc.position, npc.target) * npc.detour;
    // On a fast day the plans have no room for people who stroll.
    const brisk = this.real ? (npc.brisk ?? 1) : 1;
    const there = minutes + left / (this.walkPerMinute * brisk);
    const bell = plansBell(npc);
    const late =
      npc.dueAt !== undefined &&
      there >
        npc.dueAt - (bell ? BELL_HURRY : this.real ? HURRY_REAL : HURRY_MARGIN);
    if (bell && npc.dueAt !== undefined && there > npc.dueAt) npc.rush = true;
    let speed = late ? HURRY_SPEED : WALK_SPEED;
    if (npc.lead && !npc.beside && npc.lead.status === 'travel')
      this.oneWaits(npc, npc.lead, left);
    if (npc.rush && left > RUN_ENDS) speed = RUN_SPEED;
    else if (
      npc.agent &&
      npc.wet &&
      this.raining &&
      hash(npc.day.id) % 100 < RAIN_RUNS * 100 &&
      npc.day.archetype !== 'guard' &&
      this.underSky(npc)
    )
      speed = RAIN_SPEED;
    // Whoever is ahead waits for the others, who catch up.
    else if (!late && npc.waitsUntil > this.elapsed)
      speed *= npc.waitsLong ? 0.35 : 0.62;
    else if (npc.lead && !npc.beside && npc.lead.status === 'travel')
      speed = Math.max(speed, HURRY_SPEED);
    const pace = speed * brisk;
    if (pace === npc.pace) return;
    npc.pace = pace;
    if (npc.agent && !npc.beside) npc.agent.maxSpeed = pace;
  }

  /** Whoever of two friends is ahead slows down, while there is still a way to go together. */
  private oneWaits(npc: NpcState, lead: NpcState, left: number) {
    if (this.elapsed < npc.asksAt) return;
    npc.asksAt = this.elapsed + 0.25;
    const d = dist2(lead.position, npc.position);
    if (d < AHEAD || d > WAITS[1] || left < PART) return;
    if (dist2(lead.position, lead.target) < PART) return;
    const ahead =
      wayAlong(npc.path, lead.position) >= wayAlong(npc.path, npc.position)
        ? lead
        : npc;
    if (ahead === lead && d < WAITS[0]) return;
    // Not in a door, where others want to pass.
    if (this.inDoor(ahead.position)) return;
    ahead.waitsUntil = this.elapsed + 0.3;
    ahead.waitsLong = d > WAITS_LONG;
  }

  /** Friends who come through a gate together stand side by side in it. */
  private stepBeside(npc: NpcState, lead: NpcState) {
    const [x, y, z] = lead.position;
    const sin = Math.sin(lead.heading) * BESIDE * npc.side,
      cos = Math.cos(lead.heading) * BESIDE * npc.side;
    const at = this.snap([x + cos, y, z - sin]);
    if (dist2(at, lead.position) > 0.5) npc.position = at;
  }

  /** Advance along the abstract path at walking speed. */
  private walkAbstract(npc: NpcState, dt: number) {
    let budget = npc.pace * dt;
    while (budget > 0 && npc.pathIndex < npc.path.length) {
      const next = npc.path[npc.pathIndex]!;
      const d = Math.hypot(
        next[0] - npc.position[0],
        next[1] - npc.position[1],
        next[2] - npc.position[2],
      );
      if (d <= budget) {
        npc.position = next;
        npc.pathIndex += 1;
        budget -= d;
      } else {
        const k = budget / d;
        this.turn(
          npc,
          Math.atan2(
            -(next[0] - npc.position[0]),
            -(next[2] - npc.position[2]),
          ),
          dt,
        );
        npc.position = [
          npc.position[0] + (next[0] - npc.position[0]) * k,
          npc.position[1] + (next[1] - npc.position[1]) * k,
          npc.position[2] + (next[2] - npc.position[2]) * k,
        ];
        budget = 0;
      }
    }
    npc.speed = npc.pace;
  }

  private activate(npc: NpcState) {
    if (npc.agent) return;
    const floor =
      npc.status === 'travel' &&
      this.query.findClosestPoint(xyz(npc.position), {
        halfExtents: COLUMN_EXTENTS,
      });
    let at =
      floor && floor.success && dist2(v3(floor.point), npc.position) < 0.3
        ? v3(floor.point)
        : this.snap(npc.position);
    // Halfway up a long stretch the nearest floor may be the roof of a porch, which has no way down.
    if (
      npc.status === 'travel' &&
      Math.abs(at[1] - npc.position[1]) > 0.5 &&
      !this.findPath(at, npc.target)
    ) {
      const [x, y, z] = npc.position;
      const below = this.query.findClosestPoint(
        { x, y: y - 1.5, z },
        { halfExtents: { x: 0.3, y: 1.5, z: 0.3 } },
      );
      if (below.success) at = v3(below.point);
    }
    npc.agent = this.crowd.addAgent(xyz(at), {
      radius: 0.28,
      height: 1.75,
      maxAcceleration: 6,
      maxSpeed: npc.pace,
      collisionQueryRange: 2.5,
      pathOptimizationRange: 15,
      separationWeight: 0.6,
      obstacleAvoidanceType: 3,
    });
    if (npc.status === 'travel') this.nextStretch(npc);
  }

  private deactivate(npc: NpcState) {
    if (!npc.agent) return;
    // Someone who sits or waits stays exactly there, whatever the crowd did to the agent.
    if (npc.status === 'travel') npc.position = v3(npc.agent.position());
    this.crowd.removeAgent(npc.agent);
    npc.agent = undefined;
    npc.beside = false;
    // Continue abstractly from here along a fresh path.
    if (npc.status === 'travel') {
      const target = npc.target;
      this.startLeg(npc, target);
    }
  }

  update(dt: number, clock: { day: number; minutes: number }, observer: Vec3) {
    const minutes = clock.minutes;
    // The time was changed (a loaded save, the time panel): put everyone where
    // they are at that hour. Nobody could walk there in one step.
    const jumped =
      this.lastMinutes !== undefined &&
      Math.abs(minutes - this.lastMinutes) > WARM_START_MINUTES;
    if (clock.day !== this.day || jumped) this.setDay(clock.day);
    this.lastMinutes = minutes;
    this.observer = observer;
    this.elapsed += dt;

    for (const npc of this.npcs) {
      const plan = npc.day;
      if (npc.status === 'gone') continue;
      if (npc.status === 'off') {
        if (minutes >= (npc.comes ?? plan.spawnAt) && minutes < CURFEW) {
          const r = this.query.findClosestPoint(xyz(plan.spawn), {
            halfExtents: SNAP_EXTENTS,
          });
          npc.offMesh = !r.success || dist2(v3(r.point), plan.spawn) > 0.5;
          // A keeper inside a closed kiosk has floor, but no way out of it.
          const way = plan.activities.at(-1)!.position;
          if (plan.archetype === 'shopkeeper' && !npc.offMesh)
            npc.offMesh = !this.findPath(v3(r.point), this.snap(way));
          npc.position = npc.offMesh ? plan.spawn : v3(r.point);
          if (minutes - plan.spawnAt > WARM_START_MINUTES)
            this.warmStart(npc, minutes);
          else {
            // Friends do not step out of each other.
            if (npc.lead) this.stepBeside(npc, npc.lead);
            this.nextActivity(npc, minutes);
            npc.heading = Math.atan2(
              npc.position[0] - (npc.path[1] ?? npc.target)[0],
              npc.position[2] - (npc.path[1] ?? npc.target)[2],
            );
          }
        }
        continue;
      }
      if (minutes >= CURFEW && npc.day.archetype !== 'guard') {
        this.leave(npc);
        continue;
      }
      if (this.waiting.has(plan.id)) {
        npc.speed = 0;
        npc.noProgress = 0;
        npc.stalled = 0;
        const place = this.waiting.get(plan.id);
        if (!npc.held && place) {
          npc.position = place;
          npc.agent?.teleport(xyz(place));
        }
        npc.held = true;
        if (npc.agent) npc.agent.maxSpeed = 0;
        continue;
      }
      if (npc.held) {
        npc.held = false;
        npc.agent?.teleport(xyz(npc.position));
        // On with the plan, from here.
        if (npc.status === 'travel') this.startLeg(npc, npc.target);
        if (npc.agent) npc.agent.maxSpeed = npc.pace;
      }
      if (npc.noticesAt !== undefined && this.elapsed >= npc.noticesAt)
        this.noticeRain(npc);
      // Whoever is next at a counter orders while stepping up to it.
      const first =
        npc.queue && this.queues.get(npc.queue.counter)?.[0] === plan.id;
      if (first) npc.servedAt ??= minutes;
      if (npc.status === 'travel') {
        const goal = plan.activities[npc.index];
        if (
          goal?.prayer &&
          dist2(npc.position, goal.position) < MAT_SEEN &&
          this.taken(goal)
        ) {
          // The player was quicker: leave the mat to them.
          this.nextActivity(npc, minutes);
          continue;
        }
        this.setPace(npc, minutes);
        if (npc.agent) {
          const { rising } = npc;
          if (rising && this.elapsed < rising.until) {
            // Up from the chair first; only then does anybody walk.
            npc.agent.maxSpeed = 0;
            npc.speed = 0;
            continue;
          }
          const p = v3(npc.agent.position());
          const v = npc.agent.velocity();
          npc.speed = Math.hypot(v.x, v.z);
          if (npc.speed > 0.2) this.turn(npc, Math.atan2(-v.x, -v.z), dt);
          npc.position = p;
          if (rising) {
            npc.agent.maxSpeed = npc.pace;
            // The walking mesh begins beside the chair: no jump over to it.
            const left = 1 - (this.elapsed - rising.until) / STEP_OFF_SECONDS;
            if (left > 0)
              npc.position = [
                p[0] + (rising.from[0] - p[0]) * left,
                p[1] + (rising.from[1] - p[1]) * left,
                p[2] + (rising.from[2] - p[2]) * left,
              ];
            else npc.rising = undefined;
          }
          const along = !npc.rising && this.keepsCompany(npc);
          if (
            !along &&
            npc.aim &&
            dist2(p, npc.aim) < (npc.turning ? TURN_LEFT : STRETCH_LEFT)
          )
            this.nextStretch(npc);
          const d = dist2(p, npc.target);
          // Progress = actually moving (paths may detour away from the target).
          if (dist2(p, npc.anchor) > 1) {
            npc.anchor = p;
            npc.noProgress = 0;
            npc.stalled = 0;
          } else {
            npc.noProgress += dt;
            npc.stalled += dt;
          }
          // Crowded at a shared spot: close enough counts as arrived.
          // Not at a chair: who is held up there steps out of the jam (below).
          const chair =
            !npc.queue &&
            (npc.servedAt !== undefined || !this.activity(npc)?.queue) &&
            this.activity(npc)?.yaw !== undefined;
          const settled = !npc.queue && !chair && d < 2.5 && npc.noProgress > 3;
          const near = npc.queue
            ? first
              ? FRONT_ARRIVE_DISTANCE
              : QUEUE_ARRIVE_DISTANCE
            : chair
              ? SEAT_ARRIVE_DISTANCE
              : ARRIVE_DISTANCE;
          // In one long step (a slow computer) one would walk past a post for ever.
          const stride = chair ? WALK_SPEED * dt : 0;
          if (d < Math.max(near, stride) || settled) {
            npc.agent.resetMoveTarget();
            this.arrived(npc, minutes);
          } else if (npc.stalled > STUCK_SECONDS) {
            this.stats.stuck += 1;
            npc.stalled = 0;
          } else if (npc.noProgress > BLOCKED_SECONDS) {
            // Crowd jam (head-on in a corridor or on a stair landing): yield by
            // walking abstractly along the path for a moment, then rejoin.
            this.stats.yields += 1;
            npc.yieldUntil = this.elapsed + YIELD_SECONDS;
            this.deactivate(npc);
          }
        } else {
          const before = npc.position;
          this.walkAbstract(npc, dt);
          if (dist2(before, npc.position) > 0.01) npc.stalled = 0;
          if (npc.pathIndex >= npc.path.length) this.arrived(npc, minutes);
        }
        continue;
      }
      npc.speed = 0;
      if (npc.status === 'queue' && npc.queue) {
        const { counter } = npc.queue;
        const line = this.queues.get(counter) ?? [];
        const place = line.indexOf(plan.id);
        // Everyone in the line looks towards the counter.
        const [du, dv] = this.counters[counter]!.direction;
        npc.heading = Math.atan2(du, dv);
        this.standsFast(npc);
        if (place === 0) {
          const since = npc.servedAt ?? minutes;
          if (minutes - since >= serviceMinutes(counter, line.length)) {
            this.leaveQueue(npc);
            // Served: go to a place in the room to sit.
            this.startLeg(npc, this.activity(npc)!.position);
          }
        } else if (minutes >= npc.departAt) {
          // The line is too long: go, or the next class starts without them.
          this.leaveQueue(npc);
          this.nextActivity(npc, minutes);
        }
        continue;
      }
      if (npc.status === 'dwell') {
        this.takePlace(npc, dt);
        this.standsFast(npc);
        if (minutes >= npc.departAt) this.nextActivity(npc, minutes);
      }
    }

    // Activate the nearest present NPCs (within range, capped).
    const present = this.present
      .map((n) => ({ n, d: dist2(n.position, observer) }))
      .filter(
        (x) =>
          x.d <= this.options.activeRadius &&
          x.n.yieldUntil <= this.elapsed &&
          !x.n.offMesh,
      )
      .sort((a, b) => a.d - b.d)
      .slice(0, this.options.activeCap)
      .map((x) => x.n);
    const keep = new Set(present);
    for (const npc of this.npcs)
      if (npc.agent && !keep.has(npc)) this.deactivate(npc);
    for (const npc of present) this.activate(npc);
    this.stats.maxActive = Math.max(this.stats.maxActive, this.active.length);

    // The player is an obstacle NPCs steer around.
    this.observerAgent ??= this.crowd.addAgent(xyz(this.snap(observer)), {
      radius: 0.35,
      height: 1.75,
      maxSpeed: 0,
      maxAcceleration: 0,
    });
    this.observerAgent.teleport(xyz(this.snap(observer)));
    this.crowd.update(dt);
  }

  /** Place an NPC straight into the activity it should be doing now. */
  private warmStart(npc: NpcState, minutes: number) {
    const activities = npc.day.activities;
    if (activities[0] && minutes < activities[0].from) {
      // Still on the way in: somewhere along the walk from the gate.
      this.nextActivity(npc, npc.day.spawnAt);
      this.walkAbstract(npc, (minutes - npc.day.spawnAt) * this.minute);
      return;
    }
    let index = 0;
    activities.forEach((a, i) => {
      if (a.from <= minutes) index = i;
    });
    const activity = activities[index];
    if (!activity || activity.kind === 'leave') {
      npc.status = 'gone';
      return;
    }
    this.place(npc, index);
    if (minutes >= npc.departAt) {
      const next = activities[index + 1];
      if (next?.kind === 'lunch' || next?.kind === 'prayer') {
        // Between class and lunch, or on the way to Jummah: part of the way there.
        npc.arrivals.push({
          kind: activity.kind,
          ...(activity.spaceId ? { spaceId: activity.spaceId } : {}),
          at: minutes,
        });
        const walked = (minutes - npc.departAt) * this.minute;
        this.nextActivity(npc, npc.departAt);
        this.walkAbstract(npc, walked);
        return;
      }
      // Too late to walk to the next class in time: already there.
      if (next && next.kind !== 'leave') this.place(npc, index + 1);
    }
    const now = this.activity(npc)!;
    npc.target = npc.position;
    npc.path = [];
    npc.pathIndex = 0;
    npc.arrivals.push({
      kind: now.kind,
      ...(now.spaceId ? { spaceId: now.spaceId } : {}),
      at: minutes,
    });
    if (
      now.queue === 'cafe' &&
      this.counters.cafe &&
      minutes - now.from < JUST_CAME &&
      (this.queues.get('cafe')?.length ?? 0) < SHORT_LINE
    ) {
      // Came a moment ago: still in the line.
      npc.position = npc.target = this.joinQueue(npc, 'cafe');
      npc.status = 'queue';
      return;
    }
    npc.servedAt = minutes; // already served: no queue
    npc.status = 'dwell';
    this.takePlace(npc, Infinity);
  }

  /** Stand an NPC at the place of one of its activities. */
  private place(npc: NpcState, index: number) {
    const { position } = this.activity(npc, index)!;
    npc.index = index;
    npc.position = npc.offMesh ? position : this.snap(position);
    this.planDeparture(npc);
  }

  /** Does the NPC sit on a chair of the room, so that no stool has to be drawn? */
  onChair(npc: NpcState) {
    return this.sitting(npc) && this.activity(npc)?.yaw !== undefined;
  }

  /** What an NPC is busy with now, there where it is; undefined on the way. */
  doing(npc: NpcState): Activity | undefined {
    return npc.status === 'dwell' || npc.status === 'queue'
      ? this.activity(npc)
      : undefined;
  }

  /** The prayer someone takes part in, on a mat and not sheltering from the rain. */
  praying(npc: NpcState): Activity['prayer'] {
    if (npc.status !== 'dwell') return undefined;
    const activity = npc.day.activities[npc.index];
    return activity?.dry && npc.wet ? undefined : activity?.prayer;
  }

  /**
   * Is the NPC sitting (dwelling at a seated activity)? Only once on the chair:
   * `takePlace` walks the last step in a straight line, so that is never long.
   */
  sitting(npc: NpcState) {
    if (npc.status !== 'dwell') return false;
    const activity = this.activity(npc);
    return (
      Boolean(activity?.sit) &&
      (activity!.yaw === undefined ||
        npc.offMesh ||
        dist2(npc.position, activity!.position) < ON_SEAT)
    );
  }
}
