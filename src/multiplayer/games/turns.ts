import { z } from 'zod';
import type { MiniGameResult } from '../../minigames/types';
import { DEFAULT_AVATAR, OUTFIT_COLORS } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { SharedContext } from '../contract';
import type { Match, Member, PeerLook } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import { other } from './rally-rules';
import type { Team } from './rally-rules';
import { teamName } from './table';

// Games of two teams that go turn by turn: basketball, arm wrestling, street
// cricket. The match is a log with one letter for every turn that is over;
// score, turns and the end follow from it. A turn is decided on the computer of
// the player whose turn it is. The "chief", the host or the next friend who is
// heard, decides for those who are gone, and his log is the one that counts.

/** Everybody says so often what he knows (s). */
const HERE = 2;
/** Nothing heard from a friend for so long: the computer plays for him (s). */
const SILENT = 10;
/** The first turn waits so long for friends who are still on their way (s). */
const GATHER = 14;
/** The end waits so long until all know it (s). */
const LAST = 6;
/** No turn is older than this when a word about it comes. */
const MOST = 400;

const COMPUTER_LOOK: Avatar = {
  ...DEFAULT_AVATAR,
  outfitColor: OUTFIT_COLORS[3],
};

const envelope = z.union([
  z.strictObject({
    k: z.literal('here'),
    log: z.string().max(MOST),
    plan: z.string().max(200).optional(),
  }),
  /** Something about turn `p`; what, is the business of the game. */
  z.strictObject({
    k: z.literal('do'),
    p: z.number().int().min(0).max(MOST),
    w: z.unknown(),
  }),
]);

export interface TurnRules<W> {
  words: z.ZodType<W>;
  /** The whole log. */
  letters: RegExp;
  over: (log: string) => boolean;
  /** Whose computer decides this turn; undefined: the chief. */
  owner: (p: number) => Member | undefined;
  /** A word about a turn that is not over; ask `speaks` who may say it. */
  hear: (p: number, word: W, from: string) => void;
}

/** Whoever leaves first steps aside, then he is seen again (s). */
const ASIDE = 1;

export class Turns<W> {
  log = '';
  /** Decided once by the chief, for games that need more than the seed. */
  plan = '';
  time = 0;
  readonly team: Team;
  /** The teams of the start: who has left keeps his body and his place. */
  readonly roster: Match['teams'];
  private readonly ids: string[];
  private readonly heard = new Map<string, number>();
  private readonly logs = new Map<string, string>();
  private readonly answered = new Set<string>();
  /** When each was last in the match (s): who has left is drawn again. */
  private readonly lastHere = new Map<string, number>();
  private nextHere = 0;
  private cut = false;
  private begun = false;
  private fullAt: number | undefined;

  constructor(
    readonly room: SharedContext,
    private readonly rules: TurnRules<W>,
  ) {
    const { teams } = room.match;
    this.roster = [[...teams[0]], [...teams[1]]];
    this.team = teams[1].some((m) => this.isYou(m)) ? 1 : 0;
    this.ids = teams.flat().flatMap((m) => ('id' in m ? [m.id] : []));
    for (const id of this.ids) if (id !== room.you) hiddenFriends.add(id);
  }
  /** Not in the constructor: words that waited are heard at once. */
  listen() {
    this.room.onEvent((id, event) => this.hear(id, event));
  }

  // ----------------------------------------------------------------- friends

  isYou = (m: Member | undefined) =>
    m !== undefined && 'id' in m && m.id === this.room.you;

  private there(id: string) {
    const { you, present } = this.room;
    return (
      id === you ||
      (present().has(id) &&
        this.time - (this.heard.get(id) ?? GATHER - SILENT) < SILENT)
    );
  }
  private get chief(): string {
    const { match, you } = this.room;
    if (this.there(match.host)) return match.host;
    return this.ids.find((id) => this.there(id)) ?? you;
  }
  /** You decide what nobody else decides; not while your own line is cut, or you only watch. */
  get isChief() {
    const { you, watching } = this.room;
    return !this.cut && !watching && this.chief === you;
  }
  /** This computer moves this player. */
  decides(m: Member | undefined) {
    if (this.isYou(m)) return true;
    return !(m && 'id' in m && this.there(m.id)) && this.isChief;
  }
  /** `from` may say what this player does. */
  speaks = (from: string, m: Member | undefined) =>
    (m !== undefined && 'id' in m && m.id === from) ||
    from === this.chief ||
    from === this.room.match.host;

  /** Everybody has arrived, or nobody waits any longer. */
  get started() {
    const { present, you } = this.room;
    this.begun ||=
      this.log !== '' ||
      this.time > GATHER ||
      this.ids.every(
        (id) => id === you || !present().has(id) || this.heard.has(id),
      );
    return this.begun;
  }

  /** What a team is called. */
  teamName(t: Team): string {
    return teamName(this.room, t);
  }

  /** The body of a place in a team; `body` for a player of the computer. */
  lookOf(m: Member | undefined, body?: PeerLook['body']): PeerLook {
    return (
      (m && this.room.lookOf(m)) ??
      (body ? { ...COMPUTER_LOOK, body } : COMPUTER_LOOK)
    );
  }

  // ------------------------------------------------------------------- words

  private hear(id: string, raw: unknown) {
    const { rules, room } = this;
    const parsed = envelope.safeParse(raw);
    if (!parsed.success || id === room.you || !this.ids.includes(id)) return;
    const e = parsed.data;
    if (e.k === 'do') {
      this.heard.set(id, this.time);
      if (e.p < this.log.length || rules.over(this.log)) return;
      const w = rules.words.safeParse(e.w);
      if (w.success) rules.hear(e.p, w.data, id);
      return;
    }
    if (!rules.letters.test(e.log)) return;
    this.heard.set(id, this.time);
    this.logs.set(id, e.log);
    const { log } = this;
    if (id === this.chief) {
      this.log = this.clean(e.log + log.slice(e.log.length));
      if (e.plan) this.plan = e.plan;
    } else if (this.isChief || this.speaks(id, rules.owner(log.length)))
      this.log = this.clean(log + e.log.slice(log.length));
    // The end is answered at once, so that nobody waits for the next round.
    if (rules.over(e.log) && !this.answered.has(id)) {
      this.answered.add(id);
      this.nextHere = 0;
    }
  }

  /** Nothing comes after the end. */
  private clean(log: string) {
    for (let i = 1; i < log.length; i += 1)
      if (this.rules.over(log.slice(0, i))) return log.slice(0, i);
    return log;
  }

  /** The chief has made the plan; the others take it from him. */
  setPlan(plan: string) {
    this.plan = plan;
    this.nextHere = 0;
  }

  say(p: number, w: W) {
    this.room.send({ k: 'do', p, w });
  }
  /** Turn `p` is over, and this computer knows how. */
  decide(p: number, letter: string) {
    if (p !== this.log.length || this.rules.over(this.log)) return;
    this.log += letter;
    this.nextHere = 0;
  }

  tick(dt: number) {
    this.time += dt;
    const here = this.room.present();
    for (const id of this.ids)
      if (id === this.room.you) continue;
      else if (here.has(id)) {
        hiddenFriends.add(id);
        this.lastHere.set(id, this.time);
      } else if (this.time > (this.lastHere.get(id) ?? 0) + ASIDE)
        hiddenFriends.delete(id);
    if (this.fullAt === undefined && this.rules.over(this.log))
      this.fullAt = this.time;
    if (this.time < this.nextHere) return;
    this.nextHere = this.time + HERE;
    const { log, plan, room } = this;
    const sent = room.send({ k: 'here', log, ...(plan ? { plan } : {}) });
    // The others get time to be heard again after a pause of the line.
    if (sent && this.cut)
      for (const id of this.ids) this.heard.set(id, this.time);
    // Nobody hears those who only watch.
    this.cut = !sent && !room.watching;
  }

  /** Seconds since the last turn was decided. */
  get after() {
    return this.fullAt === undefined ? 0 : this.time - this.fullAt;
  }
  /** The match is over and all know the same. */
  get ended() {
    if (this.fullAt === undefined) return false;
    if (this.after > LAST) return true;
    const { log, logs, chief, room } = this;
    return chief === room.you
      ? this.ids.every(
          (id) => id === chief || !this.there(id) || logs.get(id) === log,
        )
      : logs.get(chief) === log;
  }

  // ------------------------------------------------------------------- texts

  /** Who is still on the way. */
  get missing() {
    const { present, you, nameOf } = this.room;
    return named(
      this.ids
        .filter((id) => id !== you && present().has(id) && !this.heard.has(id))
        .map((id) => nameOf({ id })),
    );
  }

  /** The end from your own side; the details are the same for all. */
  result(
    score: readonly [number, number],
    details: string[] = [],
  ): MiniGameResult {
    const { room, team, isYou } = this;
    const { teams } = room.match;
    const names = (t: Team) =>
      named(
        [...teams[t]]
          .sort((a, b) => Number(isYou(b)) - Number(isYou(a)))
          .map(room.nameOf),
      );
    const us = score[team],
      them = score[other(team)];
    return {
      summary:
        us === them
          ? `${names(team)} and ${names(other(team))}: a draw, ${us}–${them}`
          : `${names(team)} ${us > them ? 'won' : 'lost'} ${us}–${them} against ${names(other(team))}`,
      score: { a: score[0], b: score[1] },
      details: [
        ...([0, 1] as const).map(
          (t) =>
            `${this.teamName(t)}: ${score[t]} · ${teams[t].map(room.nameOf).join(', ')}`,
        ),
        ...details,
      ],
    };
  }

  dispose() {
    for (const id of this.ids) hiddenFriends.delete(id);
  }
}

/** "You, Sara and Ali"; a team of the computer alone is one word. */
export function named(names: readonly string[]): string {
  const list = [...new Set(names)];
  return list.length < 2
    ? (list[0] ?? '')
    : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
}

/** Turns of a team in which all play equally often, near to `about`. */
export const fair = (size: number, about: number) =>
  size * Math.max(1, Math.round(about / size));
