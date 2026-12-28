import { z } from 'zod';
import { FogFriend } from '../../minigames/world/fog/game';
import {
  ANSWER_S,
  FRIEND,
  ROUNDS,
  SHOUT_EVERY_S,
  SIGN_POINTS,
  WRONG_S,
  roundPoints,
} from '../../minigames/world/fog/rules';
import type { Session, Vec3 } from '../../minigames/types';
import { playSound } from '../../systems/audio-events';
import { hash, rng } from '../../systems/npc';
import { ground } from '../../minigames/world/routes';
import { walkMap } from '../../state/npc-store';
import type { SharedContext } from '../contract';
import { Onlooker } from './onlooker';

// "Lost in the fog" for friends: one search party. The same Zain calls all of
// them. What one of them knows, all know: a stranger who was asked, a thing on
// the way, and Zain himself. What is known only grows, and everybody says all
// of it again and again, so nothing gets lost.

const TELL = 0.3,
  REPEAT = 1.5;

const list = z.array(z.number().int().min(0).max(20)).max(20);
const rounds = <T extends z.ZodType>(of: T) =>
  z.array(of).length(ROUNDS.length);
export const fogEvent = z.strictObject({
  k: z.literal('fog'),
  round: z.number().int().min(-1).max(ROUNDS.length),
  /** Seconds of this round. */
  used: z.number().min(0).max(999),
  /** For each round: points for Zain, who was asked, what was found. */
  points: rounds(z.number().int().min(0).max(100)),
  asked: rounds(list),
  things: rounds(list),
  shouts: z.number().int().min(0).max(999),
});
type Fog = z.infer<typeof fogEvent>;
type Known = Pick<Fog, 'points' | 'asked' | 'things'>;

export class SharedFog extends FogFriend {
  private readonly room: SharedContext;
  private readonly ids: string[];
  private readonly heard = new Map<string, Fog>();
  /** Shouts of each friend that Zain has heard already. */
  private readonly answered = new Map<string, number>();
  private readonly known: Known = {
    points: ROUNDS.map(() => 0),
    asked: ROUNDS.map(() => []),
    things: ROUNDS.map(() => []),
  };
  private shouts = 0;
  private sent = '';
  private since = 0;

  constructor(ctx: SharedContext) {
    const { seed } = ctx.match;
    super({ ...ctx, luck: (what) => rng(hash(`${seed}:${what}`)) });
    this.room = ctx;
    this.ids = ctx.match.teams.flat().flatMap((m) => ('id' in m ? [m.id] : []));
    ctx.onEvent((from, raw) => {
      const e = fogEvent.safeParse(raw);
      if (e.success && from !== ctx.you && this.ids.includes(from))
        this.heard.set(from, e.data);
    });
  }

  protected override newRound() {
    const { zain } = this;
    super.newRound();
    if (!zain || this.round < 1) return;
    // All go on from the place where Zain was found.
    const { player, you } = this.room;
    const f = player.feet();
    if (Math.hypot(f[0] - zain[0], f[2] - zain[2]) < 8) return;
    const a = this.ids.indexOf(you) * 1.3;
    const at: Vec3 = [
      zain[0] + Math.sin(a) * 1.6,
      zain[1],
      zain[2] + Math.cos(a) * 1.6,
    ];
    player.teleport(ground(walkMap.query!, at, 1) ?? zain);
  }

  // ---------------------------------------------------------- what you find

  protected override ask() {
    const c = this.nearest();
    const points = roundPoints(this.used, ROUNDS[this.round]!.limit);
    super.ask();
    if (!c?.known) return;
    if (c.voice === FRIEND) this.known.points[this.round] = Math.max(1, points);
    else this.known.asked[this.round]!.push(this.callers.indexOf(c));
  }
  protected override look() {
    super.look();
    const things = this.known.things[this.round]!;
    this.signs.list.forEach((s, i) => {
      if (s.found && !things.includes(i)) things.push(i);
    });
  }

  // ------------------------------------------------------ what a friend finds

  private learn(from: string, e: Fog) {
    const { known, round } = this;
    const name = this.room.nameOf({ id: from });
    const friend = this.callers[0]!;
    // Rounds that are over here: only the count.
    for (let i = 0; i < ROUNDS.length; i += 1) {
      if (i === round) continue;
      known.points[i] = Math.max(known.points[i]!, e.points[i]!);
      for (const what of ['asked', 'things'] as const)
        known[what][i] = [...new Set([...known[what][i]!, ...e[what][i]!])];
    }
    if (round < 0) return;
    for (const i of e.asked[round]!) {
      const c = this.callers[i];
      if (!c || known.asked[round]!.includes(i)) continue;
      known.asked[round]!.push(i);
      c.known = true;
      this.used += WRONG_S;
      this.say(
        `${name} asked somebody: it is not Zain. +${WRONG_S} s`,
        'bad',
        3,
      );
    }
    for (const i of e.things[round]!) {
      const s = this.signs.list[i];
      if (!s || known.things[round]!.includes(i)) continue;
      known.things[round]!.push(i);
      s.found = true;
      this.exact = true;
      this.evening.glint(i, 0, 0, 0, false);
      friend.next = Math.min(friend.next, 1.6);
      this.say(`${name} found a thing of Zain's. +${SIGN_POINTS}`, 'good', 2.4);
    }
    if (e.points[round]! > known.points[round]!) {
      const first = !known.points[round];
      known.points[round] = e.points[round]!;
      if (first && this.pause <= 0) {
        friend.known = true;
        this.pause = 3;
        playSound('well-done');
        this.say(`${name} has found Zain! +${e.points[round]}`, 'good', 2.8);
      }
    }
    if (this.pause > 0) return;
    if (e.round === round && e.used > this.used + 1.5) this.used = e.used;
    // He is a round ahead: here the time is over, too.
    if (e.round > round) this.used = Math.max(this.used, ROUNDS[round]!.limit);
    const before = this.answered.get(from) ?? 0;
    this.answered.set(from, e.shouts);
    if (e.shouts > before && !friend.known) {
      playSound('call-you', { strength: 0.35 });
      friend.next = Math.min(friend.next, ANSWER_S);
      friend.clap = false;
    }
  }

  protected override play(dt: number) {
    if (this.film?.kind !== 'opening')
      for (const [from, e] of this.heard) this.learn(from, e);
    const { shout } = this;
    super.play(dt);
    if (this.shout > shout && this.shout > SHOUT_EVERY_S - 0.5)
      this.shouts += 1;
    // One count for all.
    const { points, asked, things } = this.known;
    this.found = points.filter((p) => p > 0).length;
    this.things = things.flat().length;
    this.wrong = asked.flat().length;
    this.total = points.reduce((a, b) => a + b, 0) + this.things * SIGN_POINTS;
    this.tell(dt);
  }
  private tell(dt: number) {
    this.since += dt;
    if (this.since < TELL) return;
    const e = { round: this.round, shouts: this.shouts, ...this.known };
    const text = JSON.stringify(e);
    if (text === this.sent && this.since < REPEAT) return;
    const used = Math.min(999, Math.round(this.used * 10) / 10);
    if (this.room.send({ k: 'fog', used, ...e } satisfies Fog))
      this.sent = text;
    this.since = 0;
  }
}

export const startFog = (ctx: SharedContext): Session =>
  ctx.watching ? new Onlooker() : new SharedFog(ctx);
