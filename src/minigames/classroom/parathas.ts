// "Paratha Stack": the little game on the phone. A hot paratha slides over the
// pile; drop it, and what hangs over is cut off. Land it exactly three times in
// a row and the next one is bigger. Pure rules, units of the phone's width.

export interface Slab {
  /** Middle and width, 0..1 of the screen. */
  x: number;
  w: number;
  /** 0..1, for its colour. */
  tone: number;
}
export interface Crumb extends Slab {
  y: number;
  vx: number;
  vy: number;
  turn: number;
}
export type Drop = 'perfect' | 'good' | 'miss';

export const START_WIDTH = 0.46;
const PLATE = 0.62;
/** This close counts as exact. */
export const EXACT = 0.022;

export class Parathas {
  pile: Slab[] = [];
  /** The one that slides. */
  now: Slab = { x: 0, w: START_WIDTH, tone: 0 };
  crumbs: Crumb[] = [];
  /** Exact ones in a row. */
  streak = 0;
  best = 0;
  /** Seconds until a new pile starts after a miss. */
  broken = 0;
  /** Smoothly follows the height of the pile. */
  lift = 0;
  /** 1 just after a drop, fading. */
  thump = 0;
  private way = 1;
  private readonly tops: number[] = [];

  constructor(private readonly random: () => number) {
    this.reset();
  }

  private reset() {
    this.pile = [{ x: 0.5, w: PLATE, tone: 0 }];
    this.streak = 0;
    this.lift = 0;
    this.serve(START_WIDTH);
  }

  get height() {
    return this.pile.length - 1;
  }
  get speed() {
    return Math.min(1.25, 0.5 + this.height * 0.022);
  }

  private serve(w: number) {
    this.way = this.random() < 0.5 ? 1 : -1;
    this.now = {
      x: this.way > 0 ? -w * 0.3 : 1 + w * 0.3,
      w,
      tone: this.random(),
    };
  }

  /** Let go. Returns how it landed; undefined when nothing can be dropped now. */
  drop(): Drop | undefined {
    if (this.broken > 0) return undefined;
    const top = this.pile[this.pile.length - 1]!,
      { now } = this;
    // The plate only has to be hit, it does not have to be met exactly.
    const first = this.pile.length === 1;
    const off = now.x - top.x;
    this.thump = 1;
    if (!first && Math.abs(off) <= EXACT) {
      this.streak += 1;
      const w =
        this.streak % 3 === 0 ? Math.min(START_WIDTH, now.w + 0.06) : now.w;
      this.pile.push({ x: top.x, w, tone: now.tone });
      this.after(w);
      return 'perfect';
    }
    const left = Math.max(now.x - now.w / 2, top.x - top.w / 2),
      right = Math.min(now.x + now.w / 2, top.x + top.w / 2);
    if (right - left < 0.025) {
      this.crumbs.push(this.fall(now.x, now.w, now.tone, Math.sign(off)));
      this.broken = 1.1;
      this.tops.push(this.height);
      this.streak = 0;
      return 'miss';
    }
    const w = right - left;
    this.streak = 0;
    this.pile.push({ x: (left + right) / 2, w, tone: now.tone });
    if (now.w - w > 0.004) {
      const side = off > 0 ? 1 : -1;
      this.crumbs.push(
        this.fall(
          side > 0 ? right + (now.w - w) / 2 : left - (now.w - w) / 2,
          now.w - w,
          now.tone,
          side,
        ),
      );
    }
    this.after(w);
    return 'good';
  }

  private fall(x: number, w: number, tone: number, side: number): Crumb {
    return {
      x,
      w,
      tone,
      y: this.pile.length,
      vx: side * 0.25,
      vy: 1.5,
      turn: 0,
    };
  }
  private after(w: number) {
    this.best = Math.max(this.best, this.height);
    if (this.pile.length > 60) this.pile.splice(1, 20);
    this.serve(w);
  }

  update(dt: number) {
    this.thump = Math.max(0, this.thump - dt * 5);
    for (let i = this.crumbs.length - 1; i >= 0; i -= 1) {
      const c = this.crumbs[i]!;
      c.vy -= 22 * dt;
      c.y += c.vy * dt;
      c.x += c.vx * dt;
      c.turn += c.vx * 6 * dt;
      if (c.y < -14) this.crumbs.splice(i, 1);
    }
    this.lift +=
      (Math.max(0, this.height - 5) - this.lift) * Math.min(1, dt * 7);
    if (this.broken > 0) {
      this.broken -= dt;
      if (this.broken <= 0) this.reset();
      return;
    }
    const { now } = this;
    now.x += this.way * this.speed * dt;
    const edge = now.w * 0.3;
    if (now.x > 1 + edge) this.way = -1;
    else if (now.x < -edge) this.way = 1;
  }
}

/** Points of a drop before the bonus for courage. */
export const worth = (d: Drop, streak: number) =>
  d === 'miss' ? 0 : d === 'good' ? 1 : 2 + Math.min(3, streak);
