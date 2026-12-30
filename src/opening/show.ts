import protest from '../ui/title/fonts/ProtestStrike.ttf';
import figtree from '../ui/title/fonts/Figtree.ttf';
import { closeCut, loadCut } from './cards';
import { clean } from './kit';
import type { Cut } from './kit';
import { cuesOf, drawRoll, endOf, LAST, rollPlan } from './roll';
import type { Cue, CutId } from './roll';
import type { RollMessage } from './roll-worker';
import { FilmClock, loadVoices, Track, wantSounds } from './sound';
import { link, useOpeningStore } from './store';
import { filmOf } from './timeline';
import type { Body } from './timeline';

// Runs the roll call and hands over to the film: orders the sounds ahead of time, lets a
// worker draw, and waits for the campus as long as it takes.

/** Black before the first number, at most: until its voices and pictures are there (ms). */
const DARK_MS = 4000,
  /** So far ahead the sounds are ordered: longer than the page ever stands still (s). */
  AHEAD = 9,
  /** A sound that comes later than this is left out (s). */
  LATE = 0.15,
  CUTS: readonly CutId[] = ['a', 'b', 'c', 'd', 'e', 'friend'],
  /** Pictures wider than this are not sharper on a laptop. */
  WIDEST = 1920;

export class Show {
  private readonly clock = new FilmClock();
  private readonly track = new Track(this.clock);
  private worker: Worker | undefined;
  /** Without a worker the page draws (old browsers). */
  private pen: CanvasRenderingContext2D | null = null;
  private cuts: Partial<Record<CutId, Cut>> = {};
  private began = false;
  private over = false;
  private pending: Cue[] = [];
  /** So many items of the roll call have their sounds ordered. */
  private ordered = 0;
  private plan = rollPlan(AHEAD);
  private readonly timer: number;
  private frame = 0;
  private readonly undo: (() => void)[] = [];

  constructor(
    private readonly roll: HTMLCanvasElement,
    private readonly film: HTMLCanvasElement,
    private readonly body: Body,
  ) {
    link.clock = this.clock;
    link.track = this.track;
    wantSounds();
    if (typeof roll.transferControlToOffscreen === 'function')
      this.worker = new Worker(new URL('./roll-worker.ts', import.meta.url), {
        type: 'module',
      });
    else this.pen = roll.getContext('2d');
    this.size();
    const size = () => this.size();
    window.addEventListener('resize', size);
    this.undo.push(
      () => window.removeEventListener('resize', size),
      // The film has its first picture: nobody draws the roll call any more.
      useOpeningStore.subscribe((s) => {
        if (s.stage === 'film') this.rollOver();
      }),
    );
    const g = film.getContext('2d');
    if (g) link.over = { g, width: film.width, height: film.height };
    void this.start();
    this.timer = window.setInterval(() => this.tick(), 60);
  }

  private send(message: RollMessage, give: Transferable[] = []) {
    this.worker?.postMessage(message, give);
  }
  private size() {
    const ratio = Math.min(
        window.devicePixelRatio || 1,
        WIDEST / Math.max(1, window.innerWidth),
      ),
      width = Math.max(1, Math.round(window.innerWidth * ratio)),
      height = Math.max(1, Math.round(window.innerHeight * ratio));
    this.film.width = width;
    this.film.height = height;
    if (link.over) Object.assign(link.over, { width, height });
    if (this.pen) {
      this.roll.width = width;
      this.roll.height = height;
    } else if (this.worker) this.send({ width, height });
  }

  private async start() {
    if (this.worker) {
      const canvas = this.roll.transferControlToOffscreen(),
        { width, height } = this.film;
      this.send({ canvas, width, height }, [canvas]);
    }
    const fonts = Promise.all(
      (
        [
          ['Protest Strike', protest],
          ['Figtree', figtree],
        ] as const
      ).map(
        async ([family, url]) =>
          [family, await (await fetch(url)).arrayBuffer()] as const,
      ),
    ).then((files) => this.send({ fonts: files }));
    const cuts = CUTS.map(async (id) => {
      const cut = await loadCut(id);
      if (this.over) return closeCut(cut);
      if (!this.worker) this.cuts[id] = cut;
      const images = [cut.image, cut.mouth?.image].filter(
        (i): i is ImageBitmap => i instanceof ImageBitmap,
      );
      this.send({ cuts: { [id]: cut } }, images);
    });
    const all = Promise.allSettled([
      fonts,
      loadVoices(),
      document.fonts.load('40px "Protest Strike"'),
      document.fonts.load('700 40px Figtree'),
      ...cuts,
    ]);
    await Promise.race([
      all,
      new Promise((go) => window.setTimeout(go, DARK_MS)),
    ]);
    if (this.over) return;
    this.clock.restart();
    this.clock.moved = () => this.send({ began: this.clock.began });
    this.clock.moved();
    this.began = true;
    this.tick();
    if (this.pen) this.draw();
  }

  private draw = () => {
    if (!this.pen) return;
    this.frame = requestAnimationFrame(this.draw);
    clean(this.pen, this.roll.width, this.roll.height);
    drawRoll(this.pen, this.plan, this.clock.now(), this.cuts);
  };

  private tick() {
    if (!this.began || this.over) return;
    const t = this.clock.now();
    if (link.startsAt === undefined) {
      if (link.ready) this.close(t);
      else if (endOf(this.plan) < t + AHEAD) this.plan = rollPlan(t + AHEAD);
    }
    for (; this.ordered < this.plan.length; this.ordered += 1)
      this.pending.push(...cuesOf(this.plan[this.ordered]!));
    this.pending = this.pending.filter((c) => {
      if (c.at > t + AHEAD) return true;
      const late = c.loop ? (c.long ?? 0) : LATE;
      return !this.track.add(c) && t < c.at + late;
    });
  }

  /** The campus and the film are there: whoever speaks may finish, then one is missing. */
  private close(t: number) {
    this.plan = rollPlan(t, t);
    this.send({ ready: t });
    const from = this.plan.length - LAST.length,
      last = this.plan[from]!.at,
      start = (link.startsAt = endOf(this.plan));
    // Numbers that were already ordered for later are not called any more.
    this.track.cancel(last);
    this.pending = this.pending.filter((c) => c.at < last - 1e-4);
    this.ordered = Math.min(this.ordered, from);
    this.pending.push(
      ...filmOf(this.body).cues.map((c) => ({ ...c, at: start + c.at })),
    );
  }

  private rollOver() {
    this.roll.style.visibility = 'hidden';
    cancelAnimationFrame(this.frame);
    this.pen = null;
    this.send({ stop: true });
    this.worker = undefined;
  }

  stop() {
    this.over = true;
    window.clearInterval(this.timer);
    this.undo.forEach((f) => f());
    this.rollOver();
    Object.values(this.cuts).forEach(closeCut);
    this.track.stop();
    link.clock = link.track = link.over = undefined;
  }
}
