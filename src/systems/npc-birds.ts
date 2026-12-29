import { hash, rng } from './npc';
import type { Vec3 } from './npc';

// A small flock on the lawns: it pecks and hops, flies up when somebody comes too
// near and comes down on another lawn. Gone at night and in the rain. Pure logic on
// plain numbers; src/world/npc-birds.ts draws it. Nothing is allocated per frame.

export interface GroundBird {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0 on the ground with folded wings, 1 in the air. */
  fly: number;
  /** 0..1: how far the beak is at the ground. */
  peck: number;
  /** 0..1, its own rhythm. */
  own: number;
}

interface Own extends GroundBird {
  state: 'ground' | 'waits' | 'flies' | 'away';
  t: number;
  /** Of the next hop or peck. */
  next: number;
  hop: number;
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  long: number;
  high: number;
}

export interface Walks {
  x: number;
  y: number;
  z: number;
  /** m/s */
  speed: number;
}

/** They fly up from somebody who walks this near (m), and further for each m/s. */
export const SHY = 2.6,
  SHY_FAST = 0.75;
/** Nobody of the crowd frightens them from further than this (m). */
const SHY_CROWD = 1.6;
/** The flock spreads over so much lawn (m). */
const SPREAD = 2.6;
/** The next lawn is so far from people (m), and at least this far from the last one. */
const CALM = 13,
  FAR = 11;
/** Beyond this nobody sees them: they may come down nearer to the player (m). */
const SEEN = 48;
const SPEED = 7.5;
/** Hours in which birds are about (minutes after midnight). */
const DAY = [6 * 60 + 15, 17 * 60 + 40] as const;

export class BirdMind {
  readonly birds: readonly GroundBird[];
  private readonly own: Own[];
  private readonly roll = rng(hash('birds'));
  private spot = -1;
  /** Seconds since somebody was looked for. */
  private looked = 0;
  /** Times the flock flew up, for tests. */
  flights = 0;

  constructor(
    /** Places on the lawns. */
    private readonly spots: readonly Vec3[],
    /** Height of the ground. */
    private readonly ground: (x: number, z: number) => number,
    count = 11,
  ) {
    this.own = Array.from({ length: count }, (_, i) => ({
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      fly: 0,
      peck: 0,
      own: (i * 0.618) % 1,
      state: 'away' as const,
      t: 0,
      next: 0,
      hop: 0,
      fromX: 0,
      fromY: 0,
      fromZ: 0,
      toX: 0,
      toY: 0,
      toZ: 0,
      long: 1,
      high: 1,
    }));
    this.birds = this.own;
  }

  /** Is any of them to be drawn? */
  get visible(): boolean {
    return this.spot >= 0;
  }

  private choose(player: Walks): number {
    let best = -1,
      least = Infinity;
    for (let i = 0; i < this.spots.length; i += 1) {
      const [x, , z] = this.spots[i]!;
      const d = Math.hypot(x - player.x, z - player.z);
      const last = this.spots[this.spot];
      if (d < CALM || d > SEEN) continue;
      if (last && Math.hypot(x - last[0], z - last[2]) < FAR) continue;
      const taste = Math.abs(d - 20) + this.roll() * 14;
      if (taste < least) [best, least] = [i, taste];
    }
    return best;
  }

  private place(b: Own, spot: Vec3): void {
    const a = this.roll() * 2 * Math.PI,
      r = Math.sqrt(this.roll()) * SPREAD;
    b.toX = spot[0] + Math.cos(a) * r;
    b.toZ = spot[2] + Math.sin(a) * r;
    b.toY = this.ground(b.toX, b.toZ);
  }

  private flee(player: Walks, home: boolean): void {
    this.flights += 1;
    const next = home ? -1 : this.choose(player);
    const spot = this.spots[next];
    const a = this.roll() * 2 * Math.PI;
    for (const b of this.own) {
      if (b.state === 'away') continue;
      b.fromX = b.x;
      b.fromY = b.y;
      b.fromZ = b.z;
      if (spot) this.place(b, spot);
      else {
        // Into the trees, out of sight.
        b.toX = b.x + Math.cos(a + b.own * 0.5) * 60;
        b.toZ = b.z + Math.sin(a + b.own * 0.5) * 60;
        b.toY = b.y + 26;
      }
      b.long =
        Math.hypot(b.toX - b.x, b.toZ - b.z) / (SPEED * (0.88 + b.own * 0.24));
      b.high = 2.6 + b.own * 2.2 + b.long * 0.35;
      b.state = 'waits';
      b.t = -b.own * 0.42;
    }
    if (spot) this.spot = next;
  }

  update(
    dt: number,
    player: Walks,
    crowd: readonly (readonly [number, number, number])[],
    scene: { minutes: number; wet: boolean },
  ): void {
    const day = !scene.wet && scene.minutes > DAY[0] && scene.minutes < DAY[1];
    this.looked += dt;
    if (this.spot < 0) {
      if (!day || this.looked < 1) return;
      this.looked = 0;
      const i = this.choose(player);
      if (i < 0) return;
      this.spot = i;
      for (const b of this.own) {
        this.place(b, this.spots[i]!);
        b.x = b.toX;
        b.y = b.toY;
        b.z = b.toZ;
        b.yaw = this.roll() * 6.28;
        b.fly = 0;
        b.state = 'ground';
        b.next = this.roll() * 3;
      }
      return;
    }
    let grounded = 0,
      away = 0,
      scared = false;
    const near = SHY + player.speed * SHY_FAST;
    for (const b of this.own) {
      if (b.state === 'away') away += 1;
      if (b.state !== 'ground') continue;
      grounded += 1;
      if (
        Math.abs(b.x - player.x) < near &&
        Math.abs(b.z - player.z) < near &&
        Math.abs(b.y - player.y) < 3 &&
        Math.hypot(b.x - player.x, b.z - player.z) < near
      )
        scared = true;
    }
    if (away === this.own.length) {
      this.spot = -1;
      return;
    }
    if (grounded && this.looked > 0.2) {
      this.looked = 0;
      const [hx, , hz] = this.spots[this.spot]!;
      for (const p of crowd) {
        if (
          Math.abs(p[0] - hx) > SPREAD + SHY_CROWD ||
          Math.abs(p[2] - hz) > SPREAD + SHY_CROWD
        )
          continue;
        for (const b of this.own)
          scared ||= Math.hypot(b.x - p[0], b.z - p[2]) < SHY_CROWD;
      }
      // The player went away: they are looked for nearer to them, unseen.
      if (
        grounded === this.own.length &&
        Math.hypot(hx - player.x, hz - player.z) > SEEN * 1.5
      ) {
        this.spot = -1;
        return;
      }
    }
    if (grounded === this.own.length && (scared || !day))
      this.flee(player, !day);
    for (const b of this.own) this.move(b, dt);
  }

  private move(b: Own, dt: number): void {
    b.t += dt;
    if (b.state === 'waits') {
      b.peck += (0 - b.peck) * Math.min(1, dt * 14);
      if (b.t >= 0) {
        b.state = 'flies';
        b.t = 0;
      }
      return;
    }
    if (b.state === 'flies') {
      const k = Math.min(1, b.t / b.long);
      // Quickly off the ground, slower down to it.
      const s = k * k * (3 - 2 * k) * 0.35 + k * 0.65;
      b.x = b.fromX + (b.toX - b.fromX) * s;
      b.z = b.fromZ + (b.toZ - b.fromZ) * s;
      const arc = Math.min(1, k * 4) * Math.min(1, (1 - k) * 3);
      b.y =
        b.fromY +
        (b.toY - b.fromY) * s +
        b.high * (arc * arc * (3 - 2 * arc)) +
        Math.sin(b.t * 3 + b.own * 9) * 0.12 * arc;
      b.yaw = Math.atan2(-(b.toX - b.fromX), -(b.toZ - b.fromZ));
      b.fly = Math.min(1, b.fly + dt * 7, k > 0.97 ? (1 - k) * 33 : 1);
      b.peck = 0;
      if (k >= 1) {
        b.fly = 0;
        b.state = b.toY - b.fromY > 15 ? 'away' : 'ground';
        b.t = 0;
        b.next = 0.4 + b.own;
        b.hop = 0;
      }
      return;
    }
    if (b.state !== 'ground') return;
    if (b.hop > 0) {
      // One hop of a hand's length.
      const step = Math.min(b.hop, dt * 1.1);
      b.hop -= step;
      b.x -= Math.sin(b.yaw) * step;
      b.z -= Math.cos(b.yaw) * step;
      const h = b.hop % 0.16;
      b.y = this.ground(b.x, b.z) + h * (0.16 - h) * 6;
      b.peck = 0;
    } else {
      // Head down for a moment, up again to look round.
      const goal = b.t < b.next * 0.45 && b.next > 0.7 ? 1 : 0;
      const beat = goal ? 0.6 + 0.4 * Math.sin(b.t * 17) : 0;
      b.peck += (beat - b.peck) * Math.min(1, dt * 18);
    }
    if (b.t > b.next) {
      b.t = 0;
      b.next = 0.5 + this.roll() * 2.4;
      if (this.roll() < 0.6) {
        b.hop = 0.16 * (1 + Math.floor(this.roll() * 3));
        // Not away from the others.
        const [hx, , hz] = this.spots[this.spot]!;
        const out = Math.hypot(b.x - hx, b.z - hz) > SPREAD;
        b.yaw = out
          ? Math.atan2(-(hx - b.x), -(hz - b.z))
          : b.yaw + (this.roll() - 0.5) * 2.4;
      }
    }
  }
}
