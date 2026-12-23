import type { Manifest, P2, PlantKind } from './manifest';
import { pointInPolygon } from '../systems/campus-geometry';

/**
 * Where the campus cat is and what it does. Pure logic, no drawing.
 *
 * Every day has the same plan: a chain of resting places along the garden path,
 * so the cat is in the same place at the same time of day. Between them it walks
 * in real seconds, gets out of people's way and waits under a bench while it rains.
 */
export interface CatData {
  frame: { origin: number[]; u: number[]; v: number[] };
  /** v of the line it walks along. */
  lane: number;
  /** u0, v0, u1, v1: it never leaves this part of the garden. */
  home: number[];
  places: { id: string; at: number[]; look: number[]; shelter?: boolean }[];
}

export interface Place {
  id: string;
  at: P2;
  /** Where its own way meets the lane. */
  lane: P2;
  /** Heading while it rests there. */
  face: number;
  shelter: boolean;
}

/** Headings are three.js rotation.y; the cat looks along its local +x. */
export const headingTo = (dx: number, dz: number) => Math.atan2(-dz, dx);
export const turnBetween = (from: number, to: number) => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const fromGarden =
  ({ frame: { origin, u, v } }: CatData) =>
  (a: number, b: number): P2 => [
    origin[0]! + u[0]! * a + v[0]! * b,
    origin[1]! + u[1]! * a + v[1]! * b,
  ];

export function placesOf(data: CatData): Place[] {
  const at = fromGarden(data);
  return data.places.map((p) => {
    const [x, z] = at(p.at[0]!, p.at[1]!),
      [lx, lz] = at(p.look[0]!, p.look[1]!);
    return {
      id: p.id,
      at: [x, z],
      lane: at(p.at[0]!, data.lane),
      face: headingTo(lx - x, lz - z),
      shelter: Boolean(p.shelter),
    };
  });
}

/** Half width of plants near the ground at scale 1; trees count with their trunk. */
const GIRTH: Partial<Record<PlantKind, number>> = {
  hedge: 0.48,
  redhedge: 0.48,
  ball: 0.6,
  topiary: 0.45,
  column: 0.25,
  cycad: 0.6,
  banana: 0.5,
  rose: 0.25,
  marigold: 0.2,
  petunia: 0.22,
  dahlia: 0.2,
  magenta: 0.22,
  cockscomb: 0.2,
};
const CELL = 0.1,
  /** The cat keeps this far from things (m). */
  ROOM = 0.12,
  LAWN = 0.17,
  PATH = 0.06;

/** Free ground and its height around the cat's home, as a small grid. */
export class CatGround {
  private readonly x0: number;
  private readonly z0: number;
  private readonly w: number;
  private readonly d: number;
  private readonly taken: Uint8Array;
  private readonly tops: Float32Array;

  constructor(
    data: CatData,
    manifests: readonly Pick<
      Manifest,
      'solids' | 'plants' | 'pools' | 'lawns' | 'walk'
    >[],
  ) {
    const at = fromGarden(data),
      [u0, v0, u1, v1] = data.home as [number, number, number, number],
      home = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
    const xs = home.map((p) => p[0]),
      zs = home.map((p) => p[1]);
    this.x0 = Math.min(...xs);
    this.z0 = Math.min(...zs);
    this.w = Math.ceil((Math.max(...xs) - this.x0) / CELL) + 1;
    this.d = Math.ceil((Math.max(...zs) - this.z0) / CELL) + 1;
    this.taken = new Uint8Array(this.w * this.d);
    this.tops = new Float32Array(this.w * this.d).fill(PATH);
    // Outside its home nothing is free.
    const { origin, u, v } = data.frame,
      turned = u[0]! * v[1]! - u[1]! * v[0]!;
    this.each([-1e9, -1e9, 1e9, 1e9], (i, x, z) => {
      const dx = x - origin[0]!,
        dz = z - origin[1]!,
        a = (dx * v[1]! - dz * v[0]!) / turned,
        b = (dz * u[0]! - dx * u[1]!) / turned;
      if (a < u0 || a > u1 || b < v0 || b > v1) this.taken[i] = 1;
    });
    const span = (p: P2[]): [number, number, number, number] => [
      Math.min(...p.map((q) => q[0])),
      Math.min(...p.map((q) => q[1])),
      Math.max(...p.map((q) => q[0])),
      Math.max(...p.map((q) => q[1])),
    ];
    for (const m of manifests) {
      for (const { polygon, y } of [
        ...m.lawns.map((polygon) => ({ polygon, y: LAWN })),
        ...(m.walk ?? []),
      ])
        this.each(span(polygon), (i, x, z) => {
          if (pointInPolygon([x, z], polygon))
            this.tops[i] = Math.max(this.tops[i]!, y);
        });
      for (const { polygon } of m.pools)
        this.each(span(polygon), (i, x, z) => {
          if (pointInPolygon([x, z], polygon)) this.taken[i] = 1;
        });
      for (const s of m.solids) {
        const reach = Math.hypot(s.w, s.d) / 2 + ROOM,
          c = Math.cos(s.r),
          n = Math.sin(s.r);
        this.each(
          [s.x - reach, s.z - reach, s.x + reach, s.z + reach],
          (i, x, z) => {
            const dx = x - s.x,
              dz = z - s.z;
            if (
              Math.abs(dx * c - dz * n) < s.w / 2 + ROOM &&
              Math.abs(dx * n + dz * c) < s.d / 2 + ROOM
            )
              this.taken[i] = 1;
          },
        );
      }
      for (const p of m.plants) {
        const r = (GIRTH[p.kind] ?? 0.3) * (p.s ?? 1) + ROOM;
        this.each([p.x - r, p.z - r, p.x + r, p.z + r], (i, x, z) => {
          if (Math.hypot(x - p.x, z - p.z) < r) this.taken[i] = 1;
        });
      }
    }
  }

  private each(
    [ax, az, bx, bz]: [number, number, number, number],
    visit: (i: number, x: number, z: number) => void,
  ): void {
    const i0 = Math.max(0, Math.ceil((ax - this.x0) / CELL)),
      i1 = Math.min(this.w - 1, Math.floor((bx - this.x0) / CELL)),
      j0 = Math.max(0, Math.ceil((az - this.z0) / CELL)),
      j1 = Math.min(this.d - 1, Math.floor((bz - this.z0) / CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        visit(j * this.w + i, this.x0 + i * CELL, this.z0 + j * CELL);
  }

  /** Nothing stands here and it belongs to the cat's home. */
  free(x: number, z: number): boolean {
    const i = Math.round((x - this.x0) / CELL),
      j = Math.round((z - this.z0) / CELL);
    return (
      i >= 0 &&
      j >= 0 &&
      i < this.w &&
      j < this.d &&
      !this.taken[j * this.w + i]
    );
  }

  /** The straight way between two points is free. */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / CELL);
    for (let i = 1; i <= n; i++)
      if (!this.free(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n))
        return false;
    return true;
  }

  /** Height of the ground, smooth over the edge of a lawn. */
  height(x: number, z: number): number {
    const fx = clamp((x - this.x0) / CELL, 0, this.w - 1.001),
      fz = clamp((z - this.z0) / CELL, 0, this.d - 1.001),
      i = Math.floor(fx),
      j = Math.floor(fz),
      a = fx - i,
      b = fz - j,
      k = j * this.w + i,
      t = this.tops;
    return (
      (t[k]! * (1 - a) + t[k + 1]! * a) * (1 - b) +
      (t[k + this.w]! * (1 - a) + t[k + this.w + 1]! * a) * b
    );
  }
}

/** Metres per second: strolling, in a hurry (rain, back to the plan) and away from somebody. */
export const STROLL = 0.55,
  HURRY = 1.3,
  AWAY = 2.1;
/** Real seconds from one departure to the next. */
export const STAY_S = 48;
const SEED = 23;
const FARTHEST_HOP = 3;

/** 0..1, always the same for the same numbers. */
const chance = (a: number, b: number) => {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + SEED, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
};

/** The resting place of every stay of a day, never far from the one before; the last leads back to the first. */
export function dayPlan(places: number, minuteSeconds: number): Uint8Array {
  const stays = Math.floor((1440 * minuteSeconds) / STAY_S),
    plan = new Uint8Array(stays),
    first = Math.floor(places / 2);
  plan[0] = first;
  for (let i = 1; i < stays; i++) {
    const r = chance(i, 1);
    const hop =
      r < 0.12
        ? 0
        : (r < 0.56 ? -1 : 1) * (1 + Math.floor(chance(i, 2) * FARTHEST_HOP));
    let next = plan[i - 1]! + hop;
    if (next < 0 || next >= places) next = plan[i - 1]! - hop;
    const back = FARTHEST_HOP * (stays - i);
    plan[i] = clamp(
      next,
      Math.max(0, first - back),
      Math.min(places - 1, first + back),
    );
  }
  return plan;
}

export interface Moment {
  /** Minutes after midnight, and how many real seconds each lasts. */
  minutes: number;
  minuteSeconds: number;
  /** Raining so that one looks for a roof. */
  wet: boolean;
}
/** Somebody on foot: x, z. The player is the first. */
export type Walker = readonly [x: number, z: number];

/** How far along `route` (m) lies each point: position and heading there. */
function along(route: readonly P2[], way: number): [number, number, number] {
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1]!,
      [bx, bz] = route[i]!,
      l = Math.hypot(bx - ax, bz - az);
    if (way <= l && l > 0) {
      const t = way / l;
      return [
        ax + (bx - ax) * t,
        az + (bz - az) * t,
        headingTo(bx - ax, bz - az),
      ];
    }
    way -= l;
  }
  const [x, z] = route[route.length - 1]!,
    [px, pz] = route[route.length - 2] ?? [x - 1, z];
  return [x, z, headingTo(x - px, z - pz)];
}

export class CatMind {
  x = 0;
  z = 0;
  heading = 0;
  /** Metres and radians per second. */
  speed = 0;
  turn = 0;
  /** 0..1 each: how far it has sat or lain down. */
  sit = 0;
  lie = 0;
  /** Where the head looks: left and right, up and down. */
  lookYaw = 0;
  lookPitch = 0;
  /** What it is up to, for tests and debugging. */
  doing: 'resting' | 'walking' | 'escaping' = 'resting';

  readonly places: Place[];
  private plan: Uint8Array = new Uint8Array(0);
  private planFor = 0;
  private stay = -1;
  private goal = 0;
  private route: P2[] = [];
  private last = -1;
  /** Seconds it still keeps an eye on somebody after running away. */
  private wary = 0;
  /** The way back after leaving its route. */
  private trail: P2[] = [];
  private before = Infinity;
  private closing = 0;
  private age = 0;
  private glance = 0;
  private glanceYaw = 0;
  private stuck = 0;
  private playerX = 1e9;
  private playerZ = 1e9;

  constructor(
    data: CatData,
    readonly ground: CatGround,
  ) {
    this.places = placesOf(data);
  }

  private stayAt(now: Moment): number {
    if (now.minuteSeconds !== this.planFor) {
      this.planFor = now.minuteSeconds;
      this.plan = dayPlan(this.places.length, now.minuteSeconds);
    }
    return (
      Math.floor((now.minutes * now.minuteSeconds) / STAY_S) % this.plan.length
    );
  }

  /** From one resting place to another: to the lane, along it, and off again. */
  private way(from: Place, to: Place): P2[] {
    if (from === to) return [to.at];
    const [ax, az] = from.lane,
      [bx, bz] = to.lane,
      l = Math.hypot(bx - ax, bz - az),
      cut = Math.min(0.45, l / 3),
      dx = ((bx - ax) / l) * cut,
      dz = ((bz - az) / l) * cut;
    return [from.at, [ax + dx, az + dz], [bx - dx, bz - dz], to.at];
  }

  private nearestShelter(): number {
    let best = 0,
      least = Infinity;
    this.places.forEach((p, i) => {
      const d = Math.hypot(p.at[0] - this.x, p.at[1] - this.z);
      if (p.shelter && d < least) [best, least] = [i, d];
    });
    return best;
  }

  /** Puts it where the plan has it now: at the start, after a jump in time, or when nobody was near. */
  place(now: Moment): void {
    const stay = (this.stay = this.stayAt(now)),
      n = this.plan.length,
      to = this.places[this.plan[stay]!]!,
      from = this.places[this.plan[(stay + n - 1) % n]!]!;
    this.goal = this.plan[stay]!;
    this.wary = this.speed = this.turn = this.sit = this.lie = 0;
    this.closing = 0;
    this.before = Infinity;
    this.trail = [];
    this.route = [];
    if (now.wet) {
      [this.x, this.z] = to.at;
      this.goal = this.nearestShelter();
      const roof = this.places[this.goal]!;
      [this.x, this.z] = roof.at;
      this.heading = roof.face;
    } else {
      const route = this.way(from, to),
        gone = (now.minutes * now.minuteSeconds - stay * STAY_S) * STROLL,
        whole = route.reduce(
          (s, p, i) =>
            i
              ? s + Math.hypot(p[0] - route[i - 1]![0], p[1] - route[i - 1]![1])
              : 0,
          0,
        );
      if (gone < whole) {
        [this.x, this.z, this.heading] = along(route, gone);
        this.speed = STROLL;
        // Only the corners still ahead.
        let way = 0;
        this.route = route.filter((p, i) => {
          if (i)
            way += Math.hypot(p[0] - route[i - 1]![0], p[1] - route[i - 1]![1]);
          return way > gone;
        });
      } else {
        [this.x, this.z] = to.at;
        this.heading = to.face;
      }
    }
    if (!this.route.length) this[this.lying(now) ? 'lie' : 'sit'] = 1;
  }

  /** Does it lie or sit at this stay? Mostly asleep at night. */
  private lying(now: Moment): boolean {
    const night = now.minutes < 330 || now.minutes > 1290;
    return (
      now.wet ||
      this.places[this.goal]!.shelter ||
      chance(this.stay, 3) < (night ? 0.85 : 0.4)
    );
  }

  /** A way to the goal from wherever it stands. */
  private setOut(hurry = false): void {
    const to = this.places[this.goal]!,
      here = this.places.find(
        (p) => Math.hypot(p.at[0] - this.x, p.at[1] - this.z) < 0.35,
      );
    if (here && here !== to && !hurry) {
      this.route = this.way(here, to).slice(1);
      return;
    }
    this.route = [];
    let [x, z] = [this.x, this.z];
    // Straight there over the lawn, if nobody and nothing is in between.
    const straight = this.shortWay(to);
    if (straight) {
      this.route = straight;
      return;
    }
    // Back the way it came until the lane is in sight.
    const back = [...this.trail];
    const laneFrom = (): P2 | undefined => {
      const [ax, az] = this.places[0]!.lane,
        [bx, bz] = this.places[this.places.length - 1]!.lane,
        l = Math.hypot(bx - ax, bz - az),
        ux = (bx - ax) / l,
        uz = (bz - az) / l,
        t = clamp((x - ax) * ux + (z - az) * uz, 0, l),
        goal = (to.lane[0] - ax) * ux + (to.lane[1] - az) * uz;
      for (const step of [0.6, 0, 1.2, -0.6, 2, -1.2, 3, -2]) {
        const s = clamp(t + step * Math.sign(goal - t || 1), 0, l),
          p: P2 = [ax + ux * s, az + uz * s];
        if (this.ground.clear(x, z, p[0], p[1])) return p;
      }
      return undefined;
    };
    let join = laneFrom();
    while (!join && back.length) {
      const p = back.pop()!;
      this.route.push(p);
      [x, z] = p;
      join = laneFrom();
    }
    if (join) this.route.push(join);
    this.route.push(to.lane, to.at);
  }

  /** Benches are entered from the front or from behind, between their legs. */
  private shortWay(to: Place): P2[] | undefined {
    const [ax, az] = to.at,
      fx = Math.cos(to.face) * 0.8,
      fz = -Math.sin(to.face) * 0.8;
    const doors: P2[] = to.shelter
      ? [
          [ax + fx, az + fz],
          [ax - fx, az - fz],
        ]
      : [[ax, az]];
    const far = ([x, z]: P2) => Math.hypot(x - this.x, z - this.z);
    doors.sort((a, b) => far(a) - far(b));
    for (const door of doors) {
      if (!this.ground.clear(this.x, this.z, door[0], door[1])) continue;
      // Nearest point of that line to the player.
      const dx = door[0] - this.x,
        dz = door[1] - this.z,
        t = clamp(
          ((this.playerX - this.x) * dx + (this.playerZ - this.z) * dz) /
            Math.max(1e-6, dx * dx + dz * dz),
          0,
          1,
        );
      if (
        Math.hypot(
          this.x + dx * t - this.playerX,
          this.z + dz * t - this.playerZ,
        ) > 1.25
      )
        return to.shelter ? [door, to.at] : [door];
    }
    return undefined;
  }

  /** Looks for free ground away from somebody. */
  private escape(px: number, pz: number, far: number): boolean {
    let best: P2 | undefined,
      most = Math.hypot(this.x - px, this.z - pz) + 0.3;
    for (let i = 0; i < 16; i++)
      for (const r of [far, far * 0.6]) {
        const a = (i / 16) * Math.PI * 2,
          x = this.x + Math.cos(a) * r,
          z = this.z + Math.sin(a) * r,
          // Not past the person: half way it must already be farther off.
          half = Math.hypot((x + this.x) / 2 - px, (z + this.z) / 2 - pz),
          d =
            Math.min(Math.hypot(x - px, z - pz), half * 1.6) -
            Math.abs(
              turnBetween(this.heading, headingTo(x - this.x, z - this.z)),
            ) *
              0.12;
        if (d > most && this.ground.clear(this.x, this.z, x, z))
          [best, most] = [[x, z], d];
      }
    if (!best) return false;
    this.trail.push([this.x, this.z]);
    if (this.trail.length > 12) this.trail.shift();
    this.route = [best];
    this.doing = 'escaping';
    return true;
  }

  update(dt: number, now: Moment, people: readonly Walker[]): void {
    const seconds = now.minutes * now.minuteSeconds,
      jump = this.last < 0 ? Infinity : Math.abs(seconds - this.last);
    this.last = seconds;
    // Midnight is no jump; the clock may run up to four times as fast.
    if (
      Math.min(jump, Math.abs(jump - 1440 * now.minuteSeconds)) >
      4 + dt * 5
    ) {
      this.place(now);
      return;
    }
    if (dt <= 0) return;
    this.age += dt;
    this.stay = this.stayAt(now);
    const goal = !now.wet
      ? this.plan[this.stay]!
      : this.places[this.goal]!.shelter
        ? this.goal
        : this.nearestShelter();
    const roofed = this.doing !== 'escaping' && this.underRoof();

    // Somebody too close: away, and watch from a distance.
    let nearest = Infinity;
    for (let i = 0; i < people.length; i++) {
      const [px, pz] = people[i]!,
        d = Math.hypot(px - this.x, pz - this.z);
      if (i === 0) {
        this.playerX = px;
        this.playerZ = pz;
        nearest = d;
        // Faster than anybody runs: the player was put somewhere else.
        const rate = (this.before - d) / dt;
        if (Math.abs(rate) < 9)
          this.closing += (rate - this.closing) * Math.min(1, dt * 6);
        this.before = d;
      }
      if (roofed || this.doing === 'escaping') continue;
      const limit =
        i === 0
          ? 1.15 + clamp(this.closing * 0.4, 0, 1.6)
          : this.speed
            ? 0.95
            : 0.6;
      if (d < limit && this.escape(px, pz, i === 0 ? 4 : 1.6))
        this.wary = i === 0 ? 5 : 1;
    }
    if (this.doing === 'escaping' && !this.route.length) {
      if (nearest < 1.6 && this.escape(people[0]![0], people[0]![1], 4))
        this.wary = 5;
      else if ((this.wary -= dt) <= 0) {
        this.doing = 'walking';
        this.goal = goal;
        this.setOut();
      }
    } else if (this.doing !== 'escaping' && goal !== this.goal) {
      this.goal = goal;
      this.setOut(now.wet);
      this.trail = [];
    }

    // Walk.
    const escaping = this.doing === 'escaping';
    let aim = this.heading,
      want = 0;
    if (this.route.length) {
      let [tx, tz] = this.route[0]!;
      let far = Math.hypot(tx - this.x, tz - this.z);
      const reach = escaping || this.route.length > 1 ? 0.2 : 0.035;
      if (
        far < reach ||
        (this.route.length === 1 &&
          far < 0.2 &&
          Math.abs(
            turnBetween(this.heading, headingTo(tx - this.x, tz - this.z)),
          ) > 1.3)
      ) {
        this.route.shift();
        if (this.route.length) {
          [tx, tz] = this.route[0]!;
          far = Math.hypot(tx - this.x, tz - this.z);
        }
      }
      if (this.route.length) {
        aim = headingTo(tx - this.x, tz - this.z);
        want = escaping ? AWAY : now.wet ? HURRY : STROLL;
        if (this.route.length === 1) want = Math.min(want, 0.12 + far * 1.9);
        if (!escaping) this.doing = 'walking';
      }
    }
    const down = this.sit + this.lie;
    if (!this.route.length && !escaping) {
      aim = this.places[this.goal]!.face;
      this.doing = 'resting';
    }
    const left = turnBetween(this.heading, aim);
    // It gets up before it goes, and turns before it runs.
    if (down > 0.3) want = 0;
    want *= clamp(1.35 - Math.abs(left) * (escaping ? 1.1 : 0.75), 0.12, 1);
    this.speed += clamp(
      want - this.speed,
      -dt * (escaping ? 6 : 2.2),
      dt * (escaping ? 5 : 1.1),
    );
    const most = escaping ? 6 : 2.6,
      spin = down > 0.3 ? 0 : clamp(left * (escaping ? 6 : 3.2), -most, most);
    this.turn += clamp(spin - this.turn, -dt * most * 6, dt * most * 6);
    this.heading += this.turn * dt;
    const x = this.x + Math.cos(this.heading) * this.speed * dt,
      z = this.z - Math.sin(this.heading) * this.speed * dt;
    // Never into anything, except on its own way under a bench.
    if (
      this.ground.free(x, z) ||
      !this.ground.free(this.x, this.z) ||
      this.nearRoof(x, z)
    ) {
      this.x = x;
      this.z = z;
      this.stuck = 0;
    } else {
      this.speed = 0;
      if ((this.stuck += dt) > 0.5) {
        this.stuck = 0;
        if (escaping) this.route = [];
        else this.setOut();
      }
    }

    // Sit or lie down once it stands right.
    const settled =
      this.doing === 'resting' && Math.abs(left) < 0.12 && this.speed < 0.03;
    const lying = this.lying(now),
      pace = dt / (escaping || !settled ? 0.7 : 1.5);
    this.sit = clamp(this.sit + (settled && !lying ? pace : -pace), 0, 1);
    this.lie = clamp(this.lie + (settled && lying ? pace : -pace), 0, 1);
    this.look(dt, nearest, people[0]);
  }

  private nearRoof(x: number, z: number): boolean {
    return this.places.some(
      (p) => p.shelter && Math.hypot(p.at[0] - x, p.at[1] - z) < 0.7,
    );
  }

  private underRoof(): boolean {
    const p = this.places[this.goal]!;
    return p.shelter && Math.hypot(p.at[0] - this.x, p.at[1] - this.z) < 0.3;
  }

  private look(dt: number, nearest: number, player: Walker | undefined): void {
    let yaw = 0,
      pitch = 0;
    const toward = player
      ? turnBetween(
          this.heading,
          headingTo(player[0] - this.x, player[1] - this.z),
        )
      : Math.PI;
    if (
      player &&
      nearest < 5 &&
      Math.abs(toward) < 1.9 &&
      this.doing !== 'walking'
    ) {
      yaw = clamp(toward, -1.25, 1.25);
      pitch = clamp(Math.atan2(1.25, nearest) * 0.8, 0, 0.6);
    } else if (this.doing === 'resting') {
      // Something new to look at every few seconds.
      if ((this.glance -= dt) < 0) {
        const n = Math.floor(this.age * 10);
        this.glance = 1.6 + 4 * chance(n, 5);
        this.glanceYaw = (chance(n, 6) - 0.5) * (this.lie > 0.5 ? 1.2 : 1.9);
      }
      yaw = this.glanceYaw;
      pitch = Math.sin(this.glanceYaw * 7) * 0.12;
    } else yaw = clamp(this.turn * 0.25, -0.5, 0.5);
    const share = 1 - Math.exp(-dt * 5);
    this.lookYaw += (yaw - this.lookYaw) * share;
    this.lookPitch += (pitch - this.lookPitch) * share;
  }
}
