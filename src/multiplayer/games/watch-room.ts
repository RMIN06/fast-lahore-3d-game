import type { Session } from '../../minigames/types';
import { bareContext } from '../../minigames/board/testing';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { SharedContext } from '../contract';
import { MAX_EVENT } from '../protocol';
import type { Match, Member } from '../protocol';

// Friends and one who only watches, for unit tests of what is SEEN: all draw 60
// pictures a second, the line needs 80 to 150 ms and never the same time twice.
// Whoever watches gets the events as SharedGameHost hands them on: from the
// host, later, and of the `live` kinds only the newest.

export interface Screen<S extends Session> {
  id: string;
  ctx: SharedContext;
  game: S;
}

/** How often `live` events reach somebody who watches (s). */
const LIVE = 0.25;

export function watchRoom<S extends Session>(
  game: {
    id: string;
    mode: string;
    teams?: Match['teams'];
    seed?: number;
    live?: readonly string[];
    choice?: Readonly<Record<string, number>>;
    /** Changes to every context: the place, the looks. */
    ctx?: (id: string) => Partial<SharedContext>;
  },
  start: (ctx: SharedContext) => S,
) {
  const teams = game.teams ?? [[{ id: 'p1' }], [{ id: 'p2' }]];
  const seed = game.seed ?? 5;
  const ids = teams.flat().flatMap((m) => ('id' in m ? [m.id] : []));
  const match: Match = {
    id: 1,
    game: game.id,
    mode: game.mode,
    sides: 'two',
    seed,
    teams,
    captains: ['p1', ids[1] ?? null],
    host: 'p1',
  };
  const luck = rng(seed * 17);
  let now = 0;
  const post: { at: number; to: string; from: string; text: string }[] = [];
  const last = new Map<string, number>();
  const listeners = new Map<string, (from: string, e: unknown) => void>();
  const newest = new Map<string, { at: number; from: string; text: string }>();
  const traffic = { count: 0, most: 0 };
  /** Everything keeps its order, as on the real line. */
  const mail = (from: string, to: string, text: string, more = 0) => {
    const way = `${from} ${to}`;
    const at = Math.max(last.get(way) ?? 0, now + more + 0.08 + 0.07 * luck());
    last.set(way, at);
    post.push({ at, to, from, text });
  };
  const relay = (from: string, e: unknown, text: string) => {
    const kind = (e as { k?: string }).k ?? '';
    if (!game.live?.includes(kind)) return mail(from, 'watcher', text, 0.05);
    const key = `${from} ${kind}`;
    const waits = newest.get(key);
    if (waits && waits.at > now) waits.text = text;
    else newest.set(key, { at: now + LIVE, from, text });
  };
  const open = (id: string): Screen<S> => {
    const watching = id === 'watcher';
    const ctx: SharedContext = {
      ...bareContext(seed),
      match,
      you: id,
      isHost: () => id === 'p1',
      present: () => new Set(ids),
      nameOf: (m: Member) =>
        !('id' in m) ? 'Computer player' : m.id === id ? 'You' : m.id,
      lookOf: (m: Member) => ('id' in m ? DEFAULT_AVATAR : undefined),
      choice: (row) => game.choice?.[row],
      teamNames: ['Lions', 'Eagles'],
      watching,
      send: (e: unknown) => {
        if (watching) return false;
        const text = JSON.stringify(e);
        traffic.count += 1;
        traffic.most = Math.max(traffic.most, text.length);
        if (text.length > MAX_EVENT) return false;
        for (const to of ids) if (to !== id) mail(id, to, text);
        // The host hands on what he hears, too; the way is a little longer.
        relay(id, e, text);
        return true;
      },
      onEvent: (fn) => void listeners.set(id, fn),
      ...game.ctx?.(id),
    };
    return { id, ctx, game: start(ctx) };
  };
  const list = ids.map(open);
  let watcher: Screen<S> | undefined;
  return {
    list,
    traffic,
    now: () => now,
    /** Somebody begins to watch now, also in the middle of a match. */
    watch: () => (watcher = open('watcher')),
    run(
      seconds: number,
      play: (s: Screen<S>) => void,
      /** After every picture; true stops. */
      seen?: () => boolean | void,
    ) {
      const end = now + seconds;
      while (now < end) {
        now += 1 / 60;
        for (const [key, e] of newest)
          if (e.at <= now) {
            newest.delete(key);
            mail(e.from, 'watcher', e.text);
          }
        for (let i = 0; i < post.length;) {
          const { at, to, from, text } = post[i]!;
          if (at > now) i += 1;
          else {
            post.splice(i, 1);
            if (to !== 'watcher' || watcher)
              listeners.get(to)?.(from, JSON.parse(text));
          }
        }
        for (const s of watcher ? [...list, watcher] : list) {
          if (s.game.result()) continue;
          if (s !== watcher) play(s);
          s.game.update(1 / 60);
        }
        if (seen?.() === true) return true;
        const all = watcher ? [...list, watcher] : list;
        if (all.every((s) => s.game.result())) return true;
      }
      return false;
    },
  };
}
