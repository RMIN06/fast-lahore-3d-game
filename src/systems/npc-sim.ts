import type { Crowd, CrowdAgent, NavMeshQuery } from 'recast-navigation';
import { planDay, WALK_SPEED } from './npc';
import type { Activity, NpcDay, NpcWorldInfo, Vec3 } from './npc';

// M9 NPC simulation. The nearest NPCs (≤ ACTIVE_CAP) are DetourCrowd agents
// with collision avoidance; the rest are simulated abstractly along the same
// navmesh paths (location + progress), materialising when the player is near.

export const ACTIVE_CAP = 60;
export const ACTIVE_RADIUS = 90;
export { WALK_SPEED };
/** Counter service per person, in game minutes (two staff, a quick order). */
const SERVICE_MINUTES = 0.5;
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
/** Aim to be in class this long before it starts (doors, stairs, crowds). */
const EARLY_MINUTES = 25;
/** A walk across the campus crosses more polygons than the default 256. */
const MAX_PATH = 1024;
/** Brisk walk (m/s) of someone who would otherwise be late for class. */
const HURRY_SPEED = 1.8;
/** Hurry when the walk would end less than this before the start (minutes). */
const HURRY_MARGIN = 12;
/** Queue places are closer together than ARRIVE_DISTANCE allows for. */
const QUEUE_ARRIVE_DISTANCE = 0.25;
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
  /** Facing (radians) and speed for rendering/animation. */
  heading: number;
  speed: number;
  queue?: { counter: 'cafe' | 'library'; slotTarget: Vec3 };
  servedAt?: number;
  /** When to set off for the next activity (set on arrival). */
  departAt: number;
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

export class NpcSim {
  npcs: NpcState[] = [];
  day = -1;
  elapsed = 0;
  readonly stats = { stuck: 0, pathFailures: 0, maxActive: 0, yields: 0 };
  private readonly queues = new Map<'cafe' | 'library', string[]>();
  private readonly walks = new Map<string, number>();
  private observerAgent?: CrowdAgent;
  /** Clock at the last update, to notice when the time is changed. */
  private lastMinutes?: number;

  constructor(
    private readonly query: NavMeshQuery,
    private readonly crowd: Crowd,
    private readonly info: NpcWorldInfo,
    private readonly counters: Partial<Record<'cafe' | 'library', Counter>>,
    private readonly options = {
      activeCap: ACTIVE_CAP,
      activeRadius: ACTIVE_RADIUS,
    },
  ) {}

  /** Start a new day's plans (also called at midnight). */
  setDay(day: number) {
    for (const npc of this.npcs) this.deactivate(npc);
    this.day = day;
    this.lastMinutes = undefined;
    this.queues.clear();
    this.npcs = planDay({ ...this.info, travel: this.travel }, day).map(
      (plan) => ({
        day: plan,
        status: 'off',
        index: -1,
        position: plan.spawn,
        target: plan.spawn,
        path: [],
        pathIndex: 0,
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
        arrivals: [],
      }),
    );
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
    let minutes = this.walks.get(key);
    if (minutes === undefined) {
      const path = this.findPath(this.snap(from), this.snap(to));
      minutes = path ? pathLength(path) / WALK_SPEED : Infinity;
      this.walks.set(key, minutes);
    }
    return minutes;
  };

  private startLeg(npc: NpcState, target: Vec3) {
    npc.target = npc.offMesh ? target : this.snap(target);
    npc.anchor = npc.position;
    npc.noProgress = 0;
    npc.stalled = 0;
    npc.pathIndex = 0;
    npc.status = 'travel';
    if (dist2(npc.position, npc.target) < ARRIVE_DISTANCE) {
      // Already there (a post or counter at the spawn point): nothing to path.
      npc.path = [npc.target];
      npc.agent?.requestMoveTarget(xyz(npc.target));
      return;
    }
    const path = this.findPath(npc.position, npc.target);
    if (!path) this.stats.pathFailures += 1;
    npc.path = path ?? [npc.position, npc.target];
    npc.detour =
      pathLength(npc.path) / Math.max(1, dist2(npc.position, npc.target));
    npc.pathIndex = 0;
    npc.status = 'travel';
    npc.agent?.requestMoveTarget(xyz(npc.target));
  }

  /** First stop of an activity: the end of the queue, or the place itself. */
  private entry(activity: Activity): Vec3 {
    const { queue } = activity;
    return queue && this.counters[queue]
      ? this.slot(queue, this.queues.get(queue)?.length ?? 0)
      : activity.position;
  }

  /** Leave when the activity ends, or sooner if the walk to class needs it. */
  private planDeparture(npc: NpcState) {
    const activity = npc.day.activities[npc.index]!;
    const next = npc.day.activities[npc.index + 1];
    npc.departAt = activity.until;
    if (npc.offMesh || (next?.kind !== 'class' && next?.kind !== 'prayer'))
      return;
    const path = this.findPath(npc.position, this.snap(next.position));
    if (path)
      npc.departAt = Math.min(
        activity.until,
        next.from - pathLength(path) / WALK_SPEED - EARLY_MINUTES,
      );
  }

  private nextActivity(npc: NpcState) {
    npc.index += 1;
    const activity = npc.day.activities[npc.index];
    // Someone off the navmesh closes up rather than walking through walls.
    if (!activity || (npc.offMesh && activity.kind === 'leave')) {
      this.leave(npc);
      return;
    }
    npc.servedAt = undefined;
    npc.dueAt =
      activity.kind === 'class' || activity.kind === 'prayer'
        ? activity.from
        : undefined;
    this.startLeg(npc, this.entry(activity));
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
    const activity = npc.day.activities[npc.index];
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
      const line = this.queues.get(activity.queue) ?? [];
      line.push(npc.day.id);
      this.queues.set(activity.queue, line);
      npc.queue = {
        counter: activity.queue,
        slotTarget: this.slot(activity.queue, line.length - 1),
      };
      this.planDeparture(npc);
      this.startLeg(npc, npc.queue.slotTarget);
      return;
    }
    this.planDeparture(npc);
    npc.status = 'dwell';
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
    const late =
      npc.dueAt !== undefined &&
      minutes + left / WALK_SPEED > npc.dueAt - HURRY_MARGIN;
    const pace = late ? HURRY_SPEED : WALK_SPEED;
    if (pace === npc.pace) return;
    npc.pace = pace;
    if (npc.agent) npc.agent.maxSpeed = pace;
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
        npc.heading = Math.atan2(
          -(next[0] - npc.position[0]),
          -(next[2] - npc.position[2]),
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
    const at =
      floor && floor.success && dist2(v3(floor.point), npc.position) < 0.3
        ? v3(floor.point)
        : this.snap(npc.position);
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
    if (npc.status === 'travel') npc.agent.requestMoveTarget(xyz(npc.target));
  }

  private deactivate(npc: NpcState) {
    if (!npc.agent) return;
    npc.position = v3(npc.agent.position());
    this.crowd.removeAgent(npc.agent);
    npc.agent = undefined;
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
    this.elapsed += dt;

    for (const npc of this.npcs) {
      const plan = npc.day;
      if (npc.status === 'gone') continue;
      if (npc.status === 'off') {
        if (minutes >= plan.spawnAt && minutes < CURFEW) {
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
          else this.nextActivity(npc);
        }
        continue;
      }
      if (minutes >= CURFEW && npc.day.archetype !== 'guard') {
        this.leave(npc);
        continue;
      }
      if (npc.status === 'travel') {
        this.setPace(npc, minutes);
        if (npc.agent) {
          const p = v3(npc.agent.position());
          const v = npc.agent.velocity();
          npc.speed = Math.hypot(v.x, v.z);
          if (npc.speed > 0.1) npc.heading = Math.atan2(-v.x, -v.z);
          npc.position = p;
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
          const settled = !npc.queue && d < 2.5 && npc.noProgress > 3;
          const near = npc.queue ? QUEUE_ARRIVE_DISTANCE : ARRIVE_DISTANCE;
          if (d < near || settled) {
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
        const line = this.queues.get(npc.queue.counter) ?? [];
        const place = line.indexOf(plan.id);
        if (place === 0) {
          npc.servedAt ??= minutes;
          if (minutes - npc.servedAt >= SERVICE_MINUTES) {
            this.leaveQueue(npc);
            // Served: go to a place in the room to sit.
            this.startLeg(npc, plan.activities[npc.index]!.position);
          }
        } else if (minutes >= npc.departAt) {
          // The line is too long: go, or the next class starts without them.
          this.leaveQueue(npc);
          this.nextActivity(npc);
        }
        continue;
      }
      if (npc.status === 'dwell') {
        if (minutes >= npc.departAt) this.nextActivity(npc);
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
      this.nextActivity(npc);
      this.walkAbstract(npc, minutes - npc.day.spawnAt);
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
      if (next?.kind === 'lunch') {
        // Between class and lunch: part of the way there.
        npc.arrivals.push({
          kind: activity.kind,
          ...(activity.spaceId ? { spaceId: activity.spaceId } : {}),
          at: minutes,
        });
        const walked = minutes - npc.departAt;
        this.nextActivity(npc);
        this.walkAbstract(npc, walked);
        return;
      }
      // Too late to walk to the next class in time: already there.
      if (next && next.kind !== 'leave') this.place(npc, index + 1);
    }
    const now = activities[npc.index]!;
    npc.target = npc.position;
    npc.path = [];
    npc.pathIndex = 0;
    npc.servedAt = minutes; // already served: no queue
    npc.arrivals.push({
      kind: now.kind,
      ...(now.spaceId ? { spaceId: now.spaceId } : {}),
      at: minutes,
    });
    npc.status = 'dwell';
  }

  /** Stand an NPC at the place of one of its activities. */
  private place(npc: NpcState, index: number) {
    const { position } = npc.day.activities[index]!;
    npc.index = index;
    npc.position = npc.offMesh ? position : this.snap(position);
    this.planDeparture(npc);
  }

  /** Is the NPC sitting (dwelling at a seated activity)? */
  sitting(npc: NpcState) {
    return (
      npc.status === 'dwell' && Boolean(npc.day.activities[npc.index]?.sit)
    );
  }
}
