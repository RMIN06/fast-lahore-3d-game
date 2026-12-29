import { POSE_STATES, SAMPLE_MS } from '../protocol';
import type { PoseState, Sample } from '../protocol';
import { ahead, drives, GAP_MS, HOLE_MS, jumped, moves } from './ahead';

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: PoseState;
  /** Of the vehicle, at the wheel. */
  colour?: number | undefined;
}

/**
 * Friends are shown a little in the past, so that the next news is there before it is
 * needed. How far is found out from the news itself: short on a good line.
 */
export const FIRST_DELAY_MS = 300;
const LEAST_MS = 130,
  MOST_MS = 600;
/** The last piece of the waiting is guessed (ahead.ts): most news comes in time anyway. */
const GUESSED_MS = 50;
/** This part of the news is in time; for the rest there is the guess. */
const IN_TIME = 0.8;
/** So many bundles tell what the line is like. */
const JUDGED = 32;
/** Off by more than this: set the clock anew instead of running faster or slower. */
const RESET_MS = 1000;
/** A page that was loaded again counts from 0; news that only came late is not so old. */
const ANEW_MS = 2500;
const MAX_KEPT = 64;
/** What the guess got wrong is taken back in this time (ms), or at once from here on (m). */
const SOFT_MS = 130,
  SOFT_M = 4;
/** Not faster than this (m/ms), and this part of his own speed on top. */
const PULL = 0.0006,
  PULL_MOVING = 0.3;
/** An act that came too late is still seen, for so long (ms). */
const OWED_MS = 700;
/** No news in the middle of a step: the legs stop (ms). */
const STALE_MS = 300;
const ACTS: readonly PoseState[] = ['jump', 'kick', 'swing'];

const turnOf = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));
const clamp = (v: number, least: number, most: number) =>
  Math.min(most, Math.max(least, v));

/** Speed at `b`, where two pieces of the way meet (m/ms): of both, the shorter counts more. */
const speedAt = (
  a: Sample | undefined,
  b: Sample,
  c: Sample | undefined,
  i: 1 | 2 | 3,
): number => {
  const before = a && b[0] - a[0] <= HOLE_MS && !jumped(a, b) ? b[0] - a[0] : 0;
  const after = c && c[0] - b[0] <= HOLE_MS && !jumped(b, c) ? c[0] - b[0] : 0;
  const s = before ? (b[i] - a![i]) / before : 0;
  const u = after ? (c![i] - b[i]) / after : 0;
  if (!before || !after) return s + u;
  return (s * after + u * before) / (before + after);
};

/** Between `a` and `b` (f 0..1) without a corner where the pieces meet. */
const between = (
  p: Sample | undefined,
  a: Sample,
  b: Sample,
  c: Sample | undefined,
  i: 1 | 2 | 3,
  f: number,
): number => {
  const ff = f * f,
    fff = ff * f,
    h = 2 * fff - 3 * ff + 1,
    span = b[0] - a[0];
  return (
    h * a[i] +
    (1 - h) * b[i] +
    (fff - 2 * ff + f) * span * speedAt(p, a, b, i) +
    (fff - ff) * span * speedAt(a, b, c, i)
  );
};

/** The way of one friend, made smooth out of samples that arrive unevenly. */
export class Track {
  /** In the order of their time; the two before the shown moment stay. */
  private samples: Sample[] = [];
  /** Own clock minus the clock of the friend, for each of the last bundles. */
  private readonly clocks: number[] = [];
  /** The smallest of them: the quickest message knows the clock best. */
  private offset = 0;
  /** How long there was nothing new when a bundle came (ms). */
  private readonly waits: number[] = [];
  private wanted = FIRST_DELAY_MS;
  /** Moment of the friend that is shown now. */
  private shown = 0;
  private asked?: number | undefined;
  /** What is still to be taken back of a wrong guess. */
  private readonly off = { x: 0, y: 0, z: 0, yaw: 0 };
  /** The place without what is taken back, and its speed (m/ms). */
  private readonly raw = { x: 0, z: 0 };
  private vx = 0;
  private vz = 0;
  private speed = 0;
  private readonly was: TrackPoint = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    state: 'idle',
  };
  private readonly is: TrackPoint = { ...this.was };
  /** An act whose news came when its moment was over. */
  private owed: { state: PoseState; until: number } | undefined;

  /** So far in the past he is shown now, beside the way of the news (ms). */
  get delay(): number {
    return this.wanted;
  }

  /** `now` in ms, from the same clock as in `at`. */
  push(news: readonly Sample[], now: number) {
    const newest = news.at(-1);
    if (!newest) return;
    let known = this.samples.at(-1);
    const clock = now - newest[0];
    // The friend's page was loaded again: his clock starts anew.
    if (known && newest[0] < known[0] && clock - this.offset > ANEW_MS) {
      this.samples = [];
      this.clocks.length = this.waits.length = 0;
      known = undefined;
    }
    const fresh = !known;
    const before = !fresh && this.asked !== undefined && this.where(this.was);
    if (!known || newest[0] > known[0]) {
      this.clocks.push(clock);
      if (this.clocks.length > JUDGED) this.clocks.shift();
      this.offset = Math.min(...this.clocks);
      this.judge(known, news, now);
    }
    if (fresh) this.asked = undefined;
    for (const s of news) this.put(s);
    if (this.samples.length > MAX_KEPT)
      this.samples.splice(0, this.samples.length - MAX_KEPT);
    if (!before || !this.where(this.is)) return;
    // Where he is drawn stays; the way from there to the truth is made softly.
    const { off, was, is } = this;
    const x = off.x + was.x - is.x,
      y = off.y + was.y - is.y,
      z = off.z + was.z - is.z;
    const far = Math.hypot(x, y, z);
    if (
      far > SOFT_M ||
      (was.colour === undefined) !== (is.colour === undefined)
    )
      return this.settle();
    off.x = x;
    off.y = y;
    off.z = z;
    off.yaw = turnOf(0, off.yaw + was.yaw - is.yaw);
  }

  private settle() {
    this.off.x = this.off.y = this.off.z = this.off.yaw = 0;
  }

  /** Takes back a part of the wrong guess: never so fast that he seems to be pulled. */
  private soften(passed: number) {
    const { off } = this;
    const far = Math.hypot(off.x, off.y, off.z);
    const k = Math.exp(-passed / SOFT_MS);
    // Against his way it only makes him slower, as long as he goes at all.
    const { vx, vz, speed } = this;
    const against = far > 0 && off.x * vx + off.z * vz > 0.5 * far * speed;
    const most =
      (against ? Math.max(0.0003, 0.8 * speed) : PULL + PULL_MOVING * speed) *
      passed;
    const left = far * (1 - k) > most ? 1 - most / far : k;
    off.x *= left;
    off.y *= left;
    off.z *= left;
    off.yaw *= k;
  }

  /** Into the row by its time: on a bad way later news may come first. */
  private put(s: Sample) {
    const { samples } = this;
    let i = samples.length;
    while (i > 0 && samples[i - 1]![0] > s[0]) i -= 1;
    if (samples[i - 1]?.[0] === s[0]) return;
    samples.splice(i, 0, s);
    const act = POSE_STATES[s[5]]!;
    if (
      s[0] < this.shown &&
      this.shown - s[0] < OWED_MS &&
      ACTS.includes(act) &&
      POSE_STATES[samples[i - 1]?.[5] ?? 0] !== act
    )
      this.owed = { state: act, until: s[0] + OWED_MS };
  }

  /** How far in the past must he be shown, so that there is mostly news in time? */
  private judge(
    known: Sample | undefined,
    news: readonly Sample[],
    now: number,
  ) {
    if (!known) return;
    const first = news.find((s) => s[0] > known[0]);
    // Whoever stands says nothing: that is no waiting.
    if (!first || first[0] - known[0] > GAP_MS || !moves(known)) return;
    const { waits } = this;
    waits.push(now - this.offset - known[0]);
    if (waits.length > JUDGED) waits.shift();
    if (waits.length < 4) return;
    const sorted = [...waits].sort((a, b) => a - b);
    this.wanted = clamp(
      sorted[Math.floor((sorted.length - 1) * IN_TIME)]! - GUESSED_MS,
      LEAST_MS,
      MOST_MS,
    );
  }

  /** Writes the place at `now` into `out`; false as long as nothing is known. */
  at(now: number, out: TrackPoint): boolean {
    const { samples, off } = this;
    if (!samples.length) return false;
    const target = now - this.offset - this.wanted;
    const away = target - this.shown;
    const passed = now - (this.asked ?? now);
    if (this.asked === undefined || Math.abs(away) > RESET_MS + passed) {
      this.shown = target;
      this.settle();
    } else {
      const rest = away - passed;
      // So little faster or slower is not seen.
      this.shown += passed * (1 + clamp(rest / 1200, -0.12, 0.12));
      this.soften(passed);
    }
    this.asked = now;
    // Two before the moment are needed for the bend of the way.
    while (samples.length > 3 && samples[3]![0] <= this.shown) samples.shift();
    const { x, z } = this.raw;
    this.where(out);
    if (passed > 0) {
      this.vx += (clamp((out.x - x) / passed, -0.03, 0.03) - this.vx) * 0.2;
      this.vz += (clamp((out.z - z) / passed, -0.03, 0.03) - this.vz) * 0.2;
      this.speed = Math.min(
        Math.hypot(this.vx, this.vz),
        Math.hypot(out.x - x, out.z - z) / passed,
      );
    }
    this.raw.x = out.x;
    this.raw.z = out.z;
    out.x += off.x;
    out.y += off.y;
    out.z += off.z;
    out.yaw += off.yaw;
    const { owed } = this;
    if (owed) {
      if (this.shown > owed.until || ACTS.includes(out.state))
        this.owed = undefined;
      else out.state = owed.state;
    }
    return true;
  }

  /** The place at the shown moment, as the samples say it. */
  private where(out: TrackPoint): boolean {
    const { samples, shown } = this;
    let i = samples.length - 1;
    while (i > 0 && samples[i]![0] > shown) i -= 1;
    const a = samples[i];
    if (!a) return false;
    const b = samples[i + 1];
    const p = samples[i - 1];
    if (!b) {
      const guessed = ahead(samples[i - 2], p, a, shown - a[0], out);
      out.colour = a[6];
      out.state = POSE_STATES[a[5]]!;
      // No news in the middle of a step: stop the legs.
      if (
        shown > a[0] + STALE_MS &&
        (!guessed || shown > a[0] + 2 * STALE_MS) &&
        (out.state === 'walk' || out.state === 'run')
      )
        out.state = 'idle';
      return true;
    }
    const gap = b[0] - a[0];
    // A longer gap means that nothing was sent because he stood still; or the news is lost.
    const went =
      moves(a) &&
      gap <= HOLE_MS &&
      (!drives(a) || !p || a[1] !== p[1] || a[3] !== p[3]);
    const from = gap > GAP_MS && !went ? b[0] - SAMPLE_MS : a[0];
    const span = b[0] - from;
    const f = shown < from ? 0 : jumped(a, b) ? 0 : (shown - from) / span;
    if (f <= 0 || f > 1) {
      out.x = a[1];
      out.y = a[2];
      out.z = a[3];
    } else {
      const c = samples[i + 2];
      const smooth = from === a[0] && moves(a) && moves(b);
      out.x = smooth ? between(p, a, b, c, 1, f) : a[1] + (b[1] - a[1]) * f;
      out.y = smooth ? between(p, a, b, c, 2, f) : a[2] + (b[2] - a[2]) * f;
      out.z = smooth ? between(p, a, b, c, 3, f) : a[3] + (b[3] - a[3]) * f;
    }
    out.yaw = a[4] + turnOf(a[4], b[4]) * Math.max(0, f);
    // The moment before something else begins is sent as well, so it began near `b`.
    const next = shown > b[0] - Math.min(SAMPLE_MS, gap) / 2 && !jumped(a, b);
    out.state = POSE_STATES[next ? b[5] : a[5]]!;
    out.colour = next ? b[6] : a[6];
    return true;
  }
}
