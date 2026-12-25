import { AWAY_MS, OFFER_MS, speakerByte } from '../protocol';
import type {
  ClientMessage,
  GroupSize,
  Match,
  Offer,
  Peer,
  PeerLook,
  Refusal,
  Sample,
  ServerMessage,
} from '../protocol';
import { makeTeams, playersOf, withoutPlayer } from './teams';

// The rules of one room, without network and without a clock of its own.

export interface Seat {
  id: string;
  name: string;
  look: PeerLook;
  /** Secret of this player: brings him back to his place. */
  token: string;
  /** Since when the connection is lost. */
  away?: number | undefined;
  last?: Sample | undefined;
}

/** All of a room; plain, so that it can be stored. */
export interface RoomData {
  code: string;
  size: GroupSize;
  leader: string;
  /** In the order of joining. */
  seats: Seat[];
  /** Tokens of players whom the leader took out. */
  removed: string[];
  /** Last player number and last number of an offer or match. */
  players: number;
  games: number;
  offer?: (Omit<Offer, 'left'> & { until: number }) | undefined;
  match?: Match | undefined;
  /** Since when nobody is connected. */
  empty?: number | undefined;
}

export type Inside = Exclude<ClientMessage, { t: 'create' | 'join' }>;
type Leaving = 'left' | 'lost' | 'removed';

const MAX_REMOVED = 50;
/** A host says something at least every BEAT_MS; after this he is not there (ms). */
export const HOST_SILENT_MS = 10_000;

export class Room {
  /** Something was changed that has to survive a sleep of the server. */
  changed = true;
  /** Last word of each player. Unknown (new host, sleep of the server) counts as just now. */
  private readonly heard = new Map<string, number>();

  constructor(
    readonly data: RoomData,
    private readonly send: (to: string, message: ServerMessage) => void,
  ) {}

  static data = (code: string, size: GroupSize, now: number): RoomData => ({
    code,
    size,
    leader: 'p1',
    seats: [],
    removed: [],
    players: 0,
    games: 0,
    empty: now,
  });

  seat = (id: string) => this.data.seats.find((s) => s.id === id);
  private present = (id: string) => {
    const seat = this.seat(id);
    return seat !== undefined && seat.away === undefined;
  };
  private all(message: ServerMessage, except?: string) {
    for (const s of this.data.seats)
      if (s.away === undefined && s.id !== except) this.send(s.id, message);
  }

  /** A place for a new player, or the old one for a token. Then call `greet`. */
  enter(name: string, look: PeerLook, token?: string): Seat | Refusal {
    const { data } = this;
    // This stops the page that was taken out. It cannot stop a person who comes
    // back with a new page and a new token: rooms know no accounts. The leader
    // can only take him out again.
    if (token && data.removed.includes(token)) return 'removed';
    this.changed = true;
    const old = token && data.seats.find((s) => s.token === token);
    if (old) return Object.assign(old, { name, look });
    if (data.seats.length >= data.size) return 'full';
    // The voice names its speaker with one byte, so that has to be unique too.
    let id: string;
    do {
      data.players = (data.players % 999_999) + 1;
      id = `p${data.players}`;
    } while (data.seats.some((s) => speakerByte(s.id) === speakerByte(id)));
    const seat: Seat = { id, name, look, token: crypto.randomUUID() };
    data.seats.push(seat);
    if (data.seats.length === 1) data.leader = id;
    return seat;
  }

  /** The line of this player is ready: tell him everything, and the others of him. */
  greet(seat: Seat, now: number) {
    const { data } = this;
    seat.away = undefined;
    this.heard.set(seat.id, now);
    data.empty = undefined;
    this.changed = true;
    this.all({ t: 'peer', peer: peerOf(seat) }, seat.id);
    this.checkHost();
    this.send(seat.id, {
      t: 'welcome',
      you: seat.id,
      code: data.code,
      size: data.size,
      token: seat.token,
      leader: data.leader,
      peers: data.seats.filter((s) => s !== seat).map(peerOf),
      ...(data.offer && { offer: this.offerAt(now) }),
      ...(data.match && { match: data.match }),
    });
  }

  /** The connection is gone; the place is kept for AWAY_MS. */
  lost(id: string, now: number) {
    const seat = this.seat(id);
    if (!seat || seat.away !== undefined) return;
    this.changed = true;
    seat.away = now;
    this.all({ t: 'peer', peer: peerOf(seat) });
    this.checkEmpty(now);
    this.checkHost();
    this.checkOffer(now);
  }

  leave(id: string, why: Leaving, now: number) {
    const { data } = this;
    if (!this.seat(id)) return;
    this.changed = true;
    this.heard.delete(id);
    this.all({ t: 'gone', id, why }, id);
    data.seats = data.seats.filter((s) => s.id !== id);
    this.checkEmpty(now);
    if (data.leader === id) {
      const next =
        data.seats.find((s) => s.away === undefined) ?? data.seats[0];
      if (next) this.lead(next.id);
    }
    if (data.offer) {
      const { joined, declined } = data.offer;
      data.offer.joined = joined.filter((p) => p !== id);
      data.offer.declined = declined.filter((p) => p !== id);
      this.tellOffer(now);
      this.checkOffer(now);
    }
    this.quit(id);
  }

  hear(id: string, m: Inside, now: number) {
    const { data } = this;
    const seat = this.seat(id);
    if (!seat) return;
    const leads = data.leader === id;
    this.heard.set(id, now);
    switch (m.t) {
      case 'move':
        seat.last = m.s.at(-1);
        return this.all({ t: 'moved', id, s: m.s }, id);
      case 'say':
        return this.all({ t: 'said', id, phrase: m.phrase });
      case 'leave':
        return this.leave(id, 'left', now);
      case 'remove': {
        const other = this.seat(m.id);
        if (!leads || !other || other === seat) return;
        data.removed = [...data.removed, other.token].slice(-MAX_REMOVED);
        this.send(other.id, { t: 'refused', why: 'removed', end: true });
        return this.leave(other.id, 'removed', now);
      }
      case 'lead':
        if (leads && m.id !== id && this.present(m.id)) this.lead(m.id);
        return;
      case 'offer':
        if (!leads) return;
        if (data.match)
          return this.send(id, { t: 'refused', why: 'playing', end: false });
        this.changed = true;
        data.offer = {
          id: (data.games += 1),
          game: m.game,
          mode: m.mode,
          sides: m.sides,
          joined: [id],
          declined: [],
          until: now + OFFER_MS,
        };
        this.tellOffer(now);
        return this.checkOffer(now);
      case 'wish':
        if (!leads && !data.match)
          this.send(data.leader, { t: 'wished', id, game: m.game });
        return;
      case 'answer': {
        const { offer } = data;
        if (offer?.id !== m.offer) return;
        // The leader says no to his own offer: it is off.
        if (leads && !m.yes) return this.dropOffer();
        this.changed = true;
        const others = (list: string[]) => list.filter((p) => p !== id);
        offer.joined = others(offer.joined);
        offer.declined = others(offer.declined);
        offer[m.yes ? 'joined' : 'declined'].push(id);
        this.tellOffer(now);
        return this.checkOffer(now);
      }
      case 'begin':
        if (leads && data.offer?.id === m.offer) this.start();
        return;
      case 'play': {
        const { match } = data;
        if (match?.id !== m.match) return;
        const players = playersOf(match.teams);
        if (!players.includes(id)) return;
        this.checkAwake(match, id, now);
        for (const p of players)
          if (p !== id && this.present(p))
            this.send(p, { t: 'play', match: m.match, from: id, e: m.e });
        return;
      }
      case 'here':
        return;
      case 'quit':
        if (data.match?.id === m.match) this.quit(id);
        return;
      case 'done':
        if (data.match?.id === m.match && (leads || data.match.host === id))
          this.endMatch();
    }
  }

  /** What the time brings: offers run out, lost players lose their place. */
  tick(now: number) {
    for (const s of [...this.data.seats])
      if (s.away !== undefined && now >= s.away + AWAY_MS)
        this.leave(s.id, 'lost', now);
    if (this.data.offer && now >= this.data.offer.until) this.start();
  }

  /** Nobody came back: the room can go. */
  over = (now: number) =>
    this.data.empty !== undefined && now >= this.data.empty + AWAY_MS;

  /** When `tick` or `over` has something to do next. */
  next(): number {
    const { seats, offer, empty } = this.data;
    return Math.min(
      offer?.until ?? Infinity,
      (empty ?? Infinity) + AWAY_MS,
      ...seats.map((s) => (s.away ?? Infinity) + AWAY_MS),
    );
  }

  private checkEmpty(now: number) {
    if (!this.data.seats.some((s) => s.away === undefined))
      this.data.empty ??= now;
  }

  private lead(id: string) {
    this.changed = true;
    this.data.leader = id;
    this.all({ t: 'leader', id });
  }

  private offerAt(now: number): Offer | undefined {
    if (!this.data.offer) return undefined;
    const { until, ...offer } = this.data.offer;
    return { ...offer, left: Math.max(0, until - now) };
  }
  private tellOffer(now: number) {
    this.all({ t: 'offer', offer: this.offerAt(now) });
  }
  private dropOffer() {
    this.changed = true;
    this.data.offer = undefined;
    this.all({ t: 'offer' });
  }

  /** Everybody who is here has answered: no need to wait. */
  private checkOffer(now: number) {
    const { offer, seats } = this.data;
    if (!offer) return;
    const waiting = seats.some(
      (s) =>
        s.away === undefined &&
        !offer.joined.includes(s.id) &&
        !offer.declined.includes(s.id),
    );
    if (!waiting || now >= offer.until) this.start();
  }

  /** Those who joined and are here play; a player who is away can only watch. */
  private start() {
    const { data } = this;
    const { offer } = data;
    if (!offer) return;
    const players = offer.joined.filter(this.present);
    // Friends who were here did not come: no game against the computer instead.
    const others = data.seats.filter((s) => s.away === undefined).length > 1;
    if (!players.length || (players.length < 2 && others)) {
      if (this.present(data.leader)) this.send(data.leader, { t: 'alone' });
      return this.dropOffer();
    }
    const { id, game, mode, sides } = offer;
    const seed = Math.floor(Math.random() * 2 ** 31);
    data.match = {
      id,
      game,
      mode,
      sides,
      seed,
      teams: makeTeams(players, sides, seed),
      host: players.includes(data.leader)
        ? data.leader
        : this.firstHere(players)!,
    };
    this.heard.delete(data.match.host);
    this.all({ t: 'match', match: data.match });
    this.dropOffer();
  }

  /** Who has been here longest of these players. */
  private firstHere = (players: string[]) =>
    this.data.seats.find((s) => this.present(s.id) && players.includes(s.id))
      ?.id;

  private quit(id: string) {
    const { match } = this.data;
    if (!match || !playersOf(match.teams).includes(id)) return;
    this.changed = true;
    match.teams = withoutPlayer(match.teams, id, match.sides);
    const left = playersOf(match.teams);
    if (!left.length) return this.endMatch();
    if (match.host === id) {
      match.host = this.firstHere(left) ?? left[0]!;
      this.heard.delete(match.host);
    }
    this.all({ t: 'match', match });
  }

  private endMatch() {
    this.changed = true;
    this.data.match = undefined;
    this.all({ t: 'match' });
  }

  /** The line of a sleeping computer stays open: who plays takes over from a silent host. */
  private checkAwake(match: Match, player: string, now: number) {
    const last = this.heard.get(match.host);
    if (last === undefined) this.heard.set(match.host, now);
    else if (now - last >= HOST_SILENT_MS) {
      this.changed = true;
      match.host = player;
      this.all({ t: 'match', match });
    }
  }

  /** A match never waits for a host who is not here. */
  private checkHost() {
    const { match } = this.data;
    if (!match || this.present(match.host)) return;
    const next = this.firstHere(playersOf(match.teams));
    if (!next) return;
    this.changed = true;
    match.host = next;
    this.heard.delete(next);
    this.all({ t: 'match', match });
  }
}

const peerOf = ({ id, name, look, away, last }: Seat): Peer => ({
  id,
  name,
  look,
  away: away !== undefined,
  ...(last && { last }),
});
