import { POSE_STATES } from '../protocol';
import type { PoseState, Sample } from '../protocol';
import type { TrackPoint } from './track';

// Only for tests: a bad line on this computer, and a friend whose true way is
// known, so that "smooth" and "late" are numbers. docs/MULTIPLAYER.md has them.

/** Same luck in every run. */
export const luck = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export interface LineKind {
  /** One way, sender to receiver (ms). */
  delay: number;
  /** Up to so much more, another for every message (ms). */
  jitter: number;
  /** Part of the messages that is lost, 0..1. */
  loss: number;
  /**
   * As a web socket does it: nothing is lost for good and nothing overtakes, a lost
   * message comes this much later and all after it wait. Without it messages are
   * really gone and the rest comes in any order.
   */
  again?: number | undefined;
}
export const GOOD: LineKind = { delay: 40, jitter: 10, loss: 0, again: 300 };
export const BAD: LineKind = { delay: 150, jitter: 60, loss: 0.03, again: 450 };
export const MIXED: LineKind = { delay: 150, jitter: 60, loss: 0.03 };

/** A line that delays, drops and mixes. */
export class RoughLine<T> {
  private readonly road: { at: number; data: T }[] = [];
  private free = 0;
  constructor(
    private readonly kind: LineKind,
    private readonly random: () => number,
  ) {}
  send(data: T, now: number) {
    const { delay, jitter, loss, again } = this.kind;
    let at = now + delay + this.random() * jitter;
    const lost = this.random() < loss;
    if (again === undefined) {
      if (lost) return;
    } else {
      if (lost) at += again;
      at = this.free = Math.max(at, this.free);
    }
    this.road.push({ at, data });
    this.road.sort((a, b) => a.at - b.at);
  }
  arrived(now: number): T | undefined {
    return this.road[0] && this.road[0].at <= now
      ? this.road.shift()!.data
      : undefined;
  }
}

export interface Truth {
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: PoseState;
  colour?: number;
}
/** What the friend does, one part after the other. */
interface Part {
  seconds: number;
  speed?: number;
  /** Turns while going (rad/s), or at once at the beginning (rad). */
  curve?: number;
  turn?: number;
  does?: 'jump' | 'kick' | 'swing' | 'sit';
}
/** On foot as the keys do it: full speed at once, sharp corners, sudden stops. */
export const ON_FOOT: readonly Part[] = [
  { seconds: 1.5 },
  { seconds: 2.5, speed: 1.8 },
  { seconds: 1.6, speed: 1.8, turn: 1.57 },
  { seconds: 0.8 },
  { seconds: 2.4, speed: 4.6, turn: -0.8 },
  { seconds: 3, speed: 4.6, curve: 0.9 },
  { seconds: 0.7, speed: 4.6, does: 'jump' },
  { seconds: 1.2, speed: 4.6 },
  { seconds: 0.5 },
  { seconds: 0.7, does: 'kick' },
  { seconds: 0.6 },
  { seconds: 1.2, speed: 1.8, turn: 3.1 },
  { seconds: 1.5, speed: 1.8, turn: -1.2 },
  { seconds: 0.4 },
  { seconds: 0.8, does: 'swing' },
  { seconds: 1, speed: 4.6, turn: 0.6 },
  { seconds: 1, speed: 4.6, turn: 1.57 },
  { seconds: 1, speed: 4.6, turn: 1.57 },
  { seconds: 0.7, does: 'jump' },
  { seconds: 1.8, does: 'sit' },
];
/** At the wheel: speeds up, brakes and turns, never at once. */
export const DRIVING: readonly Part[] = [
  { seconds: 1 },
  { seconds: 4, speed: 14 },
  { seconds: 3, speed: 9, curve: 0.6 },
  { seconds: 3, speed: 14, curve: -0.4 },
  { seconds: 2.5, speed: 0 },
  { seconds: 1.2, speed: 0 },
  { seconds: 3, speed: 8, curve: 0.7 },
  { seconds: 2, speed: 0 },
];
const SEDAN = POSE_STATES.indexOf('sedan');

/** The true way in steps of 1/120 s. */
export function wayOf(parts: readonly Part[], times: number): Truth[] {
  const dt = 1 / 120;
  const drives = parts === DRIVING;
  const out: Truth[] = [];
  let x = 0,
    z = 0,
    way = 0,
    yaw = 0,
    v = 0;
  for (let n = 0; n < times; n += 1)
    for (const p of parts) {
      way += p.turn ?? 0;
      const steps = Math.round(p.seconds / dt);
      for (let i = 0; i < steps; i += 1) {
        const wanted = p.speed ?? 0;
        if (drives) v += Math.min(4 * dt, Math.max(-7 * dt, wanted - v));
        else v = wanted;
        way += (p.curve ?? 0) * dt * (drives ? Math.min(1, v / 4) : 1);
        // Forward is -z at yaw 0 on foot, +x at the wheel.
        x += (drives ? Math.cos(way) : -Math.sin(way)) * v * dt;
        z += (drives ? -Math.sin(way) : -Math.cos(way)) * v * dt;
        const off = Math.atan2(Math.sin(way - yaw), Math.cos(way - yaw));
        yaw += drives ? off : off * Math.min(1, dt * 12);
        const t = i * dt;
        const jumps = p.does === 'jump';
        out.push({
          x,
          z,
          yaw,
          y: jumps ? Math.max(0, 3.4 * t - 4.905 * t * t) : 0,
          state: drives
            ? 'sedan'
            : jumps
              ? t > 0.12 && t < 0.69
                ? 'jump'
                : v > 3
                  ? 'run'
                  : 'idle'
              : (p.does ?? (v > 3 ? 'run' : v > 0.25 ? 'walk' : 'idle')),
          ...(drives && { colour: 0xffffff }),
        });
      }
    }
  return out;
}
export const truthAt = (way: readonly Truth[], ms: number): Truth =>
  way[Math.min(way.length - 1, Math.max(0, Math.round((ms / 1000) * 120)))]!;

const short = (v: number) => Math.round(v * 100) / 100;
export function sampleOf(way: readonly Truth[], ms: number): Sample {
  const p = truthAt(way, ms);
  const s = [
    Math.floor(ms),
    short(p.x),
    short(p.y),
    short(p.z),
    short(Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw))),
    p.colour === undefined ? POSE_STATES.indexOf(p.state) : SEDAN,
  ] as unknown as Sample;
  if (p.colour !== undefined) s[6] = p.colour;
  return s;
}

export interface Report {
  /** Shown so much later than it was (ms). */
  lag: number;
  /** Off the true way at that moment (m): on average, and of the worst 1 %. */
  off: number;
  off99: number;
  /** Away from where the friend really is now (m). */
  away: number;
  /** Pictures in a minute in which the body moves clearly faster than he ever does there. */
  jumps: number;
  /** The worst speed beyond his own (m/s). */
  hurry: number;
  /** Pictures in a minute in which it goes back. */
  back: number;
  /** Turned wrong (rad), of the worst 1 %. */
  turned99: number;
  /** Kicks, jumps and so on: all, those never seen, and the worst delay beyond `lag` (ms). */
  acts: number;
  missed: number;
  actLate: number;
  /** Sent in a second. */
  messages: number;
  bytes: number;
}

export interface Teller {
  /** Called in every picture. */
  tell: (now: number, sample: () => Sample) => Sample[] | undefined;
}
export interface Shower {
  push: (samples: readonly Sample[], now: number) => void;
  at: (now: number, out: TrackPoint) => boolean;
}

/** One friend walks, the other looks: 60 pictures a second on both sides. */
export function watch(
  parts: readonly Part[],
  kind: LineKind,
  teller: Teller,
  shower: Shower,
  seed = 1,
  times = 4,
): Report {
  const way = wayOf(parts, times);
  const total = (way.length / 120) * 1000;
  const random = luck(seed);
  const line = new RoughLine<string>(kind, random);
  const seen: (TrackPoint & { now: number })[] = [];
  let messages = 0,
    bytes = 0;
  const FRAME = 1000 / 60;
  for (let now = 0; now < total; now += FRAME) {
    const out = teller.tell(now, () => sampleOf(way, now));
    if (out) {
      const text = JSON.stringify({ t: 'move', s: out });
      messages += 1;
      bytes += text.length;
      line.send(text, now);
    }
    for (let m; (m = line.arrived(now));)
      shower.push((JSON.parse(m) as { s: Sample[] }).s, now);
    const p: TrackPoint = { x: 0, y: 0, z: 0, yaw: 0, state: 'idle' };
    if (shower.at(now, p)) seen.push({ ...p, now });
  }
  const mean = (all: number[]) => all.reduce((s, v) => s + v, 0) / all.length;
  const worst = (all: number[]) =>
    [...all].sort((a, b) => a - b)[Math.floor(all.length * 0.99)]!;
  // The first two seconds find the clock.
  const later = seen.filter((s) => s.now > 2000);
  const offAt = (lag: number, s: TrackPoint & { now: number }) => {
    const t = truthAt(way, s.now - lag);
    return Math.hypot(t.x - s.x, t.y - s.y, t.z - s.z);
  };
  let lag = 0,
    best = Infinity;
  for (let l = 0; l < 1200; l += 10) {
    const e = mean(later.map((s) => offAt(l, s)));
    if (e < best) [best, lag] = [e, l];
  }
  let jumps = 0,
    hurry = 0,
    back = 0;
  for (let i = 1; i < later.length; i += 1) {
    const a = later[i - 1]!,
      b = later[i]!;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const step = Math.hypot(dx, dz);
    // The fastest and the ways he goes anywhere near this moment.
    let most = 0,
      along = -Infinity;
    for (let t = b.now - lag - 250; t <= b.now - lag + 250; t += FRAME) {
      const p = truthAt(way, t - FRAME),
        q = truthAt(way, t);
      const go = Math.hypot(q.x - p.x, q.z - p.z);
      most = Math.max(most, go);
      if (go > 0.004)
        along = Math.max(
          along,
          (dx * (q.x - p.x) + dz * (q.z - p.z)) / go / (step || 1),
        );
    }
    if (step > most * 1.4 + 0.012) {
      jumps += 1;
    }
    hurry = Math.max(hurry, (step - most) * 60);
    if (step > 0.006 && along < -0.3 && along > -Infinity) back += 1;
  }
  const minutes = later.length / 3600;
  // When an act begins, truly and in the picture.
  const begins = (all: readonly { state: PoseState }[]) =>
    all.flatMap((s, i) =>
      i &&
      s.state !== all[i - 1]!.state &&
      ['jump', 'kick', 'swing', 'sit'].includes(s.state)
        ? [i]
        : [],
    );
  const truly = begins(way)
    .map((i) => ({ at: (i / 120) * 1000, state: way[i]!.state }))
    .filter((a) => a.at > 2000 && a.at < total - 1500);
  const shown = begins(later).map((i) => later[i]!);
  let found = 0,
    actLate = 0;
  for (const a of truly) {
    const s = shown.find(
      (x) =>
        x.state === a.state && x.now > a.at + lag - 250 && x.now < a.at + 1500,
    );
    if (!s) continue;
    found += 1;
    actLate = Math.max(actLate, s.now - a.at - lag);
  }
  return {
    lag,
    off: best,
    off99: worst(later.map((s) => offAt(lag, s))),
    away: mean(later.map((s) => offAt(0, s))),
    jumps: jumps / minutes,
    hurry,
    back: back / minutes,
    turned99: worst(
      later.map((s) => {
        const d = truthAt(way, s.now - lag).yaw - s.yaw;
        return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
      }),
    ),
    acts: truly.length,
    missed: truly.length - found,
    actLate,
    messages: (messages / total) * 1000,
    bytes: (bytes / total) * 1000,
  };
}
export const line = (name: string, r: Report) =>
  `${name.padEnd(16)} lag ${r.lag} ms  off ${r.off.toFixed(3)} / ${r.off99.toFixed(2)} m  away ${r.away.toFixed(2)} m  jumps ${r.jumps.toFixed(1)} (+${r.hurry.toFixed(1)} m/s)  back ${r.back.toFixed(1)}  turned ${r.turned99.toFixed(2)}  acts ${r.acts - r.missed}/${r.acts} +${r.actLate.toFixed(0)} ms  ${r.messages.toFixed(2)} msg/s ${r.bytes.toFixed(0)} B/s`;
