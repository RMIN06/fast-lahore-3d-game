import type { Session } from '../../minigames/types';
import { bareContext } from '../../minigames/board/testing';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { SharedContext, SharedSession } from '../contract';
import { MAX_EVENT } from '../protocol';
import type { Match, Member } from '../protocol';
import { secondCourt, withoutPlayer } from '../server/teams';

// A room of friends without browser and server, for unit tests: every friend
// has a session of his own, his own frame rate, and a line with delay and loss.

export interface Friend<S extends Session> {
  id: string;
  ctx: SharedContext;
  game: S;
  frame: number;
  next: number;
  last: number;
  /** Page in the background; no line; out of the match. */
  asleep: boolean;
  cut: boolean;
  gone: boolean;
}

export function friendsRoom<S extends Session>(
  count: number,
  game: {
    id: string;
    mode: string;
    seed?: number;
    /** Options of the start screen, by row. */
    choices?: Readonly<Record<string, number>>;
    names?: readonly [string, string];
    /** This one is in no team and looks on. */
    eyes?: boolean;
  },
  start: (ctx: SharedContext) => S,
  line: { lag?: number; loss?: number } = {},
) {
  const { lag = 0.15, loss = 0 } = line;
  const EYES = 'eyes';
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  const seed = game.seed ?? 40 + count;
  let match: Match = {
    id: 1,
    game: game.id,
    mode: game.mode,
    sides: 'two',
    seed,
    teams: secondCourt(ids)!,
    captains: ['p1', ids[1] ?? null],
    host: 'p1',
  };
  let now = 0;
  const luck = rng(seed * 31);
  const post: { at: number; to: string; from: string; text: string }[] = [];
  const list: Friend<S>[] = [];
  const listeners = new Map<string, (from: string, e: unknown) => void>();
  const traffic = { most: 0, count: 0 };
  [...ids, ...(game.eyes ? [EYES] : [])].forEach((id, i) => {
    const me = () => list[i];
    const watching = id === EYES;
    const ctx: SharedContext = {
      ...bareContext(seed),
      get match() {
        return match;
      },
      you: id,
      isHost: () => match.host === id,
      present: () =>
        new Set(
          ids.filter((o, k) => o === id || !(list[k]?.gone || list[k]?.cut)),
        ),
      choice: (row) => game.choices?.[row],
      ...(game.names ? { teamNames: game.names } : {}),
      ...(watching ? { watching } : {}),
      nameOf: (m: Member) =>
        !('id' in m) ? 'Computer player' : m.id === id ? 'You' : m.id,
      lookOf: (m: Member) => ('id' in m ? DEFAULT_AVATAR : undefined),
      send: (e: unknown) => {
        if (watching || me()?.cut) return false;
        const text = JSON.stringify(e);
        traffic.most = Math.max(traffic.most, text.length);
        traffic.count += 1;
        if (text.length > MAX_EVENT) return false;
        for (const to of ids)
          if (to !== id && luck() >= loss)
            post.push({ at: now + lag * (0.5 + luck()), to, from: id, text });
        // By way of the host: later, and more of it is lost.
        if (game.eyes && luck() >= loss + 0.05)
          post.push({ at: now + lag * (1 + luck()), to: EYES, from: id, text });
        return true;
      },
      onEvent: (fn) => void listeners.set(id, fn),
    };
    list.push({
      id,
      ctx,
      game: start(ctx),
      frame: [1 / 20, 1 / 15, 1 / 12, 1 / 10][i % 4]!,
      next: 0,
      last: 0,
      asleep: false,
      cut: false,
      gone: false,
    });
  });
  return {
    list,
    traffic,
    now: () => now,
    match: () => match,
    here: () => list.filter((f) => !f.gone),
    tell: (from: string, to: string, e: unknown) => listeners.get(to)!(from, e),
    leave(id: string) {
      list.find((f) => f.id === id)!.gone = true;
      const host =
        match.host === id ? list.find((f) => !f.gone)!.id : match.host;
      match = { ...match, teams: withoutPlayer(match.teams, id, 'two'), host };
    },
    /** `play` moves the hands of a friend before each of his pictures. */
    run(seconds: number, play: (f: Friend<S>) => void, until?: () => boolean) {
      const end = now + seconds;
      while (now < end) {
        now += 1 / 60;
        for (let i = 0; i < post.length;) {
          const { at, to, from, text } = post[i]!;
          if (at > now) i += 1;
          else {
            post.splice(i, 1);
            const f = list.find((o) => o.id === to)!;
            if (!f.cut && !f.gone) listeners.get(to)!(from, JSON.parse(text));
          }
        }
        for (const f of list) {
          if (f.asleep || f.gone || now < f.next || f.game.result()) continue;
          const dt = Math.min(0.25, now - f.last);
          f.last = now;
          f.next = now + f.frame;
          play(f);
          f.game.update(dt);
          // As the host does it: a sign that throws would stop the picture.
          (f.game as SharedSession).turnSign?.();
        }
        if (until?.() || list.every((f) => f.gone || f.game.result())) return;
      }
    },
  };
}
