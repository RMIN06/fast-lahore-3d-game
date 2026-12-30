import type { Vector3 } from 'three';
import { z } from 'zod';
import { LastSeconds } from '../../minigames/world/flow';
import { lazyGame } from '../../minigames/world/lazy';
import { Somebody } from '../../minigames/world/people';
import { ground } from '../../minigames/world/routes';
import { APART, KiteDuel } from '../../minigames/world/kites/game';
import {
  crossing,
  decide,
  fly,
  newKite,
  newMind,
  REST,
  RIVALS,
  saw,
  windAt,
} from '../../minigames/world/kites/rules';
import type {
  Hands,
  Kite,
  Mind,
  Rival,
} from '../../minigames/world/kites/rules';
import { PaperKite } from '../../minigames/world/kites/sky';
import type { MiniGameHud, Session, Vec3 } from '../../minigames/types';
import { walkMap } from '../../state/npc-store';
import { playSound } from '../../systems/audio-events';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { other } from './rally-rules';
import type { Team } from './rally-rules';
import { chosen } from './setup/others';
import { Crew, LOOKS_ON, sideName } from './table';

// All kites of two teams in one sky. Everybody flies his own kite and says
// where it is; what a crossing does to a line is decided on the computer of
// whoever holds that line. Every kite that is lost is a point for the other
// team. These counts only grow, so a lost word changes nothing.

/** The kites fly so long, when the leader has chosen nothing else (s). */
export const FLY_S = 180;
/** Nobody can be cut at the start, and for a moment with every new kite (s). */
export const SAFE = { start: 10, next: 4 };
/** From a cut to the next kite (s). */
const FALL_S = 3.4;
/** Words in a second, and how the end goes round (s). */
const SAY = 1 / 8,
  COUNT = 1.2,
  END_AGAIN = 0.3,
  END = 3.2,
  NO_WORD = 7;
/** The clock that is furthest counts for all, from this difference on (s). */
const CLOCK = 0.4;
/** The last seconds tick and warn (s). */
const LATE = 15;
/** The row of flyers is at most so long (m). */
const ROW = 70;
/** Nobody cut it: the line snapped, or the kite came down. */
const ALONE = 8;

const some = z.number().min(-200).max(200);
const counts = z.array(z.number().int().min(0).max(999)).length(ALONE + 1);
export const kitesEvent = z.discriminatedUnion('k', [
  z.strictObject({
    k: z.literal('kites'),
    t: z.number().min(0).max(999),
    list: z
      .array(
        z.strictObject({
          /** Number of the kite, and of this word about it. */
          i: z.number().int().min(0).max(7),
          n: z.number().int().min(1),
          /** Kites lost: to whom, and the last number alone. */
          by: counts,
          /** Seconds until the next kite; 0: it flies. */
          wait: z.number().min(0).max(FALL_S),
          safe: z.number().min(0).max(SAFE.start),
          kite: z.strictObject({
            side: z.number().min(-1.2).max(1.2),
            up: z.number().min(-1).max(2),
            line: z.number().min(1).max(100),
            nose: z.number().min(-4).max(4),
            vs: some,
            vu: some,
            run: some,
            tension: z.number().min(0).max(2),
            health: z.number().min(0).max(1),
          }),
        }),
      )
      .min(1)
      .max(8),
  }),
  z.strictObject({ k: z.literal('end'), by: z.array(counts).max(8) }),
]);
type Word = Extract<z.infer<typeof kitesEvent>, { k: 'kites' }>['list'][number];

interface Flyer {
  i: number;
  team: Team;
  /** Place in the team. */
  place: number;
  /** Metres to the right on the row. */
  x: number;
  hand: Vector3;
  kite: Kite;
  /** Where a friend's kite is by his last word, moved on since then. */
  to: Kite;
  paper: PaperKite;
  n: number;
  by: number[];
  wait: number;
  safe: number;
  touching: boolean;
  mind: Mind;
  man?: Somebody;
}

const short = (v: number) => Math.round(v * 1000) / 1000;
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);

/** The row: the teams mixed, so that everybody has the others beside him. */
export function rowOf(teams: SharedContext['match']['teams']) {
  const row: { team: Team; place: number; x: number }[] = [];
  const longest = Math.max(teams[0].length, teams[1].length);
  for (let place = 0; place < longest; place += 1)
    for (const team of [0, 1] as const)
      if (teams[team][place]) row.push({ team, place, x: 0 });
  const gap = Math.min(APART, ROW / Math.max(1, row.length - 1));
  row.forEach((r, i) => (r.x = (i - (row.length - 1) / 2) * gap));
  return row;
}
const inRow = (room: SharedContext) => {
  const row = rowOf(room.match.teams);
  // Who only looks on stands where the first one of the row stands.
  const you = Math.max(
    0,
    row.findIndex(({ team, place }) => {
      const m = room.match.teams[team][place]!;
      return 'id' in m && m.id === room.you;
    }),
  );
  // Beside you there is always somebody of the other team.
  const rival = you + 1 < row.length ? you + 1 : you - 1;
  return { row, you, rival };
};

/** Points of a team: the kites that the other one has lost. */
export const pointsOf = (
  flyers: readonly { team: Team }[],
  by: readonly (readonly number[])[],
  team: Team,
) =>
  flyers.reduce((n, f, i) => (f.team === team ? n : n + sum(by[i] ?? [])), 0);

export class SharedKites extends KiteDuel {
  readonly crew: Crew;
  readonly flyers: Flyer[];
  private readonly own: Flyer;
  /** The computer flies like this one, and all fly so long (s). */
  private readonly computer: Rival;
  private readonly long: number;
  /** The one of the other team who is nearest to your kite. */
  private near: Flyer;
  private nextWord = 0;
  private closing = 0;
  private readonly ticks = new LastSeconds(LATE);
  private late = false;
  private nextEnd = COUNT;
  private table: number[][] | undefined;

  constructor(readonly room: SharedContext) {
    const { row, you, rival } = inRow(room);
    super(room, chosen(room, 'kites', 'light') ? 'dusk' : 'day', {
      you: row[you]!.x,
      rival: row[rival]!.x,
      people: false,
    });
    this.crew = new Crew(room);
    const computer = (this.computer = RIVALS[chosen(room, 'kites', 'level')]!);
    this.long = chosen(room, 'kites', 'time');
    const { right } = this.wind;
    this.flyers = row.map(({ team, place, x }, i): Flyer => {
      const kite = i === you ? this.me : i === rival ? this.he : newKite();
      Object.assign(kite, newKite(0, 0.7, 40));
      let paper = i === you ? this.mine : this.his;
      if (i !== you && i !== rival) {
        const at = this.hand.clone().addScaledVector(right, x - row[you]!.x);
        const spot = ground(walkMap.query!, [at.x, 0, at.z], 6);
        if (spot) at.set(spot[0], spot[1] + 1.35, spot[2]);
        paper = new PaperKite(this.root, this.shape, this.design(i), at, i + 1);
      }
      paper.hang(this.design(i));
      return {
        i,
        team,
        place,
        x,
        hand: paper.hand,
        kite,
        to: { ...kite },
        paper,
        n: 0,
        by: Array.from({ length: ALONE + 1 }, () => 0),
        wait: 0,
        safe: SAFE.start,
        touching: false,
        mind: newMind(computer),
      };
    });
    this.own = this.flyers[you]!;
    this.near = this.flyers[rival]!;
    // Nobody reads while the others fly already: the keys stand below.
    this.phase = 'play';
    this.say(
      this.crew.watching
        ? 'You look on: each team cuts the lines of the other one.'
        : 'Cut the lines of the other team! A D: turn · W: pull · S: give line',
      'plain',
      8,
    );
    // His eyes are yours.
    const first = this.memberOf(this.own);
    if (this.crew.watching && 'id' in first)
      this.undo.push(this.crew.hide([first.id]));
    playSound('go-start');
    room.onEvent((id, raw) => this.hear(id, raw));
  }

  /** The same paper for a kite on every screen. */
  private design(i: number) {
    return this.papers[i % this.papers.length]!;
  }
  private memberOf = (f: Flyer): Member =>
    this.room.match.teams[f.team][f.place] ?? { bot: 1 };
  /** Nobody holds this line but the computer. */
  private alone(f: Flyer) {
    const m = this.memberOf(f);
    return !('id' in m && this.crew.there(m.id));
  }
  /** Is it flown on this computer? */
  private flown(f: Flyer) {
    if (this.crew.watching) return false;
    return f === this.own || (this.crew.leads && this.alone(f));
  }

  // ------------------------------------------------------------------- words

  private hear(id: string, raw: unknown) {
    const { crew } = this;
    if (!crew.hear(id)) return;
    const parsed = kitesEvent.safeParse(raw);
    if (!parsed.success) return;
    const e = parsed.data;
    const trusted = crew.trusts(id);
    if (e.k === 'end') {
      if (trusted && e.by.length === this.flyers.length) this.tally(e.by);
      return;
    }
    // Who slept or came late catches up; the time never goes back.
    if (!this.closing && e.t > this.t + CLOCK) this.t = e.t;
    for (const w of e.list) {
      const f = this.flyers[w.i];
      if (!f) continue;
      const m = this.memberOf(f);
      if (trusted || ('id' in m && m.id === id)) this.take(f, w);
    }
  }
  private take(f: Flyer, w: Word) {
    // What two computers have counted is never taken back.
    w.by.forEach((n, i) => (f.by[i] = Math.max(f.by[i]!, n)));
    if (w.n <= f.n) return;
    f.n = w.n;
    f.wait = w.wait;
    f.safe = w.safe;
    Object.assign(f.to, w.kite);
    if (this.flown(f)) Object.assign(f.kite, w.kite);
  }
  private tell() {
    const { crew } = this;
    if (crew.time < this.nextWord) return;
    this.nextWord = crew.time + SAY;
    const list: Word[] = [];
    for (const f of this.flyers) {
      if (!this.flown(f)) continue;
      f.n += 1;
      const { side, up, line, nose, vs, vu, run, tension, health } = f.kite;
      list.push({
        i: f.i,
        n: f.n,
        by: f.by,
        wait: short(f.wait),
        safe: short(f.safe),
        kite: {
          side: short(side),
          up: short(up),
          line: short(line),
          nose: short(nose),
          vs: short(vs),
          vu: short(vu),
          run: short(run),
          tension: short(tension),
          health: short(health),
        },
      });
    }
    crew.send({ k: 'kites', t: short(this.t), list });
  }

  // ------------------------------------------------------------- every frame

  protected override play(dt: number) {
    this.crew.tick(dt);
    // The same gusts for all.
    this.clock = this.t;
    const wind = windAt(this.t);
    const over = this.t >= this.long;
    this.meet = undefined;
    for (const f of this.flyers) {
      if (this.flown(f)) this.steer(f, wind, dt, over);
      else this.follow(f, dt);
      this.hangOrFall(f);
    }
    this.late = this.ticks.update(this.long - this.t);
    this.tell();
    this.look();
    for (const f of this.flyers) {
      f.man?.update(dt);
      if (f === this.own || f === this.near) continue;
      if (f.paper.loose) f.paper.fall(dt);
      else f.paper.update(this.wind, f.kite, dt);
    }
    this.show(dt);
    if (over) this.close(dt);
  }

  private steer(f: Flyer, wind: number, dt: number, over: boolean) {
    const { kite } = f,
      { computer } = this;
    f.safe = Math.max(0, f.safe - dt);
    if (f.wait > 0) {
      f.wait = Math.max(0, f.wait - dt);
      if (f.wait > 0) return;
      Object.assign(kite, newKite(0, 0.6, 36));
      f.safe = SAFE.next;
      if (f === this.own) this.settled = false;
    }
    const byHand = f === this.own;
    const event = fly(
      kite,
      over ? REST : byHand ? this.hands(dt) : this.think(f, dt),
      wind,
      dt,
      byHand ? 1 : computer.turn,
    );
    if (!over) {
      if (event && byHand)
        this.lost(
          f,
          ALONE,
          event === 'snap'
            ? 'Too much pull: your line snapped!'
            : 'Your kite came down!',
        );
      // The computer gets it up again: a kite is won by cutting.
      else if (event) Object.assign(kite, newKite(0, 0.6, 40));
      else this.cross(f, dt);
    }
    Object.assign(f.to, kite);
  }

  private hands(dt: number): Hands {
    const { input } = this.ctx;
    const axes = input.axes();
    this.reel -= dt;
    if (Math.abs(this.me.run) > 2.4 && this.reel <= 0) {
      this.reel = 0.36;
      playSound('reel', { strength: this.me.run > 0 ? 0.6 : 0.4 });
    }
    return {
      turn: axes.right,
      pull: axes.forward > 0 || input.isHeld('primary'),
      give: axes.forward < 0 || input.isHeld('secondary'),
    };
  }
  private think(f: Flyer, dt: number): Hands {
    const goal = this.nearest(f);
    return goal
      ? decide(
          this.computer,
          f.mind,
          f.kite,
          f.x,
          goal.kite,
          goal.x,
          f.touching,
          dt,
          this.ctx.random,
        )
      : REST;
  }

  /** The lines of the other team wear this one down. */
  private cross(f: Flyer, dt: number) {
    const before = f.touching;
    f.touching = false;
    if (f.safe > 0) return;
    for (const o of this.flyers) {
      if (o.team === f.team || o.wait > 0 || o.safe > 0) continue;
      const met = crossing(f.x, f.kite, o.x, o.kite);
      if (!met) continue;
      f.touching = true;
      if (f === this.own) {
        this.meet = met;
        this.near = o;
      }
      // Only this line: the other one is worn down where it is held.
      const { health } = o.kite;
      saw(f.kite, o.kite, dt, 1, this.alone(o) ? this.computer.edge : 1);
      o.kite.health = health;
      if (f.kite.health > 0) continue;
      this.lost(f, o.i, `${this.nameOf(o)} cut your line!`);
      return;
    }
    if (f !== this.own || !f.touching) return;
    if (!before) this.say('Lines touch! Pull or give!', 'plain', 1.1);
    this.rub -= dt;
    if (this.rub > 0) return;
    this.rub = 0.3;
    playSound('line-rub', {
      strength: 0.35 + 0.5 * Math.min(1, Math.abs(this.me.run) / 7),
    });
  }

  private lost(f: Flyer, by: number, why: string) {
    f.by[by]! += 1;
    f.wait = FALL_S;
    f.touching = false;
    if (f !== this.own) return;
    this.meet = undefined;
    playSound('too-bad', { delay: 0.4 });
    this.say(`${why} The next kite comes.`, 'bad', 2.8);
  }

  /** The kite of a friend: on from his last word, and softly to it. */
  private follow(f: Flyer, dt: number) {
    const { kite, to } = f;
    to.line += to.run * dt;
    to.side += (to.vs * dt) / (to.line * Math.max(0.3, Math.cos(to.up)));
    to.up += (to.vu * dt) / to.line;
    const k = f.paper.loose ? 1 : 1 - Math.exp(-dt * 5);
    for (const key of [
      'side',
      'up',
      'line',
      'vs',
      'vu',
      'run',
      'tension',
    ] as const)
      kite[key] += (to[key] - kite[key]) * k;
    const turn = to.nose - kite.nose;
    kite.nose += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    kite.health = to.health;
  }

  private hangOrFall(f: Flyer) {
    const { paper } = f;
    if (f.wait > 0 && !paper.loose) {
      paper.cut(this.wind);
      playSound('line-cut');
      if (f.team !== this.own.team || this.crew.watching) {
        playSound('duff-win', { delay: 0.25 });
        this.say(`Bo kata! ${this.nameOf(f)} lost a kite.`, 'good', 2.2);
      }
    } else if (!f.wait && paper.loose) paper.hang(this.design(f.i));
    // The computer's flyer, also in the place of a friend who has left.
    if (f.man || 'id' in this.memberOf(f)) return;
    const { x, y, z: far } = f.hand;
    const { along } = this.wind;
    const at: Vec3 = [x, y - 1.35, far];
    f.man = new Somebody(
      this.root,
      'student_m4',
      '#6b4fa0',
      at,
      Math.atan2(-along.x, -along.z),
    );
    const { man } = f;
    this.undo.push(() => man.dispose());
  }

  private nearest(f: Flyer): Flyer | undefined {
    let best: Flyer | undefined,
      least = Infinity;
    for (const o of this.flyers) {
      if (o.team === f.team || o.wait > 0) continue;
      const d = o.paper.at.distanceToSquared(f.paper.at);
      if (d < least) [best, least] = [o, d];
    }
    return best;
  }
  /** The camera of the game for one looks at your kite and at this one. */
  private look() {
    if (!this.meet) this.near = this.nearest(this.own) ?? this.near;
    this.his = this.near.paper;
    this.he = this.near.kite;
    this.touching = this.own.touching;
  }

  // ----------------------------------------------------------------- the end

  /** The last counts come in, then the chief says for all how it ended. */
  private close(dt: number) {
    this.closing += dt;
    if (this.closing > NO_WORD) return this.tally(this.counts());
    if (!this.crew.leads || this.closing < this.nextEnd) return;
    this.nextEnd = this.closing + END_AGAIN;
    this.table ??= this.counts();
    this.crew.send({ k: 'end', by: this.table });
    if (this.closing > END) this.tally(this.table);
  }
  private counts = () => this.flyers.map((f) => [...f.by]);

  private tally(by: readonly (readonly number[])[]) {
    if (this.phase === 'over') return;
    const { crew, flyers } = this;
    const points = ([0, 1] as const).map((t) => pointsOf(flyers, by, t));
    const [a, b] = points as [number, number];
    const mine = points[crew.team]!,
      theirs = points[other(crew.team)]!;
    playSound(mine > theirs ? 'well-done' : 'checkpoint');
    this.finish({
      summary: crew.summary(
        a === b ? undefined : a > b ? 0 : 1,
        a === b
          ? `${a} kites each`
          : crew.watching
            ? `${Math.max(a, b)} to ${Math.min(a, b)} kites`
            : `${mine} to ${theirs} kites`,
      ),
      score: { a, b },
      details: crew.details((t) => {
        const cuts = flyers
          .filter((f) => f.team === t)
          .map(
            (f) => `${this.nameOf(f)} cut ${sum(by.map((list) => list[f.i]!))}`,
          );
        return `${points[t]} points · ${cuts.join(', ')}`;
      }),
    });
  }

  // --------------------------------------------------------------------- hud

  private nameOf(f: Flyer) {
    return this.room.nameOf(this.memberOf(f));
  }
  protected override score() {
    const { crew, flyers } = this;
    const by = flyers.map((f) => f.by);
    const [us, them] = [crew.team, other(crew.team)].map(
      (t) =>
        [sideName(this.room, t, crew.team), pointsOf(flyers, by, t)] as const,
    ) as [readonly [string, number], readonly [string, number]];
    return crew.watching || this.room.teamNames
      ? `${us.join(' ')} – ${[...them].reverse().join(' ')}`
      : `Your team ${us[1]} – ${them[1]}`;
  }
  protected override status() {
    const left = Math.max(0, Math.ceil(this.long - this.t));
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (!left) return 'The time is over: the kites are counted…';
    const { own } = this;
    if (this.crew.watching)
      return `${clock} · You look on beside ${this.nameOf(own)}`;
    if (own.wait > 0) return `${clock} · Your next kite comes`;
    return own.safe > 0
      ? `${clock} · Nobody can cut you for ${Math.ceil(own.safe)} s`
      : `${clock} · Next to you: ${this.nameOf(this.near)}, other team`;
  }
  override hud(): MiniGameHud {
    const base = super.hud();
    const world = { ...base.world! };
    delete world.marks;
    // The own best of the game for one counts other things.
    delete world.best;
    const meters = [...(world.meters ?? [])];
    meters[3] = { ...meters[3]!, label: `Line of ${this.nameOf(this.near)}` };
    return {
      ...base,
      ...(this.crew.watching ? { keys: [], help: LOOKS_ON } : {}),
      world: {
        ...world,
        meters,
        ...(this.late ? { urgent: 'status' as const } : {}),
        state: `${this.phase} t ${this.t.toFixed(1)} ${this.score()} touch ${this.touching}`,
      },
    };
  }
}

/** Waits for the walking map, as the game for one does. */
export const startKites = (ctx: SharedContext): Session =>
  lazyGame({
    id: 'kites',
    title: 'Kites',
    modes: [],
    camera: true,
    load: () => Promise.resolve({ start: () => new SharedKites(ctx) }),
  }).start(ctx, ctx.match.mode);
