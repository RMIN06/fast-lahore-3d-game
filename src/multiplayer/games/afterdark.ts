import { z } from 'zod';
import { AfterDark, REACH } from '../../minigames/world/night/game';
import type { Story } from '../../minigames/world/night/game';
import type { Cabinet } from '../../minigames/world/night/box';
import { Cord } from '../../minigames/world/night/jobs';
import type { MiniGameContext, Session } from '../../minigames/types';
import type { SharedContext } from '../contract';
import { Onlooker } from './onlooker';

// "Campus after dark" for friends: one night, one broken campus. Three boxes can
// be repaired in any order and by anybody, also two friends at the same box. The
// generator at the last one needs the pulls of all. What is repaired only ever
// grows, and everybody says all of it again and again: so nothing gets lost and
// nobody has to be the server.

const TELL = 0.3,
  REPEAT = 1.5;
/** So long the last box waits for a friend who does not come (s). */
const PATIENCE = 45;
/** Near enough to the last box to help there (m). */
const HELPS = 9;
const FIRST = [0, 1, 2] as const;

const small = z.number().int().min(-1).max(9);
export const nightEvent = z.strictObject({
  k: z.literal('night'),
  /** For each box: the clamp of each cable, or the state of each fuse; −1 is open. */
  boxes: z.array(z.array(small).max(5)).length(4),
  /** Whose lever is down. */
  on: z.array(z.boolean()).length(4),
  /** Own pulls at the generator, and own sparks. */
  pulls: z.number().int().min(0).max(99),
  sparks: z.number().int().min(0).max(999),
  /** Stands at the last box. */
  last: z.boolean(),
});
type Night = z.infer<typeof nightEvent>;

export class SharedNight extends AfterDark {
  private readonly room: SharedContext;
  private readonly ids: string[];
  private readonly heard = new Map<string, Night>();
  private readonly on = [false, false, false, false];
  /** The box that is yours first: friends begin at different ones. */
  private readonly first: number;
  private target = 0;
  private met = { cat: false, teacher: false };
  private pulls = 0;
  /** Pulls of the others that the cord has already felt. */
  private felt = 0;
  private sent = '';
  private since = 0;
  private atLast = 0;
  private counted = false;

  constructor(ctx: SharedContext) {
    super(ctx as MiniGameContext);
    this.room = ctx;
    this.ids = ctx.match.teams.flat().flatMap((m) => ('id' in m ? [m.id] : []));
    this.first = Math.max(0, this.ids.indexOf(ctx.you)) % 3;
    this.target = this.first;
    ctx.onEvent((from, raw) => {
      const e = nightEvent.safeParse(raw);
      if (e.success && from !== ctx.you && this.ids.includes(from))
        this.hear(from, e.data);
    });
  }

  // ------------------------------------------------------------------- words

  private stateOf(box: Cabinet): number[] {
    if (box.cables) return box.cables.in.map((c) => c ?? -1);
    return (box.fuses?.holders ?? []).map((h) => (h === 'good' ? 1 : -1));
  }
  private hear(from: string, e: Night) {
    this.heard.set(from, e);
    this.boxes.forEach((box, i) => {
      const told = e.boxes[i]!;
      const { cables: c, fuses: f } = box;
      if (c)
        c.in.forEach((mine, end) => {
          const clamp = told[end] ?? -1;
          if (mine !== undefined || clamp < 0 || c.used(clamp)) return;
          if (c.ends[end] !== c.clamps[clamp]) return;
          // He was quicker with the cable in your hand.
          if (c.hand === end) c.drop();
          c.in[end] = clamp;
        });
      if (f) {
        f.holders.forEach((mine, k) => {
          if (mine !== 'good' && told[k] === 1) f.holders[k] = 'good';
        });
        if (!f.left) f.hand = undefined;
        f.tray = Math.max(0, f.left - (f.hand === 'new' ? 1 : 0));
      }
      if (e.on[i] && !this.on[i]) this.lit(i, this.room.nameOf({ id: from }));
    });
    this.feel();
  }
  /** A friend has pulled a lever down. */
  private lit(i: number, name: string) {
    this.on[i] = true;
    this.done = this.on.filter(Boolean).length;
    // Beside him you see it with your own eyes: pull() goes on by itself.
    if (this.open === this.boxes[i]) return;
    this.boxes[i]!.light(true);
    this.flash.push({ t: 0, zone: i });
    if (i < 3) this.message(`${name} has repaired box ${i + 1}!`, undefined, 4);
  }
  /** What the others pull turns the same wheel. */
  private feel() {
    const { cord } = this;
    if (!cord) return;
    let all = 0;
    for (const e of this.heard.values()) all += e.pulls;
    while (this.felt < all && !cord.runs) {
      this.felt += 1;
      cord.kick();
    }
    if (this.on[3] && !cord.runs) cord.runs = true;
  }
  private tell(dt: number) {
    this.since += dt;
    if (this.since < TELL) return;
    const e: Night = {
      k: 'night',
      boxes: this.boxes.map((b) => this.stateOf(b)),
      on: [...this.on],
      pulls: this.pulls,
      sparks: this.counted ? (this.mine ?? 0) : this.wrongs,
      last: this.away(this.boxes[3]!.at) < HELPS,
    };
    const text = JSON.stringify(e);
    if (text === this.sent && this.since < REPEAT) return;
    if (this.room.send(e)) this.sent = text;
    this.since = 0;
  }
  private mine: number | undefined;

  // --------------------------------------------------------------- the night

  protected override switchedOn(i: number) {
    this.on[i] = true;
    this.done = this.on.filter(Boolean).length;
    this.sent = '';
  }
  protected override isOn(i: number) {
    return this.on[i]!;
  }
  protected override get goesTo() {
    return this.target;
  }
  protected override newCord() {
    // Three pulls alone, and two more for every friend.
    const cord = new Cord(1.02 / (3 + 2 * this.present().length));
    const kick = cord.update.bind(cord);
    cord.update = (dt, pulls) => {
      const did = kick(dt, pulls);
      if (did && did !== 'weak') this.pulls += 1;
      return did;
    };
    return cord;
  }
  private present() {
    const here = this.room.present();
    return this.ids.filter((id) => id !== this.room.you && here.has(id));
  }

  protected override *shift(): Story {
    if (this.ids.length > 1)
      this.message(
        'Split up! Any box, in any order. The generator comes last: that needs all of you.',
        'Chacha Rafiq',
        7,
      );
    for (;;) {
      const open = () => FIRST.filter((i) => !this.on[i]);
      if (!open().length) break;
      let at: number | undefined;
      yield* this.stroll(open, (i) => (at = i));
      if (at === undefined) continue;
      yield* this.unlock(at, at === 2 ? this.mopFalls() : undefined);
      yield* this.repair(at);
      if (at === 2 && !this.on[2]) yield* this.bhao();
      yield* this.pull(at);
    }
    this.steps = false;
    this.message('Three boxes shine. Now all to the last one!', undefined, 5);
    this.together = true;
    let there = false;
    yield* this.stroll(
      () => (this.on[3] ? [] : [3]),
      () => (there = true),
    );
    if (there) {
      yield* this.unlock(3);
      yield* this.startIt();
      yield* this.pull(3);
    }
    // The sparks of all count for the stars.
    this.mine = this.wrongs;
    this.counted = true;
    for (const e of this.heard.values()) this.wrongs += e.sparks;
    yield* this.finale();
  }

  /**
   * Walks about until a box of the list is opened, or none is left. On the way
   * the cat and the cardboard teacher wait for everybody who comes past.
   */
  private *stroll(open: () => number[], opens: (i: number) => void): Story {
    const { input } = this.ctx;
    const { bin, board } = this;
    const near = (p: { x: number; y: number; z: number }, m: number) =>
      this.away([p.x, p.y, p.z]) < m;
    input.consume('interact');
    for (;;) {
      let next: 'cat' | 'teacher' | 'box' | 'none' = 'none';
      yield () => {
        const list = open();
        if (!list.length) return true;
        this.target = list.includes(this.first) ? this.first : list[0]!;
        const here = list.find((i) => this.away(this.boxes[i]!.at) < REACH);
        if (here !== undefined) this.target = here;
        this.beacon.move(this.boxes[this.target]!.at);
        this.beacon.group.visible = true;
        if (list[0] !== 3) {
          if (!this.met.cat && near(bin.group.position, 4.4)) next = 'cat';
          else if (!this.met.teacher && near(board.position, 3.1))
            next = 'teacher';
          if (next !== 'none') return true;
        }
        const waits = here === 3 ? this.missing() : undefined;
        this.near = here !== undefined && !waits;
        this.todo = this.near ? 'open' : 'walk';
        this.goal = waits
          ? `Wait for ${waits}: the generator needs all of you.`
          : this.near
            ? 'Press E to open the box.'
            : `Go to switch box ${this.target + 1}.`;
        const e = input.consume('interact');
        if (!e || !this.near) return false;
        next = 'box';
        return true;
      };
      if (next === ('cat' as string)) {
        this.met.cat = true;
        yield* this.catJumps();
      } else if (next === ('teacher' as string)) {
        this.met.teacher = true;
        yield* this.paperTeacher();
      } else {
        if (next === ('box' as string)) opens(this.target);
        break;
      }
    }
    this.near = false;
    this.beacon.group.visible = false;
  }
  /** Who is not at the last box yet; nobody is waited for for ever. */
  private missing(): string | undefined {
    const late = this.present().filter((id) => !this.heard.get(id)?.last);
    if (!late.length || this.t - this.atLast > PATIENCE) return undefined;
    return late.map((id) => this.room.nameOf({ id })).join(' and ');
  }

  protected override play(dt: number) {
    if (this.away(this.boxes[3]!.at) > HELPS || this.done < 3)
      this.atLast = this.t;
    for (let i = 0; i < 4; i += 1)
      if (this.on[i] && this.open === this.boxes[i] && this.lever)
        this.lever.home = true;
    this.feel();
    super.play(dt);
    this.tell(dt);
  }
}

export const startNight = (ctx: SharedContext): Session =>
  ctx.watching ? new Onlooker() : new SharedNight(ctx);
