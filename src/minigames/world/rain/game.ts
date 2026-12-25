import type { Object3D } from 'three';
import groundJson from '../../../../data/details/ground.json';
import { playSound } from '../../../systems/audio-events';
import { roof, coverAt } from '../../../systems/roof-map';
import { WEATHERS } from '../../../systems/weather';
import { walkMap } from '../../../state/npc-store';
import { isWet, weatherLook, weatherNow } from '../../../state/weather-store';
import { useWorldStore } from '../../../state/world-store';
import { loadedCampus } from '../../../world/campus';
import { groundTypeAt, HARD } from '../../../world/ground-map';
import type { GroundMap } from '../../../world/ground-map';
import { outdoorBaseAt } from '../../../world/interiors';
import type { MiniGameContext, Vec3 } from '../../types';
import { bestOf, clockText, noteBest, stars } from '../best';
import { placeAt, worldGames } from '../data';
import { Countdown, WorldGame } from '../flow';
import { Beacon, GroundMarks } from '../marks';
import { puddleAt } from '../puddles';
import { ground, walk, wayLength } from '../routes';
import { crownCover, dryUnderTrees } from './cover';
import type { Crown } from './cover';
import { newDash, points, PAGES, rate, stepDash, targetTime } from './rules';

const GROUND = groundJson as GroundMap;
/** Roofs are looked for on a grid (m); dry places are shown when they are this far apart. */
const GRID = 3.5,
  APART = 7,
  SHOWN = 24;
const ARRIVED = 2.4;

export function start(ctx: MiniGameContext, mode: string) {
  const { campus } = loadedCampus;
  const query = walkMap.query!;
  const route =
    worldGames.rain.find((r) => r.id === mode) ?? worldGames.rain[0]!;
  const from = ground(query, placeAt(campus, route.from))!,
    to = ground(query, placeAt(campus, route.to))!;
  const way = walk(query, from, to)!;
  const target = targetTime(wayLength(way));
  return new RainDash(ctx, route, from, to, way, target);
}

class RainDash extends WorldGame {
  private readonly dash = newDash();
  private readonly goal: Beacon;
  private readonly dry: GroundMarks;
  private readonly count = new Countdown((s) => this.say(s, 'plain', 0.9));
  private readonly key: string;
  private cover = 0;
  private mapped: unknown;
  private last: Vec3;
  private speed = 0;
  private warned = false;
  private readonly crowns: readonly Crown[];
  private readonly trees: Vec3[];

  constructor(
    ctx: MiniGameContext,
    private readonly route: (typeof worldGames.rain)[number],
    private readonly from: Vec3,
    private readonly to: Vec3,
    way: readonly Vec3[],
    private readonly target: number,
  ) {
    const best = bestOf(`raindash:${route.id}`);
    super(ctx, {
      goal: `Carry your assignment to ${route.end} before the rain eats it.`,
      steps: [
        'Under the open sky you get wet. Under roofs and trees you dry again, slowly.',
        'Blue rings on the ground show dry places near you. Go from one to the next.',
        'Jump over puddles: a step in one splashes the bag.',
        `Three stars: 4 dry pages within ${clockText(target, false)}.`,
      ],
      keys: [
        ['W A S D', 'move'],
        ['Shift', 'run'],
        ['Space', 'jump'],
      ],
      ...(best ? { best: `Your best: ${best} points` } : {}),
    });
    this.key = `raindash:${route.id}`;
    // Real rain stays as it is; otherwise, and for friends, it rains for practice.
    this.pretend({
      weather:
        isWet() && !ctx.luck
          ? { ...weatherNow(), rain: Math.max(0.4, weatherLook.rain) }
          : { ...WEATHERS.rain, rain: 0.75 },
    });
    roof.map = undefined;
    roof.want = true;
    this.undo.push(() => {
      roof.want = false;
      roof.map = undefined;
    });
    this.goal = new Beacon(this.root, 0xffc978, 2.1);
    this.goal.move(to);
    this.dry = new GroundMarks(this.root, 'ring', 0x7fe3e0, SHOWN, 2.6, 0.7);
    // The plants belong to the campus, above the scene of this game.
    let top: Object3D = ctx.scene;
    while (top.parent) top = top.parent;
    const plants = top.getObjectByName('plants');
    this.crowns = (plants?.userData.crowns as Crown[] | undefined) ?? [];
    this.trees = dryUnderTrees(walkMap.query!, this.crowns, APART);
    this.last = from;
    this.place(from, way[1] ?? to);
  }

  /** Until "go" nobody leaves the start. */
  private hold() {
    if (this.away(this.from) > 0.6) this.ctx.player.teleport([...this.from]);
    this.last = this.ctx.player.feet();
  }
  protected override wait(dt: number) {
    this.goal.update(dt);
    this.look();
  }

  protected play(dt: number) {
    this.goal.update(dt);
    this.dry.update(dt);
    this.look();
    if (this.count.running) {
      this.hold();
      this.count.update(dt);
      return;
    }
    const feet = this.ctx.player.feet();
    const moved = Math.hypot(feet[0] - this.last[0], feet[2] - this.last[2]);
    // A smooth speed: physics moves in steps of its own.
    this.speed +=
      (Math.min(7, moved / Math.max(dt, 1e-3)) - this.speed) *
      Math.min(1, dt * 9);
    const inside = Boolean(useWorldStore.getState().location.buildingId);
    const seen = inside
      ? 1
      : roof.map && coverAt(roof.map, feet[0], feet[2], feet[1]);
    // While the picture from above is on its way, the last answer stays.
    if (seen !== undefined)
      this.cover +=
        (Math.max(seen, crownCover(this.crowns, feet[0], feet[2])) -
          this.cover) *
        Math.min(1, dt * 7);
    const low = feet[1] < 0.24;
    const events = stepDash(this.dash, dt, {
      cover: this.cover,
      rain: weatherLook.rain,
      speed: this.speed,
      puddle:
        !inside &&
        low &&
        seen !== undefined &&
        seen < 0.6 &&
        groundTypeAt(GROUND, feet[0], feet[2]) === HARD
          ? puddleAt(feet[0], feet[2], weatherLook.wet)
          : 0,
    });
    this.last = feet;
    for (const e of events) {
      if (e === 'splash') playSound('puddle', { at: feet, strength: 0.8 });
      else {
        playSound('paper-wet', { strength: 0.9 });
        if (e === 'page')
          this.say(
            this.dash.pages === 1
              ? 'Only one dry page left!'
              : `A page is soaked! ${this.dash.pages} left`,
            'bad',
          );
      }
    }
    if (!this.warned && this.dash.wet > 20) {
      this.warned = true;
      this.say('Find a roof or a tree: the blue rings', 'plain', 2.6);
    }
    if (!this.dash.pages) return this.end(false);
    if (this.away(this.to) < ARRIVED) this.end(true);
  }

  /** A new picture from above: where is it dry around here? */
  private look() {
    const { map } = roof;
    if (!map || map === this.mapped) return;
    this.mapped = map;
    const query = walkMap.query;
    const spots: { at: Vec3 }[] = this.trees.map((at) => ({ at }));
    const half = map.side / 2 - 2;
    const [mx, mz] = map.at;
    for (let x = Math.ceil((mx - half) / GRID) * GRID; x < mx + half; x += GRID)
      for (
        let z = Math.ceil((mz - half) / GRID) * GRID;
        z < mz + half;
        z += GRID
      ) {
        if ((coverAt(map, x, z, 0) ?? 0) < 1) continue;
        if (spots.some((s) => Math.hypot(s.at[0] - x, s.at[2] - z) < APART))
          continue;
        const at = query && ground(query, [x, 0, z], 0.4);
        // Out in the open: rooms are dry anyway, and so is what lies under a floor.
        const high = at ? at[1] - outdoorBaseAt(at[0], at[2]) : 1;
        if (at && high < 0.5 && high > -0.3) spots.push({ at });
      }
    const f = this.ctx.player.feet();
    spots.sort(
      (a, b) =>
        Math.hypot(a.at[0] - f[0], a.at[2] - f[2]) -
        Math.hypot(b.at[0] - f[0], b.at[2] - f[2]),
    );
    this.dry.set(spots.slice(0, SHOWN));
  }

  private end(there: boolean) {
    const d = this.dash;
    const n = there ? rate(d, this.target) : 0;
    const p = there ? points(d, this.target) : 0;
    const best = there && noteBest(this.key, p);
    playSound(n > 1 ? 'well-done' : there ? 'checkpoint' : 'too-bad');
    this.finish({
      summary: there
        ? `${stars(n)} ${d.pages} of ${PAGES} pages dry in ${clockText(d.time)}`
        : 'The assignment is soup. Better luck with the next cloud!',
      score: { pages: d.pages, time: d.time, points: p, stars: n },
      details: [
        `${p} points${best ? ' · your best so far' : ''}`,
        `${d.splashes} ${d.splashes === 1 ? 'puddle' : 'puddles'}, ${Math.round(d.open)} s under the open sky. Three stars: 4 pages within ${clockText(this.target, false)}.`,
      ],
    });
  }

  protected score() {
    return clockText(this.dash.time);
  }
  protected status() {
    if (this.count.running) return `To ${this.route.end}`;
    return this.cover > 0.85
      ? 'Dry here: you are drying'
      : this.cover > 0.45
        ? 'Some rain comes through'
        : 'You are getting wet!';
  }
  protected help() {
    return 'Shift: run · Space: jump over puddles · Esc: leave';
  }
  protected extra() {
    const { wet, pages, time } = this.dash;
    return {
      wet: wet / 100,
      meters: [
        {
          label: 'Wet',
          value: wet / 100,
          tone:
            wet > 64
              ? ('bad' as const)
              : wet > 28
                ? ('warn' as const)
                : ('good' as const),
          note: `${Math.round(wet)} %`,
        },
      ],
      marks: Array.from({ length: PAGES }, (_, i) => ({
        label: `p.${i + 1}`,
        state: i < pages ? ('on' as const) : ('off' as const),
      })),
      arrow: {
        angle: this.toward(this.to),
        text: `${this.route.end.replace(/^the /, '')} ${Math.round(this.away(this.to))} m`,
      },
      state: `${this.phase} wet ${wet.toFixed(1)} pages ${pages} cover ${this.cover.toFixed(2)} time ${time.toFixed(1)}`,
    };
  }
}
