import { FAST, GUESS } from './futsal-wire';

// Friends on another computer without jumps. Their places come some times a
// second and never evenly. So they are drawn a little in the past, between two
// places that are both known; only when the next one is late their way is
// guessed for a moment. Pure logic, metres and seconds.

/** At most so far in the past, also on a very uneven line (s). */
const MOST = 0.45;
/** This many messages say how even a line is. */
const COUNTED = 16;
/** The clock of the picture goes this much faster or slower to stay behind. */
const HASTE = 0.12;
/**
 * After a pause of your own page it catches up at once: from this late on (s),
 * quicker the later it is (1/s), up to this much faster than time (share). The
 * men still run there and do not jump: that is for `stride`.
 */
const LATE = 0.12,
  CATCH = 9,
  RACE = 4;
/** Later than this (s) is no unevenness of the line: your page stood still. */
const PAUSE = 0.1;
/**
 * So many messages in a row all came later than any before by this much (s): his
 * page stood still for a moment, or the line is slower now. That is no unevenness.
 */
const SHIFTED = 5,
  SHIFT = 0.1;
/** Nobody runs faster; a small gap is never closed faster than this (m/s). */
export const SPRINT = 5.5;
/** From here on it is more important to be at the right place (m), more and more (1/s). */
const FAR = 0.8,
  FAR_PAUSED = 0.5;
const HURRY = 9;
/** So long after a pause of your own page everybody may be quicker than people run (s). */
const PAUSED = 0.5;

/**
 * The line of one sender: which moment of his clock is drawn now. It is just so
 * far behind that the next message has nearly always come before it is needed.
 */
export class Line {
  private readonly offs: number[] = [];
  private readonly needs: number[] = [];
  private sent = -Infinity;
  /** The moment on his clock that is drawn. */
  at = NaN;
  private rush = 0;
  /** Your own page stood still a moment ago: what is drawn catches up. */
  get paused() {
    return this.rush > 0;
  }

  /** A message of his moment `sent` has come `now`. False: his clock began anew. */
  hear(sent: number, now: number): boolean {
    const { offs, needs } = this;
    const off = now - sent;
    let same = true;
    // His page was loaded again, or the line stood still for long.
    if (off > this.quickest + 1.5 || off < this.quickest - 1.5) {
      offs.length = needs.length = 0;
      this.sent = -Infinity;
      this.at = NaN;
      same = false;
    }
    if (offs.push(off) > COUNTED) offs.shift();
    if (this.sent > -Infinity) {
      if (needs.push(sent - this.sent + off - this.quickest) > COUNTED)
        needs.shift();
    }
    this.sent = sent;
    const lately = Math.min(...offs.slice(-SHIFTED));
    if (offs.length > SHIFTED && lately > this.quickest + SHIFT) {
      const shift = lately - this.quickest;
      offs.splice(0, offs.length - SHIFTED);
      // The pause itself is over: only what came after it says how even the line is.
      const after = needs.slice(1 - SHIFTED);
      needs.length = 0;
      for (const need of after) needs.push(need - shift);
    }
    return same;
  }
  private get quickest() {
    return this.offs.length ? Math.min(...this.offs) : NaN;
  }
  /** So far in the past everybody of this sender is drawn (s). */
  get behind(): number {
    // One late message alone does not count.
    let most = 0,
      second = 0;
    for (const n of this.needs)
      if (n > most) {
        second = most;
        most = n;
      } else if (n > second) second = n;
    return Math.min(MOST, (this.needs.length > 4 ? second : most) + 0.02);
  }
  /** The picture goes on by dt. */
  step(dt: number, now: number) {
    const { quickest } = this;
    if (Number.isNaN(quickest)) return;
    const want = now - quickest - this.behind;
    this.rush = want - this.at > PAUSE ? PAUSED : this.rush - dt;
    if (!(Math.abs(want - this.at) < 0.6)) {
      this.at = want;
      return;
    }
    this.at += dt;
    const late = want - this.at;
    const haste = Math.min(RACE, HASTE + Math.max(0, late - LATE) * CATCH);
    this.at += Math.min(haste * dt, Math.max(-HASTE * dt, late));
  }
}

/** Somebody, or the ball, at one moment of the sender's clock. */
export interface Mark {
  at: number;
  /** Kick-offs before it: from one to the next nobody walks. */
  c: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  wx: number;
  wy: number;
  wz: number;
  /** What the body does, and how far that is (s); 0: nothing. */
  motion: number;
  t: number;
  /** A man reaches for the ball; the ball rolls. */
  on: boolean;
}
export const newMark = (is: Partial<Mark> = {}): Mark => ({
  at: 0,
  c: 0,
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  wx: 0,
  wy: 0,
  wz: 0,
  motion: 0,
  t: 0,
  on: false,
  ...is,
});

const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Farther apart than anybody runs or flies in between: he was put there. */
const isJump = (m: Mark, to: Mark) =>
  m.c !== to.c ||
  Math.hypot(to.x - m.x, to.z - m.z) >
    2.5 +
      Math.max(Math.hypot(m.vx, m.vz), Math.hypot(to.vx, to.vz)) *
        (to.at - m.at);

/** The last places of one man, or of the ball. */
export class Track {
  private readonly marks: Mark[] = [];
  /** The sender whose clock the marks have. */
  line: Line | undefined;

  clear() {
    this.marks.length = 0;
  }
  /** Only what was after this kick-off counts. */
  keep(c: number) {
    const { marks } = this;
    while (marks.length && marks[0]!.c !== c) marks.shift();
  }
  get newest(): Mark | undefined {
    return this.marks.at(-1);
  }
  add(line: Line, m: Mark) {
    if (line !== this.line) this.clear();
    this.line = line;
    const { marks } = this;
    if (m.at <= (marks.at(-1)?.at ?? -Infinity)) return;
    marks.push(m);
    while (marks.length > 2 && marks[1]!.at < line.at - 0.1) marks.shift();
    if (marks.length > 24) marks.shift();
  }

  /**
   * How it was at the moment `at`. Returns the seconds since the newest news
   * (0 between two of them), and -1 when nothing is known.
   */
  at(out: Mark, at: number): number {
    const { marks } = this;
    let i = marks.length - 1;
    if (i < 0 || Number.isNaN(at)) return -1;
    while (i > 0 && marks[i]!.at > at) i -= 1;
    const m = marks[i]!,
      to = marks[i + 1];
    Object.assign(out, m);
    const gone = at - m.at;
    if (gone <= 0) return 0;
    if (m.motion) out.t = m.t + gone;
    if (!to) return gone;
    if (isJump(m, to)) return 0;
    const k = gone / (to.at - m.at);
    out.x += (to.x - m.x) * k;
    out.y += (to.y - m.y) * k;
    out.z += (to.z - m.z) * k;
    out.vx += (to.vx - m.vx) * k;
    out.vy += (to.vy - m.vy) * k;
    out.vz += (to.vz - m.vz) * k;
    out.yaw = near(m.yaw + near(to.yaw - m.yaw) * k);
    // It began between the two, a little before the second.
    if (to.motion && (to.motion !== m.motion || to.t < m.t)) {
      const since = at - (to.at - to.t);
      if (since >= 0) {
        out.motion = to.motion;
        out.t = since;
        out.on = to.on;
      }
    }
    return 0;
  }

  /** Where he is in the picture now; false while nothing is known. */
  read(out: Mark): boolean {
    const { line } = this;
    if (!line) return false;
    const late = this.at(out, line.at);
    if (late < 0) return false;
    // The next news is late: he runs on for a moment.
    const on = Math.min(GUESS, late);
    out.x += out.vx * on;
    out.z += out.vz * on;
    if (late > GUESS) out.vx = out.vz = 0;
    return true;
  }
}

/** Of the time that a man is seen late so much is made good (share), and at most (s). */
const AHEAD = 0.75,
  AHEAD_MOST = 0.16;
/** So near to the ball (m) he is where he was told: his foot meets it. Free from there on. */
const AT_BALL = 0.7,
  OFF_BALL = 1.6;
/**
 * A man is seen `behind` seconds late, and the faster he runs the farther he is
 * from his true place. So he is drawn this much ahead on his way (s). His speed
 * changes evenly between two places, so nothing jumps when he turns. While the
 * next news is `late`, his way is guessed already: that takes the place of this.
 */
export function ahead(behind: number, toBall: number, late = 0): number {
  const free = (toBall - AT_BALL) / (OFF_BALL - AT_BALL);
  const most = Math.min(AHEAD_MOST, behind * AHEAD) - late;
  return Math.max(0, most) * Math.min(1, Math.max(0, free));
}

/**
 * The way (dx, dz) to the right place, but never faster than people run: a
 * mistake is made good on the way and not with a jump. Who slides at `speed`
 * may be quicker, and everybody for a moment after your own page was `paused`.
 */
export function stride(
  dx: number,
  dz: number,
  dt: number,
  speed: number,
  out: { x: number; z: number },
  paused = false,
): void {
  const gap = Math.hypot(dx, dz);
  const hurry = Math.max(0, gap - (paused ? FAR_PAUSED : FAR)) * HURRY;
  const top = Math.max(SPRINT, speed * 1.05) + hurry;
  const most = Math.min(FAST + (paused ? 4 : 0), top) * dt;
  const k = gap > most ? most / gap : 1;
  out.x = dx * k;
  out.z = dz * k;
}
