import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { Hiding } from '../scene/hidden';
import { TEAM } from './rally-rules';
import type { Team } from './rally-rules';

// Who is there, who decides, and one table where everybody waits for his turn
// (chess, carrom). The state of the table after `n` turns is all that travels:
// said once when a turn is made and again now and then, so a lost word heals.

/** Nothing heard from a friend for so long: the computer plays for him (s). */
const SILENT = 10;
/** The code of the game may still be on its way to him. */
const ARRIVE = 20;
/** The same again (s). */
const HERE = 2,
  HURRY = 0.4;
/** The chief has not taken over what is known here for so long: his word counts. */
const KEEP = 9;
/** Everybody plays himself when his time is up; so much later somebody does it for him. */
const LATE = 6;
const COMPUTER_THINKS = 1.2;

/** What this team is called, as the leader wrote it. */
export const teamName = ({ teamNames }: SharedContext, t: Team) =>
  teamNames?.[t] ?? TEAM[t];
/** The same in a score: everybody sees which side is his own. */
export const sideName = (room: SharedContext, t: Team, own: Team) =>
  `${teamName(room, t)}${t === own && !room.watching ? ' (you)' : ''}`;
/** What stands where a player reads his keys. */
export const LOOKS_ON = 'You look on · Esc: stop watching';

export class Crew {
  time = 0;
  /** The last word went out: without a line nobody decides for others. */
  private online = true;
  private readonly heard = new Map<string, number>();
  readonly team: Team;

  constructor(readonly room: SharedContext) {
    this.team = room.match.teams[1].some((m) => this.isYou(m)) ? 1 : 0;
  }

  isYou = (m: Member | undefined) =>
    m !== undefined && 'id' in m && m.id === this.room.you;
  friends = () =>
    this.room.match.teams.flatMap((t) =>
      t.flatMap((m) => ('id' in m ? m.id : [])),
    );
  there(id: string) {
    const { you, present } = this.room;
    const last = this.heard.get(id) ?? ARRIVE - SILENT;
    return id === you || (present().has(id) && this.time - last < SILENT);
  }
  /** The host, or the first after him who is there. */
  chief(but?: string): string {
    const { match, you } = this.room;
    if (match.host !== but && this.there(match.host)) return match.host;
    return this.friends().find((id) => id !== but && this.there(id)) ?? you;
  }
  /** In no team: nobody waits for him, and he decides nothing. */
  get watching() {
    return this.room.watching === true;
  }
  /** This computer moves those who are not there. */
  get leads() {
    return !this.watching && this.online && this.chief() === this.room.you;
  }
  /** Is this somebody of the match? */
  hear(id: string) {
    if (id === this.room.you || !this.friends().includes(id)) return false;
    this.heard.set(id, this.time);
    return true;
  }
  /** After a pause the chief himself has to hear what happened without him. */
  trusts(id: string) {
    const { you } = this.room,
      chief = this.chief();
    return id === chief || (chief === you && id === this.chief(you));
  }
  send(event: unknown) {
    this.online = this.room.send(event);
    return this.online;
  }

  /** "You and Sara" */
  names(team: Team) {
    const list = this.room.match.teams[team].map(this.room.nameOf);
    const you = list.indexOf('You');
    if (you > 0) list.unshift(...list.splice(you, 1));
    const last = list.pop() ?? '';
    return list.length ? `${list.join(', ')} and ${last}` : last;
  }
  /** One line for the end, from the own side. */
  summary(winner: Team | undefined, why: string) {
    if (winner !== undefined && this.watching)
      return `${teamName(this.room, winner)} (${this.names(winner)}) won: ${why}`;
    return winner === undefined
      ? `Draw: ${why}`
      : `${this.names(this.team)} ${winner === this.team ? 'won' : 'lost'}: ${why}`;
  }
  /** Both teams, the same order on every computer. */
  details(note: (team: Team) => string) {
    return ([0, 1] as const).map(
      (t) => `${teamName(this.room, t)} (${this.names(t)}): ${note(t)}`,
    );
  }

  /** All sit at one spot: the others are not drawn there. Gives back the way out. */
  hide(ids = this.friends().filter((id) => id !== this.room.you)) {
    const hiding = new Hiding(ids);
    this.hiding = hiding;
    return () => hiding.end();
  }
  private hiding: Hiding | undefined;
  tick(dt: number) {
    this.time += dt;
    this.hiding?.update(this.room.present(), this.time);
  }
}

/** The state after `n` turns. */
export interface Turn<S> {
  n: number;
  s: S;
}

export class Table<S> {
  n = 0;
  /** When this turn began here. */
  private since = 0;
  private nextHere = 0;

  constructor(
    readonly crew: Crew,
    public state: S,
    private readonly rules: {
      /** Whose turn it is; nobody's when the game is over. */
      player: (s: S) => Member | undefined;
      /** Seconds for one turn. */
      limit: number;
      wrap: (turn: Turn<S>) => unknown;
      /** Is this a state the rules know? Asked before it is taken. */
      valid?: (s: S) => boolean;
    },
  ) {}

  get player() {
    return this.rules.player(this.state);
  }
  get yours() {
    return this.crew.isYou(this.player);
  }
  get waited() {
    return this.crew.time - this.since;
  }
  /** Seconds left, for the sign. */
  get left() {
    return Math.max(0, Math.ceil(this.rules.limit - this.waited));
  }
  /** The computer has to play now, on this computer. */
  get computer() {
    const { crew, player, waited } = this,
      { limit } = this.rules;
    if (!player) return false;
    if (crew.isYou(player)) return waited > limit;
    const there = 'id' in player && crew.there(player.id);
    return crew.leads && waited > (there ? limit + LATE : COMPUTER_THINKS);
  }

  /** A turn is made here. */
  commit(s: S) {
    this.take({ n: this.n + 1, s });
    this.say();
  }
  private take({ n, s }: Turn<S>) {
    this.n = n;
    this.state = s;
    this.since = this.crew.time;
  }
  private say() {
    this.nextHere = this.crew.time + (this.player ? HERE : HURRY);
    this.crew.send(this.rules.wrap({ n: this.n, s: this.state }));
  }

  /** A friend of the match says how the table stands. */
  hear(from: string, turn: Turn<S>) {
    const { crew, n, player } = this;
    const same =
      turn.n === n && JSON.stringify(turn.s) === JSON.stringify(this.state);
    if (same) return;
    const his = player && 'id' in player && player.id === from;
    const news = turn.n > n && (crew.trusts(from) || (his && turn.n === n + 1));
    // Two stories: the one of the chief counts. A younger one of mine may be on its way to him.
    const settles =
      turn.n <= n &&
      from === crew.chief() &&
      (turn.n === n || this.waited > KEEP);
    if ((news || settles) && (this.rules.valid?.(turn.s) ?? true))
      this.take(turn);
  }

  update() {
    if (this.crew.time >= this.nextHere) this.say();
  }
}
