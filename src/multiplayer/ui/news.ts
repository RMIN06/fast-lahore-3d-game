import type { Match, Peer } from '../protocol';

// What friends do, as short lines for the news at the right edge. Pure: the state
// before and after goes in, words come out (use-news.ts asks).

export interface NewsState {
  you: string | undefined;
  leader: string | undefined;
  peers: readonly Pick<Peer, 'id' | 'name' | 'away'>[];
  match: Pick<Match, 'id' | 'game'> | undefined;
  /** You play in it. */
  mine: boolean;
  /** Who plays alone → the game. */
  solos: Readonly<Record<string, string>>;
}

export function newsOf(
  was: NewsState,
  is: NewsState,
  titleOf: (game: string) => string | undefined,
): string[] {
  const out: string[] = [];
  const before = new Map(was.peers.map((p) => [p.id, p]));
  for (const p of is.peers) {
    const old = before.get(p.id);
    if (!old) out.push(`${p.name} is here`);
    else if (!old.away && p.away) out.push(`${p.name} lost the line`);
    else if (old.away && !p.away) out.push(`${p.name} is back`);
    const game = is.solos[p.id];
    const title = game && game !== was.solos[p.id] && titleOf(game);
    if (title) out.push(`${p.name} plays ${title}`);
  }
  const now = new Set(is.peers.map((p) => p.id));
  for (const p of was.peers) if (!now.has(p.id)) out.push(`${p.name} has left`);
  if (was.leader && is.leader !== was.leader) {
    const name = is.peers.find((p) => p.id === is.leader)?.name;
    if (is.leader === is.you) out.push('You lead the room now');
    else if (name) out.push(`${name} leads the room now`);
  }
  if (is.match && is.match.id !== was.match?.id && !is.mine) {
    const title = titleOf(is.match.game);
    if (title) out.push(`Your friends play ${title}`);
  }
  return out;
}

/** So long somebody stays before his new place is news, and so long until the next one (ms). */
export const STAYS_MS = 7000,
  QUIET_MS = 45_000;

/** Tells when a friend has come to another place: not every step of the way. */
export class Arrivals {
  private readonly all = new Map<
    string,
    { told: string; now: string; since: number; at: number }
  >();
  /** The line, or nothing. */
  look(id: string, name: string, place: string, now: number) {
    const old = this.all.get(id);
    if (!old) {
      // Where he is when one comes in is no news.
      this.all.set(id, { told: place, now: place, since: now, at: -Infinity });
      return undefined;
    }
    if (old.now !== place) {
      old.now = place;
      old.since = now;
    }
    if (place === old.told || now - old.since < STAYS_MS) return undefined;
    if (now - old.at < QUIET_MS) return undefined;
    old.told = place;
    old.at = now;
    return `${name}: ${place}`;
  }
  forget(here: ReadonlySet<string>) {
    for (const id of this.all.keys()) if (!here.has(id)) this.all.delete(id);
  }
}
